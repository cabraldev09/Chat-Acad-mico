// "Conectar um assistente de IA" (Configurações > API e webhooks e Meu perfil): o endereço do servidor MCP e o que a pessoa copia.
// Com a conta (recomendado), o assistente abre a tela de entrar do sistema e a pessoa clica em Permitir: nenhum token é copiado.
// Com token de integração, o texto leva um marcador no lugar do token (docs/API-V1.md, "Servidor MCP").
export const TOKEN_MARKER = "COLE_SEU_TOKEN_AQUI";
export const MCP_SERVER_NAME = "ingressa";

export const mcpUrl = (base) => `${String(base || "").replace(/\/+$/, "")}/api/v1/mcp`;

// Claude Code com a conta: o comando não leva cabeçalho; na primeira vez o Claude Code abre o navegador para entrar e permitir (/mcp)
export const mcpOAuthCommand = (base) => `claude mcp add --transport http ${MCP_SERVER_NAME} ${mcpUrl(base)}`;

// Claude Code com token de integração
export const mcpCommand = (base) =>
  `claude mcp add --transport http ${MCP_SERVER_NAME} ${mcpUrl(base)} --header "Authorization: Bearer ${TOKEN_MARKER}"`;

// the same as a file (.mcp.json of a project)
export const mcpJson = (base) =>
  JSON.stringify({ mcpServers: { [MCP_SERVER_NAME]: { type: "http", url: mcpUrl(base), headers: { Authorization: `Bearer ${TOKEN_MARKER}` } } } }, null, 2);

// how each assistant connects with the person's account
export const CONNECT_STEPS = [
  { app: "Claude (site e aplicativo)", steps: "Configurações > Conectores > Adicionar conector personalizado. Cole o endereço, clique em Conectar, entre com a sua conta do sistema e clique em Permitir." },
  { app: "Claude Code (terminal)", steps: "Rode o comando abaixo. Depois, no Claude Code, digite /mcp, escolha ingressa e entre com a sua conta." },
  { app: "ChatGPT", steps: "Configurações > Aplicativos e conectores, com o modo desenvolvedor ligado > Criar. Cole o endereço, escolha OAuth, entre com a sua conta e clique em Permitir." },
  { app: "Cursor e outros", steps: "Adicione um servidor MCP do tipo HTTP com o endereço acima. Na primeira vez, o assistente abre a tela de entrar do sistema." },
];

// what to ask the assistant (examples)
export const MCP_EXAMPLES = [
  "Quais leads estão parados há 7 dias no meu polo?",
  "Crie uma tarefa para amanhã às 9h para o lead 123.",
  "Quantos leads tenho em cada etapa do funil?",
  "Crie um agente de secretaria para o polo Buritis e teste com a pergunta: quando começam as aulas?",
];

// the tools; scope: what a token of integration needs (null: only with the person's account); manager: only admin and coordination
export const MCP_TOOLS = [
  { name: "buscar_lead", label: "Buscar lead pelo nome ou telefone", scope: "leads:read" },
  { name: "ver_lead", label: "Ver o resumo de um lead", scope: "leads:read" },
  { name: "ver_funil", label: "Ver quantos leads há em cada etapa", scope: "leads:read" },
  { name: "mover_etapa", label: "Mover lead de etapa (nunca para matrícula)", scope: "leads:write" },
  { name: "atribuir_responsavel", label: "Trocar o responsável do lead", scope: "leads:write" },
  { name: "adicionar_etiqueta", label: "Colocar ou tirar etiqueta", scope: null },
  { name: "adicionar_nota", label: "Anotar no lead", scope: "notes:write" },
  { name: "criar_tarefa", label: "Criar, listar e concluir tarefas", scope: "tasks:write" },
  { name: "listar_conversas", label: "Contar conversas por situação e fila", scope: "tickets:read" },
  { name: "ler_conversa", label: "Ler a conversa com os dados pessoais escondidos", scope: "readings:work" },
  { name: "transferir_conversa", label: "Transferir conversa (sem avisar o cliente)", scope: null },
  { name: "ver_metas", label: "Ver as metas do semestre por polo", scope: "indicators:read" },
  { name: "ver_indicadores", label: "Ver os indicadores do período", scope: "indicators:read", manager: true },
  { name: "ver_desempenho", label: "Ver o desempenho da equipe", scope: null },
  { name: "listar_automacoes", label: "Ver e desligar automações (ligar só pela tela)", scope: null, manager: true },
  { name: "criar_campanha_rascunho", label: "Criar campanha como rascunho (sem envio)", scope: null },
  { name: "agendar_post_rascunho", label: "Criar publicação como rascunho", scope: null, manager: true },
  { name: "criar_agente", label: "Criar, editar, testar e desligar agentes de IA (ligar só pela tela)", scope: null, manager: true },
];
