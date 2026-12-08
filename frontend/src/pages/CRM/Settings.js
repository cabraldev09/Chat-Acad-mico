import React, { useContext, useEffect, useState } from "react";
import { toast } from "react-toastify";
import {
  Paper, Tabs, Tab, Typography, Switch, FormControlLabel, TextField, MenuItem, Button, Tooltip, IconButton, makeStyles,
} from "@material-ui/core";
import { Copy, RefreshCw, Library, Upload, ShieldCheck, PlugZap } from "lucide-react";
import { Dialog, DialogTitle, DialogContent, DialogActions } from "@material-ui/core";

import CrudPage from "../../components/CrudPage";
import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import Title from "../../components/Title";
import ImportWizard from "../../components/ImportWizard";
import ColorSwatchPicker from "../../components/ColorSwatchPicker";
import { SetCard, Fields, SaveBar, Fold, Gap } from "../SettingsHub/ui";
import Intelligence from "./Intelligence";
import Pilot from "./Pilot";
import api from "../../services/api";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isStrictAdmin } from "../../utils/access";
import { getBackendUrl } from "../../config";
import { publicApiBase } from "../../utils/publicApiBase";
import toastError from "../../errors/toastError";
import { dayDefault } from "../../utils/workWeek";
import { fetchAllUsersPage } from "../../utils/fetchAllUsers";
import { confirmDialog } from "../../components/ConfirmDialog";
import Funnels from "./Funnels";
import FieldsAndLists from "./FieldsAndLists";
import { RequiredTasksField, requiredTasksText } from "./CustomFields";
import { useCompany } from "../../context/Company/CompanyContext";
import BrandLoader from "../../components/BrandLoader";

const useStyles = makeStyles((theme) => ({
  formHead: { fontSize: 12.5, fontWeight: 700, letterSpacing: ".04em", textTransform: "uppercase", color: theme.palette.text.secondary, marginTop: theme.spacing(1.5), paddingTop: theme.spacing(1), borderTop: `1px solid ${theme.palette.divider}` },
  off: { color: theme.palette.text.secondary, fontWeight: 400 },
  pane: { padding: theme.spacing(2.25), borderRadius: 16, display: "grid", gap: theme.spacing(2), minWidth: 0, overflowX: "hidden" },
  code: {
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 12.5, background: theme.palette.action.hover, padding: theme.spacing(1.25),
    borderRadius: 8, wordBreak: "break-all", display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start",
  },
  hint: { color: theme.palette.text.secondary, fontSize: 13 },
  pill: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600, padding: "3px 10px", borderRadius: 999 },
  row: { display: "flex", gap: theme.spacing(1), flexWrap: "wrap", alignItems: "flex-start" },
}));

const copy = async (text) => {
  try {
    if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
    await navigator.clipboard.writeText(text);
    toast.success("Copiado");
  } catch {
    toast.error("Não foi possível copiar. Selecione o texto e copie manualmente.");
  }
};
const Copyable = ({ text }) => {
  const classes = useStyles();
  return (
    <div className={classes.code}><span>{text}</span>
      <Button size="small" onClick={() => copy(text)} startIcon={<Copy size={14} />}>Copiar</Button></div>
  );
};

export const Capture = ({ s, setS, save }) => {
  const classes = useStyles();
  const base = getBackendUrl().replace(/\/$/, "");
  const link = s.formToken ? `${base}/leadform/${s.formToken}` : "";
  // with two or more universities, each one has its own form: its color, its logo, its courses, and the lead is of that university
  const [universities, setUniversities] = useState([]);
  useEffect(() => {
    api.get("/institutions").then(({ data }) => setUniversities((Array.isArray(data) ? data : []).filter((i) => i.active !== false && i.slug))).catch(() => setUniversities([]));
  }, []);
  return (
    <Paper variant="outlined" className={classes.pane}>
      <div>
        <Typography variant="subtitle1" style={{ fontWeight: 600 }}>Formulário de captação</Typography>
        <Typography className={classes.hint}>Página pública com consentimento LGPD. Use o link em anúncios e bio, ou incorpore no site. A origem e as UTMs (utm_source, utm_medium, utm_campaign) do link ficam gravadas no lead.</Typography>
      </div>
      {link ? (
        <>
          <Copyable text={link} />
          <Copyable text={`<iframe src="${link}" width="100%" height="760" style="border:0"></iframe>`} />
          <Typography className={classes.hint}>Exemplo com UTM: {link}?utm_source=instagram&utm_campaign=vestibular-2027</Typography>
          {universities.length > 1 && (
            <div>
              <Typography variant="subtitle2" style={{ fontWeight: 600, marginTop: 8 }}>Formulário de cada universidade</Typography>
              <Typography className={classes.hint}>Mesma página com a cor, o logo e os cursos da universidade. O lead já chega com ela.</Typography>
              {universities.map((u) => (
                <div key={u.id} style={{ marginTop: 6 }}>
                  <Typography variant="caption" style={{ fontWeight: 600 }}>{u.shortName || u.name}</Typography>
                  <Copyable text={`${link}/u/${u.slug}`} />
                </div>
              ))}
            </div>
          )}
          <div className={classes.row}>
            <Button variant="outlined" size="small" href={link} target="_blank">Abrir formulário</Button>
            <Button variant="outlined" size="small" startIcon={<RefreshCw size={14} />}
              onClick={async () => { if (await confirmDialog({ title: "Gerar um novo link?", message: "O link atual para de funcionar. Quem já tem o link antigo precisa receber o novo.", confirmText: "Gerar novo link", tone: "danger" })) save({ regenerateFormToken: true }); }}>Gerar novo link</Button>
          </div>
        </>
      ) : <Button variant="contained" color="primary" onClick={() => save({ regenerateFormToken: true })}>Ativar formulário</Button>}
      <TextField variant="outlined" size="small" label="Título" value={s.formTitle || ""} onChange={(e) => setS({ ...s, formTitle: e.target.value })} />
      <TextField variant="outlined" size="small" label="Mensagem após enviar" value={s.formThanks || ""} onChange={(e) => setS({ ...s, formThanks: e.target.value })} />
      <ColorSwatchPicker label="Cor do botão" value={s.formColor} onChange={(v) => setS({ ...s, formColor: v })} previewText="Quero ser contatado" />
      <div><Button variant="contained" color="primary" onClick={() => save({ formTitle: s.formTitle, formThanks: s.formThanks, formColor: s.formColor })}>Salvar formulário</Button></div>

      <div style={{ borderTop: "1px solid rgba(128,128,128,.25)", paddingTop: 16 }}>
        <Typography variant="subtitle1" style={{ fontWeight: 600 }}>Outras entradas</Typography>
        <Typography className={classes.hint}>
          Conversas de qualquer canal viram lead automaticamente. Para ligar RD Station, Meta Lead Ads (via Zapier/Make), landing pages ou planilhas, use a API com um token criado em API &amp; Webhooks:
        </Typography>
        <Copyable text={`POST ${publicApiBase(base)}/api/v1/leads  {"name":"Maria","phone":"11999990000","email":"m@x.com","source":"Google","utmCampaign":"vestibular"}`} />
        <Typography className={classes.hint} style={{ marginTop: 8 }}>Eventos por webhook: lead.created, lead.stage_changed, lead.won, lead.lost.</Typography>
      </div>
    </Paper>
  );
};

const PROFILE_LABEL = { admin: "Administração", coordenacao: "Coordenação", consultor: "Consultor", tutor: "Tutor" };

// The Wallet ID of the Efí account of each seller (and of the admin who also sells): it is all a seller has to inform.
// The administration can inform it for them. The commission goes straight to that wallet when the student pays.
const SellerWallets = () => {
  const classes = useStyles();
  const [list, setList] = useState(null);
  const [typed, setTyped] = useState({});
  const [busy, setBusy] = useState(0);
  // an API that is not updated yet does not know this list (404): the block stays hidden, with no error
  const load = () => api.get("/payments/efi/wallets").then(({ data }) => setList(Array.isArray(data) ? data : [])).catch((e) => { if (e?.response?.status === 404) return; setList([]); toastError(e); });
  useEffect(() => { load(); }, []);
  if (!list) return null;
  const save = async (u) => {
    setBusy(u.id);
    try {
      await api.put(`/payments/efi/wallets/${u.id}`, { payeeCode: typed[u.id] });
      toast.success(`Wallet ID de ${u.name} salvo`);
      setTyped((t) => ({ ...t, [u.id]: "" }));
      await load();
    } catch (e) { toastError(e); }
    setBusy(0);
  };
  const remove = async (u) => {
    setBusy(u.id);
    try { await api.delete(`/payments/efi/wallets/${u.id}`); toast.success(`Wallet ID de ${u.name} removido`); await load(); } catch (e) { toastError(e); }
    setBusy(0);
  };
  return (
    <div style={{ borderTop: "1px solid rgba(128,128,128,.25)", paddingTop: 16, display: "grid", gap: 10 }}>
      <div>
        <Typography variant="subtitle1" style={{ fontWeight: 600 }}>Wallet ID de cada vendedor</Typography>
        <Typography className={classes.hint}>
          A conta da empresa é a das credenciais acima: ela recebe a taxa e fica com o que não for comissão. O vendedor só precisa informar o Wallet ID da conta Efí dele (em Comissões); aqui a administração também pode informar por ele, inclusive o da própria conta de quem vende. Sem Wallet ID, a comissão fica com a empresa e é repassada depois.
        </Typography>
      </div>
      {list.length === 0 && <Typography className={classes.hint}>Nenhum usuário cadastrado.</Typography>}
      {list.map((u) => (
        <div key={u.id} className={classes.row} style={{ borderTop: "1px solid rgba(128,128,128,.15)", paddingTop: 8 }}>
          <div style={{ minWidth: 180, flex: "1 1 180px" }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{u.name}</div>
            <div className={classes.hint}>{PROFILE_LABEL[u.profile] || u.profile} · {u.informed ? <>Wallet ID <b style={{ fontFamily: "monospace" }}>{u.masked}</b></> : "sem Wallet ID"}</div>
          </div>
          <TextField size="small" variant="outlined" label={u.informed ? "Novo Wallet ID" : "Wallet ID"} value={typed[u.id] || ""} onChange={(e) => setTyped({ ...typed, [u.id]: e.target.value })} style={{ width: 260 }} />
          <Button variant="contained" color="primary" size="small" disabled={busy === u.id || (typed[u.id] || "").replace(/\s+/g, "").length < 6} onClick={() => save(u)}>Salvar</Button>
          {u.informed && <Button size="small" color="secondary" disabled={busy === u.id} onClick={() => remove(u)}>Remover</Button>}
        </div>
      ))}
    </div>
  );
};

// The polos' part of the enrollment fee: the Wallet ID of each polo's Efí account and its share (only the administration; the code comes back
// masked). The consultant's share and the polo's together fit in 100%; the institution keeps the rest.
const PoloWallets = () => {
  const classes = useStyles();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [typed, setTyped] = useState({});
  const [pcts, setPcts] = useState({});
  const [busy, setBusy] = useState(0);
  const load = () => {
    setFailed(false);
    return api.get("/payments/efi/polo-wallets").then(({ data: d }) => setData(d)).catch((e) => {
      // an API that is not updated yet does not know this list (404): the block stays hidden, with no error
      if (e?.response?.status === 404) { setData({ hidden: true }); return; }
      setFailed(true);
      toastError(e);
    });
  };
  useEffect(() => { load(); }, []);
  if (data?.hidden) return null;
  const box = { borderTop: "1px solid rgba(128,128,128,.25)", paddingTop: 16, display: "grid", gap: 10 };
  const head = (
    <div>
      <Typography variant="subtitle1" style={{ fontWeight: 600 }}>Repasse ao polo</Typography>
      <Typography className={classes.hint}>
        O polo do lead recebe a parte dele da taxa de matrícula direto na conta Efí do polo. A parte do vendedor{data ? ` (${data.consultantPct}%)` : ""} somada à do polo não pode passar de 100%; a instituição fica com o restante. Polo sem Wallet ID: a parte dele fica com a instituição.
      </Typography>
    </div>
  );
  if (failed) return <div style={box}>{head}<Button variant="outlined" size="small" onClick={load} style={{ justifySelf: "start" }}>Tentar de novo</Button></div>;
  if (!data) return <div style={box}>{head}<BrandLoader size={24} /></div>;
  const pctOf = (p) => (pcts[p.id] !== undefined ? pcts[p.id] : p.pct || "");
  const ready = (p) => Number(pctOf(p)) >= 1 && (p.informed || (typed[p.id] || "").replace(/\s+/g, "").length >= 6);
  const save = async (p) => {
    setBusy(p.id);
    try {
      await api.put(`/payments/efi/polo-wallets/${p.id}`, { payeeCode: typed[p.id] || "", pct: pctOf(p) });
      toast.success(`Repasse do polo ${p.name} salvo`);
      setTyped((t) => ({ ...t, [p.id]: "" }));
      setPcts((t) => { const n = { ...t }; delete n[p.id]; return n; });
      await load();
    } catch (e) { toastError(e); }
    setBusy(0);
  };
  const remove = async (p) => {
    setBusy(p.id);
    try { await api.delete(`/payments/efi/polo-wallets/${p.id}`); toast.success(`Repasse do polo ${p.name} removido`); await load(); } catch (e) { toastError(e); }
    setBusy(0);
  };
  return (
    <div style={box}>
      {head}
      {data.polos.length === 0 && <Typography className={classes.hint}>Nenhum polo cadastrado.</Typography>}
      {data.polos.map((p) => (
        <div key={p.id} className={classes.row} style={{ borderTop: "1px solid rgba(128,128,128,.15)", paddingTop: 8 }}>
          <div style={{ minWidth: 180, flex: "1 1 180px" }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{p.name}{p.active ? "" : " (inativo)"}</div>
            <div className={classes.hint}>{p.informed ? <>Wallet ID <b style={{ fontFamily: "monospace" }}>{p.masked}</b> · {p.pct}% da taxa</> : "sem repasse"}</div>
          </div>
          <TextField size="small" variant="outlined" label={p.informed ? "Novo Wallet ID (opcional)" : "Wallet ID do polo"} value={typed[p.id] || ""} onChange={(e) => { const value = e.target.value; setTyped((t) => ({ ...t, [p.id]: value })); }} style={{ width: 240, maxWidth: "100%" }} />
          <TextField size="small" variant="outlined" type="number" label="Parte (%)" value={pctOf(p)} onChange={(e) => { const value = e.target.value; setPcts((t) => ({ ...t, [p.id]: value })); }} inputProps={{ min: 1, max: 99 }} style={{ width: 100 }} />
          <Button variant="contained" color="primary" style={{ height: 40 }} disabled={busy === p.id || !ready(p)} onClick={() => save(p)}>Salvar</Button>
          {p.informed && <Button color="secondary" style={{ height: 40 }} disabled={busy === p.id} onClick={() => remove(p)}>Remover</Button>}
        </div>
      ))}
    </div>
  );
};

// Pagamentos (Efí): what connects the account first (environment, Client_Id and Client_Secret, one button that saves and tests);
// how the boleto is charged and how the seller gets their part stay folded below. One save for the whole section.
const EFI_KEYS = ["env", "clientId", "dueDays", "chargeDaysBefore", "moveStageId", "consultantPct", "maxCharge", "feeMode", "companyPayeeCode"];
export const EfiSettings = ({ stages }) => {
  const classes = useStyles();
  const [saved, setSaved] = useState(null);
  const [v, setV] = useState(null);
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState("");
  const [failed, setFailed] = useState(false);
  const [tested, setTested] = useState(null);
  // reading the settings also creates the secret of the payment notices (the boleto tells its payment by it)
  const load = () => { setFailed(false); return api.get("/payments/efi/settings").then(({ data }) => { setSaved(data); setV(data); setSecret(data.clientSecret); }).catch((e) => { setFailed(true); toastError(e); }); };
  useEffect(() => { load(); }, []);
  if (failed) return <SetCard title="Não foi possível carregar os pagamentos"><Button variant="outlined" onClick={load} style={{ justifySelf: "start" }}>Tentar de novo</Button></SetCard>;
  if (!v) return <BrandLoader size={28} />;
  const dirty = secret !== saved.clientSecret || EFI_KEYS.some((k) => String(v[k] ?? "") !== String(saved[k] ?? ""));
  const connected = !!saved.clientId && !!saved.clientSecret;
  const set = (k) => (e) => { const value = e.target.value; setV((cur) => ({ ...cur, [k]: value })); };
  const save = async (andTest) => {
    setBusy(andTest ? "test" : "save");
    try {
      if (dirty) {
        const { data } = await api.put("/payments/efi/settings", { ...v, clientSecret: secret });
        setSaved(data); setV(data); setSecret(data.clientSecret);
      }
      if (andTest) {
        await api.post("/payments/efi/test");
        setTested("ok");
        toast.success("Conta da Efí conectada.");
      } else toast.success("Pagamentos salvos.");
    } catch (err) {
      if (andTest) setTested("fail");
      toastError(err);
    } finally { setBusy(""); }
  };
  const status = !connected ? ["Faltam as credenciais", "rgba(245,158,11,.18)", "#b45309"]
    : tested === "fail" ? ["A Efí recusou a conexão", "rgba(220,38,38,.12)", "#b91c1c"]
      : ["Conta conectada", "rgba(22,163,74,.14)", "#15803d"];
  return (
    <>
      <SetCard title="Conta da Efí" sub="A conta que emite o boleto da taxa de matrícula. Use as credenciais de uma aplicação da conta (Efí → API → Minhas aplicações), com o Bolix ativo."
        right={<span className={classes.pill} style={{ background: status[1], color: status[2] }}><ShieldCheck size={14} /> {status[0]}</span>}>
        <Fields>
          <TextField select size="small" variant="outlined" label="Ambiente" value={v.env} onChange={set("env")}>
            <MenuItem value="production">Produção</MenuItem><MenuItem value="sandbox">Homologação (testes)</MenuItem>
          </TextField>
          <Gap />
          <TextField size="small" variant="outlined" label="ID do cliente (Client_Id)" value={v.clientId || ""} onChange={set("clientId")} autoComplete="off" />
          <TextField size="small" variant="outlined" label="Segredo do cliente (Client_Secret)" type="password" value={secret || ""} onChange={(e) => { const value = e.target.value; setSecret(value); }} autoComplete="new-password" />
        </Fields>
        <SaveBar dirty={dirty} busy={!!busy} onSave={() => save(false)} onDiscard={() => { setV(saved); setSecret(saved.clientSecret); }}>
          <Button variant="outlined" startIcon={<PlugZap size={16} />} disabled={!!busy || (!v.clientId || !secret)} onClick={() => save(true)}>{busy === "test" ? "Testando..." : dirty ? "Salvar e testar" : "Testar conexão"}</Button>
        </SaveBar>
      </SetCard>
      <SetCard>
        <Fold label="Cobrança e repasse ao vendedor">
          <Fields>
            <TextField size="small" variant="outlined" type="number" label="Vence em (dias)" value={v.dueDays ?? 3} onChange={set("dueDays")} inputProps={{ min: 1, max: 30 }} helperText="Quando o consultor não escolhe a data" />
            <TextField size="small" variant="outlined" type="number" label="Gerar o boleto (dias antes do vencimento)" value={v.chargeDaysBefore ?? ""} onChange={set("chargeDaysBefore")} inputProps={{ min: 0, max: 30 }} InputLabelProps={{ shrink: true }} />
            <TextField select size="small" variant="outlined" label="Ao pagar, mover o lead para" value={v.moveStageId || ""} onChange={(e) => { const value = e.target.value; setV((cur) => ({ ...cur, moveStageId: value || null })); }} SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }}>
              <MenuItem value="">Automático (etapa “Matrícula…”)</MenuItem>
              {/* a payment never enrolls by itself (the RGM and the tutor come from the enrollment dialog): only the open columns */}
              {stages.filter((st) => st.type === "open" || st.id === v.moveStageId).map((st) => (<MenuItem key={st.id} value={st.id}>{st.name}</MenuItem>))}
            </TextField>
            <Gap />
            <TextField size="small" variant="outlined" label="Parte da taxa que vai ao vendedor (%)" type="number" value={v.consultantPct ?? ""} onChange={set("consultantPct")} inputProps={{ min: 1, max: 100 }} InputLabelProps={{ shrink: true }} />
            <TextField size="small" variant="outlined" label="Teto da taxa digitada pelo vendedor (R$)" type="number" value={v.maxCharge ?? ""} onChange={set("maxCharge")} inputProps={{ min: 0, step: "0.01" }} InputLabelProps={{ shrink: true }}
              helperText="Acima disso, só a gestão cobra. Em branco ou 0: o vendedor cobra só o valor da proposta." />
            <TextField select size="small" variant="outlined" label="Quem paga a tarifa da Efí" value={v.feeMode || "proportional"} onChange={set("feeMode")}>
              <MenuItem value="proportional">O vendedor paga a tarifa da parte dele</MenuItem>
              <MenuItem value="company">Só a empresa paga a tarifa</MenuItem>
            </TextField>
            <TextField size="small" variant="outlined" label="Wallet ID da empresa (opcional)" value={v.companyPayeeCode || ""} onChange={set("companyPayeeCode")} helperText="Evita que seja informado como o de um vendedor" />
          </Fields>
          <SaveBar dirty={dirty} busy={!!busy} onSave={() => save(false)} onDiscard={() => { setV(saved); setSecret(saved.clientSecret); }} />
          <Typography className={classes.hint}>Sem o Wallet ID do vendedor, a parte dele fica com a empresa e a comissão aparece “a repassar” em Comissões. A parte de cada polo é definida em “Repasse ao polo”, abaixo.</Typography>
          <SellerWallets />
          <PoloWallets />
        </Fold>
      </SetCard>
    </>
  );
};

const WEEK = [
  { d: "1", label: "Segunda" }, { d: "2", label: "Terça" }, { d: "3", label: "Quarta" }, { d: "4", label: "Quinta" },
  { d: "5", label: "Sexta" }, { d: "6", label: "Sábado" }, { d: "0", label: "Domingo" },
];

// Working hours (used to measure answer times) and the "lead without an answer" alert.
export const HoursAndAlerts = ({ s, save }) => {
  const classes = useStyles();
  const [hours, setHours] = useState(null);
  const [sla, setSla] = useState("15");
  const [busy, setBusy] = useState(false);
  const reset = () => { if (s.businessHours) setHours(s.businessHours); if (s.slaMinutes !== undefined) setSla(String(s.slaMinutes)); };
  useEffect(reset, [s.businessHours, s.slaMinutes]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!hours) return <BrandLoader size={28} />;
  const dirty = JSON.stringify(hours) !== JSON.stringify(s.businessHours) || String(sla) !== String(s.slaMinutes ?? "");

  const setDay = (d, patch) => {
    const list = hours.days[d] || [];
    const first = { ...dayDefault(d), ...(list[0] || {}), ...patch };
    setHours({ ...hours, days: { ...hours.days, [d]: [first, ...list.slice(1)] } });
  };
  const toggleDay = (d, on) => setHours({ ...hours, days: { ...hours.days, [d]: on ? [dayDefault(d)] : [] } });

  return (
    <>
      <FormControlLabel style={{ margin: 0 }}
        control={<Switch color="primary" checked={!!hours.enabled} onChange={(e) => { const on = e.target.checked; setHours((h) => ({ ...h, enabled: on })); }} />}
        label={hours.enabled ? "Horário comercial ligado" : "Horário comercial desligado (conta o tempo corrido)"}
      />
      {hours.enabled && (
        <div style={{ display: "grid", gap: 8 }}>
          {WEEK.map(({ d, label }) => {
            const list = hours.days[d] || [];
            const on = list.length > 0;
            return (
              <div key={d} className={classes.row} style={{ alignItems: "center" }}>
                <FormControlLabel style={{ width: 130, margin: 0 }} control={<Switch size="small" color="primary" checked={on} onChange={(e) => toggleDay(d, e.target.checked)} />} label={label} />
                {on ? (
                  <>
                    <TextField size="small" variant="outlined" type="time" label="Das" InputLabelProps={{ shrink: true }} value={list[0].start} onChange={(e) => setDay(d, { start: e.target.value })} style={{ width: 120 }} />
                    <TextField size="small" variant="outlined" type="time" label="Às" InputLabelProps={{ shrink: true }} value={list[0].end} onChange={(e) => setDay(d, { end: e.target.value })} style={{ width: 120 }} />
                  </>
                ) : (
                  <Typography className={classes.hint}>Fechado</Typography>
                )}
              </div>
            );
          })}
        </div>
      )}
      <Fields>
        <TextField size="small" variant="outlined" type="number" label="Avisar lead novo sem resposta após (min)" InputLabelProps={{ shrink: true }}
          value={sla} onChange={(e) => setSla(e.target.value)} inputProps={{ min: 0, max: 1440 }}
          helperText="Avisa o consultor e a coordenação. 0 desliga." />
      </Fields>
      <SaveBar dirty={dirty} busy={busy} onDiscard={reset} onSave={async () => { setBusy(true); await save({ businessHours: hours, slaMinutes: Number(sla) || 0 }); setBusy(false); }} />
    </>
  );
};

// The entry calendar: one line per class, ordered by the boleto deadline (the order the team works by). The proposal takes the
// period, the installments of the first semester and the due date of the 1st monthly fee from the class of the enrollment day.
const today = () => new Date().toLocaleDateString("en-CA");
const fmtDay = (iso) => (iso ? iso.split("-").reverse().join("/") : "—");
const emptyTurma = () => ({ term: "", name: "", from: "", to: "", veteranosFrom: "", boletoDeadline: "", releaseDate: "", installments: 6 });
const EntryCalendar = ({ s, save }) => {
  const classes = useStyles();
  const [rows, setRows] = useState(null);
  const list = rows || s.entryCalendar || [];
  const now = today();
  const setRow = (i, k) => (e) => { const v = e.target.value; setRows(list.map((r, j) => (j === i ? { ...r, [k]: v } : r))); };
  const submit = async () => {
    const bad = list.find((r) => !/^20\d{2}\/[12]$/.test(String(r.term).trim()) || !String(r.name).trim() || !r.from || !r.to || !r.boletoDeadline || r.from > r.to || !(Number(r.installments) >= 1 && Number(r.installments) <= 12));
    if (bad) { toast.error("Confira cada turma: período (ex.: 2027/1), nome, início e fim das matrículas, prazo do boleto e parcelas de 1 a 12."); return; }
    const ok = await save({ entryCalendar: list.map((r) => ({ ...r, term: String(r.term).trim(), name: String(r.name).trim(), installments: Number(r.installments) })) });
    if (ok !== false) setRows(null);
  };
  const field = (i, k, label, extra = {}) => (
    <TextField size="small" variant="outlined" label={label} value={list[i][k] || ""} onChange={setRow(i, k)} InputLabelProps={{ shrink: true }} {...extra} />
  );
  return (
    <div>
      <div style={{ display: "grid", gap: 10 }}>
        {list.length === 0 && <Typography className={classes.hint}>Nenhuma turma cadastrada. Sem turma, o consultor informa as datas na proposta.</Typography>}
        {list.map((r, i) => {
          const current = r.from && r.to && r.from <= now && now <= r.to;
          return (
            <Paper key={i} variant="outlined" style={{ padding: 12, display: "grid", gap: 10, borderColor: current ? "#16a34a" : undefined }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <b style={{ fontSize: 15 }}>{r.name || "Nova turma"} {r.term}</b>
                <span className={classes.pill} style={{ background: "#e8f0ff", color: "#1d3a8a" }}>Prazo do boleto: {fmtDay(r.boletoDeadline)}</span>
                {current && <span className={classes.pill} style={{ background: "#dcfce7", color: "#166534" }}>Turma atual</span>}
                <span style={{ flex: 1 }} />
                <Button size="small" onClick={() => setRows(list.filter((_, j) => j !== i))}>Remover</Button>
              </div>
              <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
                {field(i, "term", "Período", { placeholder: "2027/1" })}
                {field(i, "name", "Turma", { placeholder: "Fevereiro" })}
                {field(i, "from", "Matrículas de", { type: "date" })}
                {field(i, "to", "Matrículas até", { type: "date" })}
                {field(i, "veteranosFrom", "Veteranos a partir de", { type: "date" })}
                {field(i, "boletoDeadline", "Prazo do boleto", { type: "date" })}
                {field(i, "releaseDate", "Liberação no AVA até", { type: "date" })}
                {field(i, "installments", "Parcelas no semestre", { type: "number", inputProps: { min: 1, max: 12 } })}
              </div>
            </Paper>
          );
        })}
      </div>
      <div className={classes.row} style={{ marginTop: 10 }}>
        <Button size="small" variant="outlined" onClick={() => setRows([...list, emptyTurma()])}>Adicionar turma</Button>
        {rows && <Button size="small" variant="contained" color="primary" onClick={submit}>Salvar calendário</Button>}
        {rows && <Button size="small" onClick={() => setRows(null)}>Descartar alterações</Button>}
      </div>
    </div>
  );
};

// Distribuição e lembretes: who gets a new lead, and what happens when a client writes again. Saved as soon as they change.
export const Distribution = ({ s, setS, save, users }) => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  return (
    <>
      <SetCard title="Quem recebe o lead" sub="Vale para todos os canais. Grupos não viram lead, e ninguém é cadastrado duas vezes.">
        <FormControlLabel style={{ margin: 0 }} control={<Switch color="primary" checked={!!s.autocreate} onChange={(e) => save({ autocreate: e.target.checked })} />}
          label="Cadastrar no CRM todo contato que enviar mensagem" />
        <FormControlLabel style={{ margin: 0 }} control={<Switch color="primary" checked={!!s.autoadvance} onChange={(e) => save({ autoadvance: e.target.checked })} />}
          label="Mover para “Primeiro contato” quando um atendente responder" />
        <Fields>
          <TextField select variant="outlined" size="small" label="Distribuição de novos leads" value={s.autoassign || "roundrobin"} onChange={(e) => save({ autoassign: e.target.value })}>
            <MenuItem value="roundrobin">Rodízio entre os consultores</MenuItem>
            <MenuItem value="none">Sem responsável (o primeiro a atender assume)</MenuItem>
          </TextField>
          {s.autoassign !== "none" ? (
            <TextField select variant="outlined" size="small" label="Consultores no rodízio" SelectProps={{ multiple: true, displayEmpty: true, renderValue: (ids) => (ids.length ? users.filter((u) => ids.includes(u.id)).map((u) => u.name).join(", ") : "Todos") }} InputLabelProps={{ shrink: true }}
              value={s.ownerIds || []} onChange={(e) => save({ ownerIds: e.target.value })}>
              {users.map((u) => (<MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>))}
            </TextField>
          ) : <Gap />}
        </Fields>
        {isStrictAdmin(user) && (
          <>
            <FormControlLabel style={{ margin: 0 }} control={<Switch color="primary" checked={!!s.queueMode} onChange={(e) => save({ queueMode: e.target.checked })} />}
              label="Fila comum: lead novo sem dono, todos os consultores veem e o primeiro que assumir atende" />
            <Typography className={classes.hint}>
              Ligada, o lead novo não vai para o rodízio nem para o dono do número: fica na fila (aba Fila das Conversas e filtro “Sem responsável” do funil) até um
              consultor clicar em Assumir. Os leads que já estão sem responsável também entram na fila: confira a lista antes de ligar. CPF, documentos e anotações só aparecem depois de assumir.
              Desligada, nada muda e os leads já assumidos continuam com seus donos.
            </Typography>
          </>
        )}
      </SetCard>
      <SetCard title="Cliente que volta a escrever" sub="Nos números compartilhados, quem já foi atendido volta direto para o consultor dele, sem robô e sem rodízio.">
        <FormControlLabel style={{ margin: 0 }} control={<Switch color="primary" checked={s.returnToOwner !== false} onChange={(e) => save({ returnToOwner: e.target.checked })} />}
          label="Volta para o mesmo consultor" />
        {s.returnToOwner !== false && (
          <TextField size="small" variant="outlined" multiline minRows={2} label="Aviso quando o consultor está fora do horário"
            placeholder="Olá! {consultor} está fora do horário de atendimento agora e responde {quando}. Sua mensagem já ficou com {consultor}."
            helperText="{consultor} vira o primeiro nome e {quando} o próximo horário. Sai no máximo uma vez a cada 6 horas. Vazio usa o exemplo."
            value={s.returnAwayMessage || ""} onChange={(e) => setS({ ...s, returnAwayMessage: e.target.value })} onBlur={() => save({ returnAwayMessage: s.returnAwayMessage || "" })} />
        )}
      </SetCard>
      <Intelligence />
      <Pilot />
    </>
  );
};

// Calendário e documentos: the terms the institution is enrolling, the classes of each term, the last day to enroll and the documents.
export const EnrollmentRules = ({ s, setS, save }) => {
  const classes = useStyles();
  return (
    <>
      <SetCard title="Períodos de ingresso" sub="Os períodos que estão em captação. O padrão vem preenchido em todo lead novo e nas propostas.">
        <Fields>
          <TextField size="small" variant="outlined" label="Períodos (ex.: 2026/2, 2027/1)" value={(s.entryTerms || []).join(", ")}
            onChange={(e) => setS({ ...s, entryTerms: e.target.value.split(",").map((t) => t.trim()).filter(Boolean) })}
            onBlur={() => save({ entryTerms: s.entryTerms })} />
          <TextField select size="small" variant="outlined" label="Período padrão" value={s.defaultEntryTerm || ""} onChange={(e) => save({ defaultEntryTerm: e.target.value })}>
            {(s.entryTerms || []).map((t) => (<MenuItem key={t} value={t}>{t}</MenuItem>))}
          </TextField>
        </Fields>
        {(s.entryTerms || []).length > 0 && (
          <>
            <Typography className={classes.hint}>Último dia para se matricular em cada período. O gatilho “Prazo de matrícula se aproximando” lembra quem ainda não se matriculou.</Typography>
            <Fields>
              {(s.entryTerms || []).map((t) => (
                <TextField key={t} size="small" variant="outlined" type="date" label={`Prazo de ${t}`} InputLabelProps={{ shrink: true }}
                  value={(s.entryDeadlines || {})[t] || ""}
                  onChange={(e) => setS({ ...s, entryDeadlines: { ...(s.entryDeadlines || {}), [t]: e.target.value } })}
                  onBlur={() => save({ entryDeadlines: s.entryDeadlines || {} })} />
              ))}
            </Fields>
          </>
        )}
      </SetCard>
      <SetCard title="Calendário de entradas" sub="O dia da matrícula define a turma. Na proposta, a turma preenche o período, as parcelas do 1º semestre e o vencimento da 1ª mensalidade.">
        <EntryCalendar s={s} save={save} />
      </SetCard>
      <SetCard title="Documentos da matrícula" sub="O que o aluno entrega depois de matriculado. Enquanto faltar algum, ele fica com a etiqueta “Documentos pendentes”.">
        <TextField multiline rows={5} fullWidth size="small" variant="outlined" label="Documentos exigidos (um por linha)" value={(s.requiredDocs || []).join("\n")}
          onChange={(e) => setS({ ...s, requiredDocs: e.target.value.split("\n") })}
          onBlur={() => save({ requiredDocs: (s.requiredDocs || []).map((d) => d.trim()).filter(Boolean) })} />
        <FormControlLabel style={{ margin: 0 }} control={<Switch color="primary" checked={!!s.docsAutoReminder} onChange={(e) => save({ docsAutoReminder: e.target.checked })} />}
          label="Cobrar os documentos pendentes por WhatsApp" />
        {s.docsAutoReminder && (
          <Fields>
            <TextField size="small" variant="outlined" type="number" label="A cada (dias)" value={s.docsReminderDays || 3} onChange={(e) => setS({ ...s, docsReminderDays: e.target.value })} onBlur={() => save({ docsReminderDays: s.docsReminderDays })} />
            <TextField size="small" variant="outlined" type="number" label="No máximo (vezes)" value={s.docsReminderMax || 3} onChange={(e) => setS({ ...s, docsReminderMax: e.target.value })} onBlur={() => save({ docsReminderMax: s.docsReminderMax })} />
          </Fields>
        )}
      </SetCard>
    </>
  );
};

const COURSE_LEVELS = ["Bacharelado", "Licenciatura", "Tecnólogo", "Pós-graduação", "MBA", "Técnico", "Técnico regular", "Técnico por competência", "Profissionalizante", "Extensão"];

const COURSE_COLUMNS = [
  { key: "name", label: "Nome do curso", required: true, aliases: ["curso", "cursos", "nome"], hint: "Nome como aparece na proposta. Ex.: Administração" },
  { key: "category", label: "Categoria", aliases: ["tipo"], hint: "Ex.: Graduação, Pós-graduação, Segunda graduação, Técnico" },
  { key: "level", label: "Nível", aliases: ["grau"], hint: "Bacharelado, Licenciatura, Tecnólogo, Pós-graduação, MBA, Técnico regular, Técnico por competência, Profissionalizante ou Extensão" },
  { key: "modality", label: "Modalidade", aliases: ["modalidade de ensino", "submodalidade", "formato"], hint: "EAD (ou Digital), Semipresencial ou Presencial" },
  { key: "monthlyFee", label: "Mensalidade bruta", aliases: ["mensalidade", "valor", "preco"], hint: "Valor cheio, sem bolsa. Ex.: 1073,80" },
  { key: "semesters", label: "Duração (semestres)", aliases: ["semestres", "duracao", "periodos"], hint: "Duração do curso em semestres (1 a 20). Vazio = 8" },
  { key: "durationMonths", label: "Duração (meses)", aliases: ["meses", "duracao em meses"], hint: "Para pós, técnicos e cursos livres. Ex.: 9" },
  { key: "installmentsTotal", label: "Parcelas", aliases: ["numero de parcelas", "nº de parcelas", "qtd de parcelas", "quantidade de parcelas"], hint: "Quantas mensalidades o curso tem, quando não vão até o fim. Ex.: 15" },
  { key: "enrollmentFee", label: "Taxa de matrícula", aliases: ["matricula"], hint: "Ex.: 99,00. Vazio = a do modelo de proposta" },
  { key: "certificationFee", label: "Taxa de certificação", aliases: ["certificacao", "taxa de certificado"], hint: "Paga ao concluir. Ex.: 150,00. 0 = sem taxa" },
  { key: "singlePayment", label: "Parcela única", aliases: ["a vista", "pagamento unico"], hint: "Sim para cursos pagos de uma vez (profissionalizante). Vazio = Não" },
  { key: "institution", label: "Instituição", aliases: ["faculdade", "universidade"], hint: "Nome exato de uma instituição já cadastrada (opcional)" },
  { key: "active", label: "Ativo", hint: "Sim ou Não. Vazio = Sim" },
];

// "Atualizar pela planilha": only the duration, the format and the degree of the courses already registered (the price and the rest stay)
const COURSE_UPDATE_COLUMNS = [
  { key: "name", label: "Curso", required: true, aliases: ["curso", "cursos", "nome", "nome do curso"], hint: "Nome do curso como está no sistema (sem diferença de acento ou maiúscula)" },
  { key: "semesters", label: "Duração (semestres)", aliases: ["duracao", "semestres", "periodos"], hint: "Número de semestres. Ex.: 8" },
  { key: "modality", label: "Formato", aliases: ["submodalidade", "modalidade", "formato"], hint: "EAD (ou Digital), Semipresencial ou Presencial" },
  { key: "level", label: "Grau", aliases: ["grau", "nivel"], hint: "Bacharelado, Licenciatura ou Tecnólogo" },
];
const COURSE_UPDATE_EXAMPLES = [{ name: "Administração", semesters: 8, modality: "Digital", level: "Bacharelado" }];

const COURSE_EXAMPLES = [
  { name: "Administração (exemplo)", category: "Graduação", level: "Bacharelado", modality: "EAD", monthlyFee: "1073,80", semesters: 8, institution: "", active: "Sim" },
  { name: "Direito (exemplo)", category: "Graduação", level: "Bacharelado", modality: "Presencial", monthlyFee: "1290,00", semesters: 10, institution: "", active: "Sim" },
  { name: "Gestão Ambiental (exemplo)", category: "Graduação", level: "Tecnólogo", modality: "Semipresencial", monthlyFee: "756,30", semesters: 4, institution: "", active: "Não" },
];

const ActiveToggle = ({ row: course, endpoint = "/courses", label = "curso" }) => {
  const [on, setOn] = useState(!!course.active);
  const [busy, setBusy] = useState(false);
  // the list refreshes after the save: follow the server value without remounting
  useEffect(() => { setOn(!!course.active); }, [course.active]);
  const change = async (e) => {
    const next = e.target.checked;
    setBusy(true);
    try {
      await api.put(`${endpoint}/${course.id}`, { ...course, active: next });
      setOn(next);
      toast.success(next ? `Ativado: ${course.name}` : `Desativado: ${course.name}`);
    } catch (err) {
      toastError(err);
    }
    setBusy(false);
  };
  return (
    // fixed width so "Ativo" / "Inativo" never changes the column width (no layout shift)
    // a label: the word beside the switch toggles it too, and the keyboard reaches it
    <label style={{ display: "inline-flex", alignItems: "center", justifyContent: "flex-start", gap: 2, width: 128, cursor: busy ? "default" : "pointer" }}>
      <Switch size="small" color="primary" checked={on} disabled={busy} onChange={change} />
      <b style={{ fontSize: 12, width: 52, textAlign: "left", color: on ? "#15803d" : "#64748b" }}>{on ? "Ativo" : "Inativo"}</b>
    </label>
  );
};

// `only`: one part of the page, opened from the menu of Configurações (no tabs and no title: the menu already says which)
const CrmSettings = ({ only }) => {
  const { company } = useCompany();
  const classes = useStyles();
  const single = only !== undefined && only !== null;
  const [tab, setTab] = useState(single ? Number(only) : 0);
  useEffect(() => { if (single) setTab(Number(only)); }, [single, only]);
  const [options, setOptions] = useState({});
  const [institutions, setInstitutions] = useState([]);
  const [importOpen, setImportOpen] = useState(false);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const [categories, setCategories] = useState(["Graduação", "Pós-graduação", "Segunda graduação", "Técnico", "Extensão", "Livre"]);
  const [funnels, setFunnels] = useState([]);

  useEffect(() => {
    api.get("/crm/options").then(({ data }) => setOptions(data));
    api.get("/crm/pipelines").then(({ data }) => setFunnels(data || [])).catch(() => {});
    api.get("/institutions").then(({ data }) => setInstitutions(data)).catch(() => {});
    api.get("/courses").then(({ data }) => {
      const rows = Array.isArray(data) ? data : data.rows || data.courses || [];
      setCategories((prev) => [...new Set([...prev, ...rows.map((c) => c.category).filter(Boolean)])].sort((a, b) => a.localeCompare(b, "pt-BR")));
    }).catch(() => {});
  }, [tab, reload]);
  const opts = (arr = []) => arr.map((v) => ({ value: v, label: v }));

  return (
    <MainContainer>
      {!single && (
        <>
          <MainHeader><Title>Funil, cursos e propostas</Title></MainHeader>
          <Paper variant="outlined" style={{ marginBottom: 8 }}>
            <Tabs value={tab} onChange={(e, v) => setTab(v)} variant="scrollable" scrollButtons="auto">
              <Tab label="Etapas do funil" /><Tab label="Cursos" /><Tab label="Universidades" /><Tab label="Modelos de proposta" /><Tab label="Funis" /><Tab label="Campos e listas" />
            </Tabs>
          </Paper>
        </>
      )}
      <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
        {tab === 0 && (
          <CrudPage embedded title="Etapas" endpoint="/lead-stages" addLabel="Nova etapa" socketEvent="leadStage"
            emptyText="Nenhuma etapa."
            fields={[
              { name: "name", label: "Nome da etapa", required: true },
              { name: "type", label: "Tipo", type: "select", required: true, default: "open",
                helper: "Matriculado e Perdido encerram o lead e alimentam as métricas.",
                options: [{ value: "open", label: "Em andamento" }, { value: "won", label: "Matriculado (ganho)" }, { value: "lost", label: "Perdido" }] },
              { name: "position", label: "Posição na ordem", type: "number", default: 1, helper: funnels.length > 1 ? "A ordem é dentro do funil." : undefined },
              { name: "color", label: "Cor", type: "color", default: "#0693E3", required: true },
              { name: "staleDays", label: "Dias até esfriar", type: "number", default: "",
                helper: "Sem contato por esses dias e sem tarefa marcada, o cartão avisa que o lead está parado. Vazio: 3 dias. 0: a etapa não esfria." },
              { name: "requiredTaskTypes", type: "custom", default: [], render: (value, setValue) => <RequiredTasksField value={value} onChange={setValue} /> },
              ...(funnels.length > 1 ? [{ name: "pipelineId", label: "Funil", type: "select", required: true, default: (funnels.find((f) => f.isDefault) || funnels[0]).id,
                helper: "Uma etapa com leads fica no funil dela.", options: funnels.map((f) => ({ value: f.id, label: f.name })) }] : []),
            ]}
            columns={[
              { header: "Ordem", field: "position" },
              { header: "Etapa", render: (r) => (<span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><span style={{ width: 10, height: 10, borderRadius: "50%", background: r.color }} />{r.name}</span>) },
              { header: "Tipo", render: (r) => ({ open: "Em andamento", won: "Matriculado", lost: "Perdido" }[r.type]) },
              { header: "Exige tarefa", render: (r) => requiredTasksText(r.requiredTaskTypes) || "-" },
              { header: "Esfria em", render: (r) => (r.type !== "open" ? "-" : Number(r.staleDays) === 0 && r.staleDays !== null && r.staleDays !== undefined ? "Não esfria" : `${r.staleDays || 3} dias`) },
              ...(funnels.length > 1 ? [{ header: "Funil", render: (r) => (funnels.find((f) => f.id === Number(r.pipelineId)) || funnels.find((f) => f.isDefault) || {}).name }] : []),
            ]}
            filters={funnels.length > 1 ? [{ key: "pipelineId", label: "Funil", options: funnels.map((f) => ({ value: f.id, label: f.name })),
              match: (r, v) => (Number(r.pipelineId) || (funnels.find((f) => f.isDefault) || {}).id) === Number(v) }] : []} />
        )}
        {tab === 1 && (
          <>
            <ImportWizard
              open={importOpen}
              onClose={() => setImportOpen(false)}
              onDone={() => setReload((r) => r + 1)}
              title="Importar catálogo de cursos"
              endpoint="/courses/import"
              templateName="modelo-cursos"
              columns={COURSE_COLUMNS}
              examples={COURSE_EXAMPLES}
              instructions={[
                "Cursos com o mesmo nome, categoria e modalidade são atualizados em vez de duplicados.",
                "Mensalidade aceita 1073,80 ou 1.073,80. Ativo aceita Sim/Não.",
                "Você confere tudo (e os erros linha a linha) antes de importar.",
              ]}
            />
            <ImportWizard
              open={updateOpen}
              onClose={() => setUpdateOpen(false)}
              onDone={() => setReload((r) => r + 1)}
              title="Atualizar cursos pela planilha"
              endpoint="/courses/import-update"
              templateName="modelo-atualizar-cursos"
              columns={COURSE_UPDATE_COLUMNS}
              examples={COURSE_UPDATE_EXAMPLES}
              instructions={[
                "Muda só a duração, o formato e o grau dos cursos que já existem. Preço, categoria e o resto ficam como estão.",
                "O curso é encontrado pelo nome, sem diferença de acento ou maiúscula. \"Digital\" vira EAD.",
                "Nada é gravado antes de você conferir a prévia: o que muda, o que fica igual e os nomes que não existem no sistema.",
              ]}
            />
            <CrudPage embedded title="Cursos" endpoint="/courses" addLabel="Novo curso" socketEvent="course" reloadKey={reload}
              emptyText="Cadastre os cursos (ou importe o catálogo) para gerar propostas com a mensalidade certa."
              search={(r) => [r.name, r.category, r.level, r.modality]}
              searchPlaceholder="Buscar curso, categoria, grau ou formato"
              filters={[
                { key: "level", label: "Grau", options: opts(COURSE_LEVELS), match: (r, v) => r.level === v },
                { key: "modality", label: "Formato", options: opts(options.modalities || []), match: (r, v) => r.modality === v },
                { key: "active", label: "Situação", options: [{ value: "1", label: "Ativos" }, { value: "0", label: "Inativos" }], match: (r, v) => (v === "1") === !!r.active },
                ...(institutions.length > 1 ? [{ key: "institutionId", label: "Universidade", options: institutions.map((i) => ({ value: i.id, label: i.name })), match: (r, v) => Number(r.institutionId) === Number(v) }] : []),
              ]}
              headerExtra={(
                <>
                  {company.mecRules && <Tooltip arrow title="Carrega os cursos, formatos e mensalidades sem bolsa que acompanham o sistema. Cursos já cadastrados não são alterados.">
                    <Button variant="outlined" startIcon={<Library size={16} />} onClick={async () => {
                      try {
                        const { data } = await api.post("/courses/load-default");
                        toast.success(`Catálogo carregado: ${data.created} novos, ${data.skipped} já existiam.`);
                        setReload((r) => r + 1);
                      } catch (err) { toastError(err); }
                    }}>Carregar catálogo padrão</Button>
                  </Tooltip>}
                  <Button variant="outlined" startIcon={<Upload size={16} />} onClick={() => setImportOpen(true)}>Importar catálogo</Button>
                  <Tooltip arrow title="Envie uma planilha com curso, duração, formato e grau: só esses campos mudam, com prévia antes de gravar.">
                    <Button variant="outlined" startIcon={<RefreshCw size={16} />} onClick={() => setUpdateOpen(true)}>Atualizar pela planilha</Button>
                  </Tooltip>
                </>
              )}
              fields={[
                { name: "name", label: "Nome do curso", required: true },
                { name: "category", label: "Categoria", type: "combo", options: categories },
                { name: "level", label: "Nível", type: "select", options: opts(COURSE_LEVELS) },
                { name: "modality", label: "Modalidade", type: "select", options: opts(options.modalities) },
                { name: "monthlyFee", label: "Mensalidade bruta (R$)", type: "currency" },
                { name: "semesters", label: "Duração (semestres)", type: "number", default: 8, helper: "Quantos semestres o curso tem (1 a 20)." },
                { name: "durationMonths", label: "Duração em meses (pós e cursos livres)", type: "number", helper: "Deixe vazio na graduação. Preenchida, aparece no lugar dos semestres." },
                { name: "installmentsTotal", label: "Parcelas", type: "number", helper: "Quantas mensalidades. Vazio = pela duração (regra do modelo de proposta)." },
                { name: "enrollmentFee", label: "Taxa de matrícula (R$)", type: "currency", helper: "Vazio = a do modelo de proposta." },
                { name: "certificationFee", label: "Taxa de certificação (R$)", type: "currency", helper: "Paga ao concluir. Vazio = a do modelo; 0 = sem taxa." },
                { name: "singlePayment", label: "Parcela única (o curso é pago de uma vez; o consultor pode parcelar na proposta)", type: "switch", default: false },
                { name: "institutionId", label: "Instituição", type: "select", options: institutions.map((i) => ({ value: i.id, label: i.name })) },
                { name: "active", label: "Ativo (aparece no formulário e nas propostas)", type: "switch", default: true },
              ]}
              columns={[
                { header: "Curso", field: "name" }, { header: "Categoria", render: (r) => r.category || "—" }, { header: "Grau", render: (r) => r.level || "—" }, { header: "Formato", render: (r) => r.modality || "—" },
                { header: "Mensalidade", render: (r) => (r.monthlyFee ? Number(r.monthlyFee).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—") },
                { header: "Duração", render: (r) => (r.durationMonths ? `${r.durationMonths} meses` : `${r.semesters} sem.`) },
                { header: "Parcelas", render: (r) => (r.singlePayment ? "Única" : r.installmentsTotal || "—") },
                { header: "Ativo", render: (r) => <ActiveToggle key={r.id} row={r} /> },
              ]} />
          </>
        )}
        {tab === 2 && (
          <CrudPage embedded title="Universidades" endpoint="/institutions" addLabel="Nova universidade" socketEvent="institution" dialogWidth="md"
            emptyText="Cadastre cada universidade do grupo: nome, logo e marca. A padrão vale para tudo que não disser outra."
            fields={[
              { name: "name", label: "Nome da universidade", required: true },
              { name: "shortName", label: "Nome curto", helper: "Como a IA e as mensagens chamam a universidade. Ex.: Universidade Exemplo." },
              { name: "cnpj", label: "CNPJ" },
              { name: "slug", label: "Endereço das páginas públicas", helper: "Só letras, números e hífen. Vazio: gerado pelo nome." },
              { name: "logoFile", label: "Logo (PNG, JPG ou SVG)", type: "file" },
              { name: "brandColor", label: "Cor da marca", type: "color" },
              { name: "site", label: "Site" },
              { name: "mailFromName", label: "Nome do remetente dos e-mails" },
              { name: "mailFrom", label: "E-mail do remetente", helper: "Precisa ser um endereço verificado no serviço de e-mail. Vazio: usa o remetente geral." },
              { name: "footer", label: "Rodapé das páginas e documentos", type: "textarea", rows: 2 },
              { name: "isDefault", label: "Universidade padrão (números e leads sem universidade ficam com ela)", type: "switch" },
              { name: "active", label: "Ativa", type: "switch", default: true },
            ]}
            columns={[
              { header: "Logo", render: (r) => (r.logoFile ? <img alt="" src={r.logoUrl} style={{ maxHeight: 32, maxWidth: 120 }} /> : "—") },
              { header: "Universidade", render: (r) => (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  {r.brandColor && <span aria-hidden style={{ width: 10, height: 10, borderRadius: 999, background: r.brandColor, flex: "none" }} />}
                  <span>{r.name}{r.shortName && r.shortName !== r.name ? <span style={{ color: "#64748b" }}>{` (${r.shortName})`}</span> : null}</span>
                  {r.isDefault && <b style={{ fontSize: 11, color: "#0f766e", border: "1px solid #99f6e4", borderRadius: 999, padding: "1px 8px" }}>Padrão</b>}
                </span>
              ) },
              { header: "Endereço", render: (r) => (r.slug ? `/${r.slug}` : "—") },
              { header: "CNPJ", render: (r) => r.cnpj || "—" },
              { header: "Ativa", render: (r) => <ActiveToggle key={r.id} row={r} endpoint="/institutions" /> },
            ]} />
        )}
        {tab === 4 && <Funnels levels={[...new Set([...COURSE_LEVELS, ...(options.courseLevels || [])])]} />}
        {tab === 5 && <FieldsAndLists />}
        {tab === 3 && (
          <CrudPage embedded title="Modelos de proposta" endpoint="/proposal-templates" addLabel="Novo modelo" socketEvent="proposalTemplate" dialogWidth="md"
            emptyText="Nenhum modelo." reloadKey={reload}
            mapIn={(r) => ({ ...r, institutionIds: (r.institutions || []).map((i) => i.id), semestralSchedule: (() => { try { const v = JSON.parse(r.semestralSchedule || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } })().map((x) => `${x.from}=${x.pct}`).join("\n"),
              installmentsByDuration: (() => { try { const v = JSON.parse(r.installmentsByDuration || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } })().map((x) => `${x.months}=${x.installments}`).join("\n"),
              courseLevels: (() => { try { const v = JSON.parse(r.courseLevels || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } })() })}
            mapOut={(v) => ({ ...v, semestralSchedule: String(v.semestralSchedule || "").split(/\n/).map((l) => l.trim()).filter(Boolean).map((l) => { const [from, pct] = l.split("="); return { from: Number(from), pct: Number(String(pct).replace(",", ".")) }; }) })}
            fields={[
              { name: "name", label: "Nome do modelo", required: true },
              { name: "active", label: "Ativo (aparece nas propostas novas)", type: "switch", default: true },
              { name: "planType", label: "Tipo de proposta", type: "select", default: "semestral", options: [{ value: "semestral", label: "Graduação: por semestre, com projeção e reajustes" }, { value: "parcelado", label: "Parcelada: parcelas de valor fixo (pós, técnicos, cursos livres)" }],
                helper: "Na parcelada, o número de parcelas vem do curso ou da tabela por duração abaixo." },
              { name: "institutionIds", label: "Instituições que usam este modelo", type: "multiselect", options: institutions.map((i) => ({ value: i.id, label: i.name })), helper: "O modelo aparece na proposta dos cursos dessas instituições. Vazio = serve para todas." },
              { name: "courseLevels", label: "Níveis de curso", type: "multiselect", options: opts(COURSE_LEVELS), helper: "A proposta escolhe sozinha este modelo para cursos desses níveis. Vazio = serve para todos." },
              { name: "_hvalores", type: "custom", render: () => <div className={classes.formHead}>Valores e parcelas</div> },
              { name: "enrollmentFee", label: "Taxa de matrícula (R$)", type: "currency", default: 0 },
              { name: "dueDay", label: "Dia de vencimento", type: "number", default: 10 },
              { name: "installments", label: "Parcelas por semestre (graduação)", type: "number", default: 6 },
              { name: "installmentsByDuration", label: "Parcelas pela duração (parcelada)", type: "textarea", rows: 3, helper: "Uma linha por duração: meses=parcelas. Ex.: 6=12, 9=15 e 12=18. O número de parcelas do curso, quando preenchido, vale mais." },
              { name: "installmentsFixed", label: "Total de parcelas do curso (fixo)", type: "number", helper: "Deixe vazio quando as mensalidades seguem até o fim do curso." },
              { name: "firstExempt", label: "1ª mensalidade isenta (R$ 0,00; o consultor pode mudar na proposta)", type: "switch", default: false },
              { name: "chargeCertification", label: "Cobra taxa de certificação (ao concluir o curso)", type: "switch", default: false },
              { name: "certificationFee", label: "Taxa de certificação (R$)", type: "currency", default: 0, helper: "O consultor pode isentar ou mudar na proposta. A do curso, quando preenchida, vale mais." },
              { name: "_hpagamento", type: "custom", render: () => <div className={classes.formHead}>Formas de pagamento (parcela única)</div> },
              { name: "pixDiscountPct", label: "Desconto no Pix (%)", type: "number", default: 0 },
              { name: "cardMaxInstallments", label: "Cartão: em quantas vezes", type: "number", default: 12 },
              { name: "cardRatePct", label: "Cartão: juros ao mês (%)", type: "number", default: 0, helper: "Taxa da maquininha por parcela. 0 = sem juros." },
              { name: "cardPassInterest", label: "Repassar os juros do cartão ao aluno", type: "switch", default: true },
              { name: "_hregras", type: "custom", render: () => <div className={classes.formHead}>Bolsa e reajustes</div> },
              { name: "hasRegression", label: "Tem regressão da bolsa (cai após o 1º semestre)", type: "switch", default: true },
              { name: "hasAdjustment", label: "Tem reajuste semestral e anual", type: "switch", default: true },
              { name: "fixedUntilEnd", label: "Mensalidade fixa até o fim do curso (sem regressão nem reajuste)", type: "switch", default: false },
              { name: "bolsaFirst", label: "Bolsa no 1º semestre (%)", type: "number", default: 25 },
              { name: "bolsaNext", label: "Bolsa do 2º semestre em diante (%)", type: "number", default: 20 },
              { name: "punctualityPct", label: "Desconto de pontualidade (%)", type: "number", default: 25 },
              { name: "lateFee1Pct", label: "Perde (dias 11–25) (%)", type: "number", default: 15 },
              { name: "lateFee2Pct", label: "Perde (após o vencimento) (%)", type: "number", default: 25 },
              { name: "annualMin", label: "Reajuste anual mínimo (%)", type: "number", default: 5 },
              { name: "annualMax", label: "Reajuste anual teto (%)", type: "number", default: 11 },
              { name: "semestralSchedule", label: "Reajuste semestral", type: "textarea", rows: 3, default: "2=2\n6=3", helper: "Uma linha por degrau: semestre=percentual. “2=2” e “6=3” = 2% do 2º ao 5º semestre e 3% do 6º em diante." },
              { name: "_htextos", type: "custom", render: () => <div className={classes.formHead}>Textos da proposta</div> },
              { name: "bolsaNote", label: "Nota da bolsa aplicada", type: "textarea", rows: 2 },
              { name: "observation", label: "Observação", type: "textarea", rows: 2 },
              { name: "disclaimer", label: "Aviso da projeção", type: "textarea", rows: 3, helper: "Vai para o aluno, no documento. Use {{reajuste_min}} e {{reajuste_max}} para mostrar os percentuais deste modelo." },
              { name: "finalMessage", label: "Mensagem final", type: "textarea", rows: 2 },
              { name: "waIntro", label: "WhatsApp · abertura", type: "textarea", rows: 2, helper: "Variáveis: {{nome}} e {{curso}}. Vazio usa o texto padrão." },
              { name: "waClosing", label: "WhatsApp · fechamento (validade)", type: "textarea", rows: 2, helper: "Variáveis: {{nome}}, {{curso}} e {{hoje}}." },
              { name: "isDefault", label: "Modelo padrão", type: "switch", default: false },
            ]}
            rowActions={(r, load) => (
              <>
                <Tooltip title={r.isDefault ? "O modelo padrão fica sempre ativo" : r.active === false ? "Ativar" : "Desativar"}>
                  <label style={{ display: "inline-flex" }}>
                    <Switch size="small" color="primary" checked={r.active !== false} disabled={!!r.isDefault}
                      inputProps={{ "aria-label": `${r.active === false ? "Ativar" : "Desativar"} o modelo ${r.name}` }}
                      onChange={async (e) => {
                        const on = e.target.checked;
                        try { await api.put(`/proposal-templates/${r.id}`, { active: on }); toast.success(on ? "Modelo ativado." : "Modelo desativado: não aparece nas propostas novas."); load(); } catch (err) { toastError(err); }
                      }} />
                  </label>
                </Tooltip>
                <Tooltip title="Duplicar">
                  <IconButton size="small" aria-label={`Duplicar o modelo ${r.name}`} onClick={async () => {
                    const { id, createdAt, updatedAt, institutions, isDefault, name, ...rest } = r;
                    try {
                      await api.post("/proposal-templates", { ...rest, name: `${name} (cópia)`, isDefault: false, active: true, institutionIds: (institutions || []).map((i) => i.id) });
                      toast.success("Modelo duplicado. Edite a cópia.");
                      load();
                    } catch (err) { toastError(err); }
                  }}><Copy size={17} /></IconButton>
                </Tooltip>
              </>
            )}
            columns={[
              { header: "Modelo", render: (r) => (<>{r.name}{r.isDefault ? " (padrão)" : ""}{r.active === false ? <span className={classes.off}> · inativo</span> : null}</>) },
              { header: "Matrícula", render: (r) => Number(r.enrollmentFee).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) },
              { header: "Bolsa 1º / demais", render: (r) => `${Number(r.bolsaFirst)}% / ${Number(r.bolsaNext)}%` },
              { header: "Regras", render: (r) => [r.planType === "parcelado" ? "Parcelada" : null, r.fixedUntilEnd ? "Fixa até o fim" : null, !r.fixedUntilEnd && r.hasRegression === false ? "Sem regressão" : null, !r.fixedUntilEnd && r.hasAdjustment === false ? "Sem reajuste" : null, r.firstExempt ? "1ª isenta" : null, r.installmentsFixed ? `${r.installmentsFixed} parcelas` : null].filter(Boolean).join(" · ") || "Padrão" },
              { header: "Instituições", render: (r) => ((r.institutions || []).map((i) => i.name).join(", ") || "Todas") },
            ]} />
        )}
      </div>
    </MainContainer>
  );
};

export default CrmSettings;
