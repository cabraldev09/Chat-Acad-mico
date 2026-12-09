import { ApiCaller, ApiScope, hasScope } from "../../helpers/ApiTokens";
import { TASK_TYPES } from "../../helpers/LeadTaskTypes";
import { ROLES, Role } from "../../helpers/Roles";
import { INSTRUCTIONS_MAX, OPTIONAL_TOOLS } from "../AiServices/AgentOptions";

// The tools of the MCP server (docs/API-V1.md, "Servidor MCP"). Two kinds of caller:
//   - a token of the API v1: each tool asks for the same scope as the API v1 route that does the same thing, and reaches only the token's
//     polos. A tool with no `scope` needs a person (a role) and is never offered to a token.
//   - a person signed in through OAuth ("Conectar um assistente de IA"): each tool lists the roles that may use it, the data is limited
//     exactly as in the app (middleware/scope, canAccessTicket...), and a tool that changes data needs the "mcp:write" permission.
// This file has no database: the definitions, the check of the arguments, the Portuguese messages and the closed list of the fields of
// a lead that may leave (the security tests read it from dist).

export type McpCaller =
  | { kind: "token"; tokenId: number | null; scopes: string[]; poloIds: number[] | null }
  | { kind: "user"; userId: number; role: Role; scopes: string[]; grantId: number };

// the old shape (an ApiCaller) still counts as a token
export const asCaller = (c: any): McpCaller =>
  c && (c.kind === "token" || c.kind === "user") ? c : { kind: "token", tokenId: c?.id ?? null, scopes: (c?.scopes || []).map(String), poloIds: c?.poloIds ?? null };
export const tokenCaller = (c: ApiCaller): McpCaller => ({ kind: "token", tokenId: c.id, scopes: c.scopes, poloIds: c.poloIds });

export interface McpToolDef {
  name: string;
  title: string;
  description: string;
  // the scope of a token of the API v1; undefined = only with a person's account
  scope?: ApiScope;
  // the roles that may use it with a person's account
  roles: readonly Role[];
  inputSchema: Record<string, any>;
  // annotations of the MCP spec: a client may ask the person before a tool that changes data
  annotations: { readOnlyHint: boolean; destructiveHint: boolean };
}

const ALL = ROLES;
const SALES_AND_TUTORING: Role[] = ["admin", "coordenacao", "consultor", "tutor"];
const MANAGERS: Role[] = ["admin", "coordenacao"];
const READ = { readOnlyHint: true, destructiveHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false };

const leadId = { type: "integer", minimum: 1, description: "O id do lead (vem de buscar_lead)." };
const agenteId = { type: "integer", minimum: 1, description: "O id do agente (vem de listar_agentes)." };
const obj = (properties: Record<string, any>, required: string[] = []) => ({ type: "object", properties, ...(required.length ? { required } : {}), additionalProperties: false });

export const MCP_TOOLS: McpToolDef[] = [
  // ------------------------------------------------------------------ leads
  {
    name: "buscar_lead",
    title: "Buscar lead",
    description: "Procura leads pelo pedaço do nome ou do telefone (pelo menos 3 letras ou 4 dígitos). Devolve o id, a etapa, o funil, o polo, o curso e o id do responsável. Nome, telefone, e-mail e CPF não saem do sistema.",
    scope: "leads:read",
    roles: ALL,
    inputSchema: obj({
      busca: { type: "string", minLength: 3, maxLength: 80, description: "Pedaço do nome ou do telefone." },
      limite: { type: "integer", minimum: 1, maximum: 20, description: "Quantos leads devolver (até 20; padrão 10)." }
    }, ["busca"]),
    annotations: READ
  },
  {
    name: "ver_lead",
    title: "Ver lead",
    description: "Mostra um lead: etapa, curso, polo, responsável, etiquetas, a próxima tarefa (tipo e prazo) e a data da última atividade. Sem nome, telefone, e-mail ou CPF.",
    scope: "leads:read",
    roles: ALL,
    inputSchema: obj({ leadId }, ["leadId"]),
    annotations: READ
  },
  {
    name: "mover_etapa",
    title: "Mover lead de etapa",
    description: "Move um lead para outra etapa do funil, pelo id da etapa ou pela chave (por exemplo proposal). Nunca matricula: a etapa de matrícula é recusada, porque a matrícula é confirmada só no sistema. Etapa de perda pede o motivo. Atenção: a etapa nova pode disparar automações já configuradas pela equipe (que podem mandar mensagem ao lead); confirme com a pessoa.",
    scope: "leads:write",
    roles: SALES_AND_TUTORING,
    inputSchema: obj({
      leadId,
      etapaId: { type: "integer", minimum: 1, description: "O id da etapa de destino (vem de ver_funil)." },
      chave: { type: "string", maxLength: 60, description: "A chave da etapa dentro do funil do lead, no lugar do id." },
      motivoPerda: { type: "string", maxLength: 200, description: "Obrigatório quando a etapa é de perda." }
    }, ["leadId"]),
    annotations: WRITE
  },
  {
    name: "atribuir_responsavel",
    title: "Atribuir responsável",
    description: "Passa o lead para outra pessoa da equipe. Só a gestão passa para outra pessoa; o consultor só pode ficar com o lead para si.",
    scope: "leads:write",
    roles: ["admin", "coordenacao", "consultor"],
    inputSchema: obj({ leadId, responsavelId: { type: "integer", minimum: 1, description: "O id da pessoa que fica com o lead." } }, ["leadId", "responsavelId"]),
    annotations: WRITE
  },
  {
    name: "adicionar_etiqueta",
    title: "Adicionar etiqueta",
    description: "Coloca no lead uma etiqueta que já existe (pelo nome ou pelo id). Não cria etiqueta nova.",
    roles: SALES_AND_TUTORING,
    inputSchema: obj({
      leadId,
      etiqueta: { type: "string", minLength: 1, maxLength: 60, description: "O nome da etiqueta, como aparece no sistema." },
      etiquetaId: { type: "integer", minimum: 1, description: "O id da etiqueta, no lugar do nome." }
    }, ["leadId"]),
    annotations: WRITE
  },
  {
    name: "remover_etiqueta",
    title: "Remover etiqueta",
    description: "Tira uma etiqueta do lead (pelo nome ou pelo id). A etiqueta continua existindo no sistema.",
    roles: SALES_AND_TUTORING,
    inputSchema: obj({
      leadId,
      etiqueta: { type: "string", minLength: 1, maxLength: 60, description: "O nome da etiqueta." },
      etiquetaId: { type: "integer", minimum: 1, description: "O id da etiqueta, no lugar do nome." }
    }, ["leadId"]),
    annotations: WRITE
  },
  {
    name: "adicionar_nota",
    title: "Adicionar anotação",
    description: "Escreve uma anotação no histórico do lead. Não escreva dados pessoais (CPF, telefone, endereço) na anotação.",
    scope: "notes:write",
    roles: ALL,
    inputSchema: obj({ leadId, texto: { type: "string", minLength: 1, maxLength: 2000, description: "O texto da anotação." } }, ["leadId", "texto"]),
    annotations: WRITE
  },
  // ------------------------------------------------------------------ tasks
  {
    name: "criar_tarefa",
    title: "Criar tarefa",
    description: "Cria uma tarefa para um lead, com título e prazo. Sem responsável escolhido, a tarefa vai para o responsável do lead (ou para você). Só a gestão dá tarefa para outra pessoa.",
    scope: "tasks:write",
    roles: ALL,
    inputSchema: obj({
      leadId,
      titulo: { type: "string", minLength: 1, maxLength: 160, description: "O que fazer." },
      prazo: { type: "string", format: "date-time", description: "Data e hora no formato ISO, por exemplo 2026-12-10T14:00:00-04:00." },
      tipo: { type: "string", enum: [...TASK_TYPES], description: "O tipo da tarefa (padrão outro)." },
      responsavelId: { type: "integer", minimum: 1, description: "O id de quem faz a tarefa." }
    }, ["leadId", "titulo", "prazo"]),
    annotations: WRITE
  },
  {
    name: "listar_tarefas",
    title: "Listar tarefas",
    description: "Lista tarefas abertas: as suas (minhas), as atrasadas ou as de um lead. Com token, minhas não se aplica (use atrasadas ou leadId). Sai o tipo e o prazo, nunca o título (texto livre que pode ter nomes).",
    scope: "tasks:read",
    roles: ALL,
    inputSchema: obj({
      filtro: { type: "string", enum: ["minhas", "atrasadas", "todas"], description: "minhas (padrão), atrasadas ou todas as que você vê." },
      leadId: { ...leadId, description: "Só as tarefas deste lead." },
      limite: { type: "integer", minimum: 1, maximum: 50, description: "Quantas devolver (até 50; padrão 20)." }
    }),
    annotations: READ
  },
  {
    name: "concluir_tarefa",
    title: "Concluir tarefa",
    description: "Marca uma tarefa como feita (pelo id, que vem de listar_tarefas).",
    scope: "tasks:write",
    roles: ALL,
    inputSchema: obj({ tarefaId: { type: "integer", minimum: 1, description: "O id da tarefa." } }, ["tarefaId"]),
    annotations: WRITE
  },
  // ------------------------------------------------------------------ conversations
  {
    name: "listar_conversas",
    title: "Listar conversas",
    description: "Conta as conversas por situação (aberta, aguardando, encerrada) e por fila, e devolve os ids das mais recentes. Sem nomes nem telefones.",
    scope: "tickets:read",
    roles: ALL,
    inputSchema: obj({
      status: { type: "string", enum: ["open", "pending", "closed"], description: "Só esta situação." },
      filaId: { type: "integer", minimum: 1, description: "Só esta fila." },
      limite: { type: "integer", minimum: 1, maximum: 50, description: "Quantos ids devolver (até 50; padrão 20)." }
    }),
    annotations: READ
  },
  {
    name: "ler_conversa",
    title: "Ler conversa",
    description: "Lê as últimas mensagens da conversa mais recente de um lead, com os dados pessoais escondidos do mesmo jeito da fila de leituras: nomes viram [NOME]; CPF, telefone, e-mail e números longos viram marcadores.",
    scope: "readings:work",
    roles: ALL,
    inputSchema: obj({ leadId }, ["leadId"]),
    annotations: READ
  },
  {
    name: "transferir_conversa",
    title: "Transferir conversa",
    description: "Passa uma conversa para outra fila ou outra pessoa, com as mesmas regras do sistema. Não avisa o cliente e não envia mensagem. Para a tutoria, use o sistema.",
    roles: SALES_AND_TUTORING,
    inputSchema: obj({
      conversaId: { type: "integer", minimum: 1, description: "O id da conversa (vem de listar_conversas)." },
      filaId: { type: "integer", minimum: 1, description: "A fila de destino." },
      responsavelId: { type: "integer", minimum: 1, description: "A pessoa de destino (precisa estar na fila)." }
    }, ["conversaId"]),
    annotations: WRITE
  },
  // ------------------------------------------------------------------ management
  {
    name: "ver_funil",
    title: "Ver funil",
    description: "Mostra quantos leads há agora em cada etapa de um funil (o padrão, se não escolher), só dos leads que você vê.",
    scope: "leads:read",
    roles: ALL,
    inputSchema: obj({ funilId: { type: "integer", minimum: 1, description: "O id do funil (sem ele, o funil padrão)." } }),
    annotations: READ
  },
  {
    name: "ver_metas",
    title: "Ver metas",
    description: "Mostra a meta de matrículas do semestre atual por polo: alvo, feito (CRM mais os ajustes manuais), quanto falta e a previsão no ritmo atual.",
    scope: "indicators:read",
    roles: ALL,
    inputSchema: obj({}),
    annotations: READ
  },
  {
    name: "ver_indicadores",
    title: "Ver indicadores",
    description: "Os indicadores consolidados de um período (os mesmos de GET /api/v1/indicadores): leads, matrículas, conversão, tempos e origem. Consultores aparecem por código. Só a gestão.",
    scope: "indicators:read",
    roles: MANAGERS,
    inputSchema: obj({
      de: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Primeiro dia (AAAA-MM-DD; padrão: 30 dias atrás)." },
      ate: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Último dia (AAAA-MM-DD; padrão: hoje)." },
      poloId: { type: "integer", minimum: 1, description: "Só este polo." }
    }),
    annotations: READ
  },
  {
    name: "ver_desempenho",
    title: "Ver desempenho",
    description: "Resumo por pessoa da equipe dentro do que você vê: leads abertos, matrículas no período e tarefas atrasadas. O consultor vê só o próprio.",
    roles: ["admin", "coordenacao", "consultor"],
    inputSchema: obj({ dias: { type: "integer", minimum: 1, maximum: 90, description: "Período das matrículas, em dias (padrão 30)." } }),
    annotations: READ
  },
  // ------------------------------------------------------------------ automations, campaigns and posts
  {
    name: "listar_automacoes",
    title: "Listar automações",
    description: "Lista as automações das etapas do funil: em que etapa, quando rodam, o que fazem e se estão ligadas. Só a gestão.",
    roles: MANAGERS,
    inputSchema: obj({ funilId: { type: "integer", minimum: 1, description: "O id do funil (sem ele, o padrão)." } }),
    annotations: READ
  },
  {
    name: "ligar_desligar_automacao",
    title: "Desligar automação",
    description: "Desliga uma automação de etapa (ligar: false). Ligar uma automação é só pela tela, por uma pessoa. Só a gestão. Confirme com a pessoa antes e mande confirmar: true; sem isso nada muda.",
    roles: MANAGERS,
    inputSchema: obj({
      automacaoId: { type: "integer", minimum: 1, description: "O id da automação (vem de listar_automacoes)." },
      ligar: { type: "boolean", description: "Precisa ser false (desligar). Ligar só pela tela." },
      confirmar: { type: "boolean", description: "Precisa ser true: a pessoa confirmou a mudança." }
    }, ["automacaoId", "ligar", "confirmar"]),
    annotations: WRITE
  },
  {
    name: "criar_campanha_rascunho",
    title: "Criar rascunho de campanha",
    description: "Cria uma campanha como rascunho, sem data e sem envio. Quem envia é uma pessoa, pelo sistema, depois de conferir.",
    roles: SALES_AND_TUTORING,
    inputSchema: obj({
      nome: { type: "string", minLength: 1, maxLength: 120, description: "O nome da campanha." },
      objetivo: { type: "string", minLength: 3, maxLength: 300, description: "Para que serve o envio." },
      mensagem: { type: "string", minLength: 1, maxLength: 4000, description: "O texto da mensagem (rascunho)." },
      listaId: { type: "integer", minimum: 1, description: "A lista de contatos (opcional)." }
    }, ["nome", "objetivo", "mensagem"]),
    annotations: WRITE
  },
  {
    name: "agendar_post_rascunho",
    title: "Rascunho de publicação",
    description: "Cria uma publicação como rascunho (com a data sugerida, se houver). Nunca publica: uma pessoa revisa, coloca a mídia e agenda no sistema. Só a gestão.",
    roles: MANAGERS,
    inputSchema: obj({
      rede: { type: "string", enum: ["instagram", "facebook", "tiktok"], description: "A rede." },
      tipo: { type: "string", enum: ["image", "carousel", "reel", "story", "text", "video"], description: "O formato (padrão: image no Instagram, text no Facebook, video no TikTok)." },
      legenda: { type: "string", minLength: 1, maxLength: 2200, description: "O texto da publicação." },
      data: { type: "string", format: "date-time", description: "Data e hora sugeridas (ISO). Fica só anotada no rascunho." }
    }, ["rede", "legenda"]),
    annotations: WRITE
  },
  // ------------------------------------------------------------------ AI agents (only the management, with the person's account)
  {
    name: "listar_agentes",
    title: "Listar agentes de IA",
    description: "Lista os agentes de IA (nome, ligado ou desligado, números, provedor, modelo e modo) e os modelos de agente prontos para criar um novo. Só a gestão.",
    roles: MANAGERS,
    inputSchema: obj({}),
    annotations: READ
  },
  {
    name: "ver_agente",
    title: "Ver agente de IA",
    description: "Mostra um agente: instruções, tom, regras, o que é proibido, para quem transfere, espera, limites, ferramentas ligadas e os títulos da base de conhecimento. Nunca a chave do provedor.",
    roles: MANAGERS,
    inputSchema: obj({ agenteId }, ["agenteId"]),
    annotations: READ
  },
  {
    name: "criar_agente",
    title: "Criar agente de IA",
    description: "Cria um agente desligado e sem número, a partir de um modelo pronto (chave de listar_agentes) ou em branco. Depois teste com testar_agente. Ligar e publicar o agente é só na tela do agente, por uma pessoa.",
    roles: MANAGERS,
    inputSchema: obj({
      nome: { type: "string", minLength: 1, maxLength: 80, description: "O nome do agente no sistema." },
      modeloDeAgente: { type: "string", minLength: 1, maxLength: 60, description: "A chave do modelo pronto (sem ela, o agente começa em branco)." },
      nomeDoAssistente: { type: "string", maxLength: 40, description: "O nome com que o assistente se apresenta." },
      tom: { type: "string", maxLength: 200, description: "O tom de voz." },
      instrucoes: { type: "string", maxLength: INSTRUCTIONS_MAX, description: `As instruções (até ${INSTRUCTIONS_MAX} caracteres).` }
    }, ["nome"]),
    annotations: WRITE
  },
  {
    name: "editar_agente",
    title: "Editar agente de IA",
    description: "Muda o que o agente faz: instruções, tom, regras, o que é proibido, para quem transfere, espera, limites, ferramentas ligadas (as que o sistema permite: nenhuma matricula ou apaga) e o modelo, entre os provedores com chave configurada. Agente desligado: muda direto. Agente que atende (ligado ou usado num roteiro publicado): a mudança fica no rascunho e ele continua respondendo como antes até uma pessoa publicar na tela do agente; provedor, modelo e teto diário desse agente só pela tela.",
    roles: MANAGERS,
    inputSchema: obj({
      agenteId,
      nome: { type: "string", minLength: 1, maxLength: 80, description: "O nome do agente." },
      instrucoes: { type: "string", maxLength: INSTRUCTIONS_MAX, description: `As instruções (até ${INSTRUCTIONS_MAX} caracteres).` },
      nomeDoAssistente: { type: "string", maxLength: 40, description: "O nome com que o assistente se apresenta." },
      tom: { type: "string", maxLength: 200, description: "O tom de voz." },
      regras: { type: "string", maxLength: 4000, description: "Regras do atendimento e assuntos permitidos." },
      proibido: { type: "string", maxLength: 4000, description: "O que o agente nunca faz e assuntos proibidos." },
      mensagemTransferencia: { type: "string", maxLength: 500, description: "O que o agente diz ao passar para uma pessoa." },
      transferirPara: {
        type: "object",
        description: "Para quem vai a conversa quando o agente transfere.",
        properties: {
          tipo: { type: "string", enum: ["polo", "fila", "atendentes"], description: "A equipe do polo, uma fila ou algumas pessoas." },
          filaId: { type: "integer", minimum: 1, description: "A fila (tipo fila)." },
          atendentes: { type: "array", items: { type: "integer", minimum: 1 }, maxItems: 50, description: "Os ids das pessoas (tipo atendentes)." }
        },
        required: ["tipo"],
        additionalProperties: false
      },
      esperaSegundos: { type: "integer", minimum: 0, maximum: 15, description: "Quanto o agente espera antes de responder." },
      limiteRespostas: { type: "integer", minimum: 1, maximum: 100, description: "Depois de quantas respostas passa para a equipe." },
      maxTokens: { type: "integer", minimum: 100, maximum: 1200, description: "Tamanho máximo de cada resposta." },
      tetoDiarioTokens: { type: "integer", minimum: 0, maximum: 100000000, description: "Teto de tokens por dia." },
      ferramentas: {
        type: "object",
        description: "Ligar (true) ou desligar (false) as ferramentas do agente.",
        properties: Object.fromEntries(OPTIONAL_TOOLS.map(n => [n, { type: "boolean" }])),
        additionalProperties: false
      },
      provedor: { type: "string", enum: ["anthropic", "openai", "gemini"], description: "O provedor (só um com chave configurada)." },
      modeloIa: { type: "string", minLength: 3, maxLength: 80, description: "O modelo do provedor, por exemplo claude-haiku-5-5." }
    }, ["agenteId"]),
    annotations: WRITE
  },
  {
    name: "base_de_conhecimento",
    title: "Base de conhecimento do agente",
    description: "Lista, adiciona (texto ou pergunta e resposta) ou remove um item da base de conhecimento do agente. Adicionar só em agente que não atende (num agente ligado ou usado num roteiro publicado, pela tela do agente). Remover só um item do próprio agente e com confirmar: true.",
    roles: MANAGERS,
    inputSchema: obj({
      agenteId,
      acao: { type: "string", enum: ["listar", "adicionar", "remover"], description: "O que fazer." },
      titulo: { type: "string", minLength: 1, maxLength: 250, description: "O título do item (adicionar)." },
      conteudo: { type: "string", minLength: 1, maxLength: 20000, description: "O texto do item (adicionar)." },
      tipo: { type: "string", enum: ["doc", "faq"], description: "Texto (doc) ou pergunta e resposta (faq)." },
      documentoId: { type: "integer", minimum: 1, description: "O id do item (remover)." },
      confirmar: { type: "boolean", description: "Precisa ser true para remover." }
    }, ["agenteId", "acao"]),
    annotations: WRITE
  },
  {
    name: "testar_agente",
    title: "Testar agente de IA",
    description: "Faz uma pergunta ao agente no modo de teste (o mesmo Testar da tela) e devolve a resposta. Não envia nada a ninguém e não muda o CRM, mas gasta tokens do provedor de IA.",
    roles: MANAGERS,
    inputSchema: obj({
      agenteId,
      mensagem: { type: "string", minLength: 1, maxLength: 2000, description: "A mensagem de teste, como se fosse de um interessado." },
      usarRascunho: { type: "boolean", description: "true testa o rascunho ainda não publicado." }
    }, ["agenteId", "mensagem"]),
    // it spends the provider's tokens: only a connection that may act
    annotations: WRITE
  },
  {
    name: "desligar_agente",
    title: "Desligar agente",
    description: "Desliga o agente (ele para de responder). Confirme com a pessoa e mande confirmar: true.",
    roles: MANAGERS,
    inputSchema: obj({ agenteId, confirmar: { type: "boolean", description: "Precisa ser true: a pessoa confirmou." } }, ["agenteId", "confirmar"]),
    annotations: WRITE
  },
  {
    name: "ver_analises_agente",
    title: "Ver análises do agente",
    description: "Conversas atendidas, mensagens, transferências para pessoas, ações no CRM, ferramentas usadas, tokens e custo do agente num período.",
    roles: MANAGERS,
    inputSchema: obj({ agenteId, dias: { type: "integer", minimum: 1, maximum: 30, description: "Período em dias (padrão 7)." } }, ["agenteId"]),
    annotations: READ
  }
];

export const toolByName = (name: string): McpToolDef | undefined => MCP_TOOLS.find(t => t.name === name);

// why this caller may not use this tool (an error code), or null
export const refusalOf = (callerIn: any, tool: McpToolDef): string | null => {
  const caller = asCaller(callerIn);
  if (caller.kind === "token") {
    if (!tool.scope) return "ERR_MCP_ACCOUNT_ONLY";
    return hasScope(caller.scopes, tool.scope) ? null : "ERR_API_TOKEN_SCOPE";
  }
  if (!tool.roles.includes(caller.role)) return "ERR_MCP_ROLE";
  const needs = tool.annotations.readOnlyHint ? "mcp:read" : "mcp:write";
  return caller.scopes.includes(needs) ? null : "ERR_MCP_READ_ONLY";
};

// a small check of the arguments against the schema above (types, required, limits, enum, pattern and no unknown field)
export const checkArgs = (schema: Record<string, any>, args: any): string | null => {
  if (!args || typeof args !== "object" || Array.isArray(args)) return "os argumentos precisam ser um objeto";
  const props = schema.properties || {};
  for (const key of schema.required || []) if (args[key] === undefined || args[key] === null) return `falta o campo ${key}`;
  for (const [key, value] of Object.entries(args)) {
    const p = props[key];
    if (!p) {
      if (schema.additionalProperties === false) return `o campo ${key} não existe nesta ferramenta`;
      continue;
    }
    if (value === undefined || value === null) continue;
    if (p.type === "integer") {
      if (!Number.isSafeInteger(value)) return `o campo ${key} precisa ser um número inteiro`;
      if (p.minimum !== undefined && (value as number) < p.minimum) return `o campo ${key} precisa ser pelo menos ${p.minimum}`;
      if (p.maximum !== undefined && (value as number) > p.maximum) return `o campo ${key} pode ser no máximo ${p.maximum}`;
    }
    if (p.type === "boolean" && typeof value !== "boolean") return `o campo ${key} precisa ser true ou false`;
    if (p.type === "array") {
      if (!Array.isArray(value)) return `o campo ${key} precisa ser uma lista`;
      if (p.minItems !== undefined && value.length < p.minItems) return `o campo ${key} precisa ter pelo menos ${p.minItems} item`;
      if (p.maxItems !== undefined && value.length > p.maxItems) return `o campo ${key} pode ter no máximo ${p.maxItems} itens`;
      if (p.items?.type === "integer" && value.some(v => !Number.isSafeInteger(v) || (p.items.minimum !== undefined && v < p.items.minimum))) return `o campo ${key} precisa ser uma lista de números inteiros`;
    }
    if (p.type === "object") {
      const inner = checkArgs(p, value);
      if (inner) return `${key}: ${inner}`;
    }
    if (p.type === "string") {
      if (typeof value !== "string") return `o campo ${key} precisa ser um texto`;
      const len = value.trim().length;
      if (p.minLength !== undefined && len < p.minLength) return `o campo ${key} precisa ter pelo menos ${p.minLength} caracteres`;
      if (p.maxLength !== undefined && value.length > p.maxLength) return `o campo ${key} pode ter no máximo ${p.maxLength} caracteres`;
      if (p.enum && !p.enum.includes(value)) return `o campo ${key} precisa ser um destes: ${p.enum.join(", ")}`;
      if (p.pattern && !new RegExp(p.pattern).test(value)) return `o campo ${key} está fora do formato`;
    }
  }
  return null;
};

// what the person reads in the assistant when a tool cannot do what was asked (the codes of the system, in Portuguese)
const MESSAGES: Record<string, string> = {
  ERR_API_TOKEN_SCOPE: "Este token não tem permissão para esta ferramenta. Crie um token com o escopo necessário em Configurações > API e webhooks.",
  ERR_MCP_ACCOUNT_ONLY: "Esta ferramenta só funciona com a sua conta conectada (Conectar um assistente de IA), não com token de integração.",
  ERR_MCP_ROLE: "O seu perfil de acesso não pode usar esta ferramenta.",
  ERR_MCP_READ_ONLY: "Esta conexão foi autorizada só para consultar. Para agir, conecte o assistente de novo e permita as ações.",
  ERR_NO_PERMISSION: "Você não tem permissão para isso no sistema.",
  ERR_LEAD_NOT_FOUND: "Lead não encontrado entre os que você (ou este token) pode ver.",
  ERR_LEAD_CLAIM_FIRST: "Este lead está na fila comum. Assuma o lead no sistema antes de agir nele.",
  ERR_API_STAGE_NOT_ALLOWED: "Essa etapa não é permitida pelo assistente. A matrícula é confirmada só no sistema, e um aluno não volta para uma etapa aberta.",
  ERR_API_STAGE_REQUIRED: "Informe a etapa de destino (etapaId ou chave).",
  ERR_LOST_REASON_REQUIRED: "Para mover para uma etapa de perda, informe o motivo (motivoPerda).",
  ERR_LEAD_FIELD_REQUIRED: "Faltam campos obrigatórios desta etapa. Preencha-os no CRM antes de mover.",
  ERR_API_OWNER_NOT_ALLOWED: "Esse responsável não existe ou não é de um dos polos permitidos.",
  ERR_FIELD_REQUIRED_title_dueAt: "Informe o título e o prazo da tarefa.",
  ERR_INVALID_DATE: "A data do prazo não é válida. Use o formato ISO, por exemplo 2026-12-10T14:00:00-04:00.",
  ERR_MCP_NO_CONVERSATION: "Este lead ainda não tem conversa.",
  ERR_MCP_PIPELINE_NOT_FOUND: "Funil não encontrado.",
  ERR_MCP_TAG_NOT_FOUND: "Etiqueta não encontrada. Use o nome exato de uma etiqueta que já existe.",
  ERR_MCP_TAG_REQUIRED: "Informe a etiqueta (etiqueta ou etiquetaId).",
  ERR_MCP_TASK_NOT_FOUND: "Tarefa não encontrada entre as que você pode ver.",
  ERR_MCP_TARGET_REQUIRED: "Informe a fila (filaId) ou a pessoa (responsavelId) de destino.",
  ERR_MCP_TRANSFER_TUTORING: "Transferência para a tutoria só pelo sistema (ela pode mudar o número da conversa).",
  ERR_MCP_TICKET_CLOSED: "Esta conversa está encerrada.",
  ERR_MCP_CONFIRM_REQUIRED: "Confirme com a pessoa e chame de novo com confirmar: true. Nada foi mudado.",
  ERR_NO_TICKET_FOUND: "Conversa não encontrada.",
  ERR_NO_QUEUE_FOUND: "Fila não encontrada.",
  ERR_NO_USER_FOUND: "Pessoa não encontrada.",
  ERR_USER_NOT_IN_QUEUE: "Essa pessoa não está na fila de destino.",
  ERR_USER_WRONG_SIDE: "Essa pessoa não atende este tipo de conversa.",
  ERR_WRONG_SIDE: "Esta conversa é do outro lado (vendas ou tutoria). Use Chamar a tutoria ou Chamar o consultor no sistema.",
  ERR_TICKET_ALREADY_ASSIGNED: "Outra pessoa assumiu a conversa agora há pouco. Confira e tente de novo.",
  ERR_NOT_FOUND: "Não encontrado.",
  ERR_INVALID_PERIOD: "Período inválido. Use datas AAAA-MM-DD, com o início antes do fim.",
  ERR_API_PERIOD_TOO_LONG: "Período longo demais. Escolha um intervalo menor.",
  ERR_API_TOKEN_POLO: "Esse polo não está entre os que você pode ver.",
  ERR_CAMPAIGN_OBJECTIVE: "Informe o objetivo da campanha.",
  ERR_MCP_AGENT_NOT_FOUND: "Agente não encontrado.",
  ERR_MCP_AGENT_OTHER_POLO: "Este agente ou número é de outro polo. A coordenação muda só agentes e números dos seus polos.",
  ERR_MCP_PROVIDER_NOT_CONFIGURED: "Esse provedor não tem chave configurada. Escolha um provedor configurado (a chave é cadastrada só pela administração, no sistema).",
  ERR_MCP_KB_FIELDS: "Para adicionar, informe o título e o conteúdo.",
  ERR_MCP_KB_NOT_OWN: "Item não encontrado entre os do próprio agente (um item compartilhado não é removido por aqui).",
  ERR_MCP_AGENT_ACTIVE_SCREEN: "O agente está atendendo (ligado ou num roteiro publicado): provedor, modelo e teto diário mudam só na tela do agente. Nada foi mudado.",
  ERR_MCP_AGENT_ACTIVE_KB: "O agente está atendendo (ligado ou num roteiro publicado): adicione à base de conhecimento pela tela do agente. Nada foi mudado.",
  ERR_MCP_HANDOFF_OTHER_POLO: "Uma das pessoas escolhidas não é da equipe dos seus polos. Nada foi mudado.",
  ERR_MCP_TURN_ON_ON_SCREEN: "Ligar uma automação é só pela tela, por uma pessoa. Pelo assistente, só desligar. Nada foi mudado.",
  ERR_MCP_ACTION_FAILED: "O sistema recusou a ação.",
  ERR_API_NOTHING_TO_CHANGE: "Nada para mudar: informe pelo menos um campo.",
  ERR_AI_INSTRUCTIONS_TOO_LONG: "As instruções passam de 15.000 caracteres. Encurte o texto.",
  ERR_AI_KEY_REQUIRED: "Falta a chave de IA do provedor. A administração cadastra a chave no sistema antes de ativar.",
  ERR_ACTIVATE_CONNECTION_REQUIRED: "Escolha o número que vai atender.",
  ERR_FLOW_HAS_ERRORS: "O roteiro do agente tem pontos a corrigir antes de publicar.",
  ERR_AI_PROVIDER_INVALID: "Provedor de IA inválido.",
  ERR_AI_NO_HISTORY: "Escreva a mensagem de teste.",
  ERR_TOO_MANY_REQUESTS: "Muitas chamadas em pouco tempo. Espere um minuto e tente de novo."
};
export const messageOf = (code: string): string => MESSAGES[code] || "Não foi possível concluir a ação.";

// the fields of a lead that leave through the MCP: ids, the stage, the funnel, the polo, the course and the dates. Never the name, the
// phone, the e-mail, the CPF, the address, the notes or a custom field (free text a person typed).
export const leadSummary = (l: any) => {
  const stage = l.stage || null;
  return {
    id: Number(l.id),
    etapa: stage ? { id: Number(stage.id), nome: String(stage.name || ""), tipo: String(stage.type || "") } : null,
    funilId: l.pipelineId ?? null,
    poloId: l.poloId ?? null,
    polo: l.polo ? String(l.polo.name || "") : null,
    cursoId: l.courseId ?? null,
    curso: l.course ? String(l.course.name || "") : null,
    responsavelId: l.ownerId ?? null,
    matriculado: !!l.enrolledAt,
    criadoEm: l.createdAt ?? null,
    atualizadoEm: l.updatedAt ?? null,
    link: `/crm?lead=${Number(l.id)}`
  };
};
