import React, { useEffect, useState } from "react";
import { Button, Typography } from "@material-ui/core";

import api from "../../services/api";
import { ErrorState } from "../../components/ui";
import { SetCard } from "./ui";
import InstallPlan from "./InstallPlan";

// Configurações → Plano e uso (the administrator): what the plan of this installation allows and what is in use. Read only: the plan is set
// by who provides the system (backend helpers/Plan, docs/PLANOS.md).
const NAMES = { campanhas: "Campanhas", boletos: "Boletos dos alunos", afiliados: "Afiliados", tutoria: "Tutoria e alunos", analises: "Análises acadêmicas" };
const ROWS = [
  ["users", "Usuários"],
  ["polos", "Polos"],
  ["qr", "Números por QR Code"],
  ["official", "Números oficiais do WhatsApp"],
];
const money = (v) => `US$ ${Number(v || 0).toFixed(2).replace(".", ",")}`;

const Meter = ({ label, used, limit }) => {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const full = limit && used >= limit;
  return (
    <div style={{ display: "grid", gap: 6, minWidth: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 14 }}>
        <span style={{ fontWeight: 600, color: "var(--text-1)" }}>{label}</span>
        <span style={{ color: full ? "#b91c1c" : "var(--text-2)", whiteSpace: "nowrap" }}>{limit ? `${used} de ${limit}` : `${used} · sem limite`}</span>
      </div>
      {limit ? (
        <div role="progressbar" aria-label={label} aria-valuenow={used} aria-valuemin={0} aria-valuemax={limit} style={{ height: 6, borderRadius: 6, background: "var(--track)", overflow: "hidden" }}>
          <div style={{ width: `${pct}%`, height: "100%", borderRadius: 6, background: full ? "#dc2626" : pct >= 80 ? "#d97706" : "var(--company-brand, #0B4279)" }} />
        </div>
      ) : null}
    </div>
  );
};

const PlanUsage = () => {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = () => {
    setFailed(false);
    api.get("/company/plan").then(({ data: d }) => setData(d)).catch(() => setFailed(true));
  };
  useEffect(load, []);

  if (failed) return <ErrorState title="Não foi possível carregar o plano." onRetry={load} />;
  if (!data) return <SetCard title="Plano e uso" sub="Carregando" />;
  const off = data.modules.filter((m) => !m.on);
  return (
    <>
      <SetCard title={data.plan ? `Plano ${data.plan}` : "Plano"} sub="Definido por quem fornece o sistema. Para ampliar, fale com ele.">
        <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
          {ROWS.map(([key, label]) => <Meter key={key} label={label} used={data.usage[key].used} limit={data.usage[key].limit} />)}
        </div>
      </SetCard>
      <SetCard title="IA de hoje" sub={data.ai.resellerCapUsd ? `O plano permite até ${money(data.ai.resellerCapUsd)} por dia. O teto em Limites e orçamento não passa disso.` : "O teto diário fica em Limites e orçamento."}>
        <Meter label="Gasto estimado" used={money(data.ai.todayUsd)} limit={null} />
        {data.ai.dailyCapUsd ? <Typography variant="body2" style={{ color: "var(--text-2)", marginTop: 8 }}>Teto em vigor hoje: {money(data.ai.dailyCapUsd)}.</Typography> : null}
      </SetCard>
      <SetCard title="Módulos" sub={off.length ? "Os módulos fora do plano não aparecem no menu." : "Todos os módulos estão no plano."}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {data.modules.map((m) => (
            <span key={m.key} style={{ padding: "6px 12px", borderRadius: 999, fontSize: 13, fontWeight: 600, border: "1px solid var(--line)", color: m.on ? "var(--text-1)" : "var(--text-2)", background: m.on ? "var(--accent-soft)" : "transparent", textDecoration: m.on ? "none" : "line-through" }}>
              {NAMES[m.key] || m.key}{m.on ? "" : " (fora do plano)"}
            </span>
          ))}
        </div>
        <Button size="small" onClick={load} style={{ marginTop: 12, textTransform: "none" }}>Atualizar</Button>
      </SetCard>
      <InstallPlan contracted={data.modules} />
    </>
  );
};

export default PlanUsage;
