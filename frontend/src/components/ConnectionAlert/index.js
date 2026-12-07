import React, { useContext, useEffect, useState } from "react";
import { useHistory } from "react-router-dom";
import { PlugZap } from "lucide-react";

import { Notice } from "../Notices";

import { WhatsAppsContext } from "../../context/WhatsApp/WhatsAppsContext";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isManager } from "../../utils/access";

// A number that stays disconnected stops receiving messages: the alert says so, with how long it has been down, as soon
// as it is more than a blip (a reconnection takes a minute or two on its own).
const DOWN = { DISCONNECTED: 3, TIMEOUT: 3, qrcode: 15, PAIRING: 15, OPENING: 15 };
const WHAT = { DISCONNECTED: "está desconectada", TIMEOUT: "não responde", qrcode: "está esperando a leitura do QR Code", PAIRING: "está esperando o pareamento", OPENING: "está abrindo há muito tempo" };

// the QR Code was read and the conversations are coming (the server writes this note): not a number that fell. It only shows if the load
// takes far longer than the server's own limit (10 minutes, after which it opens the session again)
const LOADING_MIN = 30;
const loading = (w) => w.status === "OPENING" && String(w.statusNote || "").startsWith("QR Code lido");
const limitOf = (w) => (loading(w) ? LOADING_MIN : DOWN[w.status]);
const whatOf = (w) => (loading(w) ? "está carregando as conversas" : WHAT[w.status]);

const since = (min) => (min < 60 ? `${min} min` : min < 1440 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}` : `${Math.floor(min / 1440)} d`);

const ConnectionAlert = () => {
  const { whatsApps } = useContext(WhatsAppsContext);
  const { user } = useContext(AuthContext);
  const history = useHistory();
  const [now, setNow] = useState(Date.now());
  const [hidden, setHidden] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem("connAlertHidden") || "[]"); } catch (e) { return []; }
  });
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);

  // reconnecting is done on the Conexões screen, which only the management and the owner of the number can use
  const down = (whatsApps || [])
    .filter((w) => isManager(user) || (user && w.ownerId === user.id))
    .filter((w) => DOWN[w.status] !== undefined && w.statusSince)
    .map((w) => ({ w, minutes: Math.floor((now - new Date(w.statusSince).getTime()) / 60000), key: `${w.id}:${w.status}:${w.statusSince}` }))
    .filter((d) => d.minutes >= limitOf(d.w) && !hidden.includes(d.key));
  if (!down.length) return null;
  const first = down[0];
  const hide = () => {
    const next = [...hidden, ...down.map((d) => d.key)];
    setHidden(next);
    try { sessionStorage.setItem("connAlertHidden", JSON.stringify(next)); } catch (e) { /* the alert just comes back */ }
  };

  const single = first.w.status === "qrcode" || first.w.status === "PAIRING"
    ? "Abra Conexões e leia o QR Code com o celular (WhatsApp → Aparelhos conectados)."
    : loading(first.w)
      ? "O QR Code já foi lido; se não terminar, toque em Reconectar."
      : "O sistema tenta reabrir sozinho; se continuar, toque em Reconectar.";
  const title = down.length === 1
    ? `A conexão ${first.w.name} ${whatOf(first.w)} há ${since(first.minutes)}. ${single} Enquanto estiver assim, as mensagens desse número não chegam.`
    : `${down.length} conexões com problema: ${down.map((d) => `${d.w.name} (${since(d.minutes)})`).join(", ")}. Enquanto estiverem assim, as mensagens desses números não chegam.`;
  return (
    <Notice tone="warn" icon={PlugZap} title={title} action="Reconectar" onAction={() => history.push("/connections")} onClose={hide}>
      {down.length === 1
        ? <><b>{first.w.name}</b> {whatOf(first.w)} há {since(first.minutes)}. {single} As mensagens desse número não chegam enquanto isso.</>
        : <><b>{down.length} conexões</b> com problema: {down.map((d) => `${d.w.name} (${since(d.minutes)})`).join(", ")}. As mensagens desses números não chegam.</>}
    </Notice>
  );
};

export default ConnectionAlert;
