// The modules of the plan of this installation (backend helpers/Plan; /company/public gives `modules`: null = all). The menu hides the screens
// of a module that is not in the plan (its API answers 404 anyway). The core (conversations, CRM, contacts, statistics, settings) is always on.
const SCREENS = {
  campanhas: ["/campaigns", "/contact-lists"],
  boletos: ["/boletos"],
  afiliados: ["/afiliados"],
  tutoria: ["/alunos", "/ambientacao", "/meus-alunos", "/crm/retencao", "/grades", "/estatisticas/tutoria"],
  analises: ["/analise-academica", "/analise-curricular"],
};

export const moduleOfScreen = (path) => {
  const p = String(path || "");
  return Object.keys(SCREENS).find((m) => SCREENS[m].some((s) => p === s || p.startsWith(`${s}/`))) || null;
};

export const screenInPlan = (company, path) => {
  const list = company && Array.isArray(company.modules) ? company.modules : null;
  if (!list) return true;
  const m = moduleOfScreen(path);
  return !m || list.includes(m);
};
