import WebhookDelivery from "../models/WebhookDelivery";
import MetaConversionEvent from "../models/MetaConversionEvent";
import LeadMagnetSubmission from "../models/LeadMagnetSubmission";
import PoloPage from "../models/PoloPage";
import PoloPageLink from "../models/PoloPageLink";
import PoloPageSubmission from "../models/PoloPageSubmission";
import { transactionContext } from "../helpers/TransactionContext";
import { Sequelize } from "sequelize-typescript";
import User from "../models/User";
import Setting from "../models/Setting";
import Contact from "../models/Contact";
import Ticket from "../models/Ticket";
import Whatsapp from "../models/Whatsapp";
import ContactCustomField from "../models/ContactCustomField";
import Message from "../models/Message";
import Queue from "../models/Queue";
import WhatsappQueue from "../models/WhatsappQueue";
import UserQueue from "../models/UserQueue";
import QuickAnswer from "../models/QuickAnswer";
import Tag from "../models/Tag";
import TicketTag from "../models/TicketTag";
import ContactTag from "../models/ContactTag";
import ApiToken from "../models/ApiToken";
import McpOAuthClient from "../models/McpOAuthClient";
import McpOAuthGrant from "../models/McpOAuthGrant";
import McpOAuthCode from "../models/McpOAuthCode";
import McpOAuthToken from "../models/McpOAuthToken";
import Webhook from "../models/Webhook";
import Schedule from "../models/Schedule";
import ContactList from "../models/ContactList";
import ContactListItem from "../models/ContactListItem";
import Campaign from "../models/Campaign";
import CampaignShipping from "../models/CampaignShipping";
import ChatbotNode from "../models/ChatbotNode";
import ChatFlow from "../models/ChatFlow";
import ChatFlowRun from "../models/ChatFlowRun";
import ChatFlowStat from "../models/ChatFlowStat";
import ChatFlowVersion from "../models/ChatFlowVersion";
import CourseRegulation from "../models/CourseRegulation";
import CourseCohort from "../models/CourseCohort";
import RegulatoryNorm from "../models/RegulatoryNorm";
import AgentTurnLog from "../models/AgentTurnLog";
import AgentMetricEvent from "../models/AgentMetricEvent";
import LeadCommercial from "../models/LeadCommercial";
import AutomationTrigger from "../models/AutomationTrigger";
import ClientError from "../models/ClientError";
import PasswordReset from "../models/PasswordReset";
import RefreshSession from "../models/RefreshSession";
import Student from "../models/Student";
import BilletCycle from "../models/BilletCycle";
import Billet from "../models/Billet";
import BilletBatch from "../models/BilletBatch";
import BilletBatchItem from "../models/BilletBatchItem";
import BilletBatchEvent from "../models/BilletBatchEvent";
import BilletEvent from "../models/BilletEvent";
import BilletRefreshRequest from "../models/BilletRefreshRequest";
import BilletPayment from "../models/BilletPayment";
import BilletAccessLog from "../models/BilletAccessLog";
import BilletDeskLog from "../models/BilletDeskLog";
import BilletExportLog from "../models/BilletExportLog";
import ResellerPlan from "../models/ResellerPlan";
import ResellerPlanLog from "../models/ResellerPlanLog";
import BilletImport from "../models/BilletImport";
import BilletSend from "../models/BilletSend";
import BilletSender from "../models/BilletSender";
import BilletCollectWindow from "../models/BilletCollectWindow";
import BilletAlertLog from "../models/BilletAlertLog";
import ConsentTerm from "../models/ConsentTerm";
import TemplateSubmission from "../models/TemplateSubmission";
import StudentToken from "../models/StudentToken";
import CurricularAnalysis from "../models/CurricularAnalysis";
import AnalysisEvent from "../models/AnalysisEvent";
import CourseMaterial from "../models/CourseMaterial";
import AcademicAnalysis from "../models/AcademicAnalysis";
import CommercialGrade from "../models/CommercialGrade";
import AiAgent from "../models/AiAgent";
import LeadStage from "../models/LeadStage";
import Course from "../models/Course";
import Lead from "../models/Lead";
import LeadActivity from "../models/LeadActivity";
import LeadTask from "../models/LeadTask";
import Pipeline from "../models/Pipeline";
import StageAutomation from "../models/StageAutomation";
import StageAutomationRun from "../models/StageAutomationRun";
import TaskTemplate from "../models/TaskTemplate";
import LeadFieldDef from "../models/LeadFieldDef";
import CrmListItem from "../models/CrmListItem";
import LeadEnrollment from "../models/LeadEnrollment";
import MarketingSpend from "../models/MarketingSpend";
import RetentionContact from "../models/RetentionContact";
import LeadTag from "../models/LeadTag";
import Institution from "../models/Institution";
import ProposalTemplate from "../models/ProposalTemplate";
import Proposal from "../models/Proposal";
import Payment from "../models/Payment";
import DemoRequest from "../models/DemoRequest";
import SiteStat from "../models/SiteStat";
import TicketEvent from "../models/TicketEvent";
import ResellerBilling from "../models/ResellerBilling";
import ResellerInvoice from "../models/ResellerInvoice";
import WhatsappHistoryChoice from "../models/WhatsappHistoryChoice";
import OutboundMessage from "../models/OutboundMessage";
import TicketPin from "../models/TicketPin";
import TicketNote from "../models/TicketNote";
import KbDocument from "../models/KbDocument";
import KbChunk from "../models/KbChunk";
import AiUsage from "../models/AiUsage";
import AiLearning from "../models/AiLearning";
import AiRule from "../models/AiRule";
import AiEvalCase from "../models/AiEvalCase";
import AiAgentRevision from "../models/AiAgentRevision";
import Polo from "../models/Polo";
import PoloMember from "../models/PoloMember";
import PoloCoverage from "../models/PoloCoverage";
import PoloCourseOffer from "../models/PoloCourseOffer";
import Goal from "../models/Goal";
import GoalMember from "../models/GoalMember";
import GoalPolo from "../models/GoalPolo";
import ProposalTemplateInstitution from "../models/ProposalTemplateInstitution";
import Affiliate from "../models/Affiliate";
import AffiliateCampaign from "../models/AffiliateCampaign";
import AffiliateMaterial from "../models/AffiliateMaterial";
import AffiliateAudience from "../models/AffiliateAudience";
import AffiliateClick from "../models/AffiliateClick";
import LeadReminderLog from "../models/LeadReminderLog";
import LeadDocument from "../models/LeadDocument";
import EnrollmentForm from "../models/EnrollmentForm";
import TutoringIssue from "../models/TutoringIssue";
import ConversationReading from "../models/ConversationReading";
import SendRelease from "../models/SendRelease";
import NpsSurvey from "../models/NpsSurvey";
import StageSuggestion from "../models/StageSuggestion";
import LeadPilot from "../models/LeadPilot";
import RetentionMessage from "../models/RetentionMessage";
import AffiliateBonus from "../models/AffiliateBonus";

// eslint-disable-next-line
const dbConfig = require("../config/database");
// import dbConfig from "../config/database";

Sequelize.useCLS(transactionContext as any);
// the API's connection: the pooler when DATABASE_URL_POOL is set, and the statement timeout (config/database.ts, `api`)
const { api: apiConnection, lock: _lock, ...baseConfig } = dbConfig;
const sequelize = new Sequelize({ ...baseConfig, ...apiConnection });

import OutboundDelivery from "../models/OutboundDelivery";
import MetaWebhookEvent from "../models/MetaWebhookEvent";
import InstagramCommentAction from "../models/InstagramCommentAction";
import InstagramComment from "../models/InstagramComment";
import Notification from "../models/Notification";
import OpenbotInsight from "../models/OpenbotInsight";
import PoloInstitution from "../models/PoloInstitution";
import InstitutionSetting from "../models/InstitutionSetting";
import ConsultantReview from "../models/ConsultantReview";
import CopilotRequest from "../models/CopilotRequest";
import CopilotProgress from "../models/CopilotProgress";
import CopilotSnapshot from "../models/CopilotSnapshot";
import AiBudgetReservation from "../models/AiBudgetReservation";
import EnrollmentProof from "../models/EnrollmentProof";
import GoalChange from "../models/GoalChange";
import DataPurgeRun from "../models/DataPurgeRun";
import SocialPost from "../models/SocialPost";
import SocialAccount from "../models/SocialAccount";
import AgentNotice from "../models/AgentNotice";

const models = [
  CopilotRequest, CopilotProgress, CopilotSnapshot, OutboundDelivery, MetaWebhookEvent, InstagramCommentAction, InstagramComment, Notification, OpenbotInsight, PoloInstitution, InstitutionSetting, ConsultantReview, AiBudgetReservation, EnrollmentProof, GoalChange, DataPurgeRun, SocialPost, SocialAccount, AgentNotice,
  WebhookDelivery,
  MetaConversionEvent,
  LeadMagnetSubmission,
  PoloPage,
  PoloPageLink,
  PoloPageSubmission,
  DemoRequest,
  SiteStat,
  User,
  Contact,
  Ticket,
  Message,
  Whatsapp,
  ContactCustomField,
  Setting,
  Queue,
  WhatsappQueue,
  UserQueue,
  QuickAnswer,
  Tag,
  TicketTag,
  ContactTag,
  ApiToken,
  McpOAuthClient,
  McpOAuthGrant,
  McpOAuthCode,
  McpOAuthToken,
  Webhook,
  Schedule,
  ContactList,
  ContactListItem,
  Campaign,
  CampaignShipping,
  ChatbotNode,
  ChatFlow,
  ChatFlowRun,
  ChatFlowStat,
  ChatFlowVersion,
  CourseRegulation,
  CourseCohort,
  RegulatoryNorm,
  AgentTurnLog,
  AgentMetricEvent,
  LeadCommercial,
  AutomationTrigger,
  ClientError,
  PasswordReset,
  RefreshSession,
  Student,
  BilletCycle,
  Billet,
  BilletBatch,
  BilletBatchItem,
  BilletBatchEvent,
  BilletEvent,
  BilletRefreshRequest,
  BilletPayment,
  BilletAccessLog,
  BilletDeskLog,
  BilletExportLog,
  ResellerPlan,
  ResellerPlanLog,
  BilletImport,
  BilletSend,
  BilletSender,
  BilletCollectWindow,
  BilletAlertLog,
  ConsentTerm,
  TemplateSubmission,
  StudentToken,
  CurricularAnalysis,
  AnalysisEvent,
  CourseMaterial,
  AcademicAnalysis,
  CommercialGrade,
  AiAgent,
  LeadStage,
  Course,
  Lead,
  LeadActivity,
  LeadTask,
  Pipeline,
  StageAutomation,
  StageAutomationRun,
  TaskTemplate,
  LeadFieldDef,
  CrmListItem,
  LeadEnrollment,
  MarketingSpend,
  RetentionContact,
  LeadTag,
  Institution,
  ProposalTemplate,
  Proposal,
  Payment,
  TicketEvent,
  ResellerBilling,
  ResellerInvoice,
  WhatsappHistoryChoice,
  OutboundMessage,
  TicketPin,
  TicketNote,
  KbDocument,
  KbChunk,
  AiUsage,
  AiLearning,
  AiRule,
  AiEvalCase,
  AiAgentRevision,
  Polo,
  PoloMember,
  PoloCoverage,
  PoloCourseOffer,
  Goal,
  GoalMember,
  GoalPolo,
  ProposalTemplateInstitution,
  Affiliate,
  AffiliateCampaign,
  AffiliateMaterial,
  AffiliateAudience,
  AffiliateClick,
  LeadReminderLog,
  LeadDocument,
  EnrollmentForm,
  TutoringIssue,
  ConversationReading,
  SendRelease,
  NpsSurvey,
  StageSuggestion,
  LeadPilot,
  RetentionMessage,
  AffiliateBonus
];

sequelize.addModels(models);

export default sequelize;
