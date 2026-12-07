import React, { useCallback, useContext, useEffect, useState } from "react";
import Button from "@material-ui/core/Button";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { STATE_INFO, paymentState } from "../../pages/Billets/billetStatus";

// "Boleto do aluno" no painel da conversa (ESP-024, secretaria, 6a): só leitura. Aparece só para quem a administração marcou como secretaria
// dos boletos (a chave vem do servidor) e só quando a conversa é de um aluno do polo (o servidor responde 404 nos outros casos: nada aparece).
// Sem valor, sem PDF, sem link: só a situação do mês e o canal. O envio é o PR seguinte (canSend vem falso).
const REASONS = {
  polo_sem_numero_oficial: "O polo ainda não tem um número oficial escolhido para a secretaria.",
  conversa_em_outra_conexao: "Esta conversa não está no número oficial do polo.",
  numero_oficial_desconectado: "O número oficial do polo está desconectado.",
};

const fmtDay = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");
const monthLabel = (m) => (m && /^\d{4}-\d{2}/.test(m) ? `${m.slice(5, 7)}/${m.slice(0, 4)}` : "");

export default function BilletDeskPanel({ ticketId, className, labelClassName }) {
  const { user } = useContext(AuthContext);
  const allowed = !!(user && user.billetDesk);
  const [panel, setPanel] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setPanel(null);
    if (!allowed || !ticketId) return undefined;
    let alive = true;
    api.get(`/billets/desk/tickets/${ticketId}`).then(({ data }) => { if (alive) setPanel(data); }).catch(() => undefined);
    return () => { alive = false; };
  }, [allowed, ticketId]);

  const askTutor = useCallback(async () => {
    setBusy(true);
    try {
      const { data } = await api.post(`/billets/desk/tickets/${ticketId}/ask-tutor`);
      toast.success(data && data.created === false ? "O pedido de hoje já tinha sido enviado." : data && data.to === "coordenacao" ? "Pedido enviado à coordenação (o aluno não tem tutor)." : "Pedido enviado ao tutor.");
    } catch (e) { toastError(e); } finally { setBusy(false); }
  }, [ticketId]);

  if (!allowed || !panel) return null;
  const info = panel.slip ? STATE_INFO[paymentState({ situation: panel.slip.situation })] : null;
  const channel = panel.channel || {};
  return (
    <div className={className} data-testid="billet-desk-panel">
      <div className={labelClassName}>Boleto do aluno</div>
      {!panel.slip && <div style={{ fontSize: 13.5 }}>Sem boleto conferido para este aluno.</div>}
      {panel.slip && info && (
        <div style={{ fontSize: 13.5 }}>
          <div><strong>{info.label}</strong>{panel.slip.month ? ` · mês ${monthLabel(panel.slip.month)}` : ""}</div>
          {panel.slip.overdueSince && <div style={{ opacity: 0.8 }}>Venceu em {fmtDay(panel.slip.overdueSince)}</div>}
          {info.note && <div style={{ fontSize: 12.5, opacity: 0.75 }}>{info.note}</div>}
        </div>
      )}
      <div style={{ fontSize: 12.5, marginTop: 6, opacity: 0.85 }}>
        {channel.mode === "oficial" ? "Canal: número oficial do polo." : `Sem canal. ${REASONS[channel.reason] || ""}`}
      </div>
      {panel.canAskTutor && (
        <Button size="small" variant="outlined" color="primary" style={{ marginTop: 8 }} disabled={busy} onClick={askTutor}>Pedir ao tutor que envie</Button>
      )}
    </div>
  );
}
