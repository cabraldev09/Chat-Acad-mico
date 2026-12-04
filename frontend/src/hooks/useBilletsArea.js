import { useEffect, useState } from "react";

import api from "../services/api";
import openSocket from "../services/socket-io";
import { isManager } from "../utils/access";

// Boletos (ESP-021) no menu lateral: só quando a área está ligada (pelo plano da instalação ou salva, docs/PLANOS.md) e a pessoa a lê
// (administração, coordenação, aprovador); 404 ou 403 escondem. O tutor vê só o estado dos envios dos próprios alunos (2C).
// A checagem refaz na hora, sem recarregar: quando esta tela salva a chave ("billets:changed") e quando o servidor avisa os outros
// conectados (socket "billets", sem dado nenhum: cada um pergunta de novo com o próprio acesso).
export const BILLETS_CHANGED = "billets:changed";
export const notifyBilletsChanged = () => {
  try { window.dispatchEvent(new Event(BILLETS_CHANGED)); } catch (e) { /* navegador antigo */ }
};

export default function useBilletsArea(user) {
  const [on, setOn] = useState(false);
  const id = user && user.id;
  const role = user && user.role;
  const profile = user && user.profile;
  useEffect(() => {
    if (!id) { setOn(false); return undefined; }
    const tutor = role === "tutor";
    if (!tutor && !(isManager(user) || profile === "admin")) { setOn(false); return undefined; }
    let alive = true;
    let seq = 0;
    // só a última resposta vale (ligar e desligar rápido não deixa o menu no estado velho)
    const check = () => {
      seq += 1;
      const mine = seq;
      api.get(tutor ? "/billets/mine" : "/billets/area")
        .then(() => { if (alive && mine === seq) setOn(true); })
        .catch(() => { if (alive && mine === seq) setOn(false); });
    };
    check();
    window.addEventListener(BILLETS_CHANGED, check);
    const socket = openSocket();
    socket.on("billets", check);
    return () => {
      alive = false;
      window.removeEventListener(BILLETS_CHANGED, check);
      if (socket.off) socket.off("billets", check);
      socket.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, role, profile]);
  return on;
}
