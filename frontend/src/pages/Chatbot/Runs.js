import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Button, MenuItem, TextField } from "@material-ui/core";

import api from "../../services/api";

export const RUN_STATUS = { waiting: "Esperando a resposta", delayed: "Em espera", done: "Terminou", handoff: "Com a equipe" };
const COLOR = { waiting: "#0693E3", delayed: "#64748b", done: "#15803d", handoff: "#ea580c" };

const when = (d) => (d ? new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

// "Execuções": who went through the flow and where each one is now; a click shows on the drawing the block the run is waiting at
const Runs = ({ flowId, onFocus }) => {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    setData(null);
    api.get(`/flows/${flowId}/runs`, { params: { status: status || undefined, page } }).then(({ data: d }) => setData(d)).catch(() => setFailed(true));
  }, [flowId, status, page]);
  useEffect(() => { load(); }, [load]);

  return (
    <div style={{ padding: 12, display: "grid", gap: 8 }}>
      <TextField select size="small" variant="outlined" label="Situação" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} InputLabelProps={{ shrink: true }} SelectProps={{ displayEmpty: true }}>
        <MenuItem value="">Todas</MenuItem>
        {Object.entries(RUN_STATUS).map(([k, l]) => <MenuItem key={k} value={k}>{l}</MenuItem>)}
      </TextField>
      {failed && (
        <div role="alert" style={{ fontSize: 13.5 }}>
          Não foi possível carregar as execuções. <Button size="small" onClick={load}>Tentar de novo</Button>
        </div>
      )}
      {!failed && !data && <div role="status" style={{ fontSize: 13.5, opacity: 0.75 }}>Carregando execuções…</div>}
      {data && data.runs.length === 0 && <div role="status" style={{ fontSize: 13.5, opacity: 0.75 }}>{status ? "Nenhuma execução nesta situação." : "Ainda ninguém passou por este fluxo."}</div>}
      {data && data.runs.map((r) => (
        <div key={r.id} role={r.nodeId ? "button" : undefined} tabIndex={r.nodeId ? 0 : undefined} onClick={() => r.nodeId && onFocus(r.nodeId)} onKeyDown={(e) => { if (r.nodeId && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onFocus(r.nodeId); } }}
          style={{ border: "1px solid rgba(127,140,160,.3)", borderRadius: 12, padding: "8px 10px", cursor: r.nodeId ? "pointer" : "default", display: "grid", gap: 2, fontSize: 13, minWidth: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <b style={{ color: COLOR[r.status] }}>{RUN_STATUS[r.status] || r.status}</b>
            <span style={{ opacity: 0.7 }}>{when(r.startedAt)}</span>
          </div>
          {r.node && <span style={{ overflowWrap: "anywhere" }}>Em: {r.node}</span>}
          {r.resumeAt && <span style={{ opacity: 0.75 }}>Continua em {when(r.resumeAt)}</span>}
          {r.ticketId && <Link to={`/tickets/${r.ticketId}`} onClick={(e) => e.stopPropagation()} style={{ fontSize: 12.5 }}>Abrir o atendimento nº {r.ticketId}</Link>}
        </div>
      ))}
      {data && data.pages > 1 && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Button size="small" variant="outlined" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Anterior</Button>
          <span style={{ fontSize: 12.5 }}>Página {data.page} de {data.pages}</span>
          <Button size="small" variant="outlined" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Próxima</Button>
        </div>
      )}
      {data && data.count > 0 && <span style={{ fontSize: 12, opacity: 0.7 }}>{data.count} execução(ões) no total. As que esperam mostram o bloco onde estão: clique para vê-lo no quadro.</span>}
    </div>
  );
};

export default Runs;
