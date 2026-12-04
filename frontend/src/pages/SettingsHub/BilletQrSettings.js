import React, { useCallback, useEffect, useState } from "react";
import BrandLoader from "../../components/BrandLoader";
import { Button, Checkbox, FormControlLabel, TextField, Typography } from "@material-ui/core";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { ErrorState } from "../../components/ui";
import { SetCard, Fields, SaveBar } from "./ui";

// ESP-021 2C: o ritmo dos boletos no número QR de cada tutor (anti-bloqueio) e as 3 a 5 variantes do texto. Os padrões são uma estimativa
// conservadora: os limites seguros do WhatsApp não são públicos. Mudar as variantes faz os lotes abertos voltarem para rascunho.
const hint = { fontSize: 12.5, opacity: 0.75 };
const DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const NUMBERS = [
  ["gapMinS", "Intervalo mínimo (s)", "30 a 600"],
  ["gapMaxS", "Intervalo máximo (s)", "maior que o mínimo"],
  ["dailyLimit", "Limite por dia, por número", "10 a 150; vale o menor com o aquecimento do número"],
  ["hourlyLimit", "Limite por hora, por número", "5 a 30"],
  ["pauseAfterFailures", "Pausar depois de falhas seguidas", "2 a 10"],
];

export default function BilletQrSettings() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pace, setPace] = useState(null);
  const [variants, setVariants] = useState([]);

  const fill = (d) => { setData(d); setPace(d.pace); setVariants(d.variants); };
  const load = useCallback(() => {
    setFailed(false);
    api.get("/billet-settings/qr").then(({ data: d }) => fill(d)).catch((e) => { toastError(e); setFailed(true); });
  }, []);
  useEffect(() => { load(); }, [load]);

  if (failed) return <ErrorState title="Não foi possível carregar o envio pelo número do tutor." onRetry={load} compact />;
  if (!data || !pace) return <BrandLoader size={28} />;

  const paceDirty = JSON.stringify(pace) !== JSON.stringify(data.pace);
  const variantsDirty = JSON.stringify(variants) !== JSON.stringify(data.variants);
  const save = async (body, ok) => {
    setBusy(true);
    try { const { data: d } = await api.put("/billet-settings/qr", body); setData((cur) => ({ ...cur, ...d })); setPace(d.pace); setVariants(d.variants); toast.success(ok); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const setNum = (k, v) => setPace((p) => ({ ...p, [k]: v === "" ? "" : Number(v) }));
  const toggleDay = (d) => setPace((p) => ({ ...p, days: p.days.includes(d) ? p.days.filter((x) => x !== d) : [...p.days, d].sort() }));

  return (
    <>
      <SetCard title="Envio pelo número do tutor: ritmo" sub="Cada boleto sai pelo número QR do tutor do aluno, um por vez, com intervalo aleatório, limites por hora e por dia e só no horário abaixo (fuso da empresa). Os limites contam também as campanhas do mesmo número. Padrão conservador: 45 a 120 s, 60 por dia, 15 por hora, seg a sex das 9h às 18h.">
        <Fields>
          {NUMBERS.map(([k, label, help]) => (
            <TextField key={k} variant="outlined" size="small" type="number" label={label} helperText={help} value={pace[k]} disabled={busy}
              onChange={(e) => { const v = e.target.value; setNum(k, v); }} />
          ))}
          <TextField variant="outlined" size="small" type="time" label="Início" InputLabelProps={{ shrink: true }} value={pace.start} disabled={busy} onChange={(e) => { const v = e.target.value; setPace((p) => ({ ...p, start: v })); }} />
          <TextField variant="outlined" size="small" type="time" label="Fim" InputLabelProps={{ shrink: true }} value={pace.end} disabled={busy} onChange={(e) => { const v = e.target.value; setPace((p) => ({ ...p, end: v })); }} />
        </Fields>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
          {DAYS.map((label, d) => <FormControlLabel key={d} style={{ margin: 0 }} control={<Checkbox size="small" checked={pace.days.includes(d)} disabled={busy} onChange={() => toggleDay(d)} />} label={label} />)}
        </div>
        <SaveBar dirty={paceDirty} busy={busy} onDiscard={() => setPace(data.pace)} onSave={() => save({ pace }, "Ritmo salvo.")} />
      </SetCard>
      <SetCard title="Envio pelo número do tutor: variantes do texto" sub={`De 3 a 5 textos; o sistema sorteia um por aluno. Só mudam a saudação e a ordem das frases. Primeira linha neutra, sem CPF, RGM ou linha digitável (nada de 8 dígitos seguidos), só as variáveis ${data.variables.map((v) => `{{${v}}}`).join(", ")}. Mudar as variantes faz os lotes abertos voltarem para rascunho.`}>
        {variants.map((v, i) => (
          <TextField key={i} variant="outlined" size="small" multiline minRows={3} label={`Variante ${i + 1}`} value={v} disabled={busy}
            onChange={(e) => { const x = e.target.value; setVariants((cur) => cur.map((y, j) => (j === i ? x : y))); }} />
        ))}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {variants.length < 5 && <Button size="small" disabled={busy} onClick={() => setVariants((cur) => [...cur, ""])}>Adicionar variante</Button>}
          {variants.length > 3 && <Button size="small" disabled={busy} onClick={() => setVariants((cur) => cur.slice(0, -1))}>Remover a última</Button>}
        </div>
        <SaveBar dirty={variantsDirty} busy={busy} onDiscard={() => setVariants(data.variants)} onSave={() => save({ variants }, "Variantes salvas.")} />
      </SetCard>
    </>
  );
}
