import React, { useContext, useEffect, useState } from "react";
import { useHistory } from "react-router-dom";
import { Bot } from "lucide-react";

import { Notice } from "../Notices";
import { AuthContext } from "../../context/Auth/AuthContext";
import api from "../../services/api";
import openSocket from "../../services/socket-io";
import { isManager, isStrictAdmin } from "../../utils/access";

// "IA fora do ar" (backend: AiServices/Outage.ts): no key, a refused key, no credit or the provider down. The administration and the
// coordination see it in red on every screen until the AI answers again; the conversations go to the team meanwhile. It comes from
// GET /ai-outage when the screen opens and live from the "aiOutage" event (and is asked again every 5 minutes, in case an event was missed).
const AiOutageBanner = () => {
  const { user } = useContext(AuthContext);
  const history = useHistory();
  const manager = isManager(user);
  const [state, setState] = useState(null);

  useEffect(() => {
    if (!manager) return undefined;
    let alive = true;
    const load = () => api.get("/ai-outage").then(({ data }) => { if (alive) setState(data || null); }).catch(() => undefined);
    load();
    const socket = openSocket();
    socket.on("aiOutage", (data) => { if (alive) setState(data && data.active ? data : { active: false }); });
    const timer = setInterval(load, 5 * 60000);
    return () => { alive = false; clearInterval(timer); socket.disconnect(); };
  }, [manager]);

  if (!manager || !state || !state.active) return null;
  const text = `A IA não está respondendo: ${state.reason || "erro no provedor de IA"}. As conversas estão indo para a equipe.`;
  // the key is a credential: only the administration opens it
  const admin = isStrictAdmin(user);
  return (
    <Notice tone="danger" icon={Bot} title={text} action={admin ? "Conferir a chave" : undefined} onAction={admin ? () => history.push("/ai-agents?abrir=chave") : undefined}>
      {text}
    </Notice>
  );
};

export default AiOutageBanner;
