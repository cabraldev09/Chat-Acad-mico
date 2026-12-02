import { verify } from "jsonwebtoken";
import { Response as Res } from "express";

import { Op } from "sequelize";
import User from "../../models/User";
import RefreshSession from "../../models/RefreshSession";
import AppError from "../../errors/AppError";
import ShowUserService from "../UserServices/ShowUserService";
import authConfig from "../../config/auth";
import { refreshCookieOptions } from "../../helpers/SendRefreshToken";
import { logger } from "../../utils/logger";
import {
  createAccessToken,
  createRefreshToken
} from "../../helpers/CreateTokens";

interface RefreshTokenPayload {
  id: string;
  tokenVersion: number;
  jti?: string;
  fam?: string;
}

// a refresh token used again within this margin is a race of the same person (two tabs, a renewal and a request at the same moment); after it,
// it is a copy in someone else's hands
const reuseGraceMs = (): number => Math.max(0, Number(process.env.REFRESH_REUSE_GRACE_MS) || 60000);

interface Response {
  user: User;
  newToken: string;
  refreshToken: string;
}

// Why a renewal was refused, for the log (no personal data: only the reason). A failure of the moment (the database not answering, a
// network error) is NOT a refusal: it is thrown as it is (a 5xx), the cookie stays and the screen tries again; only a login that is really
// gone (signature or validity, version changed by a logout, person removed) ends with 401 and clears the cookie.
export const REFRESH_REFUSED = "ERR_SESSION_EXPIRED";
const refuse = (res: Res, reason: string): never => {
  logger.info(`Sessão não renovada: ${reason}`);
  res.clearCookie("jrt", refreshCookieOptions());
  throw new AppError(REFRESH_REFUSED, 401);
};

export const RefreshTokenService = async (
  res: Res,
  token: string
): Promise<Response> => {
  let decoded: RefreshTokenPayload;
  try {
    decoded = verify(token, authConfig.refreshSecret, { algorithms: ["HS256"] }) as unknown as RefreshTokenPayload;
  } catch (err) {
    return refuse(res, (err as Error).name === "TokenExpiredError" ? "token de renovação vencido" : "token de renovação inválido");
  }

  let user: User;
  try {
    user = await ShowUserService(decoded.id);
  } catch (err) {
    if (err instanceof AppError && err.statusCode === 404) return refuse(res, "usuário não existe mais");
    throw err;
  }

  if (user.tokenVersion !== decoded.tokenVersion) return refuse(res, "versão do token mudou (saída em outro aparelho ou aba)");

  // EACH REFRESH TOKEN IS USED ONCE. A token of before this rule (no jti) is accepted one last time and starts a chain.
  let family: string | undefined;
  if (decoded.jti) {
    const row = await RefreshSession.findByPk(decoded.jti);
    if (!row || row.revokedAt || Number(row.userId) !== Number(user.id)) return refuse(res, "renovação de uma sessão encerrada");
    family = row.family;
    if (!row.usedAt) {
      // taken in one step: two renewals at the same moment do not both "first use" it
      const [taken] = await RefreshSession.update({ usedAt: new Date() }, { where: { id: row.id, usedAt: null } as any });
      if (!taken) await row.reload();
    }
    if (row.usedAt && Date.now() - new Date(row.usedAt).getTime() > reuseGraceMs()) {
      // used again long after: the cookie was copied. The whole chain of this login ends (the person signs in again; other devices stay)
      await RefreshSession.update({ revokedAt: new Date() }, { where: { family: row.family, revokedAt: null } as any });
      return refuse(res, "token de renovação usado de novo: a sessão foi encerrada por segurança");
    }
  }
  // the old links of every chain are cleared now and then
  if (Math.random() < 0.02) RefreshSession.destroy({ where: { expiresAt: { [Op.lt]: new Date() } } as any }).catch(() => undefined);

  const newToken = createAccessToken(user);
  const refreshToken = await createRefreshToken(user, family);

  return { user, newToken, refreshToken };
};
