import React, { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import {
  Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, TextField, Typography,
  makeStyles, useMediaQuery, useTheme,
} from "@material-ui/core";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { confirmDialog } from "../../components/ConfirmDialog";
import { appTz } from "../../utils/appTime";

const useStyles = makeStyles((theme) => ({
  hint: { fontSize: 12.5, color: theme.palette.text.secondary },
  title: { fontSize: 14, fontWeight: 700, margin: theme.spacing(2.5, 0, 1) },
  form: { display: "flex", flexDirection: "column", gap: theme.spacing(1.5) },
  row: { display: "flex", gap: theme.spacing(1.5), flexWrap: "wrap", "& > *": { flex: "1 1 180px", minWidth: 0 } },
  polos: { display: "flex", flexWrap: "wrap", columnGap: theme.spacing(1) },
  item: { display: "flex", alignItems: "flex-start", gap: theme.spacing(1.5), padding: theme.spacing(1.25, 0), borderBottom: theme.border ? theme.border.divider : `1px solid ${theme.palette.divider}` },
  text: { flex: 1, minWidth: 0, overflowWrap: "anywhere", fontSize: 14 },
  center: { display: "flex", flexDirection: "column", alignItems: "center", gap: theme.spacing(1), padding: theme.spacing(3, 0) },
}));

const DURATIONS = [2, 6, 12, 24, 48, 72];
const MAX = 500;

const fmt = (iso) => {
  try {
    return new Intl.DateTimeFormat("pt-BR", { timeZone: appTz(), day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  } catch (e) { return ""; }
};

// Agentes de IA > Avisos gerais: a fact of the moment the agents use when the person asks about it ("o sistema de provas está fora do ar
// até as 18h"), for some polos or all, for at most 72 hours. The administration writes for any polo; the coordination only for its own.
// The inbox shows the notices valid now in a slim bar.
const NoticesDialog = ({ open, onClose }) => {
  const classes = useStyles();
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down("xs"));
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [text, setText] = useState("");
  const [all, setAll] = useState(true);
  const [chosen, setChosen] = useState([]);
  const [hours, setHours] = useState(24);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    setData(null);
    api.get("/agent-notices").then(({ data: d }) => setData(d)).catch(() => setFailed(true));
  }, []);
  useEffect(() => { if (open) load(); }, [open, load]);

  const polos = (data && data.polos) || [];
  const canAll = !!(data && data.allPolos);
  const forAll = canAll && all;
  const ready = text.trim().length > 0 && text.length <= MAX && (forAll || chosen.length > 0);
  const nameOf = (id) => (polos.find((p) => p.id === id) || {}).name || `Polo ${id}`;
  const where = (n) => (n.poloIds && n.poloIds.length ? n.poloIds.map(nameOf).join(", ") : "Todos os polos");

  const publish = async () => {
    setBusy(true);
    try {
      const startsAt = new Date();
      const endsAt = new Date(startsAt.getTime() + hours * 3600000);
      await api.post("/agent-notices", { text: text.trim(), poloIds: forAll ? [] : chosen, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() });
      toast.success("Aviso publicado. Os agentes já usam quando a pessoa perguntar.");
      setText("");
      setChosen([]);
      load();
    } catch (e) { toastError(e); }
    setBusy(false);
  };

  const end = async (n) => {
    const ok = await confirmDialog({ title: "Encerrar este aviso agora?", message: "Os agentes deixam de usar o aviso e ele sai da Caixa.", confirmText: "Encerrar", tone: "danger" });
    if (!ok) return;
    try {
      await api.put(`/agent-notices/${n.id}/end`);
      toast.success("Aviso encerrado.");
      load();
    } catch (e) { toastError(e); }
  };

  const toggle = (id) => setChosen((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  const current = data ? data.notices.filter((n) => n.status !== "encerrado") : [];
  const past = data ? data.notices.filter((n) => n.status === "encerrado") : [];

  const item = (n) => (
    <div key={n.id} className={classes.item}>
      <div className={classes.text}>
        <div>{n.text}</div>
        <div className={classes.hint}>
          {where(n)} · {n.status === "agendado" ? `começa ${fmt(n.startsAt)}, ` : ""}{n.status === "encerrado" ? `terminou ${fmt(n.endsAt)}` : `até ${fmt(n.endsAt)}`}
        </div>
      </div>
      {n.status !== "encerrado" && n.canEnd && (
        <Button size="small" variant="outlined" onClick={() => end(n)} style={{ flex: "none" }}>Encerrar agora</Button>
      )}
    </div>
  );

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth fullScreen={phone} scroll="paper">
      <DialogTitle>Avisos gerais</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="textSecondary" gutterBottom>
          Um aviso do momento para os agentes de IA, por até 72 horas. O agente usa quando a pessoa perguntar sobre o assunto e não manda o aviso sem motivo. A Caixa mostra os avisos valendo para a equipe dos polos escolhidos.
        </Typography>

        {!data && !failed && <div className={classes.center}><CircularProgress size={22} aria-label="Carregando avisos" /></div>}
        {failed && (
          <div className={classes.center}>
            <div>Não foi possível carregar os avisos.</div>
            <Button size="small" variant="outlined" onClick={load}>Tentar de novo</Button>
          </div>
        )}

        {data && (
          <>
            <div className={classes.form}>
              <TextField
                id="agent-notice-text"
                label="Aviso para os agentes"
                variant="outlined"
                multiline
                minRows={2}
                value={text}
                onChange={(e) => setText(e.target.value.slice(0, MAX))}
                helperText={`${text.length}/${MAX}. Exemplo: o sistema de provas está fora do ar até as 18h; as provas de hoje passam para amanhã.`}
                inputProps={{ maxLength: MAX }}
              />
              <div className={classes.row}>
                <TextField id="agent-notice-hours" select label="Vale por" variant="outlined" size="small" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
                  {DURATIONS.map((h) => <MenuItem key={h} value={h}>{h} horas, a partir de agora</MenuItem>)}
                </TextField>
              </div>
              <div>
                {canAll && (
                  <FormControlLabel control={<Checkbox color="primary" checked={all} onChange={(e) => setAll(e.target.checked)} />} label="Todos os polos" />
                )}
                {!forAll && (
                  <div className={classes.polos}>
                    {polos.length === 0 && <div className={classes.hint}>Nenhum polo disponível para você.</div>}
                    {polos.map((p) => (
                      <FormControlLabel key={p.id} control={<Checkbox color="primary" checked={chosen.includes(p.id)} onChange={() => toggle(p.id)} />} label={p.name} />
                    ))}
                  </div>
                )}
              </div>
              <div>
                <Button variant="contained" color="primary" disableElevation disabled={!ready || busy} onClick={publish}>Publicar aviso</Button>
              </div>
            </div>

            {data.notices.length === 0 && <div className={classes.hint} style={{ marginTop: 16 }}>Nenhum aviso ainda.</div>}
            {current.length > 0 && <><div className={classes.title}>Valendo agora</div>{current.map(item)}</>}
            {past.length > 0 && <><div className={classes.title}>Encerrados</div>{past.map(item)}</>}
          </>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Fechar</Button>
      </DialogActions>
    </Dialog>
  );
};

export default NoticesDialog;
