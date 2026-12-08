import React from "react";
import { MenuItem, TextField, Typography } from "@material-ui/core";

// ---------------------------------------------------------------- who answers the replies of a campaign
// Nobody (the team answers as usual), a bot (a published flow) or an AI agent with what it should do. The agent itself answers the
// conversations of the campaign, with its tools (the server, CampaignServices/ReplyAgent); a campaign saved before may still carry an
// internal flow in flowId, which the form does not show. The form only sends the agent and the instructions.
export const MAX_AI_INSTRUCTIONS = 600;

export const replyIn = (row) => ({
  mode: row.aiAgentId ? "agent" : row.flowId ? "flow" : "none",
  flowId: row.aiAgentId ? "" : row.flowId || "",
  aiAgentId: row.aiAgentId || "",
  aiInstructions: row.aiInstructions || "",
});

export const replyOut = (value) => {
  const v = value || { mode: "none" };
  if (v.mode === "agent") return { aiAgentId: v.aiAgentId || null, aiInstructions: v.aiInstructions || null };
  if (v.mode === "flow") return { flowId: v.flowId || null, aiAgentId: null, aiInstructions: null };
  return { flowId: null, aiAgentId: null, aiInstructions: null };
};

// an answer is chosen for the mode picked (a bot or an agent left empty would save as "nobody" without saying)
export const replyMissing = (value) => {
  const v = value || {};
  return (v.mode === "flow" && !v.flowId) || (v.mode === "agent" && !v.aiAgentId);
};

const field = { margin: "dense", variant: "outlined", fullWidth: true };

export const ReplyHandler = ({ value, setValue, bots, agents, objective }) => {
  const v = value || { mode: "none", flowId: "", aiAgentId: "", aiInstructions: "" };
  const set = (patch) => setValue({ ...v, ...patch });
  const instructions = v.aiInstructions || "";
  return (
    <div style={{ display: "grid", gap: 4 }}>
      <TextField {...field} select label="Quem atende as respostas" value={v.mode} onChange={(e) => set({ mode: e.target.value })}
        helperText="Vale para quem responder nos 7 dias seguintes ao envio.">
        <MenuItem value="none">Ninguém (a equipe responde)</MenuItem>
        <MenuItem value="flow">Um bot (fluxo)</MenuItem>
        <MenuItem value="agent">Um agente de IA</MenuItem>
      </TextField>
      {v.mode === "flow" && (
        <TextField {...field} select label="Bot" value={bots.some((b) => b.id === Number(v.flowId)) ? Number(v.flowId) : ""} onChange={(e) => set({ flowId: e.target.value })}
          error={!bots.length}
          helperText={bots.length ? "O bot faz as perguntas com botões e passa ao consultor. Os botões e as perguntas se editam em Chatbot e fluxos." : "Nenhum bot publicado. Publique um em Chatbot e fluxos."}>
          {bots.map((b) => (<MenuItem key={b.id} value={b.id}>{b.name}</MenuItem>))}
        </TextField>
      )}
      {v.mode === "agent" && (
        <>
          {agents === null ? (
            <Typography variant="body2" color="textSecondary" style={{ margin: "8px 0" }}>Carregando os agentes de IA...</Typography>
          ) : agents === false ? (
            <Typography variant="body2" color="error" style={{ margin: "8px 0" }}>Não foi possível carregar os agentes de IA. Feche e abra o formulário de novo.</Typography>
          ) : (
            <TextField {...field} select label="Agente de IA" value={agents.some((a) => a.id === Number(v.aiAgentId)) ? Number(v.aiAgentId) : ""} onChange={(e) => set({ aiAgentId: e.target.value })}
              error={!agents.length}
              helperText={agents.length ? "Ele responde com as ferramentas, a base de conhecimento e os limites dele, só nas conversas desta campanha." : "Nenhum agente de IA ativo. A gestão ativa um em Agentes de IA."}>
              {agents.map((a) => (<MenuItem key={a.id} value={a.id}>{a.name}</MenuItem>))}
            </TextField>
          )}
          <TextField {...field} multiline minRows={3} label="O que ele deve fazer" value={instructions}
            onChange={(e) => set({ aiInstructions: e.target.value.slice(0, MAX_AI_INSTRUCTIONS) })}
            inputProps={{ maxLength: MAX_AI_INSTRUCTIONS }}
            placeholder="Ex.: pergunte se a pessoa ainda quer estudar e qual curso; se quiser, explique a bolsa e chame o consultor."
            helperText={`${instructions.length} de ${MAX_AI_INSTRUCTIONS} caracteres. O agente nunca inventa valor, bolsa ou prazo.`} />
          <Typography variant="body2" color="textSecondary" style={{ overflowWrap: "anywhere" }}>
            Objetivo da campanha: {objective ? <b>{objective}</b> : "escreva no primeiro passo."}
          </Typography>
        </>
      )}
    </div>
  );
};

// another number by QR Code where the conversation continues: the person gets a notice on the sending number and the other one writes first
export const ReplyNumberPicker = ({ value, setValue, connections, sendingId }) => {
  const standard = connections.find((c) => c.isDefault);
  const sending = sendingId || (standard ? standard.id : null);
  const options = connections.filter((c) => c.channel === "whatsapp" && c.id !== sending);
  const current = options.some((c) => c.id === Number(value)) ? Number(value) : "";
  return (
    <div>
      <TextField {...field} select label="Atender as respostas em outro número (opcional)" value={current} onChange={(e) => setValue(e.target.value)}
        helperText={options.length ? "Quem responder recebe um aviso e a conversa continua pelo número escolhido." : "Nenhum outro número por QR Code disponível para você."}>
        <MenuItem value="">Não: as respostas ficam no número de envio</MenuItem>
        {options.map((c) => (<MenuItem key={c.id} value={c.id}>{c.name}{c.status !== "CONNECTED" ? " (desconectado agora)" : ""}</MenuItem>))}
      </TextField>
    </div>
  );
};
