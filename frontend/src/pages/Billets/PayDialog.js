import React, { useEffect, useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from "@material-ui/core";

import { PAY_NOTE_MAX, PAY_NOTE_MIN } from "./billetStatus";
import { today } from "./format";

// Dar baixa (ou desfazer a baixa) num boleto: só o administrador, sempre com motivo. A baixa e o desfazer ficam registrados com quem fez e
// o motivo (ESP-024, C.4). O motivo não leva dado pessoal do aluno.
const PayDialog = ({ open, mode, name, busy, onClose, onConfirm }) => {
  const [note, setNote] = useState("");
  const [paidAt, setPaidAt] = useState("");
  useEffect(() => { if (open) { setNote(""); setPaidAt(""); } }, [open]);
  const undo = mode === "undo";
  const ok = note.trim().length >= PAY_NOTE_MIN && note.trim().length <= PAY_NOTE_MAX && (!paidAt || paidAt <= today());
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="pay-dialog-title">
      <DialogTitle id="pay-dialog-title">{undo ? "Desfazer a baixa" : "Dar baixa no boleto"}</DialogTitle>
      <DialogContent style={{ display: "grid", gap: 12 }}>
        <div style={{ fontSize: 13.5 }}>{name}</div>
        <div style={{ fontSize: 12.5, color: "var(--text-2)" }}>
          {undo
            ? "O boleto volta a ficar sem confirmação de pagamento e o envio e o lembrete voltam a valer. Fica registrado quem desfez e o motivo."
            : "Use só quando você tem certeza de que o aluno pagou. A baixa para o envio e o lembrete deste boleto e fica registrada com o seu nome e o motivo. Só o administrador desfaz."}
        </div>
        <TextField id="pay-note" variant="outlined" size="small" multiline minRows={2} fullWidth autoFocus label="Motivo" placeholder="Ex.: comprovante conferido com o banco"
          value={note} onChange={(e) => { const v = e.target.value; setNote(v); }} helperText={`De ${PAY_NOTE_MIN} a ${PAY_NOTE_MAX} letras. Não escreva nome, CPF, RGM, telefone ou outro dado do aluno: o motivo fica no histórico do boleto.`} inputProps={{ maxLength: PAY_NOTE_MAX }} />
        {!undo && <TextField id="pay-date" variant="outlined" size="small" type="date" fullWidth label="Data do pagamento (opcional)" InputLabelProps={{ shrink: true }} inputProps={{ max: today() }} value={paidAt} onChange={(e) => { const v = e.target.value; setPaidAt(v); }} helperText="Se ficar em branco, vale hoje." />}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Cancelar</Button>
        <Button color="primary" variant="contained" disabled={!ok || busy} onClick={() => onConfirm(note.trim(), paidAt)}>{undo ? "Desfazer a baixa" : "Dar baixa"}</Button>
      </DialogActions>
    </Dialog>
  );
};

export default PayDialog;
