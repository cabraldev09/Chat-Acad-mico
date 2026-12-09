import React, { useCallback, useEffect, useState } from "react";
import { Button } from "@material-ui/core";
import { Sparkles } from "lucide-react";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";

// The AI's suggestion for this lead (the one rule of the funnel, StageJudge): what it would do, why and what of the conversation shows it.
// "Mover" moves the lead the usual way (every check of a move: required fields, the reason of a loss, an enrollment); "Ignorar" makes it
// go away (it does not come back for the same column for 7 days). Nothing shows when there is none.
const StageSuggestionBanner = ({ leadId, version, onMove, onChanged }) => {
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    if (!leadId) return;
    api.get(`/leads/${leadId}/stage-suggestion`).then(({ data }) => setS(data.suggestion || null)).catch(() => setS(null));
  }, [leadId]);
  useEffect(() => { load(); }, [load, version]);
  if (!s) return null;

  const notLead = s.kind === "not_lead";
  const title = notLead ? "Tirar do funil (não é um interessado em estudar)" : `Mover para “${s.to ? s.to.name : "outra etapa"}”`;
  const accept = async () => {
    setBusy(true);
    try {
      if (notLead) {
        await api.post(`/leads/${leadId}/stage-suggestion/not-lead`);
        toast.success("O lead saiu do funil. Para voltar, use Voltar ao funil.");
        if (onChanged) onChanged();
      } else if (s.to) {
        await onMove({ id: s.to.id, name: s.to.name, type: s.to.type }, s.to.type === "lost" ? { lostReason: s.lostReason || "Outro", lostNote: s.reason || undefined } : {});
      }
      load();
    } catch (err) {
      toastError(err);
    }
    setBusy(false);
  };
  const ignore = async () => {
    setBusy(true);
    try {
      await api.post(`/leads/${leadId}/stage-suggestion/dismiss`);
      setS(null);
    } catch (err) {
      toastError(err);
    }
    setBusy(false);
  };

  return (
    <div role="note" aria-label="Sugestão da IA" style={{ display: "grid", gap: 6, margin: "0 0 10px", padding: "10px 12px", borderRadius: 10, border: "1px solid var(--line)", background: "color-mix(in srgb, var(--c-warn) 8%, transparent)" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
        <Sparkles size={18} aria-hidden="true" style={{ flex: "none", marginTop: 2, color: "var(--c-warn)" }} />
        <div style={{ minWidth: 0, fontSize: 13.5, lineHeight: 1.4 }}>
          <b>Sugestão da IA: {title}</b>
          <div style={{ opacity: 0.85 }}>
            {s.reason || "A conversa indica esta mudança."}{s.lostReason && s.to && s.to.type === "lost" ? ` Motivo: ${s.lostReason}.` : ""}
          </div>
          {s.evidence && <div style={{ opacity: 0.75, fontStyle: "italic", overflowWrap: "anywhere" }}>“{s.evidence}”</div>}
          <div style={{ opacity: 0.6, fontSize: 12 }}>Por {s.sourceLabel}. Só muda se você confirmar.</div>
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
        <Button size="small" onClick={ignore} disabled={busy}>Ignorar</Button>
        <Button size="small" variant="contained" color="primary" onClick={accept} disabled={busy}>{notLead ? "Tirar do funil" : "Mover"}</Button>
      </div>
    </div>
  );
};

export default StageSuggestionBanner;
