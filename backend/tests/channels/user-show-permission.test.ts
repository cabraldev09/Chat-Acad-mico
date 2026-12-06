import { describe, expect, it } from "vitest";

import fs from "fs";
import path from "path";

import canEditUser from "../../src/middleware/canEditUser";

const routes = fs.readFileSync(path.join(__dirname, "../../src/routes/userRoutes.ts"), "utf8");

describe("GET /users/:userId", () => {
  it("só a gestão ou a própria pessoa abre o cadastro de alguém (nada de tutor lendo o de outro)", () => {
    expect(routes).toMatch(/userRoutes\.get\("\/users\/:userId",\s*isAuth,\s*canEditUser,/);
  });

  it("o middleware barra um tutor lendo outra pessoa e libera a própria ficha e a gestão", () => {
    const run = (user: any, userId: string) => { try { canEditUser({ user, params: { userId } } as any, {} as any, () => undefined); return "ok"; } catch (e: any) { return e.message; } };
    expect(run({ id: 5, role: "tutor", profile: "user" }, "9")).toBe("ERR_NO_PERMISSION");
    expect(run({ id: 5, role: "tutor", profile: "user" }, "5")).toBe("ok");
    expect(run({ id: 2, role: "coordenacao", profile: "user" }, "9")).toBe("ok");
  });
});
