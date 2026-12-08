import React, { useCallback, useContext, useEffect, useState } from "react";
import { Button, FormControlLabel, Switch, Typography } from "@material-ui/core";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isStrictAdmin } from "../../utils/access";
import { SetCard } from "../SettingsHub/ui";

// Onda 4: the chance of enrollment (a daily model trained on the leads of this installation, without AI) and the hot-lead notices.
// The management turns them on and off; "Calcular agora" is the administration's.
const fmt = (d) => (d ? new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

const Intelligence = () => {
  const { user } = useContext(AuthContext);
  const [st, setSt] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    api.get("/crm/win-model").then(({ data }) => setSt(data)).catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);
  const save = async (patch) => {
    try {
      const { data } = await api.put("/crm/win-model", patch);
      setSt(data);
    } catch (err) {
      toastError(err);
    }
  };
  const run = async () => {
    setBusy(true);
    try {
      const { data } = await api.post("/crm/win-model/run");
      setSt(data);
      toast.success(data.insufficient ? "Ainda não há leads encerrados suficientes para calcular a chance." : `Chance calculada para ${data.scored} leads abertos.`);
    } catch (err) {
      toastError(err);
    }
    setBusy(false);
  };
  if (failed) return <SetCard title="Chance de matrícula"><Button variant="outlined" onClick={load} style={{ justifySelf: "start" }}>Tentar de novo</Button></SetCard>;
  if (!st) return <SetCard title="Chance de matrícula"><Typography variant="body2" color="textSecondary">Carregando…</Typography></SetCard>;
  const state = !st.enabled
    ? "Desligada."
    : st.insufficient === null
      ? "Ainda não calculada. O cálculo roda todo dia de manhã."
      : st.insufficient
        ? `Dados insuficientes: ${st.closed} leads encerrados (${st.won} matrículas). São precisos ${st.minClosed}, com pelo menos ${st.minEach} matrículas e ${st.minEach} perdas.`
        : `Calculada em ${fmt(st.trainedAt)} com ${st.closed} leads encerrados (${st.won} matrículas).${st.auc ? ` Acerto da ordem: ${Math.round(st.auc * 100)}%.` : ""}`;
  return (
    <>
      <SetCard title="Chance de matrícula" sub="Uma porcentagem em cada lead aberto, calculada sem IA a partir dos leads que já se matricularam ou foram perdidos aqui, sempre com o porquê.">
        <FormControlLabel style={{ margin: 0 }} control={<Switch color="primary" checked={!!st.enabled} onChange={(e) => save({ enabled: e.target.checked })} />}
          label="Mostrar a chance de matrícula nos leads" />
        <Typography variant="body2" color="textSecondary">{state}</Typography>
        <Typography variant="body2" color="textSecondary">
          Aparece no cartão do funil (escolha "Chance de matrícula" no cartão do funil), na ficha do lead, na fila "Chance alta" e na previsão das metas dos polos.
        </Typography>
        {isStrictAdmin(user) && st.enabled && (
          <Button size="small" variant="outlined" onClick={run} disabled={busy} style={{ justifySelf: "start" }}>{busy ? "Calculando…" : "Calcular agora"}</Button>
        )}
      </SetCard>
      <SetCard title="Avisos de lead quente" sub="Um aviso na hora para o consultor do lead.">
        <FormControlLabel style={{ margin: 0 }} control={<Switch color="primary" checked={!!st.hotAlerts} onChange={(e) => save({ hotAlerts: e.target.checked })} />}
          label="Avisar quando o lead abre a proposta de novo ou começa a ficha e para" />
        <Typography variant="body2" color="textSecondary">
          A segunda abertura da proposta em até 1 hora avisa uma vez por dia. A ficha começada e parada há 30 minutos avisa uma vez. Cada pessoa pode silenciar esse aviso nas preferências.
        </Typography>
      </SetCard>
    </>
  );
};

export default Intelligence;
