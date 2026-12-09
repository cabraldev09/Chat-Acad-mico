import CopilotSettings from "../../components/Copilot/Settings";
import Operations from "./Operations";
import MetaTemplates from "./MetaTemplates";
import Readiness from "./Readiness";
import DataRetention from "./DataRetention";
import CatalogBackup from "./CatalogBackup";
import Reseller from "./Reseller";
import useResellerOwner from "../../hooks/useResellerOwner";
import Captacao from "./Captacao";
import PoloPages from "./PoloPages";
import BilletSettings from "./BilletSettings";
import Routine from "./Routine";
import React, { Suspense, lazy, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useHistory, useLocation } from "react-router-dom";
import { toast } from "react-toastify";
import { Button, FormControlLabel, InputAdornment, MenuItem, Switch, TextField, Typography, makeStyles, useMediaQuery } from "@material-ui/core";
import {
  BellRing, Building2, CalendarDays, Clock, CreditCard, FileInput, GraduationCap, Search, Shuffle,
  Settings2, Tags, Users, Workflow, FileText, MapPin, Inbox, KanbanSquare, Filter, BookOpen, Briefcase, TextCursorInput, Plug, ListChecks, ListTodo, SlidersHorizontal, Bug, Trash2, Mail, Calculator, Gauge, Archive, DatabaseBackup, Wallet, Layers, Store, LayoutTemplate, UserCircle2,
} from "lucide-react";

import MainContainer, { EmbeddedContext } from "../../components/MainContainer";
import SectionBoundary from "../../components/SectionBoundary";
import MainHeader from "../../components/MainHeader";
import Title from "../../components/Title";
import TimezoneSelect from "../../components/TimezoneSelect";
import { Capture, Distribution, EfiSettings, EnrollmentRules, HoursAndAlerts } from "../CRM/Settings";
import { SetCard, Fields, Fold, SaveBar, Gap } from "./ui";
import CompanyForm from "./Company";
import { useCompany } from "../../context/Company/CompanyContext";
import CoursePages from "../CRM/CoursePages";
import { AuthContext } from "../../context/Auth/AuthContext";
import { WhatsAppsContext } from "../../context/WhatsApp/WhatsAppsContext";
import { isManager, isStrictAdmin } from "../../utils/access";
import openSocket from "../../services/socket-io";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { fetchAllUsersPage } from "../../utils/fetchAllUsers";
import { ErrorState } from "../../components/ui";
import { BUILD } from "../../utils/versionWatch";
import { confirmDialog } from "../../components/ConfirmDialog";
import { appTz } from "../../utils/appTime";
import PlanUsage from "./PlanUsage";
import PlanUsageV2 from "./PlanUsageV2";
import PlanPricing from "./PlanPricing";
import BrandLoader from "../../components/BrandLoader";
import NewScreens from "./NewScreens";
import FrameV2 from "./FrameV2";
import MyProfile from "./MyProfile";
import useUiV2 from "../../hooks/useUiV2";

// the lists that used to be pages of their own open here, beside the menu (loaded only when opened)
const UsersPage = lazy(() => import("../Users"));
const PolosPage = lazy(() => import("../Polos"));
const QueuesPage = lazy(() => import("../Queues"));
const TagsPage = lazy(() => import("../Tags"));
const WebhooksPage = lazy(() => import("../Webhooks"));
const CrmLists = lazy(() => import("../CRM/Settings"));
// the parts of the old page "Funil, cursos e propostas", by the number of its tab
const CRM_PART = { etapas: 0, cursos: 1, universidades: 2, propostas: 3, funis: 4, campos: 5 };

// Configurações: where the rules of the system are set. Each group holds the real controls (saved as soon as they change);
// The lists that are not in the side menu (people, polos, queues, the CRM lists...) open here beside the menu, never a second way to what
// the menu already has.
// grouped in a few sections with short titles; each group lists the words a person would search for (the search finds the setting,
// not only the name of the group)
const GROUPS = [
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
  { id: "calendario", section: "Matrícula", label: "Calendário e documentos", icon: CalendarDays, hint: "Períodos, turmas, prazos e documentos", keywords: "período ingresso padrão calendário turma entrada prazo matrícula boleto documentos exigidos cobrar" },
  { id: "captacao", section: "Matrícula", label: "Captação", icon: FileInput, hint: "Formulários, páginas públicas e anúncios", keywords: "formulário site página curso lead captação página de captura página de links link na bio polo utm aproveitamento histórico disciplinas meta conversões anúncio pixel conjunto de dados evento" },
  { id: "pagamentos", section: "Matrícula", label: "Pagamentos", icon: CreditCard, hint: "Conta da Efí para a taxa de matrícula", admin: true, system: true, keywords: "efí boleto bolix pix taxa pagamento client id secret wallet repasse comissão vendedor vencimento tarifa" },
  { id: "boletos", section: "Matrícula", label: "Boletos dos alunos", icon: Wallet, hint: "Área de boletos, modelos e opt-in", admin: true, system: true, keywords: "boleto mensalidade siaa aluno ativo pdf lote aprovação opt-in contrato termo aceite cobrança" },
  { id: "regras", section: "Matrícula", label: "Regras acadêmicas", icon: Calculator, hint: "Vagas extras e semestres nas previsões", admin: true, keywords: "vagas semestres previsão análise curricular regras disciplinas extras" },
  { id: "modelos", section: "WhatsApp e custos", label: "Modelos da Meta", icon: FileText, hint: "Modelos e onde cada um é usado", keywords: "template modelo meta aprovado utilidade marketing abertura autorizar envio categoria" },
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
const PROFILE = { id: "perfil", section: "", label: "Meu perfil", icon: UserCircle2, hint: "Seus dados, senha e aparência", keywords: "perfil conta nome senha telefone e-mail tema aparência escuro claro" };
// old links (alerts, bookmarks) to groups that were renamed or merged
const ALIASES = { meta: "limites", custos: "limites", operacao: "limites", cadastros: "usuarios", equipe: "usuarios", api: "integracoes", webhooks: "integracoes", funil: "etapas" };
const plainText = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const useStyles = makeStyles((theme) => ({
  // on a computer the list of groups and the open group scroll each on their own (the list never runs away with the page); on a phone one scroll
  body: { flex: 1, minHeight: 0, overflow: "hidden", display: "flex", [theme.breakpoints.down("sm")]: { display: "block", overflowY: "auto", overflowX: "hidden", ...theme.scrollbarStyles, paddingBottom: theme.spacing(4) }, [theme.breakpoints.down("xs")]: { padding: "0 12px 32px" } },
  layout: { flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "260px minmax(0,1fr)", gridTemplateRows: "minmax(0, 1fr)", gap: theme.spacing(3), [theme.breakpoints.down("sm")]: { gridTemplateColumns: "1fr", gridTemplateRows: "auto" } },
  scrollArea: { minHeight: 0, overflowY: "auto", overflowX: "hidden", overscrollBehavior: "contain", ...theme.scrollbarStyles, paddingBottom: theme.spacing(4), [theme.breakpoints.down("sm")]: { overflow: "visible", paddingBottom: 0 } },
  // on the phone the groups become one row that slides sideways (not a tall block of buttons)
  // the phone shows the list of groups first and the group in full after a tap (with "Voltar"), like the settings of a phone
  rail: { display: "flex", flexDirection: "column", gap: 2, paddingRight: 4 },
  railBtn: {
    border: 0, background: "transparent", color: theme.palette.text.secondary, textAlign: "left", cursor: "pointer", fontFamily: "inherit", padding: "9px 12px", borderRadius: 12,
    display: "flex", gap: 11, alignItems: "center", "& > svg": { flex: "none" }, "&:hover": { background: theme.palette.action.hover, color: theme.palette.text.primary },
    [theme.breakpoints.down("sm")]: { padding: "12px", borderBottom: theme.border.divider, borderRadius: 0 },
  },
  railOn: { background: theme.palette.action.selected, color: theme.palette.text.primary },
  railLabel: { fontSize: 14, fontWeight: 600, lineHeight: 1.2 },
  railSection: { fontSize: 11, fontWeight: 700, letterSpacing: ".07em", textTransform: "uppercase", color: theme.palette.text.secondary, opacity: 0.8, padding: "14px 12px 4px", "&:first-child": { paddingTop: 2 } },
  pending: { marginLeft: "auto", minWidth: 20, height: 20, padding: "0 6px", borderRadius: 10, background: "#dc2626", color: "#fff", fontSize: 11.5, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none" },
  back: { display: "none !important", [theme.breakpoints.down("sm")]: { display: "inline-flex !important" } },
  railHint: { fontSize: 11.5, opacity: 0.75 },
  panel: { display: "grid", gap: theme.spacing(2), maxWidth: 820 },
  // a list that used to be its own page (people, polos, CRM lists): the whole width, its own title and buttons
  panelWide: { maxWidth: "none", minWidth: 0 },
  embed: { display: "flex", flexDirection: "column", minWidth: 0, minHeight: 480 },
  head: { marginBottom: theme.spacing(0.5) },
  h: { fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" },
  sub: { fontSize: 13.5, color: theme.palette.text.secondary, marginTop: 2 },
  card: { borderRadius: 16, padding: theme.spacing(2.25), display: "grid", gap: theme.spacing(1.25), background: theme.palette.cards.background },
  cardTitle: { fontWeight: 700, fontSize: 15 },
  hint: { fontSize: 12.5, color: theme.palette.text.secondary },
  row: { display: "flex", gap: theme.spacing(1), alignItems: "flex-start", flexWrap: "wrap" },
  conn: { display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: theme.border.divider, "&:first-of-type": { borderTop: 0 } },
  dot: { width: 9, height: 9, borderRadius: "50%", flexShrink: 0 },
}));

const HOURS = [4, 8, 12, 24, 48, 72];
const REMINDER = [0, 15, 30, 60, 120];

// the settings of the system, saved as soon as they change
// a failed load never shows the forms with default values (a change there would overwrite the real settings): it shows the error
const useSettings = () => {
  const [values, setValues] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setFailed(false);
    api.get("/settings").then(({ data }) => setValues(Object.fromEntries(data.map((s) => [s.key, s.value])))).catch((e) => { toastError(e); setFailed(true); });
    const socket = openSocket();
    socket.on("settings", (d) => { if (d.action === "update") setValues((cur) => ({ ...cur, [d.setting.key]: d.setting.value })); });
    return () => socket.disconnect();
  }, [attempt]);
  const save = useCallback(async (key, value) => {
    let previous;
    setValues((cur) => { previous = cur && cur[key]; return { ...cur, [key]: value }; });
    // true: saved. false: refused or failed (the value goes back and the error is shown): who asked may say something else only after a true
    try { await api.put(`/settings/${key}`, { value: String(value) }); toast.success("Configuração salva."); return true; } catch (err) { setValues((cur) => ({ ...cur, [key]: previous })); toastError(err); return false; }
  }, []);
  return [values, save, failed, () => setAttempt((n) => n + 1)];
};

// the CRM rules (distribution, hours, form...) live in their own endpoint
const useCrm = (enabled) => {
  const [s, setS] = useState({});
  const [users, setUsers] = useState([]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    setFailed(false);
    api.get("/crm/settings").then(({ data }) => setS(data)).catch((e) => { toastError(e); setFailed(true); });
    fetchAllUsersPage().then(({ data }) => setUsers(data.users || [])).catch(() => undefined);
  }, [enabled, attempt]);
  const save = async (patch) => {
    try { const { data } = await api.put("/crm/settings", patch); setS(data); toast.success("Salvo."); return true; } catch (err) { toastError(err); return false; }
  };
  return { s, setS, save, users, failed, retry: () => setAttempt((n) => n + 1) };
};

const Geral = ({ values, save }) => {
  // without a name chosen: the name of the company of the installation (Configurações → Empresa e marca)
  const { company } = useCompany();
  const fallback = company.name || "";
  return (
  <SetCard title="Instituição" sub="O nome que o assistente de IA usa para se apresentar e nas mensagens prontas. Todos os horários e o “hoje” dos relatórios seguem o fuso.">
    <Fields>
      <TextField variant="outlined" size="small" label="Nome da instituição" defaultValue={values.institution_name || fallback}
        inputProps={{ maxLength: 80 }} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== (values.institution_name || fallback)) save("institution_name", v); }} />
      <TimezoneSelect value={values.appTimezone || appTz()} onChange={(v) => save("appTimezone", v)} />
    </Fields>
  </SetCard>
  );
};

const Horario = ({ values, save, crm }) => (
  <>
    <SetCard title="Expediente e lead sem resposta" sub="Com o horário ligado, o tempo de resposta e os alertas contam só as horas de trabalho.">
      <HoursAndAlerts s={crm.s} save={crm.save} />
    </SetCard>
    <Operations part="prazos" />
    <SetCard title="Meta de tempo de resposta" sub="Usada nas Estatísticas para contar quem foi respondido no prazo. Salva ao escolher.">
      <Fields>
        <TextField select variant="outlined" size="small" label="Responder em até" value={Number(values.response_sla_minutes || 15)} onChange={(e) => save("response_sla_minutes", e.target.value)} InputLabelProps={{ shrink: true }}>
          {[5, 10, 15, 30, 60].map((m) => (<MenuItem key={m} value={m}>{m} minutos</MenuItem>))}
        </TextField>
      </Fields>
    </SetCard>
  </>
);

const Atendimento = ({ values, save, crm }) => {
  const reactivationOff = String(values.ai_reactivation ?? "1") === "0";
  return (
    <>
      <Distribution s={crm.s} setS={crm.setS} save={crm.save} users={crm.users} />
      <SetCard title="Lembretes automáticos" sub="Salvos ao escolher. O agente manda “Tá por aí?” depois do silêncio e mais dois lembretes no horário comercial; quem continua sem responder vai para o consultor.">
        <Fields>
          <TextField select variant="outlined" size="small" label="Lembrar quem largou o chatbot após" value={Number(values.chatbot_reminder_minutes ?? 30)} onChange={(e) => save("chatbot_reminder_minutes", e.target.value)} InputLabelProps={{ shrink: true }}>
            {REMINDER.map((m) => (<MenuItem key={m} value={m}>{m === 0 ? "Não lembrar" : `${m} minutos`}</MenuItem>))}
          </TextField>
          <Gap />
          <TextField select variant="outlined" size="small" label="Lembretes do agente de IA" value={reactivationOff ? "0" : "1"} onChange={(e) => save("ai_reactivation", e.target.value)} InputLabelProps={{ shrink: true }}>
            <MenuItem value="1">Ligados</MenuItem>
            <MenuItem value="0">Desligados</MenuItem>
          </TextField>
          <TextField select variant="outlined" size="small" label="Primeiro lembrete do agente após" value={Number(values.ai_reactivation_minutes ?? 10)} onChange={(e) => save("ai_reactivation_minutes", e.target.value)} InputLabelProps={{ shrink: true }} disabled={reactivationOff} inputProps={{ "data-testid": "ai-reactivation-minutes" }}>
            {[5, 10, 15, 20, 30, 60].map((m) => (<MenuItem key={m} value={m}>{m} minutos</MenuItem>))}
          </TextField>
        </Fields>
      </SetCard>
      <Operations part="acompanhamento" />
      <Operations part="equipe" />
    </>
  );
};

const Tutoria = ({ values, save }) => {
  const classes = useStyles();
  const { whatsApps } = useContext(WhatsAppsContext);
  const numbers = (whatsApps || []).filter((w) => (w.channel || "whatsapp") === "whatsapp" || w.channel === "whatsapp_cloud");
  // the old default number (before Conexões → Função do número = Tutoria) only shows where it is still set
  const legacy = Number(values.tutoria_whatsapp_id || 0) > 0;
  return (
    <>
      <SetCard title="Boas-vindas do tutor" sub="O texto que o tutor recebe pronto na conversa do aluno recém-matriculado. O tutor edita e envia; o sistema nunca envia sozinho. Cada tutor pode ter o próprio em Ambientação.">
        <TextField fullWidth multiline rows={5} variant="outlined" label="Mensagem de boas-vindas da empresa"
          defaultValue={values.onboarding_welcome_template || ""} key={values.onboarding_welcome_template || "vazio"}
          placeholder="{{saudacao}} Eu sou {{tutor}}, tutor(a) da {{instituicao}}[[ no polo {{polo}}]], e vou acompanhar você[[ no curso de {{curso}}]]..."
          onBlur={(e) => { if (e.target.value !== (values.onboarding_welcome_template || "")) save("onboarding_welcome_template", e.target.value); }}
          InputLabelProps={{ shrink: true }} />
        <div className={classes.hint}>Variáveis: {"{{saudacao}}"}, {"{{primeiro_nome}}"}, {"{{nome}}"}, {"{{tutor}}"}, {"{{polo}}"}, {"{{curso}}"} e {"{{instituicao}}"}. O trecho entre [[ e ]] só aparece quando as variáveis dentro dele têm valor. Em branco, vale o texto padrão.</div>
      </SetCard>
      <SetCard title="Número e prazo" sub="Ao confirmar a matrícula, o aluno recebe o número da tutoria para salvar. Passado o prazo sem contato, a tutoria e a coordenação são avisadas.">
        <Fields>
          <TextField variant="outlined" size="small" label="Número da tutoria (com DDD)" placeholder="69 99325-8103" helperText="Em branco, usa o número da conexão de Tutoria"
            defaultValue={values.tutoria_numero || ""} key={`tn-${values.tutoria_numero || ""}`} InputLabelProps={{ shrink: true }}
            onBlur={(e) => { const v = e.target.value.replace(/\D/g, ""); const full = v && (v.length === 10 || v.length === 11) ? `55${v}` : v; if (full !== (values.tutoria_numero || "")) save("tutoria_numero", full); }} />
          <TextField select variant="outlined" size="small" label="Avisar sem primeiro contato após" value={Number(values.onboarding_sla_hours || 24)} onChange={(e) => save("onboarding_sla_hours", e.target.value)} InputLabelProps={{ shrink: true }}>
            {HOURS.map((h) => (<MenuItem key={h} value={h}>{h} horas</MenuItem>))}
          </TextField>
        </Fields>
      </SetCard>
      {legacy && (
        <SetCard title="Número padrão da tutoria (instalações antigas)" sub="Prefira marcar o número em Conexões → Função do número = Tutoria. Escolha “Nenhum” depois disso.">
          <Fields>
            <TextField select variant="outlined" size="small" label="Número padrão da tutoria" value={Number(values.tutoria_whatsapp_id || 0)} onChange={(e) => save("tutoria_whatsapp_id", e.target.value)} InputLabelProps={{ shrink: true }}>
              <MenuItem value={0}>Nenhum</MenuItem>
              {numbers.map((w) => (<MenuItem key={w.id} value={w.id}>{w.name}</MenuItem>))}
            </TextField>
          </Fields>
        </SetCard>
      )}
    </>
  );
};

const Pagamentos = () => {
  const [stages, setStages] = useState([]);
  useEffect(() => { api.get("/lead-stages").then(({ data }) => setStages(data)).catch(() => undefined); }, []);
  return <EfiSettings stages={stages} />;
};

// the rules of the academic engine (curricular and academic analysis): how many extra disciplines a semester takes
// the same rules for every polo: only the administrator changes them; the coordination reads them
const RegrasAcademicas = ({ canSave = false }) => {
  const classes = useStyles();
  const [r, setR] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get("/analysis/rules").then(({ data }) => { setR(data); setSaved(data); }).catch(toastError); }, []);
  if (!r) return <BrandLoader size={28} />;
  const add = r.additionalSemesterCapacityRule || { type: "SAME_AS_LAST_PERIOD" };
  const save = async () => {
    setBusy(true);
    try { const { data } = await api.put("/analysis/rules", r); setR(data); setSaved(data); toast.success("Regras salvas. As próximas análises e recálculos já usam estes valores."); } catch (e) { toastError(e); }
    setBusy(false);
  };
  return (
    <SetCard title="Regras das previsões" sub="Valem para a análise curricular e para a acadêmica. Uma análise já feita só muda quando for recalculada.">
      <div className={classes.row}>
        <TextField size="small" variant="outlined" type="number" label="Disciplinas extras por semestre" value={r.extraSubjectsAllowed} onChange={(e) => setR({ ...r, extraSubjectsAllowed: e.target.value })} style={{ width: 240 }} InputLabelProps={{ shrink: true }} helperText="Hoje: +3 além das do período" />
        <TextField size="small" variant="outlined" type="number" label="Máximo de disciplinas por semestre" value={r.maximumSubjectsPerSemester ?? ""} onChange={(e) => setR({ ...r, maximumSubjectsPerSemester: e.target.value === "" ? null : e.target.value })} style={{ width: 260 }} InputLabelProps={{ shrink: true }} helperText="Em branco: sem teto" />
        <TextField size="small" variant="outlined" type="number" label="Semestres adicionais simulados" value={r.maxAdditionalSemesters} onChange={(e) => setR({ ...r, maxAdditionalSemesters: e.target.value })} style={{ width: 230 }} InputLabelProps={{ shrink: true }} helperText="Limite de segurança" />
      </div>
      <div className={classes.row}>
        <TextField select size="small" variant="outlined" label="Se sobrar pendência depois do último período" value={add.type} onChange={(e) => setR({ ...r, additionalSemesterCapacityRule: e.target.value === "FIXED_VALUE" ? { type: "FIXED_VALUE", value: add.value || 11 } : { type: e.target.value } })} style={{ minWidth: 0, width: "100%", maxWidth: 420 }} InputLabelProps={{ shrink: true }}>
          <MenuItem value="SAME_AS_LAST_PERIOD">Cria semestres com a mesma capacidade do último período</MenuItem>
          <MenuItem value="FIXED_VALUE">Cria semestres com um número fixo de disciplinas</MenuItem>
          <MenuItem value="UNCONFIGURED">Não cria: a previsão fica em aberto com aviso</MenuItem>
        </TextField>
        {add.type === "FIXED_VALUE" && <TextField size="small" variant="outlined" type="number" label="Disciplinas por semestre" value={add.value || ""} onChange={(e) => setR({ ...r, additionalSemesterCapacityRule: { type: "FIXED_VALUE", value: e.target.value } })} style={{ width: 200 }} InputLabelProps={{ shrink: true }} />}
        <FormControlLabel control={<Switch color="primary" checked={!!r.reviewCountsAsPending} onChange={(e) => setR({ ...r, reviewCountsAsPending: e.target.checked })} />} label="Disciplina “a revisar” conta como pendente" />
      </div>
      {canSave ? <SaveBar dirty={JSON.stringify(r) !== JSON.stringify(saved)} busy={busy} onSave={save} onDiscard={() => setR(saved)} />
        : <Typography className={classes.hint} data-testid="rules-readonly">Valem para todos os polos: só o administrador altera.</Typography>}
    </SetCard>
  );
};

// the e-mail the system sends from ("Esqueci minha senha", the team, the affiliates, the student portal): an SMTP account or Resend.
// The password and the key are typed here and never come back.
const Email = () => {
  const classes = useStyles();
  const [f, setF] = useState(null);
  const [savedF, setSavedF] = useState(null);
  const [pass, setPass] = useState("");
  const [key, setKey] = useState("");
  const [inbound, setInbound] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get("/mail/settings").then(({ data }) => { setF(data); setSavedF(data); }).catch(toastError); }, []);
  if (!f) return <BrandLoader size={28} />;
  const dirty = JSON.stringify(f) !== JSON.stringify(savedF) || !!pass.trim() || !!key.trim() || !!inbound.trim();
  const set = (k) => (e) => { const value = e.target.value; setF((cur) => ({ ...cur, [k]: value })); };
  const resend = f.provider === "resend";
  const ready = resend ? f.hasResendKey && !!f.fromEmail : f.hasPassword;
  const save = async () => {
    setBusy(true);
    try {
      const body = { provider: f.provider || "smtp", fromName: f.fromName, replyTo: f.replyTo || "" };
      if (resend) Object.assign(body, { fromEmail: f.fromEmail || "", forwardTo: f.forwardTo || "" });
      else Object.assign(body, { host: f.host, port: Number(f.port), secure: !!f.secure, user: f.user });
      if (pass.trim()) body.pass = pass;
      if (key.trim()) body.resendKey = key.trim();
      if (inbound.trim()) body.inboundSecret = inbound.trim();
      const { data } = await api.put("/mail/settings", body);
      setF(data);
      setSavedF(data);
      setPass("");
      setKey("");
      setInbound("");
      toast.success("E-mail salvo.");
    } catch (e) { toastError(e); }
    setBusy(false);
  };
  const test = async () => {
    setBusy(true);
    try { const { data } = await api.post("/mail/test", {}); toast.success(`E-mail de teste enviado para ${data.to}.`); } catch (e) { toastError(e); }
    setBusy(false);
  };
  const secret = (label, value, onChange, placeholder) => (
    <TextField size="small" variant="outlined" label={label} type={show ? "text" : "password"} value={value} onChange={onChange} fullWidth autoComplete="new-password"
      placeholder={placeholder} InputLabelProps={{ shrink: true }}
      InputProps={{ endAdornment: <InputAdornment position="end"><Button size="small" onClick={() => setShow((v) => !v)}>{show ? "Ocultar" : "Mostrar"}</Button></InputAdornment> }} />
  );
  return (
    <SetCard title="Conta que envia" sub="Todos os e-mails do sistema saem daqui: senha, boas-vindas da equipe, afiliados, portal do aluno e avisos.">
      <TextField select size="small" variant="outlined" label="Como enviar" value={f.provider || "smtp"} onChange={set("provider")} style={{ maxWidth: 360 }} InputLabelProps={{ shrink: true }}>
        <MenuItem value="resend">Resend (recomendado)</MenuItem>
        <MenuItem value="smtp">Conta de e-mail (SMTP, ex.: Gmail)</MenuItem>
      </TextField>
      {resend ? (
        <>
          <div className={classes.hint}>
            Use uma chave do Resend com Full access (a Sending access só envia: não lê os e-mails recebidos, e eles deixam de ser encaminhados) e um remetente do domínio verificado, por exemplo nao-responda@mail.suaempresa.com.br.
          </div>
          {secret(f.hasResendKey ? "Chave do Resend (já salva; cole só para trocar)" : "Chave do Resend", key, (e) => { const value = e.target.value; setKey(value); }, f.hasResendKey ? "••••••••" : "re_...")}
          <TextField size="small" variant="outlined" label="E-mail que envia (domínio verificado)" value={f.fromEmail || ""} onChange={set("fromEmail")} fullWidth InputLabelProps={{ shrink: true }} />
          <div className={classes.cardTitle} style={{ marginTop: 8 }}>E-mails recebidos</div>
          <div className={classes.hint}>
            Cada pessoa da equipe tem um endereço com o próprio nome (ex.: joao.silva@mail.suaempresa.com.br). O que chega nele é encaminhado, com anexos, para o e-mail cadastrado dela no Chat. Endereços sem dono (ou nomes repetidos) vão para o e-mail abaixo; sem ele, para os administradores. No Resend, o webhook “email.received” aponta para o endereço da API terminado em /webhooks/resend.
          </div>
          <TextField size="small" variant="outlined" label="Endereço sem dono vai para" value={f.forwardTo || ""} onChange={set("forwardTo")} fullWidth placeholder="gerencia@exemplo.com" InputLabelProps={{ shrink: true }} />
          {(f.aliases || []).length > 0 && (
            <div className={classes.hint}>
              <b>Endereço de cada pessoa</b>
              {(f.aliases || []).map((a) => (
                <div key={a.address + a.name}>{a.name}: {a.address} → {a.shared ? "nome repetido, vai para o endereço sem dono" : a.forwardsTo}</div>
              ))}
            </div>
          )}
          {secret(f.hasInboundSecret ? "Segredo do webhook (já salvo; cole só para trocar)" : "Segredo do webhook do Resend", inbound, (e) => { const value = e.target.value; setInbound(value); }, f.hasInboundSecret ? "••••••••" : "whsec_...")}
        </>
      ) : (
        <>
          <div className={classes.hint}>
            Para uma conta Gmail, ative a verificação em duas etapas, crie uma “senha de app” em myaccount.google.com/apppasswords e digite aqui.
          </div>
          <TextField size="small" variant="outlined" label="E-mail que envia" value={f.user || ""} onChange={set("user")} fullWidth InputLabelProps={{ shrink: true }} />
          {secret(f.hasPassword ? "Senha de app (já salva; digite só para trocar)" : "Senha de app", pass, (e) => { const value = e.target.value; setPass(value); }, f.hasPassword ? "••••••••" : "xxxx xxxx xxxx xxxx")}
          <div className={classes.row}>
            <TextField size="small" variant="outlined" label="Servidor" value={f.host || ""} onChange={set("host")} style={{ flex: 1, minWidth: 200 }} InputLabelProps={{ shrink: true }} />
            <TextField size="small" variant="outlined" label="Porta" type="number" value={f.port || ""} onChange={set("port")} style={{ width: 110 }} InputLabelProps={{ shrink: true }} />
            <FormControlLabel control={<Switch color="primary" checked={!!f.secure} onChange={(e) => { const checked = e.target.checked; setF((cur) => ({ ...cur, secure: checked })); }} />} label="Conexão segura (SSL)" />
          </div>
        </>
      )}
      <TextField size="small" variant="outlined" label="Nome que aparece como remetente" value={f.fromName || ""} onChange={set("fromName")} fullWidth InputLabelProps={{ shrink: true }} />
      <TextField size="small" variant="outlined" label="Respostas vão para (opcional)" value={f.replyTo || ""} onChange={set("replyTo")} fullWidth placeholder="atendimento@mail.suaempresa.com.br" InputLabelProps={{ shrink: true }} />
      <SaveBar dirty={dirty} busy={busy} onSave={save} onDiscard={() => { setF(savedF); setPass(""); setKey(""); setInbound(""); }}
        note={ready ? (resend ? "Chave e remetente salvos." : "Senha salva.") : resend ? "Falta a chave ou o remetente." : "Falta a senha de app."}>
        <Button variant="outlined" onClick={test} disabled={busy || !ready || dirty}>Enviar e-mail de teste para mim</Button>
      </SaveBar>
    </SetCard>
  );
};

// the e-mails the system sends: what each is for, when it goes out, and how it looks (with example data)
const EmailModels = () => {
  const classes = useStyles();
  const [list, setList] = useState(null);
  const [key, setKey] = useState("");
  const [view, setView] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get("/mail/templates").then(({ data }) => { setList(data); if (data[0]) setKey(data[0].key); }).catch(toastError); }, []);
  useEffect(() => { if (!key) return; setView(null); api.get(`/mail/templates/${key}/preview`).then(({ data }) => setView(data)).catch(toastError); }, [key]);
  if (!list) return null;
  const current = list.find((t) => t.key === key);
  const send = async () => {
    setBusy(true);
    try { const { data } = await api.post(`/mail/templates/${key}/test`, {}); toast.success(`Exemplo enviado para ${data.to}.`); } catch (e) { toastError(e); }
    setBusy(false);
  };
  return (
    <SetCard>
      <Fold label="Ver os e-mails que o sistema envia">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
        <div style={{ display: "grid", gap: 6, alignContent: "start" }}>
          {list.map((t) => (
            <button key={t.key} type="button" onClick={() => setKey(t.key)}
              style={{ textAlign: "left", cursor: "pointer", padding: "10px 12px", borderRadius: 10, border: `1px solid ${t.key === key ? "#0B4279" : "rgba(128,128,128,.3)"}`, background: t.key === key ? "rgba(11,66,121,.08)" : "transparent", color: "inherit", font: "inherit" }}>
              <div style={{ fontWeight: 600 }}>{t.title}</div>
              <div style={{ fontSize: 12, opacity: 0.7 }}>{t.audience} · {t.automatic ? "automático" : "manual"}</div>
            </button>
          ))}
        </div>
        <div style={{ minWidth: 0 }}>
          {current && <>
            <div style={{ fontWeight: 600 }}>{view ? view.subject : current.subject}</div>
            <div className={classes.hint} style={{ marginBottom: 8 }}>{current.trigger}</div>
            <div className={classes.row} style={{ marginBottom: 8 }}>
              <Button variant="outlined" size="small" onClick={send} disabled={busy}>Enviar este exemplo para mim</Button>
            </div>
            <iframe title="Prévia do e-mail" sandbox="" srcDoc={view ? view.html : ""} style={{ width: "100%", height: 560, border: "1px solid rgba(128,128,128,.3)", borderRadius: 10, background: "#eef2f7" }} />
          </>}
        </div>
      </div>
      </Fold>
    </SetCard>
  );
};

// every screen that failed to draw in someone's browser. "Resumo" groups the same failure (screen + message) with how often,
// how many people and which versions of the code; "Registros" lists each one with the code shown on that person's screen.
// the date of a failure in the timezone of the system (Rondônia), not the one of whoever has the browser open, and how long ago
const errWhen = (v) => {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "-";
  const at = new Intl.DateTimeFormat("pt-BR", { timeZone: appTz(), day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(d).replace(",", " às");
  const min = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
  const ago = min < 1 ? "agora" : min < 60 ? `há ${min} min` : min < 1440 ? `há ${Math.floor(min / 60)} h` : `há ${Math.floor(min / 1440)} d`;
  return `${at} (${ago})`;
};

const ErrosDeTela = () => {
  const classes = useStyles();
  const [view, setView] = useState("resumo");
  const [days, setDays] = useState(30);
  const [onlyCurrent, setOnlyCurrent] = useState(true);
  const [groups, setGroups] = useState(null);
  const [rows, setRows] = useState(null);
  const [code, setCode] = useState("");

  const loadGroups = useCallback(() => {
    api.get("/client-errors/summary", { params: { days } }).then(({ data }) => setGroups(Array.isArray(data) ? data : [])).catch((e) => { setGroups([]); toastError(e); });
  }, [days]);
  const loadRows = useCallback(() => {
    api.get("/client-errors", { params: code.trim() ? { code: code.trim() } : {} }).then(({ data }) => setRows(Array.isArray(data) ? data : [])).catch((e) => { setRows([]); toastError(e); });
  }, [code]);
  useEffect(() => { if (view === "resumo") loadGroups(); else loadRows(); }, [view, loadGroups, loadRows]);

  const clear = async () => {
    if (!(await confirmDialog({ title: "Apagar os registros de erro de tela?", message: "Todos os registros saem da lista.", confirmText: "Apagar", tone: "danger" }))) return;
    try { await api.delete("/client-errors"); setRows([]); setGroups([]); toast.success("Registros apagados"); } catch (e) { toastError(e); }
  };
  const mark = async (g, resolved) => {
    try { await api.put("/client-errors/resolve", { route: g.route, message: g.message, resolved }); loadGroups(); } catch (e) { toastError(e); }
  };
  // the failure happened on the version of the code that is open here, only on older ones, or on one that did not say
  const kind = (g) => ((g.builds || []).length === 0 ? "unknown" : g.builds.includes(BUILD) ? "current" : "old");
  // a record without a version is from before the versions were recorded: always an old code
  const isOld = (g) => kind(g) !== "current";
  const shown = (groups || []).filter((g) => !onlyCurrent || !isOld(g));

  const tag = (text, color) => <span style={{ fontSize: 11.5, padding: "2px 8px", borderRadius: 10, background: `${color}22`, color, whiteSpace: "nowrap" }}>{text}</span>;

  return (
    <SetCard>
      <div className={classes.row}>
        <Button variant={view === "resumo" ? "contained" : "outlined"} color="primary" onClick={() => setView("resumo")}>Resumo</Button>
        <Button variant={view === "registros" ? "contained" : "outlined"} color="primary" onClick={() => setView("registros")}>Registros</Button>
        <span style={{ flex: 1 }} />
        <Button variant="outlined" color="secondary" startIcon={<Trash2 size={15} />} onClick={clear}>Limpar</Button>
      </div>

      {view === "resumo" ? (
        <>
          <div className={classes.row}>
            <TextField select size="small" variant="outlined" label="Período" value={days} onChange={(e) => setDays(Number(e.target.value))} style={{ width: 150 }} SelectProps={{ native: true }}>
              <option value={7}>7 dias</option><option value={30}>30 dias</option><option value={90}>90 dias</option>
            </TextField>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14 }}>
              <input type="checkbox" checked={onlyCurrent} onChange={(e) => setOnlyCurrent(e.target.checked)} style={{ appearance: "auto" }} />
              Esconder o que só aconteceu em versões antigas
            </label>
          </div>
          <div className={classes.hint}>Uma aba aberta antes de uma atualização continua com o código velho: um erro que só aparece em versões antigas já foi corrigido, basta atualizar a página. Versão atual desta tela: <b style={{ fontFamily: "monospace" }}>{BUILD}</b>.</div>
          {groups === null && <BrandLoader size={28} />}
          {groups && shown.length === 0 && <Typography className={classes.hint}>{groups.length ? "Nada na versão atual. Desmarque o filtro para ver as versões antigas." : "Nenhum erro registrado nesse período."}</Typography>}
          {shown.map((g) => {
            const k = kind(g);
            return (
              <div key={`${g.route}|${g.message}`} style={{ borderTop: "1px solid rgba(127,140,160,.25)", paddingTop: 10, opacity: g.resolved ? 0.6 : 1 }}>
                <div className={classes.row}>
                  <b style={{ fontFamily: "monospace" }}>{g.route || "(sem tela)"}</b>
                  {g.resolved ? tag("Corrigido", "#15803d") : k === "current" ? tag("Versão atual", "#b45309") : k === "old" ? tag("Só versão antiga", "#6b7a85") : tag("Antes do registro de versões", "#6b7a85")}
                  <span className={classes.hint}>{g.n} {g.n === 1 ? "vez" : "vezes"} · {g.users} {g.users === 1 ? "pessoa" : "pessoas"} · última em {errWhen(g.lastAt)}</span>
                  <span style={{ flex: 1 }} />
                  <Button size="small" variant="outlined" onClick={() => mark(g, !g.resolved)}>{g.resolved ? "Reabrir" : "Marcar como corrigido"}</Button>
                </div>
                <div style={{ fontSize: 13.5, marginTop: 2, overflowWrap: "anywhere" }}>{g.message}</div>
                <div className={classes.hint}>Código mais recente: <b style={{ fontFamily: "monospace" }}>{g.code}</b>{(g.builds || []).length ? ` · versões: ${g.builds.join(", ")}` : ""}</div>
              </div>
            );
          })}
        </>
      ) : (
        <>
          <div className={classes.row}>
            <TextField size="small" variant="outlined" label="Código do erro" value={code} onChange={(e) => setCode(e.target.value)} style={{ width: 180 }} />
            <Button variant="outlined" onClick={loadRows}>Buscar</Button>
          </div>
          <div className={classes.hint}>O código aparece na tela de erro de quem teve o problema. Aqui ficam a tela, a mensagem e o trecho que falhou.</div>
          {rows === null && <BrandLoader size={28} />}
          {rows && rows.length === 0 && <Typography className={classes.hint}>Nenhum erro registrado.</Typography>}
          {(rows || []).map((r) => (
            <div key={r.id} style={{ borderTop: "1px solid rgba(127,140,160,.25)", paddingTop: 10 }}>
              <div className={classes.row}>
                <b style={{ fontFamily: "monospace" }}>{r.code}</b>
                <span className={classes.hint}>{errWhen(r.createdAt)} · {r.route} · usuário {r.userId || "-"} ({r.role || "-"}){r.build ? ` · versão ${r.build}` : ""}</span>
              </div>
              <div style={{ fontSize: 13.5, marginTop: 2, overflowWrap: "anywhere" }}>{r.message}</div>
              <details>
                <summary className={classes.hint} style={{ cursor: "pointer" }}>Detalhes</summary>
                <pre style={{ whiteSpace: "pre-wrap", fontSize: 11.5, overflowWrap: "anywhere", margin: "6px 0 0" }}>{`${r.stack || ""}\n${r.components || ""}\n${r.userAgent || ""}`}</pre>
              </details>
            </div>
          ))}
        </>
      )}
    </SetCard>
  );
};

const SettingsHub = () => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const history = useHistory();
  const { search } = useLocation();
  const admin = isManager(user); // administrator or coordination: the settings of the team and the CRM
  // the credentials (payment gateway, e-mail account, API tokens) are the administrator's alone
  const system = isStrictAdmin(user);
  const uiV2 = useUiV2("config");
  // T16: com a área própria da revenda ligada (e sendo o dono), o grupo sai daqui para não haver dois caminhos
  const reseller = useResellerOwner();
  const resellerMoved = reseller.v2 && reseller.owner === true;
  const groups = useMemo(() => {
    const allowed = GROUPS.filter((g) => (!g.admin || admin) && (!g.system || system) && !(g.id === "revenda" && resellerMoved));
    return uiV2 ? [PROFILE, ...allowed] : allowed;
  }, [admin, system, uiV2, resellerMoved]);
  const asked = new URLSearchParams(search).get("secao");
  const wanted = ALIASES[asked] || asked;
  const [group, setGroup] = useState(groups.some((g) => g.id === wanted) ? wanted : "prontidao");
  // the phone: the list first; a group opens in full (and "Voltar" brings the list back)
  const narrow = useMediaQuery((theme) => theme.breakpoints.down("sm"), { noSsr: true });
  const [listOnPhone, setListOnPhone] = useState(!wanted);
  // the required items still missing (Prontidão): a count on the group, so it is seen from anywhere in Configurações
  const [pendingCount, setPendingCount] = useState(0);
  const [q, setQ] = useState("");
  const [values, save, valuesFailed, retryValues] = useSettings();
  // the count follows what is saved: fixing an item on any group lowers it without reloading the page
  useEffect(() => {
    const t = setTimeout(() => {
      api.get("/system/readiness").then(({ data }) => setPendingCount((data.items || []).filter((i) => !i.ok && i.level === "required").length)).catch(() => undefined);
    }, 400);
    return () => clearTimeout(t);
  }, [group, values]);
  const crm = useCrm(true);

  // a group this profile cannot open (an old link, a bookmark of someone else) falls back to the first one, never the last one seen
  useEffect(() => { if (wanted) setGroup(groups.some((g) => g.id === wanted) ? wanted : "prontidao"); }, [wanted, groups]);
  const panelRef = React.useRef(null);
  const open = (id) => {
    setGroup(id); setListOnPhone(false); history.replace(`/configuracoes?secao=${id}`);
    if (panelRef.current) panelRef.current.scrollTop = 0;
  };

  // the search jumps to the group that holds the word
  const found = q.trim() ? groups.filter((g) => plainText(`${g.label} ${g.hint} ${g.keywords || ""}`).includes(plainText(q.trim()))) : groups;
  const showList = !narrow || listOnPhone || !!q.trim();
  const showPanel = !narrow || (!listOnPhone && !q.trim());
  const current = groups.find((g) => g.id === group) || groups.find((g) => g.id === "prontidao") || groups[0];
  // on the phone the groups are one sliding row: the open one slides into view (only the row moves, never the page)
  const railRef = React.useRef(null);
  useEffect(() => {
    const nav = railRef.current;
    const on = nav && nav.querySelector("[aria-current=true]");
    if (!on || nav.scrollWidth <= nav.clientWidth) return;
    const a = nav.getBoundingClientRect();
    const b = on.getBoundingClientRect();
    nav.scrollLeft += b.left - a.left - (a.width - b.width) / 2;
  }, [current.id]);

  // the page of the open group: the same content in the frame of always and in the new one
  const content = current.embed ? (
              <SectionBoundary name={current.id} resetKey={current.id}>
                <EmbeddedContext.Provider value>
                  <Suspense fallback={<BrandLoader size={28} />}>
                    <div className={classes.embed}>
                      {current.id === "usuarios" && <UsersPage />}
                      {current.id === "polos" && <PolosPage />}
                      {current.id === "filas" && <QueuesPage />}
                      {current.id === "etiquetas" && <TagsPage />}
                      {current.id in CRM_PART && <CrmLists only={CRM_PART[current.id]} />}
                      {current.id === "integracoes" && system && <WebhooksPage />}
                    </div>
                  </Suspense>
                </EmbeddedContext.Provider>
              </SectionBoundary>
            ) : !values && valuesFailed ? <ErrorState title="Não foi possível carregar as configurações." text="Nada foi alterado. Tente de novo para editar." onRetry={retryValues} /> : crm.failed && ["horario", "atendimento", "calendario", "captacao"].includes(current.id) ? <ErrorState title="Não foi possível carregar as regras do atendimento." text="Nada foi alterado. Tente de novo para editar." onRetry={crm.retry} /> : !values ? <BrandLoader size={28} /> : (
              <SectionBoundary name={current.id} resetKey={current.id}>
                {current.id === "prontidao" && <Readiness />}
                {current.id === "copiloto" && <CopilotSettings />}
                {current.id === "entregas" && <Operations part="entregas" />}
                {current.id === "limites" && <Operations part="limites" />}
                {current.id === "modelos" && <><Operations part="modelos" /><MetaTemplates values={values} save={save} /></>}

                {current.id === "plano" && system && (uiV2 ? <PlanUsageV2 /> : <PlanUsage />)}
                {current.id === "empresa" && <CompanyForm />}
                {current.id === "geral" && <Geral values={values} save={save} />}
                {current.id === "horario" && <Horario values={values} save={save} crm={crm} />}
                {current.id === "atendimento" && <Atendimento values={values} save={save} crm={crm} />}
                {current.id === "calendario" && <EnrollmentRules s={crm.s} setS={crm.setS} save={crm.save} />}
                {current.id === "tutoria" && <Tutoria values={values} save={save} />}
                {current.id === "rotina" && admin && <Routine />}
                {current.id === "captacao" && (
                  <>
                    {system && <Captacao />}
                    <PoloPages />
                    <Capture s={crm.s} setS={crm.setS} save={crm.save} />
                    <CoursePages />
                  </>
                )}
                {current.id === "pagamentos" && system && <Pagamentos />}
                {current.id === "boletos" && system && <BilletSettings />}
                {current.id === "regras" && admin && <RegrasAcademicas canSave={system} />}
                {current.id === "email" && system && <><Email /><EmailModels /></>}
                {current.id === "retencao" && system && <DataRetention />}
                {current.id === "backup" && system && <CatalogBackup />}
                {current.id === "revenda" && system && <Reseller />}
                {current.id === "revenda" && system && uiV2 && <PlanPricing />}
                {current.id === "telas" && system && <NewScreens values={values} save={save} />}
                {current.id === "erros" && system && <ErrosDeTela />}
              </SectionBoundary>
            );
  const profilePage = current.id === "perfil" ? <MyProfile /> : null;

  if (uiV2) {
    return (
      <MainContainer>
        <FrameV2 items={groups} found={found} query={q} setQuery={setQ} current={current} onOpen={open} narrow={narrow} listOnPhone={listOnPhone} onBackToList={() => setListOnPhone(true)}
          pendingCount={pendingCount} system={system} userId={user && user.id} pageRef={panelRef}>
          {profilePage || content}
        </FrameV2>
      </MainContainer>
    );
  }

  return (
    <MainContainer>
      <MainHeader>
        <Title>Configurações</Title>
        <TextField size="small" variant="outlined" placeholder="Buscar uma configuração" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 240 }}
          InputProps={{ startAdornment: <InputAdornment position="start"><Search size={16} /></InputAdornment> }} />
      </MainHeader>
      <div className={classes.body}>
        <div className={classes.layout}>
          {showList && <nav ref={railRef} className={`${classes.rail} ${classes.scrollArea}`} aria-label="Grupos de configurações">
            {found.map((g, i) => {
              const Icon = g.icon;
              const sectionStart = i === 0 || found[i - 1].section !== g.section;
              const on = current.id === g.id && !(narrow && listOnPhone);
              return (
                <React.Fragment key={g.id}>
                  {sectionStart && <div className={classes.railSection}>{g.section}</div>}
                  <button type="button" aria-current={on} className={`${classes.railBtn} ${on ? classes.railOn : ""}`} onClick={() => { setQ(""); open(g.id); }} title={g.hint}>
                    <Icon size={18} />
                    <span style={{ minWidth: 0, flex: 1 }}><span className={classes.railLabel} style={{ display: "block" }}>{g.label}</span><span className={classes.railHint}>{g.hint}</span></span>
                    {g.id === "prontidao" && pendingCount > 0 && <span className={classes.pending} aria-label={`${pendingCount} pendência(s) obrigatória(s)`}>{pendingCount}</span>}
                  </button>
                </React.Fragment>
              );
            })}
            {found.length === 0 && <div className={classes.hint} style={{ padding: 8 }}>Nada encontrado com “{q}”.</div>}
          </nav>}
          {showPanel && <div ref={panelRef} className={classes.scrollArea}><div className={`${classes.panel} ${current.embed ? classes.panelWide : ""}`}>
            <Button className={classes.back} size="small" onClick={() => setListOnPhone(true)} style={{ justifySelf: "start", textTransform: "none" }}>← Todas as configurações</Button>
            {!current.embed && (
              <div className={classes.head}>
                <div className={classes.h}>{current.label}</div>
                <div className={classes.sub}>{current.hint}</div>
              </div>
            )}
            {content}
          </div></div>}
        </div>
      </div>
    </MainContainer>
  );
};

export default SettingsHub;
