import React, { useCallback, useContext, useEffect, useState } from "react";
import { useHistory, useLocation } from "react-router-dom";
import { makeStyles } from "@material-ui/core/styles";
import { Button, CircularProgress, MenuItem, TextField } from "@material-ui/core";
import { MessageSquare, MonitorCheck, RefreshCw, Upload, Megaphone, BellRing, UserCog } from "lucide-react";
import TutorDialog from "../../components/TutorPicker";

import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import Title from "../../components/Title";
import { AuthContext } from "../../context/Auth/AuthContext";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import Onboarding from "../Onboarding";
import { ErrorState } from "../../components/ui";
import ImportWizard from "../../components/ImportWizard";
import NoticeDialog from "./NoticeDialog";
import IssuesPanel from "./IssuesPanel";
import MyProtocols from "./MyProtocols";
import { canOperateRetention } from "../../utils/access";
import { matchesSearch } from "../../utils/search";

// the columns of the spreadsheet of students the tutor brings (the management also says whose they are)
const STUDENT_COLUMNS = [
  { key: "name", label: "Nome", required: true, aliases: ["aluno", "nome do aluno"] },
  { key: "phone", label: "Telefone", aliases: ["whatsapp", "celular", "fone"], hint: "Com DDD. Telefone ou RGM é obrigatório." },
  { key: "rgm", label: "RGM", aliases: ["ra", "matricula", "matrícula"] },
  { key: "course", label: "Curso" },
  { key: "polo", label: "Polo" },
  { key: "email", label: "E-mail", aliases: ["email"] },
  { key: "enrolledAt", label: "Matriculado em", aliases: ["data da matricula", "data da matrícula"], hint: "dd/mm/aaaa (opcional)" },
];

const useStyles = makeStyles((theme) => ({
  intro: { color: theme.palette.text.secondary, fontSize: 14, margin: theme.spacing(0, 0, 2) },
  kpis: { display: "grid", gap: theme.spacing(1.5), gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", margin: theme.spacing(0, 0, 2) },
  kpi: { textAlign: "left", cursor: "pointer", font: "inherit", color: "inherit", border: `1px solid ${theme.palette.divider}`, borderRadius: 12, padding: theme.spacing(1.25, 1.75), background: theme.palette.background.paper, boxShadow: "0 1px 2px rgba(11,66,121,.06)", "&:focus-visible": { outline: `2px solid ${theme.palette.primary.main}` } },
  kpiOn: { borderColor: theme.palette.primary.main, boxShadow: `0 0 0 1px ${theme.palette.primary.main}` },
  kpiL: { fontSize: 12.5, color: theme.palette.text.secondary, display: "block" },
  kpiN: { display: "block", fontSize: 26, fontWeight: 700, letterSpacing: "-0.03em", lineHeight: 1.2, fontVariantNumeric: "tabular-nums" },
  bar: { display: "flex", gap: theme.spacing(1), flexWrap: "wrap", alignItems: "center", margin: theme.spacing(0, 0, 1.5) },
  box: { border: "1px solid var(--line)", borderRadius: "var(--radius-card)", background: "var(--surface)", boxShadow: "var(--shadow-card)", overflowX: "auto" },
  table: {
    width: "100%", borderCollapse: "collapse", fontSize: 13.5,
    "& th": { textAlign: "left", fontWeight: 600, padding: "8px 10px", borderBottom: `1px solid ${theme.palette.divider}`, whiteSpace: "nowrap" },
    "& td": { padding: "8px 10px", borderBottom: `1px solid ${theme.palette.divider}`, verticalAlign: "top" },
    // on the phone each student is a card: every column stacked and the actions in sight (no sideways scroll hiding them)
    [theme.breakpoints.down("xs")]: {
      "& thead": { display: "none" },
      "& tr": { display: "block", padding: "10px 4px", borderBottom: `1px solid ${theme.palette.divider}` },
      "& td": { display: "block", border: 0, padding: "3px 10px" }
    }
  },
  name: { fontWeight: 600 },
  meta: { fontSize: 12.5, color: theme.palette.text.secondary },
  tag: { display: "inline-block", fontSize: 11.5, fontWeight: 700, padding: "1px 8px", borderRadius: 999, marginRight: 4, marginTop: 2 },
  red: { background: "rgba(220,38,38,.12)", color: theme.palette.type === "dark" ? "#fca5a5" : "#b91c1c" },
  amber: { background: "rgba(217,119,6,.14)", color: theme.palette.type === "dark" ? "#fcd34d" : "#b45309" },
  blue: { background: "rgba(6,147,227,.12)", color: theme.palette.type === "dark" ? "#7dd3fc" : "#0369a1" },
  green: { background: "rgba(22,163,74,.12)", color: theme.palette.type === "dark" ? "#86efac" : "#166534" },
  rowLate: { background: "rgba(220,38,38,.05)", "& td:first-child": { borderLeft: "4px solid #dc2626" } },
  rowDone: { "& td:first-child": { borderLeft: "4px solid #16a34a" } },
  actions: { display: "flex", gap: 4, flexWrap: "wrap" },
  button: { textTransform: "none", fontSize: 12, borderRadius: 8 },
  empty: { textAlign: "center", color: theme.palette.text.secondary, fontSize: 13, padding: theme.spacing(4, 1) },
}));

const STATUS = { pending: "Ambientação pendente", started: "Em ambientação", done: "Ambientado", none: "—" };
const when = (d) => (d ? new Date(d).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "—");

// "Meus alunos": the tutor's students in one place, with what needs the tutor now (late first contact, students without contact,
// calls from the consultants, closed 24 hours on the official number), and a click to the conversation on the tutoring number.
export default function Tutoria() {
  const c = useStyles();
  const history = useHistory();
  const { search: query } = useLocation();
  const { user } = useContext(AuthContext);
  // "Pendências": the audit of the tutoring by the AI, only for the management of the academic side (the tutors do not see it)
  const audits = canOperateRetention(user);
  const asked = new URLSearchParams(query).get("aba");
  // "Protocolos": the tutor's own cases (number, subject, told to the student); the academic management has "Pendências" instead
  const tab = asked === "ambientacao" ? "ambientacao" : asked === "pendencias" && audits ? "pendencias" : asked === "protocolos" && !audits ? "protocolos" : "alunos";
  const setTab = (t) => history.replace(t === "alunos" ? "/meus-alunos" : `/meus-alunos?aba=${t}`);
  const [issuesOpen, setIssuesOpen] = useState(null);
  const [tutorFor, setTutorFor] = useState(null);
  useEffect(() => {
    if (!audits) return;
    api.get("/tutoria/issues/count").then(({ data: d }) => setIssuesOpen(d.open)).catch(() => undefined);
  }, [audits]);
  const manager = user.profile === "admin" || ["admin", "coordenacao"].includes(user.role);
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [tutorId, setTutorId] = useState("");
  const [poloId, setPoloId] = useState("");
  const [busy, setBusy] = useState(null);
  const [importing, setImporting] = useState(false);
  const [noticing, setNoticing] = useState(false);
  // a failed load says so (with "try again"), instead of looking like an empty tutoring
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setData(null);
    setFailed(false);
    const params = manager ? { ...(tutorId ? { tutorId } : {}), ...(poloId ? { poloId } : {}) } : {};
    api.get("/tutoria/students", { params }).then(({ data: d }) => setData(d)).catch((e) => { toastError(e); setFailed(true); });
  }, [manager, tutorId, poloId]);
  useEffect(() => { if (tab === "alunos") load(); }, [load, tab]);

  // every tutor and polo comes from the server: the list does not shrink after a filter is chosen
  const [lists, setLists] = useState({ tutors: [], polos: [] });
  useEffect(() => { if (data?.tutors) setLists({ tutors: data.tutors, polos: data.polos || [] }); }, [data]);

  const FILTERS = [
    ["all", "Alunos", "total"],
    ["done", "Ambientados", "done"],
    ["pending", "Ambientação pendente", "pending"],
    ["started", "Em ambientação", "started"],
    ["overdue", "Atrasados", "overdue"],
    ["late", "Primeiro contato atrasado", "late"],
    ["idle", `Sem contato há ${data?.rules?.idleDays || 15}+ dias`, "idle"],
    ["calls", "Chamados do comercial", "calls"],
    ["unread", "Com mensagem não lida", "unread"],
    ...(data?.rules?.official ? [["closedWindow", "Janela de 24h fechada", "closedWindow"]] : []),
  ];
  const match = (s) => filter === "all" || (filter === "done" && s.onboardingStatus === "done") || (filter === "pending" && s.onboardingStatus === "pending") || (filter === "started" && s.onboardingStatus === "started") || (filter === "overdue" && (s.late || s.idle)) || (filter === "late" && s.late) || (filter === "idle" && s.idle) || (filter === "calls" && s.callPending) || (filter === "unread" && s.unread > 0) || (filter === "closedWindow" && !s.windowOpen);
  const students = Array.isArray(data?.students) ? data.students : [];
  const counters = { ...data?.counters,
    done: students.filter(s => s.onboardingStatus === "done").length,
    pending: students.filter(s => s.onboardingStatus === "pending").length,
    started: students.filter(s => s.onboardingStatus === "started").length,
    overdue: students.filter(s => s.late || s.idle).length,
  };
  const q = search.trim().toLowerCase();
  const rows = students.filter((s) => match(s) && matchesSearch([s.name, s.phone, s.course, s.polo], q));

  const open = async (s) => {
    setBusy(s.leadId);
    try {
      const { data: r } = await api.post(`/tutoria/students/${s.leadId}/conversation`);
      history.push(`/tickets/${r.ticketId}`);
    } catch (e) { toastError(e); }
    setBusy(null);
  };

  return (
    <MainContainer>
      <MainHeader>
        <Title>{manager ? "Alunos da tutoria" : "Meus alunos"}</Title>
        <div className="ui-tabs" role="tablist" aria-label="Seções da tutoria">
          {[["alunos", "Alunos"], ["ambientacao", "Ambientação"], ...(audits ? [["pendencias", issuesOpen ? `Pendências (${issuesOpen})` : "Pendências"]] : [["protocolos", "Protocolos"]])].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={`ui-tabs__btn${tab === k ? " is-on" : ""}`} onClick={() => setTab(k)}>{l}</button>)}
        </div>
        <span style={{ marginLeft: "auto" }} />
        <Button size="small" variant="outlined" startIcon={<Upload size={15} />} onClick={() => setImporting(true)}>{manager ? "Importar alunos" : "Subir meus alunos"}</Button>
        <Button size="small" variant="contained" color="primary" disableElevation startIcon={<BellRing size={15} />} onClick={() => setNoticing(true)}>Enviar aviso</Button>
        <Button size="small" variant="outlined" startIcon={<Megaphone size={15} />} onClick={() => history.push("/campaigns")}>Disparo para {manager ? "alunos" : "meus alunos"}</Button>
        {manager && <button type="button" onClick={() => history.push("/estatisticas/tutoria")} style={{ border: "1px solid var(--line-strong)", background: "var(--surface)", borderRadius: 8, padding: "6px 12px", font: "inherit", fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}>Desempenho por tutor</button>}
      </MainHeader>
      <NoticeDialog open={noticing} onClose={() => setNoticing(false)} manager={manager} students={data?.students || []} tutors={lists.tutors} polos={lists.polos} />
      <ImportWizard
        open={importing}
        onClose={() => setImporting(false)}
        onDone={load}
        title={manager ? "Importar alunos de um tutor" : "Subir meus alunos"}
        endpoint="/tutoria/students/import"
        templateName="modelo-alunos-tutoria"
        columns={manager ? [...STUDENT_COLUMNS, { key: "tutor", label: "Tutor", hint: "Nome ou e-mail do tutor (ou escolha o tutor no filtro antes de importar)." }] : STUDENT_COLUMNS}
        extraBody={manager && tutorId && tutorId !== "none" ? { tutorId } : {}}
        examples={[{ name: "Maria Souza", phone: "69999990000", rgm: "12345678", course: "Pedagogia", polo: "Polo Centro", email: "maria@email.com", enrolledAt: "10/02/2026" }]}
        instructions={[
          manager ? "Cada linha diz de qual tutor é o aluno (coluna Tutor), ou todos vão para o tutor escolhido no filtro." : "Os alunos entram como seus: aparecem em Meus alunos e nos disparos para os seus alunos.",
          "Quem já está no sistema (pelo RGM, telefone ou e-mail) é atualizado, não duplicado. Aluno de outro tutor só muda pela coordenação.",
          ...(manager ? ["A coordenação só mexe em alunos dos seus polos e só entrega a tutores dos seus polos; aluno novo ou sem polo precisa da coluna Polo."] : []),
          "Os alunos importados não contam como novas matrículas nos relatórios.",
        ]}
      />
      {tab === "pendencias" ? <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}><IssuesPanel onCount={setIssuesOpen} /></div> : tab === "protocolos" ? <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}><MyProtocols /></div> : tab === "ambientacao" ? <Onboarding embedded /> : <div style={{ flex: 1, minHeight: 0, overflowY: "auto", paddingBottom: 16 }}>
      <div className={c.intro}>
        {manager ? "Os alunos de cada tutor" : "Os alunos que estão com você"} e o que precisa de atenção agora. A conversa abre no número da Tutoria{data?.rules?.numberName ? ` (${data.rules.numberName})` : ""}: o comercial não vê essas conversas.
        {data && !data.rules?.numberName && " Ainda não há número da Tutoria: marque a Função do número = Tutoria em Conexões."}
      </div>
      {!data ? (failed ? <ErrorState title="Não foi possível carregar os alunos da tutoria." onRetry={load} /> : <CircularProgress size={24} />) : <>
        <div className={c.kpis}>
          {FILTERS.map(([key, label, counter]) => (
            <button key={key} type="button" className={`${c.kpi} ${filter === key ? c.kpiOn : ""}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>
              <span className={c.kpiL}>{label}</span>
              <span className={c.kpiN}>{counters[counter] || 0}</span>
            </button>
          ))}
        </div>
        <div className={c.bar}>
          <TextField size="small" variant="outlined" placeholder="Buscar aluno, curso ou polo" value={search} onChange={(e) => setSearch(e.target.value)} style={{ minWidth: "min(260px, 100%)", flex: "1 1 260px" }} />
          {manager && <TextField select size="small" variant="outlined" label="Tutor" value={tutorId} onChange={(e) => setTutorId(e.target.value)} style={{ minWidth: "min(200px, 100%)", flex: "1 1 200px" }}>
            <MenuItem value="">Todos</MenuItem>
            <MenuItem value="none">Sem tutor</MenuItem>
            {lists.tutors.map((t) => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}
          </TextField>}
          {manager && <TextField select size="small" variant="outlined" label="Polo" value={poloId} onChange={(e) => setPoloId(e.target.value)} style={{ minWidth: "min(180px, 100%)", flex: "1 1 180px" }}>
            <MenuItem value="">Todos</MenuItem>
            {lists.polos.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
          </TextField>}
          <Button size="small" className={c.button} startIcon={<RefreshCw size={14} />} onClick={load}>Atualizar</Button>
        </div>
        <div className={c.box}>
          {!rows.length ? <div className={c.empty}>{filter === "all" ? "Nenhum aluno por aqui ainda." : "Nada nesta situação."}</div> :
            <table className={c.table}>
              <thead><tr><th>Aluno</th><th>Ambientação</th><th>Último contato</th><th>Situação</th><th /></tr></thead>
              <tbody>{rows.map((s) => (
                <tr key={s.leadId} className={s.late || s.idle ? c.rowLate : s.onboardingStatus === "done" ? c.rowDone : ""}>
                  <td>
                    <div className={c.name}>{s.name}</div>
                    <div className={c.meta}>{[s.course, s.polo, manager && s.tutorName ? `Tutor: ${s.tutorName}` : null].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td>
                    <span className={`${c.tag} ${s.onboardingStatus === "done" ? c.green : s.late ? c.red : s.onboardingStatus === "started" ? c.blue : c.amber}`}>
                      {s.onboardingStatus === "done" && <MonitorCheck size={13} style={{ verticalAlign: -2, marginRight: 4 }} />}
                      {STATUS[s.onboardingStatus] || s.onboardingStatus}
                    </span>
                    <div className={c.meta}>Matrícula {when(s.enrolledAt)} · {s.checklist.done}/{s.checklist.total} etapas</div>
                  </td>
                  <td>
                    <div>{s.daysWithoutContact === null ? "—" : s.daysWithoutContact === 0 ? "Hoje" : `Há ${s.daysWithoutContact} dia${s.daysWithoutContact > 1 ? "s" : ""}`}</div>
                    <div className={c.meta}>Aluno {when(s.lastIn)} · Tutoria {when(s.lastOut)}</div>
                  </td>
                  <td>
                    {s.late && <span className={`${c.tag} ${c.red}`}>Primeiro contato atrasado</span>}
                    {s.idle && <span className={`${c.tag} ${c.red}`}>Contato atrasado · há {s.daysWithoutContact} dias</span>}
                    {s.callPending && <span className={`${c.tag} ${c.blue}`} title={s.callNote || ""}>Chamado do comercial</span>}
                    {s.unread > 0 && <span className={`${c.tag} ${c.blue}`}>{s.unread} não lida{s.unread > 1 ? "s" : ""}</span>}
                    {data.rules?.official && !s.windowOpen && <span className={`${c.tag} ${c.amber}`}>24h fechada</span>}
                  </td>
                  <td>
                    <div className={c.actions}>
                      <Button size="small" variant="outlined" className={c.button} disabled={busy === s.leadId} startIcon={<MessageSquare size={13} />} onClick={() => open(s)}>Abrir conversa</Button>
                      <Button size="small" className={c.button} startIcon={<MonitorCheck size={13} />} onClick={() => setTab("ambientacao")}>Ambientação</Button>
                      {manager && <Button size="small" className={c.button} startIcon={<UserCog size={13} />} onClick={() => setTutorFor({ id: s.leadId, name: s.name, poloId: s.poloId, tutorId: s.tutorId })}>{s.tutorId ? "Trocar tutor" : "Atribuir tutor"}</Button>}
                    </div>
                  </td>
                </tr>
              ))}</tbody>
            </table>}
        </div>
      </>}
      </div>}
      <TutorDialog open={!!tutorFor} lead={tutorFor} onClose={() => setTutorFor(null)} onDone={load} />
    </MainContainer>
  );
}
