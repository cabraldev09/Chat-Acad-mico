// Lists every API route with who can call it, read from the route files. Run: node scripts/audit-routes.js
// The point is the "review" list: routes that change data and only ask for a login (any role, any person's data).
const fs = require("fs");
const path = require("path");

// The routes of one file's text: method, path, who may call it and the checks of scope before the controller.
// A guard is a middleware name before the controller (`canAccessLead`, or `TutoringIssue.academicManagement` from a controller).
const routesOf = (text, file = "") => {
  const out = [];
  const flat = text.replace(/\n\s+/g, " ");
  const re = /\b(?:r|\w*Routes?|router)\.(get|post|put|patch|delete)\(\s*(["'`])([^"'`]+)\2\s*,([^;]*)\);/g;
  let m;
  while ((m = re.exec(flat))) {
    const args = m[4].split(",").map(s => s.trim()).filter(Boolean);
    const guards = args.slice(0, -1).filter(a => /^[a-zA-Z]+(\.[a-zA-Z]+)?$/.test(a));
    const who = guards.includes("isAuthApi") ? "token da API" : guards.includes("isSystemAdmin") ? "admin" : guards.includes("isAdmin") ? "gestão" : guards.includes("isManager") ? "gestão" : guards.includes("isAuth") ? "logado" : "público";
    const scoped = guards.filter(g => !["isAuth", "isAdmin", "isSystemAdmin", "isManager", "cached"].includes(g) && !g.startsWith("upload") && !g.startsWith("rateLimit"));
    out.push({ file, method: m[1].toUpperCase(), path: m[3], who, scoped: scoped.join(", ") });
  }
  return out;
};

const mut = r => r.method !== "GET";

// The routes of src/routes/internalRoutes.ts are NOT public: they live in a second server (internal port, never published, never behind Caddy) and every one
// asks for the internal secret (INTERNAL_API_SECRET, constant-time comparison) before anything else. They have no user login on purpose: the caller is the other
// container. Each one needs a reason here; a new internal route without one fails the audit.
const INTERNAL_FILE = "internalRoutes.ts";
const INTERNAL_REASONS = {
  "POST /provider/:method": "contêiner whatsapp: a API pede uma operação das sessões QR Code (enviar, estado, contatos...). Só nomes que o provedor real tem; só o contêiner líder responde",
  "POST /hook/:name": "contêiner whatsapp: a API avisa quem enviou uma mensagem e que um atendente assumiu a conversa (estado que fica na memória deste contêiner)",
  "POST /channel/:action": "contêiner whatsapp: iniciar ou parar o canal que funciona por consulta (Telegram), que só um processo pode consultar",
  "GET /health": "os dois contêineres (cada um no seu servidor interno): papel e saúde; no whatsapp também se é o líder das sessões e a memória, que a Prontidão da API mostra",
  "POST /health": "os dois contêineres: o mesmo que GET /health, para o cliente interno",
  "POST /events": "contêiner api: recebe um aviso de tela do contêiner whatsapp (QR Code novo, estado, mensagem, tique) e o entrega pelo socket.io com as mesmas regras de visão de hoje"
};
// the routes to review: they change data (POST, PUT, PATCH, DELETE) and ask only for the login, with no check of profile or scope
const reviewOf = rows => rows.filter(r => r.who === "logado" && mut(r) && !r.scoped);
const keyOf = r => `${String(r.method).toUpperCase()} ${r.path}`;

// missing: routes to review that are not in the approved list (a new hole until someone checks it);
// stale: entries of the list that are no longer a route to review (removed, renamed or now protected by a middleware)
const checkAllowList = (review, allow) => {
  const approved = new Set(allow.map(keyOf));
  const current = new Set(review.map(keyOf));
  return {
    missing: review.filter(r => !approved.has(keyOf(r))),
    stale: allow.filter(a => !current.has(keyOf(a)))
  };
};

// each entry: { method, path, reason }. The reason says why only the login is enough (a check inside the controller, the person's own data...)
const readAllowList = (file = path.join(__dirname, "audit-routes-allow.json")) => {
  const list = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!Array.isArray(list)) throw new Error("audit-routes-allow.json: esperava uma lista");
  list.forEach(a => {
    if (!a || !a.method || !a.path || !String(a.reason || "").trim()) throw new Error(`audit-routes-allow.json: cada item precisa de method, path e reason (${JSON.stringify(a)})`);
  });
  return list;
};

module.exports = { routesOf, reviewOf, checkAllowList, readAllowList, keyOf };

function main() {
const dir = path.join(__dirname, "../src/routes");
const rows = [];
fs.readdirSync(dir).filter(f => f.endsWith(".ts")).forEach(file => {
  rows.push(...routesOf(fs.readFileSync(path.join(dir, file), "utf8"), file));
});
const review = reviewOf(rows);
const allow = readAllowList();
const count = k => rows.filter(r => r.who === k && r.file !== INTERNAL_FILE).length;
console.log(`# Rotas da API (${rows.length})\n`);
console.log(`Públicas: ${count("público")} · logado (qualquer perfil): ${count("logado")} · gestão: ${count("gestão")} · admin: ${count("admin")} · internas (porta interna, só com o segredo): ${rows.filter(r => r.file === INTERNAL_FILE).length}\n`);
// the rule of the data behind the routes: who sees which leads (middleware/scope.ts). Written here so the generated file keeps it.
console.log(`## Quem vê quais leads no CRM (middleware/scope.ts)

| Perfil | Vê |
|---|---|
| admin | todos os leads, de todos os polos |
| coordenacao | só os leads dos polos em que está (Polos e equipes); sem polo, nenhum. Um lead ainda sem polo fica com a administração |
| consultor | só os leads em que é o responsável. Com a **fila comum** ligada (\`crm_queue_mode\`, desligada por padrão) também lê, como cartão sem CPF/documentos/anotações, os leads novos sem dono; para agir neles precisa **assumir** antes (\`POST /leads/:id/claim\`) |
| tutor, academico | os leads em que é o responsável e os alunos dados a ele (Ambientação e Alunos da tutoria: também os do seu polo ainda sem tutor) |
| relacionamento | só os matriculados dos polos em que está; sem polo, nenhum |

A mesma regra vale nas telas do CRM de leads: lista, quadro, busca, ficha do lead e o que pende dela (atividades, tarefas, propostas,
cobranças, documentos), contagens do Painel do CRM, novos para conferir, tarefas da equipe, Relatório do CRM (CSV), Matrículas
realizadas, comissões, Alunos da tutoria e Avisos da tutoria, Retenção e os avisos em tempo real de lead, risco e satisfação.
A coordenação continua com os poderes da gestão (\`isAdminReq\`): o que muda é o que ela vê. Ela só muda a equipe e os dados (cidades
atendidas, nome, exclusão, importação) dos polos em que está.

## Análises, alunos do portal e conexões por polo (helpers/PoloAccess.ts)

| Perfil | Análises curriculares e acadêmicas, alunos do portal | Conexões (WhatsApp, Telegram...) e QR Code |
|---|---|---|
| admin | todos | todas; vê o QR Code |
| coordenacao | as dos polos em que está e as que ela mesma fez; análise ou aluno sem polo é da administração. Sem polo, só o que ela fez | só as conexões cujo dono é pessoa dos seus polos (ou ela mesma); conexão sem dono (a da instituição) é da administração; **nunca recebe o QR Code** (só a administração e o dono do número) |
| tutor, consultor | sem mudança | sem mudança (os números compartilhados e o próprio) |

- A regra vale na lista, na ficha, no arquivo (download), no reenvio de proposta e convite, na edição, na exclusão e nos eventos em tempo real
  (\`whatsapp\`, \`whatsappSession\`, \`safety\`, \`whatsappAlert\`).
- A análise acadêmica segue o aluno do portal ou o lead (o polo vem deles); a curricular tem polo próprio. A coordenação só cria análise ou aluno nos seus polos
  e só cria ou repassa conexão para pessoas dos seus polos.
- Os "boletins" do pedido (\`/commercial-grades\`) são o catálogo de grades dos cursos: não têm pessoa nem polo e não entraram.
- Fora desta regra: afiliados (não têm polo) e a lista de usuários.
- Gestão da equipe e dos polos (\`/team\`, \`/team/polos\`, \`/team/polos/:id\`, \`POST /team/:userId/transfer\`; services/TeamServices/TeamOverview.ts):
  só a gestão. A coordenação vê as pessoas dos seus polos e as que ainda não têm polo, só os leads dos seus polos contam nos números e na
  transferência de carteira, e o detalhe de um polo de fora é recusado.

## Conversas, contatos, metas e painéis por polo (helpers/TicketPoloScope.ts)

| Perfil | Conversas e contatos |
|---|---|
| admin | todos |
| coordenacao | as conversas dadas a ela e as dos seus polos: fila de um dos seus polos ou contato que é lead de um deles. Conversa sem polo (fila sem polo e contato que não é lead dos seus polos) fica com a administração. Sem polo, nenhuma |
| relacionamento | as conversas dadas a ele e as dos alunos matriculados dos seus polos (a fila do Relacionamento não tem polo) |
| consultor, tutor, academico | sem mudança: as próprias e as que esperam nas suas filas |

- A regra vale no backend em todas as portas:
  - lista, busca e contagens (\`ListTicketsService\`);
  - conversa, mensagens, alterar, excluir e marcar como lida (\`assertTicketAccess\`, \`readAll\`);
  - tempo real (\`joinChatBox\`, \`ticket\`, \`appMessage\`, \`typing\`, \`aiHandoff\`, \`handoffAlert\`);
  - contatos: lista, planilha, ficha, busca por número (\`POST /contact\`) e exclusão.
- **Conversa sem polo é da administração (triagem de entrada):** o primeiro contato no número compartilhado, antes de virar lead
  com polo, não aparece para nenhuma coordenação; a coordenação sem polo vinculado não vê nenhuma conversa nem contato. Antes de
  liberar a coordenação, confira os vínculos de polo (Polos e equipes).
- **Avisos com dados de pessoas** vão à administração e só à coordenação do polo envolvido (\`managerIdsOfPolos\`,
  \`managerIdsOfUser\`); lead ou análise sem polo, só à administração:
  - lead encaminhado pela IA, prazo escalado e treinamento sugerido (sino);
  - indicação de afiliado (e-mail com nome, telefone e curso; \`ReferralNotice\`);
  - ambientação atrasada (sino com o nome do aluno; \`OnboardingSla\`);
  - retorno da análise curricular sem resposta há dois dias úteis (e-mail e tempo real com os candidatos; \`FollowUpAlert\`).
- **Metas:** todos os logados leem as metas de todos os polos e consultores (\`GET /goals\`, \`/goals/polos\`,
  \`/dashboard/polos-progress\`; decisão do dono registrada em 2026-11-25). A coordenação muda só:
  - a linha dos seus polos (e não cria polo pela importação);
  - metas de equipe em que todas as pessoas estão nos seus polos.

  O ciclo inteiro (criar, datas, excluir, repetir, adiar, dias úteis) é da administração.
- **Painéis** (\`/dashboard\`, \`/dashboard/management\`, \`/dashboard/manager\`, \`/dashboard/management/feedback\`):
  - a coordenação vê os números dos seus polos;
  - em \`/dashboard/manager\`, as metas de todos os polos continuam visíveis;
  - estatísticas de consultores e "Equipe agora": coordenação sem polo não vê ninguém.

## Agendamentos, campanhas e listas de contatos por polo (helpers/ListScope.ts)

| Perfil | Vê e usa |
|---|---|
| admin | todos |
| coordenacao | os agendamentos que fez e os de contatos dos seus polos; as listas que criou ou cujas pessoas estão TODAS nos seus polos; as campanhas que criou ou feitas com essas listas. Pessoa que não é lead nem contato de nenhum polo (número colado) é da administração. Sem polo, só o que ela mesma criou |
| consultor, tutor | sem mudança (o consultor vê as listas e campanhas como antes; o tutor só o que criou) |

- A regra vale no SQL da lista e em abrir, editar, apagar, cancelar, exportar, iniciar, pausar, duplicar, testar, relatório e eventos em tempo real
  (\`schedule\`, \`campaign\`, \`contactList\`).
- A coordenação só coloca em lista (do CRM ou número colado) pessoas dos seus polos; o resto fica de fora (\`outOfScope\` na resposta).
- Ao iniciar uma campanha da coordenação, os destinatários são conferidos de novo contra os polos de quem a criou: quem entrou na lista depois e é de outro polo não recebe.
- Fora desta regra (continua como estava): afiliados e a lista de usuários.

Com agendamentos, campanhas e listas isolados, a trava "não crie usuários de coordenação nem de relacionamento para franquias diferentes" depende
só dos itens acima e das outras áreas da coordenação (análises, alunos do portal, boletins e conexões: ESP-011).
`);
console.log("## Públicas (sem login)\n");
rows.filter(r => r.who === "público" && r.file !== INTERNAL_FILE).forEach(r => console.log(`- ${r.method} ${r.path} (${r.file})`));
console.log("\n## Internas (só com o segredo interno, em porta que não é publicada)\n");
const internal = rows.filter(r => r.file === INTERNAL_FILE);
internal.forEach(r => console.log(`- ${r.method} /internal${r.path} (${r.file}): ${INTERNAL_REASONS[`${r.method} ${r.path}`] || "SEM MOTIVO, falta conferir"}`));
console.log("\n## Alteram dados e só pedem login: conferidas uma a uma (scripts/audit-routes-allow.json)\n");
const reasons = new Map(allow.map(a => [keyOf(a), a.reason]));
review.forEach(r => console.log(`- ${r.method} ${r.path} (${r.file}): ${reasons.get(keyOf(r)) || "SEM MOTIVO, falta conferir"}`));
console.log("\n## Alteram dados com checagem de escopo\n");
rows.filter(r => r.who === "logado" && mut(r) && r.scoped).forEach(r => console.log(`- ${r.method} ${r.path} → ${r.scoped}`));
console.log("\n## Painel da gestão (admin e coordenação)\n");
rows.filter(r => r.who === "gestão" && r.path.startsWith("/dashboard/")).forEach(r => console.log(`- ${r.method} ${r.path} (${r.file})`));

// The CI fails (exit 1) on a new route that changes data with only the login, and on an entry of the list that no longer exists.
// The messages go to stderr: `node scripts/audit-routes.js > ../docs/ROTAS.md` keeps only the document.
const { missing, stale } = checkAllowList(review, allow);
internal.filter(r => !INTERNAL_REASONS[`${r.method} ${r.path}`]).forEach(r => { console.error(`ERRO: ${r.method} /internal${r.path} (${INTERNAL_FILE}) não tem motivo em INTERNAL_REASONS (scripts/audit-routes.js).`); process.exitCode = 1; });
Object.keys(INTERNAL_REASONS).filter(k => !internal.some(r => `${r.method} ${r.path}` === k)).forEach(k => { console.error(`ERRO: ${k} está em INTERNAL_REASONS mas não é mais uma rota interna.`); process.exitCode = 1; });
if (missing.length || stale.length) {
  missing.forEach(r => console.error(`ERRO: ${r.method} ${r.path} (${r.file}) altera dados e só pede login. Proteja a rota (isManager, isAdmin, canAccess...) ou, se a checagem está no controller, ponha-a em scripts/audit-routes-allow.json com o motivo.`));
  stale.forEach(a => console.error(`ERRO: ${a.method} ${a.path} está em scripts/audit-routes-allow.json mas não é mais uma rota só com login. Tire-a da lista.`));
  process.exitCode = 1;
}
}

if (require.main === module) main();
