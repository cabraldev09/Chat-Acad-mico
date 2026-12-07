import React, { useCallback, useContext, useEffect, useState } from "react";
import { Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, TextField, makeStyles } from "@material-ui/core";
import { AtSign, Eye, EyeOff, Image as ImageIcon, Lock, RefreshCw, Reply } from "lucide-react";
import { toast } from "react-toastify";

import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import MainHeaderButtonsWrapper from "../../components/MainHeaderButtonsWrapper";
import Title from "../../components/Title";
import api from "../../services/api";
import toastError from "../../errors/toastError";
import BrandLoader from "../../components/BrandLoader";
import { ErrorState } from "../../components/ui";
import { AuthContext } from "../../context/Auth/AuthContext";
import { isManager } from "../../utils/access";

// THE COMMENTS OF THE INSTAGRAM CONNECTIONS: the latest comments on the posts, answered in public (on the post) or in private (the private
// reply of the Instagram: one per comment, within 7 days). Backend: ChannelServices/InstagramCommentInbox.ts.
const useStyles = makeStyles((theme) => ({
  body: { padding: theme.spacing(0, 2, 3), overflowY: "auto", minWidth: 0 },
  intro: { color: theme.palette.text.secondary, fontSize: 14, maxWidth: 760, margin: "0 0 16px" },
  list: { display: "grid", gap: 10, maxWidth: 900 },
  card: { display: "grid", gridTemplateColumns: "56px minmax(0, 1fr)", gap: 12, border: theme.border ? theme.border.divider : `1px solid ${theme.palette.divider}`, borderRadius: 14, padding: 12, background: theme.palette.background.paper, minWidth: 0, [theme.breakpoints.down("xs")]: { gridTemplateColumns: "minmax(0, 1fr)" } },
  thumb: { width: 56, height: 56, borderRadius: 10, objectFit: "cover", background: theme.palette.action.hover, display: "grid", placeItems: "center", [theme.breakpoints.down("xs")]: { display: "none" } },
  head: { display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", fontWeight: 600, fontSize: 14 },
  when: { fontSize: 12.5, color: theme.palette.text.secondary, fontWeight: 400 },
  text: { fontSize: 14, marginTop: 4, overflowWrap: "anywhere", whiteSpace: "pre-wrap" },
  post: { fontSize: 12.5, color: theme.palette.text.secondary, marginTop: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  reply: { fontSize: 13, marginTop: 6, padding: "6px 10px", borderRadius: 10, background: theme.palette.action.hover, overflowWrap: "anywhere" },
  chips: { display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 },
  actions: { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10, "& button": { height: 34 } },
  center: { textAlign: "center", color: theme.palette.text.secondary, padding: theme.spacing(6, 2) },
  select: { minWidth: 220, maxWidth: "100%" },
}));

const when = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const REASON = { telefone: "telefone", cpf: "CPF", email: "e-mail", palavra: "palavra da lista", manual: "pela equipe" };

// what the private reply allows now, in plain words (exported for the tests)
export const privateHint = (c) => {
  if (c.privateState === "sent") return "A mensagem privada já foi enviada (o Instagram permite uma por comentário).";
  if (c.privateState === "expired") return "Passaram 7 dias: o Instagram não permite mais a mensagem privada.";
  return `Mensagem privada possível até ${when(c.privateUntil)}.`;
};

const ReplyDialog = ({ target, onClose, onSent }) => {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (target) setText(""); }, [target]);
  if (!target) return null;
  const { connectionId, comment, mode } = target;
  const send = async () => {
    setBusy(true);
    try {
      await api.post(`/channels/${connectionId}/instagram/comments/${comment.commentId}/reply`, { mode, text });
      toast.success(mode === "public" ? "Resposta publicada no post." : "Mensagem privada enviada. A conversa começa quando a pessoa responder.");
      onSent();
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{mode === "public" ? "Responder no post" : "Mensagem privada"}</DialogTitle>
      <DialogContent>
        <div style={{ fontSize: 13.5, opacity: 0.8, marginBottom: 8, overflowWrap: "anywhere" }}>{comment.username ? `@${comment.username}` : "Alguém"}: {comment.text}</div>
        <TextField id="ig-reply-text" autoFocus fullWidth multiline minRows={3} variant="outlined" margin="dense" label={mode === "public" ? "Resposta pública" : "Mensagem no direct"} value={text} inputProps={{ maxLength: 1000 }} InputLabelProps={{ shrink: true }} onChange={(e) => setText(e.target.value)}
          helperText={mode === "public" ? "Todo mundo que vê o post lê a resposta. Não escreva dados pessoais." : "Vai uma vez só. A conversa aparece em Conversas quando a pessoa responder."} />
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" onClick={send} disabled={busy || !text.trim()}>{mode === "public" ? "Publicar" : "Enviar"}</Button>
      </DialogActions>
    </Dialog>
  );
};

const InstagramComments = () => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const manager = isManager(user);
  const [connections, setConnections] = useState(null);
  const [connectionId, setConnectionId] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [target, setTarget] = useState(null);

  useEffect(() => {
    api.get("/instagram/comment-connections").then(({ data: list }) => {
      setConnections(list);
      const asked = Number(new URLSearchParams(window.location.search).get("conexao"));
      setConnectionId((list.find((c) => c.id === asked) || list[0] || {}).id || "");
    }).catch(() => { setConnections([]); setError(true); });
  }, []);

  const load = useCallback(() => {
    if (!connectionId) return;
    setData(null); setError(false);
    api.get(`/channels/${connectionId}/instagram/comments`).then(({ data: d }) => setData(d)).catch(() => setError(true));
  }, [connectionId]);
  useEffect(load, [load]);

  const visibility = async (c, hidden) => {
    try {
      await api.post(`/channels/${connectionId}/instagram/comments/${c.commentId}/visibility`, { hidden });
      toast.success(hidden ? "Comentário ocultado." : "Comentário visível de novo.");
      load();
    } catch (err) { toastError(err); }
  };

  const postOf = (id) => ((data && data.posts) || []).find((p) => p.id === id);

  return (
    <MainContainer>
      <MainHeader>
        <Title>Comentários do Instagram</Title>
        <MainHeaderButtonsWrapper>
          {connections && connections.length > 1 && (
            <TextField select size="small" variant="outlined" label="Conta" className={classes.select} value={connectionId} onChange={(e) => setConnectionId(e.target.value)} InputLabelProps={{ shrink: true }}>
              {connections.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
            </TextField>
          )}
          <Button variant="outlined" startIcon={<RefreshCw size={16} />} onClick={load} disabled={!connectionId} style={{ height: 40 }}>Atualizar</Button>
        </MainHeaderButtonsWrapper>
      </MainHeader>
      <div className={classes.body}>
        <p className={classes.intro}>Os últimos comentários nos posts. Responda no post ou chame a pessoa no direct: o Instagram permite uma mensagem privada por comentário, em até 7 dias.</p>
        {connections === null && <BrandLoader size={28} label="Carregando as contas" />}
        {connections && connections.length === 0 && !error && (
          <div className={classes.center}><AtSign size={32} style={{ opacity: 0.6 }} /><div style={{ fontWeight: 700, margin: "6px 0 2px" }}>Nenhuma conta do Instagram para você</div>A gestão conecta o Instagram em Conexões.</div>
        )}
        {error && (
          <ErrorState title="Não foi possível carregar os comentários." onRetry={load} />
        )}
        {connectionId && !data && !error && <BrandLoader size={28} label="Carregando os comentários" />}
        {data && data.comments.length === 0 && (
          <div className={classes.center}><div style={{ fontWeight: 700, marginBottom: 2 }}>Nenhum comentário ainda</div>Os comentários aparecem aqui assim que o Instagram avisa o sistema.</div>
        )}
        {data && data.postsError && <div className={classes.when} style={{ marginBottom: 8 }}>Não foi possível buscar os posts agora; os comentários aparecem sem a foto do post.</div>}
        <div className={classes.list}>
          {(data ? data.comments : []).map((c) => {
            const post = postOf(c.mediaId);
            return (
              <div key={c.id} className={classes.card}>
                {post && post.image ? <img className={classes.thumb} src={post.image} alt="" loading="lazy" /> : <span className={classes.thumb}><ImageIcon size={20} /></span>}
                <div style={{ minWidth: 0 }}>
                  <div className={classes.head}><span>{c.username ? `@${c.username}` : "Alguém"}</span><span className={classes.when}>{when(c.createdAt)}</span></div>
                  <div className={classes.text}>{c.text || "(sem texto)"}</div>
                  {post && <div className={classes.post}>No post: {post.caption || "sem legenda"}</div>}
                  {c.publicReply && <div className={classes.reply}>Resposta no post: {c.publicReply}</div>}
                  <div className={classes.chips}>
                    {c.hidden && <Chip size="small" icon={<EyeOff size={14} />} label={`Oculto: ${REASON[c.hiddenReason] || "moderação"}`} />}
                    {c.privateState === "sent" && <Chip size="small" color="primary" label="Mensagem privada enviada" />}
                  </div>
                  <div className={classes.when} style={{ marginTop: 6 }}>{privateHint(c)}</div>
                  <div className={classes.actions}>
                    <Button size="small" variant="outlined" color="primary" startIcon={<Reply size={15} />} onClick={() => setTarget({ connectionId, comment: c, mode: "public" })}>Responder no post</Button>
                    <Button size="small" variant="outlined" color="primary" startIcon={<Lock size={15} />} disabled={c.privateState !== "available"} onClick={() => setTarget({ connectionId, comment: c, mode: "private" })}>Mensagem privada</Button>
                    {manager && (c.hidden
                      ? <Button size="small" startIcon={<Eye size={15} />} onClick={() => visibility(c, false)}>Mostrar de novo</Button>
                      : <Button size="small" startIcon={<EyeOff size={15} />} onClick={() => visibility(c, true)}>Ocultar</Button>)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <ReplyDialog target={target} onClose={() => setTarget(null)} onSent={() => { setTarget(null); load(); }} />
    </MainContainer>
  );
};

export default InstagramComments;
