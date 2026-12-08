import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";
import { makeStyles } from "@material-ui/core/styles";
import {
  Button, Dialog, DialogTitle, DialogContent, DialogActions, TextField, MenuItem, Switch,
  FormControlLabel, Typography, CircularProgress, Avatar, Checkbox,
} from "@material-ui/core";
import { Autocomplete } from "@material-ui/lab";
import { Upload } from "lucide-react";

import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import MainHeaderButtonsWrapper from "../../components/MainHeaderButtonsWrapper";
import Title from "../../components/Title";
import ImportWizard from "../../components/ImportWizard";
import ConfirmationModal from "../../components/ConfirmationModal";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { fetchAllUsersPage } from "../../utils/fetchAllUsers";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isStrictAdmin } from "../../utils/access";
import { ErrorState } from "../../components/ui";
import { monthOptions } from "../../components/TeamManagement";
import { PoloDetail, PoloNumbers } from "./PoloInsights";
import { useUniversities } from "../../hooks/useUniversities";

const FUNCTIONS = [
  { key: "comercial", label: "Comercial", hint: "Consultores que atendem candidatos e geram propostas." },
  { key: "tutoria", label: "Tutoria (setor acadêmico)", hint: "Tutores que ambientam o aluno na plataforma e acompanham a vida acadêmica dele. Pode haver mais de um." },
  { key: "coordenacao", label: "Coordenação acadêmica", hint: "Acompanha o polo (leitura)." },
];

const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];

const ROLE_LABEL = { admin: "Administrador", coordenacao: "Coordenação", consultor: "Consultor", tutor: "Tutor (acadêmico)", academico: "Tutor (acadêmico)" };

const DISTRIBUTION = [
  { value: "none", label: "Manual (cada um assume)" },
  { value: "roundrobin", label: "Rodízio entre a equipe" },
  { value: "least", label: "Quem tem menos atendimentos" },
];

const useStyles = makeStyles((theme) => ({
  grid: { display: "grid", gap: theme.spacing(2), gridTemplateColumns: "repeat(auto-fill, minmax(min(340px, 100%), 1fr))", alignContent: "start", padding: theme.spacing(0.5, 0, 3), flex: 1, minHeight: 0, overflowY: "auto" },
  card: { borderRadius: 16, border: `1px solid ${theme.palette.divider}`, backgroundColor: theme.palette.background.paper, padding: theme.spacing(2.25), display: "flex", flexDirection: "column", gap: theme.spacing(1.25) },
  head: { display: "flex", alignItems: "flex-start", gap: theme.spacing(1) },
  name: { fontSize: 17, fontWeight: 700, letterSpacing: "-0.01em", overflowWrap: "anywhere" },
  nameButton: { all: "unset", cursor: "pointer", borderRadius: 4, "&:hover": { textDecoration: "underline" }, "&:focus-visible": { outline: `2px solid ${theme.palette.primary.main}` } },
  meta: { fontSize: 13, color: theme.palette.text.secondary },
  pill: { marginLeft: "auto", padding: "2px 10px", borderRadius: 999, fontSize: 12, fontWeight: 600 },
  row: { display: "flex", alignItems: "center", gap: theme.spacing(1), padding: theme.spacing(0.75, 0), borderTop: `1px solid ${theme.palette.divider}` },
  fn: { width: 132, flex: "none", fontSize: 13, fontWeight: 600 },
  people: { flex: 1, minWidth: 0, display: "flex", flexWrap: "wrap", gap: 4, fontSize: 13, color: theme.palette.text.secondary },
  chip: { padding: "1px 8px", borderRadius: 999, backgroundColor: theme.palette.action.selected, color: theme.palette.text.primary, fontSize: 12 },
  actions: { display: "flex", gap: theme.spacing(1), marginTop: theme.spacing(0.5) },
  section: { marginBottom: theme.spacing(2) },
  empty: { textAlign: "center", padding: theme.spacing(6, 2), color: theme.palette.text.secondary },
  queueRow: { display: "flex", alignItems: "center", gap: theme.spacing(1.5), padding: theme.spacing(0.75, 0) },
  dot: { width: 10, height: 10, borderRadius: "50%", flex: "none" },
}));

const PoloForm = ({ open, polo, polos, onClose, onSaved }) => {
  const [v, setV] = useState({ code: "", name: "", city: "", state: "", active: true, enrollsSemipresencial: false, enrollPoloId: "" });
  const [cities, setCities] = useState("");
  const [busy, setBusy] = useState(false);
  // the universities the polo serves (only asked when the group has two or more; with one, it is that one)
  const universities = useUniversities();
  const choosing = universities.length > 1;
  const [unis, setUnis] = useState({ ids: [], status: "loading" });
  useEffect(() => {
    if (!open) return undefined;
    if (!polo) {
      const fallback = universities.find((u) => u.isDefault) || universities[0];
      setUnis({ ids: fallback ? [fallback.id] : [], status: "ok" });
      return undefined;
    }
    let alive = true;
    setUnis({ ids: [], status: "loading" });
    api.get(`/polos/${polo.id}/institutions`)
      .then(({ data }) => { if (alive) setUnis({ ids: (data.institutionIds || []).map(Number), status: "ok" }); })
      .catch(() => { if (alive) setUnis({ ids: [], status: "error" }); });
    return () => { alive = false; };
  }, [polo, open, universities]);
  useEffect(() => {
    setV(polo ? { code: polo.code || "", name: polo.name || "", city: polo.city || "", state: polo.state || "", active: !!polo.active, enrollsSemipresencial: !!polo.enrollsSemipresencial, enrollPoloId: polo.enrollPoloId || "" } : { code: "", name: "", city: "", state: "RO", active: true, enrollsSemipresencial: false, enrollPoloId: "" });
    setCities("");
    // the other cities this polo serves (the agent sends a lead of those cities to this polo's commercial team)
    if (polo && open) api.get(`/polos/${polo.id}/coverage`).then(({ data }) => setCities(data.map((r) => `${r.city}${r.state ? ` - ${r.state}` : ""}`).join("\n"))).catch(() => undefined);
  }, [polo, open]);
  const save = async () => {
    setBusy(true);
    try {
      const { data: saved } = polo ? await api.put(`/polos/${polo.id}`, v) : await api.post("/polos", v);
      await api.put(`/polos/${saved.id}/coverage`, { cities: cities.split("\n").map((l) => l.trim()).filter(Boolean) });
      if (choosing && unis.status === "ok") await api.put(`/polos/${saved.id}/institutions`, { institutionIds: unis.ids });
      toast.success(polo ? "Polo atualizado." : "Polo criado, com as filas de cada função.");
      onSaved();
      onClose();
    } catch (err) {
      toastError(err);
    }
    setBusy(false);
  };
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{polo ? "Editar polo" : "Novo polo"}</DialogTitle>
      <DialogContent>
        <TextField fullWidth variant="outlined" margin="dense" label="Código do polo" value={v.code} onChange={(e) => setV({ ...v, code: e.target.value })} helperText="Ex.: 2085 (opcional)" />
        <TextField fullWidth autoFocus variant="outlined" margin="dense" required label="Nome do polo" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} helperText="Ex.: Centro" />
        <div style={{ display: "flex", gap: 8 }}>
          <TextField fullWidth variant="outlined" margin="dense" label="Cidade" value={v.city} onChange={(e) => setV({ ...v, city: e.target.value })} />
          <TextField select variant="outlined" margin="dense" label="UF" style={{ width: 110 }} value={v.state} onChange={(e) => setV({ ...v, state: e.target.value })}>
            {UFS.map((u) => (<MenuItem key={u} value={u}>{u}</MenuItem>))}
          </TextField>
        </div>
        <TextField fullWidth multiline minRows={4} variant="outlined" margin="dense" label="Cidades atendidas por este polo" value={cities} onChange={(e) => setCities(e.target.value)}
          InputLabelProps={{ shrink: true }} placeholder={"Candeias do Jamari\nItapuã do Oeste - RO"}
          helperText="Uma cidade por linha (a cidade do polo já conta). Quando a pessoa disser uma dessas cidades, o atendimento vai para a equipe comercial deste polo. Uma cidade só pode estar em um polo." />
        {choosing && (
          <Autocomplete
            multiple
            options={universities}
            getOptionLabel={(u) => u.shortName || u.name}
            getOptionSelected={(a, b) => a.id === b.id}
            value={universities.filter((u) => unis.ids.includes(u.id))}
            onChange={(e, list) => setUnis({ ids: list.map((u) => u.id), status: "ok" })}
            disabled={unis.status === "loading"}
            loading={unis.status === "loading"}
            loadingText="Carregando..."
            noOptionsText="Nenhuma universidade ativa. Cadastre em Configurações, Universidades."
            renderInput={(params) => (
              <TextField {...params} variant="outlined" margin="dense" label="Universidades que o polo atende"
                error={unis.status === "error" || (unis.status === "ok" && unis.ids.length === 0)}
                helperText={unis.status === "error" ? "Não foi possível carregar as universidades deste polo. Feche e abra de novo para alterar." : unis.ids.length === 0 && unis.status === "ok" ? "Escolha pelo menos uma." : "O portal do afiliado mostra a marca da universidade quando o polo atende só uma."} />
            )}
          />
        )}
        <FormControlLabel
          control={<Switch color="primary" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} />}
          label={<span>Polo ativo <b style={{ fontSize: 12, color: v.active ? "#15803d" : "#64748b" }}>{v.active ? "• ligado" : "• desligado"}</b></span>}
        />
        <FormControlLabel
          control={<Switch color="primary" checked={v.enrollsSemipresencial} onChange={(e) => setV({ ...v, enrollsSemipresencial: e.target.checked, enrollPoloId: e.target.checked ? "" : v.enrollPoloId })} />}
          label={<span>Matricula cursos semipresenciais <b style={{ fontSize: 12, color: v.enrollsSemipresencial ? "#15803d" : "#64748b" }}>{v.enrollsSemipresencial ? "• liberado" : "• não liberado"}</b></span>}
        />
        {!v.enrollsSemipresencial && (
          <TextField select fullWidth variant="outlined" margin="dense" label="Quem se matricula em curso semipresencial vai para" value={v.enrollPoloId} onChange={(e) => setV({ ...v, enrollPoloId: e.target.value })}
            helperText="Saúde, engenharias e licenciaturas só se matriculam nos polos liberados. Escolha o polo liberado mais perto: a conversa vai para a equipe dele, e este polo fica anotado como o das aulas práticas.">
            <MenuItem value="">Nenhum (usa o primeiro polo liberado)</MenuItem>
            {(polos || []).filter((p) => p.enrollsSemipresencial && (!polo || p.id !== polo.id)).map((p) => (<MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>))}
          </TextField>
        )}
        {!polo && <Typography variant="caption" color="textSecondary" display="block">Ao salvar, o sistema cria as filas Comercial, Tutoria, Acadêmico e Coordenação deste polo.</Typography>}
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" disabled={busy || v.name.trim().length < 2 || (choosing && unis.status === "ok" && unis.ids.length === 0)} onClick={save}>{busy ? <CircularProgress size={18} /> : "Salvar"}</Button>
      </DialogActions>
    </Dialog>
  );
};

const TeamDialog = ({ open, polo, users, onClose, onSaved }) => {
  const classes = useStyles();
  const [team, setTeam] = useState({});
  const [queues, setQueues] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!polo) return;
    const t = {};
    FUNCTIONS.forEach((f) => {
      t[f.key] = (polo.members || []).filter((m) => m.role === f.key).map((m) => m.userId);
    });
    setTeam(t);
    setQueues(polo.queues || []);
  }, [polo, open]);

  const save = async () => {
    setBusy(true);
    try {
      const members = [];
      FUNCTIONS.forEach((f) => (team[f.key] || []).forEach((userId) => members.push({ userId, role: f.key })));
      await api.put(`/polos/${polo.id}/members`, { members });
      toast.success("Equipe do polo salva.");
      onSaved();
      onClose();
    } catch (err) {
      toastError(err);
    }
    setBusy(false);
  };

  const setDistribution = async (queue, autoAssign) => {
    try {
      await api.put(`/queue/${queue.id}`, { name: queue.name, color: queue.color, autoAssign });
      setQueues((qs) => qs.map((q) => (q.id === queue.id ? { ...q, autoAssign } : q)));
      toast.success("Distribuição atualizada.");
    } catch (err) {
      toastError(err);
    }
  };

  if (!polo) return null;
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth scroll="paper">
      <DialogTitle>Equipe · {polo.name}</DialogTitle>
      <DialogContent dividers>
        {FUNCTIONS.map((f) => (
          <div key={f.key} className={classes.section}>
            <Autocomplete
              multiple
              options={users}
              getOptionLabel={(u) => u.name}
              getOptionSelected={(a, b) => a.id === b.id}
              value={users.filter((u) => (team[f.key] || []).includes(u.id))}
              onChange={(e, list) => setTeam((t) => ({ ...t, [f.key]: list.map((u) => u.id) }))}
              noOptionsText="Nenhum usuário. Cadastre em Usuários."
              renderInput={(params) => <TextField {...params} variant="outlined" margin="dense" label={f.label} helperText={f.hint} />}
            />
          </div>
        ))}
        <Typography variant="subtitle2" style={{ marginTop: 8 }}>Como a fila reparte os atendimentos</Typography>
        {queues.map((q) => (
          <div key={q.id} className={classes.queueRow}>
            <span className={classes.dot} style={{ backgroundColor: q.color }} />
            <span style={{ flex: 1, fontSize: 14 }}>{q.name}</span>
            <TextField select size="small" variant="outlined" style={{ minWidth: 230 }} value={q.autoAssign || "none"} onChange={(e) => setDistribution(q, e.target.value)}>
              {DISTRIBUTION.map((d) => (<MenuItem key={d.value} value={d.value}>{d.label}</MenuItem>))}
            </TextField>
          </div>
        ))}
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" disabled={busy} onClick={save}>{busy ? <CircularProgress size={18} /> : "Salvar equipe"}</Button>
      </DialogActions>
    </Dialog>
  );
};

const OFFER_MODALITIES = [{ key: "ead", label: "EAD" }, { key: "semipresencial", label: "Semipresencial" }];
const plainText = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// "Cursos que este polo pode oferecer" (marco do EAD): the courses and formats the polo may sell. Nothing ticked = everything, as before.
const OffersDialog = ({ open, polo, onClose, onSaved }) => {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState(new Set());
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    if (!polo) return;
    setFailed(false);
    setData(null);
    api.get(`/polos/${polo.id}/offers`)
      .then(({ data: d }) => { setData(d); setPicked(new Set(d.offers.map((o) => `${o.courseId}|${o.modality}`))); })
      .catch((err) => { setFailed(true); toastError(err); });
  }, [polo]);
  useEffect(() => { if (open) { setSearch(""); load(); } }, [open, load]);
  const toggle = (courseId, modality) => setPicked((cur) => {
    const next = new Set(cur);
    const k = `${courseId}|${modality}`;
    if (next.has(k)) next.delete(k); else next.add(k);
    return next;
  });
  const save = async () => {
    setBusy(true);
    try {
      const offers = [...picked].map((k) => { const [courseId, modality] = k.split("|"); return { courseId: Number(courseId), modality }; });
      await api.put(`/polos/${polo.id}/offers`, { offers });
      toast.success(offers.length ? "Cursos do polo salvos." : "Sem restrição: o polo pode oferecer todos os cursos.");
      onSaved();
      onClose();
    } catch (err) {
      toastError(err);
    }
    setBusy(false);
  };
  if (!polo) return null;
  const q = plainText(search.trim());
  const courses = data ? data.courses.filter((c) => !q || plainText(c.name).includes(q)) : [];
  const tickedCourses = new Set([...picked].map((k) => k.split("|")[0])).size;
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth scroll="paper">
      <DialogTitle>Cursos que este polo pode oferecer · {polo.name}</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="textSecondary" gutterBottom>
          Marque os cursos e os formatos que o polo está autorizado a vender. Sem nada marcado, o polo oferece todos os cursos, como hoje.
          Com algum curso marcado, a proposta e o agente de IA recusam o que não estiver aqui.
        </Typography>
        {!data && !failed && <div style={{ textAlign: "center", padding: 24 }}><CircularProgress size={24} /></div>}
        {failed && (
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "12px 0" }}>
            <Typography variant="body2">Não foi possível carregar os cursos.</Typography>
            <Button size="small" variant="outlined" onClick={load}>Tentar de novo</Button>
          </div>
        )}
        {data && data.courses.length === 0 && <Typography variant="body2" style={{ padding: "12px 0" }}>Nenhum curso ativo. Cadastre os cursos em Cursos.</Typography>}
        {data && data.courses.length > 0 && (
          <>
            <TextField fullWidth size="small" variant="outlined" margin="dense" label="Buscar curso" value={search} onChange={(e) => setSearch(e.target.value)} />
            <Typography variant="caption" color="textSecondary" display="block" style={{ margin: "4px 0 8px" }}>
              {tickedCourses ? `${tickedCourses} ${tickedCourses === 1 ? "curso marcado" : "cursos marcados"}.` : "Nenhum curso marcado: sem restrição."}
            </Typography>
            {courses.length === 0 && <Typography variant="body2">Nenhum curso com esse nome.</Typography>}
            {courses.map((c) => (
              <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "4px 0", borderTop: "1px solid var(--line, rgba(0,0,0,.08))" }}>
                <div style={{ flex: 1, minWidth: 160, fontSize: 14, overflowWrap: "anywhere" }}>
                  {c.name}
                  {(c.level || c.modality) && <div style={{ fontSize: 12, opacity: 0.7 }}>{[c.level, c.modality].filter(Boolean).join(" · ")}</div>}
                </div>
                {OFFER_MODALITIES.map((m) => (
                  <FormControlLabel key={m.key} style={{ marginRight: 4 }}
                    control={<Checkbox size="small" color="primary" checked={picked.has(`${c.id}|${m.key}`)} onChange={() => toggle(c.id, m.key)} />}
                    label={<span style={{ fontSize: 13 }}>{m.label}</span>} />
                ))}
              </div>
            ))}
          </>
        )}
      </DialogContent>
      <DialogActions>
        {picked.size > 0 && <Button onClick={() => setPicked(new Set())} disabled={busy} style={{ marginRight: "auto" }}>Desmarcar todos</Button>}
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" disabled={busy || !data} onClick={save}>{busy ? <CircularProgress size={18} /> : "Salvar"}</Button>
      </DialogActions>
    </Dialog>
  );
};

const POLO_COLUMNS = [
  { key: "code", label: "Código", aliases: ["codigo", "cod"], hint: "Código do polo (opcional). Ex.: 2085" },
  { key: "name", label: "Polo", required: true, aliases: ["nome", "nome do polo"], hint: "Nome do polo. Ex.: Centro" },
  { key: "city", label: "Cidade", hint: "Cidade do polo (opcional)" },
  { key: "state", label: "UF", aliases: ["estado"], hint: "Sigla do estado com 2 letras. Ex.: RO" },
];

const Polos = () => {
  const classes = useStyles();
  const [polos, setPolos] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ open: false, polo: null });
  const [team, setTeam] = useState({ open: false, polo: null });
  const [importOpen, setImportOpen] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [offers, setOffers] = useState({ open: false, polo: null });
  const { user } = useContext(AuthContext);
  const months = useMemo(() => monthOptions(), []);
  const [month, setMonth] = useState(months[0].value);
  // the numbers of the month of each polo (GET /team/polos): null while loading, false when it failed
  const [numbers, setNumbers] = useState(null);
  const [detail, setDetail] = useState(null);
  const loadNumbers = useCallback(() => {
    setNumbers(null);
    api.get("/team/polos", { params: { month } })
      .then(({ data }) => setNumbers(new Map((data.polos || []).map((p) => [p.id, p]))))
      .catch(() => setNumbers(false));
  }, [month]);
  useEffect(() => { loadNumbers(); }, [loadNumbers]);
  // the coordination manages only the polos it belongs to (the same rule of the backend, middleware/scope.poloIdsOf)
  const shown = isStrictAdmin(user) ? polos : polos.filter((p) => (p.members || []).some((m) => m.userId === user.id));
  const monthLabel = (months.find((m) => m.value === month) || {}).label;
  // what a polo may sell: the administration, or the coordination of that polo (the backend checks it again)
  const canOffer = (p) => isStrictAdmin(user) || (p.members || []).some((m) => m.userId === user.id);

  const load = useCallback(async () => {
    try {
      const [p, u] = await Promise.all([api.get("/polos"), fetchAllUsersPage()]);
      setPolos(p.data);
      setUsers(u.data.users || []);
    } catch (err) {
      toastError(err);
    }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const remove = async () => {
    try {
      await api.delete(`/polos/${removing.id}`);
      toast.success("Polo excluído.");
      load();
    } catch (err) {
      toastError(err);
    }
  };

  return (
    <MainContainer>
      <ConfirmationModal title={`Excluir o polo ${removing ? removing.name : ""}?`} open={!!removing} onClose={() => setRemoving(null)} onConfirm={remove}>
        As filas do polo também serão excluídas. Polos com leads ou conversas só podem ser desativados.
      </ConfirmationModal>
      <PoloForm open={form.open} polo={form.polo} polos={polos} onClose={() => setForm({ open: false, polo: null })} onSaved={load} />
      <OffersDialog open={offers.open} polo={offers.polo} onClose={() => setOffers({ open: false, polo: null })} onSaved={load} />
      <PoloDetail open={!!detail} polo={detail} month={month} monthLabel={monthLabel} onClose={() => setDetail(null)} />
      <TeamDialog open={team.open} polo={team.polo} users={users} onClose={() => setTeam({ open: false, polo: null })} onSaved={load} />
      <ImportWizard
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onDone={load}
        title="Importar polos"
        endpoint="/polos/import"
        templateName="modelo-polos"
        columns={POLO_COLUMNS}
        examples={[
          { code: "1001", name: "Polo Exemplo - Centro", city: "Cidade Exemplo", state: "RO" },
          { code: "1002", name: "Polo Exemplo - Norte", city: "Outra Cidade", state: "RO" },
        ]}
        instructions={["Cada polo ganha as filas Comercial, Tutoria, Acadêmico e Coordenação automaticamente.", "Polos com o mesmo código (ou nome) são atualizados, não duplicados.", "A equipe de cada polo é escolhida depois, no botão Equipe."]}
      />
      <MainHeader>
        <Title>Polos e equipes</Title>
        <MainHeaderButtonsWrapper>
          <TextField select size="small" variant="outlined" label="Mês" value={month} onChange={(e) => setMonth(e.target.value)} style={{ minWidth: 180 }}>
            {months.map((m) => (<MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>))}
          </TextField>
          <Button variant="outlined" startIcon={<Upload size={16} />} onClick={() => setImportOpen(true)}>Importar planilha</Button>
          <Button variant="contained" color="primary" onClick={() => setForm({ open: true, polo: null })}>Novo polo</Button>
        </MainHeaderButtonsWrapper>
      </MainHeader>
      {loading ? (
        <div className={classes.empty}><CircularProgress /></div>
      ) : shown.length === 0 ? (
        <div className={classes.empty}>
          <Typography variant="h6">{polos.length ? "Você ainda não está em nenhum polo" : "Nenhum polo cadastrado"}</Typography>
          <Typography variant="body2">{polos.length ? "Peça à administração para incluir você na equipe de coordenação dos seus polos." : "Cadastre os polos e defina quem atende em cada função (comercial, tutoria, acadêmico e coordenação). Você pode importar uma planilha."}</Typography>
        </div>
      ) : (
        <div className={classes.grid}>
          {numbers === false && (
            <div style={{ gridColumn: "1 / -1" }}><ErrorState compact title="Não foi possível carregar os números do mês." onRetry={loadNumbers} /></div>
          )}
          {shown.map((p) => (
            <div key={p.id} className={classes.card}>
              <div className={classes.head}>
                <div>
                  <div className={classes.name}><button type="button" className={classes.nameButton} onClick={() => setDetail(p)}>{p.name}</button></div>
                  <div className={classes.meta}>{[p.code && `Cód. ${p.code}`, [p.city, p.state].filter(Boolean).join(" - ")].filter(Boolean).join(" · ") || "Sem cidade informada"}</div>
                </div>
                <span className={classes.pill} style={p.active ? { color: "#15803d", backgroundColor: "rgba(22,163,74,.13)" } : { color: "#64748b", backgroundColor: "rgba(100,116,139,.15)" }}>
                  {p.active ? "Ativo" : "Inativo"}
                </span>
              </div>
              {numbers !== false && <PoloNumbers loading={numbers === null} stats={numbers ? numbers.get(p.id) : null} />}
              {(p.enrollsSemipresencial || p.enrollPoloId) && (
                <div className={classes.meta} style={{ marginBottom: 6 }}>
                  {p.enrollsSemipresencial ? "Matricula cursos semipresenciais" : `Semipresencial: matrícula em ${(polos.find((x) => x.id === p.enrollPoloId) || {}).name || "outro polo"}`}
                </div>
              )}
              <div>
                {FUNCTIONS.map((f) => {
                  const list = (p.members || []).filter((m) => m.role === f.key);
                  return (
                    <div key={f.key} className={classes.row}>
                      <span className={classes.fn}>{f.label}</span>
                      <span className={classes.people}>
                        {list.length === 0 ? "Ninguém definido" : list.map((m) => (<span key={m.id} className={classes.chip}>{m.user?.name}</span>))}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className={classes.meta}>
                {p.offerCourses > 0 ? `Pode oferecer ${p.offerCourses} ${p.offerCourses === 1 ? "curso" : "cursos"} (marco do EAD)` : "Pode oferecer todos os cursos"}
              </div>
              <div className={classes.actions} style={{ flexWrap: "wrap" }}>
                <Button size="small" variant="contained" color="primary" onClick={() => setTeam({ open: true, polo: p })}>Equipe</Button>
                <Button size="small" variant="outlined" onClick={() => setDetail(p)}>Desempenho</Button>
                {canOffer(p) && <Button size="small" variant="outlined" onClick={() => setOffers({ open: true, polo: p })}>Cursos</Button>}
                <Button size="small" variant="outlined" onClick={() => setForm({ open: true, polo: p })}>Editar</Button>
                <Button size="small" variant="outlined" color="secondary" style={{ marginLeft: "auto" }} onClick={() => setRemoving(p)}>Excluir</Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </MainContainer>
  );
};

export default Polos;
