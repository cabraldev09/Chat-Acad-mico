import React, { useEffect, useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField } from "@material-ui/core";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { ROLES } from "../../pages/Setup/invites";

// The invite of a person of the team from the screen Usuários (administration and coordination): the person gets a single-use link, valid
// for 7 days, and creates the password. What each one may choose comes from GET /invites (the coordination: only the roles out of the
// management and only its own polos, the polo is required). The link comes back only to the administrator (to send it another way); the
// coordination's invite goes only by e-mail. With `result`, the dialog only shows the outcome (a resend).
const EMPTY = { name: "", email: "", role: "consultor", poloId: "" };

const InviteStaffDialog = ({ open, onClose, options, result: given, onInvited }) => {
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(given || null);
  useEffect(() => { if (open) { setF(EMPTY); setResult(given || null); } }, [open, given]);

  const roles = ROLES.filter((r) => !options || options.roles.includes(r.value));
  const polos = (options && options.polos) || [];
  // the coordination invites only into its polos and only by e-mail
  const byCoordination = !!options && !options.roles.includes("admin");
  const blocked = byCoordination && !options.mailReady;
  const ok = f.name.trim().length >= 2 && f.email.includes("@") && roles.some((r) => r.value === f.role) && (!byCoordination || !!f.poloId);
  const set = (k) => (e) => { const v = e.target.value; setF((x) => ({ ...x, [k]: v })); };

  const send = async () => {
    setBusy(true);
    try {
      const { data } = await api.post("/invites", { name: f.name.trim(), email: f.email.trim(), role: f.role, poloId: f.poloId || null });
      setResult(data);
      if (onInvited) onInvited(data);
    } catch (err) { toastError(err); } finally { setBusy(false); }
  };
  const copy = (link) => { try { navigator.clipboard.writeText(link); toast.success("Link copiado."); } catch (e) { /* the link stays on the screen */ } };

  return (
    <Dialog open={!!open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{given ? "Novo convite" : "Convidar uma pessoa"}</DialogTitle>
      <DialogContent style={{ display: "grid", gap: 12 }}>
        {result ? (
          <>
            <span>
              <b>{result.name}</b> · {result.email}
            </span>
            {result.link ? (
              <>
                <span style={{ fontSize: 14 }}>{result.mailed ? "Enviado por e-mail. O link também está aqui:" : "O e-mail do sistema não está configurado: envie o link você mesmo."} Ele vale uma vez, por 7 dias, e só aparece agora.</span>
                <code style={{ wordBreak: "break-all", fontSize: 12.5, padding: "6px 8px", borderRadius: 8, background: "rgba(0,0,0,0.05)" }}>{result.link}</code>
                <span><Button size="small" variant="outlined" onClick={() => copy(result.link)}>Copiar o link</Button></span>
              </>
            ) : (
              <span style={{ fontSize: 14 }}>Convite enviado por e-mail para {result.email}. O link vale uma vez, por 7 dias.</span>
            )}
          </>
        ) : (
          <>
            <span style={{ fontSize: 14, color: "#64748b" }}>A pessoa recebe um link de uso único, válido por 7 dias, e cria a própria senha.</span>
            {blocked && <span style={{ fontSize: 14, color: "#b45309" }}>O e-mail do sistema ainda não foi configurado, e o convite da coordenação vai só por e-mail: peça ao administrador para configurar o e-mail ou para convidar.</span>}
            <TextField id="convidar-nome" size="small" variant="outlined" label="Nome" value={f.name} onChange={set("name")} inputProps={{ maxLength: 80 }} disabled={blocked} />
            <TextField id="convidar-email" size="small" variant="outlined" label="E-mail" type="email" value={f.email} onChange={set("email")} inputProps={{ maxLength: 120 }} disabled={blocked} />
            <TextField data-testid="campo-Perfil" select size="small" variant="outlined" label="Perfil" value={f.role} onChange={set("role")} disabled={blocked}>
              {roles.map((r) => <MenuItem key={r.value} value={r.value}>{r.label}</MenuItem>)}
            </TextField>
            <TextField data-testid="campo-Polo" select size="small" variant="outlined" label={byCoordination ? "Polo *" : "Polo"} value={f.poloId} onChange={set("poloId")} SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }} disabled={blocked}>
              {!byCoordination && <MenuItem value="">Sem polo</MenuItem>}
              {byCoordination && <MenuItem value="" disabled>Escolha o polo</MenuItem>}
              {polos.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}
            </TextField>
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{result ? "Fechar" : "Cancelar"}</Button>
        {!result && <Button variant="contained" color="primary" onClick={send} disabled={busy || blocked || !ok}>Convidar</Button>}
      </DialogActions>
    </Dialog>
  );
};

export default InviteStaffDialog;
