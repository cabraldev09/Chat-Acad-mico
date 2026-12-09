import React, { useContext, useEffect, useRef } from "react";
import { useHistory, useLocation } from "react-router-dom";
import { Briefcase } from "lucide-react";

import { AuthContext } from "../../context/Auth/AuthContext";
import { isManager, isStrictAdmin } from "../../utils/access";
import useUiV2 from "../../hooks/useUiV2";
import SubNav from "../ui/SubNav";

// The statistics hub: one place with the two departments (Comercial and Tutoria). Each page of the hub shows this bar on top,
// so the manager moves between the commercial management, the reports and the tutoring numbers without going back to the menu.
// One area, one row of tabs: every statistics screen shows the same tabs on top, so the person moves between them as in a single
// screen (each tab keeps its own address, so a link opens the right one). The order goes from the overview to the details.
export const hubSections = (user) => {
  const manager = isManager(user);
  const tutor = !!user && ["tutor", "academico"].includes(user.role);
  const items = manager
    ? [
        { to: "/estatisticas", label: "Visão geral" },
        { to: "/estatisticas?aba=mais", label: "Mais relatórios" },
        { to: "/estatisticas?aba=consultores", label: "Consultores" },
        { to: "/estatisticas?aba=funil", label: "Funil" },
        { to: "/estatisticas?aba=polos", label: "Polos e metas" },
        { to: "/estatisticas?aba=treinamento", label: "Treinamento" },
        { to: "/estatisticas?aba=disparos", label: "Disparos" },
        { to: "/estatisticas/captacao", label: "Captação" },
        { to: "/reports", label: "Atendimento" },
        { to: "/estatisticas/tutoria", label: "Tutoria" },
        // the public sales page and its demonstration requests: the administration only
        ...(isStrictAdmin(user) ? [{ to: "/estatisticas/site", label: "Site" }] : []),
      ]
    : tutor
    ? [{ to: "/estatisticas/tutoria", label: "Minha tutoria" }]
    : [];
  return [{ dept: "Estatísticas", icon: Briefcase, items }];
};

// the panel of /estatisticas is the home of the hub (each one sees what they may see there); the tutor starts on the tutoring
export const hubHome = (user) => (user && ["tutor", "academico"].includes(user.role) ? "/estatisticas/tutoria" : isManager(user) ? "/estatisticas" : "/meu-desempenho");

// ---- ui_v2_stats (T06, ligada por padrão): Estatísticas num lugar só, com até 6 itens no alto. Cada item aparece só para quem já o vê
// hoje: a gestão (administração e coordenação) vê Visão geral, Comercial, Atendimento, Captação e Tutoria; Site, só a administração;
// tutor e acadêmico, só a Tutoria (um item só: a barra não aparece); o consultor tem o próprio lugar (Meu desempenho) e nenhum item.
// As abas de antes (?aba=consultores, funil, polos, treinamento, disparos) viraram seções do item Comercial; ?aba=mais, da Visão geral.
export const COMMERCIAL_ABAS = ["comercial", "consultores", "funil", "polos", "treinamento", "disparos"];
export const statsItems = (user) => {
  const manager = isManager(user);
  const tutor = !!user && ["tutor", "academico"].includes(user.role);
  return [
    manager && { key: "geral", label: "Visão geral", to: "/estatisticas" },
    manager && { key: "comercial", label: "Comercial", to: "/estatisticas?aba=comercial" },
    manager && { key: "atendimento", label: "Atendimento", to: "/reports" },
    manager && { key: "captacao", label: "Captação", to: "/estatisticas/captacao" },
    (manager || tutor) && { key: "tutoria", label: "Tutoria", to: "/estatisticas/tutoria" },
    isStrictAdmin(user) && { key: "site", label: "Site", to: "/estatisticas/site" },
  ].filter(Boolean);
};
// the item of an address (the old ones included)
export const statsItemOf = (pathname, search) => {
  const path = String(pathname || "").replace(/\/+$/, "");
  if (path === "/reports") return "atendimento";
  if (path === "/estatisticas/captacao") return "captacao";
  if (path === "/estatisticas/tutoria") return "tutoria";
  if (path === "/estatisticas/site") return "site";
  const aba = new URLSearchParams(search || "").get("aba");
  return COMMERCIAL_ABAS.includes(aba) ? "comercial" : "geral";
};

export const StatsNav = () => {
  const { user } = useContext(AuthContext);
  const history = useHistory();
  const { pathname, search } = useLocation();
  const items = statsItems(user);
  if (items.length < 2) return null;
  const here = statsItemOf(pathname, search);
  return <SubNav label="Estatísticas" items={items.map((i) => ({ key: i.key, label: i.label }))} value={here} onChange={(key) => history.push(items.find((i) => i.key === key).to)} />;
};

const StatsHubBar = () => {
  const v2 = useUiV2("stats");
  return v2 ? <StatsNav /> : <StatsHubBarClassic />;
};

const StatsHubBarClassic = () => {
  const { user } = useContext(AuthContext);
  const history = useHistory();
  const { pathname, search } = useLocation();
  // "?aba=geral" is the overview itself: the first tab stays marked whichever way the person got there
  const aba = new URLSearchParams(search).get("aba");
  const here = `${pathname}${aba && aba !== "geral" ? `?aba=${aba}` : ""}`;
  const sections = hubSections(user);
  const bar = useRef(null);
  // on the phone the bar slides: the current tab is brought into view
  useEffect(() => {
    const on = bar.current && bar.current.querySelector(".stats-hub__item.is-on");
    if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest", inline: "center" });
  }, [here]);
  if (sections.reduce((n, s) => n + s.items.length, 0) < 2) return null;
  return (
    <nav aria-label="Estatísticas" className="stats-hub" ref={bar}>
      {sections.map(({ dept, items }) => {
        const on = items.some((i) => here === i.to);
        return (
          <div key={dept} className={`stats-hub__dept${on ? " is-on" : ""}`}>
            {items.map((i) => (
              <button key={i.to} type="button" aria-current={here === i.to ? "page" : undefined} className={`stats-hub__item${here === i.to ? " is-on" : ""}`} onClick={() => history.push(i.to)}>{i.label}</button>
            ))}
          </div>
        );
      })}
    </nav>
  );
};

export default StatsHubBar;
