import React, { useCallback, useEffect, useState } from "react";
import { Button } from "@material-ui/core";

import api from "../../services/api";
import { ErrorState, Skeleton } from "../../components/ui";
import { SetCard } from "./ui";
import InstallPlan from "./InstallPlan";

// Planos e uso (ESP-022, T12; atrás da chave ui_v2_config): uma barra para cada coisa que o plano conta e o consumo de IA do mês. Só mostra:
// nada aqui bloqueia. A administração vê também os valores e as áreas; a coordenação vê só o uso (o servidor nem manda o resto).
const LABELS = {
  users: ["Usuários", "Contas da equipe, de todos os perfis."],
  polos: ["Polos", "Polos cadastrados."],
  qr: ["Números por QR Code", "Cada número conectado por QR Code usa memória do servidor."],
  official: ["Números oficiais da Meta", "A taxa da Meta por conversa é cobrada à parte."],
  ai: ["Respostas de IA no mês", "Respostas do agente e sugestões do copiloto desde o dia 1."],
};
const number = (v) => Number(v || 0).toLocaleString("pt-BR");
const money = (v) => `US$ ${Number(v || 0).toFixed(2).replace(".", ",")}`;
const muted = { fontSize: "var(--fs-sm)", color: "var(--text-2)", margin: 0 };
const grid = { display: "grid", gap: "var(--sp-3)", gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))" };

const Bar = ({ bar }) => {
  const [label, help] = LABELS[bar.key] || [bar.key, ""];
  const { used, limit } = bar;
  const excluded = limit === 0 && used === 0;
  const full = limit !== null && !excluded && used >= limit;
  const near = limit !== null && !excluded && !full && used >= limit * 0.8;
  const color = full ? "var(--c-lost)" : near ? "var(--c-warn)" : "var(--c-brand)";
  return (
    <div className="ui-card" style={{ display: "grid", gap: "var(--sp-2)", padding: "var(--sp-3)", minWidth: 0, alignContent: "start" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: "var(--sp-2)", flexWrap: "wrap", fontWeight: "var(--fw-strong)" }}>
        <span>{label}</span>
        <span>{excluded ? "Não incluído no plano" : limit === null ? `${number(used)} · sem limite` : `${number(used)} de ${number(limit)}`}</span>
      </div>
      {limit !== null && !excluded && (
        <div role="progressbar" aria-label={label} aria-valuenow={used} aria-valuemin={0} aria-valuemax={limit} style={{ height: 8, borderRadius: 999, background: "var(--track)", overflow: "hidden" }}>
          <div style={{ width: `${limit ? Math.min(100, Math.round((used / limit) * 100)) : 100}%`, height: "100%", borderRadius: 999, background: color }} />
        </div>
      )}
      {full && <p style={{ ...muted, color: "var(--text-1)", fontWeight: "var(--fw-strong)" }}>Limite atingido. Para ampliar, fale com quem fornece o sistema.</p>}
      {near && <p style={{ ...muted, color: "var(--ink-warn)" }}>Perto do limite.</p>}
      <p style={muted}>{help}</p>
    </div>
  );
};

const PlanUsageV2 = () => {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    api.get("/company/plan-usage").then(({ data: d }) => setData(d)).catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);

  if (failed && !data) return <ErrorState title="Não foi possível carregar o plano e o uso." onRetry={load} />;
  if (!data) return <div aria-busy="true" style={{ display: "grid", gap: "var(--sp-3)" }}>{[0, 1, 2].map((i) => <Skeleton key={i} height={96} style={{ borderRadius: 12 }} />)}</div>;

  const { plan, ai } = data;
  const trial = plan.trialEndsAt ? ` Teste até ${String(plan.trialEndsAt).split("-").reverse().join("/")}.` : "";
  const provisional = plan.provisional ? " Os limites ainda são provisórios." : "";
  return (
    <div style={{ display: "grid", gap: "var(--sp-3)", minWidth: 0 }}>
      <SetCard title={`Plano ${plan.label}`} sub={`Definido por quem fornece o sistema.${trial}${provisional}`}>
        <div style={grid}>
          {data.bars.map((b) => <Bar key={b.key} bar={b} />)}
          <Bar bar={{ key: "ai", used: ai.used, limit: ai.limit }} />
        </div>
        <Button size="small" onClick={load} style={{ marginTop: "var(--sp-3)", textTransform: "none", width: "fit-content" }}>Conferir de novo</Button>
      </SetCard>
      {ai.monthUsd !== undefined && (
        <SetCard title="Gasto de IA" sub="Estimativa pelo preço dos modelos, em dólar.">
          <p style={{ margin: 0, fontSize: "var(--fs-xl)", fontWeight: "var(--fw-strong)" }}>{money(ai.monthUsd)} neste mês</p>
          <p style={muted}>Hoje: {money(ai.todayUsd)}{ai.dailyCapUsd ? ` de um teto de ${money(ai.dailyCapUsd)} por dia` : " (sem teto diário)"}.</p>
        </SetCard>
      )}
      {data.modules && <InstallPlan contracted={data.modules} />}
    </div>
  );
};

export default PlanUsageV2;
