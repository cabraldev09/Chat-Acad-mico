import React, { useEffect, useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, TextField, makeStyles } from "@material-ui/core";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";

// Link buttons: up to 3 buttons that open a page. Instagram and Messenger show a card with the buttons; WhatsApp and the other channels
// get the same text with the links written under it (backend helpers/LinkButtons.ts has the same rules).
export const MAX_BUTTONS = 3;
export const LABEL_MAX = 20;
export const isLinkUrl = (raw) => /^https?:\/\/[^\s/?#]+\.[^\s/?#]+([/?#]\S*)?$/i.test(String(raw || "").trim());

// what is wrong, in plain words (null = ready to send). allowVars: an address with {{...}} is checked when it is sent (flows).
export const linkButtonsProblem = (text, buttons, { allowVars = false } = {}) => {
  const list = (buttons || []).filter((b) => String(b.label || "").trim() || String(b.url || "").trim());
  if (!String(text || "").trim()) return "Escreva o texto da mensagem.";
  if (!list.length) return "Crie pelo menos um botão.";
  if (list.length > MAX_BUTTONS) return `No máximo ${MAX_BUTTONS} botões.`;
  if (list.some((b) => !String(b.label || "").trim())) return "Todo botão precisa de um nome.";
  if (list.some((b) => String(b.label).trim().length > LABEL_MAX)) return `O nome do botão tem no máximo ${LABEL_MAX} letras.`;
  if (list.some((b) => !(allowVars && /\{\{/.test(String(b.url || ""))) && !isLinkUrl(b.url))) return "O endereço precisa começar com http:// ou https://.";
  return null;
};

const useStyles = makeStyles((theme) => ({
  row: { display: "grid", gridTemplateColumns: "minmax(0, 0.8fr) minmax(0, 1.2fr) 40px", gap: 8, alignItems: "center", [theme.breakpoints.down("xs")]: { gridTemplateColumns: "minmax(0, 1fr) 40px" } },
  url: { [theme.breakpoints.down("xs")]: { gridColumn: "1 / 2", gridRow: 2 } },
  hint: { fontSize: 12.5, color: theme.palette.text.secondary, marginTop: 4 },
}));

// the list of buttons (name and address), used in the flow block, in the comment trigger and in the send from the conversation
export const LinkButtonsFields = ({ buttons, onChange, idPrefix = "lb" }) => {
  const classes = useStyles();
  const list = buttons && buttons.length ? buttons : [{ label: "", url: "" }];
  const set = (i, patch) => onChange(list.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  return (
    <div style={{ display: "grid", gap: 4 }}>
      {list.map((b, i) => (
        <div key={i} className={classes.row}>
          <TextField id={`${idPrefix}-label-${i}`} size="small" variant="outlined" margin="dense" label={`Nome do botão ${i + 1}`} value={b.label || ""} inputProps={{ maxLength: LABEL_MAX }} InputLabelProps={{ shrink: true }}
            onChange={(e) => set(i, { label: e.target.value })} placeholder="Ex.: Ver bolsas" />
          <TextField id={`${idPrefix}-url-${i}`} className={classes.url} size="small" variant="outlined" margin="dense" label="Endereço" value={b.url || ""} InputLabelProps={{ shrink: true }}
            onChange={(e) => set(i, { url: e.target.value })} placeholder="https://" />
          <IconButton size="small" aria-label={`Remover o botão ${i + 1}`} onClick={() => onChange(list.filter((x, j) => j !== i))} disabled={list.length === 1 && !b.label && !b.url}><Trash2 size={16} /></IconButton>
        </div>
      ))}
      {list.length < MAX_BUTTONS && <Button size="small" startIcon={<Plus size={15} />} onClick={() => onChange([...list, { label: "", url: "" }])} style={{ justifySelf: "start" }}>Adicionar botão</Button>}
    </div>
  );
};

// "Botões de link" from the conversation: the text and the buttons, sent by the person
export const LinkButtonsDialog = ({ open, ticketId, channel, onClose }) => {
  const classes = useStyles();
  const [text, setText] = useState("");
  const [buttons, setButtons] = useState([{ label: "", url: "" }]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setText(""); setButtons([{ label: "", url: "" }]); } }, [open]);
  const problem = linkButtonsProblem(text, buttons);
  const native = channel === "instagram" || channel === "messenger";
  const send = async () => {
    setBusy(true);
    try {
      await api.post(`/messages/${ticketId}/links`, { body: text, buttons: buttons.filter((b) => b.label || b.url), clientKey: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` });
      toast.success("Mensagem com botões enviada.");
      onClose();
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Botões de link</DialogTitle>
      <DialogContent>
        <TextField id="lb-text" autoFocus fullWidth multiline minRows={2} variant="outlined" margin="dense" label="Texto" value={text} inputProps={{ maxLength: 1000 }} InputLabelProps={{ shrink: true }} onChange={(e) => setText(e.target.value)} />
        <LinkButtonsFields buttons={buttons} onChange={setButtons} />
        <div className={classes.hint}>{native ? "A pessoa vê um cartão com os botões. Cada botão abre a página." : "Neste canal não há botões: os links vão escritos embaixo do texto."}</div>
        {problem && (text || buttons.some((b) => b.label || b.url)) && <div className={classes.hint} role="status">{problem}</div>}
      </DialogContent>
      <DialogActions style={{ padding: "8px 20px 16px" }}>
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" disabled={!!problem || busy} onClick={send}>Enviar</Button>
      </DialogActions>
    </Dialog>
  );
};

export default LinkButtonsFields;
