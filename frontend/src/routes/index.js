import React, { Suspense, useEffect } from "react";
import { BrowserRouter, Redirect, Switch, useLocation } from "react-router-dom";
import { ToastContainer } from "react-toastify";
import ConfirmHost from "../components/ConfirmDialog";
import { isPublicHost } from "../pages/Site/config";

import LoggedInLayout from "../layout";
import Login from "../pages/Login/";
import ForgotPassword from "../pages/ForgotPassword/";
import ResetPassword from "../pages/ResetPassword/";
import { AuthProvider } from "../context/Auth/AuthContext";
import { CompanyProvider } from "../context/Company/CompanyContext";
import { WhatsAppsProvider } from "../context/WhatsApp/WhatsAppsContext";
import { ThemeProvider } from "../context/DarkMode";
import BackdropLoading from "../components/BackdropLoading";
import PageErrorBoundary from "../components/PageErrorBoundary";
import { lazyPage as lazy, prefetchPages } from "../utils/lazyPage";
import PageLoading from "../components/PageLoading";
import Route from "./Route";
import Home from "./Home";

import toSettings from "./toSettings";

const ToUsers = toSettings("usuarios");
const ToPolos = toSettings("polos");
const ToQueues = toSettings("filas");
const ToTags = toSettings("etiquetas");
const ToIntegrations = toSettings("integracoes");
const ToCrmLists = toSettings("etapas");

// every page is its own file: the first screen downloads only what it shows
const Grades = lazy(() => import("../pages/Grades"));
const CurricularAnalysis = lazy(() => import("../pages/CurricularAnalysis"));
const AcademicAnalysis = lazy(() => import("../pages/AcademicAnalysis"));
const Students = lazy(() => import("../pages/Students"));
// the student portal has its own login and no menu of the team
const PortalHome = lazy(() => import("../pages/Portal"));
const PortalLogin = lazy(() => import("../pages/Portal").then((m) => ({ default: m.PortalLogin })));
const PortalActivate = lazy(() => import("../pages/Portal").then((m) => ({ default: m.PortalActivate })));
const NotFound = lazy(() => import("../pages/NotFound/"));
const Tickets = lazy(() => import("../pages/Tickets/"));
const Setup = lazy(() => import("../pages/Setup"));
const GettingStarted = lazy(() => import("../pages/GettingStarted/Entry"));
const WelcomeRoute = lazy(() => import("../pages/Welcome").then((m) => ({ default: m.WelcomeRoute })));
const Connections = lazy(() => import("../pages/Connections/"));
const Onboarding = lazy(() => import("../pages/Onboarding"));
const Tutoria = lazy(() => import("../pages/Tutoria"));
const Contacts = lazy(() => import("../pages/Contacts/"));
const QuickAnswers = lazy(() => import("../pages/QuickAnswers/"));
const Schedules = lazy(() => import("../pages/Schedules/"));
const Campaigns = lazy(() => import("../pages/Campaigns/"));
const Posts = lazy(() => import("../pages/Posts/"));
const Chatbot = lazy(() => import("../pages/Chatbot/"));
const FlowBuilder = lazy(() => import("../pages/Chatbot/FlowBuilder"));
const AiAgents = lazy(() => import("../pages/AiAgents/"));
const AiAgentCentral = lazy(() => import("../pages/AiAgents/Central"));
const AiAgentStudio = lazy(() => import("../pages/AiAgents/AgentStudio"));
const Reports = lazy(() => import("../pages/Reports/"));
const Statistics = lazy(() => import("../pages/Statistics/"));
const TutoriaStats = lazy(() => import("../pages/Statistics/TutoriaStats"));
const SiteStats = lazy(() => import("../pages/Statistics/SiteStats"));
const MyPerformance = lazy(() => import("../pages/MyPerformance/"));
const Painel = lazy(() => import("../pages/Painel/"));
const Enrollments = lazy(() => import("../pages/Enrollments/"));
const CourseMaterials = lazy(() => import("../pages/CourseMaterials/"));
const CrmBoard = lazy(() => import("../pages/CRM/Board"));
const CrmPanel = lazy(() => import("../pages/CRM/Panel"));
const CrmResults = lazy(() => import("../pages/CRM/Results"));
const CrmTasks = lazy(() => import("../pages/CRM/Tasks"));
const CrmAutomations = lazy(() => import("../pages/CRM/Automations"));
const CrmDuplicates = lazy(() => import("../pages/CRM/Duplicates"));
const CrmDiagnosis = lazy(() => import("../pages/CRM/Diagnosis"));
const CrmProposals = lazy(() => import("../pages/CRM/Proposals"));
const CrmCommissions = lazy(() => import("../pages/CRM/Commissions"));
const Billets = lazy(() => import("../pages/Billets"));
const Revenda = lazy(() => import("../pages/Revenda"));
const Prospect = lazy(() => import("../pages/Prospect"));
const InstagramComments = lazy(() => import("../pages/InstagramComments"));
const Goals = lazy(() => import("../pages/Goals"));
const PoloGoals = lazy(() => import("../pages/PoloGoals"));
const Retention = lazy(() => import("../pages/Retention"));
const CoursePage = lazy(() => import("../pages/CoursePage"));
const Aproveitamento = lazy(() => import("../pages/Aproveitamento"));
const SettingsHub = lazy(() => import("../pages/SettingsHub"));
const Affiliates = lazy(() => import("../pages/Affiliates"));
const AffiliatePortal = lazy(() => import("../pages/AffiliatePortal"));
// Switch only looks at direct <Route> children, so the Suspense lives inside the page component
const AffiliatePortalPage = (props) => (
  <PageErrorBoundary>
    <Suspense fallback={<BackdropLoading />}>
      <AffiliatePortal {...props} />
    </Suspense>
  </PageErrorBoundary>
);

const inPage = (Page) => (props) => (
  <PageErrorBoundary>
    <Suspense fallback={<BackdropLoading />}>
      <Page {...props} />
    </Suspense>
  </PageErrorBoundary>
);
const PortalLoginPage = inPage(PortalLogin);
const CoursePageRoute = inPage(CoursePage);
const AproveitamentoRoute = inPage(Aproveitamento);
// the capture page and the links page of a polo (no login)
const PoloCaptureRoute = inPage(lazy(() => import("../pages/PoloPages/Capture")));
const PoloLinksRoute = inPage(lazy(() => import("../pages/PoloPages/Links")));
// the public site of the product (landing, privacy, terms, data deletion): no login, its own look
import { isSiteHost } from "../pages/Site/config";
const SitePrivacyLazy = lazy(() => import("../pages/Site/Legal").then((m) => ({ default: m.Privacy })));
const SiteTermsLazy = lazy(() => import("../pages/Site/Legal").then((m) => ({ default: m.Terms })));
const SiteDeletionLazy = lazy(() => import("../pages/Site/Legal").then((m) => ({ default: m.DataDeletion })));
// /site, /site/planos and /site/<subject> are one component (pages/Site/Landing.js SitePages): going from one page of the site to another
// keeps it mounted, so the page changes at once, inside the transition, never through the loading screen
const SitePages = inPage(lazy(() => import("../pages/Site/Landing").then((m) => ({ default: m.SitePages }))));
const onSiteHost = () => typeof window !== "undefined" && isSiteHost(window.location.hostname);
const SitePrivacy = inPage(SitePrivacyLazy);
const SiteTerms = inPage(SiteTermsLazy);
const SiteDeletion = inPage(SiteDeletionLazy);
const PortalActivatePage = inPage(PortalActivate);
// the enrollment form the lead fills in by a personal link (no login)
const EnrollmentFormPage = inPage(lazy(() => import("../pages/EnrollmentForm")));
const PortalHomePage = inPage(PortalHome);
// the consent page of "Conectar um assistente de IA" (OAuth of the MCP server): without the side menu; the page itself asks for the login
const ConnectAssistantPage = inPage(lazy(() => import("../pages/ConnectAssistant")));

// every address gets its own boundary state: an error on one screen never shows on the next
const Guarded = ({ children }) => {
  const { pathname } = useLocation();
  return <PageErrorBoundary resetKey={pathname}>{children}</PageErrorBoundary>;
};

// after the first paint the conversations come first, then every other page of a logged-in person is fetched in the background
// (one at a time, while the browser is idle), so moving between screens never shows a loading screen
const warmUp = () => {
  const go = () => {
    import("../pages/Tickets/");
    let logged = false;
    try { logged = !!localStorage.getItem("token"); } catch (e) { logged = false; }
    if (logged) prefetchPages();
  };
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(go, { timeout: 4000 });
  else setTimeout(go, 2000);
};

const Routes = () => {
  useEffect(() => { warmUp(); }, []);
  return (
    <BrowserRouter>
      <CompanyProvider>
      <AuthProvider>
        <ThemeProvider>
          <Switch>
            {/* on the public address (ingressa.site) the home is the public site; the system lives on app.ingressa.site */}
            {isPublicHost() ? <Route exact path="/" component={SitePages} publicPage /> : null}
            <Route exact path="/login" component={Login} />
            <Route exact path="/esqueci-a-senha" component={ForgotPassword} publicPage />
            <Route exact path="/redefinir-senha/:token" component={ResetPassword} publicPage />
            <Route exact path="/afiliado/:token" component={AffiliatePortalPage} publicPage />
            <Route exact path="/curso/:slug" component={CoursePageRoute} publicPage />
            <Route exact path="/aproveitamento" component={AproveitamentoRoute} publicPage />
            <Route exact path="/p/:slug" component={PoloCaptureRoute} publicPage />
            <Route exact path="/l/:slug" component={PoloLinksRoute} publicPage />
            {onSiteHost() && <Route exact path="/" component={SitePages} publicPage />}
            <Route exact path={["/site", "/site/:tema"]} component={SitePages} publicPage />
            <Route exact path="/privacidade" component={SitePrivacy} publicPage />
            <Route exact path="/termos" component={SiteTerms} publicPage />
            <Route exact path="/exclusao-de-dados" component={SiteDeletion} publicPage />
            <Route exact path="/portal/login" component={PortalLoginPage} publicPage />
            <Route exact path="/portal/ativar/:token" component={PortalActivatePage} publicPage />
            <Route exact path="/portal" component={PortalHomePage} publicPage />
            <Route exact path="/ficha/:token" component={EnrollmentFormPage} publicPage />
            <Route exact path="/conectar-assistente" component={ConnectAssistantPage} publicPage />
            <WhatsAppsProvider>
              <LoggedInLayout>
                <Guarded>
                {/* a page still downloading shows a thin bar at the top of the content, never a dark screen over everything */}
                <Suspense fallback={<PageLoading />}>
                <Switch>
                {/* the conversations are the home of the system */}
                <Route exact path="/" component={Home} isPrivate />
                <Route exact path="/implantacao" component={Setup} isPrivate systemAdminOnly />
                <Route exact path="/comece-aqui" component={GettingStarted} isPrivate managerOnly />
                <Route exact path="/boas-vindas" component={WelcomeRoute} isPrivate />
                <Route exact path="/tickets/:ticketId?" component={Tickets} isPrivate />
                <Route exact path="/connections" component={Connections} isPrivate />
                <Route exact path="/contacts" component={Contacts} isPrivate />
                <Route exact path="/users" component={ToUsers} isPrivate managerOnly />
                <Route exact path="/polos" component={ToPolos} isPrivate managerOnly />
                {/* the area answers 404 when off and 403 to who does not read it (the approver may not be a manager) */}
                <Route exact path="/boletos" component={Billets} isPrivate />
                {/* T16: the area of the owner of the resale (the server checks it on every call) */}
                <Route path="/revenda" component={Revenda} isPrivate systemAdminOnly />
                {/* the installation Ingressa Vendas: the keepers of polos (the server answers 404 anywhere else) */}
                <Route exact path="/prospeccao" component={Prospect} isPrivate managerOnly />
                <Route exact path="/instagram/comentarios" component={InstagramComments} isPrivate />
                <Route exact path="/ambientacao" component={Onboarding} isPrivate />
                <Route exact path="/meus-alunos" component={Tutoria} isPrivate academicOnly />
                <Route exact path="/quickAnswers" component={QuickAnswers} isPrivate />
                {/* the general settings moved into Configurações */}
                <Route exact path="/Settings" component={() => <Redirect to="/configuracoes?secao=geral" />} isPrivate adminOnly />
                <Route exact path="/Queues" component={ToQueues} isPrivate managerOnly />
                <Route exact path="/tags" component={ToTags} isPrivate managerOnly />
                <Route exact path="/schedules" component={Schedules} isPrivate />
                <Route exact path="/campaigns" component={Campaigns} isPrivate campaignsOnly />
                <Route exact path="/publicacoes" component={Posts} isPrivate managerOnly />
                <Route exact path="/chatbot" component={Chatbot} isPrivate managerOnly />
                <Route exact path="/chatbot/:id" component={FlowBuilder} isPrivate managerOnly />
                <Route exact path="/ai-agents/blocos/:id" component={FlowBuilder} isPrivate managerOnly />
                <Route exact path="/ai-agents/:id/central" component={AiAgentCentral} isPrivate managerOnly />
                <Route exact path="/ai-agents/:id/editar" component={AiAgentStudio} isPrivate managerOnly />
                {/* the old address of the improvement board: inside the layout every Route renders on its own, so the redirect needs its own path */}
                <Route exact path="/ai-agents/:id/melhorar" component={({ match }) => <Redirect to={`/ai-agents/${match.params.id}/central?secao=ensinar`} />} isPrivate managerOnly />
                {/* the old chatbot menu left the screens (the flows replaced it): the old address goes to the flows */}
                <Route exact path="/chatbot-antigo" component={() => <Redirect to="/chatbot" />} isPrivate managerOnly />
                <Route exact path="/ai-agents" component={AiAgents} isPrivate managerOnly />
                <Route exact path="/integrations" component={ToIntegrations} isPrivate systemAdminOnly />
                <Route exact path="/reports" component={Reports} isPrivate />
                {/* "Equipe agora" is now part of Estatísticas (Visão geral, Consultores, Polos e metas): old links still arrive */}
                <Route exact path="/gestao-comercial" component={() => <Redirect to="/estatisticas" />} isPrivate />
                <Route exact path="/estatisticas" component={Statistics} isPrivate />
                <Route exact path="/meu-desempenho" component={MyPerformance} isPrivate />
                {/* T03, behind the key ui_v2_dashboard: with it off, the page sends the person to the screen of always */}
                <Route exact path="/painel" component={Painel} isPrivate />
                <Route exact path="/estatisticas/tutoria" component={TutoriaStats} isPrivate />
                <Route exact path="/estatisticas/site" component={SiteStats} isPrivate />
                <Route exact path="/estatisticas/captacao" component={CrmResults} isPrivate />
                <Route exact path="/crm/matriculas" component={Enrollments} isPrivate managerOnly />
                <Route exact path="/crm" component={CrmBoard} isPrivate />
                <Route exact path="/crm/painel" component={CrmPanel} isPrivate />
                <Route exact path="/crm/tarefas" component={CrmTasks} isPrivate />
                <Route exact path="/crm/automatizar" component={CrmAutomations} isPrivate managerOnly />
                <Route exact path="/crm/duplicados" component={CrmDuplicates} isPrivate />
                <Route exact path="/crm/diagnostico" component={CrmDiagnosis} isPrivate />
                {/* Recuperação left the screens (the enrollments to confirm stay in the funnel and in Tarefas): the old address goes to the funnel */}
                <Route exact path="/crm/recuperacao" component={() => <Redirect to="/crm" />} isPrivate />
                <Route exact path="/crm/propostas" component={CrmProposals} isPrivate salesOnly />
                <Route exact path="/crm/comissoes" component={CrmCommissions} isPrivate salesOnly />
                <Route exact path="/configuracoes" component={SettingsHub} isPrivate managerOnly />
                <Route exact path="/crm/metas" component={Goals} isPrivate />
                <Route exact path="/crm/metas-polos" component={PoloGoals} isPrivate />
                <Route exact path="/crm/retencao" component={Retention} isPrivate retentionOnly />
                <Route exact path="/afiliados" component={Affiliates} isPrivate salesOnly />
                <Route exact path="/grades" component={Grades} isPrivate />
                <Route exact path="/cursos" component={CourseMaterials} isPrivate />
                <Route exact path="/cursos/:id" component={CourseMaterials} isPrivate />
                <Route exact path="/analise-curricular/:id?" component={CurricularAnalysis} isPrivate />
                <Route exact path="/analise-academica/:id?" component={AcademicAnalysis} isPrivate academicOnly />
                <Route exact path="/alunos" component={Students} isPrivate academicOnly />
                <Route exact path="/crm/config" component={ToCrmLists} isPrivate managerOnly />
                {/* any other address: a page that says so (before, an empty screen) */}
                <Route component={NotFound} isPrivate />
                </Switch>
                </Suspense>
                </Guarded>
              </LoggedInLayout>
            </WhatsAppsProvider>
          </Switch>
          {/* every notice leaves by itself after a few seconds: no pause when the pointer rests on it or the window loses focus */}
          {/* the system's confirmation dialogs (in place of the browser's boxes) */}
          <ConfirmHost />
          <ToastContainer position="top-right" autoClose={4500} hideProgressBar newestOnTop pauseOnHover={false} pauseOnFocusLoss={false} draggable closeOnClick limit={4} />
        </ThemeProvider>
      </AuthProvider>
      </CompanyProvider>
    </BrowserRouter>
  );
};

export default Routes;
