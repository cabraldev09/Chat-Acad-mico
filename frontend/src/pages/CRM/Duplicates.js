import React, { useCallback, useContext, useEffect, useState } from "react";
import { Button, Paper, makeStyles } from "@material-ui/core";
import { useHistory, useLocation } from "react-router-dom";
import { ArrowLeft, Copy } from "lucide-react";
import { format, parseISO } from "date-fns";

import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import Title from "../../components/Title";
import { ErrorState } from "../../components/ui";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isManager } from "../../utils/access";
import { StagePill } from "./shared";
import MergeDialog from "./MergeDialog";

// Leads that look like the same person (the phone with or without the ninth digit, the e-mail, the CPF), grouped, each group with "Juntar".
// A request of a consultant arrives here with ?ids=1,2 and opens the join of those leads at once.
const useStyles = makeStyles((theme) => ({
  list: { flex: 1, overflowY: "auto", padding: theme.spacing(1), display: "grid", gap: 10, alignContent: "start", ...theme.scrollbarStyles },
  group: { padding: theme.spacing(1.5), display: "grid", gap: 8, borderRadius: 12 },
  head: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" },
  leads: { display: "grid", gap: 6, gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", [theme.breakpoints.down("xs")]: { gridTemplateColumns: "minmax(0,1fr)" } },
  lead: { border: "1px solid var(--line, rgba(148,163,184,.35))", borderRadius: 10, padding: "8px 10px", display: "grid", gap: 3, minWidth: 0, fontSize: 13 },
  name: { fontWeight: 700, overflowWrap: "anywhere" },
  muted: { color: "var(--text-2, #64748b)", overflowWrap: "anywhere" },
  empty: { padding: 40, textAlign: "center", color: "var(--text-2, #64748b)" },
}));

const Duplicates = () => {
  const classes = useStyles();
  const history = useHistory();
  const location = useLocation();
  const { user } = useContext(AuthContext);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [merging, setMerging] = useState(null);
  const load = useCallback(() => {
    setFailed(false);
    api.get("/leads/duplicates").then(({ data: d }) => setData(d)).catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);
  // a request to join two leads opens them right away
  useEffect(() => {
    const ids = (new URLSearchParams(location.search).get("ids") || "").split(",").map(Number).filter(Boolean).slice(0, 5);
    if (ids.length < 2) return;
    Promise.all(ids.map((id) => api.get(`/leads/${id}`).then((r) => r.data)))
      .then((leads) => setMerging(leads))
      .catch(toastError);
  }, [location.search]);

  if (!isManager(user)) {
    return <MainContainer><div className={classes.empty}>Só a gestão junta leads. Peça pela ficha do lead em "Vincular".</div></MainContainer>;
  }
  const groups = (data && data.groups) || [];
  return (
    <MainContainer>
      <MainHeader>
        <button type="button" onClick={() => (history.length > 1 ? history.goBack() : history.push("/crm"))} aria-label="Voltar" style={{ display: "inline-flex", alignItems: "center", gap: 6, border: 0, background: "transparent", color: "inherit", cursor: "pointer", fontFamily: "inherit", fontSize: 14, padding: "6px 8px 6px 0" }}><ArrowLeft size={18} />Voltar</button>
        <Title>Leads duplicados</Title>
      </MainHeader>
      <Paper variant="outlined" className={classes.list}>
        {failed ? <ErrorState title="Não foi possível carregar os duplicados" text="Confira a conexão e tente de novo." onRetry={load} compact /> : data === null ? (
          <div className={classes.empty}>Procurando leads repetidos...</div>
        ) : groups.length === 0 ? (
          <div className={classes.empty}>Nenhum lead repetido. Mesmo telefone, e-mail ou CPF em dois leads aparecem aqui.</div>
        ) : groups.map((g) => (
          <Paper key={g.map((l) => l.id).join("-")} variant="outlined" className={classes.group}>
            <div className={classes.head}>
              <Copy size={16} aria-hidden="true" />
              <b style={{ flex: 1, minWidth: 0 }}>{g.length} leads parecem a mesma pessoa</b>
              <Button size="small" variant="contained" color="primary" disableElevation onClick={() => setMerging(g.slice(0, 5))}>Juntar</Button>
            </div>
            <div className={classes.leads}>
              {g.map((l) => (
                <div key={l.id} className={classes.lead}>
                  <span className={classes.name}>{l.name} <span className={classes.muted}>#{l.id}</span></span>
                  <span className={classes.muted}>{[l.phone, l.email].filter(Boolean).join(" · ") || "Sem telefone e e-mail"}</span>
                  <span style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                    {l.stage ? <StagePill stage={l.stage} size="sm" /> : null}
                    <span className={classes.muted}>{l.owner || "Sem responsável"} · chegou {l.createdAt ? format(parseISO(l.createdAt), "dd/MM/yyyy") : ""}{l.enrolledAt ? " · matriculado" : ""}</span>
                  </span>
                </div>
              ))}
            </div>
          </Paper>
        ))}
      </Paper>
      <MergeDialog
        open={!!merging}
        leads={merging || []}
        onClose={() => { setMerging(null); if (location.search) history.replace("/crm/duplicados"); }}
        onDone={() => { setMerging(null); if (location.search) history.replace("/crm/duplicados"); load(); }}
      />
    </MainContainer>
  );
};

export default Duplicates;
