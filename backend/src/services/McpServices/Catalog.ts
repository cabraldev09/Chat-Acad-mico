import { ApiScope } from "../../helpers/ApiTokens";
import { TASK_TYPES } from "../../helpers/LeadTaskTypes";

// "Operar pelo Claude": the tools of the MCP server over the API v1 (docs/API-V1.md, "Servidor MCP"). Each tool asks for the same scope as
// the API v1 route that does the same thing, and reaches only the leads of the token's polos. This file has no database: the definitions,
// the check of the arguments, the Portuguese messages and the fields of a lead that may leave (the security tests read it from dist).

export interface McpToolDef {
  name: string;
  title: string;
  description: string;
  scope: ApiScope;
  inputSchema: Record<string, any>;
  // annotations of the MCP spec: a client may ask the person before a tool that changes data
  annotations: { readOnlyHint: boolean; destructiveHint: boolean };
}

const leadId = { type: "integer", minimum: 1, description: "O id do lead (vem de buscar_lead)." };

export const MCP_TOOLS: McpToolDef[] = [
  {
    name: "buscar_lead",
    title: "Buscar lead",
    description: "Procura leads pelo pedaço do nome ou do telefone (pelo menos 3 letras ou 4 dígitos). Devolve o id, a etapa, o funil, o polo, o curso e o id do responsável. Nome, telefone, e-mail e CPF não saem do sistema.",
    scope: "leads:read",
    inputSchema: {
      type: "object",
      properties: {
        busca: { type: "string", minLength: 3, maxLength: 80, description: "Pedaço do nome ou do telefone." },
        limite: { type: "integer", minimum: 1, maximum: 20, description: "Quantos leads devolver (até 20; padrão 10)." }
      },
      required: ["busca"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false }
  },
  {
    name: "mover_etapa",
    title: "Mover lead de etapa",
    description: "Move um lead para outra etapa do funil, pelo id da etapa ou pela chave (por exemplo proposal). Nunca matricula: a etapa de matrícula é recusada, porque a matrícula é confirmada só no sistema. Etapa de perda pede o motivo.",
    scope: "leads:write",
    inputSchema: {
      type: "object",
      properties: {
        leadId,
        etapaId: { type: "integer", minimum: 1, description: "O id da etapa de destino (vem de ver_funil)." },
        chave: { type: "string", maxLength: 60, description: "A chave da etapa dentro do funil do lead, no lugar do id." },
        motivoPerda: { type: "string", maxLength: 200, description: "Obrigatório quando a etapa é de perda." }
      },
      required: ["leadId"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false }
  },
  {
    name: "criar_tarefa",
    title: "Criar tarefa",
    description: "Cria uma tarefa para um lead, com título e prazo. Sem responsável escolhido, a tarefa vai para o responsável do lead.",
    scope: "tasks:write",
    inputSchema: {
      type: "object",
      properties: {
        leadId,
        titulo: { type: "string", minLength: 1, maxLength: 160, description: "O que fazer." },
        prazo: { type: "string", format: "date-time", description: "Data e hora no formato ISO, por exemplo 2026-12-10T14:00:00-04:00." },
        tipo: { type: "string", enum: [...TASK_TYPES], description: "O tipo da tarefa (padrão outro)." },
        responsavelId: { type: "integer", minimum: 1, description: "O id de quem faz a tarefa (de um dos polos do token)." }
      },
      required: ["leadId", "titulo", "prazo"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false }
  },
  {
    name: "ver_funil",
    title: "Ver funil",
    description: "Mostra quantos leads há agora em cada etapa de um funil (o padrão, se não escolher), só dos polos do token.",
    scope: "leads:read",
    inputSchema: {
      type: "object",
      properties: { funilId: { type: "integer", minimum: 1, description: "O id do funil (sem ele, o funil padrão)." } },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false }
  },
  {
    name: "ver_metas",
    title: "Ver metas",
    description: "Mostra a meta de matrículas do semestre atual por polo: alvo, feito (CRM mais os ajustes manuais), quanto falta e a previsão no ritmo atual. Só os polos do token.",
    scope: "indicators:read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false }
  },
  {
    name: "ler_conversa",
    title: "Ler conversa",
    description: "Lê as últimas mensagens da conversa mais recente de um lead, com os dados pessoais escondidos do mesmo jeito da fila de leituras: nomes viram [NOME]; CPF, telefone, e-mail e números longos viram marcadores.",
    scope: "readings:work",
    inputSchema: { type: "object", properties: { leadId }, required: ["leadId"], additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false }
  }
];

export const toolByName = (name: string): McpToolDef | undefined => MCP_TOOLS.find(t => t.name === name);

// a small check of the arguments against the schema above (types, required, limits, enum and no unknown field): enough for these tools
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
    if (p.type === "string") {
      if (typeof value !== "string") return `o campo ${key} precisa ser um texto`;
      const len = value.trim().length;
      if (p.minLength !== undefined && len < p.minLength) return `o campo ${key} precisa ter pelo menos ${p.minLength} caracteres`;
      if (p.maxLength !== undefined && value.length > p.maxLength) return `o campo ${key} pode ter no máximo ${p.maxLength} caracteres`;
      if (p.enum && !p.enum.includes(value)) return `o campo ${key} precisa ser um destes: ${p.enum.join(", ")}`;
    }
  }
  return null;
};

// what the person reads in Claude when a tool cannot do what was asked (the codes of the API v1, in Portuguese)
const MESSAGES: Record<string, string> = {
  ERR_API_TOKEN_SCOPE: "Este token não tem permissão para esta ferramenta. Crie um token com o escopo necessário em Configurações > API e webhooks.",
  ERR_LEAD_NOT_FOUND: "Lead não encontrado nos polos deste token.",
  ERR_API_STAGE_NOT_ALLOWED: "Essa etapa não é permitida pela integração. A matrícula é confirmada só no sistema, e um aluno não volta para uma etapa aberta.",
  ERR_API_STAGE_REQUIRED: "Informe a etapa de destino (etapaId ou chave).",
  ERR_LOST_REASON_REQUIRED: "Para mover para uma etapa de perda, informe o motivo (motivoPerda).",
  ERR_LEAD_FIELD_REQUIRED: "Faltam campos obrigatórios desta etapa. Preencha-os no CRM antes de mover.",
  ERR_API_OWNER_NOT_ALLOWED: "Esse responsável não existe ou não é de um dos polos do token.",
  ERR_FIELD_REQUIRED_title_dueAt: "Informe o título e o prazo da tarefa.",
  ERR_INVALID_DATE: "A data do prazo não é válida. Use o formato ISO, por exemplo 2026-12-10T14:00:00-04:00.",
  ERR_MCP_NO_CONVERSATION: "Este lead ainda não tem conversa.",
  ERR_MCP_PIPELINE_NOT_FOUND: "Funil não encontrado.",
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
