import React, { useContext, useMemo, useState } from "react";
import { Redirect, useHistory, useLocation } from "react-router-dom";
import { toast } from "react-toastify";
import { Download } from "lucide-react";

import { AuthContext } from "../../context/Auth/AuthContext";
import { useCompany } from "../../context/Company/CompanyContext";
import useUiV2 from "../../hooks/useUiV2";
import { isStrictAdmin } from "../../utils/access";
import { downloadFile } from "../../utils/saveBlob";
import { useAnalytics } from "../../components/analytics/kit";
import { RangePicker, rangeDates, useCycle } from "../../components/peak/board";
import Atendimento from "./Atendimento";
import Atividades from "./Atividades";
import { t } from "./parts";
import "../../styles/painel-v2.css";

// T03, o painel (ESP-025, roteiro Shared/analise/especificacoes/telas/T03-dashboard.md), atrás da chave ui_v2_dashboard: duas abas,
// Atendimento e Atividades, com período e polo que mudam todos os blocos. Cada bloco tem o seu carregando, vazio e erro. Quem vê o quê
// decide o servidor (GET /painel/atendimento e /painel/atividades): o administrador tudo, a coordenação os seus polos, os demais o que é seu.
// A planilha é só do administrador. Com a chave desligada, a rota manda para a tela de sempre e nada aparece no menu.
const TABS = ["atendimento", "atividades"];

const PainelScreen = () => {
  const history = useHistory();
  const location = useLocation();
  const { user } = useContext(AuthContext);
  const cycle = useCycle();
  const query = new URLSearchParams(location.search);
  const tab = TABS.includes(query.get("aba")) ? query.get("aba") : "atendimento";
  const [period, setPeriod] = useState({ range: "week" });
  const [poloId, setPoloId] = useState("");
  const [exporting, setExporting] = useState(false);
  const wanted = rangeDates(period, cycle);
  const params = useMemo(() => ({ range: "custom", from: wanted.from, to: wanted.to, ...(poloId ? { poloId } : {}) }), [wanted.from, wanted.to, poloId]);
  const att = useAnalytics("/painel/atendimento", params, tab === "atendimento");
  const act = useAnalytics("/painel/atividades", params, tab === "atividades");
  const current = tab === "atendimento" ? att : act;
  const data = current.data;
  // the numbers on screen are of another period or polo while the new ones load: show the skeleton, never old numbers as new
  const stale = !data || !data.period || data.period.from !== params.from || data.period.to !== params.to || String(data.poloId || "") !== String(poloId || "");
  const state = { loading: current.loading && stale, error: !current.loading && current.error && stale ? current.error : null, retry: current.reload };
  const polos = (data && data.polos) || [];
  const scope = (data && data.scope) || (isStrictAdmin(user) ? "all" : "own");
  const admin = isStrictAdmin(user);

  const pickTab = (next) => {
    const q = new URLSearchParams(location.search);
    if (next === "atendimento") q.delete("aba"); else q.set("aba", next);
    history.replace({ pathname: location.pathname, search: q.toString() ? `?${q}` : "" });
  };
  const onTabKey = (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next = TABS[(TABS.indexOf(tab) + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length];
    pickTab(next);
    const el = document.getElementById(`pn-tab-${next}`);
    if (el) el.focus();
  };
  const exportSheet = async () => {
    setExporting(true);
    const ok = await downloadFile("/painel/exportar.csv", { ...params, aba: tab }, `painel-${tab}-${params.from}-${params.to}.csv`);
    setExporting(false);
    if (ok) toast.success(t("export.done"));
  };

  return (
    <div className="pn v2-screen">
      <header className="pn-head">
        <div style={{ minWidth: 0 }}>
          <h1 className="pn-title">{t("title")}</h1>
          <p className="pn-sub">{t(`sub.${scope}`)}</p>
        </div>
        <div className="pn-tools">
          <RangePicker value={period} onChange={setPeriod} cycle={cycle} />
          {polos.length > 0 && (
            <select className="pn-select" aria-label={t("polo.label")} value={poloId} onChange={(e) => { const v = e.target.value; setPoloId(v); }}>
              <option value="">{t("polo.all")}</option>
              {polos.map((p) => <option key={p.id} value={String(p.id)}>{p.name}</option>)}
            </select>
          )}
          {admin && (
            <button type="button" className="pn-btn" onClick={exportSheet} disabled={exporting}>
              <Download size={16} aria-hidden="true" />{exporting ? t("export.busy") : t("export.button")}
            </button>
          )}
        </div>
      </header>

      <div className="pn-tabs" role="tablist" aria-label={t("tabs.label")}>
        {TABS.map((k) => (
          <button key={k} id={`pn-tab-${k}`} type="button" role="tab" className="pn-tab" aria-selected={tab === k} aria-controls={`pn-panel-${k}`}
            tabIndex={tab === k ? 0 : -1} onClick={() => pickTab(k)} onKeyDown={onTabKey}>
            {t(`tabs.${k}`)}
          </button>
        ))}
      </div>

      <div id={`pn-panel-${tab}`} role="tabpanel" aria-labelledby={`pn-tab-${tab}`} className={current.loading && !stale ? "pn-busy" : undefined}>
        {tab === "atendimento" ? <Atendimento data={stale ? null : data} state={state} /> : <Atividades data={stale ? null : data} state={state} />}
      </div>
    </div>
  );
};

// the key decides; before the company is known (first visit, no copy in the browser) nothing is decided yet
const Painel = () => {
  const { loaded, company } = useCompany();
  const on = useUiV2("dashboard");
  if (on) return <PainelScreen />;
  if (!loaded && !(company && company.uiV2)) return null;
  return <Redirect to="/" />;
};

export default Painel;
