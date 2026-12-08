import "express-async-errors";
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

// Publicações: quem pode chamar cada rota. Consultor e tutor não passam em nenhuma; a coordenação gerencia posts, contas e TikTok, mas
// os interruptores (/posts/settings) e o app do TikTok são só da administração. As rotas reais e os guardas reais; só o login e os
// controladores são trocados (nenhuma consulta ao banco).
vi.mock("../../src/middleware/isAuth", () => ({
  default: (req: any, _res: any, next: any) => { req.user = JSON.parse(String(req.headers["x-user"] || "{}")); next(); }
}));
const ok = vi.hoisted(() => (_req: any, res: any) => res.json({ reached: true }));
vi.mock("../../src/controllers/PostController", () => ({ overview: ok, limit: ok, saveSettings: ok, index: ok, show: ok, store: ok, update: ok, remove: ok, retry: ok, summary: ok, updateGroup: ok, removeGroup: ok }));
vi.mock("../../src/controllers/TiktokController", () => ({ getApp: ok, putApp: ok, authorize: ok, accounts: ok, removeAccount: ok, creator: ok }));

import postRoutes from "../../src/routes/postRoutes";

const app = express();
app.use(express.json());
app.use(postRoutes);
app.use((err: any, _req: any, res: any, _next: any) => res.status(err.statusCode || 500).json({ error: err.message }));

const who = {
  admin: { id: 1, profile: "admin", role: "admin" },
  coordenacao: { id: 2, profile: "user", role: "coordenacao" },
  consultor: { id: 3, profile: "user", role: "consultor" },
  tutor: { id: 4, profile: "user", role: "tutor" }
};
const call = (role: keyof typeof who, method: "get" | "put" | "post" | "delete", path: string) =>
  (request(app) as any)[method](path).set("x-user", JSON.stringify(who[role])).send({});

// [method, path]: the management (administration and coordination)
const MANAGER: Array<["get" | "put" | "post" | "delete", string]> = [
  ["get", "/posts"], ["get", "/posts/overview"], ["get", "/posts/7"], ["post", "/posts"], ["put", "/posts/7"], ["delete", "/posts/7"], ["post", "/posts/7/retry"],
  ["get", "/posts/limit/3"], ["get", "/posts/tiktok/authorize"], ["get", "/posts/tiktok/accounts"], ["delete", "/posts/tiktok/accounts/4"], ["get", "/posts/tiktok/creator/4"],
  ["get", "/posts/summary"], ["put", "/posts/groups/7"], ["delete", "/posts/groups/7"]
];
// the administration alone: the switches of each network and the app of the TikTok
const ADMIN_ONLY: Array<["get" | "put" | "post" | "delete", string]> = [["put", "/posts/settings"], ["get", "/posts/tiktok/app"], ["put", "/posts/tiktok/app"]];

describe("publicações: as rotas e os perfis", () => {
  it.each(["consultor", "tutor"] as const)("%s não entra em nenhuma rota de publicações", async role => {
    for (const [m, p] of [...MANAGER, ...ADMIN_ONLY]) {
      const r = await call(role, m, p);
      expect(r.status, `${role} ${m} ${p}`).toBe(403);
    }
  });

  it("a coordenação usa as rotas de gestão, mas não os interruptores nem o app do TikTok", async () => {
    for (const [m, p] of MANAGER) expect((await call("coordenacao", m, p)).status, `coordenacao ${m} ${p}`).toBe(200);
    for (const [m, p] of ADMIN_ONLY) expect((await call("coordenacao", m, p)).status, `coordenacao ${m} ${p}`).toBe(403);
  });

  it("a administração usa todas", async () => {
    for (const [m, p] of [...MANAGER, ...ADMIN_ONLY]) expect((await call("admin", m, p)).status, `admin ${m} ${p}`).toBe(200);
  });
});
