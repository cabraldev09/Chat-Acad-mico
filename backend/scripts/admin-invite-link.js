/* eslint-disable */
// The invite link of an administrator (a new installation created with ADMIN_INVITE=true, ESP-017), made by hand when the e-mail is not set
// up yet: `node scripts/admin-invite-link.js <email>` prints a NEW single-use link (7 days) for that person, and the previous one stops
// working. It is printed only here, on request, never in the automatic log of the start.
require("dotenv").config();

const DAYS = 7;
const frontBase = () => require("../dist/services/MailServices/Notify").frontBase();

// creates the link and sends it by e-mail when the e-mail is set up; returns { link, mailed }
const inviteAdmin = async user => {
  const { createLink } = require("../dist/services/AuthServices/PasswordResetService");
  const { mailConfigured, sendMail } = require("../dist/services/MailServices/SendMail");
  const { staffInviteMail } = require("../dist/services/MailServices/Templates");
  const { loadCompany } = require("../dist/helpers/Company");
  await loadCompany();
  const { token } = await createLink(user.id, "invite", DAYS * 24 * 60, "bootstrap");
  const link = `${frontBase()}/redefinir-senha/${token}`;
  let mailed = false;
  if (await mailConfigured().catch(() => false)) {
    await sendMail({ to: user.email, ...staffInviteMail(user.name, "Administrador", link, DAYS) });
    mailed = true;
  }
  return { link, mailed };
};
module.exports = { inviteAdmin };

if (require.main === module) {
  (async () => {
    const email = String(process.argv[2] || "").trim().toLowerCase();
    if (!email) { console.error("Uso: node scripts/admin-invite-link.js <email>"); process.exit(2); }
    // ESP-021 (G-01): the link of an approver of the slips never shows on a screen or a terminal: it goes only by e-mail, by the invite of
    // another approver in the CRM (Equipe), or the person uses "Esqueci minha senha"
    const { isApproverEmail } = require("../dist/services/BilletServices/Settings");
    if (isApproverEmail(email)) {
      console.error("Este e-mail é de um aprovador dos boletos (BILLET_APPROVER_EMAILS): o link não é gerado aqui. Use o convite de outro aprovador no CRM (Equipe), que vai só por e-mail, ou \"Esqueci minha senha\".");
      process.exit(3);
    }
    const sequelize = require("../dist/database").default;
    const User = require("../dist/models/User").default;
    try {
      const user = await User.findOne({ where: { email } });
      if (!user) { console.error("Ninguém com este e-mail."); process.exit(1); }
      const { link, mailed } = await inviteAdmin(user);
      console.log(link);
      if (mailed) console.error("(também enviado por e-mail)");
      await sequelize.close();
      process.exit(0);
    } catch (err) {
      console.error(`Falhou: ${err.message}`);
      process.exit(1);
    }
  })();
}
