import React, { useEffect, useRef, useState } from "react";
import QRCode from "qrcode.react";

import api from "../../../services/api";
import openSocket from "../../../services/socket-io";
import toastError from "../../../errors/toastError";

// T02: o QR Code (ou o código de pareamento) dentro da própria janela do cadastro, sem abrir outra. O servidor leva de 10 a 60 segundos para
// abrir o WhatsApp; o QR chega pelo socket e, por garantia, a tela pergunta de novo a cada 3 s. Um QR vencido se renova sozinho; "Gerar outro"
// pede um novo sem fechar nada. Nada do QR vai para o console.
const QrInline = ({ whatsAppId, onConnected }) => {
  const [qr, setQr] = useState("");
  const [waited, setWaited] = useState(0);
  const [busy, setBusy] = useState(false);
  const [askPhone, setAskPhone] = useState(false);
  const [phone, setPhone] = useState("");
  const done = useRef(false);

  useEffect(() => {
    if (!whatsAppId) return undefined;
    done.current = false;
    setQr("");
    setWaited(0);
    const read = async () => {
      try {
        const { data } = await api.get(`/whatsapp/${whatsAppId}`);
        if (done.current) return;
        if (data.qrcode) setQr(data.qrcode);
        if (!data.qrcode && ["CONNECTED", "OPENING", "PAIRING"].includes(data.status)) { done.current = true; if (onConnected) onConnected(data); }
      } catch (err) { if (!done.current) toastError(err); }
    };
    read();
    const poll = setInterval(read, 3000);
    const tick = setInterval(() => setWaited((s) => s + 1), 1000);
    const socket = openSocket();
    socket.on("whatsappSession", (d) => {
      if (!d || d.action !== "update" || !d.session || d.session.id !== whatsAppId) return;
      if (d.session.qrcode) setQr(d.session.qrcode);
      if (d.session.qrcode === "" && !done.current) { done.current = true; if (onConnected) onConnected(d.session); }
    });
    return () => { done.current = true; clearInterval(poll); clearInterval(tick); socket.disconnect(); };
  }, [whatsAppId]); // eslint-disable-line react-hooks/exhaustive-deps

  const again = async (pairingPhone) => {
    setBusy(true);
    try {
      await api.put(`/whatsappsession/${whatsAppId}`, pairingPhone === undefined ? undefined : { pairingPhone });
      setQr(""); setWaited(0); setAskPhone(false);
    } catch (err) { toastError(err); }
    setBusy(false);
  };

  const isCode = qr.startsWith("code:");
  return (
    <div className="cx-qr" data-testid="cx-qr">
      {qr && isCode ? (
        <>
          <div role="img" aria-label={`Código de pareamento ${qr.slice(5)}`} style={{ fontSize: "var(--fs-xl)", fontWeight: "var(--fw-strong)", letterSpacing: "0.12em" }}>{qr.slice(5, 9)}-{qr.slice(9)}</div>
          <p className="cx-note">No celular: WhatsApp › Aparelhos conectados › Conectar um aparelho › <b>Conectar com número de telefone</b> e digite este código.</p>
          <button type="button" className="cx-btn" disabled={busy} onClick={() => again("")}>Prefiro ler o QR Code</button>
        </>
      ) : qr ? (
        <>
          <QRCode value={qr} size={224} />
          <p className="cx-note">No celular: WhatsApp › Aparelhos conectados › Conectar um aparelho. O código se renova sozinho a cada poucos segundos.</p>
          {!askPhone ? (
            <div className="cx-foot">
              <button type="button" className="cx-btn" disabled={busy} onClick={() => again()}>Gerar outro QR Code</button>
              <button type="button" className="cx-btn" onClick={() => setAskPhone(true)}>Conectar com código do telefone</button>
            </div>
          ) : (
            <div className="cx-field">
              <label htmlFor="cx-pair">Número do celular com DDD</label>
              <input id="cx-pair" inputMode="tel" placeholder="69 99999-9999" value={phone} onChange={(e) => { const v = e.target.value; setPhone(v); }} />
              <button type="button" className="cx-btn cx-btn--primary" disabled={busy || phone.replace(/\D/g, "").length < 10} onClick={() => again(phone)}>Gerar o código</button>
            </div>
          )}
        </>
      ) : (
        <>
          <p role="status">Gerando o QR Code… costuma levar de 10 a 60 segundos. Não feche esta janela.</p>
          {waited > 75 && (
            <>
              <p className="cx-note">Está demorando mais que o normal. O servidor pode estar com pouca memória.</p>
              <button type="button" className="cx-btn" disabled={busy} onClick={() => again()}>Tentar de novo</button>
            </>
          )}
        </>
      )}
    </div>
  );
};

export default QrInline;
