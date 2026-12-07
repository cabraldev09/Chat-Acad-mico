import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

// ESP-024 6a (S-5): the permission "billetDesk" is read ONLY in the service of the user, ONLY for the administrator, and nowhere it could be forged;
// the panel of the desk has no PDF, no amount, no link and no id of a slip
const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

describe("secretaria: a permissão só muda pelo administrador, no serviço", () => {
  it("billetDesk só aparece onde deve: o convite, a criação de usuário, a importação do catálogo e o perfil da pessoa não o conhecem", () => {
    const files = walk(path.join(ROOT, "src")).filter(f => /billetDesk/.test(fs.readFileSync(f, "utf8"))).map(f => path.relative(ROOT, f)).sort();
    expect(files).toEqual([
      "src/controllers/BilletController.ts",
      "src/controllers/BilletDeskController.ts",
      "src/database/migrations/20270314000001-billet-desk.ts",
      "src/helpers/SerializeUser.ts",
      "src/models/Polo.ts",
      "src/models/User.ts",
      "src/routes/billetRoutes.ts",
      "src/services/BilletServices/Desk.ts",
      "src/services/UserServices/ListUsersService.ts",
      "src/services/UserServices/ShowUserService.ts",
      "src/services/UserServices/UpdateUserService.ts"
    ]);
    for (const f of ["src/services/UserServices/CreateUserService.ts", "src/services/UserServices/InviteStaff.ts", "src/controllers/UserController.ts"]) expect(read(f), f).not.toMatch(/billetDesk/i);
    // the catalog (export and import of the settings) never carries it
    for (const f of walk(path.join(ROOT, "src")).filter(x => /Catalog/i.test(x))) expect(fs.readFileSync(f, "utf8"), f).not.toMatch(/billetDesk/i);
  });
  it("o serviço do usuário só lê o campo quando o autor (lido do banco, pelo id da pessoa logada) é o administrador", () => {
    const svc = read("src/services/UserServices/UpdateUserService.ts");
    const block = svc.slice(svc.indexOf('typeof userData.billetDesk === "boolean"'));
    expect(block.slice(0, 600)).toMatch(/&& actorId\) \{\n\s+const actor = await User\.findByPk\(actorId/);
    expect(block.slice(0, 700)).toMatch(/roleOf\(actor\) === "admin"/);
    // the controller gives the id of the logged person, never one of the body
    expect(read("src/controllers/UserController.ts")).toMatch(/actorId: Number\(req\.user\.id\)/);
    // the person on their own profile only sends the name, the phone and the password
    expect(read("src/controllers/UserController.ts")).toMatch(/userData = \{ name, phone, password \};/);
  });
  it("a permissão é lida do banco a cada pedido (nada no token) e só vale em polo do qual a pessoa é membro", () => {
    const desk = read("src/services/BilletServices/Desk.ts");
    expect(desk).toMatch(/User\.findByPk\(userId, \{ attributes: \["id", "billetDesk"\] \}\)/);
    expect(desk).toMatch(/PoloMember\.findAll\(\{ where: \{ userId \}/);
    expect(read("src/helpers/SerializeUser.ts")).not.toMatch(/token/i);
    const routes = read("src/routes/billetRoutes.ts");
    expect(routes).toMatch(/\/billets\/desk\/tickets\/:ticketId", isAuth, billetsArea, billetDesk, canReadTicket, DeskController\.panel/);
    // the number of the desk is the administrator's
    expect(routes).toMatch(/r\.put\("\/billet-settings\/polo-desk", isAuth, isSystemAdmin,/);
  });
});

describe("o painel da secretaria: só leitura, sem PDF, sem valor, sem link", () => {
  it("o código do painel não toca em valor, arquivo, PDF nem link, e não devolve id de boleto", () => {
    const desk = read("src/services/BilletServices/Desk.ts");
    const panel = desk.slice(desk.indexOf("export const panelOf"), desk.indexOf("// \"Pedir ao tutor\""));
    for (const word of ["amountCents", "pdfAmountCents", "filePath", "fileSha256", "mediaUrl", "pdfOf", "createReadStream"]) expect(panel, word).not.toContain(word);
    expect(panel).toMatch(/canSend: false/);
    expect(panel).toMatch(/logAccess\(req, current \? current\.id : null, "desk\/panel", "viewed", "oficial"\)/);
  });
});
