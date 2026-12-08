/* eslint-disable */
// Runs on every container start, after the migrations. Idempotent:
//  * administrator: with ADMIN_EMAIL + ADMIN_PASSWORD, that user is CREATED when it does not exist (an existing one is never touched:
//    the password a person chose in the system stays across deploys; ADMIN_RESET=true forces the variables onto the existing user, for a
//    lost access); without them and with no admin yet, one is created with a random password printed ONCE in the log
//    ADMIN_INVITE=true (with ADMIN_EMAIL, no ADMIN_PASSWORD; the environment of a new client, ESP-017): the administrator is created with a
//    password nobody knows and gets the invite link by e-mail (the single-use link of the invites of the team, 7 days). The link is NEVER
//    written to the log; without e-mail it is made by hand with `node scripts/admin-invite-link.js <email>`
//  * makes sure the settings the screens read exist (public sign-up off, API token)
//  * the ready pack (services/SystemServices/StarterPack): agents and automations turned off, once, when the company has a name
require("dotenv").config();
const crypto = require("crypto");
const { v4: uuid } = require("uuid");
// the e-mail of a person in the log only masked (the log of a client's environment is read by the operator of the reseller)
const masked = to => String(to).replace(/(.).+(@.+)/, "$1***$2");

(async () => {
  const sequelize = require("../dist/database").default;
  const User = require("../dist/models/User").default;
  const Setting = require("../dist/models/Setting").default;

  try {
    const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
    // a password of the examples (deploy/vps/.env.example has "troque") or too short never becomes the administrator's
    const weak = p => String(p).length < 8 || ["troque", "changeme", "admin", "senha123", "12345678", "password", "administrador"].includes(String(p).toLowerCase());
    if (email && process.env.ADMIN_INVITE === "true" && !process.env.ADMIN_PASSWORD) {
      const found = await User.findOne({ where: { email } });
      if (!found) {
        const user = await User.create({ name: process.env.ADMIN_NAME || "Administrador", email, password: crypto.randomBytes(24).toString("base64"), profile: "admin", role: "admin" });
        console.log(`[início] Administrador criado por convite: ${masked(email)}`);
        const { inviteAdmin } = require("./admin-invite-link");
        const sent = await inviteAdmin(user).catch(err => ({ mailed: false, error: err.message }));
        console.log(sent.mailed ? `[início] Convite enviado por e-mail para ${masked(email)}.` : "[início] Convite não enviado: configure o e-mail ou gere o link com `node scripts/admin-invite-link.js <email>`.");
      }
    } else if (email && process.env.ADMIN_PASSWORD && weak(process.env.ADMIN_PASSWORD)) {
      console.log("[início] ADMIN_PASSWORD fraca (menos de 8 caracteres ou valor de exemplo): o administrador não foi criado nem alterado. Escolha outra senha.");
    } else if (email && process.env.ADMIN_PASSWORD) {
      const found = await User.findOne({ where: { email } });
      if (found && process.env.ADMIN_RESET === "true") {
        await found.update({ profile: "admin", role: "admin", password: process.env.ADMIN_PASSWORD, tokenVersion: (found.tokenVersion || 0) + 1 });
        console.log(`[início] ${email}: administrador e senha redefinidos por ADMIN_RESET=true (tire essa variável depois).`);
      } else if (found) {
        // nothing is overwritten; only an installation with no administrator at all gets this user promoted
        if (!(await User.count({ where: { profile: "admin" } }))) {
          await found.update({ profile: "admin", role: "admin" });
          console.log(`[início] ${email} promovido a administrador (não havia nenhum).`);
        }
      } else {
        await User.create({ name: process.env.ADMIN_NAME || "Administrador", email, password: process.env.ADMIN_PASSWORD, profile: "admin", role: "admin" });
        console.log(`[início] Administrador criado: ${email}`);
      }
    } else if (!(await User.count({ where: { profile: "admin" } }))) {
      const adminEmail = email || "admin@sistema.local";
      const password = crypto.randomBytes(9).toString("base64").replace(/[+/=]/g, "x");
      await User.create({ name: process.env.ADMIN_NAME || "Administrador", email: adminEmail, password, profile: "admin", role: "admin" });
      console.log(`[início] Administrador criado: ${adminEmail}`);
      console.log("[início] ==============================================================");
      console.log(`[início] SENHA INICIAL (aparece só desta vez): ${password}`);
      console.log("[início] Entre e troque a senha em seguida. Para escolher a sua, defina ADMIN_PASSWORD em Variables.");
      console.log("[início] ==============================================================");
    }
    const ensure = async (key, value) => {
      const found = await Setting.findOne({ where: { key } });
      if (!found) await Setting.create({ key, value });
    };
    await ensure("userCreation", "disabled");
    await ensure("userApiToken", uuid());
    // an environment with no courses yet gets the shipped catalogue (never touches an existing one)
    try {
      const { loadCatalogIfEmpty } = require("../dist/services/CrmServices/CatalogLoader");
      const loaded = await loadCatalogIfEmpty();
      if (loaded) console.log(`[início] Catálogo de cursos carregado: ${loaded.created} cursos.`);
    } catch (err) {
      console.error(`[início] Catálogo de cursos não carregado: ${err.message}`);
    }
    // the ready pack (agents and automations, all turned off) once the company has a name; never twice, never what the client deleted
    try {
      const { installStarterPack } = require("../dist/services/SystemServices/StarterPack");
      const pack = await installStarterPack();
      if (pack.created.length) console.log(`[início] Pacote pronto instalado: ${pack.created.length} itens, todos desligados.`);
    } catch (err) {
      console.error(`[início] Pacote pronto não instalado: ${err.message}`);
    }
    await sequelize.close();
    process.exit(0);
  } catch (err) {
    console.error(`[início] Falhou ao preparar o sistema: ${err.message}`);
    process.exit(1);
  }
})();
