// "Operar pelo Claude" (Configurações > API e webhooks): the address of the MCP server and the configuration the person copies. The server
// never prints a token: the text carries a marker where the person pastes their own (docs/API-V1.md, "Servidor MCP").
export const TOKEN_MARKER = "COLE_SEU_TOKEN_AQUI";
export const MCP_SERVER_NAME = "ingressa";

export const mcpUrl = (base) => `${String(base || "").replace(/\/+$/, "")}/api/v1/mcp`;

// Claude Code: one command in the terminal
export const mcpCommand = (base) =>
  `claude mcp add --transport http ${MCP_SERVER_NAME} ${mcpUrl(base)} --header "Authorization: Bearer ${TOKEN_MARKER}"`;

// the same as a file (.mcp.json of a project)
export const mcpJson = (base) =>
  JSON.stringify({ mcpServers: { [MCP_SERVER_NAME]: { type: "http", url: mcpUrl(base), headers: { Authorization: `Bearer ${TOKEN_MARKER}` } } } }, null, 2);

// the tools and the permission each one asks for (the same keys of the token's scopes)
export const MCP_TOOLS = [
  { name: "buscar_lead", label: "Buscar lead pelo nome ou telefone", scope: "leads:read" },
  { name: "ver_funil", label: "Ver quantos leads há em cada etapa", scope: "leads:read" },
  { name: "mover_etapa", label: "Mover lead de etapa (nunca para matrícula)", scope: "leads:write" },
  { name: "criar_tarefa", label: "Criar tarefa para um lead", scope: "tasks:write" },
  { name: "ver_metas", label: "Ver as metas do semestre por polo", scope: "indicators:read" },
  { name: "ler_conversa", label: "Ler a conversa com os dados pessoais escondidos", scope: "readings:work" },
];
