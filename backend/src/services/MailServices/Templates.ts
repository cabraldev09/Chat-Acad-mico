// Every e-mail the system sends is built here, on one layout: a header with the brand, the message, one clear button
// and a footer saying why the person got it. Table-based HTML with inline styles (the only thing mail apps all render),
// a hidden preview line and a plain-text twin for apps that do not show HTML.

export interface MailBody {
  subject: string;
  text: string;
  html: string;
}

import { getAppTz } from "../../helpers/AppTime";
import { LOGO_CID } from "./Logo";
import { brandFooter, brandName, companyNow, ofBrand } from "../../helpers/Company";

// the brand of the company of the installation (Configurações → Empresa): its name, its footer line and its color
const BRAND = (): string => brandName();
const BLUE = (): string => companyNow().color || "#0B4279";
const INK = "#17202b";
const MUTED = "#5b6877";
const LINE = "#dfe6ef";
const FONT = "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const esc = (s: string): string => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const firstName = (name: string): string => (name || "").trim().split(/\s+/)[0] || "";
const greeting = (name: string): string => (firstName(name) ? `Olá, ${firstName(name)}!` : "Olá!");

interface Layout {
  // the hidden line that mail apps show next to the subject
  preheader: string;
  // which system sends it, in the header ("Plataforma Ingressa", "Portal do Aluno")
  area: string;
  title: string;
  name: string;
  // paragraphs: plain text, or {b: "..."} for a line with bold parts written as **bold**
  paragraphs: string[];
  button?: { label: string; link: string };
  // a small table of facts (who, when, where)
  facts?: Array<[string, string]>;
  // grey fine print under the button
  notes?: string[];
  // why the person is receiving this (always present: it is what makes a message trustworthy)
  reason: string;
  // a warning line (security): shown in a tinted box
  alert?: string;
}

const rich = (s: string): string => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
const plain = (s: string): string => s.replace(/\*\*(.+?)\*\*/g, "$1");

const build = (subject: string, l: Layout): MailBody => {
  const paragraphs = l.paragraphs.map(p => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${INK}">${rich(p)}</p>`).join("");
  const facts = l.facts?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 20px;border:1px solid ${LINE};border-radius:10px;border-collapse:separate;background:#f7f9fc">${l.facts
        .map(([k, v], i) => `<tr><td style="padding:10px 14px;font-size:13px;color:${MUTED};width:38%;${i ? `border-top:1px solid ${LINE};` : ""}">${esc(k)}</td><td style="padding:10px 14px;font-size:14px;color:${INK};font-weight:600;${i ? `border-top:1px solid ${LINE};` : ""}">${esc(v)}</td></tr>`)
        .join("")}</table>`
    : "";
  const alert = l.alert
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px"><tr><td style="background:#fff7e6;border:1px solid #f3d9a4;border-radius:10px;padding:12px 14px;font-size:13px;line-height:1.5;color:#6b4a00">${rich(l.alert)}</td></tr></table>`
    : "";
  const button = l.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 22px"><tr><td style="border-radius:10px;background:${BLUE()}"><a href="${esc(l.button.link)}" style="display:inline-block;padding:14px 26px;font-family:${FONT};font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px">${esc(l.button.label)}</a></td></tr></table>
    <p style="margin:0 0 6px;font-size:12px;line-height:1.5;color:${MUTED}">Se o botão não abrir, copie e cole este endereço no navegador:</p>
    <p style="margin:0 0 18px;font-size:12px;line-height:1.5;color:${BLUE()};word-break:break-all"><a href="${esc(l.button.link)}" style="color:${BLUE()}">${esc(l.button.link)}</a></p>`
    : "";
  const notes = (l.notes || []).map(n => `<p style="margin:0 0 8px;font-size:13px;line-height:1.55;color:${MUTED}">${rich(n)}</p>`).join("");
  const year = new Date().getFullYear();
  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#eef2f7;font-family:${FONT}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;font-size:1px;line-height:1px">${esc(l.preheader)}&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f7"><tr><td align="center" style="padding:28px 12px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
    <tr><td style="background:${BLUE()};border-radius:14px 14px 0 0;padding:22px 28px">
      <img src="cid:${LOGO_CID}" width="230" height="54" alt="${esc(BRAND())}" style="display:block;border:0;outline:none;text-decoration:none;width:230px;height:auto;max-width:100%;font-family:${FONT};font-size:19px;font-weight:700;color:#ffffff">
      <div style="font-family:${FONT};font-size:13px;color:#b9d2ee;margin-top:10px">${esc(l.area)}</div>
    </td></tr>
    <tr><td style="background:#ffffff;border:1px solid ${LINE};border-top:0;border-radius:0 0 14px 14px;padding:30px 28px 18px;font-family:${FONT}">
      <h1 style="margin:0 0 16px;font-size:21px;line-height:1.3;color:${INK}">${esc(l.title)}</h1>
      <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${INK}">${esc(greeting(l.name))}</p>
      ${paragraphs}${facts}${alert}${button}${notes}
      <div style="border-top:1px solid ${LINE};margin-top:18px;padding-top:14px">
        <p style="margin:0 0 4px;font-size:12px;line-height:1.5;color:${MUTED}">${esc(l.reason)}</p>
        <p style="margin:0;font-size:12px;line-height:1.5;color:${MUTED}">Esta é uma mensagem automática; não responda a este e-mail.</p>
      </div>
    </td></tr>
    <tr><td align="center" style="padding:16px 8px 4px;font-family:${FONT};font-size:12px;color:#8693a3">${esc(brandFooter())} · © ${year}</td></tr>
  </table>
</td></tr></table></body></html>`;

  const text = [
    `${BRAND()} — ${l.area}`,
    "",
    l.title,
    "",
    greeting(l.name),
    "",
    ...l.paragraphs.map(p => plain(p) + "\n"),
    ...(l.facts || []).map(([k, v]) => `${k}: ${v}`),
    l.facts?.length ? "" : null,
    l.alert ? plain(l.alert) + "\n" : null,
    l.button ? `${l.button.label}:\n${l.button.link}\n` : null,
    ...(l.notes || []).map(n => plain(n)),
    "",
    "--",
    l.reason,
    "Esta é uma mensagem automática; não responda a este e-mail."
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
  return { subject, text, html };
};

const when = (d: Date): string => new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeStyle: "short", timeZone: getAppTz() }).format(d);

// ------------------------------------------------------------------ team (people who use the system)

export const resetPasswordMail = (name: string, link: string, minutes: number): MailBody =>
  build("Redefinir a sua senha da Plataforma Ingressa", {
    preheader: `Use o link para criar uma nova senha. Ele vale por ${minutes} minutos.`,
    area: "Plataforma Ingressa",
    title: "Crie uma nova senha",
    name,
    paragraphs: ["Recebemos um pedido para redefinir a senha da sua conta na Plataforma Ingressa.", `O link abaixo vale por **${minutes} minutos** e só pode ser usado uma vez.`],
    button: { label: "Criar nova senha", link },
    notes: ["Se você não fez este pedido, pode ignorar esta mensagem: a sua senha continua a mesma."],
    reason: "Você recebeu este e-mail porque alguém pediu a redefinição de senha para este endereço."
  });

export const passwordChangedMail = (name: string, loginLink: string, at: Date = new Date()): MailBody =>
  build("Sua senha da Plataforma Ingressa foi alterada", {
    preheader: "A senha da sua conta acabou de ser alterada.",
    area: "Plataforma Ingressa",
    title: "Sua senha foi alterada",
    name,
    paragraphs: ["A senha da sua conta na Plataforma Ingressa foi alterada com sucesso. Por segurança, as sessões abertas antes disso foram encerradas."],
    facts: [["Quando", when(at)]],
    alert: "**Não foi você?** Peça uma nova senha agora em “Esqueci minha senha” e avise a coordenação.",
    button: { label: "Entrar no sistema", link: loginLink },
    reason: "Você recebeu este e-mail como aviso de segurança da sua conta."
  });

export const staffWelcomeMail = (name: string, roleLabel: string, email: string, loginLink: string): MailBody =>
  build("Bem-vindo à Plataforma Ingressa", {
    preheader: "Sua conta foi criada. Veja como entrar.",
    area: "Plataforma Ingressa",
    title: "Sua conta está pronta",
    name,
    paragraphs: [`Uma conta foi criada para você na Plataforma Ingressa, o sistema de atendimento e acompanhamento ${ofBrand()}.`, "A senha de acesso foi definida por quem criou a sua conta e não é enviada por e-mail. Se ainda não a recebeu, use “Esqueci minha senha” na tela de entrada para criar a sua."],
    facts: [["Perfil", roleLabel], ["Usuário", email]],
    button: { label: "Entrar no sistema", link: loginLink },
    reason: "Você recebeu este e-mail porque uma conta foi criada com o seu endereço."
  });

// a person invited to the team (setup assistant, Equipe): the single-use link to create the password
export const staffInviteMail = (name: string, roleLabel: string, link: string, days: number): MailBody =>
  build(`Convite para a equipe ${ofBrand()}`, {
    preheader: "Crie a sua senha para entrar no sistema.",
    area: "Plataforma Ingressa",
    title: "Você foi convidado para a equipe",
    name,
    paragraphs: [`Você foi convidado para a Plataforma Ingressa, o sistema de atendimento e acompanhamento ${ofBrand()}, como **${roleLabel}**.`, `Crie a sua senha pelo link abaixo. Ele vale por **${days} dias** e só pode ser usado uma vez.`],
    button: { label: "Criar a minha senha", link },
    reason: "Você recebeu este e-mail porque a administração cadastrou você na equipe. Se não esperava este convite, ignore esta mensagem."
  });

// ESP-021: a batch of slips waits for the approver. Only the polo, the month, how many students and the total: no name, no PDF.
export const billetApprovalMail = (name: string, polo: string, month: string, students: number, total: string, link: string): MailBody =>
  build(`Lote de boletos do polo ${polo} (${month}) aguardando aprovação`, {
    preheader: `${students} aluno(s), ${total}. Nada é enviado antes da sua aprovação.`,
    area: "Plataforma Ingressa",
    title: "Lote de boletos aguardando aprovação",
    name,
    paragraphs: [`O lote de boletos do polo ${polo} (${month}) está pronto e aguarda a sua aprovação.`, "Abra o lote no CRM para ver a amostra das mensagens e aprovar ou recusar. Nada é enviado antes da aprovação."],
    facts: [["Polo", polo], ["Mês", month], ["Alunos", String(students)], ["Total", total]],
    button: { label: "Abrir o lote", link },
    reason: "Você recebeu este e-mail porque está na lista de quem aprova os lotes de boletos."
  });

// ESP-024 part E: the approver is asked to approve the access to the SIAA in the authenticator of the phone. Only the request and the warning
// (the same text of the bell), one link made from FRONTEND_URL; no student, no amount, never a code of the second factor.
export const billetCollectAlertMail = (name: string, text: string, link: string): MailBody =>
  build("Aviso do CRM: aprovação pendente", {
    preheader: "Um pedido de aprovação no autenticador. Se você não iniciou o acesso, não aprove.",
    area: "Plataforma Ingressa",
    title: "Aprovação pendente no autenticador",
    name,
    paragraphs: [text],
    button: { label: "Abrir a janela no CRM", link },
    reason: "Você recebeu este e-mail porque está na lista de quem aprova o acesso ao SIAA para a coleta dos boletos."
  });

// ESP-021 2C: the slips of a tutor's number paused (only counts and the tutor's name, never a student's data)
export const billetSenderPausedMail = (name: string, tutor: string, reason: string, waiting: number, link: string): MailBody =>
  build(`Boletos pausados no número do tutor ${tutor}`, {
    preheader: `${waiting} boleto(s) aguardam na fila. Só o administrador retoma.`,
    area: "Plataforma Ingressa",
    title: "Envio de boletos pausado em um número",
    name,
    paragraphs: [`O envio de boletos pelo número do tutor ${tutor} foi pausado por segurança. O atendimento normal do número continua.`, "Confira o número na área Boletos. A retomada é manual, só pelo administrador, com um motivo registrado."],
    facts: [["Tutor", tutor], ["Motivo", reason], ["Boletos na fila", String(waiting)]],
    button: { label: "Abrir a área Boletos", link },
    reason: "Você recebeu este e-mail porque é administrador do sistema."
  });

export const testMail = (): MailBody =>
  build("Plataforma Ingressa: e-mail de teste", {
    preheader: "O envio de e-mails do sistema está funcionando.",
    area: "Plataforma Ingressa",
    title: "O envio de e-mails está funcionando",
    name: "",
    paragraphs: ["Esta mensagem confirma que a conta de e-mail configurada consegue enviar mensagens do sistema.", "Os e-mails reais (redefinição de senha, convite do Portal do Aluno e avisos) usam este mesmo modelo."],
    facts: [["Enviado em", when(new Date())]],
    reason: "Você recebeu este e-mail porque um administrador pediu um teste em Configurações > E-mail."
  });

export const followUpMail = (name: string, items: Array<{ id: number; student: string; course: string; businessDays: number }>, listUrl: string): MailBody => {
  const urgent = items.some(i => i.businessDays > 2);
  const first = items.slice(0, 5).map(i => `**${i.student}** · ${i.course}`);
  return build(urgent ? `Urgente: ${items.length} resultado(s) de atendimento sem atualização` : `Registre o resultado de ${items.length === 1 ? "1 atendimento" : `${items.length} atendimentos`}`, {
    preheader: "Informe se a pessoa se matriculou para manter a carteira atualizada.",
    area: "Análise curricular",
    title: urgent ? "Resultados sem atualização há mais de 2 dias úteis" : "Registre o resultado do atendimento",
    name,
    paragraphs: [
      items.length === 1 ? "Já se passaram 24 horas desde a entrega desta análise. Informe se o candidato se matriculou." : `Já se passaram 24 horas desde a entrega de ${items.length} análises. Informe se os candidatos se matricularam.`,
      ...first,
      ...(items.length > 5 ? [`E mais ${items.length - 5}.`] : [])
    ],
    button: { label: "Registrar os resultados", link: listUrl },
    notes: ["Escolha Matriculou, Não se matriculou (com o motivo) ou Reanálise, que programa um novo retorno em 24 horas."],
    reason: "Você recebeu este e-mail porque entregou estas análises e o resultado ainda não foi informado."
  });
};

// ------------------------------------------------------------------ student portal

// invitation to the student portal (first access) and the recovery link of the student's password
export const studentLinkMail = (kind: "invite" | "reset", name: string, link: string, expires: string): MailBody => {
  const invite = kind === "invite";
  return build(invite ? "Seu acesso ao Portal do Aluno" : "Redefinir a senha do Portal do Aluno", {
    preheader: invite ? "Crie a sua senha e acompanhe a sua situação acadêmica." : `Use o link para criar uma nova senha. Ele vale por ${expires}.`,
    area: "Portal do Aluno",
    title: invite ? "Seu acesso ao Portal do Aluno está liberado" : "Crie uma nova senha",
    name,
    paragraphs: invite
      ? ["A sua equipe acadêmica liberou o seu acesso ao Portal do Aluno, onde você acompanha a sua situação acadêmica e a previsão de formatura.", `Crie a sua senha pelo link abaixo. Ele vale por **${expires}** e só pode ser usado uma vez.`]
      : ["Recebemos um pedido para criar uma nova senha no Portal do Aluno.", `O link abaixo vale por **${expires}** e só pode ser usado uma vez.`],
    button: { label: invite ? "Criar a minha senha" : "Criar nova senha", link },
    notes: [invite ? "Você entra com o seu RGM e a senha que criar agora." : "Se você não fez este pedido, pode ignorar esta mensagem: a sua senha continua a mesma."],
    reason: invite ? "Você recebeu este e-mail porque a sua equipe acadêmica cadastrou o seu endereço no Portal do Aluno." : "Você recebeu este e-mail porque alguém pediu a redefinição de senha do Portal do Aluno para este endereço."
  });
};

export const studentActivatedMail = (name: string, rgm: string, portalLink: string, at: Date = new Date()): MailBody =>
  build("Seu acesso ao Portal do Aluno foi ativado", {
    preheader: "Sua senha foi criada. Você já pode entrar.",
    area: "Portal do Aluno",
    title: "Acesso ativado",
    name,
    paragraphs: ["A sua senha do Portal do Aluno foi criada e o seu acesso está ativo. Por ele você consulta a sua análise acadêmica e acompanha as atualizações."],
    facts: [["RGM", rgm], ["Quando", when(at)]],
    alert: "**Não foi você?** Fale com a sua equipe acadêmica para bloquear o acesso.",
    button: { label: "Abrir o Portal do Aluno", link: portalLink },
    reason: "Você recebeu este e-mail como confirmação de segurança do seu acesso."
  });

export const studentAnalysisMail = (name: string, courseName: string, portalLink: string): MailBody =>
  build("Sua análise acadêmica foi atualizada", {
    preheader: "Há uma nova versão da sua análise no Portal do Aluno.",
    area: "Portal do Aluno",
    title: "Sua análise acadêmica foi atualizada",
    name,
    paragraphs: ["A sua equipe acadêmica atualizou a sua análise. Entre no Portal do Aluno para ver a sua situação atual, o que ainda falta cursar e a previsão de formatura.", "A previsão é uma estimativa e pode mudar conforme aprovações, rematrícula e oferta de disciplinas."],
    facts: courseName ? [["Curso", courseName]] : undefined,
    button: { label: "Ver minha análise", link: portalLink },
    reason: "Você recebeu este e-mail porque tem acesso ao Portal do Aluno."
  });

// ------------------------------------------------------------------ affiliates

export const affiliateWelcomeMail = (name: string, link: string): MailBody =>
  build("Seu acesso à Central do Afiliado", {
    preheader: "Acompanhe suas indicações e baixe os materiais de divulgação.",
    area: "Central do Afiliado",
    title: "Bem-vindo à Central do Afiliado",
    name,
    paragraphs: [`Você agora faz parte do programa de indicação ${ofBrand()}. Na Central do Afiliado você acompanha as pessoas que indicou, vê as campanhas em andamento e baixa os materiais de divulgação.`, "O acesso é feito pelo link abaixo, que é só seu. Não o compartilhe."],
    button: { label: "Abrir a Central do Afiliado", link },
    reason: `Você recebeu este e-mail porque foi cadastrado como afiliado ${ofBrand()}.`
  });

// a person was referred (by the affiliate's portal or by the affiliate's link): the consultant and the administration know at once
export const affiliateReferralMail = (
  name: string,
  r: { affiliate: string; person: string; phone: string; course?: string | null; consultant?: string | null; alreadyKnown: boolean },
  leadLink: string,
  forConsultant: boolean
): MailBody =>
  build(`${r.alreadyKnown ? "Nova indicação (já estava no CRM)" : "Nova indicação"}: ${r.person}`, {
    preheader: `${r.affiliate} indicou ${r.person}. Faça o primeiro contato pelo WhatsApp.`,
    area: "Plataforma Ingressa",
    title: r.alreadyKnown ? "Indicação de uma pessoa que já está no CRM" : "Nova indicação de afiliado",
    name,
    paragraphs: [
      `**${r.affiliate}** indicou **${r.person}**.${forConsultant ? " A pessoa está na coluna Indicações de afiliados, esperando o seu primeiro contato." : ""}`,
      ...(r.alreadyKnown ? ["Essa pessoa já estava no CRM: nada foi duplicado."] : [])
    ],
    facts: [
      ["Indicado por", r.affiliate],
      ["Nome", r.person],
      ["WhatsApp", r.phone],
      ...(r.course ? ([["Curso de interesse", r.course]] as Array<[string, string]>) : []),
      ["Consultor responsável", r.consultant || "Ainda sem responsável"]
    ],
    button: { label: "Abrir no CRM", link: leadLink },
    reason: forConsultant
      ? "Você recebeu este e-mail porque é o consultor responsável por este afiliado."
      : "Você recebeu este e-mail porque administra o sistema e acompanha as indicações dos afiliados."
  });

// ------------------------------------------------------------------ catalog (preview and test on the E-mail screen)

export interface MailTemplateInfo {
  key: string;
  title: string;
  audience: string;
  trigger: string;
  automatic: boolean;
  build: () => MailBody;
}

const SAMPLE_LINK = "https://chat.exemplo.edu.br/acesso/abc123";

export const MAIL_CATALOG: MailTemplateInfo[] = [
  { key: "password-reset", title: "Redefinir a senha", audience: "Equipe", trigger: "Quando a pessoa pede “Esqueci minha senha” na tela de entrada.", automatic: true, build: () => resetPasswordMail("Maria Souza", SAMPLE_LINK, 30) },
  { key: "password-changed", title: "Senha alterada", audience: "Equipe", trigger: "Logo depois que a pessoa cria a nova senha pelo link do e-mail.", automatic: true, build: () => passwordChangedMail("Maria Souza", SAMPLE_LINK) },
  { key: "staff-welcome", title: "Boas-vindas à equipe", audience: "Equipe", trigger: "Quando um administrador cria uma conta nova com e-mail.", automatic: true, build: () => staffWelcomeMail("Maria Souza", "Consultor", "maria.souza@exemplo.edu.br", SAMPLE_LINK) },
  { key: "staff-invite", title: "Convite para a equipe", audience: "Equipe", trigger: "Quando a administração convida uma pessoa (assistente de implantação ou Equipe).", automatic: true, build: () => staffInviteMail("Maria Souza", "Consultor", "https://exemplo.com/redefinir-senha/abc", 7) },
  { key: "student-invite", title: "Convite do Portal do Aluno", audience: "Aluno", trigger: "Quando a equipe envia o convite pela tela Alunos do portal.", automatic: true, build: () => studentLinkMail("invite", "João Pereira", SAMPLE_LINK, "7 dias") },
  { key: "student-reset", title: "Nova senha do Portal do Aluno", audience: "Aluno", trigger: "Quando o aluno pede a recuperação da senha no portal, ou a equipe reenvia o acesso.", automatic: true, build: () => studentLinkMail("reset", "João Pereira", SAMPLE_LINK, "1 hora") },
  { key: "student-activated", title: "Acesso do aluno ativado", audience: "Aluno", trigger: "Quando o aluno cria a senha pelo convite.", automatic: true, build: () => studentActivatedMail("João Pereira", "44868774", SAMPLE_LINK) },
  { key: "student-analysis", title: "Análise atualizada", audience: "Aluno", trigger: "Quando a equipe publica uma nova versão da análise de um aluno que já ativou o portal.", automatic: true, build: () => studentAnalysisMail("João Pereira", "Pedagogia (Licenciatura)", SAMPLE_LINK) },
  { key: "follow-up", title: "Retorno de matrícula (24 h)", audience: "Equipe", trigger: "Quando o resultado de uma análise curricular continua sem resposta 24 h depois da entrega; repete nos dias úteis, de manhã e à tarde.", automatic: true, build: () => followUpMail("Maria Souza", [{ id: 1, student: "Raimunda Exemplo", course: "CST em Gestão Pública", businessDays: 1 }, { id: 2, student: "João Pereira", course: "Pedagogia (Licenciatura)", businessDays: 3 }], SAMPLE_LINK) },
  { key: "affiliate-welcome", title: "Boas-vindas ao afiliado", audience: "Afiliado", trigger: "Enviado manualmente pelo botão “Enviar acesso por e-mail” do afiliado.", automatic: false, build: () => affiliateWelcomeMail("Carlos Lima", SAMPLE_LINK) },
  { key: "affiliate-referral", title: "Nova indicação de afiliado", audience: "Consultor e administração", trigger: "Quando um afiliado indica alguém pela Central do Afiliado ou pelo link de indicação.", automatic: true, build: () => affiliateReferralMail("Maria Souza", { affiliate: "Carlos Lima", person: "Ana Pereira", phone: "+55 (69) 99999-0000", course: "Pedagogia (Licenciatura)", consultant: "Maria Souza", alreadyKnown: false }, SAMPLE_LINK, true) },
  { key: "billet-approval", title: "Lote de boletos aguardando aprovação", audience: "Aprovador dos boletos", trigger: "Quando o administrador envia um lote de boletos para aprovação (área Boletos). Só contagens e o total, sem nomes.", automatic: true, build: () => billetApprovalMail("Maria Souza", "Centro", "janeiro de 2027", 120, "R$ 23.880,00", SAMPLE_LINK) },
  { key: "billet-collect-alert", title: "Aprovação pendente do acesso ao SIAA", audience: "Aprovador dos boletos", trigger: "Perto do começo de uma janela de coleta, ou quando o agente avisa que a sessão caiu ou pede o 2º fator (no máximo 3 por janela, das 7h às 21h). Só o pedido e o aviso, sem dados de alunos.", automatic: true, build: () => billetCollectAlertMail("Maria Souza", "Aprove o acesso ao SIAA no autenticador para a coleta do polo Centro, janela até 11:30. Janela criada por Ana Lima. Se você não iniciou o acesso ao SIAA agora, não aprove e avise o administrador.", SAMPLE_LINK) },
  { key: "billet-sender-paused", title: "Boletos pausados em um número", audience: "Administração", trigger: "Quando o envio de boletos pelo número de um tutor pausa sozinho (falhas, saídas, sem entrega, número trocado, bloqueio ou desconexão). Só contagens e o nome do tutor.", automatic: true, build: () => billetSenderPausedMail("Maria Souza", "João Lima", "falhas seguidas de envio", 12, SAMPLE_LINK) },
  { key: "mail-test", title: "E-mail de teste", audience: "Administração", trigger: "Botão “Enviar e-mail de teste” em Configurações > E-mail.", automatic: false, build: () => testMail() }
];
