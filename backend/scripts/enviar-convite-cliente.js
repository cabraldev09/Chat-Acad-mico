/* eslint-disable */
// Runs INSIDE the API of the operation (the reseller's), called by deploy/tenants/processar-pedidos.sh: a new client's environment has no
// e-mail yet, so the invite of its first administrator leaves by the e-mail of the operation. The address, the client, the link and the
// address of that client's screens come by standard input (never in the arguments of a process) and the link is NEVER written anywhere.
require("dotenv").config();

(async () => {
  const input = await new Promise(resolve => { let text = ""; process.stdin.on("data", d => (text += d)); process.stdin.on("end", () => resolve(text)); });
  const [email, client, link, front] = input.split("\n").map(s => s.trim());
  // the link must be of the screens of THIS client: <client>.<domain>/redefinir-senha/<token>
  const own = /^[a-z][a-z0-9-]{2,29}$/.test(client || "") && /^https:\/\/[a-z0-9.-]+$/.test(front || "") && front.startsWith(`https://${client}.`) &&
    String(link || "").startsWith(`${front}/redefinir-senha/`) && /^[a-f0-9]{64}$/.test(String(link).slice(`${front}/redefinir-senha/`.length));
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email || "") || !own) {
    console.log("convite não enviado: dados incompletos");
    process.exit(2);
  }
  const sequelize = require("../dist/database").default;
  try {
    const { mailConfigured, sendMail } = require("../dist/services/MailServices/SendMail");
    const { staffInviteMail } = require("../dist/services/MailServices/Templates");
    await require("../dist/helpers/Company").loadCompany();
    if (!(await mailConfigured().catch(() => false))) { console.log("convite não enviado: a operação não tem e-mail configurado"); process.exitCode = 3; return; }
    await sendMail({ to: email, ...staffInviteMail("Administrador", `Administrador do ambiente ${client}`, link, 7) });
    console.log("convite enviado por e-mail ao administrador do cliente");
  } catch (err) {
    console.log("convite não enviado: o envio do e-mail falhou");
    process.exitCode = 1;
  } finally {
    await sequelize.close().catch(() => undefined);
    process.exit(process.exitCode || 0);
  }
})();
