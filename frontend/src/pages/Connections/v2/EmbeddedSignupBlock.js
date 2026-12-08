import React, { useState } from "react";

// O WhatsApp oficial em um clique, na tela nova de Conexões: nome da conexão, o PIN opcional e o botão "Entrar com o Facebook". A lógica fica em
// ../embeddedSignup.js (a mesma do formulário antigo).
const EmbeddedSignupBlock = ({ signup, name, onName, pin, onPin }) => {
  const [showPin, setShowPin] = useState(false);
  const busy = signup.state === "waiting" || signup.state === "saving";
  return (
    <>
      <div className="cx-field">
        <label htmlFor="cx-es-name">Nome da conexão</label>
        <input id="cx-es-name" value={name} onChange={(e) => { const v = e.target.value; onName(v); }} />
      </div>
      <div className="cx-field">
        <label htmlFor="cx-es-pin">Código PIN (opcional)</label>
        <div style={{ display: "flex", gap: "var(--sp-2)", alignItems: "stretch" }}>
          <input
            id="cx-es-pin"
            type={showPin ? "text" : "password"}
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={pin}
            onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 6); onPin(v); }}
            style={{ flex: 1, minWidth: 0 }}
          />
          <button type="button" className="cx-btn" aria-pressed={showPin} onClick={() => setShowPin((s) => !s)}>{showPin ? "Ocultar" : "Mostrar"}</button>
        </div>
        <small>Os 6 números da confirmação em duas etapas do WhatsApp. Com ele, o número já fica registrado na API oficial. Número novo: invente um e guarde.</small>
      </div>
      <button type="button" className="cx-btn cx-btn--primary" disabled={busy} onClick={() => signup.start({ name, pin })}>
        {signup.state === "saving" ? "Conectando…" : "Entrar com o Facebook"}
      </button>
      {signup.state === "waiting" && <p role="status" className="cx-note">Termine os passos na janela do Facebook. Esta tela continua aqui.</p>}
      {signup.state === "error" && signup.message && <div className="cx-result" data-ok="false" role="alert">{signup.message}</div>}
      <p className="cx-note">Na janela da Meta, escolha a empresa, a conta do WhatsApp Business e o número. Nada de copiar token.</p>
    </>
  );
};

export default EmbeddedSignupBlock;
