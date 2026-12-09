import { Request, Response, NextFunction } from "express";

import AppError from "../errors/AppError";
import { withActor } from "../helpers/Actor";
import { roleOf } from "../helpers/Roles";
import { tokenCaller } from "../services/McpServices/Catalog";
import { ACCESS_PREFIX, authenticateAccess, resourceMetadataUrl } from "../services/McpServices/OAuth";
import isAuthApi from "./isAuthApi";

// Who calls the MCP server (POST /api/v1/mcp): a token of the API v1 (as always: scopes and polos of the token) or the access token of a
// person who connected an assistant with their own account (OAuth). With the second, the request IS that person: req.user is filled from
// the database on every call (role and polos as they are now), exactly as isAuth does, and every rule of the app applies.
// A 401 tells where the authorization server is (WWW-Authenticate with resource_metadata, as the MCP spec asks).
const challenge = (res: Response, invalid: boolean): void => {
  res.set("WWW-Authenticate", `Bearer resource_metadata="${resourceMetadataUrl()}"${invalid ? ', error="invalid_token"' : ""}`);
};

const isAuthMcp = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const match = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || ""));
  if (match && match[1].startsWith(ACCESS_PREFIX)) {
    const who = await authenticateAccess(match[1]);
    if (!who) {
      challenge(res, true);
      throw new AppError("ERR_SESSION_EXPIRED", 401);
    }
    const role = roleOf(who.user);
    req.user = { id: String(who.user.id), profile: who.user.profile, role, coordArea: who.user.coordArea || null } as any;
    (req as any).mcpCaller = { kind: "user", userId: who.user.id, role, scopes: who.scopes, grantId: who.grant.id };
    // what this person does through the assistant is recorded as theirs (as isAuth does)
    return withActor(who.user.id, () => next());
  }
  try {
    await isAuthApi(req, res, () => undefined);
  } catch (err: any) {
    if (err?.statusCode === 401) challenge(res, !!match);
    throw err;
  }
  (req as any).mcpCaller = tokenCaller((req as any).apiToken);
  return next();
};

export default isAuthMcp;
