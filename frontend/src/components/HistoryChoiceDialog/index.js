import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";
import {
  Dialog, DialogTitle, DialogContent, DialogActions, Button, Typography, CircularProgress,
  RadioGroup, Radio, FormControlLabel, Switch,
} from "@material-ui/core";

import api from "../../services/api";
import toastError from "../../errors/toastError";

// ESP-016: what a WhatsApp number by QR Code brings from the phone. Asked before anything old is copied (and again by "Trazer histórico"):
// only the new messages, the conversations of the last 30 or 90 days, or all of them (0 days); and whether the AI reads what is copied. Shows how many
// conversations the period has on the phone (when the number is connected) and the estimate of the reading, and the notice about personal data.
// Used by Conexões and by the setup assistant (step "WhatsApp"). Props: { open, whatsapp: { id, name, ownerId, status, historyMode, ... }, onClose,
// onSaved(whatsapp) }. `startCopy` (default true): with the number connected, the copy of the chosen days starts at once.
// the default of a number with no choice, and the shortest period (decision of the owner, 04/12): 30 days, copied by itself on connecting
export const DEFAULT_HISTORY_DAYS = 30;
const effectiveDays = (d) => (d > 0 && d < DEFAULT_HISTORY_DAYS ? DEFAULT_HISTORY_DAYS : d);
export const historyChoiceText = (w) => {
  if (!w || !w.historyMode) return `Últimos ${DEFAULT_HISTORY_DAYS} dias (padrão), sem leitura da IA`;
  if (w.historyMode === "none") return "Só mensagens novas";
  const days = effectiveDays(Number(w.historyDays) || 0);
  return `${days ? `Últimos ${days} dias` : "Todo o histórico"}, ${w.historyAiReading ? "a IA lê" : "sem leitura da IA"}`;
};

const OPTIONS = [
  { value: "none", label: "Só mensagens novas", hint: "Nada do que já está no celular entra no sistema." },
  { value: "30", label: "Histórico dos últimos 30 dias" },
  { value: "90", label: "Histórico dos últimos 90 dias" },
  { value: "0", label: "Todo o histórico", hint: "Todas as conversas do celular, como no WhatsApp. As antigas ficam como histórico." },
];

const HistoryChoiceDialog = ({ open, whatsapp, onClose, onSaved, startCopy = true }) => {
  const [choice, setChoice] = useState("none");
  const [aiReading, setAiReading] = useState(false);
  const [preview, setPreview] = useState(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !whatsapp) return;
    // a number with a choice opens on it; a new number on "only new messages" (nothing old comes in without a decision)
    // a number opens on its choice; with no choice, on the default of 30 days (what it copies by itself on connecting)
    setChoice(whatsapp.historyMode === "none" ? "none" : whatsapp.historyMode === "days" ? String(effectiveDays(Number(whatsapp.historyDays) || 0)) : String(DEFAULT_HISTORY_DAYS));
    setAiReading(!!whatsapp.historyAiReading);
    setPreview(null);
  }, [open, whatsapp]);

  useEffect(() => {
    if (!open || !whatsapp || choice === "none") { setPreview(null); return undefined; }
    let alive = true;
    setLoadingPreview(true);
    api.get(`/whatsapp/${whatsapp.id}/history-preview`, { params: { days: Number(choice) } })
      .then(({ data }) => { if (alive) setPreview(data || null); })
      .catch(() => { if (alive) setPreview(null); })
      .finally(() => { if (alive) setLoadingPreview(false); });
    return () => { alive = false; };
  }, [open, whatsapp, choice]);

  const save = async () => {
    setBusy(true);
    try {
      const body = choice === "none" ? { mode: "none" } : { mode: "days", days: Number(choice), aiReading, startCopy };
      const { data } = await api.put(`/whatsapp/${whatsapp.id}/history-choice`, body);
      toast.success(data && data.started ? `Escolha salva: ${data.text}. Copiando as conversas, aviso quando terminar.` : `Escolha salva: ${(data && data.text) || "ok"}.`);
      if (onSaved) onSaved(whatsapp, data);
      onClose();
    } catch (err) {
      toastError(err);
    }
    setBusy(false);
  };

  if (!whatsapp) return null;
  const days = choice === "none" ? null : Number(choice);
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} maxWidth="sm" fullWidth scroll="paper">
      <DialogTitle>O que este número traz para o sistema?</DialogTitle>
      <DialogContent>
        <Typography variant="body2" gutterBottom><b>{whatsapp.name}</b></Typography>
        <RadioGroup value={choice} onChange={(e) => { const v = e.target.value; setChoice(v); }} aria-label="Histórico do número">
          {OPTIONS.map((o) => (
            <FormControlLabel key={o.value} value={o.value} control={<Radio color="primary" />}
              label={<span>{o.label}{o.hint ? <Typography variant="caption" display="block" color="textSecondary">{o.hint}</Typography> : null}</span>} />
          ))}
        </RadioGroup>
        {days !== null && (
          <>
            <Typography variant="body2" style={{ margin: "8px 0" }} role="status" aria-live="polite">
              {loadingPreview
                ? <><CircularProgress size={14} style={{ marginRight: 8, verticalAlign: "middle" }} />Contando as conversas do celular…</>
                : preview && preview.connected && preview.conversations !== null
                  ? `${preview.conversations} conversas com mensagens ${days ? `nos últimos ${days} dias` : "no celular"}${preview.estimatedTokens ? `; a leitura pela IA usa cerca de ${Number(preview.estimatedTokens).toLocaleString("pt-BR")} tokens` : ""}. Grupos ficam de fora.`
                  : "A quantidade de conversas aparece quando o número estiver conectado. Grupos ficam de fora."}
            </Typography>
            <FormControlLabel
              control={<Switch color="primary" checked={aiReading} onChange={(e) => { const v = e.target.checked; setAiReading(v); }} />}
              label="A IA lê o histórico (identifica leads, matrículas e desistências)"
            />
            <Typography variant="caption" display="block" color="textSecondary">
              Sem a leitura, as conversas ficam só para consulta; as mensagens novas seguem a regra de sempre.
            </Typography>
          </>
        )}
        <Typography variant="caption" display="block" style={{ marginTop: 12, padding: 10, borderRadius: 8, background: "rgba(180,83,9,.08)" }}>
          Dados pessoais (LGPD): as conversas trazidas do celular passam a ficar no sistema da instituição, visíveis à gestão, e podem conter
          conversas pessoais e dados de terceiros. Traga só o necessário para o atendimento. A escolha fica registrada com o seu nome e a data.
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose} disabled={busy}>Cancelar</Button>
        <Button variant="contained" color="primary" onClick={save} disabled={busy}>
          {busy ? "Salvando…" : days !== null ? "Confirmar e trazer" : "Confirmar"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default HistoryChoiceDialog;
