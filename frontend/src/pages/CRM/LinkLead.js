import React, { useContext, useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle } from "@material-ui/core";
import { Link2 } from "lucide-react";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isManager } from "../../utils/access";
import MergeDialog from "./MergeDialog";

// "Vincular": a new lead that is someone already in the CRM (same phone with or without the ninth digit, e-mail or CPF).
// The management joins them on the spot; a consultant asks the management to join.
const LinkLead = ({ lead, onDone, compact = false }) => {
  const { user } = useContext(AuthContext);
  const manager = isManager(user);
  const [open, setOpen] = useState(false);
  const [twins, setTwins] = useState(null);
  const [merging, setMerging] = useState(null);
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setOpen(true);
    setTwins(null);
    try { setTwins((await api.get(`/leads/${lead.id}/duplicates`)).data); } catch (err) { setOpen(false); toastError(err); }
  };
  const pick = async (other) => {
    if (manager) {
      setBusy(true);
      try {
        const me = (await api.get(`/leads/${lead.id}`)).data;
        setOpen(false);
        setMerging([me, other]);
      } catch (err) { toastError(err); } finally { setBusy(false); }
      return;
    }
    setBusy(true);
    try {
      await api.post(`/leads/${lead.id}/merge-request`, { otherId: other.id });
      toast.success("Pedido enviado à gestão.", { autoClose: 3000 });
      setOpen(false);
    } catch (err) { toastError(err); } finally { setBusy(false); }
  };
  return (
    <>
      <Button size="small" variant="outlined" startIcon={<Link2 size={15} />} onClick={start} title="É uma pessoa que já está no CRM">{compact ? "Vincular" : "Vincular a outro lead"}</Button>
      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm" aria-labelledby="link-title">
        <DialogTitle id="link-title">Vincular {lead.name}</DialogTitle>
        <DialogContent dividers>
          {twins === null ? <p>Procurando leads com o mesmo telefone, e-mail ou CPF...</p> : twins.length === 0 ? (
            <p>Nenhum lead com o mesmo telefone, e-mail ou CPF entre os que você vê.</p>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              <p style={{ margin: 0, fontSize: 13.5 }}>{manager ? "Escolha o lead que é a mesma pessoa para juntar os dois." : "Escolha o lead que é a mesma pessoa. A gestão recebe o pedido para juntar."}</p>
              {twins.map((t) => (
                <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", border: "1px solid var(--line, rgba(148,163,184,.35))", borderRadius: 10, padding: "8px 10px" }}>
                  <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
                    <b>{t.name}</b> <span style={{ color: "var(--text-2, #64748b)" }}>#{t.id}</span><br />
                    <small style={{ color: "var(--text-2, #64748b)" }}>{[t.phone, t.email, t.stage && t.stage.name, t.owner].filter(Boolean).join(" · ")}</small>
                  </span>
                  <Button size="small" variant="contained" color="primary" disableElevation disabled={busy} onClick={() => pick(t)}>{manager ? "Juntar" : "Pedir para juntar"}</Button>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
        <DialogActions><Button onClick={() => setOpen(false)}>Fechar</Button></DialogActions>
      </Dialog>
      <MergeDialog open={!!merging} leads={merging || []} onClose={() => setMerging(null)} onDone={(kept) => { setMerging(null); if (onDone) onDone(kept); }} />
    </>
  );
};

export default LinkLead;
