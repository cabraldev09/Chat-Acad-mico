import React, { useCallback, useEffect, useState } from "react";
import { Typography } from "@material-ui/core";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { ErrorState } from "../../components/ui";
import BrandLoader from "../../components/BrandLoader";
import { SetCard } from "./ui";

// Configurações > Plano e uso, depois dos limites (só o administrador, só leitura): o plano da instalação (INSTALL_PLAN no servidor) e cada área,
// ligada ou desligada, e de onde vem o estado: do plano (ninguém salvou) ou do que o administrador salvou na tela da área (docs/PLANOS.md).
// `contracted` são os módulos de "Plano e uso" (MODULOS, [{ key, on }]): uma área que o contrato deixou de fora some do menu e da API, então
// aqui ela aparece como fora do plano contratado, nunca como ligada.
const hint = { fontSize: 12.5, opacity: 0.75 };

export const moduleStateLabel = (m) => (m.on ? (m.source === "plano" ? "Ligada (padrão do plano)" : "Ligada") : (m.source === "plano" ? "Desligada (padrão do plano)" : "Desligada"));

const contractedOut = (contracted, id) => (Array.isArray(contracted) ? contracted : []).some((c) => c.key === id && !c.on);

export default function InstallPlan({ contracted = [] }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    api.get("/install-plan").then(({ data: d }) => setData(d)).catch((e) => { toastError(e); setFailed(true); });
  }, []);
  useEffect(() => { load(); }, [load]);

  if (failed) return <ErrorState title="Não foi possível carregar o plano." text="Tente de novo." onRetry={load} />;
  if (!data) return <BrandLoader size={28} label="Carregando o plano" />;
  const { plan, modules } = data;
  return (
    <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
      <SetCard title="Plano da instalação" sub="O plano contratado define quais áreas já vêm ligadas. Ele é definido no servidor da instalação; aqui é só para conferir.">
        <Typography style={{ fontWeight: 600 }} data-testid="install-plan-name">{plan.known ? plan.label : `“${plan.id}”: plano desconhecido`}</Typography>
        {!plan.known && <Typography color="error" style={{ fontSize: 12.5 }}>Este nome de plano não existe: nenhuma área vem ligada pelo plano. Fale com o suporte da instalação.</Typography>}
        {plan.status === "teste" && plan.trialEndsAt && (
          <Typography style={hint} data-testid="install-trial">Teste grátis até {plan.trialEndsAt.split("-").reverse().join("/")}.</Typography>
        )}
        {plan.limits && Object.keys(plan.limits).length > 0 && (
          <div style={hint} data-testid="install-limits">
            Limites do plano: {Object.entries(plan.limits).map(([k, v]) => `${k}: ${v === null ? "sem limite" : v}`).join(" · ")}
          </div>
        )}
      </SetCard>
      <SetCard title="Áreas que já vêm ligadas" sub="Uma área do plano vem ligada sem ninguém precisar ligar. Se o administrador ligar ou desligar a área na tela dela, vale o que ele salvou.">
        <div style={{ display: "grid", gap: 10 }}>
          {modules.map((m) => (
            <div key={m.id} style={{ display: "grid", gap: 2 }}>
              <div>
                <b>{m.label}</b> · <span data-testid={`module-${m.id}`}>{contractedOut(contracted, m.id) ? "Fora do plano contratado (não aparece no menu)" : moduleStateLabel(m)}</span>
                {m.inPlan || contractedOut(contracted, m.id) ? "" : " · fora do plano"}
              </div>
              <div style={hint}>{m.description}</div>
            </div>
          ))}
        </div>
      </SetCard>
    </div>
  );
}
