import {
  Archive, BellRing, BookOpen, BookOpenCheck, Briefcase, Bug, Building2, Calculator, CalendarDays, Clock, CreditCard, DatabaseBackup, FileInput, FileText, Filter,
  Gauge, Globe, GraduationCap, Headphones, Inbox, KanbanSquare, Layers, LayoutTemplate, ListChecks, ListTodo, Mail, MapPin, Megaphone, MessagesSquare, Plug, Rocket,
  Send, Settings, Settings2, Shuffle, SlidersHorizontal, Store, Tags, Target, TextCursorInput, UserCircle2, Users, Wallet, Workflow,
} from "lucide-react";

// Configurações: the groups (one page each), the sections that hold them, the old addresses and who sees what. Data only: the frame
// (FrameV2, the frame of always in index.js) and the start page (Home) draw it.
// Each group lists the words a person would search for (the search finds the setting, not only the name of the group).
// admin: the management (administrator or coordination); system: the administrator alone (credentials, the whole installation).
// embed: a list that used to be a page of its own (people, polos, queues...), with its own title and buttons.
export const GROUPS = [
  { id: "prontidao", section: "Começar", label: "Prontidão do sistema", icon: ListChecks, hint: "O que falta para o time usar", keywords: "pendências falta configurar checklist" },
  { id: "plano", section: "Começar", label: "Plano e uso", icon: Layers, hint: "Limites do plano, o que está em uso e as áreas que ele liga", admin: true, system: true, keywords: "plano assinatura limite usuários polos números módulos áreas ligadas boletos teste grátis instalação revenda contrato uso" },
  { id: "empresa", section: "Começar", label: "Empresa e marca", icon: Building2, hint: "Nome, CNPJ, logo, cores, fuso e contatos", admin: true, system: true, keywords: "empresa nome cnpj razão social logo marca cor cores fuso horário suporte telefone e-mail rodapé" },
  { id: "usuarios", section: "Equipe", label: "Usuários", icon: Users, hint: "Quem acessa o sistema e o perfil de cada um", embed: true, keywords: "usuários pessoas membros equipe convidar perfil senha acesso consultor tutor coordenação horário número" },
  { id: "polos", section: "Equipe", label: "Polos e equipes", icon: MapPin, hint: "Polos, cidades atendidas e quem trabalha em cada um", embed: true, keywords: "polos unidades cidades equipe consultores tutoria coordenação membros departamentos" },
  { id: "filas", section: "Equipe", label: "Filas", icon: Inbox, hint: "Filas de atendimento das conversas", embed: true, keywords: "filas departamentos setores atendimento cor saudação" },
  { id: "etiquetas", section: "Equipe", label: "Etiquetas", icon: Tags, hint: "Etiquetas de contatos e leads", embed: true, keywords: "etiquetas tags marcadores cor" },
  { id: "etapas", section: "CRM e cursos", label: "Etapas do funil", icon: KanbanSquare, hint: "Colunas do funil, ganho, perda e quando esfria", embed: true, keywords: "etapas colunas funil kanban ganho perdido matriculado esfriar parado motivos de perda" },
  { id: "funis", section: "CRM e cursos", label: "Funis", icon: Filter, hint: "Um funil por tipo de curso ou de equipe", embed: true, keywords: "funis pipelines funil nível curso pós técnico graduação" },
  { id: "cursos", section: "CRM e cursos", label: "Cursos", icon: BookOpen, hint: "Catálogo de cursos, valores e importação", embed: true, keywords: "cursos catálogo produtos valores mensalidade importar planilha modalidade nível categoria" },
  { id: "universidades", section: "CRM e cursos", label: "Universidades", icon: GraduationCap, hint: "Instituições do grupo, endereço e CNPJ", embed: true, keywords: "universidades instituições faculdades marcas cnpj endereço" },
  { id: "propostas", section: "CRM e cursos", label: "Modelos de proposta", icon: Briefcase, hint: "Bolsa, parcelas, reajustes e textos da proposta", embed: true, keywords: "modelos proposta bolsa desconto parcelas reajuste taxa matrícula pix cartão textos" },
  { id: "campos", section: "CRM e cursos", label: "Campos e listas", icon: TextCursorInput, hint: "Campos extras do lead e listas de opções", embed: true, keywords: "campos adicionais personalizados extras listas opções origem motivo" },
  { id: "geral", section: "Atendimento", label: "Geral", icon: Settings2, hint: "Nome da instituição e fuso", keywords: "nome instituição fuso horário" },
  { id: "horario", section: "Atendimento", label: "Horário e prazos", icon: Clock, hint: "Expediente e prazos de resposta", keywords: "horário expediente comercial dias semana prazo sla lead sem resposta alerta escalar gestão responder em até meta tempo de resposta" },
  { id: "atendimento", section: "Atendimento", label: "Distribuição e lembretes", icon: Shuffle, hint: "Quem recebe, retornos e lembretes", keywords: "distribuição rodízio consultores cadastrar crm primeiro contato cliente volta mesmo consultor fora do horário aviso chatbot lembrete agente ia tá por aí proposta cobrança retorno tarefas disponibilidade capacidade equipe retorno automático piloto sequência melhor horário" },
  { id: "rotina", section: "Atendimento", label: "Rotina e tarefas padrão", icon: ListTodo, hint: "Tarefas de todo dia e por etapa do funil", admin: true, keywords: "rotina tarefa tarefas padrão diária todo dia checklist atividade consultor etapa funil automação prioridade" },
  { id: "tutoria", section: "Atendimento", label: "Tutoria", icon: BellRing, hint: "Boas-vindas, número e prazo do 1º contato", keywords: "tutor boas-vindas ambientação número prazo primeiro contato" },
  { id: "copiloto", section: "Atendimento", label: "Copiloto", icon: Workflow, hint: "Processo de vendas e sugestões da IA", keywords: "processo etapas sugestão ia consultor limite acompanhamento automático conexões" },
  // Captação was one page with four subjects; each is a page of its own now (the old ?secao=captacao opens the first)
  { id: "formularios", section: "Captação", label: "Formulário de captação", icon: FileInput, hint: "Formulário público do site e a página de cada curso", keywords: "formulário site página curso lead captação página de captura utm incorporar iframe universidade" },
  { id: "paginas", section: "Captação", label: "Páginas dos polos", icon: Globe, hint: "Página de captura e página de links de cada polo", keywords: "página de captura página de links link na bio polo qr code redes sociais utm" },
  { id: "aproveitamento", section: "Captação", label: "Página de aproveitamento", icon: BookOpenCheck, hint: "Histórico em PDF que vira lead com a análise na hora", admin: true, system: true, keywords: "aproveitamento histórico disciplinas transferência segunda graduação pdf análise curricular" },
  { id: "anuncios", section: "Captação", label: "Anúncios da Meta", icon: Target, hint: "Avisar a Meta das matrículas que vieram de anúncios", admin: true, system: true, keywords: "meta conversões anúncio anúncios pixel conjunto de dados evento purchase capi clique para o whatsapp" },
  { id: "calendario", section: "Matrícula", label: "Calendário e documentos", icon: CalendarDays, hint: "Períodos, turmas, prazos e documentos", keywords: "período ingresso padrão calendário turma entrada prazo matrícula boleto documentos exigidos cobrar" },
  { id: "pagamentos", section: "Matrícula", label: "Pagamentos", icon: CreditCard, hint: "Conta da Efí para a taxa de matrícula", admin: true, system: true, keywords: "efí boleto bolix pix taxa pagamento client id secret wallet repasse comissão vendedor vencimento tarifa" },
  { id: "boletos", section: "Matrícula", label: "Boletos dos alunos", icon: Wallet, hint: "Área de boletos, modelos e opt-in", admin: true, system: true, keywords: "boleto mensalidade siaa aluno ativo pdf lote aprovação opt-in contrato termo aceite cobrança" },
  { id: "regras", section: "Matrícula", label: "Regras acadêmicas", icon: Calculator, hint: "Vagas extras e semestres nas previsões", admin: true, keywords: "vagas semestres previsão análise curricular regras disciplinas extras" },
  // Modelos was the authorization and the list of templates on one page; each is a page of its own now
  { id: "envio", section: "WhatsApp e custos", label: "Envio fora das 24 horas", icon: Send, hint: "Autorizar os modelos aprovados e a resposta humana até 7 dias", keywords: "autorizar envio modelos aprovados fora das 24 horas abertura campanha human agent instagram messenger 7 dias" },
  { id: "modelos", section: "WhatsApp e custos", label: "Modelos da Meta", icon: FileText, hint: "Modelos e onde cada um é usado", keywords: "template modelo meta aprovado utilidade marketing categoria pacote recomendado em uso" },
  { id: "limites", section: "WhatsApp e custos", label: "Limites e orçamento", icon: Gauge, hint: "Teto de gasto da Meta e da IA", keywords: "custo gasto preço orçamento limite diário mês teto tokens cota disparos marketing cotação dólar" },
  { id: "email", section: "Sistema", label: "E-mail", icon: Mail, hint: "Conta que envia os e-mails", admin: true, system: true, keywords: "email e-mail envio smtp resend remetente gmail" },
  { id: "entregas", section: "Sistema", label: "Entregas e arquivos", icon: SlidersHorizontal, hint: "Mensagens interrompidas e acesso a arquivos", keywords: "entrega mensagem interrompida conferir arquivo revogar link" },
  { id: "retencao", section: "Sistema", label: "Retenção de dados", icon: Archive, hint: "Prazo para apagar conversas e áudios antigos", admin: true, system: true, keywords: "retenção lgpd apagar conversas áudios prazo dias simulação privacidade" },
  { id: "backup", section: "Sistema", label: "Backup do catálogo", icon: DatabaseBackup, hint: "Exportar e importar cursos, grades e cadastros", admin: true, system: true, keywords: "backup cópia exportar importar catálogo cursos grades migrar trocar servidor banco hospedagem" },
  { id: "revenda", section: "Sistema", label: "Clientes da revenda", icon: Store, hint: "Ambientes dos clientes: criar, suspender e acompanhar", admin: true, system: true, keywords: "revenda cliente ambiente subdomínio suspender reativar plano painel revendedor" },
  { id: "integracoes", section: "Sistema", label: "API e webhooks", icon: Plug, hint: "Tokens das integrações e avisos para outros sistemas", admin: true, system: true, embed: true, keywords: "api chaves de api token integrações webhook aviso sistema externo openbot escopos" },
  { id: "telas", section: "Sistema", label: "Telas novas", icon: LayoutTemplate, hint: "Ligar as telas novas para a equipe ou ver antes", admin: true, system: true, keywords: "telas novas layout visual menu boas-vindas conexões painel caixa ligar desligar pré-visualização ui" },
  { id: "erros", section: "Sistema", label: "Erros de tela", icon: Bug, hint: "Telas que falharam no navegador de alguém", admin: true, system: true, keywords: "erro falha tela navegador" },
];

// "Meu perfil": only in the new frame (ui_v2_config), first in its list
export const PROFILE = { id: "perfil", section: "", label: "Meu perfil", icon: UserCircle2, hint: "Seus dados, senha e aparência", keywords: "perfil conta nome senha telefone e-mail tema aparência escuro claro" };

// the sections, in order, as the start page shows them: an icon, one sentence and the readiness items that tell how each one is doing
export const SECTIONS = [
  { name: "Começar", icon: Rocket, text: "O que falta para a equipe usar, o plano e os dados da empresa.", checks: ["company"] },
  { name: "Equipe", icon: Users, text: "Quem acessa o sistema, os polos, as filas e as etiquetas.", checks: ["team", "polos", "users_hours", "users_number"] },
  { name: "CRM e cursos", icon: KanbanSquare, text: "O funil, os cursos, as universidades e os modelos de proposta.", checks: [] },
  { name: "Atendimento", icon: Headphones, text: "Horário, distribuição das conversas, tutoria e o copiloto.", checks: ["hours", "tutoria", "ai"] },
  { name: "Captação", icon: Megaphone, text: "Formulários, páginas dos polos e os anúncios.", checks: [] },
  { name: "Matrícula", icon: GraduationCap, text: "Calendário, documentos, pagamentos e boletos.", checks: ["efi"] },
  { name: "WhatsApp e custos", icon: MessagesSquare, text: "Os modelos da Meta, o envio fora das 24 horas e os limites de gasto.", checks: ["connections", "numbers", "webhook", "token", "templates_allowed", "templates", "ai_cap"] },
  { name: "Sistema", icon: Settings, text: "E-mail, dados guardados, integrações e as telas novas.", checks: ["mail", "errors", "seal_key", "seal_open", "app_role"] },
];

// old links (alerts, bookmarks) to groups that were renamed, merged or split
export const ALIASES = { meta: "limites", custos: "limites", operacao: "limites", cadastros: "usuarios", equipe: "usuarios", api: "integracoes", webhooks: "integracoes", funil: "etapas", captacao: "formularios" };

export const plainText = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// the groups this person may open: `admin` groups for the management, `system` groups for the administrator alone. In the new frame
// "Meu perfil" comes first. The resale leaves the list when its own area is on and the person is its owner (one way only).
export const visibleGroups = ({ admin, system, uiV2, resellerMoved }) => {
  const allowed = GROUPS.filter((g) => (!g.admin || admin) && (!g.system || system) && !(g.id === "revenda" && resellerMoved));
  return uiV2 ? [PROFILE, ...allowed] : allowed;
};

// the search: by the name, the line and the words of each group, without accents
export const searchGroups = (groups, q) => {
  const words = plainText(q).trim();
  if (!words) return groups;
  return groups.filter((g) => plainText(`${g.label} ${g.hint} ${g.keywords || ""} ${g.section}`).includes(words));
};

// the id an address asks for (?secao=), after the old names
export const wantedGroup = (asked) => (asked ? ALIASES[asked] || asked : null);
