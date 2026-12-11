import React, { useContext, useEffect, useState } from "react";
import { useHistory } from "react-router-dom";
import { PlugZap } from "lucide-react";

import { Notice } from "../Notices";

import { WhatsAppsContext } from "../../context/WhatsApp/WhatsAppsContext";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isManager } from "../../utils/access";

// A number that stays disconnected stops receiving messages: the alert says so, with how long it has been down, as soon
// as it is more than a blip (a reconnection takes a minute or two on its own).
// The server reconnects by itself for about 20 minutes (waits that grow up to 5 min): asking for "Reconectar" before that is premature.
const DOWN = { DISCONNECTED: 10, TIMEOUT: 10, qrcode: 15, PAIRING: 15, OPENING: 20 };
const WHAT = { DISCONNECTED: "está desconectada", TIMEOUT: "não responde", qrcode: "está esperando a leitura do QR Code", PAIRING: "está esperando o pareamento", OPENING: "está abrindo há muito tempo" };

// the QR Code was read and the conversations are coming (the server writes this note): not a number that fell. It only shows if the load
// takes far longer than the server's own limit (10 minutes, after which it opens the session again)
const LOADING_MIN = 30;
const loading = (w) => ["OPENING", "qrcode", "PAIRING"].includes(w.status) && String(w.statusNote || "").startsWith("QR Code lido");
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
  // WHETHER to warn counts from since when the number is like this; WHAT the text says counts from the last attempt, when it came later
  // (a number still being tried must not be warned later because of it)
  const minutesFrom = (date) => Math.max(0, Math.floor((now - new Date(date).getTime()) / 60000));
  const tried = (w) => !!w.lastAttemptAt && new Date(w.lastAttemptAt).getTime() - new Date(w.statusSince).getTime() > 60000;
  const down = (whatsApps || [])
    .filter((w) => isManager(user) || (user && w.ownerId === user.id))
    // turned off by a person is not a failure
    .filter((w) => DOWN[w.status] !== undefined && w.statusSince && !(w.status === "DISCONNECTED" && w.disconnectedAt))
    .map((w) => ({
      w,
      // loading after the QR was read counts from the reading; everything else from since it is like this
      waited: minutesFrom(loading(w) && tried(w) ? w.lastAttemptAt : w.statusSince),
      minutes: minutesFrom(tried(w) ? w.lastAttemptAt : w.statusSince),
      key: `${w.id}:${w.status}:${w.statusSince}`
    }))
    .filter((d) => d.waited >= limitOf(d.w) && !hidden.includes(d.key));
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
      : "O sistema tenta reabrir sozinho (mantenha o celular ligado e com internet); se continuar, toque em Reconectar.";
  // "há 27 min" (since it is like this) or "(última tentativa há 2 min)"; loading after the QR was read always says since when it loads
  const lastOne = (d) => tried(d.w) && !loading(d.w);
  const howLong = (d) => (lastOne(d) ? `(última tentativa há ${since(d.minutes)})` : `há ${since(d.minutes)}`);
  const each = down.map((d) => `${d.w.name} (${lastOne(d) ? "última tentativa há " : ""}${since(d.minutes)})`).join(", ");
  const title = down.length === 1
    ? `A conexão ${first.w.name} ${whatOf(first.w)} ${howLong(first)}. ${single} Enquanto estiver assim, as mensagens desse número não chegam.`
    : `${down.length} conexões com problema: ${each}. Enquanto estiverem assim, as mensagens desses números não chegam.`;
  return (
    <Notice tone="warn" icon={PlugZap} title={title} action="Reconectar" onAction={() => history.push("/connections")} onClose={hide}>
      {down.length === 1
        ? <><b>{first.w.name}</b> {whatOf(first.w)} {howLong(first)}. {single} As mensagens desse número não chegam enquanto isso.</>
        : <><b>{down.length} conexões</b> com problema: {each}. As mensagens desses números não chegam.</>}
    </Notice>
  );
};

export default ConnectionAlert;
