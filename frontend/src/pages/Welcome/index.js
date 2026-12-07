import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Link, Redirect } from "react-router-dom";
import { makeStyles } from "@material-ui/core";
import { ArrowRight, CheckCircle2, ChevronDown, ChevronRight, Circle, HelpCircle, Lightbulb } from "lucide-react";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { brandName, useCompany } from "../../context/Company/CompanyContext";
import useUiV2 from "../../hooks/useUiV2";
import { isManager, isStrictAdmin } from "../../utils/access";
import { EmptyState, ErrorState, Skeleton } from "../../components/ui";
import SiaaCodesNotice from "../../components/SiaaCodesNotice";
import { STEPS } from "../GettingStarted";
import { coreDone, coreSteps, guideFor, nextCore, otherSteps } from "./welcomeModel";

// Boas-vindas (ESP-025, T07, atrás da chave ui_v2_boasvindas; desligada, a tela de sempre "Comece aqui" aparece idêntica). A pessoa nova
// chega ao primeiro atendimento sem pedir ajuda: um progresso "N de 5", cinco passos recolhíveis (cada um com um botão que leva direto à ação),
// os outros passos depois, e um bloco de ajuda com o que é nosso (contato do suporte e dicas). Quem não é da gestão vê um guia curto do
// próprio trabalho. O progresso se atualiza sozinho quando a pessoa volta de resolver um passo.
const useStyles = makeStyles((theme) => ({
  page: { flex: 1, overflowY: "auto", padding: "var(--sp-4)", display: "grid", gap: "var(--sp-3)", alignContent: "start", maxWidth: 1080, width: "100%", margin: "0 auto", boxSizing: "border-box", [theme.breakpoints.down("xs")]: { padding: "var(--sp-3)" } },
  head: { display: "grid", gap: "var(--sp-2)", padding: "var(--sp-3) var(--sp-4)", minWidth: 0 },
  title: { margin: 0, fontSize: "var(--fs-xl)", fontWeight: "var(--fw-strong)", letterSpacing: "-0.02em", lineHeight: 1.15, overflowWrap: "anywhere" },
  sub: { margin: 0, fontSize: "var(--fs-sm)", color: "var(--text-2)" },
  progressTop: { display: "flex", justifyContent: "space-between", gap: "var(--sp-2)", flexWrap: "wrap", fontSize: "var(--fs-sm)", fontWeight: "var(--fw-strong)" },
  bar: { height: 8, borderRadius: 999, background: "var(--track)", overflow: "hidden" },
  fill: { height: "100%", borderRadius: 999, background: "var(--c-won)", transition: "width .4s ease" },
  cols: { display: "grid", gap: "var(--sp-3)", gridTemplateColumns: "minmax(0, 1fr) 320px", alignItems: "start", [theme.breakpoints.down("sm")]: { gridTemplateColumns: "minmax(0, 1fr)" } },
  list: { display: "grid", gap: "var(--sp-2)", minWidth: 0 },
  step: { padding: 0, minWidth: 0, overflow: "hidden" },
  stepHead: { display: "flex", alignItems: "center", gap: "var(--sp-2)", width: "100%", minHeight: "var(--touch-min)", padding: "var(--sp-2) var(--sp-3)", border: 0, background: "transparent", color: "inherit", font: "inherit", textAlign: "left", cursor: "pointer", minWidth: 0 },
  stepName: { flex: 1, minWidth: 0, fontSize: "var(--fs-md)", fontWeight: "var(--fw-strong)", overflowWrap: "anywhere" },
  struck: { textDecoration: "line-through", color: "var(--text-2)" },
  count: { flex: "none" },
  panel: { display: "grid", gap: "var(--sp-2)", padding: "0 var(--sp-3) var(--sp-3) calc(var(--sp-3) + 18px + var(--sp-2))", minWidth: 0 },
  text: { margin: 0, fontSize: "var(--fs-sm)", color: "var(--text-2)" },
  action: { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "var(--sp-1)", height: "var(--ctl-h)", width: "fit-content", maxWidth: "100%", padding: "0 var(--sp-3)", borderRadius: "var(--radius-ctl)", border: "1px solid var(--accent-line)", background: "var(--accent-soft)", color: "var(--text-1)", fontSize: "var(--fs-sm)", fontWeight: "var(--fw-strong)", textDecoration: "none", "&:hover": { background: "var(--accent-softer)" } },
  next: { flex: "none", fontSize: "var(--fs-xs)", fontWeight: "var(--fw-strong)", color: "var(--ink-info)" },
  groupTitle: { margin: "var(--sp-2) 0 0", fontSize: "var(--fs-sm)", fontWeight: "var(--fw-strong)", color: "var(--text-2)" },
  more: { display: "flex", alignItems: "center", gap: "var(--sp-2)", minHeight: "var(--touch-min)", width: "fit-content", padding: "0 var(--sp-3)", border: "1px solid var(--line-strong)", borderRadius: "var(--radius-ctl)", background: "var(--surface)", color: "inherit", font: "inherit", fontSize: "var(--fs-sm)", fontWeight: "var(--fw-strong)", cursor: "pointer" },
  row: { display: "flex", alignItems: "center", gap: "var(--sp-2)", flexWrap: "wrap", padding: "var(--sp-2) var(--sp-3)", minWidth: 0 },
  rowText: { flex: "1 1 220px", minWidth: 0 },
  aside: { display: "grid", gap: "var(--sp-3)", minWidth: 0 },
  box: { display: "grid", gap: "var(--sp-2)", padding: "var(--sp-3)", minWidth: 0 },
  boxTitle: { display: "flex", alignItems: "center", gap: "var(--sp-2)", margin: 0, fontSize: "var(--fs-md)", fontWeight: "var(--fw-strong)" },
  tips: { margin: 0, paddingLeft: "var(--sp-4)", display: "grid", gap: "var(--sp-1)", fontSize: "var(--fs-sm)", color: "var(--text-2)" },
  done: { display: "grid", gap: "var(--sp-2)", padding: "var(--sp-3) var(--sp-4)" },
  guideLink: { display: "grid", gap: 2, padding: "var(--sp-2) var(--sp-3)", borderRadius: "var(--radius-ctl)", border: "1px solid var(--line)", textDecoration: "none", color: "inherit", minHeight: "var(--touch-min)", "&:hover": { borderColor: "var(--accent-line)", background: "var(--accent-soft)" } },
}));

const unitText = (unit, count) => (unit ? `${count} ${count === 1 ? unit[0] : unit[1]}` : "Feito");

const StepIcon = ({ ok }) => (ok ? <CheckCircle2 size={18} aria-hidden="true" style={{ flex: "none", color: "var(--ink-won)" }} /> : <Circle size={18} aria-hidden="true" style={{ flex: "none", color: "var(--text-2)" }} />);

// one of the five steps: a row that opens to its text and the button that goes straight to the place where it is done
const Step = ({ step, def, open, onToggle, canOpen, isNext, classes }) => {
  const ok = !!step.ok;
  return (
    <div className="ui-card" data-step={step.key} data-done={ok ? "true" : "false"} style={{ minWidth: 0 }}>
      <button type="button" className={classes.stepHead} aria-expanded={open} aria-controls={`welcome-${step.key}`} onClick={onToggle}>
        <StepIcon ok={ok} />
        <span className={`${classes.stepName} ${ok ? classes.struck : ""}`}>{def.label}</span>
        {isNext && !ok && <span className={classes.next}>Próximo passo</span>}
        {ok && <span className={`v2-chip ${classes.count}`} data-tone="won">{unitText(def.unit, step.count)}</span>}
        {open ? <ChevronDown size={18} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />}
      </button>
      {open && (
        <div className={classes.panel} id={`welcome-${step.key}`}>
          <p className={classes.text}>{def.text}{!canOpen && !ok ? " Quem resolve é a administração." : ""}</p>
          {!ok && canOpen && <Link to={def.to} className={classes.action}>{def.button}<ArrowRight size={16} aria-hidden="true" /></Link>}
        </div>
      )}
    </div>
  );
};

const Welcome = () => {
  const classes = useStyles();
  const { user } = useContext(AuthContext);
  const { company } = useCompany();
  const manager = isManager(user);
  const admin = isStrictAdmin(user);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState({});
  const [showMore, setShowMore] = useState(false);

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!manager) return;
    if (!quiet) setFailed(false);
    try {
      const { data: d } = await api.get("/system/getting-started");
      setData(d);
      setFailed(false);
    } catch (err) { if (!quiet) { setFailed(true); toastError(err); } }
  }, [manager]);
  useEffect(() => { load(); }, [load]);
  // solved on another screen: the progress follows when the person comes back (no reload)
  useEffect(() => {
    if (!manager) return undefined;
    const back = () => { if (document.visibilityState === "visible") load({ quiet: true }); };
    window.addEventListener("focus", back);
    window.addEventListener("getting-started:changed", back);
    return () => { window.removeEventListener("focus", back); window.removeEventListener("getting-started:changed", back); };
  }, [manager, load]);

  const steps = useMemo(() => (data && data.steps ? data.steps.filter((s) => STEPS[s.key]) : []), [data]);
  const core = useMemo(() => coreSteps(steps), [steps]);
  const rest = useMemo(() => otherSteps(steps), [steps]);
  const done = coreDone(steps);
  const next = nextCore(steps);
  const percent = core.length ? Math.round((done / core.length) * 100) : 0;
  const guide = useMemo(() => (manager ? [] : guideFor(user, company)), [manager, user, company]);
  const isOpen = (key) => (key in open ? open[key] : key === next);
  const toggle = (key) => setOpen((cur) => ({ ...cur, [key]: !(key in cur ? cur[key] : key === next) }));
  const brand = brandName(company);

  const help = (
    <aside className={classes.aside} aria-label="Ajuda">
      <section className={`ui-card ${classes.box}`}>
        <h2 className={classes.boxTitle}><HelpCircle size={18} aria-hidden="true" />Precisa de ajuda?</h2>
        {company.supportEmail || company.supportPhone ? (
          <p className={classes.text}>
            Fale com o suporte{company.supportEmail ? <>: <a href={`mailto:${company.supportEmail}`}>{company.supportEmail}</a></> : null}{company.supportPhone ? <>{company.supportEmail ? " ou " : ": "}{company.supportPhone}</> : null}.
          </p>
        ) : (
          <p className={classes.text}>{admin ? "Cadastre o contato do suporte em Configurações, na aba Empresa, para a equipe saber a quem pedir ajuda." : "Fale com a administração da sua equipe."}</p>
        )}
      </section>
      <section className={`ui-card ${classes.box}`}>
        <h2 className={classes.boxTitle}><Lightbulb size={18} aria-hidden="true" />Dicas rápidas</h2>
        <ul className={classes.tips}>
          <li>Ctrl+K abre a busca de telas, de qualquer lugar.</li>
          <li>O sino mostra o que precisa de você agora.</li>
          <li>A aparência (clara ou escura) troca no alto da tela.</li>
        </ul>
      </section>
    </aside>
  );

  // not the management: a short guide of the own work (no call to the server: the route of the steps is for the management)
  if (!manager) {
    return (
      <div className={`v2-screen ${classes.page}`} data-testid="welcome-v2">
        <header className={`ui-card ${classes.head}`}>
          <h1 className={classes.title}>Boas-vindas à {brand}</h1>
          <p className={classes.sub}>O que fazer primeiro no seu trabalho.</p>
        </header>
        <div className={classes.cols}>
          <section className={classes.list} aria-label="Seu trabalho">
            {guide.length === 0 ? <EmptyState title="Ainda não há um guia para o seu perfil." text="Use o menu lateral para abrir as suas telas." /> : guide.map((g) => (
              <Link key={g.to} to={g.to} className={`ui-card ${classes.guideLink}`}>
                <span className={classes.stepName}>{g.label}</span>
                <span className={classes.text}>{g.text}</span>
              </Link>
            ))}
          </section>
          {help}
        </div>
      </div>
    );
  }

  if (failed && !data) return <div className={`v2-screen ${classes.page}`}><ErrorState title="Não foi possível carregar os primeiros passos." text="Nada foi alterado. Tente de novo." onRetry={() => load()} /></div>;
  if (!data) {
    return (
      <div className={`v2-screen ${classes.page}`} data-testid="welcome-loading" aria-busy="true">
        <Skeleton height={120} style={{ borderRadius: 12 }} />
        {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height={56} style={{ borderRadius: 12 }} />)}
      </div>
    );
  }

  const finished = core.length > 0 && done === core.length;
  return (
    <div className={`v2-screen ${classes.page}`} data-testid="welcome-v2">
      <header className={`ui-card ${classes.head}`}>
        <h1 className={classes.title}>Boas-vindas à {brand}</h1>
        <p className={classes.sub}>{finished ? "Os cinco primeiros passos estão feitos." : "Cinco passos para a primeira conversa chegar à equipe."}</p>
        <div className={classes.progressTop}><span data-testid="welcome-progress">{done} de {core.length}</span><span>{percent}%</span></div>
        <div className={classes.bar} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="Passos do começo feitos"><div className={classes.fill} style={{ width: `${percent}%` }} /></div>
      </header>

      <SiaaCodesNotice missing={data.siaaMissing} />

      <div className={classes.cols}>
        <div className={classes.list}>
          {finished && (
            <section className={`ui-card ${classes.done}`} aria-label="Tudo pronto">
              <h2 className={classes.boxTitle}>Tudo pronto para começar</h2>
              <p className={classes.text}>A empresa, os polos, a equipe, o canal e o agente de IA estão configurados. Abra as conversas para atender.</p>
              <Link to="/tickets" className={classes.action}>Abrir as conversas<ArrowRight size={16} aria-hidden="true" /></Link>
            </section>
          )}
          <section className={classes.list} aria-label="Primeiros passos">
            {core.map((s) => {
              const def = STEPS[s.key];
              return <Step key={s.key} step={s} def={def} open={isOpen(s.key)} onToggle={() => toggle(s.key)} canOpen={!def.adminOnly || admin} isNext={s.key === next} classes={classes} />;
            })}
          </section>
          {rest.length > 0 && (
            <>
              <h2 className={classes.groupTitle}>Depois</h2>
              <button type="button" className={classes.more} aria-expanded={showMore} aria-controls="welcome-rest" onClick={() => setShowMore((v) => !v)}>
                {showMore ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
                {showMore ? "Esconder os outros passos" : `Ver os outros ${rest.length} passos`}
              </button>
              {showMore && (
                <section className={classes.list} id="welcome-rest" aria-label="Outros passos">
                  {rest.map((s) => {
                    const def = STEPS[s.key];
                    const canOpen = !def.adminOnly || admin;
                    return (
                      <div key={s.key} className={`ui-card ${classes.row}`} data-step={s.key} data-done={s.ok ? "true" : "false"}>
                        <StepIcon ok={!!s.ok} />
                        <div className={classes.rowText}>
                          <div className={`${classes.stepName} ${s.ok ? classes.struck : ""}`}>{def.label}</div>
                          <p className={classes.text}>{def.text}</p>
                        </div>
                        {s.ok ? <span className="v2-chip" data-tone="won">{unitText(def.unit, s.count)}</span> : canOpen && <Link to={def.to} className={classes.action}>{def.button}<ArrowRight size={16} aria-hidden="true" /></Link>}
                      </div>
                    );
                  })}
                </section>
              )}
            </>
          )}
        </div>
        {help}
      </div>
    </div>
  );
};

// the address /boas-vindas (for every profile): with the key off it goes back to the home page, as if it did not exist
export const WelcomeRoute = () => (useUiV2("boasvindas") ? <Welcome /> : <Redirect to="/" />);

export default Welcome;
