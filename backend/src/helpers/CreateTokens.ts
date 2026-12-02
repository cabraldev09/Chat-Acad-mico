import { randomUUID } from "crypto";
import { decode, sign } from "jsonwebtoken";
import authConfig from "../config/auth";
import User from "../models/User";
import RefreshSession from "../models/RefreshSession";

export const createAccessToken = (user: User): string => {
  const { secret, expiresIn } = authConfig;

  return sign(
    { username: user.name, profile: user.profile, role: user.role, id: user.id, tokenVersion: user.tokenVersion },
    secret,
    {
      expiresIn
    }
  );
};

// A refresh token is a link of a chain (family) that starts at the login: each one is used once (RefreshTokenService). The row keeps its jti,
// its family and its validity; the token itself is never stored.
export const createRefreshToken = async (user: User, family?: string): Promise<string> => {
  const { refreshSecret, refreshExpiresIn } = authConfig;
  const jti = randomUUID();
  const fam = family || randomUUID();
  const token = sign({ id: user.id, tokenVersion: user.tokenVersion, jti, fam }, refreshSecret, { expiresIn: refreshExpiresIn });
  const exp = Number((decode(token) as any)?.exp) || Math.floor(Date.now() / 1000) + 7 * 86400;
  await RefreshSession.create({ id: jti, userId: user.id, family: fam, expiresAt: new Date(exp * 1000) } as any);
  return token;
};
