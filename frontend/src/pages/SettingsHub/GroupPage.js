import React, { Suspense, lazy } from "react";

import CopilotSettings from "../../components/Copilot/Settings";
import SectionBoundary from "../../components/SectionBoundary";
import { EmbeddedContext } from "../../components/MainContainer";
import { ErrorState } from "../../components/ui";
import { Capture, EnrollmentRules } from "../CRM/Settings";
import CoursePages from "../CRM/CoursePages";
import Operations from "./Operations";
import MetaTemplates from "./MetaTemplates";
import Readiness from "./Readiness";
import DataRetention from "./DataRetention";
import CatalogBackup from "./CatalogBackup";
import Reseller from "./Reseller";
import { Aproveitamento, MetaConversions } from "./Captacao";
import PoloPages from "./PoloPages";
import BilletSettings from "./BilletSettings";
import Routine from "./Routine";
import CompanyForm from "./Company";
import PlanUsage from "./PlanUsage";
import PlanUsageV2 from "./PlanUsageV2";
import PlanPricing from "./PlanPricing";
import NewScreens from "./NewScreens";
import { Atendimento, Email, EmailModels, ErrosDeTela, Geral, Horario, Loading, Pagamentos, RegrasAcademicas, Tutoria } from "./sections";

// the lists that used to be pages of their own open here, beside the menu (loaded only when opened)
const UsersPage = lazy(() => import("../Users"));
const PolosPage = lazy(() => import("../Polos"));
const QueuesPage = lazy(() => import("../Queues"));
const TagsPage = lazy(() => import("../Tags"));
const WebhooksPage = lazy(() => import("../Webhooks"));
const CrmLists = lazy(() => import("../CRM/Settings"));
// the parts of the old page "Funil, cursos e propostas", by the number of its tab
const CRM_PART = { etapas: 0, cursos: 1, universidades: 2, propostas: 3, funis: 4, campos: 5 };
// the groups that read the CRM rules (/crm/settings)
const NEEDS_CRM = ["horario", "atendimento", "calendario", "formularios"];

// The page of the open group: the same content in the frame of always and in the new one. Each group shows one subject; who may see it
// was decided by the list of groups (groups.js) and is checked again here for the pages of the administrator.
const GroupPage = ({ current, values, save, valuesFailed, retryValues, crm, admin, system, uiV2, embedClass }) => {
  if (current.embed) {
    return (
      <SectionBoundary name={current.id} resetKey={current.id}>
        <EmbeddedContext.Provider value>
          <Suspense fallback={<Loading />}>
            <div className={embedClass}>
              {current.id === "usuarios" && <UsersPage />}
              {current.id === "polos" && <PolosPage />}
              {current.id === "filas" && <QueuesPage />}
              {current.id === "etiquetas" && <TagsPage />}
              {current.id in CRM_PART && <CrmLists only={CRM_PART[current.id]} />}
              {current.id === "integracoes" && system && <WebhooksPage />}
            </div>
          </Suspense>
        </EmbeddedContext.Provider>
      </SectionBoundary>
    );
  }
  if (!values && valuesFailed) return <ErrorState title="Não foi possível carregar as configurações." text="Nada foi alterado. Tente de novo para editar." onRetry={retryValues} />;
  if (crm.failed && NEEDS_CRM.includes(current.id)) return <ErrorState title="Não foi possível carregar as regras do atendimento." text="Nada foi alterado. Tente de novo para editar." onRetry={crm.retry} />;
  if (!values) return <Loading />;
  const id = current.id;
  return (
    <SectionBoundary name={id} resetKey={id}>
      {id === "prontidao" && <Readiness />}
      {id === "copiloto" && <CopilotSettings />}
      {id === "entregas" && <Operations part="entregas" />}
      {id === "limites" && <Operations part="limites" />}
      {id === "envio" && <Operations part="modelos" />}
      {id === "modelos" && <MetaTemplates values={values} save={save} />}

      {id === "plano" && system && (uiV2 ? <PlanUsageV2 /> : <PlanUsage />)}
      {id === "empresa" && <CompanyForm />}
      {id === "geral" && <Geral values={values} save={save} />}
      {id === "horario" && <Horario values={values} save={save} crm={crm} />}
      {id === "atendimento" && <Atendimento values={values} save={save} crm={crm} />}
      {id === "calendario" && <EnrollmentRules s={crm.s} setS={crm.setS} save={crm.save} />}
      {id === "tutoria" && <Tutoria values={values} save={save} />}
      {id === "rotina" && admin && <Routine />}
      {id === "formularios" && <><Capture s={crm.s} setS={crm.setS} save={crm.save} /><CoursePages /></>}
      {id === "paginas" && <PoloPages />}
      {id === "aproveitamento" && system && <Aproveitamento />}
      {id === "anuncios" && system && <MetaConversions />}
      {id === "pagamentos" && system && <Pagamentos />}
      {id === "boletos" && system && <BilletSettings />}
      {id === "regras" && admin && <RegrasAcademicas canSave={system} />}
      {id === "email" && system && <><Email /><EmailModels /></>}
      {id === "retencao" && system && <DataRetention />}
      {id === "backup" && system && <CatalogBackup />}
      {id === "revenda" && system && <Reseller />}
      {id === "revenda" && system && uiV2 && <PlanPricing />}
      {id === "telas" && system && <NewScreens values={values} save={save} />}
      {id === "erros" && system && <ErrosDeTela />}
    </SectionBoundary>
  );
};

export default GroupPage;
