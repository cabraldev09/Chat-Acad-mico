import React, { useEffect, useState } from "react";
import { Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Switch, TextField, makeStyles } from "@material-ui/core";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";

// The moderation of the comments of one Instagram connection (backend: ChannelServices/InstagramModeration.ts). Off by default.
const useStyles = makeStyles((theme) => ({
  text: { fontSize: 13.5, color: theme.palette.text.secondary, margin: "0 0 12px" },
  center: { textAlign: "center", color: theme.palette.text.secondary, padding: theme.spacing(4, 1) },
  kinds: { display: "flex", flexWrap: "wrap", columnGap: 12 },
}));

const InstagramModeration = ({ whatsApp, onClose }) => {
  const classes = useStyles();
  const [rule, setRule] = useState(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = () => {
    if (!whatsApp) return;
    setRule(null); setError(false);
    api.get(`/channels/${whatsApp.id}/instagram/moderation`).then(({ data }) => setRule(data)).catch(() => setError(true));
  };
  useEffect(load, [whatsApp]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    setBusy(true);
    try {
      const { data } = await api.put(`/channels/${whatsApp.id}/instagram/moderation`, rule);
      setRule(data);
      toast.success(data.enabled ? "Moderação ligada." : "Moderação desligada.");
      onClose();
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };
  const set = (patch) => setRule({ ...rule, ...patch });
  return (
    <Dialog open={!!whatsApp} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Moderação dos comentários{whatsApp ? `: ${whatsApp.name}` : ""}</DialogTitle>
      <DialogContent>
        {!rule && !error && <div className={classes.center}>Carregando...</div>}
        {error && (
          <div className={classes.center}>
            Não foi possível carregar a moderação.
            <div><Button size="small" onClick={load} style={{ marginTop: 8 }}>Tentar de novo</Button></div>
          </div>
        )}
        {rule && (
          <>
            <p className={classes.text}>Oculta no post o comentário que tiver dado pessoal ou uma palavra da lista. Quem comentou ainda vê o próprio comentário. A gestão recebe um aviso no sino, sem o dado.</p>
            <FormControlLabel control={<Switch color="primary" checked={rule.enabled} onChange={(e) => set({ enabled: e.target.checked })} />} label={rule.enabled ? "Ligada" : "Desligada"} />
            {rule.enabled && (
              <>
                <div className={classes.kinds}>
                  <FormControlLabel control={<Checkbox color="primary" checked={rule.phone} onChange={(e) => set({ phone: e.target.checked })} />} label="Telefone" />
                  <FormControlLabel control={<Checkbox color="primary" checked={rule.cpf} onChange={(e) => set({ cpf: e.target.checked })} />} label="CPF" />
                  <FormControlLabel control={<Checkbox color="primary" checked={rule.email} onChange={(e) => set({ email: e.target.checked })} />} label="E-mail" />
                </div>
                <TextField fullWidth multiline minRows={3} size="small" variant="outlined" margin="dense" label="Palavras proibidas (opcional)" value={rule.words || ""} onChange={(e) => set({ words: e.target.value })}
                  InputLabelProps={{ shrink: true }} helperText="Uma por linha ou separadas por vírgula. Vale a palavra inteira; maiúsculas e acentos não importam." />
              </>
            )}
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" onClick={save} disabled={!rule || busy}>Salvar</Button>
      </DialogActions>
    </Dialog>
  );
};

export default InstagramModeration;
