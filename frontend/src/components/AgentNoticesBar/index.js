import React, { useEffect, useState } from "react";
import { Megaphone } from "lucide-react";

import api from "../../services/api";

// The notices of Agentes de IA > Avisos gerais valid now for the polos of the person, in a slim bar on top of the inbox: the team knows
// what the AI is telling people. Asked again every 5 minutes; with none (or with an error) nothing shows.
const AgentNoticesBar = () => {
  const [notices, setNotices] = useState([]);
  useEffect(() => {
    let alive = true;
    const load = () => api.get("/agent-notices/active").then(({ data }) => { if (alive) setNotices(Array.isArray(data) ? data : []); }).catch(() => undefined);
    load();
    const timer = setInterval(load, 5 * 60000);
    return () => { alive = false; clearInterval(timer); };
  }, []);
  const now = Date.now();
  const valid = notices.filter((n) => !n.endsAt || new Date(n.endsAt).getTime() > now);
  if (!valid.length) return null;
  return (
    <div role="status" aria-label="Avisos da equipe" style={{ flex: "none", display: "flex", flexDirection: "column" }}>
      {valid.slice(0, 3).map((n) => (
        <div key={n.id} className="notice" data-tone="info" style={{ minHeight: 32, padding: "4px 12px", fontSize: 12.5 }}>
          <span className="notice-ico" aria-hidden="true"><Megaphone size={15} /></span>
          <span className="notice-text" title={n.text}>{n.text}</span>
        </div>
      ))}
    </div>
  );
};

export default AgentNoticesBar;
