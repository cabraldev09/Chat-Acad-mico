import React, { Suspense, useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { Button, TextField, Typography, makeStyles } from "@material-ui/core";
import { FilePlus2, FileText, KanbanSquare, UserPlus } from "lucide-react";

import api from "../../services/api";
import { stagesIn } from "../../pages/CRM/pipelines";
import toastError from "../../errors/toastError";
import { ScoreRing, burst, useCrmOptions } from "../../pages/CRM/shared";
import { onColor, tint } from "../../utils/color";
import AiBrief from "../AiBrief";
import { lazyPage as lazy } from "../../utils/lazyPage";
import { putStage } from "../../pages/CRM/moveStage";

// the heavy CRM dialogs load only when someone opens them
const ProposalStudio = lazy(() => import("../../pages/CRM/ProposalStudio"));
const EnrollDialog = lazy(() => import("../../pages/CRM/EnrollDialog"));
const LeadDrawer = lazy(() => import("../../pages/CRM/LeadDrawer"));
const LostDialog = lazy(() => import("../../pages/CRM/LeadDrawer").then((m) => ({ default: m.LostDialog })));

const useStyles = makeStyles((theme) => ({
  root: { padding: theme.spacing(1.75), borderRadius: 12, border: theme.border.divider, background: theme.palette.cards.background, display: "grid", gap: theme.spacing(1.25) },
  top: { display: "flex", alignItems: "center", gap: 10 },
  title: { fontWeight: 600, fontSize: 14, flex: 1 },
  meta: { fontSize: 12.5, color: theme.palette.text.secondary },
  stages: { display: "flex", flexWrap: "wrap", gap: 6 },
  stage: {
    border: theme.border.divider, background: "transparent", color: "inherit", fontFamily: "inherit", fontSize: 12.5, fontWeight: 600, padding: "4px 11px", borderRadius: 999, cursor: "pointer",
    "&:hover": { background: theme.palette.action.hover }, "&[disabled]": { cursor: "default" },
  },
  stageOn: { background: theme.palette.primary.main, borderColor: theme.palette.primary.main, color: "#fff", "&:hover": { background: theme.palette.primary.main } },
  label: { fontSize: 12, fontWeight: 700, color: theme.palette.text.secondary },
  proposal: {
    display: "flex", alignItems: "center", gap: 8, width: "100%", border: theme.border.divider, borderRadius: 10, padding: "7px 10px", background: "transparent",
    color: "inherit", fontFamily: "inherit", fontSize: 13, textAlign: "left", cursor: "pointer", "&:hover": { background: theme.palette.action.hover },
  },
}));

// the full record opens beside the conversation (it does not take the person out of the chat)
const FichaSide = ({ leadId, onClose, onChanged }) => {
  const ctx = useCrmOptions();
  return <LeadDrawer side leadId={leadId} ctx={ctx} onClose={onClose} onChanged={onChanged} />;
};

const PROPOSAL_STATUS = { draft: "Rascunho", sent: "Enviada", viewed: "Visualizada", accepted: "Aceita" };

// CRM summary of the person you are talking to, shown in the chat contact panel. Everything the consultant does with
// a lead while chatting (move it along the funnel, mark it lost, enroll, generate and send a proposal) happens here.
const LeadCard = ({ contactId, attendantId }) => {
  const classes = useStyles();
  const [lead, setLead] = useState(undefined);
  const [stages, setStages] = useState([]);
  const [pipelines, setPipelines] = useState([]);
  const [options, setOptions] = useState({});
  const [proposals, setProposals] = useState([]);
  const [lostOpen, setLostOpen] = useState(false);
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [ficha, setFicha] = useState(false);
  const [studio, setStudio] = useState(null); // { id } | {}
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!contactId) return;
    api.get(`/leads/by-contact/${contactId}`).then(({ data }) => setLead(data || null)).catch(() => setLead(null));
  }, [contactId]);
  useEffect(() => {
    load();
    // only the columns of the lead's funnel (each funnel has its own)
    Promise.all([api.get("/lead-stages"), api.get("/crm/pipelines").catch(() => ({ data: [] }))])
      .then(([st, pl]) => { setStages(st.data || []); setPipelines(pl.data || []); }).catch(() => {});
    api.get("/crm/options").then(({ data }) => setOptions(data)).catch(() => {});
  }, [load]);

  const leadId = lead ? lead.id : null;
  const loadProposals = useCallback(() => {
    if (!leadId) return;
    api.get("/proposals", { params: { leadId } }).then(({ data }) => setProposals(data)).catch(() => {});
  }, [leadId]);
  useEffect(() => { loadProposals(); }, [loadProposals]);

  if (lead === undefined) return null;

  if (lead === null) {
    return (
      <div className={classes.root}>
        <Typography className={classes.title}>Este contato ainda não está no CRM</Typography>
        {/* a proposal for anyone of the conversation: the lead is made on the spot, with whoever generates it as responsible */}
        <Button size="small" variant="contained" color="primary" startIcon={<FilePlus2 size={16} />} disabled={busy}
          onClick={async () => {
            setBusy(true);
            // the studio opens on the lead just made (a reload here could read it back empty and close the studio); the copilot learns it now
            try { const { data } = await api.post(`/leads/from-contact/${contactId}`, {}); setLead(data); setStudio({}); window.dispatchEvent(new Event("copilotRefresh")); } catch (e) { toastError(e); }
            setBusy(false);
          }}>
          Gerar proposta
        </Button>
        <Button size="small" variant="outlined" startIcon={<UserPlus size={16} />} disabled={busy}
          onClick={async () => { try { const { data } = await api.post(`/leads/from-contact/${contactId}`, {}); setLead(data); toast.success("Lead criado"); window.dispatchEvent(new Event("copilotRefresh")); } catch (e) { toastError(e); } }}>
          Só criar o lead
        </Button>
      </div>
    );
  }

  const funnelStages = stagesIn(stages, pipelines, lead.pipelineId);
  const lost = funnelStages.find((s) => s.type === "lost");
  const move = async (stage, extra = {}, e) => { e && e.persist && e.persist();
    setBusy(true);
    try {
      const pos = e ? { x: e.clientX, y: e.clientY } : null;
      if (await putStage(lead.id, stage, extra)) {
        if (stage.type === "won" && pos) burst(pos.x, pos.y);
        toast.success(`Movido para “${stage.name}”`);
      }
      load();
    } catch (err) { toastError(err); }
    setBusy(false);
  };
  const pick = (stage, e) => {
    if (stage.id === lead.stageId) return;
    if (stage.type === "lost") setLostOpen(true);
    else if (stage.type === "won") setEnrollOpen(true); // enrollment confirms polo, tutor and fee first
    else move(stage, {}, e);
  };

  return (
    <div className={classes.root}>
      <div className={classes.top}>
        <Typography className={classes.title}>Lead no CRM</Typography>
        <ScoreRing value={lead.score} />
      </div>

      <AiBrief leadId={lead.id} compact />

      <div>
        <div className={classes.label} style={{ marginBottom: 6 }}>Etapa do funil</div>
        <div className={classes.stages}>
          {funnelStages.map((s) => (
            <button key={s.id} type="button" disabled={busy} className={classes.stage} onClick={(e) => pick(s, e)}
              style={s.id === lead.stageId ? { background: s.color, borderColor: s.color, color: onColor(s.color) } : { borderColor: tint(s.color, 0.55), background: tint(s.color, 0.1) }}
              title={s.id === lead.stageId ? "Etapa atual do lead" : `Mover para ${s.name}`}>{s.name}</button>
          ))}
        </div>
      </div>

      <div className={classes.meta}>
        {lead.course ? `${lead.course.name} · ` : ""}{lead.owner ? `Responsável: ${lead.owner.name}` : "Sem responsável"}
      </div>
      {lead.owner && attendantId && lead.owner.id !== attendantId && (
        <div className={classes.meta} style={{ fontWeight: 600 }}
          title="O cliente é da carteira de outro consultor: quando ele voltar a escrever, a conversa vai direto para esse consultor.">
          Cliente da carteira de {lead.owner.name}
        </div>
      )}

      <div>
        <div className={classes.label} style={{ marginBottom: 6 }}>Propostas</div>
        <div style={{ display: "grid", gap: 6 }}>
          {proposals.slice(0, 3).map((pr) => (
            <button key={pr.id} type="button" className={classes.proposal} onClick={() => setStudio({ id: pr.id })}>
              <FileText size={15} />
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>#{pr.id} · {pr.courseName || "Proposta"}{pr.entry && pr.entry.turma ? ` · ${pr.entry.turma}` : ""}</span>
              <span className={classes.meta}>{pr.status !== "draft" && pr.viewedAt ? "Visualizada" : PROPOSAL_STATUS[pr.status] || pr.status}</span>
            </button>
          ))}
        </div>
      </div>

      <Button size="small" variant="outlined" startIcon={<KanbanSquare size={16} />} onClick={() => setFicha(true)}>Abrir ficha completa</Button>
      <Button size="small" variant="contained" color="primary" startIcon={<FilePlus2 size={16} />} onClick={() => setStudio({})}>Gerar proposta</Button>

      <Suspense fallback={null}>
        {ficha && <FichaSide leadId={lead.id} onClose={() => { setFicha(false); load(); }} onChanged={load} />}
        {lostOpen && lost && (
          <LostDialog open reasons={options.lostReasons || []} onClose={() => setLostOpen(false)}
            onConfirm={(reason, note) => { setLostOpen(false); move(lost, { lostReason: reason, lostNote: note }); }} />
        )}
        {enrollOpen && <EnrollDialog open lead={lead} onClose={() => setEnrollOpen(false)} onDone={() => { setEnrollOpen(false); load(); }} />}
        {studio && (
          <ProposalStudio lead={lead} proposalId={studio.id} ctx={{ options }}
            onSaved={loadProposals} onClose={() => { setStudio(null); loadProposals(); load(); }} />
        )}
      </Suspense>
    </div>
  );
};

export default LeadCard;
