import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from "@material-ui/core";
import { Play } from "lucide-react";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { ErrorState, Skeleton } from "../ui";

// "Rodar automação": a person starts a published automation on this conversation (ticketId) or on the conversation of a lead (leadId).
// The server refuses when another automation is already waiting there, when the person asked not to receive messages, and when the
// official API's 24 hours are closed and the first block sends free text (POST /flows/:id/run, middleware/canRunFlow).

// the roles the server lets run an automation (the same that see the list of published automations)
export const canRunFlow = (user) => !!user && (user.profile === "admin" || ["coordenacao", "consultor", "tutor", "academico"].includes(user.role || "consultor"));

const normalize = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const RunFlowDialog = ({ open, onClose, ticketId, leadId, onDone }) => {
  const [flows, setFlows] = useState(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    setFlows(null);
    api.get("/flows/published")
      .then(({ data }) => setFlows(Array.isArray(data) ? data : []))
      .catch(() => setFailed(true));
  }, []);
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setChosen(null);
    load();
  }, [open, load]);

  const shown = useMemo(() => (flows || []).filter((f) => normalize(f.name).includes(normalize(query.trim()))), [flows, query]);

  const run = async () => {
    if (!chosen) return;
    setBusy(true);
    try {
      const { data } = await api.post(`/flows/${chosen.id}/run`, ticketId ? { ticketId } : { leadId });
      toast.success(`Automação “${chosen.name}” iniciada.`);
      onClose();
      if (onDone) onDone(data || {});
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth aria-labelledby="run-flow-title">
      <DialogTitle id="run-flow-title">Rodar automação</DialogTitle>
      <DialogContent style={{ display: "grid", gap: 8, minWidth: 0 }}>
        <TextField id="run-flow-search" size="small" variant="outlined" fullWidth label="Buscar automação" value={query}
          onChange={(e) => { const { value } = e.target; setQuery(value); }} disabled={!flows || !flows.length} />
        {failed && <ErrorState compact title="Não foi possível carregar as automações." onRetry={load} />}
        {!failed && flows === null && (
          <div aria-busy="true" aria-label="Carregando as automações" style={{ display: "grid", gap: 6 }}>
            <Skeleton height={36} /><Skeleton height={36} /><Skeleton height={36} />
          </div>
        )}
        {!failed && flows && !flows.length && <p style={{ margin: 0, fontSize: 13.5, opacity: 0.8 }}>Nenhuma automação publicada. Publique uma em Automações.</p>}
        {!failed && flows && flows.length > 0 && !shown.length && <p style={{ margin: 0, fontSize: 13.5, opacity: 0.8 }}>Nenhuma automação com esse nome.</p>}
        {!failed && shown.length > 0 && (
          <div role="listbox" aria-label="Automações publicadas" style={{ display: "grid", gap: 4, maxHeight: 280, overflowY: "auto", minWidth: 0 }}>
            {shown.map((f) => {
              const on = chosen && chosen.id === f.id;
              return (
                <button key={f.id} type="button" role="option" aria-selected={!!on} onClick={() => setChosen(f)}
                  style={{
                    textAlign: "left", padding: "9px 12px", borderRadius: 10, cursor: "pointer", font: "inherit", fontSize: 14, minWidth: 0, overflowWrap: "anywhere",
                    border: on ? "2px solid var(--accent)" : "1px solid var(--accent-line)", background: on ? "var(--accent-soft)" : "transparent", color: "inherit",
                  }}>
                  {f.name}
                </button>
              );
            })}
          </div>
        )}
        <p style={{ margin: 0, fontSize: 12.5, opacity: 0.75 }}>A automação começa agora nesta conversa. Não roda se já houver outra em andamento, se a pessoa pediu para não receber mensagens ou, na API oficial, fora das 24 horas quando a primeira mensagem é texto livre.</p>
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" disabled={!chosen || busy} onClick={run} startIcon={<Play size={15} />}>Rodar</Button>
      </DialogActions>
    </Dialog>
  );
};

// the button that opens the dialog (only for the roles that may run an automation)
const RunFlowButton = ({ ticketId, leadId, onDone, ...props }) => {
  const { user } = useContext(AuthContext) || {};
  const [open, setOpen] = useState(false);
  if (!canRunFlow(user)) return null;
  return (
    <>
      <Button size="small" variant="outlined" startIcon={<Play size={15} />} onClick={() => setOpen(true)} {...props}>Rodar automação</Button>
      {open && <RunFlowDialog open={open} onClose={() => setOpen(false)} ticketId={ticketId} leadId={leadId} onDone={onDone} />}
    </>
  );
};

export default RunFlowButton;
