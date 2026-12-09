import React, { useCallback, useEffect, useState } from "react";
import { Button, TextField } from "@material-ui/core";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { confirmDialog } from "../../components/ConfirmDialog";
import { ErrorState } from "../../components/ui";
import { SetCard } from "./ui";

// Configurações › Clientes da revenda › Planos e preços (só o dono da revenda; atrás de ui_v2_config). Uma fonte só: o que se salva aqui vale
// para a página Plano e uso e para o endereço público que o site pode ler. A taxa do sistema não entra aqui (fica no contrato).
const MONEY = [["monthly", "Mensalidade (R$)"], ["setup", "Implantação (R$)"], ["extraUser", "Usuário extra (R$)"]];
const LIMITS = [["users", "Usuários"], ["polos", "Polos"], ["qr", "Números por QR Code"], ["official", "Números oficiais"], ["aiCredits", "Respostas de IA por mês"]];
const FIELDS = [...MONEY, ...LIMITS];
const FIELD_LABEL = Object.fromEntries(FIELDS);
const isMoney = (key) => MONEY.some(([k]) => k === key);

// "1.097,50" -> 1097.5; "" -> null (sob medida); what is not a valid value -> NaN
export const parseValue = (text, money) => {
  const t = String(text ?? "").trim();
  if (!t) return null;
  if (!(money ? /^(\d{1,3}(\.\d{3})*|\d+)(,\d{1,2})?$/ : /^\d+$/).test(t)) return NaN;
  return Number(t.replace(/\./g, "").replace(",", "."));
};
const show = (v, money) => (v === null || v === undefined ? "" : money ? Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true }) : String(v));
const textsOf = (plan) => Object.fromEntries(FIELDS.map(([k]) => [k, show(plan[k], isMoney(k))]));
const grid = { display: "grid", gap: "var(--sp-2)", gridTemplateColumns: "repeat(auto-fit, minmax(min(180px, 100%), 1fr))" };
const muted = { fontSize: "var(--fs-sm)", color: "var(--text-2)", margin: 0 };

const Plan = ({ plan, onSave, onApply, busy }) => {
  const [texts, setTexts] = useState(() => textsOf(plan));
  useEffect(() => { setTexts(textsOf(plan)); }, [plan]);
  const custom = plan.id === "gestao";
  const values = Object.fromEntries(FIELDS.map(([k]) => [k, parseValue(texts[k], isMoney(k))]));
  const bad = (k) => Number.isNaN(values[k]) || (values[k] === null && !custom);
  const dirty = FIELDS.some(([k]) => values[k] !== plan[k]);
  return (
    <div role="group" aria-label={plan.name} className="ui-card" style={{ display: "grid", gap: "var(--sp-2)", padding: "var(--sp-3)", minWidth: 0 }}>
      <strong>{plan.name}</strong>
      {custom && <p style={muted}>Deixe vazio o que for sob medida. A mensalidade é o “a partir de”.</p>}
      <div style={grid}>
        {FIELDS.map(([key, label]) => (
          <TextField key={key} id={`plan-${plan.id}-${key}`} variant="outlined" size="small" label={label} value={texts[key]} error={bad(key)} disabled={busy}
            InputLabelProps={{ shrink: true }} placeholder={custom ? "Sob medida" : ""} inputProps={{ inputMode: isMoney(key) ? "decimal" : "numeric", maxLength: 14 }}
            onChange={(e) => { const v = e.target.value; setTexts((t) => ({ ...t, [key]: v })); }} />
        ))}
      </div>
      <div style={{ display: "flex", gap: "var(--sp-2)", flexWrap: "wrap", alignItems: "center" }}>
        <Button variant="contained" color="primary" size="small" disabled={busy || !dirty || FIELDS.some(([k]) => bad(k))} onClick={() => onSave(plan, values)}>Salvar</Button>
        <Button size="small" disabled={busy || !dirty} onClick={() => setTexts(textsOf(plan))}>Desfazer</Button>
        {plan.saved && <Button size="small" disabled={busy || dirty} onClick={() => onApply(plan)}>Aplicar aos clientes deste plano</Button>}
        <span style={muted}>{plan.saved ? "Valores salvos por você." : "Valores da tabela do site (nada salvo ainda)."}</span>
      </div>
    </div>
  );
};

const PlanPricing = () => {
  const [data, setData] = useState(null);
  const [state, setState] = useState("loading");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    setState("loading");
    api.get("/revenda/planos").then(({ data: d }) => { setData(d); setState("ok"); }).catch((e) => setState(e && e.response && e.response.status === 403 ? "hidden" : "failed"));
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async (plan, values) => {
    if (!(await confirmDialog({ title: `Salvar o plano ${plan.name}?`, message: "Os novos valores passam a valer para o plano e para o endereço público de preços.", confirmText: "Salvar" }))) return;
    setBusy(true);
    try { const { data: d } = await api.put(`/revenda/planos/${plan.id}`, values); setData(d); toast.success("Plano salvo."); } catch (e) { toastError(e); } finally { setBusy(false); }
  };

  // R2: the limits saved for a plan reach the clients already on it (each one restarts quickly, one at a time)
  const apply = async (plan) => {
    if (!(await confirmDialog({ title: `Aplicar o plano ${plan.name} aos clientes?`, message: "Os limites salvos vão para todos os clientes deste plano. O sistema de cada um reinicia em cerca de um minuto, um por vez.", confirmText: "Aplicar" }))) return;
    setBusy(true);
    try { const { data: d } = await api.post(`/revenda/planos/${plan.id}/aplicar`); toast.success((d && d.aviso) || "Pedido registrado."); } catch (e) { toastError(e); } finally { setBusy(false); }
  };

  if (state === "hidden" || (state === "loading" && !data)) return null;
  if (state === "failed" && !data) return <ErrorState title="Não foi possível carregar os planos e preços." onRetry={load} />;
  const names = Object.fromEntries(data.plans.map((p) => [p.id, p.name]));
  return (
    <SetCard title="Planos e preços" sub="O que você salvar aqui vale para a página Plano e uso e para o preço que o site pode mostrar.">
      <div style={{ display: "grid", gap: "var(--sp-3)", minWidth: 0 }}>
        {data.plans.map((p) => <Plan key={p.id} plan={p} onSave={save} onApply={apply} busy={busy} />)}
        {data.changes.length > 0 && (
          <details>
            <summary style={{ cursor: "pointer", minHeight: 44, display: "flex", alignItems: "center" }}>Quem mudou o quê</summary>
            <ul style={{ margin: 0, paddingLeft: "var(--sp-4)", display: "grid", gap: 4 }}>
              {data.changes.map((c, i) => (
                <li key={`${c.at}-${c.field}-${i}`} style={muted}>
                  {new Date(c.at).toLocaleString("pt-BR")} · {c.by || "conta removida"} · {names[c.planId] || c.planId} · {FIELD_LABEL[c.field] || c.field}: {c.from ?? "sob medida"} → {c.to ?? "sob medida"}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </SetCard>
  );
};

export default PlanPricing;
