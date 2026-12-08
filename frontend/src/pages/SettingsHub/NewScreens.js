import React from "react";
import { Button, Paper, Switch, makeStyles } from "@material-ui/core";
import { toast } from "react-toastify";

import { confirmDialog } from "../../components/ConfirmDialog";
import { EmptyState, Skeleton } from "../../components/ui";
import { useCompany } from "../../context/Company/CompanyContext";
import { ON_BY_DEFAULT, previewSays, previewWith, setUiV2Preview, useUiV2Preview } from "../../hooks/useUiV2";
import { infoOf, screensOf, settingKeyOf } from "./uiScreens";

// Configurações > Sistema > Telas novas: o administrador liga e desliga cada tela nova para a equipe, ou a vê só neste navegador antes. Usa o
// PUT /settings/:chave de sempre (só o administrador do sistema; o servidor aceita só "true" ou "false"). Esta página não fica atrás de chave:
// é ela que liga as outras.
const useStyles = makeStyles((theme) => ({
  card: { borderRadius: 16, padding: theme.spacing(2.25), display: "grid", gap: theme.spacing(1.5), background: theme.palette.cards.background, minWidth: 0 },
  row: { display: "flex", gap: theme.spacing(2), alignItems: "center", flexWrap: "wrap", minWidth: 0 },
  text: { flex: "1 1 260px", minWidth: 0 },
  name: { fontWeight: 700, fontSize: 15, overflowWrap: "anywhere" },
  hint: { fontSize: 12.5, color: theme.palette.text.secondary },
  actions: { display: "flex", gap: theme.spacing(1.5), alignItems: "center", flexWrap: "wrap" },
  team: { display: "inline-flex", alignItems: "center", gap: 4, minHeight: 44, fontSize: 13.5, fontWeight: 600, margin: 0 },
  mine: { height: 40 },
  note: { fontSize: 13, color: theme.palette.text.secondary },
}));

const ARRIVES = "A mudança chega ao recarregar, em até 1 minuto.";

const NewScreens = ({ values, save }) => {
  const classes = useStyles();
  const { company, loaded, reload } = useCompany();
  const preview = useUiV2Preview();
  const screens = screensOf(company && company.uiV2);

  if (!values || !loaded) {
    return <div aria-busy="true" data-testid="screens-loading" style={{ display: "grid", gap: 12 }}>{[0, 1, 2].map((i) => <Skeleton key={i} height={88} style={{ borderRadius: 16 }} />)}</div>;
  }
  if (!screens.length) return <EmptyState title="Nenhuma tela nova para ligar." text="O servidor ainda não informa as telas novas. Atualize a página em alguns minutos." />;

  // a screen that is already the default (automações) is on until someone saves "false"
  const teamOn = (screen) => (ON_BY_DEFAULT.includes(screen) ? String(values[settingKeyOf(screen)] || "") !== "false" : String(values[settingKeyOf(screen)] || "") === "true");
  const change = async (screen, on) => {
    const { name } = infoOf(screen);
    if (on && !(await confirmDialog({ title: `Ligar para a equipe: ${name}?`, message: `Todo mundo passa a ver a tela nova. ${ARRIVES} Para voltar, é só desligar.`, confirmText: "Ligar para a equipe" }))) return;
    const saved = await save(settingKeyOf(screen), on ? "true" : "false");
    if (saved === false) return;
    // "the screen of always comes back" only when it really is off now: "Todas" keeps a screen on, and turning "Todas" off leaves on the ones switched on alone
    const stillOn = screen === "all" ? screens.some((other) => other !== "all" && teamOn(other)) : teamOn("all");
    if (!on && !stillOn) toast.info(`${name}: a tela de sempre volta ao recarregar, em até 1 minuto.`);
    if (reload) reload();
  };

  return (
    <>
      <div className={classes.note}>Ligue uma tela para toda a equipe ou veja primeiro só para você, neste navegador. {ARRIVES} Desligar volta a tela de sempre.</div>
      {screens.map((screen) => {
        const info = infoOf(screen);
        const mine = previewSays(preview, screen) === true;
        const byAll = screen !== "all" && teamOn("all");
        return (
          <Paper key={screen} variant="outlined" className={classes.card} data-screen={screen}>
            <div className={classes.row}>
              <div className={classes.text}>
                <div className={classes.name}>{info.name}</div>
                <div className={classes.hint}>{info.text}</div>
                {byAll && !teamOn(screen) && <div className={classes.hint}>Ligada para a equipe por “Todas as telas novas”.</div>}
              </div>
              <div className={classes.actions}>
                <label className={classes.team}>
                  <Switch color="primary" checked={teamOn(screen)} onChange={(e) => { const on = e.target.checked; change(screen, on); }} inputProps={{ "aria-label": `${info.name}: para a equipe` }} />
                  Para a equipe
                </label>
                <Button variant="outlined" className={classes.mine} aria-pressed={mine} color={mine ? "primary" : "default"} aria-label={`${info.name}: ${mine ? "parar de ver só para mim" : "ver só para mim"}`}
                  onClick={() => setUiV2Preview(previewWith(preview, screen, !mine, screens))}>
                  {mine ? "Vendo só para mim" : "Ver só para mim"}
                </Button>
              </div>
            </div>
          </Paper>
        );
      })}
      {preview && <div className={classes.actions}><Button className={classes.mine} onClick={() => setUiV2Preview("")}>Voltar a ver o que a equipe vê</Button></div>}
    </>
  );
};

export default NewScreens;
