import React, { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle, useMediaQuery } from "@material-ui/core";
import { format, parseISO } from "date-fns";
import { toast } from "react-toastify";

import api from "../../../services/api";
import toastError from "../../../errors/toastError";
import ChannelIcon, { CHANNELS } from "../../../components/ChannelIcon";
import { confirmDialog } from "../../../components/ConfirmDialog";
import QrInline from "./QrInline";
import { nextAction, statusOf, turnedOff } from "./catalog";

// T02: o detalhe de um canal: estado em texto, o que fazer, o QR na mesma janela, reiniciar, desconectar e excluir (com confirmação). O que é de
// quem gerencia (opções avançadas, histórico, aviso da Meta) só aparece para quem pode; o servidor confere de novo.

const copy = async (text) => {
  try { await navigator.clipboard.writeText(text); toast.success("Copiado."); } catch (e) { toast.info(text); }
};

const Row = ({ label, children }) => (
  <div className="cx-field"><label>{label}</label><div style={{ fontSize: "var(--fs-sm)", overflowWrap: "anywhere" }}>{children}</div></div>
);

const DetailDialog = ({ whatsApp, onClose, canManage, canReadQr, isManager, isSystemAdmin, onEdit, onHistory, onEraseCopy, onInstagramHealth, onInstagramModeration, onInstagramLogin, copying, historyText }) => {
  const small = useMediaQuery("(max-width: 700px)");
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const w = whatsApp;

  useEffect(() => {
    setInfo(null);
    if (!w || !isManager || !["whatsapp_cloud", "messenger", "instagram", "webchat"].includes(w.channel)) return;
    api.get(`/channels/${w.id}/info`).then(({ data }) => setInfo(data)).catch(() => setInfo(null));
  }, [w && w.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!w) return null;
  const st = statusOf(w);
  const isQr = !w.channel || w.channel === "whatsapp";
  const act = async (fn, ok) => { setBusy(true); try { await fn(); if (ok) toast.success(ok); } catch (err) { toastError(err); } setBusy(false); };

  const restart = () => act(() => api.post(`/whatsappsession/${w.id}`), "Reiniciando o canal.");
  const newQr = () => act(() => api.put(`/whatsappsession/${w.id}`), "Gerando um novo QR Code.");
  const disconnect = async () => {
    if (!(await confirmDialog({ title: "Desconectar este canal?", message: `“${w.name}” para de receber e enviar mensagens até conectar de novo. As conversas ficam guardadas.`, confirmText: "Desconectar", tone: "danger" }))) return;
    await act(() => api.delete(`/whatsappsession/${w.id}`), "Canal desconectado.");
  };
  const remove = async () => {
    if (!(await confirmDialog({ title: "Excluir este canal?", message: `“${w.name}” sai da lista e deixa de funcionar. As conversas já recebidas ficam guardadas. Isso não pode ser desfeito.`, confirmText: "Excluir o canal", tone: "danger" }))) return;
    setBusy(true);
    try { await api.delete(`/whatsapp/${w.id}`); toast.success("Canal excluído."); onClose(); } catch (err) { toastError(err); }
    setBusy(false);
  };

  const action = nextAction(w);
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth fullScreen={small} scroll="paper" aria-labelledby="cx-detail-title">
      <DialogTitle id="cx-detail-title" disableTypography>
        <h2 className="cx-title" style={{ display: "flex", alignItems: "center", gap: "var(--sp-2)" }}><ChannelIcon channel={w.channel} size={24} />{w.name}</h2>
      </DialogTitle>
      <DialogContent dividers>
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--sp-3)" }}>
          <div>
            <span className="v2-chip" data-tone={st.tone} data-testid="cx-detail-status">{st.text}</span>
            {w.statusNote && <p className="cx-note" style={{ marginTop: "var(--sp-1)" }}>{w.statusNote}</p>}
            {action && <p className="cx-note" style={{ marginTop: "var(--sp-1)" }}>{action}</p>}
          </div>
          {w.status === "qrcode" && isQr && canReadQr && <QrInline whatsAppId={w.id} onConnected={() => undefined} />}
          {w.status === "qrcode" && isQr && !canReadQr && <p className="cx-note">Este número ainda não foi conectado. O QR Code só é lido pelo responsável pelo número ou pelo administrador.</p>}
          <Row label="Canal">{(CHANNELS[w.channel || "whatsapp"] || CHANNELS.whatsapp).label}</Row>
          {w.channel === "whatsapp_cloud" && info && (
            <>
              <Row label="Número conectado">{info.number || "—"}</Row>
              <Row label="ID do número">{info.phoneNumberId || "—"}</Row>
              <Row label="ID da conta do WhatsApp Business">{info.accountId || "Não informado pela Meta"}</Row>
            </>
          )}
          {w.owner && isManager && <Row label="Número de">{w.owner.name}</Row>}
          <Row label="Última atualização">{w.updatedAt ? format(parseISO(w.updatedAt), "dd/MM/yy HH:mm") : "—"}</Row>
          {isQr && <Row label="Histórico">{historyText}</Row>}
          {info && info.webhookUrl && (
            <>
              <Row label="URL de callback (Meta)"><span>{info.webhookUrl}</span> <button type="button" className="cx-btn" onClick={() => copy(info.webhookUrl)} aria-label="Copiar a URL de callback">Copiar</button></Row>
              {info.verifyToken && <Row label="Token de verificação"><span>{info.verifyToken}</span> <button type="button" className="cx-btn" onClick={() => copy(info.verifyToken)} aria-label="Copiar o token de verificação">Copiar</button></Row>}
            </>
          )}
          {info && info.snippet && <Row label="Código para o site"><pre className="cx-note" style={{ whiteSpace: "pre-wrap" }}>{info.snippet}</pre> <button type="button" className="cx-btn" onClick={() => copy(info.snippet)} aria-label="Copiar o código do site">Copiar</button></Row>}
        </div>
      </DialogContent>
      <div className="cx-foot" style={{ padding: "var(--sp-2) var(--sp-3)" }}>
        {canManage && (
          <>
            {w.status === "DISCONNECTED" && w.channel === "instagram" && onInstagramLogin && <button type="button" className="cx-btn cx-btn--primary" disabled={busy} onClick={() => onInstagramLogin(w)}>Entrar de novo</button>}
            {["DISCONNECTED", "TIMEOUT"].includes(w.status) && w.channel !== "instagram" && <button type="button" className="cx-btn cx-btn--primary" disabled={busy} onClick={restart}>{turnedOff(w) ? "Conectar" : "Reiniciar"}</button>}
            {w.status === "CONNECTED" && w.channel !== "instagram" && <button type="button" className="cx-btn" disabled={busy} onClick={restart}>Reiniciar</button>}
            {isQr && ["DISCONNECTED", "TIMEOUT"].includes(w.status) && <button type="button" className="cx-btn" disabled={busy} onClick={newQr}>Gerar novo QR Code</button>}
            {isQr && w.status === "CONNECTED" && onHistory && <button type="button" className="cx-btn" disabled={!!copying} onClick={() => onHistory(w)}>{copying ? (copying.total ? `Copiando ${copying.done}/${copying.total}` : "Copiando…") : "Trazer histórico"}</button>}
            {isQr && isSystemAdmin && w.historyImportedAt && onEraseCopy && <button type="button" className="cx-btn" onClick={() => onEraseCopy(w)}>Apagar cópia</button>}
            {w.channel === "instagram" && isManager && onInstagramHealth && <button type="button" className="cx-btn" onClick={() => onInstagramHealth(w)}>Saúde</button>}
            {w.channel === "instagram" && isManager && onInstagramModeration && <button type="button" className="cx-btn" onClick={() => onInstagramModeration(w)}>Moderação</button>}
            {onEdit && <button type="button" className="cx-btn" onClick={() => onEdit(w)}>Opções avançadas</button>}
            {["CONNECTED", "PAIRING", "TIMEOUT"].includes(w.status) && <button type="button" className="cx-btn cx-btn--danger" disabled={busy} onClick={disconnect}>Desconectar</button>}
            <button type="button" className="cx-btn cx-btn--danger" disabled={busy} onClick={remove}>Excluir</button>
          </>
        )}
        <button type="button" className="cx-btn" onClick={onClose}>Fechar</button>
      </div>
    </Dialog>
  );
};

export default DetailDialog;
