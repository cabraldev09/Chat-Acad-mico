import MessagesSquareIcon from "lucide-react/dist/esm/icons/messages-square";
import PlugIcon from "lucide-react/dist/esm/icons/plug-2";
import ContactIcon from "lucide-react/dist/esm/icons/contact";
import ZapIcon from "lucide-react/dist/esm/icons/zap";
import FileTextIcon from "lucide-react/dist/esm/icons/file-text";
import CalendarClockIcon from "lucide-react/dist/esm/icons/calendar-clock";
import MegaphoneIcon from "lucide-react/dist/esm/icons/megaphone";
import BarChartIcon from "lucide-react/dist/esm/icons/bar-chart-3";
import GaugeIcon from "lucide-react/dist/esm/icons/gauge";
import LineChartIcon from "lucide-react/dist/esm/icons/line-chart";
import KanbanSquareIcon from "lucide-react/dist/esm/icons/kanban-square";
import LayoutDashboardIcon from "lucide-react/dist/esm/icons/layout-dashboard";
import ListTodoIcon from "lucide-react/dist/esm/icons/list-todo";
import MonitorCheckIcon from "lucide-react/dist/esm/icons/monitor-check";
import UsersRoundIcon from "lucide-react/dist/esm/icons/users";
import HeartPulseIcon from "lucide-react/dist/esm/icons/heart-pulse";
import Share2Icon from "lucide-react/dist/esm/icons/share-2";
import WalletIcon from "lucide-react/dist/esm/icons/wallet";
import GoalIcon from "lucide-react/dist/esm/icons/goal";
import SlidersIcon from "lucide-react/dist/esm/icons/sliders-horizontal";
import GraduationCapIcon from "lucide-react/dist/esm/icons/graduation-cap";
import CoursesIcon from "lucide-react/dist/esm/icons/book-open";
import FileSearchIcon from "lucide-react/dist/esm/icons/file-search";
import LibraryIcon from "lucide-react/dist/esm/icons/library";
import BookOpenCheckIcon from "lucide-react/dist/esm/icons/book-open-check";
import BotIcon from "lucide-react/dist/esm/icons/bot";
import WorkflowIcon from "lucide-react/dist/esm/icons/workflow";
import RocketIcon from "lucide-react/dist/esm/icons/rocket";
import BanknoteIcon from "lucide-react/dist/esm/icons/banknote";
import ImageIcon from "lucide-react/dist/esm/icons/image";
import ActivityIcon from "lucide-react/dist/esm/icons/activity";
import StoreIcon from "lucide-react/dist/esm/icons/store";
import BriefcaseIcon from "lucide-react/dist/esm/icons/briefcase";

import { canOperateRetention, canSeeConnections, isManager } from "../utils/access";
import { screenInPlan } from "../utils/planModules";

// O menu lateral novo (ESP-025, T01, atrás da chave ui_v2_menu) como DADOS: cada item diz para onde vai, o nome, o ícone, as palavras da busca
// e o contador. A tela (MenuV2) e a busca rápida leem esta mesma lista, então só aparece na busca o que aparece no menu, e o que cada perfil
// vê é EXATAMENTE o que o menu de sempre mostra (src/__tests__/menu-v2.test.js compara os dois, perfil a perfil). Nenhuma rota muda.
// Um ícone por item, sem repetir (scripts/check-menu-icons.js confere este arquivo também).
//
// ctx: { user, whatsApps, company, gettingStarted, billetsArea, tasks, followUps, aiReview, connectionWarning, dashboard, t }
//   dashboard = the key ui_v2_dashboard (T03): the item Painel, at the top of Análises
//   tasks = { overdue, today, triage, triageLate, onboarding } (useMyTasks); t = i18n.t
export const buildMenu = (ctx) => {
  const { user, whatsApps, company, gettingStarted, welcomeGuide, billetsArea, tasks = {}, followUps = 0, aiReview = 0, connectionWarning = false, reseller, dashboard = false, t = (k) => k } = ctx;
  const manager = isManager(user);
  const roleKey = user.profile === "admin" ? "admin" : user.role || "consultor";
  const commercial = ["admin", "coordenacao", "consultor"].includes(roleKey);
  const tutoring = manager || ["tutor", "academico"].includes(user.role);
  const count = (n, title, alert) => (n > 0 ? { text: String(n), title, tone: alert ? "alert" : "info" } : null);
  const tasksBadge = tasks.overdue > 0
    ? count(tasks.overdue, `${tasks.overdue} atrasada(s) · ${tasks.today || 0} para hoje`, true)
    : count(tasks.today || 0, `${tasks.overdue || 0} atrasada(s) · ${tasks.today || 0} para hoje`, false);
  const connectionsItem = {
    id: "conexoes", to: "/connections", label: t("mainDrawer.listItems.connections"), icon: PlugIcon, keywords: "whatsapp instagram qr code numero canais",
    dot: connectionWarning ? { title: "Há conexão com problema" } : null,
  };

  const groups = [
    { id: "inicio", label: "", items: [
      gettingStarted && !gettingStarted.hidden && !gettingStarted.finished && {
        id: "comece-aqui", to: "/comece-aqui", label: "Comece aqui", icon: RocketIcon, keywords: "primeiros passos guia",
        badge: count(gettingStarted.missing, "Passos obrigatórios que faltam", false),
      },
      // Boas-vindas (T07, ui_v2_boasvindas): quem não é da gestão tem o guia curto do próprio trabalho, no mesmo lugar do menu
      welcomeGuide && !manager && { id: "comece-aqui", to: "/boas-vindas", label: "Comece aqui", icon: RocketIcon, keywords: "primeiros passos guia boas vindas" },
    ] },
    { id: "atendimento", label: "Atendimento", items: [
      { id: "conversas", to: "/tickets", label: "Conversas", icon: MessagesSquareIcon, keywords: "atendimento mensagens chat inbox tickets" },
      manager && { id: "contatos", to: "/contacts", label: t("mainDrawer.listItems.contacts"), icon: ContactIcon, keywords: "clientes pessoas lista" },
      // the management finds these two in Configurações; everyone else keeps them here
      !manager && canSeeConnections(user, whatsApps) && connectionsItem,
      !manager && { id: "respostas", to: "/quickAnswers", label: t("mainDrawer.listItems.quickAnswers"), icon: ZapIcon, keywords: "atalhos mensagens prontas" },
    ] },
    { id: "crm", label: "CRM", items: [
      user.role !== "relacionamento" && { id: "funil", to: "/crm", label: "Funil de captação", icon: KanbanSquareIcon, keywords: "leads kanban vendas matriculas etapas" },
      user.role !== "relacionamento" && {
        id: "painel-crm", to: "/crm/painel", label: "Painel do CRM", icon: LayoutDashboardIcon, keywords: "triagem novos leads",
        badge: count(tasks.triage || 0, "Leads novos para conferir até o fim do dia", (tasks.triageLate || 0) > 0),
      },
      manager && company && company.prospeccao && { id: "prospeccao", to: "/prospeccao", label: "Prospecção", icon: BriefcaseIcon, keywords: "mantenedores b2b vendas agente demonstracao" },
      { id: "tarefas", to: "/crm/tarefas", label: "Tarefas", icon: ListTodoIcon, keywords: "retorno lembretes atrasadas hoje", badge: tasksBadge },
      commercial && { id: "propostas", to: "/crm/propostas", label: "Propostas", icon: FileTextIcon, keywords: "bolsa simulacao desconto" },
      commercial && { id: "comissoes", to: "/crm/comissoes", label: "Comissões", icon: WalletIcon, keywords: "ganhos pagamento consultor" },
      { id: "metas", to: "/crm/metas-polos", alsoActive: ["/crm/metas", "/crm/matriculas"], label: "Metas", icon: GoalIcon, keywords: "objetivos polos matriculas" },
    ] },
    { id: "alunos", label: "Cursos e alunos", items: [
      { id: "grades", to: "/grades", label: "Grades", icon: LibraryIcon, keywords: "matriz curricular disciplinas" },
      { id: "cursos", to: "/cursos", label: "Cursos e materiais", icon: CoursesIcon, keywords: "catalogo materiais" },
      { id: "analise-curricular", to: "/analise-curricular", label: "Análise curricular", icon: FileSearchIcon, keywords: "aproveitamento retorno 24 horas", badge: count(followUps, "Retornos de 24 horas para registrar", false) },
    ] },
    { id: "tutoria", label: "Tutoria", items: [
      tutoring
        ? { id: "meus-alunos", to: "/meus-alunos", alsoActive: ["/ambientacao"], label: manager ? "Alunos da tutoria" : "Meus alunos", icon: UsersRoundIcon, keywords: "ambientacao tutoria alunos", badge: count(tasks.onboarding || 0, "Alunos esperando a ambientação", false) }
        : { id: "ambientacao", to: "/ambientacao", label: "Ambientação", icon: MonitorCheckIcon, keywords: "alunos boas vindas", badge: count(tasks.onboarding || 0, "Alunos esperando a ambientação", false) },
      canOperateRetention(user) && { id: "retencao", to: "/crm/retencao", label: "Retenção", icon: HeartPulseIcon, keywords: "evasao desistencia" },
      billetsArea && { id: "boletos", to: "/boletos", label: "Boletos", icon: BanknoteIcon, keywords: "mensalidade pagamento polos lote" },
      tutoring && { id: "analise-academica", to: "/analise-academica", label: "Análise acadêmica", icon: BookOpenCheckIcon, keywords: "notas desempenho" },
      tutoring && { id: "alunos-portal", to: "/alunos", label: "Alunos do portal", icon: GraduationCapIcon, keywords: "portal acesso" },
      commercial && { id: "afiliados", to: "/afiliados", label: "Afiliados", icon: Share2Icon, keywords: "indicacao parceiros link" },
    ] },
    { id: "automacao", label: "Automação e IA", items: [
      manager && { id: "agentes", to: "/ai-agents", label: "Agentes de IA", icon: BotIcon, keywords: "inteligencia artificial robo respostas", badge: count(aiReview, "Respostas da equipe para você revisar", false) },
      manager && { id: "chatbot", to: "/chatbot", label: "Chatbot e fluxos", icon: WorkflowIcon, keywords: "automacao fluxo bot" },
      manager && connectionsItem,
      { id: "agendamentos", to: "/schedules", label: "Agendamentos", icon: CalendarClockIcon, keywords: "mensagens programadas" },
      ["admin", "coordenacao", "consultor", "tutor", "academico"].includes(roleKey) && { id: "campanhas", to: "/campaigns", label: "Campanhas", icon: MegaphoneIcon, keywords: "disparo envio em massa listas" },
      manager && { id: "publicacoes", to: "/publicacoes", label: "Publicações", icon: ImageIcon, keywords: "posts instagram facebook tiktok redes sociais agendar" },
    ] },
    { id: "analises", label: "Análises", items: [
      dashboard && { id: "painel", to: "/painel", label: "Painel", icon: ActivityIcon, keywords: "dashboard atendimento atividades mapa de calor tempo de resposta" },
      manager && { id: "estatisticas", to: "/estatisticas", alsoActive: ["/reports", "/estatisticas/tutoria", "/estatisticas/captacao", "/estatisticas/site"], label: "Estatísticas", icon: BarChartIcon, keywords: "relatorios numeros equipe" },
      ["tutor", "academico"].includes(user.role) && !manager
        ? { id: "minha-tutoria", to: "/estatisticas/tutoria", label: "Minha tutoria", icon: LineChartIcon, keywords: "numeros tutoria" }
        : { id: "meu-desempenho", to: "/meu-desempenho", alsoActive: manager ? [] : ["/estatisticas", "/reports", "/estatisticas/captacao"], label: "Meu desempenho", icon: GaugeIcon, keywords: "meus resultados metas" },
    ] },
    { id: "administracao", label: "Administração", items: [
      manager && {
        id: "configuracoes", to: "/configuracoes", alsoActive: ["/quickAnswers", "/settings"], label: "Configurações", icon: SlidersIcon, keywords: "usuarios polos equipe filas etiquetas email integracoes empresa",
        dot: connectionWarning ? { title: "Há conexão desconectada" } : null,
        badge: !connectionWarning ? count(aiReview, "Respostas da equipe para você revisar", false) : null,
      },
      // T16 (ui_v2_revenda): só o dono da revenda
      reseller && { id: "revenda", to: "/revenda", label: "Revenda", icon: StoreIcon, keywords: "clientes ambientes cobranca fatura suspender" },
    ] },
  ];

  // only what the person can see, in a plan that has the screen; a group with no item does not exist
  return groups
    .map((g) => ({ ...g, items: g.items.filter((i) => i && screenInPlan(company, i.to)) }))
    .filter((g) => g.items.length > 0);
};

// every item in one list (the quick search reads it)
export const flatMenu = (groups) => groups.flatMap((g) => g.items.map((i) => ({ ...i, group: g.label })));

const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// the quick search: every word of what was typed must be in the name, the group or the keywords; the name beginning with it comes first
export const searchMenu = (items, query) => {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  const scored = items.map((i) => {
    const name = fold(i.label);
    const hay = `${name} ${fold(i.group)} ${fold(i.keywords)}`;
    if (!words.every((w) => hay.includes(w))) return null;
    return { i, rank: name.startsWith(words[0]) ? 0 : name.includes(words[0]) ? 1 : 2 };
  }).filter(Boolean);
  return scored.sort((a, b) => a.rank - b.rank).map((s) => s.i);
};
