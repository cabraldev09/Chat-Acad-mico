import React, { useEffect, useState } from "react";
import { Checkbox, FormControlLabel, MenuItem, TextField, makeStyles } from "@material-ui/core";

import api from "../../services/api";

// The comment automation of a post: when the post goes out, the "Comentário em post" trigger is created for it (the same trigger of
// Chatbot e fluxos > Gatilhos): it answers the comments with the chosen words in public, sends one private message and, when the person
// answers, starts the chosen flow.
const useStyles = makeStyles(() => ({
  box: { border: "1px solid var(--line, rgba(148,163,184,.35))", borderRadius: 12, padding: "8px 12px 12px", display: "grid", gap: 12 },
  hint: { fontSize: 12.5, color: "var(--text-2, #64748b)" },
}));

export const emptyAutomation = () => ({ enabled: true, keywords: "", publicReplies: "", dmText: "", flowId: "" });

// what goes to the server: null when off
export const automationPayload = (a) => (a && a.enabled !== false
  ? { enabled: true, keywords: a.keywords || "", publicReplies: a.publicReplies || "", dmText: a.dmText || "", flowId: a.flowId || null }
  : null);

const PostAutomation = ({ value, onChange, kind, open }) => {
  const classes = useStyles();
  const [flows, setFlows] = useState([]);
  const on = !!value;
  useEffect(() => {
    if (!open || !on) return undefined;
    let alive = true;
    api.get("/flows").then(({ data }) => { if (alive) setFlows((Array.isArray(data) ? data : []).filter((f) => f.status === "published")); }).catch(() => {});
    return () => { alive = false; };
  }, [open, on]);

  if (kind === "story") return <div className={classes.hint}>Story não recebe comentários: a automação de comentários vale para imagem, carrossel e reels.</div>;
  const set = (patch) => onChange({ ...value, ...patch });
  return (
    <div className={classes.box}>
      <FormControlLabel
        control={<Checkbox color="primary" checked={on} onChange={(e) => onChange(e.target.checked ? emptyAutomation() : null)} inputProps={{ "aria-label": "Responder os comentários deste post" }} />}
        label="Responder os comentários deste post"
      />
      {on ? (
        <>
          <div className={classes.hint}>Liga sozinha quando o post sair. Depois, aparece em Chatbot e fluxos, na aba Gatilhos.</div>
          <TextField id="post-auto-keywords" variant="outlined" size="small" label="Palavras no comentário" value={value.keywords || ""} onChange={(e) => set({ keywords: e.target.value })} inputProps={{ maxLength: 300 }}
            helperText="Uma por linha ou separadas por vírgula. Vazio: qualquer comentário." />
          <TextField id="post-auto-public" variant="outlined" multiline minRows={2} label="Resposta pública no comentário" value={value.publicReplies || ""} onChange={(e) => set({ publicReplies: e.target.value })} inputProps={{ maxLength: 1000 }}
            helperText="Uma variação por linha; uma delas é sorteada a cada comentário." />
          <TextField id="post-auto-dm" variant="outlined" multiline minRows={2} label="Mensagem privada (direct)" value={value.dmText || ""} onChange={(e) => set({ dmText: e.target.value })} inputProps={{ maxLength: 1000 }}
            helperText="Enviada uma vez por comentário. A conversa segue quando a pessoa responder." />
          <TextField id="post-auto-flow" select variant="outlined" size="small" label="Fluxo quando a pessoa responder" value={value.flowId || ""} onChange={(e) => set({ flowId: e.target.value })}>
            <MenuItem value="">Nenhum (a equipe ou o agente responde)</MenuItem>
            {flows.map((f) => <MenuItem key={f.id} value={f.id}>{f.name}</MenuItem>)}
          </TextField>
        </>
      ) : null}
    </div>
  );
};

export default PostAutomation;
