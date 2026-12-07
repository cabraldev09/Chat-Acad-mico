import React, { useCallback, useEffect, useState } from "react";
import { Checkbox, CircularProgress, FormControlLabel, Switch, TextField, makeStyles } from "@material-ui/core";

import api from "../../services/api";
import { ErrorState } from "../../components/ui";
import { commercialLabel, consentLinks, emptyTiktokOptions, privacyChoices, tiktokProblem } from "./tiktok";

// What TikTok asks on the screen before a post (its rules for apps that publish): who posts (the nickname of the account), who can see
// (from the options of the account, nothing chosen beforehand), the interactions (off at first; the ones the account turned off cannot
// be turned on), the commercial content disclosure and the consent text. The data of the account is asked to TikTok when the form opens.
const useStyles = makeStyles(() => ({
  box: { display: "grid", gap: 10, border: "1px solid var(--line, rgba(148,163,184,.35))", borderRadius: 12, padding: 12, minWidth: 0 },
  who: { fontSize: 13.5, overflowWrap: "anywhere" },
  title: { fontSize: 13, fontWeight: 700, margin: 0 },
  hint: { fontSize: 12.5, color: "var(--text-2)", overflowWrap: "anywhere" },
  note: { fontSize: 12.5, background: "var(--note-warn-bg)", border: "1px solid var(--note-warn-line)", color: "var(--note-warn-text)", borderRadius: 10, padding: "8px 10px", overflowWrap: "anywhere" },
  problem: { fontSize: 12.5, background: "var(--note-bad-bg)", color: "var(--note-bad-text)", borderRadius: 10, padding: "8px 10px", overflowWrap: "anywhere" },
  checks: { display: "grid", gap: 0 },
  sub: { display: "grid", gap: 0, paddingLeft: 12 },
  loading: { display: "flex", alignItems: "center", gap: 8, fontSize: 13 },
}));

const TiktokOptions = ({ accountId, value, onChange, onProblem, videoUrl }) => {
  const classes = useStyles();
  const [creator, setCreator] = useState(null);
  const [state, setState] = useState("loading");
  const options = value || emptyTiktokOptions();
  const commercial = options.commercial || {};

  const load = useCallback(() => {
    if (!accountId) return undefined;
    let alive = true;
    setState("loading");
    setCreator(null);
    api.get(`/posts/tiktok/creator/${accountId}`)
      .then(({ data }) => { if (alive) { setCreator(data); setState("ready"); } })
      .catch(() => { if (alive) setState("error"); });
    return () => { alive = false; };
  }, [accountId]);
  useEffect(() => load(), [load]);

  const problem = tiktokProblem(options, state === "ready" ? creator : null);
  useEffect(() => { if (onProblem) onProblem(problem); }, [problem, onProblem]);

  const set = (patch) => onChange(patch);
  const setCommercial = (patch) => {
    const next = { ...commercial, ...patch };
    if (!next.on) { next.yourBrand = false; next.branded = false; }
    onChange({ commercial: next });
  };

  if (!accountId) return null;
  return (
    <div className={classes.box}>
      {/* the length of the video, read from the file itself (TikTok limits it per account) */}
      {videoUrl ? <video src={videoUrl} preload="metadata" muted hidden aria-hidden="true" onLoadedMetadata={(e) => { const d = Number(e.currentTarget.duration); if (Number.isFinite(d) && d > 0) set({ durationSec: Math.round(d * 10) / 10 }); }} /> : null}
      {state === "loading" && <div className={classes.loading}><CircularProgress size={16} /> Consultando a conta no TikTok...</div>}
      {state === "error" && <ErrorState compact title="Não foi possível consultar a conta no TikTok." text="Sem esses dados não dá para agendar. Tente de novo ou use Entrar de novo na conta." onRetry={load} />}
      {state === "ready" && creator && (
        <>
          <div className={classes.who}>Publicando como <strong>{creator.nickname}</strong>{creator.username ? ` (@${creator.username})` : ""}</div>
          {!creator.audited && (
            <div className={classes.note}>
              O app ainda não passou pela auditoria do TikTok: os vídeos saem como privados (Só eu), e só contas privadas no TikTok conseguem publicar.
              Depois da auditoria, a administração libera as outras opções.
            </div>
          )}
          <TextField select variant="outlined" size="small" id="tiktok-privacy" label="Quem pode ver" value={options.privacyLevel || ""} SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
            onChange={(e) => set({ privacyLevel: e.target.value })}>
            <option value="" disabled>Escolha</option>
            {privacyChoices(creator, { audited: creator.audited, branded: !!(commercial.on && commercial.branded) }).map((c) => (
              <option key={c.value} value={c.value} disabled={c.disabled}>{c.disabled ? `${c.label} (${c.reason.toLowerCase()})` : c.label}</option>
            ))}
          </TextField>

          <div className={classes.checks}>
            <FormControlLabel control={<Checkbox color="primary" checked={!!options.allowComment && !creator.commentDisabled} disabled={creator.commentDisabled} onChange={(e) => set({ allowComment: e.target.checked })} />}
              label={creator.commentDisabled ? "Permitir comentários (desligado na conta do TikTok)" : "Permitir comentários"} />
            <FormControlLabel control={<Checkbox color="primary" checked={!!options.allowDuet && !creator.duetDisabled} disabled={creator.duetDisabled} onChange={(e) => set({ allowDuet: e.target.checked })} />}
              label={creator.duetDisabled ? "Permitir dueto (desligado na conta do TikTok)" : "Permitir dueto"} />
            <FormControlLabel control={<Checkbox color="primary" checked={!!options.allowStitch && !creator.stitchDisabled} disabled={creator.stitchDisabled} onChange={(e) => set({ allowStitch: e.target.checked })} />}
              label={creator.stitchDisabled ? "Permitir costura (desligado na conta do TikTok)" : "Permitir costura"} />
          </div>
          {creator.maxDurationSec ? (
            <div className={classes.hint}>
              Esta conta aceita vídeos de até {creator.maxDurationSec} segundos{options.durationSec ? `; o escolhido tem ${Math.round(options.durationSec)} segundos` : ""}.
            </div>
          ) : null}

          <div>
            <FormControlLabel control={<Switch color="primary" checked={!!commercial.on} onChange={(e) => setCommercial({ on: e.target.checked })} />} label="Divulgar conteúdo comercial" />
            <div className={classes.hint}>Ligue se o vídeo promove você, o seu negócio, uma marca ou um produto.</div>
            {commercial.on && (
              <div className={classes.sub}>
                <FormControlLabel control={<Checkbox color="primary" checked={!!commercial.yourBrand} onChange={(e) => setCommercial({ yourBrand: e.target.checked })} />} label="Sua marca: você promove a si mesmo ou o seu negócio" />
                <FormControlLabel control={<Checkbox color="primary" checked={!!commercial.branded} onChange={(e) => setCommercial({ branded: e.target.checked })} />} label="Conteúdo de marca: você promove outra marca ou um terceiro" />
              </div>
            )}
            {commercialLabel(commercial) ? <div className={classes.hint}>{commercialLabel(commercial)}</div> : null}
          </div>

          <div className={classes.hint}>
            Ao publicar, você concorda com a{" "}
            {consentLinks(commercial).map((l, i, all) => (
              <React.Fragment key={l.href}>
                <a href={l.href} target="_blank" rel="noopener noreferrer">{l.label}</a>
                {i < all.length - 1 ? " e a " : ""}
              </React.Fragment>
            ))}
            {" "}do TikTok.
          </div>
        </>
      )}
      {state === "ready" && problem ? <div className={classes.problem} role="alert">{problem}</div> : null}
    </div>
  );
};

export default TiktokOptions;
