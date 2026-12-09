-- Chat Acadêmico — esquema PostgreSQL para o Supabase (gerado das migrations).
-- Duas formas de criar o banco (use UMA):
--   A) npm run db:migrate no backend, com DATABASE_URL apontando para o Supabase (recomendado).
--   B) colar este arquivo no SQL Editor do Supabase (cria tudo + marca as migrations como aplicadas).

--
-- PostgreSQL database dump
--


-- Dumped from database version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)
-- Dumped by pg_dump version 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: AcademicAnalyses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AcademicAnalyses" (
    id integer NOT NULL,
    "userId" integer,
    "studentId" integer,
    "leadId" integer,
    "contactId" integer,
    origin character varying(20) DEFAULT 'STAFF_UPLOAD'::character varying NOT NULL,
    "originalName" character varying(255),
    "fileHash" character varying(64),
    "contentHash" character varying(64),
    "factsHash" character varying(64),
    "documentType" character varying(40),
    rgm character varying(40),
    "studentName" character varying(160),
    "courseName" character varying(200),
    "currentPeriod" integer,
    "currentPeriodConfirmed" boolean DEFAULT false NOT NULL,
    status character varying(30),
    version integer DEFAULT 1 NOT NULL,
    "isCurrent" boolean DEFAULT true NOT NULL,
    "changeSummary" text,
    snapshot text NOT NULL,
    forecast text,
    message text,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "filePath" character varying(120)
);


--
-- Name: AcademicAnalyses_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AcademicAnalyses_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AcademicAnalyses_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AcademicAnalyses_id_seq" OWNED BY public."AcademicAnalyses".id;


--
-- Name: AffiliateAudiences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AffiliateAudiences" (
    id integer NOT NULL,
    "targetType" character varying(255) NOT NULL,
    "targetId" integer NOT NULL,
    "ownerId" integer,
    "affiliateId" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: AffiliateAudiences_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AffiliateAudiences_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AffiliateAudiences_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AffiliateAudiences_id_seq" OWNED BY public."AffiliateAudiences".id;


--
-- Name: AffiliateBonuses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AffiliateBonuses" (
    id integer NOT NULL,
    "affiliateId" integer NOT NULL,
    "leadId" integer NOT NULL,
    "campaignId" integer,
    kind character varying(255) DEFAULT 'bonus'::character varying NOT NULL,
    amount numeric(10,2) DEFAULT 0 NOT NULL,
    status character varying(255) DEFAULT 'pending'::character varying NOT NULL,
    reason character varying(255),
    "approvedBy" integer,
    "approvedAt" timestamp with time zone,
    "paidBy" integer,
    "paidAt" timestamp with time zone,
    "paymentRef" character varying(255),
    note text,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "dueAt" date
);


--
-- Name: AffiliateBonuses_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AffiliateBonuses_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AffiliateBonuses_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AffiliateBonuses_id_seq" OWNED BY public."AffiliateBonuses".id;


--
-- Name: AffiliateCampaigns; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AffiliateCampaigns" (
    id integer NOT NULL,
    title character varying(255) NOT NULL,
    description text,
    "coverFile" character varying(255),
    "startsAt" timestamp with time zone,
    "endsAt" timestamp with time zone,
    audience character varying(255) DEFAULT 'all'::character varying NOT NULL,
    "bonusValue" numeric(10,2),
    active boolean DEFAULT true NOT NULL,
    "createdBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: AffiliateCampaigns_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AffiliateCampaigns_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AffiliateCampaigns_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AffiliateCampaigns_id_seq" OWNED BY public."AffiliateCampaigns".id;


--
-- Name: AffiliateClicks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AffiliateClicks" (
    id integer NOT NULL,
    "affiliateId" integer NOT NULL,
    visitor character varying(64) NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: AffiliateClicks_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AffiliateClicks_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AffiliateClicks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AffiliateClicks_id_seq" OWNED BY public."AffiliateClicks".id;


--
-- Name: AffiliateMaterials; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AffiliateMaterials" (
    id integer NOT NULL,
    title character varying(255) NOT NULL,
    kind character varying(255) DEFAULT 'other'::character varying NOT NULL,
    description text,
    "fileName" character varying(255),
    "originalName" character varying(255),
    "mimeType" character varying(255),
    "fileSize" integer,
    "externalUrl" text,
    "copyText" text,
    "courseId" integer,
    "campaignId" integer,
    audience character varying(255) DEFAULT 'all'::character varying NOT NULL,
    active boolean DEFAULT true NOT NULL,
    "sortOrder" integer DEFAULT 0 NOT NULL,
    downloads integer DEFAULT 0 NOT NULL,
    "createdBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    collection character varying(255),
    copies integer DEFAULT 0 NOT NULL
);


--
-- Name: AffiliateMaterials_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AffiliateMaterials_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AffiliateMaterials_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AffiliateMaterials_id_seq" OWNED BY public."AffiliateMaterials".id;


--
-- Name: Affiliates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Affiliates" (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    phone character varying(255),
    email character varying(255),
    document character varying(255),
    city character varying(255),
    "ownerId" integer,
    "poloId" integer,
    "refCode" character varying(255) NOT NULL,
    "portalToken" character varying(255) NOT NULL,
    "pixKeyType" character varying(255),
    "pixKey" character varying(255),
    status character varying(255) DEFAULT 'active'::character varying NOT NULL,
    notes text,
    "bonusValue" numeric(10,2),
    "lastAccessAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "externalLink" text
);


--
-- Name: Affiliates_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Affiliates_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Affiliates_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Affiliates_id_seq" OWNED BY public."Affiliates".id;


--
-- Name: AgentMetricEvents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AgentMetricEvents" (
    id integer NOT NULL,
    "leadId" integer,
    "agentId" integer,
    "flowId" integer,
    event character varying(40) NOT NULL,
    once boolean DEFAULT true NOT NULL,
    meta text,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: AgentMetricEvents_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AgentMetricEvents_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AgentMetricEvents_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AgentMetricEvents_id_seq" OWNED BY public."AgentMetricEvents".id;


--
-- Name: AgentNotices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AgentNotices" (
    id integer NOT NULL,
    text character varying(500) NOT NULL,
    "poloIds" jsonb,
    "institutionId" integer,
    "startsAt" timestamp with time zone NOT NULL,
    "endsAt" timestamp with time zone NOT NULL,
    "endedAt" timestamp with time zone,
    "endedBy" integer,
    "createdBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: AgentNotices_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AgentNotices_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AgentNotices_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AgentNotices_id_seq" OWNED BY public."AgentNotices".id;


--
-- Name: AgentTurnLogs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AgentTurnLogs" (
    id integer NOT NULL,
    "agentId" integer,
    "flowId" integer,
    "nodeId" character varying(40),
    "ticketId" integer,
    "leadId" integer,
    intent character varying(40),
    deterministic boolean DEFAULT false NOT NULL,
    "llmCalls" integer DEFAULT 0 NOT NULL,
    "toolCalls" integer DEFAULT 0 NOT NULL,
    "cacheHits" integer DEFAULT 0 NOT NULL,
    "inputTokens" integer DEFAULT 0 NOT NULL,
    "outputTokens" integer DEFAULT 0 NOT NULL,
    "cacheReadTokens" integer DEFAULT 0 NOT NULL,
    "latencyMs" integer DEFAULT 0 NOT NULL,
    outcome character varying(40),
    model character varying(60),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: AgentTurnLogs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AgentTurnLogs_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AgentTurnLogs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AgentTurnLogs_id_seq" OWNED BY public."AgentTurnLogs".id;


--
-- Name: AiAgentRevisions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AiAgentRevisions" (
    id integer NOT NULL,
    "agentId" integer NOT NULL,
    "userId" integer,
    note character varying(240),
    fields text NOT NULL,
    snapshot text NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: AiAgentRevisions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AiAgentRevisions_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AiAgentRevisions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AiAgentRevisions_id_seq" OWNED BY public."AiAgentRevisions".id;


--
-- Name: AiAgents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AiAgents" (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    provider character varying(255) DEFAULT 'anthropic'::character varying NOT NULL,
    model character varying(255) NOT NULL,
    "apiKey" text,
    "systemPrompt" text,
    "knowledgeBase" text,
    "handoffMessage" text,
    "maxHistory" integer DEFAULT 12 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    "queueId" integer,
    "whatsappId" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    persona json,
    "maxTokens" integer DEFAULT 350 NOT NULL,
    "dailyTokenCap" integer DEFAULT 300000 NOT NULL,
    "handoffAfterTurns" integer DEFAULT 14 NOT NULL,
    "waitSeconds" integer DEFAULT 4 NOT NULL,
    slots json,
    "reviewNumber" character varying(255),
    "reviewWhatsappId" integer,
    "learnFromTeam" boolean DEFAULT true NOT NULL,
    functions json,
    "whatsappIds" json,
    "institutionId" integer
);


--
-- Name: AiAgents_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AiAgents_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AiAgents_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AiAgents_id_seq" OWNED BY public."AiAgents".id;


--
-- Name: AiBudgetReservations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AiBudgetReservations" (
    id integer NOT NULL,
    "agentId" integer NOT NULL,
    tokens integer NOT NULL,
    "estimatedUsd" numeric(14,8) NOT NULL,
    "expiresAt" timestamp with time zone NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: AiBudgetReservations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AiBudgetReservations_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AiBudgetReservations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AiBudgetReservations_id_seq" OWNED BY public."AiBudgetReservations".id;


--
-- Name: AiEvalCases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AiEvalCases" (
    id integer NOT NULL,
    "agentId" integer NOT NULL,
    name character varying(160) NOT NULL,
    messages text NOT NULL,
    expect text NOT NULL,
    "lastStatus" character varying(10),
    "lastText" text,
    "lastReasons" text,
    "lastRunAt" timestamp with time zone,
    "createdBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: AiEvalCases_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AiEvalCases_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AiEvalCases_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AiEvalCases_id_seq" OWNED BY public."AiEvalCases".id;


--
-- Name: AiLearnings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AiLearnings" (
    id integer NOT NULL,
    "agentId" integer NOT NULL,
    "ticketId" integer,
    "contactName" character varying(255),
    question text NOT NULL,
    "suggestedAnswer" text,
    status character varying(255) DEFAULT 'aguardando_equipe'::character varying NOT NULL,
    "answerSource" character varying(255),
    "documentId" integer,
    "reviewedAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: AiLearnings_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AiLearnings_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AiLearnings_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AiLearnings_id_seq" OWNED BY public."AiLearnings".id;


--
-- Name: AiRules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AiRules" (
    id integer NOT NULL,
    "agentId" integer NOT NULL,
    kind character varying(255) DEFAULT 'regra'::character varying NOT NULL,
    text text NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    source character varying(255) DEFAULT 'treino'::character varying NOT NULL,
    "createdBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: AiRules_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AiRules_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AiRules_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AiRules_id_seq" OWNED BY public."AiRules".id;


--
-- Name: AiUsage; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AiUsage" (
    id integer NOT NULL,
    "agentId" integer,
    "ticketId" integer,
    model character varying(255) NOT NULL,
    kind character varying(255) DEFAULT 'reply'::character varying NOT NULL,
    "inputTokens" integer DEFAULT 0 NOT NULL,
    "outputTokens" integer DEFAULT 0 NOT NULL,
    "cacheReadTokens" integer DEFAULT 0 NOT NULL,
    "cacheWriteTokens" integer DEFAULT 0 NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "flowId" integer,
    "nodeId" character varying(40),
    "latencyMs" integer,
    "leadId" integer,
    "estimatedUsd" numeric(14,8),
    "userId" integer
);


--
-- Name: AiUsage_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AiUsage_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AiUsage_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AiUsage_id_seq" OWNED BY public."AiUsage".id;


--
-- Name: AnalysisEvents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AnalysisEvents" (
    id integer NOT NULL,
    kind character varying(20) NOT NULL,
    "analysisId" integer NOT NULL,
    "userId" integer,
    action character varying(40) NOT NULL,
    "subjectName" character varying(200),
    before text,
    after text,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: AnalysisEvents_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AnalysisEvents_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AnalysisEvents_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AnalysisEvents_id_seq" OWNED BY public."AnalysisEvents".id;


--
-- Name: ApiTokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ApiTokens" (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    token character varying(255),
    "lastUsedAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "tokenHash" character varying(64),
    "tokenPrefix" character varying(16),
    scopes text,
    "poloIds" text,
    "expiresAt" timestamp with time zone,
    legacy boolean DEFAULT false NOT NULL,
    "createdById" integer,
    usage text
);


--
-- Name: ApiTokens_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ApiTokens_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ApiTokens_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ApiTokens_id_seq" OWNED BY public."ApiTokens".id;


--
-- Name: AutomationTraces; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AutomationTraces" (
    id integer NOT NULL,
    "ticketId" integer NOT NULL,
    text text NOT NULL,
    "createdAt" timestamp with time zone NOT NULL
);


--
-- Name: AutomationTraces_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AutomationTraces_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AutomationTraces_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AutomationTraces_id_seq" OWNED BY public."AutomationTraces".id;


--
-- Name: AutomationTriggers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AutomationTriggers" (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    active boolean DEFAULT true NOT NULL,
    event character varying(255) NOT NULL,
    config text DEFAULT '{}'::text NOT NULL,
    "flowId" integer,
    "runCount" integer DEFAULT 0 NOT NULL,
    "lastRunAt" timestamp with time zone,
    "createdBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "hookTokenHash" character varying(64),
    "hookTokenAt" timestamp with time zone
);


--
-- Name: AutomationTriggers_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."AutomationTriggers_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: AutomationTriggers_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."AutomationTriggers_id_seq" OWNED BY public."AutomationTriggers".id;


--
-- Name: BilletAccessLog; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."BilletAccessLog" (
    id integer NOT NULL,
    "billetId" integer,
    "userId" integer,
    role character varying(16),
    route character varying(32) NOT NULL,
    action character varying(20) NOT NULL,
    channel character varying(16),
    at timestamp with time zone NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: BilletAccessLog_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."BilletAccessLog_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: BilletAccessLog_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."BilletAccessLog_id_seq" OWNED BY public."BilletAccessLog".id;


--
-- Name: BilletAlertLogs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."BilletAlertLogs" (
    id integer NOT NULL,
    "windowId" integer NOT NULL,
    kind character varying(16) NOT NULL,
    channel character varying(8) NOT NULL,
    recipient character varying(40) NOT NULL,
    "sentAt" timestamp with time zone NOT NULL,
    result character varying(12) NOT NULL,
    outcome character varying(120),
    "createdBy" integer,
    "createdByName" character varying(120) DEFAULT ''::character varying NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: BilletAlertLogs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."BilletAlertLogs_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: BilletAlertLogs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."BilletAlertLogs_id_seq" OWNED BY public."BilletAlertLogs".id;


--
-- Name: BilletBatchEvents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."BilletBatchEvents" (
    id integer NOT NULL,
    "batchId" integer NOT NULL,
    "userId" integer,
    action character varying(30) NOT NULL,
    note character varying(300),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: BilletBatchEvents_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."BilletBatchEvents_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: BilletBatchEvents_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."BilletBatchEvents_id_seq" OWNED BY public."BilletBatchEvents".id;


--
-- Name: BilletBatchItems; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."BilletBatchItems" (
    id integer NOT NULL,
    "batchId" integer NOT NULL,
    "billetId" integer NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "approvedSha256" character varying(64)
);


--
-- Name: BilletBatchItems_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."BilletBatchItems_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: BilletBatchItems_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."BilletBatchItems_id_seq" OWNED BY public."BilletBatchItems".id;


--
-- Name: BilletBatches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."BilletBatches" (
    id integer NOT NULL,
    "cycleId" integer NOT NULL,
    "poloId" integer NOT NULL,
    kind character varying(10) NOT NULL,
    status character varying(12) DEFAULT 'rascunho'::character varying NOT NULL,
    "contentHash" character varying(64),
    summary jsonb,
    "templateName" character varying(120),
    "templateVersion" character varying(64),
    "scheduledFor" timestamp with time zone,
    "submittedBy" integer,
    "submittedAt" timestamp with time zone,
    "decidedBy" integer,
    "decidedAt" timestamp with time zone,
    "decisionNote" character varying(300),
    "createdBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: BilletBatches_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."BilletBatches_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: BilletBatches_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."BilletBatches_id_seq" OWNED BY public."BilletBatches".id;


--
-- Name: BilletCollectWindows; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."BilletCollectWindows" (
    id integer NOT NULL,
    "poloId" integer NOT NULL,
    "startsAt" timestamp with time zone NOT NULL,
    "endsAt" timestamp with time zone NOT NULL,
    status character varying(24) DEFAULT 'agendada'::character varying NOT NULL,
    "statusNote" character varying(80),
    "createdBy" integer,
    "createdByName" character varying(120) DEFAULT ''::character varying NOT NULL,
    "alertCount" integer DEFAULT 0 NOT NULL,
    "lastAlertAt" timestamp with time zone,
    "pendingKind" character varying(16),
    resend boolean DEFAULT false NOT NULL,
    "lastSignalAt" timestamp with time zone,
    "approvedAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: BilletCollectWindows_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."BilletCollectWindows_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: BilletCollectWindows_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."BilletCollectWindows_id_seq" OWNED BY public."BilletCollectWindows".id;


--
-- Name: BilletCycles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."BilletCycles" (
    id integer NOT NULL,
    month character varying(7) NOT NULL,
    "poloId" integer NOT NULL,
    status character varying(10) DEFAULT 'aberto'::character varying NOT NULL,
    "createdBy" integer,
    "statusImportedAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    selected boolean DEFAULT false NOT NULL,
    "selectedBy" integer,
    "selectedAt" timestamp with time zone,
    term character varying(6),
    channel character varying(10) DEFAULT 'qr_tutor'::character varying NOT NULL,
    "channelBy" integer,
    "channelAt" timestamp with time zone,
    "termSetBy" integer,
    "termSetAt" timestamp with time zone
);


--
-- Name: BilletCycles_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."BilletCycles_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: BilletCycles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."BilletCycles_id_seq" OWNED BY public."BilletCycles".id;


--
-- Name: BilletDeskLog; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."BilletDeskLog" (
    id integer NOT NULL,
    kind character varying(8) NOT NULL,
    "userId" integer,
    "poloId" integer,
    "actorId" integer,
    value character varying(40),
    at timestamp with time zone NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: BilletDeskLog_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."BilletDeskLog_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: BilletDeskLog_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."BilletDeskLog_id_seq" OWNED BY public."BilletDeskLog".id;


--
-- Name: BilletEvents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."BilletEvents" (
    id integer NOT NULL,
    "billetId" integer NOT NULL,
    field character varying(24) NOT NULL,
    "fromValue" character varying(60),
    "toValue" character varying(60),
    "actorId" integer,
    origin character varying(12) DEFAULT 'manual'::character varying NOT NULL,
    reason character varying(300),
    at timestamp with time zone NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: BilletEvents_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."BilletEvents_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: BilletEvents_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."BilletEvents_id_seq" OWNED BY public."BilletEvents".id;


--
-- Name: BilletExportLogs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."BilletExportLogs" (
    id integer NOT NULL,
    "userId" integer,
    "poloId" integer NOT NULL,
    month character varying(7) NOT NULL,
    kind character varying(20) NOT NULL,
    rows integer DEFAULT 0 NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: BilletExportLogs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."BilletExportLogs_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: BilletExportLogs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."BilletExportLogs_id_seq" OWNED BY public."BilletExportLogs".id;


--
-- Name: BilletImports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."BilletImports" (
    id integer NOT NULL,
    "cycleId" integer NOT NULL,
    "poloId" integer NOT NULL,
    "siaaCode" character varying(20) NOT NULL,
    term character varying(7) NOT NULL,
    "fileSha256" character varying(64) NOT NULL,
    summary jsonb,
    "replacesId" integer,
    "userId" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: BilletImports_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."BilletImports_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: BilletImports_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."BilletImports_id_seq" OWNED BY public."BilletImports".id;


--
-- Name: BilletPayments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."BilletPayments" (
    id integer NOT NULL,
    "billetId" integer NOT NULL,
    "paidAt" date NOT NULL,
    "amountCents" integer,
    source character varying(8) NOT NULL,
    "importedBy" integer,
    "importedAt" timestamp with time zone NOT NULL,
    "undoneAt" timestamp with time zone,
    "undoneBy" integer,
    "undoneReason" character varying(300),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: BilletPayments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."BilletPayments_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: BilletPayments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."BilletPayments_id_seq" OWNED BY public."BilletPayments".id;


--
-- Name: BilletRefreshRequests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."BilletRefreshRequests" (
    id integer NOT NULL,
    "billetId" integer NOT NULL,
    "requestedBy" integer,
    reason character varying(300),
    status character varying(12) DEFAULT 'pedido'::character varying NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: BilletRefreshRequests_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."BilletRefreshRequests_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: BilletRefreshRequests_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."BilletRefreshRequests_id_seq" OWNED BY public."BilletRefreshRequests".id;


--
-- Name: BilletSenders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."BilletSenders" (
    "whatsappId" integer NOT NULL,
    state character varying(10) DEFAULT 'ativo'::character varying NOT NULL,
    "pauseReason" character varying(20),
    "pausedAt" timestamp with time zone,
    "resumedBy" integer,
    "resumedAt" timestamp with time zone,
    "resumeNote" character varying(200),
    "knownNumber" character varying(30),
    "consecutiveFailures" integer DEFAULT 0 NOT NULL,
    "lastSentAt" timestamp with time zone,
    "nextAllowedAt" timestamp with time zone,
    "lockedUntil" timestamp with time zone,
    "lockedBy" character varying(60),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: BilletSends; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."BilletSends" (
    id integer NOT NULL,
    "batchId" integer NOT NULL,
    "billetId" integer NOT NULL,
    "studentId" integer,
    "poloId" integer NOT NULL,
    channel character varying(10) DEFAULT 'whatsapp'::character varying NOT NULL,
    "tutorId" integer,
    "whatsappId" integer,
    "contactId" integer,
    status character varying(12) DEFAULT 'na_fila'::character varying NOT NULL,
    reason character varying(40),
    variant integer,
    "providerMsgId" character varying(200),
    attempts integer DEFAULT 0 NOT NULL,
    "nextAttemptAt" timestamp with time zone,
    "sendingAt" timestamp with time zone,
    "sentAt" timestamp with time zone,
    "deliveredAt" timestamp with time zone,
    "readAt" timestamp with time zone,
    error character varying(60),
    "tutorCopyTries" jsonb,
    "tutorCopyRemovedAt" timestamp with time zone,
    "tutorCopyRemoveError" character varying(60),
    "dueDate" date,
    kind character varying(10),
    "optOutAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: BilletSends_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."BilletSends_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: BilletSends_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."BilletSends_id_seq" OWNED BY public."BilletSends".id;


--
-- Name: Billets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Billets" (
    id integer NOT NULL,
    "cycleId" integer NOT NULL,
    "poloId" integer NOT NULL,
    "studentId" integer,
    kind character varying(10) DEFAULT 'mensal'::character varying NOT NULL,
    "filePath" character varying(200),
    "fileSha256" character varying(64),
    "pdfRgm" character varying(40),
    "pdfAmountCents" integer,
    "pdfDueDate" date,
    "checkStatus" character varying(12) DEFAULT 'conferir'::character varying NOT NULL,
    "checkReason" character varying(200),
    "noBilletReason" character varying(30),
    "confirmedBy" integer,
    "confirmedAt" timestamp with time zone,
    "chargedBy" integer,
    "chargedAt" timestamp with time zone,
    "purgedAt" timestamp with time zone,
    "createdBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "pdfSavedAt" timestamp with time zone,
    "pdfReopenedBy" integer,
    "pdfReopenedAt" timestamp with time zone,
    "payStatus" character varying(16) DEFAULT 'nao_verificado'::character varying NOT NULL,
    "paidAt" date,
    "paidSource" character varying(8),
    "paidBy" integer,
    "paidNote" character varying(300),
    "paidInformedUntil" timestamp with time zone,
    "canceledAt" timestamp with time zone,
    "canceledBy" integer,
    "canceledReason" character varying(300),
    "holdAt" timestamp with time zone,
    "holdBy" integer,
    "holdReason" character varying(300),
    "supersededById" integer,
    "replacesBilletId" integer
);


--
-- Name: Billets_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Billets_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Billets_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Billets_id_seq" OWNED BY public."Billets".id;


--
-- Name: CampaignShippings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CampaignShippings" (
    id integer NOT NULL,
    name character varying(255),
    number character varying(255) NOT NULL,
    message text,
    status character varying(255) DEFAULT 'pending'::character varying NOT NULL,
    error text,
    "sentAt" timestamp with time zone,
    "campaignId" integer NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "stepsDone" integer DEFAULT 0 NOT NULL
);


--
-- Name: CampaignShippings_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."CampaignShippings_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: CampaignShippings_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."CampaignShippings_id_seq" OWNED BY public."CampaignShippings".id;


--
-- Name: Campaigns; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Campaigns" (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    status character varying(255) DEFAULT 'draft'::character varying NOT NULL,
    message text NOT NULL,
    "mediaUrl" character varying(255),
    "scheduledAt" timestamp with time zone,
    "startedAt" timestamp with time zone,
    "finishedAt" timestamp with time zone,
    "intervalMin" integer DEFAULT 20 NOT NULL,
    "intervalMax" integer DEFAULT 60 NOT NULL,
    "batchSize" integer DEFAULT 20 NOT NULL,
    "batchPause" integer DEFAULT 300 NOT NULL,
    "contactListId" integer NOT NULL,
    "whatsappId" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "templateName" character varying(255),
    "templateLanguage" character varying(255),
    "pauseReason" character varying(255),
    steps json,
    "nextRunAt" timestamp with time zone,
    "sentInBatch" integer DEFAULT 0 NOT NULL,
    "templateParams" text,
    "templateBody" text,
    "createdById" integer,
    "institutionId" integer,
    objective text,
    offer text,
    approach character varying(20),
    "flowId" integer,
    "aiAgentId" integer,
    "aiInstructions" text,
    "replyWhatsappId" integer
);


--
-- Name: Campaigns_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Campaigns_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Campaigns_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Campaigns_id_seq" OWNED BY public."Campaigns".id;


--
-- Name: ChatFlowRuns; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ChatFlowRuns" (
    id integer NOT NULL,
    "flowId" integer NOT NULL,
    "ticketId" integer,
    "contactId" integer,
    version integer DEFAULT 1 NOT NULL,
    "nodeId" character varying(255),
    status character varying(255) DEFAULT 'waiting'::character varying NOT NULL,
    vars text DEFAULT '{}'::text NOT NULL,
    tries integer DEFAULT 0 NOT NULL,
    "resumeAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: ChatFlowRuns_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ChatFlowRuns_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ChatFlowRuns_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ChatFlowRuns_id_seq" OWNED BY public."ChatFlowRuns".id;


--
-- Name: ChatFlowStats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ChatFlowStats" (
    id integer NOT NULL,
    "flowId" integer NOT NULL,
    "nodeId" character varying(255) NOT NULL,
    entered integer DEFAULT 0 NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    succeeded integer DEFAULT 0 NOT NULL,
    warned integer DEFAULT 0 NOT NULL,
    failed integer DEFAULT 0 NOT NULL,
    "lastErrorCode" character varying(40),
    "lastErrorStatus" integer,
    "lastErrorAt" timestamp with time zone
);


--
-- Name: ChatFlowStats_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ChatFlowStats_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ChatFlowStats_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ChatFlowStats_id_seq" OWNED BY public."ChatFlowStats".id;


--
-- Name: ChatFlowVersions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ChatFlowVersions" (
    id integer NOT NULL,
    "flowId" integer NOT NULL,
    version integer NOT NULL,
    graph text NOT NULL,
    note character varying(200),
    "publishedBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: ChatFlowVersions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ChatFlowVersions_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ChatFlowVersions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ChatFlowVersions_id_seq" OWNED BY public."ChatFlowVersions".id;


--
-- Name: ChatFlows; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ChatFlows" (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    description character varying(255),
    "whatsappId" integer,
    status character varying(255) DEFAULT 'draft'::character varying NOT NULL,
    entry text DEFAULT '{"type":"first_message"}'::text NOT NULL,
    draft text DEFAULT '{"nodes":[],"edges":[]}'::text NOT NULL,
    published text,
    version integer DEFAULT 0 NOT NULL,
    "publishedAt" timestamp with time zone,
    "createdBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    kind character varying(10) DEFAULT 'flow'::character varying NOT NULL,
    "agentId" integer,
    folder character varying(40)
);


--
-- Name: ChatFlows_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ChatFlows_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ChatFlows_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ChatFlows_id_seq" OWNED BY public."ChatFlows".id;


--
-- Name: ChatbotNodes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ChatbotNodes" (
    id integer NOT NULL,
    "whatsappId" integer,
    "parentId" integer,
    "position" integer DEFAULT 0 NOT NULL,
    title character varying(255) NOT NULL,
    keywords text,
    message text,
    action character varying(255) DEFAULT 'menu'::character varying NOT NULL,
    "targetId" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    field character varying(255)
);


--
-- Name: ChatbotNodes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ChatbotNodes_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ChatbotNodes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ChatbotNodes_id_seq" OWNED BY public."ChatbotNodes".id;


--
-- Name: ClientErrors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ClientErrors" (
    id integer NOT NULL,
    code character varying(20) NOT NULL,
    "userId" integer,
    role character varying(30),
    route character varying(200),
    message text,
    stack text,
    components text,
    "userAgent" character varying(300),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    build character varying(20),
    "resolvedAt" timestamp with time zone
);


--
-- Name: ClientErrors_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ClientErrors_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ClientErrors_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ClientErrors_id_seq" OWNED BY public."ClientErrors".id;


--
-- Name: CommercialGrades; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CommercialGrades" (
    id integer NOT NULL,
    "courseName" character varying(200) NOT NULL,
    modality character varying(80),
    "curriculumTerm" character varying(40),
    degree character varying(80),
    "knowledgeArea" character varying(80),
    "durationSemesters" integer,
    "courseTracks" text DEFAULT '[]'::text NOT NULL,
    "internshipInfo" text,
    "hasTcc" boolean DEFAULT false NOT NULL,
    "totalInternshipHours" integer,
    "totalCourseHours" integer,
    "whatsappSummary" text,
    complete boolean DEFAULT true NOT NULL,
    "contentHash" character varying(64) NOT NULL,
    "catalogKey" character varying(64) NOT NULL,
    "originalName" character varying(255),
    "fileName" character varying(120) NOT NULL,
    "sizeBytes" integer,
    "uploadedById" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: CommercialGrades_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."CommercialGrades_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: CommercialGrades_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."CommercialGrades_id_seq" OWNED BY public."CommercialGrades".id;


--
-- Name: ConsentTerms; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ConsentTerms" (
    id integer NOT NULL,
    kind character varying(30) NOT NULL,
    version character varying(30) NOT NULL,
    text text NOT NULL,
    hash character varying(64) NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: ConsentTerms_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ConsentTerms_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ConsentTerms_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ConsentTerms_id_seq" OWNED BY public."ConsentTerms".id;


--
-- Name: ConsultantReviews; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ConsultantReviews" (
    id integer NOT NULL,
    "userId" integer,
    "ticketId" integer NOT NULL,
    "leadId" integer,
    day character varying(10) NOT NULL,
    objections jsonb DEFAULT '[]'::jsonb NOT NULL,
    difficulties jsonb DEFAULT '[]'::jsonb NOT NULL,
    skipped jsonb DEFAULT '[]'::jsonb NOT NULL,
    note character varying(200),
    model character varying(80),
    tokens integer DEFAULT 0 NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: ConsultantReviews_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ConsultantReviews_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ConsultantReviews_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ConsultantReviews_id_seq" OWNED BY public."ConsultantReviews".id;


--
-- Name: ContactCustomFields; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ContactCustomFields" (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    value character varying(255) NOT NULL,
    "contactId" integer NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: ContactCustomFields_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ContactCustomFields_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ContactCustomFields_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ContactCustomFields_id_seq" OWNED BY public."ContactCustomFields".id;


--
-- Name: ContactListItems; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ContactListItems" (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    number character varying(255) NOT NULL,
    email character varying(255),
    "contactListId" integer NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: ContactListItems_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ContactListItems_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ContactListItems_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ContactListItems_id_seq" OWNED BY public."ContactListItems".id;


--
-- Name: ContactLists; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ContactLists" (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "createdById" integer
);


--
-- Name: ContactLists_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ContactLists_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ContactLists_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ContactLists_id_seq" OWNED BY public."ContactLists".id;


--
-- Name: ContactTags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ContactTags" (
    "contactId" integer NOT NULL,
    "tagId" integer NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: Contacts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Contacts" (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    number character varying(255),
    "profilePicUrl" text,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    email character varying(255) DEFAULT ''::character varying NOT NULL,
    "isGroup" boolean DEFAULT false NOT NULL,
    lid character varying(255) DEFAULT NULL::character varying,
    channel character varying(255) DEFAULT 'whatsapp'::character varying NOT NULL,
    "optOut" boolean DEFAULT false NOT NULL,
    "optOutAt" timestamp with time zone,
    "picCheckedAt" timestamp with time zone,
    "isStaff" boolean DEFAULT false NOT NULL,
    kind character varying(255) DEFAULT 'person'::character varying NOT NULL,
    "noReply" boolean DEFAULT false NOT NULL,
    "parentGroupId" character varying(255),
    "readOnly" boolean DEFAULT false NOT NULL,
    "communityRole" character varying(20),
    "communityId" character varying(255),
    "isPersonal" boolean DEFAULT false NOT NULL,
    "consentAt" timestamp with time zone,
    "consentSource" character varying(20),
    "blockedAt" timestamp with time zone,
    "blockedBy" integer
);


--
-- Name: Contacts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Contacts_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Contacts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Contacts_id_seq" OWNED BY public."Contacts".id;


--
-- Name: ConversationReadings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ConversationReadings" (
    id integer NOT NULL,
    kind character varying(20) NOT NULL,
    ref character varying(60) NOT NULL,
    "ticketId" integer,
    "leadId" integer,
    "userId" integer,
    "poloId" integer,
    status character varying(20) DEFAULT 'pendente'::character varying NOT NULL,
    "claimedBy" character varying(40),
    "claimedUntil" timestamp with time zone,
    "doneBy" character varying(20),
    "doneAt" timestamp with time zone,
    attempts integer DEFAULT 0 NOT NULL,
    result text,
    error character varying(200),
    model character varying(60),
    tokens integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: ConversationReadings_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ConversationReadings_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ConversationReadings_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ConversationReadings_id_seq" OWNED BY public."ConversationReadings".id;


--
-- Name: CopilotProgress; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CopilotProgress" (
    "ticketId" integer NOT NULL,
    overrides jsonb DEFAULT '{}'::jsonb NOT NULL,
    "updatedBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: CopilotRequests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CopilotRequests" (
    id integer NOT NULL,
    "userId" integer NOT NULL,
    "whatsappId" integer NOT NULL,
    "ticketId" integer NOT NULL,
    "contextKey" character varying(64) NOT NULL,
    "configVersion" integer NOT NULL,
    status character varying(20) NOT NULL,
    text text,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    kind character varying(20) DEFAULT 'suggestion'::character varying NOT NULL,
    mode character varying(20),
    sources text,
    feedback character varying(20),
    "feedbackReason" character varying(300),
    outcome character varying(20)
);


--
-- Name: CopilotRequests_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."CopilotRequests_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: CopilotRequests_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."CopilotRequests_id_seq" OWNED BY public."CopilotRequests".id;


--
-- Name: CopilotSnapshots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CopilotSnapshots" (
    "ticketId" integer NOT NULL,
    "leadId" integer,
    "userId" integer,
    "doneKeys" jsonb DEFAULT '[]'::jsonb NOT NULL,
    current character varying(40),
    "doneCount" integer DEFAULT 0 NOT NULL,
    "requiredTotal" integer DEFAULT 0 NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: CourseCohorts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CourseCohorts" (
    id integer NOT NULL,
    "courseId" integer NOT NULL,
    "poloId" integer,
    label character varying(120) NOT NULL,
    "intakeTerm" character varying(10),
    "intakeDate" date,
    "contractedModality" character varying(20),
    "transitionRegime" character varying(40),
    "transitionNote" text,
    "expectedCalendar" text,
    "presencialStart" date,
    "syncRules" text,
    "practiceSchedule" text,
    "practiceDefined" boolean,
    "assessmentsStatus" character varying(20),
    "assessmentsNote" text,
    "activityLocation" text,
    published boolean DEFAULT false NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: CourseCohorts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."CourseCohorts_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: CourseCohorts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."CourseCohorts_id_seq" OWNED BY public."CourseCohorts".id;


--
-- Name: CourseMaterials; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CourseMaterials" (
    id integer NOT NULL,
    "courseId" integer NOT NULL,
    kind character varying(20) DEFAULT 'print'::character varying NOT NULL,
    "fileName" character varying(120) NOT NULL,
    "originalName" character varying(255),
    mime character varying(60) NOT NULL,
    size integer DEFAULT 0 NOT NULL,
    "readStatus" character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    "readNote" text,
    "readText" text,
    "readFormat" character varying(30),
    "readPercent" numeric(5,2),
    "readSyncPercent" numeric(5,2),
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    "uploadedById" integer,
    "confirmedById" integer,
    "confirmedAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: CourseMaterials_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."CourseMaterials_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: CourseMaterials_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."CourseMaterials_id_seq" OWNED BY public."CourseMaterials".id;


--
-- Name: CourseRegulations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CourseRegulations" (
    id integer NOT NULL,
    "courseId" integer NOT NULL,
    "intakeTerm" character varying(10),
    "mecImpacted" boolean,
    regulation character varying(300),
    "percentualPresencial" numeric(5,2),
    "percentualSincrono" numeric(5,2),
    "teoriaAoVivo" boolean,
    "praticaPresencial" boolean,
    "cronogramaPraticasDefinido" boolean,
    "transitionStatus" character varying(40),
    "currentDelivery" character varying(40),
    "futureDelivery" character varying(40),
    "transitionNote" text,
    "commercialApprovedText" text,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: CourseRegulations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."CourseRegulations_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: CourseRegulations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."CourseRegulations_id_seq" OWNED BY public."CourseRegulations".id;


--
-- Name: Courses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Courses" (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    level character varying(255),
    modality character varying(255),
    "monthlyFee" numeric(10,2),
    active boolean DEFAULT true NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "institutionId" integer,
    category character varying(255),
    semesters integer DEFAULT 8 NOT NULL,
    aliases text,
    "durationMonths" integer,
    "installmentsTotal" integer,
    "enrollmentFee" numeric(10,2),
    "certificationFee" numeric(10,2),
    "singlePayment" boolean DEFAULT false NOT NULL
);


--
-- Name: Courses_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Courses_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Courses_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Courses_id_seq" OWNED BY public."Courses".id;


--
-- Name: CrmListItems; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CrmListItems" (
    id integer NOT NULL,
    list character varying(20) NOT NULL,
    value character varying(80) NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    system boolean DEFAULT false NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "requireNote" boolean DEFAULT false NOT NULL
);


--
-- Name: CrmListItems_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."CrmListItems_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: CrmListItems_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."CrmListItems_id_seq" OWNED BY public."CrmListItems".id;


--
-- Name: CurricularAnalyses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CurricularAnalyses" (
    id integer NOT NULL,
    "userId" integer,
    "leadId" integer,
    "contactId" integer,
    "candidateName" character varying(160),
    "originalName" character varying(255),
    "fileHash" character varying(64),
    "pageCount" integer,
    status character varying(20) DEFAULT 'COMPLETED'::character varying NOT NULL,
    "errorMessage" text,
    "courseName" character varying(200),
    "matrixLabel" character varying(120),
    campus character varying(120),
    modality character varying(120),
    "headerEntryPeriod" integer,
    "entryPeriod" integer,
    "entryPeriodSource" character varying(12),
    "startTerm" character varying(8),
    subjects text DEFAULT '[]'::text NOT NULL,
    claims text DEFAULT '[]'::text NOT NULL,
    "baseWarnings" text DEFAULT '[]'::text NOT NULL,
    result text,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "enrollmentStatus" character varying(20) DEFAULT 'PENDING'::character varying NOT NULL,
    "enrollmentNote" text,
    "enrollmentUpdatedAt" timestamp with time zone,
    "enrollmentUpdatedById" integer,
    "enrollmentReanalysisAt" timestamp with time zone,
    "followUpDueAt" timestamp with time zone,
    "followUpNotifiedAt" timestamp with time zone,
    "followUpNotificationCount" integer DEFAULT 0 NOT NULL,
    "poloId" integer,
    "filePath" character varying(120),
    "followUpEscalatedAt" timestamp with time zone
);


--
-- Name: CurricularAnalyses_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."CurricularAnalyses_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: CurricularAnalyses_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."CurricularAnalyses_id_seq" OWNED BY public."CurricularAnalyses".id;


--
-- Name: DataPurgeRuns; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."DataPurgeRuns" (
    id integer NOT NULL,
    mode character varying(20) NOT NULL,
    "audioDays" integer DEFAULT 0 NOT NULL,
    "conversationDays" integer DEFAULT 0 NOT NULL,
    "audioFiles" integer DEFAULT 0 NOT NULL,
    conversations integer DEFAULT 0 NOT NULL,
    "conversationMessages" integer DEFAULT 0 NOT NULL,
    "filesDeleted" integer DEFAULT 0 NOT NULL,
    details text,
    error text,
    "actorId" integer,
    "startedAt" timestamp with time zone NOT NULL,
    "finishedAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: DataPurgeRuns_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."DataPurgeRuns_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: DataPurgeRuns_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."DataPurgeRuns_id_seq" OWNED BY public."DataPurgeRuns".id;


--
-- Name: DemoRequests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."DemoRequests" (
    id integer NOT NULL,
    name character varying(120) NOT NULL,
    institution character varying(160) NOT NULL,
    phone character varying(20) NOT NULL,
    email character varying(160),
    message text,
    source character varying(40) DEFAULT 'direto'::character varying NOT NULL,
    status character varying(20) DEFAULT 'new'::character varying NOT NULL,
    note text,
    "handledBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: DemoRequests_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."DemoRequests_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: DemoRequests_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."DemoRequests_id_seq" OWNED BY public."DemoRequests".id;


--
-- Name: EnrollmentForms; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."EnrollmentForms" (
    id integer NOT NULL,
    "leadId" integer NOT NULL,
    token character varying(64) NOT NULL,
    data text,
    files text,
    progress integer DEFAULT 0 NOT NULL,
    "consentAt" timestamp with time zone,
    "submittedAt" timestamp with time zone,
    "lastSavedAt" timestamp with time zone,
    "sentAt" timestamp with time zone,
    "expiresAt" timestamp with time zone,
    "createdBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "financeCommsConsentAt" timestamp with time zone,
    "financeCommsTermVersion" character varying(30),
    "financeCommsTermHash" character varying(64),
    "stalledNoticeAt" timestamp with time zone
);


--
-- Name: EnrollmentForms_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."EnrollmentForms_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: EnrollmentForms_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."EnrollmentForms_id_seq" OWNED BY public."EnrollmentForms".id;


--
-- Name: EnrollmentProofs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."EnrollmentProofs" (
    id integer NOT NULL,
    "leadId" integer NOT NULL,
    "enrollmentId" integer,
    "attachedAt" timestamp with time zone,
    "fileName" character varying(80) NOT NULL,
    "originalName" character varying(200),
    mime character varying(60) NOT NULL,
    size integer NOT NULL,
    "rgmRead" character varying(40),
    "nameRead" character varying(200),
    "courseRead" character varying(200),
    "readNote" text,
    "uploadedById" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: EnrollmentProofs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."EnrollmentProofs_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: EnrollmentProofs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."EnrollmentProofs_id_seq" OWNED BY public."EnrollmentProofs".id;


--
-- Name: GoalChanges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."GoalChanges" (
    id integer NOT NULL,
    "goalId" integer NOT NULL,
    field character varying(20) NOT NULL,
    "fromValue" character varying(40),
    "toValue" character varying(40),
    reason text,
    "userId" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: GoalChanges_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."GoalChanges_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: GoalChanges_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."GoalChanges_id_seq" OWNED BY public."GoalChanges".id;


--
-- Name: GoalMembers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."GoalMembers" (
    id integer NOT NULL,
    "goalId" integer NOT NULL,
    label character varying(255) NOT NULL,
    "userIds" text DEFAULT '[]'::text NOT NULL,
    target integer,
    "manualCount" integer DEFAULT 0 NOT NULL,
    note character varying(255),
    "position" integer DEFAULT 0 NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: GoalMembers_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."GoalMembers_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: GoalMembers_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."GoalMembers_id_seq" OWNED BY public."GoalMembers".id;


--
-- Name: GoalPolos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."GoalPolos" (
    id integer NOT NULL,
    "goalId" integer NOT NULL,
    "poloId" integer NOT NULL,
    target integer,
    "manualCount" integer DEFAULT 0 NOT NULL,
    canceled integer DEFAULT 0 NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    monthly text,
    "manualMonthly" text,
    "updatedById" integer
);


--
-- Name: GoalPolos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."GoalPolos_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: GoalPolos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."GoalPolos_id_seq" OWNED BY public."GoalPolos".id;


--
-- Name: Goals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Goals" (
    id integer NOT NULL,
    title character varying(255),
    "startsOn" date NOT NULL,
    "endsOn" date NOT NULL,
    status character varying(255) DEFAULT 'active'::character varying NOT NULL,
    "createdBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "workDays" integer DEFAULT 5 NOT NULL,
    kind character varying(255) DEFAULT 'team'::character varying NOT NULL,
    "extraHolidays" text,
    "entryTerm" character varying(7)
);


--
-- Name: Goals_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Goals_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Goals_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Goals_id_seq" OWNED BY public."Goals".id;


--
-- Name: InstagramCommentActions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."InstagramCommentActions" (
    id integer NOT NULL,
    "whatsappId" integer NOT NULL,
    "triggerId" integer,
    "commentId" character varying(64) NOT NULL,
    "mediaId" character varying(64),
    "fromId" character varying(64) NOT NULL,
    username character varying(64),
    text text,
    "publicReply" text,
    "publicStatus" character varying(12) DEFAULT 'none'::character varying NOT NULL,
    "dmStatus" character varying(12) DEFAULT 'none'::character varying NOT NULL,
    error character varying(300),
    "flowId" integer,
    "flowStartedAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "followAskedAt" timestamp with time zone
);


--
-- Name: InstagramCommentActions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."InstagramCommentActions_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: InstagramCommentActions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."InstagramCommentActions_id_seq" OWNED BY public."InstagramCommentActions".id;


--
-- Name: InstagramComments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."InstagramComments" (
    id integer NOT NULL,
    "whatsappId" integer NOT NULL,
    "commentId" character varying(64) NOT NULL,
    "mediaId" character varying(64),
    "fromId" character varying(64) NOT NULL,
    username character varying(64),
    text text,
    "hideStatus" character varying(12) DEFAULT 'none'::character varying NOT NULL,
    "hiddenReason" character varying(20),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "publicReply" text,
    "publicReplyAt" timestamp with time zone,
    "privateReplyAt" timestamp with time zone,
    "repliedBy" integer
);


--
-- Name: InstagramComments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."InstagramComments_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: InstagramComments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."InstagramComments_id_seq" OWNED BY public."InstagramComments".id;


--
-- Name: InstitutionSettings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."InstitutionSettings" (
    "institutionId" integer NOT NULL,
    key character varying(120) NOT NULL,
    value text,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: Institutions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Institutions" (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    cnpj character varying(255),
    "logoFile" character varying(255),
    active boolean DEFAULT true NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "shortName" character varying(60),
    slug character varying(60),
    "brandColor" character varying(9),
    site character varying(200),
    "mailFromName" character varying(120),
    "mailFrom" character varying(200),
    footer character varying(400),
    "isDefault" boolean DEFAULT false NOT NULL
);


--
-- Name: Institutions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Institutions_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Institutions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Institutions_id_seq" OWNED BY public."Institutions".id;


--
-- Name: KbChunks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."KbChunks" (
    id integer NOT NULL,
    "documentId" integer NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    content text NOT NULL,
    "contentNorm" text NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    tsv tsvector GENERATED ALWAYS AS (to_tsvector('portuguese'::regconfig, "contentNorm")) STORED,
    embedding text
);


--
-- Name: KbChunks_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."KbChunks_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: KbChunks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."KbChunks_id_seq" OWNED BY public."KbChunks".id;


--
-- Name: KbDocuments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."KbDocuments" (
    id integer NOT NULL,
    title character varying(255) NOT NULL,
    kind character varying(255) DEFAULT 'doc'::character varying NOT NULL,
    source character varying(255) DEFAULT 'texto'::character varying NOT NULL,
    keywords text,
    content text NOT NULL,
    "agentId" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    topic character varying(80),
    "courseId" integer,
    "faqAction" character varying(255),
    "faqSector" character varying(255)
);


--
-- Name: KbDocuments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."KbDocuments_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: KbDocuments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."KbDocuments_id_seq" OWNED BY public."KbDocuments".id;


--
-- Name: LeadActivities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LeadActivities" (
    id integer NOT NULL,
    type character varying(255) NOT NULL,
    body text,
    meta text,
    "leadId" integer NOT NULL,
    "userId" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: LeadActivities_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."LeadActivities_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: LeadActivities_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."LeadActivities_id_seq" OWNED BY public."LeadActivities".id;


--
-- Name: LeadCommercials; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LeadCommercials" (
    id integer NOT NULL,
    "leadId" integer NOT NULL,
    "agentId" integer,
    "flowId" integer,
    slots text DEFAULT '{}'::text NOT NULL,
    temperature character varying(8) DEFAULT 'cold'::character varying NOT NULL,
    "commercialScore" integer DEFAULT 0 NOT NULL,
    "readyForProposal" boolean DEFAULT false NOT NULL,
    "nextAction" character varying(40),
    "lastIntent" character varying(40),
    "followUpReason" character varying(300),
    "followUpAt" timestamp with time zone,
    summary text,
    "stageKey" character varying(40),
    "lastNoteHash" character varying(40),
    "lastInboundAt" timestamp with time zone,
    "lastOutboundAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "readyForConsultant" boolean DEFAULT false NOT NULL
);


--
-- Name: LeadCommercials_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."LeadCommercials_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: LeadCommercials_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."LeadCommercials_id_seq" OWNED BY public."LeadCommercials".id;


--
-- Name: LeadDocuments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LeadDocuments" (
    id integer NOT NULL,
    "leadId" integer NOT NULL,
    name character varying(120) NOT NULL,
    status character varying(12) DEFAULT 'pending'::character varying NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    "receivedAt" timestamp with time zone,
    "receivedBy" integer,
    note text,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: LeadDocuments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."LeadDocuments_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: LeadDocuments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."LeadDocuments_id_seq" OWNED BY public."LeadDocuments".id;


--
-- Name: LeadEnrollments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LeadEnrollments" (
    id integer NOT NULL,
    "leadId" integer NOT NULL,
    "ownerId" integer,
    "poloId" integer,
    "tutorId" integer,
    "actorId" integer,
    "courseId" integer,
    "courseName" character varying(200),
    note text,
    "enrolledAt" timestamp with time zone NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    rgm character varying(40)
);


--
-- Name: LeadEnrollments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."LeadEnrollments_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: LeadEnrollments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."LeadEnrollments_id_seq" OWNED BY public."LeadEnrollments".id;


--
-- Name: LeadFieldDefs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LeadFieldDefs" (
    id integer NOT NULL,
    code character varying(40) NOT NULL,
    name character varying(80) NOT NULL,
    type character varying(16) DEFAULT 'text'::character varying NOT NULL,
    options jsonb DEFAULT '[]'::jsonb NOT NULL,
    "group" character varying(60),
    "position" integer DEFAULT 0 NOT NULL,
    "requiredStageIds" jsonb DEFAULT '[]'::jsonb NOT NULL,
    active boolean DEFAULT true NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: LeadFieldDefs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."LeadFieldDefs_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: LeadFieldDefs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."LeadFieldDefs_id_seq" OWNED BY public."LeadFieldDefs".id;


--
-- Name: LeadMagnetSubmissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LeadMagnetSubmissions" (
    id integer NOT NULL,
    "leadId" integer,
    "phoneHash" character varying(64) NOT NULL,
    "courseId" integer,
    "analysisId" integer,
    status character varying(20) NOT NULL,
    confirmation character varying(20),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: LeadMagnetSubmissions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."LeadMagnetSubmissions_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: LeadMagnetSubmissions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."LeadMagnetSubmissions_id_seq" OWNED BY public."LeadMagnetSubmissions".id;


--
-- Name: LeadPilots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LeadPilots" (
    id integer NOT NULL,
    "leadId" integer NOT NULL,
    "ticketId" integer,
    step integer DEFAULT 0 NOT NULL,
    status character varying(12) DEFAULT 'active'::character varying NOT NULL,
    "stopReason" character varying(40),
    "nextDueAt" timestamp with time zone,
    "lastSentAt" timestamp with time zone,
    "startedAt" timestamp with time zone NOT NULL,
    "endedAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: LeadPilots_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."LeadPilots_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: LeadPilots_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."LeadPilots_id_seq" OWNED BY public."LeadPilots".id;


--
-- Name: LeadReminderLogs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LeadReminderLogs" (
    id integer NOT NULL,
    "leadId" integer NOT NULL,
    key character varying(120) NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: LeadReminderLogs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."LeadReminderLogs_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: LeadReminderLogs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."LeadReminderLogs_id_seq" OWNED BY public."LeadReminderLogs".id;


--
-- Name: LeadStages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LeadStages" (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    color character varying(255) NOT NULL,
    type character varying(255) DEFAULT 'open'::character varying NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "pipelineId" integer,
    guide text,
    "staleDays" integer,
    "requiredTaskTypes" jsonb DEFAULT '[]'::jsonb NOT NULL
);


--
-- Name: LeadStages_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."LeadStages_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: LeadStages_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."LeadStages_id_seq" OWNED BY public."LeadStages".id;


--
-- Name: LeadTags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LeadTags" (
    "leadId" integer NOT NULL,
    "tagId" integer NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: LeadTasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LeadTasks" (
    id integer NOT NULL,
    title character varying(255) NOT NULL,
    type character varying(255) DEFAULT 'ligar'::character varying NOT NULL,
    "dueAt" timestamp with time zone NOT NULL,
    "doneAt" timestamp with time zone,
    "notifiedAt" timestamp with time zone,
    "leadId" integer,
    "userId" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "doneById" integer,
    "automationKey" character varying(200),
    kind character varying(30) DEFAULT 'manual'::character varying NOT NULL,
    priority character varying(10) DEFAULT 'normal'::character varying NOT NULL,
    "ticketId" integer,
    "createdById" integer,
    "closedReason" character varying(40),
    note text
);


--
-- Name: LeadTasks_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."LeadTasks_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: LeadTasks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."LeadTasks_id_seq" OWNED BY public."LeadTasks".id;


--
-- Name: Leads; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Leads" (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    phone character varying(255),
    email character varying(255),
    city character varying(255),
    state character varying(255),
    modality character varying(255),
    shift character varying(255),
    "entryTerm" character varying(255),
    "educationLevel" character varying(255),
    "enemScore" integer,
    financing character varying(255),
    source character varying(255),
    channel character varying(255),
    "utmSource" character varying(255),
    "utmMedium" character varying(255),
    "utmCampaign" character varying(255),
    score integer DEFAULT 0 NOT NULL,
    "lostReason" character varying(255),
    "lostNote" text,
    "wonAt" timestamp with time zone,
    "lostAt" timestamp with time zone,
    "firstContactAt" timestamp with time zone,
    "lastContactAt" timestamp with time zone,
    "lastInboundAt" timestamp with time zone,
    "nextFollowUpAt" timestamp with time zone,
    "consentAt" timestamp with time zone,
    notes text,
    "courseId" integer,
    "stageId" integer NOT NULL,
    "ownerId" integer,
    "contactId" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    cpf text,
    "admissionType" character varying(255),
    "entrySemester" integer DEFAULT 1 NOT NULL,
    "decisionTimeline" character varying(255),
    motivation character varying(255),
    "extraSemesters" integer DEFAULT 0 NOT NULL,
    "poloId" integer,
    "onboardingStatus" character varying(255) DEFAULT 'none'::character varying NOT NULL,
    "onboardingTutorId" integer,
    "enrolledAt" timestamp with time zone,
    "onboardingStartedAt" timestamp with time zone,
    "onboardingDoneAt" timestamp with time zone,
    "onboardingAlertAt" timestamp with time zone,
    "indicatedBy" integer,
    "isHistorical" boolean DEFAULT false NOT NULL,
    "slaAlertedAt" timestamp with time zone,
    "affiliateId" integer,
    "reenrolledTerm" character varying(10),
    "reenrolledAt" timestamp with time zone,
    "onboardingChecklist" text,
    "practicePoloId" integer,
    rgm character varying(40),
    "institutionId" integer,
    "poloSource" character varying(20),
    "recoveryState" character varying(20),
    "recoveryAt" timestamp with time zone,
    "recoveryReason" character varying(160),
    "recoveryObjection" character varying(20),
    "courseLevel" character varying(40),
    "recoveryStage" character varying(160),
    "recoveryPending" text,
    "serviceTip" text,
    "rgmSuggested" character varying(40),
    "enrolledAtSuggested" timestamp with time zone,
    "firstMessageAt" timestamp with time zone,
    origin character varying(20) DEFAULT 'novo'::character varying NOT NULL,
    "adSourceId" character varying(120),
    "adHeadline" character varying(255),
    "adSourceUrl" character varying(1000),
    "adSourceType" character varying(40),
    "ctwaClid" character varying(255),
    "adAt" timestamp with time zone,
    "cpfHash" character varying(64),
    "customFields" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "pipelineId" integer,
    "utmContent" character varying(120),
    "utmTerm" character varying(120),
    fbclid character varying(120),
    gclid character varying(120),
    "winChance" integer,
    "winReasons" text
);


--
-- Name: Leads_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Leads_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Leads_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Leads_id_seq" OWNED BY public."Leads".id;


--
-- Name: MarketingSpends; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MarketingSpends" (
    id integer NOT NULL,
    month character varying(7) NOT NULL,
    source character varying(80) NOT NULL,
    campaign character varying(120),
    amount numeric(12,2) DEFAULT 0 NOT NULL,
    note text,
    "createdBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "poloId" integer,
    "institutionId" integer
);


--
-- Name: MarketingSpends_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."MarketingSpends_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: MarketingSpends_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."MarketingSpends_id_seq" OWNED BY public."MarketingSpends".id;


--
-- Name: McpOAuthClients; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."McpOAuthClients" (
    id integer NOT NULL,
    "clientId" character varying(64) NOT NULL,
    name character varying(100) NOT NULL,
    "redirectUris" jsonb NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: McpOAuthClients_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."McpOAuthClients_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: McpOAuthClients_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."McpOAuthClients_id_seq" OWNED BY public."McpOAuthClients".id;


--
-- Name: McpOAuthCodes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."McpOAuthCodes" (
    id integer NOT NULL,
    "codeHash" character varying(64) NOT NULL,
    "clientId" integer NOT NULL,
    "userId" integer NOT NULL,
    "redirectUri" text NOT NULL,
    "codeChallenge" character varying(128) NOT NULL,
    scopes character varying(100) NOT NULL,
    resource text NOT NULL,
    "expiresAt" timestamp with time zone NOT NULL,
    "usedAt" timestamp with time zone,
    "grantId" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: McpOAuthCodes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."McpOAuthCodes_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: McpOAuthCodes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."McpOAuthCodes_id_seq" OWNED BY public."McpOAuthCodes".id;


--
-- Name: McpOAuthGrants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."McpOAuthGrants" (
    id integer NOT NULL,
    "clientId" integer NOT NULL,
    "userId" integer NOT NULL,
    scopes character varying(100) NOT NULL,
    resource text NOT NULL,
    "lastUsedAt" timestamp with time zone,
    "revokedAt" timestamp with time zone,
    "revokedBy" integer,
    "revokedReason" character varying(40),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: McpOAuthGrants_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."McpOAuthGrants_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: McpOAuthGrants_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."McpOAuthGrants_id_seq" OWNED BY public."McpOAuthGrants".id;


--
-- Name: McpOAuthTokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."McpOAuthTokens" (
    id integer NOT NULL,
    "grantId" integer NOT NULL,
    kind character varying(10) NOT NULL,
    "tokenHash" character varying(64) NOT NULL,
    "expiresAt" timestamp with time zone NOT NULL,
    "usedAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: McpOAuthTokens_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."McpOAuthTokens_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: McpOAuthTokens_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."McpOAuthTokens_id_seq" OWNED BY public."McpOAuthTokens".id;


--
-- Name: Messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Messages" (
    id character varying(255) NOT NULL,
    body text NOT NULL,
    ack integer DEFAULT 0 NOT NULL,
    read boolean DEFAULT false NOT NULL,
    "mediaType" character varying(255),
    "mediaUrl" text,
    "ticketId" integer NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "fromMe" boolean DEFAULT false NOT NULL,
    "isDeleted" boolean DEFAULT false NOT NULL,
    "contactId" integer,
    "quotedMsgId" character varying(255),
    starred boolean DEFAULT false NOT NULL,
    reactions text,
    "isEdited" boolean DEFAULT false NOT NULL,
    "isGif" boolean DEFAULT false NOT NULL,
    transcript text,
    "mediaPurgedAt" timestamp with time zone,
    "bodyPurgedAt" timestamp with time zone,
    "transcribeTriedAt" timestamp with time zone,
    "isForwarded" boolean DEFAULT false NOT NULL,
    "authorUserId" integer,
    "financeBilletId" integer,
    "failCode" integer
);


--
-- Name: MetaConversionEvents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MetaConversionEvents" (
    id integer NOT NULL,
    "eventId" character varying(80) NOT NULL,
    "eventName" character varying(40) NOT NULL,
    "leadId" integer,
    payload text NOT NULL,
    value numeric(10,2),
    test boolean DEFAULT false NOT NULL,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    "nextAttemptAt" timestamp with time zone,
    "claimedAt" timestamp with time zone,
    "sentAt" timestamp with time zone,
    "lastError" character varying(500),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: MetaConversionEvents_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."MetaConversionEvents_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: MetaConversionEvents_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."MetaConversionEvents_id_seq" OWNED BY public."MetaConversionEvents".id;


--
-- Name: MetaWebhookEvents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MetaWebhookEvents" (
    id integer NOT NULL,
    key character varying(80) NOT NULL,
    "whatsappId" integer,
    body text NOT NULL,
    status character varying(16) DEFAULT 'pending'::character varying NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    "nextAt" timestamp with time zone,
    error text,
    "processedAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: MetaWebhookEvents_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."MetaWebhookEvents_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: MetaWebhookEvents_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."MetaWebhookEvents_id_seq" OWNED BY public."MetaWebhookEvents".id;


--
-- Name: Notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Notifications" (
    id integer NOT NULL,
    "userId" integer NOT NULL,
    kind character varying(40) NOT NULL,
    level character varying(10) DEFAULT 'info'::character varying NOT NULL,
    title character varying(160) NOT NULL,
    body character varying(1000),
    link character varying(200),
    "dedupeKey" character varying(160),
    "readAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "clearedAt" timestamp with time zone
);


--
-- Name: Notifications_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Notifications_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Notifications_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Notifications_id_seq" OWNED BY public."Notifications".id;


--
-- Name: NpsSurveys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."NpsSurveys" (
    id integer NOT NULL,
    "leadId" integer NOT NULL,
    "contactId" integer,
    kind character varying(12) NOT NULL,
    status character varying(10) DEFAULT 'sent'::character varying NOT NULL,
    score integer,
    comment text,
    "awaitingComment" boolean DEFAULT false NOT NULL,
    "sentAt" timestamp with time zone NOT NULL,
    "answeredAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "scoreGroup" character varying(10),
    "whatsappId" integer
);


--
-- Name: NpsSurveys_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."NpsSurveys_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: NpsSurveys_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."NpsSurveys_id_seq" OWNED BY public."NpsSurveys".id;


--
-- Name: OpenbotInsights; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."OpenbotInsights" (
    id integer NOT NULL,
    "tokenId" integer,
    kind character varying(40) NOT NULL,
    level character varying(10) DEFAULT 'info'::character varying NOT NULL,
    title character varying(120) NOT NULL,
    body character varying(400) NOT NULL,
    link character varying(200),
    "dedupeKey" character varying(160) NOT NULL,
    source character varying(20) DEFAULT 'OpenBot'::character varying NOT NULL,
    "expiresAt" timestamp with time zone NOT NULL,
    "resolvedAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: OpenbotInsights_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."OpenbotInsights_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: OpenbotInsights_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."OpenbotInsights_id_seq" OWNED BY public."OpenbotInsights".id;


--
-- Name: OutboundDeliveries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."OutboundDeliveries" (
    id integer NOT NULL,
    key character varying(200) NOT NULL,
    "ticketId" integer,
    "contactId" integer NOT NULL,
    "whatsappId" integer NOT NULL,
    channel character varying(255) NOT NULL,
    status character varying(255) DEFAULT 'sending'::character varying NOT NULL,
    "externalId" character varying(255),
    error text,
    "estimatedUsd" numeric(14,8),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    category character varying(20),
    "userId" integer,
    automated boolean DEFAULT false NOT NULL
);


--
-- Name: OutboundDeliveries_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."OutboundDeliveries_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: OutboundDeliveries_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."OutboundDeliveries_id_seq" OWNED BY public."OutboundDeliveries".id;


--
-- Name: OutboundMessages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."OutboundMessages" (
    id integer NOT NULL,
    "ticketId" integer NOT NULL,
    "userId" integer NOT NULL,
    "clientKey" character varying(255) NOT NULL,
    payload json NOT NULL,
    status character varying(255) DEFAULT 'pending'::character varying NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    "nextAttemptAt" timestamp with time zone,
    "lockedAt" timestamp with time zone,
    "providerMsgId" character varying(255),
    error text,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "sentAt" timestamp with time zone
);


--
-- Name: OutboundMessages_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."OutboundMessages_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: OutboundMessages_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."OutboundMessages_id_seq" OWNED BY public."OutboundMessages".id;


--
-- Name: PasswordResets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PasswordResets" (
    id integer NOT NULL,
    "userId" integer NOT NULL,
    "tokenHash" character varying(64) NOT NULL,
    "expiresAt" timestamp with time zone NOT NULL,
    "usedAt" timestamp with time zone,
    "requestIp" character varying(64),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    purpose character varying(10) DEFAULT 'reset'::character varying NOT NULL
);


--
-- Name: PasswordResets_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."PasswordResets_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: PasswordResets_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."PasswordResets_id_seq" OWNED BY public."PasswordResets".id;


--
-- Name: Payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Payments" (
    id integer NOT NULL,
    provider character varying(255) DEFAULT 'efi'::character varying NOT NULL,
    kind character varying(255) DEFAULT 'matricula'::character varying NOT NULL,
    txid character varying(255) NOT NULL,
    amount numeric(10,2) NOT NULL,
    status character varying(255) DEFAULT 'pending'::character varying NOT NULL,
    description character varying(255),
    "pixCopiaECola" text,
    "qrImage" text,
    "locationUrl" text,
    "expiresAt" timestamp with time zone,
    "paidAt" timestamp with time zone,
    "paidAmount" numeric(10,2),
    "endToEndId" character varying(255),
    "lastError" text,
    "leadId" integer NOT NULL,
    "proposalId" integer,
    "createdBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    method character varying(255) DEFAULT 'pix'::character varying NOT NULL,
    "chargeId" character varying(255),
    "dueDate" date,
    "generateAt" timestamp with time zone,
    barcode text,
    "billetLink" text,
    "pdfLink" text,
    "recipientUserId" integer,
    "recipientCode" character varying(255),
    "splitPct" integer,
    "reminderTaskId" integer,
    "commissionSettledAt" timestamp with time zone,
    "commissionSettledBy" integer,
    "commissionNote" text,
    "platformFeePct" numeric(5,2),
    "platformFeeAmount" numeric(10,2),
    "platformFeeMode" character varying(10),
    "refundedAt" timestamp with time zone,
    "refundSource" character varying(10),
    "poloId" integer,
    "poloCode" character varying(255),
    "poloPct" integer DEFAULT 0 NOT NULL
);


--
-- Name: Payments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Payments_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Payments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Payments_id_seq" OWNED BY public."Payments".id;


--
-- Name: Pipelines; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Pipelines" (
    id integer NOT NULL,
    name character varying(60) NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    "isDefault" boolean DEFAULT false NOT NULL,
    "courseLevels" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    card jsonb
);


--
-- Name: Pipelines_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Pipelines_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Pipelines_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Pipelines_id_seq" OWNED BY public."Pipelines".id;


--
-- Name: PoloCourseOffers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PoloCourseOffers" (
    id integer NOT NULL,
    "poloId" integer NOT NULL,
    "courseId" integer NOT NULL,
    modality character varying(20) NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    CONSTRAINT polo_course_offers_modality CHECK (((modality)::text = ANY ((ARRAY['ead'::character varying, 'semipresencial'::character varying])::text[])))
);


--
-- Name: PoloCourseOffers_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."PoloCourseOffers_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: PoloCourseOffers_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."PoloCourseOffers_id_seq" OWNED BY public."PoloCourseOffers".id;


--
-- Name: PoloCoverages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PoloCoverages" (
    id integer NOT NULL,
    "poloId" integer NOT NULL,
    city character varying(255) NOT NULL,
    "cityKey" character varying(255) NOT NULL,
    state character varying(2),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: PoloCoverages_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."PoloCoverages_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: PoloCoverages_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."PoloCoverages_id_seq" OWNED BY public."PoloCoverages".id;


--
-- Name: PoloInstitutions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PoloInstitutions" (
    "poloId" integer NOT NULL,
    "institutionId" integer NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: PoloMembers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PoloMembers" (
    id integer NOT NULL,
    "poloId" integer NOT NULL,
    "userId" integer NOT NULL,
    role character varying(255) NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: PoloMembers_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."PoloMembers_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: PoloMembers_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."PoloMembers_id_seq" OWNED BY public."PoloMembers".id;


--
-- Name: PoloPageLinks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PoloPageLinks" (
    id integer NOT NULL,
    "pageId" integer NOT NULL,
    kind character varying(12) DEFAULT 'custom'::character varying NOT NULL,
    label character varying(80) NOT NULL,
    url character varying(500),
    "position" integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    clicks integer DEFAULT 0 NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: PoloPageLinks_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."PoloPageLinks_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: PoloPageLinks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."PoloPageLinks_id_seq" OWNED BY public."PoloPageLinks".id;


--
-- Name: PoloPageSubmissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PoloPageSubmissions" (
    id integer NOT NULL,
    "pageId" integer NOT NULL,
    "leadId" integer,
    "phoneHash" character varying(64) NOT NULL,
    created boolean DEFAULT true NOT NULL,
    welcome character varying(12) DEFAULT 'off'::character varying NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: PoloPageSubmissions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."PoloPageSubmissions_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: PoloPageSubmissions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."PoloPageSubmissions_id_seq" OWNED BY public."PoloPageSubmissions".id;


--
-- Name: PoloPages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PoloPages" (
    id integer NOT NULL,
    "poloId" integer NOT NULL,
    "institutionId" integer,
    slug character varying(60) NOT NULL,
    title character varying(120) NOT NULL,
    intro text,
    "courseId" integer,
    color character varying(9),
    "captureEnabled" boolean DEFAULT true NOT NULL,
    "linksEnabled" boolean DEFAULT true NOT NULL,
    "welcomeEnabled" boolean DEFAULT false NOT NULL,
    "welcomeTemplate" character varying(512),
    "welcomeLanguage" character varying(12) DEFAULT 'pt_BR'::character varying NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "coverUrl" character varying(120),
    address character varying(200),
    "mapsUrl" character varying(500),
    hours character varying(200),
    highlights jsonb,
    faq jsonb,
    views integer DEFAULT 0 NOT NULL
);


--
-- Name: PoloPages_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."PoloPages_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: PoloPages_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."PoloPages_id_seq" OWNED BY public."PoloPages".id;


--
-- Name: Polos; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Polos" (
    id integer NOT NULL,
    code character varying(255),
    name character varying(255) NOT NULL,
    city character varying(255),
    state character varying(2),
    active boolean DEFAULT true NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "enrollsSemipresencial" boolean DEFAULT false NOT NULL,
    "enrollPoloId" integer,
    "financeContact" character varying(120),
    "siaaCode" character varying(20),
    "efiPayeeCode" character varying(255),
    "efiSplitPct" integer DEFAULT 0 NOT NULL,
    "billetDeskWhatsappId" integer,
    "billetDeskBy" integer,
    "billetDeskAt" timestamp with time zone
);


--
-- Name: Polos_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Polos_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Polos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Polos_id_seq" OWNED BY public."Polos".id;


--
-- Name: ProposalTemplateInstitutions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ProposalTemplateInstitutions" (
    id integer NOT NULL,
    "templateId" integer NOT NULL,
    "institutionId" integer NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: ProposalTemplateInstitutions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ProposalTemplateInstitutions_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ProposalTemplateInstitutions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ProposalTemplateInstitutions_id_seq" OWNED BY public."ProposalTemplateInstitutions".id;


--
-- Name: ProposalTemplates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ProposalTemplates" (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    "institutionId" integer,
    "enrollmentFee" numeric(10,2) DEFAULT 0 NOT NULL,
    "dueDay" integer DEFAULT 10 NOT NULL,
    installments integer DEFAULT 6 NOT NULL,
    "punctualityPct" integer DEFAULT 25 NOT NULL,
    "lateFee1Pct" integer DEFAULT 15 NOT NULL,
    "lateFee2Pct" integer DEFAULT 25 NOT NULL,
    "annualMin" numeric(5,2) DEFAULT 5 NOT NULL,
    "annualMax" numeric(5,2) DEFAULT 11 NOT NULL,
    "semestralSchedule" text NOT NULL,
    "bolsaFirst" numeric(5,2) DEFAULT 0 NOT NULL,
    "bolsaNext" numeric(5,2) DEFAULT 0 NOT NULL,
    "bolsaNote" text,
    observation text,
    disclaimer text,
    "finalMessage" text,
    "isDefault" boolean DEFAULT false NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "installmentsFixed" integer,
    "hasRegression" boolean DEFAULT true NOT NULL,
    "hasAdjustment" boolean DEFAULT true NOT NULL,
    "fixedUntilEnd" boolean DEFAULT false NOT NULL,
    "firstExempt" boolean DEFAULT false NOT NULL,
    "waIntro" text,
    "waClosing" text,
    active boolean DEFAULT true NOT NULL,
    "planType" character varying(20) DEFAULT 'semestral'::character varying NOT NULL,
    "installmentsByDuration" text,
    "certificationFee" numeric(10,2) DEFAULT 0 NOT NULL,
    "chargeCertification" boolean DEFAULT false NOT NULL,
    "pixDiscountPct" numeric(5,2) DEFAULT 0 NOT NULL,
    "cardMaxInstallments" integer DEFAULT 12 NOT NULL,
    "cardRatePct" numeric(5,2) DEFAULT 0 NOT NULL,
    "cardPassInterest" boolean DEFAULT true NOT NULL,
    "courseLevels" text
);


--
-- Name: ProposalTemplates_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ProposalTemplates_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ProposalTemplates_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ProposalTemplates_id_seq" OWNED BY public."ProposalTemplates".id;


--
-- Name: Proposals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Proposals" (
    id integer NOT NULL,
    token character varying(255) NOT NULL,
    status character varying(255) DEFAULT 'draft'::character varying NOT NULL,
    "courseName" character varying(255),
    "grossFee" numeric(10,2) NOT NULL,
    "firstMonthly" numeric(10,2) NOT NULL,
    "bolsaPct" numeric(5,2) NOT NULL,
    params text NOT NULL,
    "sentAt" timestamp with time zone,
    "viewedAt" timestamp with time zone,
    "leadId" integer,
    "courseId" integer,
    "templateId" integer,
    "institutionId" integer,
    "createdBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "affiliateId" integer,
    "validUntil" date,
    "recipientName" character varying(120),
    "recipientCpf" text,
    "recipientPhone" character varying(20),
    "recipientOwnerId" integer,
    "recipientContactId" integer,
    "recipientCpfHash" character varying(64),
    "viewCount" integer DEFAULT 0 NOT NULL,
    "lastViewedAt" timestamp with time zone
);


--
-- Name: Proposals_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Proposals_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Proposals_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Proposals_id_seq" OWNED BY public."Proposals".id;


--
-- Name: Queues; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Queues" (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    color character varying(255) NOT NULL,
    "greetingMessage" text,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "autoAssign" character varying(255) DEFAULT 'none'::character varying NOT NULL,
    "poloId" integer,
    role character varying(255)
);


--
-- Name: Queues_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Queues_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Queues_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Queues_id_seq" OWNED BY public."Queues".id;


--
-- Name: QuickAnswers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."QuickAnswers" (
    id integer NOT NULL,
    shortcut text NOT NULL,
    message text NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "userId" integer,
    "mediaPath" character varying(255),
    "mediaType" character varying(255),
    "mediaName" character varying(255)
);


--
-- Name: QuickAnswers_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."QuickAnswers_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: QuickAnswers_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."QuickAnswers_id_seq" OWNED BY public."QuickAnswers".id;


--
-- Name: RefreshSessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."RefreshSessions" (
    id character varying(36) NOT NULL,
    "userId" integer NOT NULL,
    family character varying(36) NOT NULL,
    "usedAt" timestamp with time zone,
    "revokedAt" timestamp with time zone,
    "expiresAt" timestamp with time zone NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: RegulatoryNorms; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."RegulatoryNorms" (
    id integer NOT NULL,
    key character varying(80) NOT NULL,
    title character varying(240) NOT NULL,
    number character varying(160) NOT NULL,
    kind character varying(20) NOT NULL,
    "publishedAt" date,
    "sourceUrl" character varying(500),
    summary text NOT NULL,
    status character varying(20) DEFAULT 'vigente'::character varying NOT NULL,
    amendments text,
    "reviewedAt" timestamp with time zone,
    "reviewedBy" integer,
    "fromSystem" boolean DEFAULT true NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: RegulatoryNorms_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."RegulatoryNorms_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: RegulatoryNorms_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."RegulatoryNorms_id_seq" OWNED BY public."RegulatoryNorms".id;


--
-- Name: ResellerBillings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ResellerBillings" (
    id integer NOT NULL,
    slug character varying(30) NOT NULL,
    plano character varying(20),
    "valorPorPolo" numeric(10,2) DEFAULT 0 NOT NULL,
    "minimoPolos" integer DEFAULT 1 NOT NULL,
    "diaVencimento" integer DEFAULT 10 NOT NULL,
    "pagadorNome" character varying(160),
    "pagadorDocumento" character varying(20),
    "pagadorEmail" character varying(160),
    "responsavelNome" character varying(160),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: ResellerBillings_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ResellerBillings_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ResellerBillings_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ResellerBillings_id_seq" OWNED BY public."ResellerBillings".id;


--
-- Name: ResellerInvoices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ResellerInvoices" (
    id integer NOT NULL,
    slug character varying(30) NOT NULL,
    mes character varying(7) NOT NULL,
    polos integer DEFAULT 0 NOT NULL,
    mensalidade numeric(10,2) DEFAULT 0 NOT NULL,
    "aFaturar" numeric(10,2) DEFAULT 0 NOT NULL,
    creditos numeric(10,2) DEFAULT 0 NOT NULL,
    total numeric(10,2) DEFAULT 0 NOT NULL,
    status character varying(12) DEFAULT 'pendente'::character varying NOT NULL,
    "dueDate" date,
    "chargeId" character varying(40),
    "billetLink" text,
    barcode character varying(80),
    "pixCopiaECola" text,
    "paidAt" timestamp with time zone,
    "warnedAt" timestamp with time zone,
    "suspendSuggestedAt" timestamp with time zone,
    "suspendedAt" timestamp with time zone,
    "lastError" text,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: ResellerInvoices_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ResellerInvoices_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ResellerInvoices_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ResellerInvoices_id_seq" OWNED BY public."ResellerInvoices".id;


--
-- Name: ResellerPlanLogs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ResellerPlanLogs" (
    id integer NOT NULL,
    "planId" character varying(16) NOT NULL,
    field character varying(16) NOT NULL,
    "fromValue" character varying(24),
    "toValue" character varying(24),
    "actorId" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: ResellerPlanLogs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."ResellerPlanLogs_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ResellerPlanLogs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."ResellerPlanLogs_id_seq" OWNED BY public."ResellerPlanLogs".id;


--
-- Name: ResellerPlans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ResellerPlans" (
    "planId" character varying(16) NOT NULL,
    "monthlyCents" integer,
    "setupCents" integer,
    "extraUserCents" integer,
    users integer,
    polos integer,
    qr integer,
    official integer,
    "aiCredits" integer,
    "updatedBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: RetentionContacts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."RetentionContacts" (
    id integer NOT NULL,
    "leadId" integer NOT NULL,
    "userId" integer,
    outcome character varying(20) NOT NULL,
    note text,
    "snoozeUntil" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: RetentionContacts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."RetentionContacts_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: RetentionContacts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."RetentionContacts_id_seq" OWNED BY public."RetentionContacts".id;


--
-- Name: RetentionMessages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."RetentionMessages" (
    id integer NOT NULL,
    "leadId" integer,
    "contactId" integer,
    name character varying(160),
    number character varying(40),
    kind character varying(10) NOT NULL,
    body text NOT NULL,
    "surveyId" integer,
    "userId" integer,
    status character varying(8) DEFAULT 'sent'::character varying NOT NULL,
    error text,
    "withButtons" boolean DEFAULT false NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "whatsappId" integer
);


--
-- Name: RetentionMessages_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."RetentionMessages_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: RetentionMessages_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."RetentionMessages_id_seq" OWNED BY public."RetentionMessages".id;


--
-- Name: Schedules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Schedules" (
    id integer NOT NULL,
    body text NOT NULL,
    "mediaUrl" character varying(255),
    "sendAt" timestamp with time zone NOT NULL,
    status character varying(255) DEFAULT 'pending'::character varying NOT NULL,
    error text,
    "sentAt" timestamp with time zone,
    "contactId" integer NOT NULL,
    "ticketId" integer,
    "whatsappId" integer,
    "userId" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    steps json,
    "stepsDone" integer DEFAULT 0 NOT NULL
);


--
-- Name: Schedules_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Schedules_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Schedules_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Schedules_id_seq" OWNED BY public."Schedules".id;


--
-- Name: SendReleases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."SendReleases" (
    id integer NOT NULL,
    "userId" integer NOT NULL,
    month character varying(7) NOT NULL,
    requested integer NOT NULL,
    reason text NOT NULL,
    context jsonb,
    status character varying(10) DEFAULT 'pending'::character varying NOT NULL,
    granted integer,
    "decidedBy" integer,
    "decidedAt" timestamp with time zone,
    "decisionNote" character varying(300),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: SendReleases_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."SendReleases_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: SendReleases_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."SendReleases_id_seq" OWNED BY public."SendReleases".id;


--
-- Name: SequelizeMeta; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."SequelizeMeta" (
    name character varying(255) NOT NULL
);


--
-- Name: Settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Settings" (
    key character varying(255) NOT NULL,
    value text NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: SiteStats; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."SiteStats" (
    id integer NOT NULL,
    day date NOT NULL,
    event character varying(20) NOT NULL,
    source character varying(40) NOT NULL,
    count integer DEFAULT 0 NOT NULL
);


--
-- Name: SiteStats_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."SiteStats_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: SiteStats_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."SiteStats_id_seq" OWNED BY public."SiteStats".id;


--
-- Name: SocialAccounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."SocialAccounts" (
    id integer NOT NULL,
    network character varying(20) NOT NULL,
    "externalId" character varying(128) NOT NULL,
    name character varying(120),
    "avatarUrl" character varying(600),
    config text DEFAULT '{}'::text NOT NULL,
    status character varying(20) DEFAULT 'CONNECTED'::character varying NOT NULL,
    "ownerId" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: SocialAccounts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."SocialAccounts_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: SocialAccounts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."SocialAccounts_id_seq" OWNED BY public."SocialAccounts".id;


--
-- Name: SocialPosts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."SocialPosts" (
    id integer NOT NULL,
    network character varying(20) DEFAULT 'instagram'::character varying NOT NULL,
    "whatsappId" integer,
    kind character varying(20) DEFAULT 'image'::character varying NOT NULL,
    caption text,
    "firstComment" text,
    media text DEFAULT '[]'::text NOT NULL,
    options text DEFAULT '{}'::text NOT NULL,
    status character varying(12) DEFAULT 'draft'::character varying NOT NULL,
    "scheduledAt" timestamp with time zone,
    "publishedAt" timestamp with time zone,
    "externalId" character varying(64),
    permalink character varying(300),
    error character varying(500),
    "firstCommentStatus" character varying(12) DEFAULT 'none'::character varying NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    "nextAttemptAt" timestamp with time zone,
    "claimedAt" timestamp with time zone,
    progress text DEFAULT '{}'::text NOT NULL,
    "poloId" integer,
    "createdBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    automation text,
    "triggerId" integer,
    "accountId" integer,
    "groupId" character varying(36)
);


--
-- Name: SocialPosts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."SocialPosts_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: SocialPosts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."SocialPosts_id_seq" OWNED BY public."SocialPosts".id;


--
-- Name: StageAutomationRuns; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."StageAutomationRuns" (
    id integer NOT NULL,
    "automationId" integer NOT NULL,
    "leadId" integer NOT NULL,
    "dueAt" timestamp with time zone NOT NULL,
    status character varying(12) DEFAULT 'pending'::character varying NOT NULL,
    note character varying(200),
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: StageAutomationRuns_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."StageAutomationRuns_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: StageAutomationRuns_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."StageAutomationRuns_id_seq" OWNED BY public."StageAutomationRuns".id;


--
-- Name: StageAutomations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."StageAutomations" (
    id integer NOT NULL,
    "stageId" integer NOT NULL,
    "when" character varying(16) DEFAULT 'enter'::character varying NOT NULL,
    "delayMinutes" integer DEFAULT 0 NOT NULL,
    conditions jsonb DEFAULT '{}'::jsonb NOT NULL,
    action character varying(24) NOT NULL,
    params jsonb DEFAULT '{}'::jsonb NOT NULL,
    active boolean DEFAULT true NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    "runCount" integer DEFAULT 0 NOT NULL,
    "lastRunAt" timestamp with time zone,
    "createdBy" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: StageAutomations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."StageAutomations_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: StageAutomations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."StageAutomations_id_seq" OWNED BY public."StageAutomations".id;


--
-- Name: StageSuggestions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."StageSuggestions" (
    id integer NOT NULL,
    "leadId" integer NOT NULL,
    kind character varying(12) DEFAULT 'move'::character varying NOT NULL,
    "fromStageId" integer,
    "toStageId" integer,
    "toKey" character varying(40),
    "lostReason" character varying(120),
    source character varying(20) NOT NULL,
    reason character varying(300),
    evidence character varying(300),
    certainty character varying(8),
    status character varying(12) DEFAULT 'pending'::character varying NOT NULL,
    "decidedBy" integer,
    "decidedAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: StageSuggestions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."StageSuggestions_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: StageSuggestions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."StageSuggestions_id_seq" OWNED BY public."StageSuggestions".id;


--
-- Name: StudentTokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."StudentTokens" (
    id integer NOT NULL,
    "studentId" integer NOT NULL,
    kind character varying(12) NOT NULL,
    "tokenHash" character varying(64) NOT NULL,
    "expiresAt" timestamp with time zone NOT NULL,
    "usedAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: StudentTokens_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."StudentTokens_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: StudentTokens_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."StudentTokens_id_seq" OWNED BY public."StudentTokens".id;


--
-- Name: Students; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Students" (
    id integer NOT NULL,
    rgm character varying(40) NOT NULL,
    name character varying(160) NOT NULL,
    email character varying(160),
    phone character varying(40),
    "courseName" character varying(200),
    "poloId" integer,
    "responsibleUserId" integer,
    "leadId" integer,
    "passwordHash" character varying(255),
    "activatedAt" timestamp with time zone,
    "blockedAt" timestamp with time zone,
    "sessionVersion" integer DEFAULT 0 NOT NULL,
    "lastLoginAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "academicEmail" character varying(160),
    "accessSentAt" timestamp with time zone,
    "siaaStatusCode" character varying(10),
    "siaaStatusText" character varying(60),
    "siaaTerm" character varying(7),
    "siaaStatusAt" timestamp with time zone,
    "siaaStatusMonth" character varying(7),
    "financeActiveOverride" boolean,
    "financeOverrideBy" integer,
    "financeOverrideAt" timestamp with time zone,
    "financeOverrideNote" character varying(200),
    "whatsappOptInAt" timestamp with time zone,
    "whatsappOptInSource" character varying(60),
    "whatsappOptInBy" integer,
    "whatsappOptInTermVersion" character varying(30),
    "whatsappOptInDocRef" character varying(120),
    "whatsappOptInNote" character varying(200),
    "whatsappOptInRevokedAt" timestamp with time zone
);


--
-- Name: Students_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Students_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Students_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Students_id_seq" OWNED BY public."Students".id;


--
-- Name: Tags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Tags" (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    color character varying(255) NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: Tags_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Tags_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Tags_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Tags_id_seq" OWNED BY public."Tags".id;


--
-- Name: TaskTemplates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TaskTemplates" (
    id integer NOT NULL,
    title character varying(160) NOT NULL,
    note text,
    type character varying(20) DEFAULT 'outro'::character varying NOT NULL,
    priority character varying(10) DEFAULT 'normal'::character varying NOT NULL,
    "dueTime" character varying(5) DEFAULT '09:00'::character varying NOT NULL,
    roles jsonb DEFAULT '[]'::jsonb NOT NULL,
    "userIds" jsonb DEFAULT '[]'::jsonb NOT NULL,
    "poloIds" jsonb DEFAULT '[]'::jsonb NOT NULL,
    active boolean DEFAULT true NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: TaskTemplates_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."TaskTemplates_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: TaskTemplates_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."TaskTemplates_id_seq" OWNED BY public."TaskTemplates".id;


--
-- Name: TemplateSubmissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TemplateSubmissions" (
    id integer NOT NULL,
    action character varying(10) NOT NULL,
    name character varying(120) NOT NULL,
    category character varying(20),
    "headerFormat" character varying(10),
    "bodyHash" character varying(64),
    "approvedText" text,
    "approvedBy" character varying(120),
    "approvedAt" date,
    result character varying(200),
    "whatsappId" integer,
    "userId" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: TemplateSubmissions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."TemplateSubmissions_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: TemplateSubmissions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."TemplateSubmissions_id_seq" OWNED BY public."TemplateSubmissions".id;


--
-- Name: TicketEvents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TicketEvents" (
    id integer NOT NULL,
    "ticketId" integer NOT NULL,
    type character varying(255) NOT NULL,
    "actorId" integer,
    "fromQueueId" integer,
    "toQueueId" integer,
    "fromUserId" integer,
    "toUserId" integer,
    note text,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: TicketEvents_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."TicketEvents_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: TicketEvents_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."TicketEvents_id_seq" OWNED BY public."TicketEvents".id;


--
-- Name: TicketNotes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TicketNotes" (
    id integer NOT NULL,
    "ticketId" integer NOT NULL,
    "leadId" integer,
    "userId" integer,
    body text NOT NULL,
    mentions text,
    "pinnedAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: TicketNotes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."TicketNotes_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: TicketNotes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."TicketNotes_id_seq" OWNED BY public."TicketNotes".id;


--
-- Name: TicketPins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TicketPins" (
    "userId" integer NOT NULL,
    "ticketId" integer NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: TicketTags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TicketTags" (
    "ticketId" integer NOT NULL,
    "tagId" integer NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: Tickets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Tickets" (
    id integer NOT NULL,
    status character varying(255) DEFAULT 'pending'::character varying NOT NULL,
    "lastMessage" text,
    "contactId" integer,
    "userId" integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "whatsappId" integer,
    "isGroup" boolean DEFAULT false NOT NULL,
    "unreadMessages" integer,
    "queueId" integer,
    "closedAt" timestamp with time zone,
    "firstResponseAt" timestamp with time zone,
    "chatbotNodeId" integer,
    "aiActive" boolean DEFAULT true NOT NULL,
    "outOfHoursSentAt" timestamp with time zone,
    segment character varying(255) DEFAULT 'sales'::character varying NOT NULL,
    "leadId" integer,
    "archivedAt" timestamp with time zone,
    "aiSummary" text,
    "aiTurns" integer DEFAULT 0 NOT NULL,
    "aiSlots" json,
    "botReminderAt" timestamp with time zone,
    "isHistorical" boolean DEFAULT false NOT NULL,
    "lastMessageId" character varying(255),
    "lastMessageFromMe" boolean DEFAULT false NOT NULL,
    "lastMessageAck" integer DEFAULT 0 NOT NULL,
    "lastMessageType" character varying(255),
    "lastMessageAuthor" character varying(255),
    "lastMessageAt" timestamp with time zone,
    "waPinned" boolean DEFAULT false NOT NULL,
    "handoffAt" timestamp with time zone,
    "handoffReason" character varying(20),
    "handoffAlerts" integer DEFAULT 0 NOT NULL,
    "handoffAlertedAt" timestamp with time zone,
    "aiClaimAt" timestamp with time zone,
    "waChatTimestamp" timestamp with time zone,
    "slaAlertedMessageId" character varying(255),
    "slaEscalatedMessageId" character varying(255),
    "lastUserId" integer,
    "aiReturnUserId" integer,
    "institutionId" integer,
    "replyDismissedMessageId" character varying(255),
    "tutoringAuditedMessageId" character varying(255),
    "botReminderCount" integer DEFAULT 0 NOT NULL,
    "campaignId" integer,
    "campaignUntil" timestamp with time zone,
    "aiOffenses" integer,
    "aiIdleAskedAt" timestamp with time zone
);


--
-- Name: Tickets_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Tickets_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Tickets_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Tickets_id_seq" OWNED BY public."Tickets".id;


--
-- Name: TutoringIssues; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TutoringIssues" (
    id integer NOT NULL,
    "ticketId" integer,
    "leadId" integer,
    "tutorId" integer,
    "institutionId" integer,
    kind character varying(20) DEFAULT 'outro'::character varying NOT NULL,
    summary character varying(300) NOT NULL,
    idea character varying(300),
    "protocolNumber" character varying(60),
    "protocolName" character varying(160),
    status character varying(20) DEFAULT 'aberta'::character varying NOT NULL,
    source character varying(10) DEFAULT 'ia'::character varying NOT NULL,
    "detectedAt" timestamp with time zone NOT NULL,
    "resolvedAt" timestamp with time zone,
    "resolvedBy" integer,
    "lastMessageId" character varying(255),
    model character varying(60),
    tokens integer,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: TutoringIssues_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."TutoringIssues_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: TutoringIssues_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."TutoringIssues_id_seq" OWNED BY public."TutoringIssues".id;


--
-- Name: UserQueues; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."UserQueues" (
    "userId" integer NOT NULL,
    "queueId" integer NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: Users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Users" (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    email character varying(255) NOT NULL,
    "passwordHash" character varying(255) NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    profile character varying(255) DEFAULT 'admin'::character varying NOT NULL,
    "tokenVersion" integer DEFAULT 0 NOT NULL,
    "whatsappId" integer,
    role character varying(255) DEFAULT 'consultor'::character varying NOT NULL,
    "efiPayeeCode" character varying(255),
    preferences text,
    "coordArea" character varying(255),
    phone character varying(255),
    "lastSeenAt" timestamp with time zone,
    "acceptsNewTickets" boolean DEFAULT true NOT NULL,
    "maxOpenTickets" integer DEFAULT 0 NOT NULL,
    "billetDesk" boolean DEFAULT false NOT NULL,
    "billetDeskBy" integer,
    "billetDeskAt" timestamp with time zone
);


--
-- Name: Users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Users_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Users_id_seq" OWNED BY public."Users".id;


--
-- Name: WebhookDeliveries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."WebhookDeliveries" (
    id integer NOT NULL,
    "webhookId" integer NOT NULL,
    payload text NOT NULL,
    status character varying(16) DEFAULT 'pending'::character varying NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    "nextAttemptAt" timestamp with time zone NOT NULL,
    "claimedAt" timestamp with time zone,
    "lastError" text,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: WebhookDeliveries_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."WebhookDeliveries_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: WebhookDeliveries_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."WebhookDeliveries_id_seq" OWNED BY public."WebhookDeliveries".id;


--
-- Name: Webhooks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Webhooks" (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    url text NOT NULL,
    secret character varying(255),
    events text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    "lastStatus" integer,
    "lastError" text,
    "lastAt" timestamp with time zone,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    "failStreak" integer DEFAULT 0 NOT NULL,
    "pausedUntil" timestamp with time zone
);


--
-- Name: Webhooks_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Webhooks_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Webhooks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Webhooks_id_seq" OWNED BY public."Webhooks".id;


--
-- Name: WhatsappHistoryChoices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."WhatsappHistoryChoices" (
    id integer NOT NULL,
    "whatsappId" integer NOT NULL,
    "userId" integer,
    mode character varying(10) NOT NULL,
    days integer,
    "aiReading" boolean DEFAULT false NOT NULL,
    origin character varying(20) NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: WhatsappHistoryChoices_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."WhatsappHistoryChoices_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: WhatsappHistoryChoices_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."WhatsappHistoryChoices_id_seq" OWNED BY public."WhatsappHistoryChoices".id;


--
-- Name: WhatsappQueues; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."WhatsappQueues" (
    "whatsappId" integer NOT NULL,
    "queueId" integer NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: Whatsapps; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Whatsapps" (
    id integer NOT NULL,
    session text,
    qrcode text,
    status character varying(255),
    battery character varying(255),
    plugged boolean,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL,
    name character varying(255) NOT NULL,
    "isDefault" boolean DEFAULT false NOT NULL,
    retries integer DEFAULT 0 NOT NULL,
    "greetingMessage" text,
    "farewellMessage" text,
    channel character varying(255) DEFAULT 'whatsapp'::character varying NOT NULL,
    config text,
    "businessHours" text,
    "outOfHoursMessage" text,
    "riskMode" character varying(255) DEFAULT 'strict'::character varying NOT NULL,
    "connectedSince" timestamp with time zone,
    "groupsMode" character varying(255) DEFAULT 'off'::character varying NOT NULL,
    "allowedGroups" text,
    "ownerId" integer,
    "historyImportedAt" timestamp with time zone,
    "statusSince" timestamp with time zone,
    "aiFirst" boolean DEFAULT false NOT NULL,
    "pairingPhone" character varying(20),
    "statusNote" text,
    team character varying(20),
    "institutionId" integer,
    "historyReport" text,
    "historyMode" character varying(10),
    "historyDays" integer,
    "historyAiReading" boolean DEFAULT false NOT NULL,
    "historyChoiceBy" integer,
    "historyChoiceAt" timestamp with time zone,
    "pairedNumber" character varying(30),
    "pairedAt" timestamp with time zone,
    "lastAttemptAt" timestamp with time zone,
    "disconnectedAt" timestamp with time zone,
    "disconnectedByName" character varying(120),
    "npsOnClose" boolean DEFAULT false NOT NULL
);


--
-- Name: Whatsapps_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."Whatsapps_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: Whatsapps_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."Whatsapps_id_seq" OWNED BY public."Whatsapps".id;


--
-- Name: WppKeys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."WppKeys" (
    id integer NOT NULL,
    "connectionId" integer NOT NULL,
    type text NOT NULL,
    "keyId" text NOT NULL,
    value text NOT NULL,
    "createdAt" timestamp with time zone NOT NULL,
    "updatedAt" timestamp with time zone NOT NULL
);


--
-- Name: WppKeys_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public."WppKeys_id_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: WppKeys_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public."WppKeys_id_seq" OWNED BY public."WppKeys".id;


--
-- Name: AcademicAnalyses id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AcademicAnalyses" ALTER COLUMN id SET DEFAULT nextval('public."AcademicAnalyses_id_seq"'::regclass);


--
-- Name: AffiliateAudiences id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateAudiences" ALTER COLUMN id SET DEFAULT nextval('public."AffiliateAudiences_id_seq"'::regclass);


--
-- Name: AffiliateBonuses id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateBonuses" ALTER COLUMN id SET DEFAULT nextval('public."AffiliateBonuses_id_seq"'::regclass);


--
-- Name: AffiliateCampaigns id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateCampaigns" ALTER COLUMN id SET DEFAULT nextval('public."AffiliateCampaigns_id_seq"'::regclass);


--
-- Name: AffiliateClicks id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateClicks" ALTER COLUMN id SET DEFAULT nextval('public."AffiliateClicks_id_seq"'::regclass);


--
-- Name: AffiliateMaterials id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateMaterials" ALTER COLUMN id SET DEFAULT nextval('public."AffiliateMaterials_id_seq"'::regclass);


--
-- Name: Affiliates id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Affiliates" ALTER COLUMN id SET DEFAULT nextval('public."Affiliates_id_seq"'::regclass);


--
-- Name: AgentMetricEvents id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AgentMetricEvents" ALTER COLUMN id SET DEFAULT nextval('public."AgentMetricEvents_id_seq"'::regclass);


--
-- Name: AgentNotices id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AgentNotices" ALTER COLUMN id SET DEFAULT nextval('public."AgentNotices_id_seq"'::regclass);


--
-- Name: AgentTurnLogs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AgentTurnLogs" ALTER COLUMN id SET DEFAULT nextval('public."AgentTurnLogs_id_seq"'::regclass);


--
-- Name: AiAgentRevisions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiAgentRevisions" ALTER COLUMN id SET DEFAULT nextval('public."AiAgentRevisions_id_seq"'::regclass);


--
-- Name: AiAgents id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiAgents" ALTER COLUMN id SET DEFAULT nextval('public."AiAgents_id_seq"'::regclass);


--
-- Name: AiBudgetReservations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiBudgetReservations" ALTER COLUMN id SET DEFAULT nextval('public."AiBudgetReservations_id_seq"'::regclass);


--
-- Name: AiEvalCases id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiEvalCases" ALTER COLUMN id SET DEFAULT nextval('public."AiEvalCases_id_seq"'::regclass);


--
-- Name: AiLearnings id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiLearnings" ALTER COLUMN id SET DEFAULT nextval('public."AiLearnings_id_seq"'::regclass);


--
-- Name: AiRules id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiRules" ALTER COLUMN id SET DEFAULT nextval('public."AiRules_id_seq"'::regclass);


--
-- Name: AiUsage id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiUsage" ALTER COLUMN id SET DEFAULT nextval('public."AiUsage_id_seq"'::regclass);


--
-- Name: AnalysisEvents id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AnalysisEvents" ALTER COLUMN id SET DEFAULT nextval('public."AnalysisEvents_id_seq"'::regclass);


--
-- Name: ApiTokens id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ApiTokens" ALTER COLUMN id SET DEFAULT nextval('public."ApiTokens_id_seq"'::regclass);


--
-- Name: AutomationTraces id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AutomationTraces" ALTER COLUMN id SET DEFAULT nextval('public."AutomationTraces_id_seq"'::regclass);


--
-- Name: AutomationTriggers id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AutomationTriggers" ALTER COLUMN id SET DEFAULT nextval('public."AutomationTriggers_id_seq"'::regclass);


--
-- Name: BilletAccessLog id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletAccessLog" ALTER COLUMN id SET DEFAULT nextval('public."BilletAccessLog_id_seq"'::regclass);


--
-- Name: BilletAlertLogs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletAlertLogs" ALTER COLUMN id SET DEFAULT nextval('public."BilletAlertLogs_id_seq"'::regclass);


--
-- Name: BilletBatchEvents id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletBatchEvents" ALTER COLUMN id SET DEFAULT nextval('public."BilletBatchEvents_id_seq"'::regclass);


--
-- Name: BilletBatchItems id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletBatchItems" ALTER COLUMN id SET DEFAULT nextval('public."BilletBatchItems_id_seq"'::regclass);


--
-- Name: BilletBatches id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletBatches" ALTER COLUMN id SET DEFAULT nextval('public."BilletBatches_id_seq"'::regclass);


--
-- Name: BilletCollectWindows id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletCollectWindows" ALTER COLUMN id SET DEFAULT nextval('public."BilletCollectWindows_id_seq"'::regclass);


--
-- Name: BilletCycles id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletCycles" ALTER COLUMN id SET DEFAULT nextval('public."BilletCycles_id_seq"'::regclass);


--
-- Name: BilletDeskLog id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletDeskLog" ALTER COLUMN id SET DEFAULT nextval('public."BilletDeskLog_id_seq"'::regclass);


--
-- Name: BilletEvents id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletEvents" ALTER COLUMN id SET DEFAULT nextval('public."BilletEvents_id_seq"'::regclass);


--
-- Name: BilletExportLogs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletExportLogs" ALTER COLUMN id SET DEFAULT nextval('public."BilletExportLogs_id_seq"'::regclass);


--
-- Name: BilletImports id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletImports" ALTER COLUMN id SET DEFAULT nextval('public."BilletImports_id_seq"'::regclass);


--
-- Name: BilletPayments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletPayments" ALTER COLUMN id SET DEFAULT nextval('public."BilletPayments_id_seq"'::regclass);


--
-- Name: BilletRefreshRequests id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletRefreshRequests" ALTER COLUMN id SET DEFAULT nextval('public."BilletRefreshRequests_id_seq"'::regclass);


--
-- Name: BilletSends id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletSends" ALTER COLUMN id SET DEFAULT nextval('public."BilletSends_id_seq"'::regclass);


--
-- Name: Billets id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Billets" ALTER COLUMN id SET DEFAULT nextval('public."Billets_id_seq"'::regclass);


--
-- Name: CampaignShippings id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CampaignShippings" ALTER COLUMN id SET DEFAULT nextval('public."CampaignShippings_id_seq"'::regclass);


--
-- Name: Campaigns id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Campaigns" ALTER COLUMN id SET DEFAULT nextval('public."Campaigns_id_seq"'::regclass);


--
-- Name: ChatFlowRuns id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatFlowRuns" ALTER COLUMN id SET DEFAULT nextval('public."ChatFlowRuns_id_seq"'::regclass);


--
-- Name: ChatFlowStats id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatFlowStats" ALTER COLUMN id SET DEFAULT nextval('public."ChatFlowStats_id_seq"'::regclass);


--
-- Name: ChatFlowVersions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatFlowVersions" ALTER COLUMN id SET DEFAULT nextval('public."ChatFlowVersions_id_seq"'::regclass);


--
-- Name: ChatFlows id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatFlows" ALTER COLUMN id SET DEFAULT nextval('public."ChatFlows_id_seq"'::regclass);


--
-- Name: ChatbotNodes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatbotNodes" ALTER COLUMN id SET DEFAULT nextval('public."ChatbotNodes_id_seq"'::regclass);


--
-- Name: ClientErrors id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ClientErrors" ALTER COLUMN id SET DEFAULT nextval('public."ClientErrors_id_seq"'::regclass);


--
-- Name: CommercialGrades id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CommercialGrades" ALTER COLUMN id SET DEFAULT nextval('public."CommercialGrades_id_seq"'::regclass);


--
-- Name: ConsentTerms id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ConsentTerms" ALTER COLUMN id SET DEFAULT nextval('public."ConsentTerms_id_seq"'::regclass);


--
-- Name: ConsultantReviews id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ConsultantReviews" ALTER COLUMN id SET DEFAULT nextval('public."ConsultantReviews_id_seq"'::regclass);


--
-- Name: ContactCustomFields id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContactCustomFields" ALTER COLUMN id SET DEFAULT nextval('public."ContactCustomFields_id_seq"'::regclass);


--
-- Name: ContactListItems id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContactListItems" ALTER COLUMN id SET DEFAULT nextval('public."ContactListItems_id_seq"'::regclass);


--
-- Name: ContactLists id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContactLists" ALTER COLUMN id SET DEFAULT nextval('public."ContactLists_id_seq"'::regclass);


--
-- Name: Contacts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Contacts" ALTER COLUMN id SET DEFAULT nextval('public."Contacts_id_seq"'::regclass);


--
-- Name: ConversationReadings id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ConversationReadings" ALTER COLUMN id SET DEFAULT nextval('public."ConversationReadings_id_seq"'::regclass);


--
-- Name: CopilotRequests id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CopilotRequests" ALTER COLUMN id SET DEFAULT nextval('public."CopilotRequests_id_seq"'::regclass);


--
-- Name: CourseCohorts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CourseCohorts" ALTER COLUMN id SET DEFAULT nextval('public."CourseCohorts_id_seq"'::regclass);


--
-- Name: CourseMaterials id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CourseMaterials" ALTER COLUMN id SET DEFAULT nextval('public."CourseMaterials_id_seq"'::regclass);


--
-- Name: CourseRegulations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CourseRegulations" ALTER COLUMN id SET DEFAULT nextval('public."CourseRegulations_id_seq"'::regclass);


--
-- Name: Courses id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Courses" ALTER COLUMN id SET DEFAULT nextval('public."Courses_id_seq"'::regclass);


--
-- Name: CrmListItems id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CrmListItems" ALTER COLUMN id SET DEFAULT nextval('public."CrmListItems_id_seq"'::regclass);


--
-- Name: CurricularAnalyses id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CurricularAnalyses" ALTER COLUMN id SET DEFAULT nextval('public."CurricularAnalyses_id_seq"'::regclass);


--
-- Name: DataPurgeRuns id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."DataPurgeRuns" ALTER COLUMN id SET DEFAULT nextval('public."DataPurgeRuns_id_seq"'::regclass);


--
-- Name: DemoRequests id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."DemoRequests" ALTER COLUMN id SET DEFAULT nextval('public."DemoRequests_id_seq"'::regclass);


--
-- Name: EnrollmentForms id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."EnrollmentForms" ALTER COLUMN id SET DEFAULT nextval('public."EnrollmentForms_id_seq"'::regclass);


--
-- Name: EnrollmentProofs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."EnrollmentProofs" ALTER COLUMN id SET DEFAULT nextval('public."EnrollmentProofs_id_seq"'::regclass);


--
-- Name: GoalChanges id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."GoalChanges" ALTER COLUMN id SET DEFAULT nextval('public."GoalChanges_id_seq"'::regclass);


--
-- Name: GoalMembers id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."GoalMembers" ALTER COLUMN id SET DEFAULT nextval('public."GoalMembers_id_seq"'::regclass);


--
-- Name: GoalPolos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."GoalPolos" ALTER COLUMN id SET DEFAULT nextval('public."GoalPolos_id_seq"'::regclass);


--
-- Name: Goals id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Goals" ALTER COLUMN id SET DEFAULT nextval('public."Goals_id_seq"'::regclass);


--
-- Name: InstagramCommentActions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."InstagramCommentActions" ALTER COLUMN id SET DEFAULT nextval('public."InstagramCommentActions_id_seq"'::regclass);


--
-- Name: InstagramComments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."InstagramComments" ALTER COLUMN id SET DEFAULT nextval('public."InstagramComments_id_seq"'::regclass);


--
-- Name: Institutions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Institutions" ALTER COLUMN id SET DEFAULT nextval('public."Institutions_id_seq"'::regclass);


--
-- Name: KbChunks id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."KbChunks" ALTER COLUMN id SET DEFAULT nextval('public."KbChunks_id_seq"'::regclass);


--
-- Name: KbDocuments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."KbDocuments" ALTER COLUMN id SET DEFAULT nextval('public."KbDocuments_id_seq"'::regclass);


--
-- Name: LeadActivities id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadActivities" ALTER COLUMN id SET DEFAULT nextval('public."LeadActivities_id_seq"'::regclass);


--
-- Name: LeadCommercials id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadCommercials" ALTER COLUMN id SET DEFAULT nextval('public."LeadCommercials_id_seq"'::regclass);


--
-- Name: LeadDocuments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadDocuments" ALTER COLUMN id SET DEFAULT nextval('public."LeadDocuments_id_seq"'::regclass);


--
-- Name: LeadEnrollments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadEnrollments" ALTER COLUMN id SET DEFAULT nextval('public."LeadEnrollments_id_seq"'::regclass);


--
-- Name: LeadFieldDefs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadFieldDefs" ALTER COLUMN id SET DEFAULT nextval('public."LeadFieldDefs_id_seq"'::regclass);


--
-- Name: LeadMagnetSubmissions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadMagnetSubmissions" ALTER COLUMN id SET DEFAULT nextval('public."LeadMagnetSubmissions_id_seq"'::regclass);


--
-- Name: LeadPilots id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadPilots" ALTER COLUMN id SET DEFAULT nextval('public."LeadPilots_id_seq"'::regclass);


--
-- Name: LeadReminderLogs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadReminderLogs" ALTER COLUMN id SET DEFAULT nextval('public."LeadReminderLogs_id_seq"'::regclass);


--
-- Name: LeadStages id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadStages" ALTER COLUMN id SET DEFAULT nextval('public."LeadStages_id_seq"'::regclass);


--
-- Name: LeadTasks id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadTasks" ALTER COLUMN id SET DEFAULT nextval('public."LeadTasks_id_seq"'::regclass);


--
-- Name: Leads id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Leads" ALTER COLUMN id SET DEFAULT nextval('public."Leads_id_seq"'::regclass);


--
-- Name: MarketingSpends id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MarketingSpends" ALTER COLUMN id SET DEFAULT nextval('public."MarketingSpends_id_seq"'::regclass);


--
-- Name: McpOAuthClients id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."McpOAuthClients" ALTER COLUMN id SET DEFAULT nextval('public."McpOAuthClients_id_seq"'::regclass);


--
-- Name: McpOAuthCodes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."McpOAuthCodes" ALTER COLUMN id SET DEFAULT nextval('public."McpOAuthCodes_id_seq"'::regclass);


--
-- Name: McpOAuthGrants id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."McpOAuthGrants" ALTER COLUMN id SET DEFAULT nextval('public."McpOAuthGrants_id_seq"'::regclass);


--
-- Name: McpOAuthTokens id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."McpOAuthTokens" ALTER COLUMN id SET DEFAULT nextval('public."McpOAuthTokens_id_seq"'::regclass);


--
-- Name: MetaConversionEvents id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MetaConversionEvents" ALTER COLUMN id SET DEFAULT nextval('public."MetaConversionEvents_id_seq"'::regclass);


--
-- Name: MetaWebhookEvents id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MetaWebhookEvents" ALTER COLUMN id SET DEFAULT nextval('public."MetaWebhookEvents_id_seq"'::regclass);


--
-- Name: Notifications id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Notifications" ALTER COLUMN id SET DEFAULT nextval('public."Notifications_id_seq"'::regclass);


--
-- Name: NpsSurveys id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."NpsSurveys" ALTER COLUMN id SET DEFAULT nextval('public."NpsSurveys_id_seq"'::regclass);


--
-- Name: OpenbotInsights id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OpenbotInsights" ALTER COLUMN id SET DEFAULT nextval('public."OpenbotInsights_id_seq"'::regclass);


--
-- Name: OutboundDeliveries id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OutboundDeliveries" ALTER COLUMN id SET DEFAULT nextval('public."OutboundDeliveries_id_seq"'::regclass);


--
-- Name: OutboundMessages id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OutboundMessages" ALTER COLUMN id SET DEFAULT nextval('public."OutboundMessages_id_seq"'::regclass);


--
-- Name: PasswordResets id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PasswordResets" ALTER COLUMN id SET DEFAULT nextval('public."PasswordResets_id_seq"'::regclass);


--
-- Name: Payments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Payments" ALTER COLUMN id SET DEFAULT nextval('public."Payments_id_seq"'::regclass);


--
-- Name: Pipelines id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Pipelines" ALTER COLUMN id SET DEFAULT nextval('public."Pipelines_id_seq"'::regclass);


--
-- Name: PoloCourseOffers id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloCourseOffers" ALTER COLUMN id SET DEFAULT nextval('public."PoloCourseOffers_id_seq"'::regclass);


--
-- Name: PoloCoverages id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloCoverages" ALTER COLUMN id SET DEFAULT nextval('public."PoloCoverages_id_seq"'::regclass);


--
-- Name: PoloMembers id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloMembers" ALTER COLUMN id SET DEFAULT nextval('public."PoloMembers_id_seq"'::regclass);


--
-- Name: PoloPageLinks id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloPageLinks" ALTER COLUMN id SET DEFAULT nextval('public."PoloPageLinks_id_seq"'::regclass);


--
-- Name: PoloPageSubmissions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloPageSubmissions" ALTER COLUMN id SET DEFAULT nextval('public."PoloPageSubmissions_id_seq"'::regclass);


--
-- Name: PoloPages id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloPages" ALTER COLUMN id SET DEFAULT nextval('public."PoloPages_id_seq"'::regclass);


--
-- Name: Polos id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Polos" ALTER COLUMN id SET DEFAULT nextval('public."Polos_id_seq"'::regclass);


--
-- Name: ProposalTemplateInstitutions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProposalTemplateInstitutions" ALTER COLUMN id SET DEFAULT nextval('public."ProposalTemplateInstitutions_id_seq"'::regclass);


--
-- Name: ProposalTemplates id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProposalTemplates" ALTER COLUMN id SET DEFAULT nextval('public."ProposalTemplates_id_seq"'::regclass);


--
-- Name: Proposals id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Proposals" ALTER COLUMN id SET DEFAULT nextval('public."Proposals_id_seq"'::regclass);


--
-- Name: Queues id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Queues" ALTER COLUMN id SET DEFAULT nextval('public."Queues_id_seq"'::regclass);


--
-- Name: QuickAnswers id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."QuickAnswers" ALTER COLUMN id SET DEFAULT nextval('public."QuickAnswers_id_seq"'::regclass);


--
-- Name: RegulatoryNorms id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."RegulatoryNorms" ALTER COLUMN id SET DEFAULT nextval('public."RegulatoryNorms_id_seq"'::regclass);


--
-- Name: ResellerBillings id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ResellerBillings" ALTER COLUMN id SET DEFAULT nextval('public."ResellerBillings_id_seq"'::regclass);


--
-- Name: ResellerInvoices id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ResellerInvoices" ALTER COLUMN id SET DEFAULT nextval('public."ResellerInvoices_id_seq"'::regclass);


--
-- Name: ResellerPlanLogs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ResellerPlanLogs" ALTER COLUMN id SET DEFAULT nextval('public."ResellerPlanLogs_id_seq"'::regclass);


--
-- Name: RetentionContacts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."RetentionContacts" ALTER COLUMN id SET DEFAULT nextval('public."RetentionContacts_id_seq"'::regclass);


--
-- Name: RetentionMessages id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."RetentionMessages" ALTER COLUMN id SET DEFAULT nextval('public."RetentionMessages_id_seq"'::regclass);


--
-- Name: Schedules id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Schedules" ALTER COLUMN id SET DEFAULT nextval('public."Schedules_id_seq"'::regclass);


--
-- Name: SendReleases id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SendReleases" ALTER COLUMN id SET DEFAULT nextval('public."SendReleases_id_seq"'::regclass);


--
-- Name: SiteStats id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SiteStats" ALTER COLUMN id SET DEFAULT nextval('public."SiteStats_id_seq"'::regclass);


--
-- Name: SocialAccounts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SocialAccounts" ALTER COLUMN id SET DEFAULT nextval('public."SocialAccounts_id_seq"'::regclass);


--
-- Name: SocialPosts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SocialPosts" ALTER COLUMN id SET DEFAULT nextval('public."SocialPosts_id_seq"'::regclass);


--
-- Name: StageAutomationRuns id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StageAutomationRuns" ALTER COLUMN id SET DEFAULT nextval('public."StageAutomationRuns_id_seq"'::regclass);


--
-- Name: StageAutomations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StageAutomations" ALTER COLUMN id SET DEFAULT nextval('public."StageAutomations_id_seq"'::regclass);


--
-- Name: StageSuggestions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StageSuggestions" ALTER COLUMN id SET DEFAULT nextval('public."StageSuggestions_id_seq"'::regclass);


--
-- Name: StudentTokens id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StudentTokens" ALTER COLUMN id SET DEFAULT nextval('public."StudentTokens_id_seq"'::regclass);


--
-- Name: Students id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Students" ALTER COLUMN id SET DEFAULT nextval('public."Students_id_seq"'::regclass);


--
-- Name: Tags id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tags" ALTER COLUMN id SET DEFAULT nextval('public."Tags_id_seq"'::regclass);


--
-- Name: TaskTemplates id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TaskTemplates" ALTER COLUMN id SET DEFAULT nextval('public."TaskTemplates_id_seq"'::regclass);


--
-- Name: TemplateSubmissions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TemplateSubmissions" ALTER COLUMN id SET DEFAULT nextval('public."TemplateSubmissions_id_seq"'::regclass);


--
-- Name: TicketEvents id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketEvents" ALTER COLUMN id SET DEFAULT nextval('public."TicketEvents_id_seq"'::regclass);


--
-- Name: TicketNotes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketNotes" ALTER COLUMN id SET DEFAULT nextval('public."TicketNotes_id_seq"'::regclass);


--
-- Name: Tickets id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tickets" ALTER COLUMN id SET DEFAULT nextval('public."Tickets_id_seq"'::regclass);


--
-- Name: TutoringIssues id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TutoringIssues" ALTER COLUMN id SET DEFAULT nextval('public."TutoringIssues_id_seq"'::regclass);


--
-- Name: Users id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Users" ALTER COLUMN id SET DEFAULT nextval('public."Users_id_seq"'::regclass);


--
-- Name: WebhookDeliveries id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WebhookDeliveries" ALTER COLUMN id SET DEFAULT nextval('public."WebhookDeliveries_id_seq"'::regclass);


--
-- Name: Webhooks id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Webhooks" ALTER COLUMN id SET DEFAULT nextval('public."Webhooks_id_seq"'::regclass);


--
-- Name: WhatsappHistoryChoices id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WhatsappHistoryChoices" ALTER COLUMN id SET DEFAULT nextval('public."WhatsappHistoryChoices_id_seq"'::regclass);


--
-- Name: Whatsapps id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Whatsapps" ALTER COLUMN id SET DEFAULT nextval('public."Whatsapps_id_seq"'::regclass);


--
-- Name: WppKeys id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WppKeys" ALTER COLUMN id SET DEFAULT nextval('public."WppKeys_id_seq"'::regclass);


--
-- Name: AcademicAnalyses AcademicAnalyses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AcademicAnalyses"
    ADD CONSTRAINT "AcademicAnalyses_pkey" PRIMARY KEY (id);


--
-- Name: AffiliateAudiences AffiliateAudiences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateAudiences"
    ADD CONSTRAINT "AffiliateAudiences_pkey" PRIMARY KEY (id);


--
-- Name: AffiliateBonuses AffiliateBonuses_leadId_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateBonuses"
    ADD CONSTRAINT "AffiliateBonuses_leadId_key" UNIQUE ("leadId");


--
-- Name: AffiliateBonuses AffiliateBonuses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateBonuses"
    ADD CONSTRAINT "AffiliateBonuses_pkey" PRIMARY KEY (id);


--
-- Name: AffiliateCampaigns AffiliateCampaigns_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateCampaigns"
    ADD CONSTRAINT "AffiliateCampaigns_pkey" PRIMARY KEY (id);


--
-- Name: AffiliateClicks AffiliateClicks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateClicks"
    ADD CONSTRAINT "AffiliateClicks_pkey" PRIMARY KEY (id);


--
-- Name: AffiliateMaterials AffiliateMaterials_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateMaterials"
    ADD CONSTRAINT "AffiliateMaterials_pkey" PRIMARY KEY (id);


--
-- Name: Affiliates Affiliates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Affiliates"
    ADD CONSTRAINT "Affiliates_pkey" PRIMARY KEY (id);


--
-- Name: Affiliates Affiliates_portalToken_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Affiliates"
    ADD CONSTRAINT "Affiliates_portalToken_key" UNIQUE ("portalToken");


--
-- Name: Affiliates Affiliates_refCode_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Affiliates"
    ADD CONSTRAINT "Affiliates_refCode_key" UNIQUE ("refCode");


--
-- Name: AgentMetricEvents AgentMetricEvents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AgentMetricEvents"
    ADD CONSTRAINT "AgentMetricEvents_pkey" PRIMARY KEY (id);


--
-- Name: AgentNotices AgentNotices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AgentNotices"
    ADD CONSTRAINT "AgentNotices_pkey" PRIMARY KEY (id);


--
-- Name: AgentTurnLogs AgentTurnLogs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AgentTurnLogs"
    ADD CONSTRAINT "AgentTurnLogs_pkey" PRIMARY KEY (id);


--
-- Name: AiAgentRevisions AiAgentRevisions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiAgentRevisions"
    ADD CONSTRAINT "AiAgentRevisions_pkey" PRIMARY KEY (id);


--
-- Name: AiAgents AiAgents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiAgents"
    ADD CONSTRAINT "AiAgents_pkey" PRIMARY KEY (id);


--
-- Name: AiBudgetReservations AiBudgetReservations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiBudgetReservations"
    ADD CONSTRAINT "AiBudgetReservations_pkey" PRIMARY KEY (id);


--
-- Name: AiEvalCases AiEvalCases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiEvalCases"
    ADD CONSTRAINT "AiEvalCases_pkey" PRIMARY KEY (id);


--
-- Name: AiLearnings AiLearnings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiLearnings"
    ADD CONSTRAINT "AiLearnings_pkey" PRIMARY KEY (id);


--
-- Name: AiRules AiRules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiRules"
    ADD CONSTRAINT "AiRules_pkey" PRIMARY KEY (id);


--
-- Name: AiUsage AiUsage_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiUsage"
    ADD CONSTRAINT "AiUsage_pkey" PRIMARY KEY (id);


--
-- Name: AnalysisEvents AnalysisEvents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AnalysisEvents"
    ADD CONSTRAINT "AnalysisEvents_pkey" PRIMARY KEY (id);


--
-- Name: ApiTokens ApiTokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ApiTokens"
    ADD CONSTRAINT "ApiTokens_pkey" PRIMARY KEY (id);


--
-- Name: ApiTokens ApiTokens_tokenHash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ApiTokens"
    ADD CONSTRAINT "ApiTokens_tokenHash_key" UNIQUE ("tokenHash");


--
-- Name: ApiTokens ApiTokens_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ApiTokens"
    ADD CONSTRAINT "ApiTokens_token_key" UNIQUE (token);


--
-- Name: AutomationTraces AutomationTraces_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AutomationTraces"
    ADD CONSTRAINT "AutomationTraces_pkey" PRIMARY KEY (id);


--
-- Name: AutomationTriggers AutomationTriggers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AutomationTriggers"
    ADD CONSTRAINT "AutomationTriggers_pkey" PRIMARY KEY (id);


--
-- Name: BilletAccessLog BilletAccessLog_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletAccessLog"
    ADD CONSTRAINT "BilletAccessLog_pkey" PRIMARY KEY (id);


--
-- Name: BilletAlertLogs BilletAlertLogs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletAlertLogs"
    ADD CONSTRAINT "BilletAlertLogs_pkey" PRIMARY KEY (id);


--
-- Name: BilletBatchEvents BilletBatchEvents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletBatchEvents"
    ADD CONSTRAINT "BilletBatchEvents_pkey" PRIMARY KEY (id);


--
-- Name: BilletBatchItems BilletBatchItems_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletBatchItems"
    ADD CONSTRAINT "BilletBatchItems_pkey" PRIMARY KEY (id);


--
-- Name: BilletBatches BilletBatches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletBatches"
    ADD CONSTRAINT "BilletBatches_pkey" PRIMARY KEY (id);


--
-- Name: BilletCollectWindows BilletCollectWindows_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletCollectWindows"
    ADD CONSTRAINT "BilletCollectWindows_pkey" PRIMARY KEY (id);


--
-- Name: BilletCycles BilletCycles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletCycles"
    ADD CONSTRAINT "BilletCycles_pkey" PRIMARY KEY (id);


--
-- Name: BilletDeskLog BilletDeskLog_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletDeskLog"
    ADD CONSTRAINT "BilletDeskLog_pkey" PRIMARY KEY (id);


--
-- Name: BilletEvents BilletEvents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletEvents"
    ADD CONSTRAINT "BilletEvents_pkey" PRIMARY KEY (id);


--
-- Name: BilletExportLogs BilletExportLogs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletExportLogs"
    ADD CONSTRAINT "BilletExportLogs_pkey" PRIMARY KEY (id);


--
-- Name: BilletImports BilletImports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletImports"
    ADD CONSTRAINT "BilletImports_pkey" PRIMARY KEY (id);


--
-- Name: BilletPayments BilletPayments_billetId_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletPayments"
    ADD CONSTRAINT "BilletPayments_billetId_key" UNIQUE ("billetId");


--
-- Name: BilletPayments BilletPayments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletPayments"
    ADD CONSTRAINT "BilletPayments_pkey" PRIMARY KEY (id);


--
-- Name: BilletRefreshRequests BilletRefreshRequests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletRefreshRequests"
    ADD CONSTRAINT "BilletRefreshRequests_pkey" PRIMARY KEY (id);


--
-- Name: BilletSenders BilletSenders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletSenders"
    ADD CONSTRAINT "BilletSenders_pkey" PRIMARY KEY ("whatsappId");


--
-- Name: BilletSends BilletSends_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletSends"
    ADD CONSTRAINT "BilletSends_pkey" PRIMARY KEY (id);


--
-- Name: Billets Billets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Billets"
    ADD CONSTRAINT "Billets_pkey" PRIMARY KEY (id);


--
-- Name: CampaignShippings CampaignShippings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CampaignShippings"
    ADD CONSTRAINT "CampaignShippings_pkey" PRIMARY KEY (id);


--
-- Name: Campaigns Campaigns_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Campaigns"
    ADD CONSTRAINT "Campaigns_pkey" PRIMARY KEY (id);


--
-- Name: ChatFlowRuns ChatFlowRuns_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatFlowRuns"
    ADD CONSTRAINT "ChatFlowRuns_pkey" PRIMARY KEY (id);


--
-- Name: ChatFlowStats ChatFlowStats_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatFlowStats"
    ADD CONSTRAINT "ChatFlowStats_pkey" PRIMARY KEY (id);


--
-- Name: ChatFlowVersions ChatFlowVersions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatFlowVersions"
    ADD CONSTRAINT "ChatFlowVersions_pkey" PRIMARY KEY (id);


--
-- Name: ChatFlows ChatFlows_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatFlows"
    ADD CONSTRAINT "ChatFlows_pkey" PRIMARY KEY (id);


--
-- Name: ChatbotNodes ChatbotNodes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatbotNodes"
    ADD CONSTRAINT "ChatbotNodes_pkey" PRIMARY KEY (id);


--
-- Name: ClientErrors ClientErrors_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ClientErrors"
    ADD CONSTRAINT "ClientErrors_pkey" PRIMARY KEY (id);


--
-- Name: CommercialGrades CommercialGrades_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CommercialGrades"
    ADD CONSTRAINT "CommercialGrades_pkey" PRIMARY KEY (id);


--
-- Name: ConsentTerms ConsentTerms_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ConsentTerms"
    ADD CONSTRAINT "ConsentTerms_pkey" PRIMARY KEY (id);


--
-- Name: ConsultantReviews ConsultantReviews_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ConsultantReviews"
    ADD CONSTRAINT "ConsultantReviews_pkey" PRIMARY KEY (id);


--
-- Name: ContactCustomFields ContactCustomFields_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContactCustomFields"
    ADD CONSTRAINT "ContactCustomFields_pkey" PRIMARY KEY (id);


--
-- Name: ContactListItems ContactListItems_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContactListItems"
    ADD CONSTRAINT "ContactListItems_pkey" PRIMARY KEY (id);


--
-- Name: ContactLists ContactLists_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContactLists"
    ADD CONSTRAINT "ContactLists_pkey" PRIMARY KEY (id);


--
-- Name: ContactTags ContactTags_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContactTags"
    ADD CONSTRAINT "ContactTags_pkey" PRIMARY KEY ("contactId", "tagId");


--
-- Name: Contacts Contacts_lid_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Contacts"
    ADD CONSTRAINT "Contacts_lid_key" UNIQUE (lid);


--
-- Name: Contacts Contacts_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Contacts"
    ADD CONSTRAINT "Contacts_number_key" UNIQUE (number);


--
-- Name: Contacts Contacts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Contacts"
    ADD CONSTRAINT "Contacts_pkey" PRIMARY KEY (id);


--
-- Name: ConversationReadings ConversationReadings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ConversationReadings"
    ADD CONSTRAINT "ConversationReadings_pkey" PRIMARY KEY (id);


--
-- Name: CopilotProgress CopilotProgress_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CopilotProgress"
    ADD CONSTRAINT "CopilotProgress_pkey" PRIMARY KEY ("ticketId");


--
-- Name: CopilotRequests CopilotRequests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CopilotRequests"
    ADD CONSTRAINT "CopilotRequests_pkey" PRIMARY KEY (id);


--
-- Name: CopilotSnapshots CopilotSnapshots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CopilotSnapshots"
    ADD CONSTRAINT "CopilotSnapshots_pkey" PRIMARY KEY ("ticketId");


--
-- Name: CourseCohorts CourseCohorts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CourseCohorts"
    ADD CONSTRAINT "CourseCohorts_pkey" PRIMARY KEY (id);


--
-- Name: CourseMaterials CourseMaterials_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CourseMaterials"
    ADD CONSTRAINT "CourseMaterials_pkey" PRIMARY KEY (id);


--
-- Name: CourseRegulations CourseRegulations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CourseRegulations"
    ADD CONSTRAINT "CourseRegulations_pkey" PRIMARY KEY (id);


--
-- Name: Courses Courses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Courses"
    ADD CONSTRAINT "Courses_pkey" PRIMARY KEY (id);


--
-- Name: CrmListItems CrmListItems_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CrmListItems"
    ADD CONSTRAINT "CrmListItems_pkey" PRIMARY KEY (id);


--
-- Name: CurricularAnalyses CurricularAnalyses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CurricularAnalyses"
    ADD CONSTRAINT "CurricularAnalyses_pkey" PRIMARY KEY (id);


--
-- Name: DataPurgeRuns DataPurgeRuns_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."DataPurgeRuns"
    ADD CONSTRAINT "DataPurgeRuns_pkey" PRIMARY KEY (id);


--
-- Name: DemoRequests DemoRequests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."DemoRequests"
    ADD CONSTRAINT "DemoRequests_pkey" PRIMARY KEY (id);


--
-- Name: EnrollmentForms EnrollmentForms_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."EnrollmentForms"
    ADD CONSTRAINT "EnrollmentForms_pkey" PRIMARY KEY (id);


--
-- Name: EnrollmentForms EnrollmentForms_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."EnrollmentForms"
    ADD CONSTRAINT "EnrollmentForms_token_key" UNIQUE (token);


--
-- Name: EnrollmentProofs EnrollmentProofs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."EnrollmentProofs"
    ADD CONSTRAINT "EnrollmentProofs_pkey" PRIMARY KEY (id);


--
-- Name: GoalChanges GoalChanges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."GoalChanges"
    ADD CONSTRAINT "GoalChanges_pkey" PRIMARY KEY (id);


--
-- Name: GoalMembers GoalMembers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."GoalMembers"
    ADD CONSTRAINT "GoalMembers_pkey" PRIMARY KEY (id);


--
-- Name: GoalPolos GoalPolos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."GoalPolos"
    ADD CONSTRAINT "GoalPolos_pkey" PRIMARY KEY (id);


--
-- Name: Goals Goals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Goals"
    ADD CONSTRAINT "Goals_pkey" PRIMARY KEY (id);


--
-- Name: InstagramCommentActions InstagramCommentActions_commentId_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."InstagramCommentActions"
    ADD CONSTRAINT "InstagramCommentActions_commentId_key" UNIQUE ("commentId");


--
-- Name: InstagramCommentActions InstagramCommentActions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."InstagramCommentActions"
    ADD CONSTRAINT "InstagramCommentActions_pkey" PRIMARY KEY (id);


--
-- Name: InstagramComments InstagramComments_commentId_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."InstagramComments"
    ADD CONSTRAINT "InstagramComments_commentId_key" UNIQUE ("commentId");


--
-- Name: InstagramComments InstagramComments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."InstagramComments"
    ADD CONSTRAINT "InstagramComments_pkey" PRIMARY KEY (id);


--
-- Name: InstitutionSettings InstitutionSettings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."InstitutionSettings"
    ADD CONSTRAINT "InstitutionSettings_pkey" PRIMARY KEY ("institutionId", key);


--
-- Name: Institutions Institutions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Institutions"
    ADD CONSTRAINT "Institutions_pkey" PRIMARY KEY (id);


--
-- Name: KbChunks KbChunks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."KbChunks"
    ADD CONSTRAINT "KbChunks_pkey" PRIMARY KEY (id);


--
-- Name: KbDocuments KbDocuments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."KbDocuments"
    ADD CONSTRAINT "KbDocuments_pkey" PRIMARY KEY (id);


--
-- Name: LeadActivities LeadActivities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadActivities"
    ADD CONSTRAINT "LeadActivities_pkey" PRIMARY KEY (id);


--
-- Name: LeadCommercials LeadCommercials_leadId_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadCommercials"
    ADD CONSTRAINT "LeadCommercials_leadId_key" UNIQUE ("leadId");


--
-- Name: LeadCommercials LeadCommercials_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadCommercials"
    ADD CONSTRAINT "LeadCommercials_pkey" PRIMARY KEY (id);


--
-- Name: LeadDocuments LeadDocuments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadDocuments"
    ADD CONSTRAINT "LeadDocuments_pkey" PRIMARY KEY (id);


--
-- Name: LeadEnrollments LeadEnrollments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadEnrollments"
    ADD CONSTRAINT "LeadEnrollments_pkey" PRIMARY KEY (id);


--
-- Name: LeadFieldDefs LeadFieldDefs_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadFieldDefs"
    ADD CONSTRAINT "LeadFieldDefs_code_key" UNIQUE (code);


--
-- Name: LeadFieldDefs LeadFieldDefs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadFieldDefs"
    ADD CONSTRAINT "LeadFieldDefs_pkey" PRIMARY KEY (id);


--
-- Name: LeadMagnetSubmissions LeadMagnetSubmissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadMagnetSubmissions"
    ADD CONSTRAINT "LeadMagnetSubmissions_pkey" PRIMARY KEY (id);


--
-- Name: LeadPilots LeadPilots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadPilots"
    ADD CONSTRAINT "LeadPilots_pkey" PRIMARY KEY (id);


--
-- Name: LeadReminderLogs LeadReminderLogs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadReminderLogs"
    ADD CONSTRAINT "LeadReminderLogs_pkey" PRIMARY KEY (id);


--
-- Name: LeadStages LeadStages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadStages"
    ADD CONSTRAINT "LeadStages_pkey" PRIMARY KEY (id);


--
-- Name: LeadTags LeadTags_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadTags"
    ADD CONSTRAINT "LeadTags_pkey" PRIMARY KEY ("leadId", "tagId");


--
-- Name: LeadTasks LeadTasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadTasks"
    ADD CONSTRAINT "LeadTasks_pkey" PRIMARY KEY (id);


--
-- Name: Leads Leads_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Leads"
    ADD CONSTRAINT "Leads_pkey" PRIMARY KEY (id);


--
-- Name: MarketingSpends MarketingSpends_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MarketingSpends"
    ADD CONSTRAINT "MarketingSpends_pkey" PRIMARY KEY (id);


--
-- Name: McpOAuthClients McpOAuthClients_clientId_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."McpOAuthClients"
    ADD CONSTRAINT "McpOAuthClients_clientId_key" UNIQUE ("clientId");


--
-- Name: McpOAuthClients McpOAuthClients_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."McpOAuthClients"
    ADD CONSTRAINT "McpOAuthClients_pkey" PRIMARY KEY (id);


--
-- Name: McpOAuthCodes McpOAuthCodes_codeHash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."McpOAuthCodes"
    ADD CONSTRAINT "McpOAuthCodes_codeHash_key" UNIQUE ("codeHash");


--
-- Name: McpOAuthCodes McpOAuthCodes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."McpOAuthCodes"
    ADD CONSTRAINT "McpOAuthCodes_pkey" PRIMARY KEY (id);


--
-- Name: McpOAuthGrants McpOAuthGrants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."McpOAuthGrants"
    ADD CONSTRAINT "McpOAuthGrants_pkey" PRIMARY KEY (id);


--
-- Name: McpOAuthTokens McpOAuthTokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."McpOAuthTokens"
    ADD CONSTRAINT "McpOAuthTokens_pkey" PRIMARY KEY (id);


--
-- Name: McpOAuthTokens McpOAuthTokens_tokenHash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."McpOAuthTokens"
    ADD CONSTRAINT "McpOAuthTokens_tokenHash_key" UNIQUE ("tokenHash");


--
-- Name: Messages Messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Messages"
    ADD CONSTRAINT "Messages_pkey" PRIMARY KEY (id);


--
-- Name: MetaConversionEvents MetaConversionEvents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MetaConversionEvents"
    ADD CONSTRAINT "MetaConversionEvents_pkey" PRIMARY KEY (id);


--
-- Name: MetaWebhookEvents MetaWebhookEvents_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MetaWebhookEvents"
    ADD CONSTRAINT "MetaWebhookEvents_key_key" UNIQUE (key);


--
-- Name: MetaWebhookEvents MetaWebhookEvents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MetaWebhookEvents"
    ADD CONSTRAINT "MetaWebhookEvents_pkey" PRIMARY KEY (id);


--
-- Name: Notifications Notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Notifications"
    ADD CONSTRAINT "Notifications_pkey" PRIMARY KEY (id);


--
-- Name: NpsSurveys NpsSurveys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."NpsSurveys"
    ADD CONSTRAINT "NpsSurveys_pkey" PRIMARY KEY (id);


--
-- Name: OpenbotInsights OpenbotInsights_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OpenbotInsights"
    ADD CONSTRAINT "OpenbotInsights_pkey" PRIMARY KEY (id);


--
-- Name: OutboundDeliveries OutboundDeliveries_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OutboundDeliveries"
    ADD CONSTRAINT "OutboundDeliveries_key_key" UNIQUE (key);


--
-- Name: OutboundDeliveries OutboundDeliveries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OutboundDeliveries"
    ADD CONSTRAINT "OutboundDeliveries_pkey" PRIMARY KEY (id);


--
-- Name: OutboundMessages OutboundMessages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OutboundMessages"
    ADD CONSTRAINT "OutboundMessages_pkey" PRIMARY KEY (id);


--
-- Name: PasswordResets PasswordResets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PasswordResets"
    ADD CONSTRAINT "PasswordResets_pkey" PRIMARY KEY (id);


--
-- Name: Payments Payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Payments"
    ADD CONSTRAINT "Payments_pkey" PRIMARY KEY (id);


--
-- Name: Payments Payments_txid_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Payments"
    ADD CONSTRAINT "Payments_txid_key" UNIQUE (txid);


--
-- Name: Pipelines Pipelines_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Pipelines"
    ADD CONSTRAINT "Pipelines_pkey" PRIMARY KEY (id);


--
-- Name: PoloCourseOffers PoloCourseOffers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloCourseOffers"
    ADD CONSTRAINT "PoloCourseOffers_pkey" PRIMARY KEY (id);


--
-- Name: PoloCoverages PoloCoverages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloCoverages"
    ADD CONSTRAINT "PoloCoverages_pkey" PRIMARY KEY (id);


--
-- Name: PoloInstitutions PoloInstitutions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloInstitutions"
    ADD CONSTRAINT "PoloInstitutions_pkey" PRIMARY KEY ("poloId", "institutionId");


--
-- Name: PoloMembers PoloMembers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloMembers"
    ADD CONSTRAINT "PoloMembers_pkey" PRIMARY KEY (id);


--
-- Name: PoloPageLinks PoloPageLinks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloPageLinks"
    ADD CONSTRAINT "PoloPageLinks_pkey" PRIMARY KEY (id);


--
-- Name: PoloPageSubmissions PoloPageSubmissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloPageSubmissions"
    ADD CONSTRAINT "PoloPageSubmissions_pkey" PRIMARY KEY (id);


--
-- Name: PoloPages PoloPages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloPages"
    ADD CONSTRAINT "PoloPages_pkey" PRIMARY KEY (id);


--
-- Name: PoloPages PoloPages_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloPages"
    ADD CONSTRAINT "PoloPages_slug_key" UNIQUE (slug);


--
-- Name: Polos Polos_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Polos"
    ADD CONSTRAINT "Polos_code_key" UNIQUE (code);


--
-- Name: Polos Polos_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Polos"
    ADD CONSTRAINT "Polos_pkey" PRIMARY KEY (id);


--
-- Name: ProposalTemplateInstitutions ProposalTemplateInstitutions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProposalTemplateInstitutions"
    ADD CONSTRAINT "ProposalTemplateInstitutions_pkey" PRIMARY KEY (id);


--
-- Name: ProposalTemplates ProposalTemplates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProposalTemplates"
    ADD CONSTRAINT "ProposalTemplates_pkey" PRIMARY KEY (id);


--
-- Name: Proposals Proposals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Proposals"
    ADD CONSTRAINT "Proposals_pkey" PRIMARY KEY (id);


--
-- Name: Proposals Proposals_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Proposals"
    ADD CONSTRAINT "Proposals_token_key" UNIQUE (token);


--
-- Name: Queues Queues_color_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Queues"
    ADD CONSTRAINT "Queues_color_key" UNIQUE (color);


--
-- Name: Queues Queues_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Queues"
    ADD CONSTRAINT "Queues_name_key" UNIQUE (name);


--
-- Name: Queues Queues_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Queues"
    ADD CONSTRAINT "Queues_pkey" PRIMARY KEY (id);


--
-- Name: QuickAnswers QuickAnswers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."QuickAnswers"
    ADD CONSTRAINT "QuickAnswers_pkey" PRIMARY KEY (id);


--
-- Name: RefreshSessions RefreshSessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."RefreshSessions"
    ADD CONSTRAINT "RefreshSessions_pkey" PRIMARY KEY (id);


--
-- Name: RegulatoryNorms RegulatoryNorms_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."RegulatoryNorms"
    ADD CONSTRAINT "RegulatoryNorms_key_key" UNIQUE (key);


--
-- Name: RegulatoryNorms RegulatoryNorms_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."RegulatoryNorms"
    ADD CONSTRAINT "RegulatoryNorms_pkey" PRIMARY KEY (id);


--
-- Name: ResellerBillings ResellerBillings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ResellerBillings"
    ADD CONSTRAINT "ResellerBillings_pkey" PRIMARY KEY (id);


--
-- Name: ResellerBillings ResellerBillings_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ResellerBillings"
    ADD CONSTRAINT "ResellerBillings_slug_key" UNIQUE (slug);


--
-- Name: ResellerInvoices ResellerInvoices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ResellerInvoices"
    ADD CONSTRAINT "ResellerInvoices_pkey" PRIMARY KEY (id);


--
-- Name: ResellerPlanLogs ResellerPlanLogs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ResellerPlanLogs"
    ADD CONSTRAINT "ResellerPlanLogs_pkey" PRIMARY KEY (id);


--
-- Name: ResellerPlans ResellerPlans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ResellerPlans"
    ADD CONSTRAINT "ResellerPlans_pkey" PRIMARY KEY ("planId");


--
-- Name: RetentionContacts RetentionContacts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."RetentionContacts"
    ADD CONSTRAINT "RetentionContacts_pkey" PRIMARY KEY (id);


--
-- Name: RetentionMessages RetentionMessages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."RetentionMessages"
    ADD CONSTRAINT "RetentionMessages_pkey" PRIMARY KEY (id);


--
-- Name: Schedules Schedules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Schedules"
    ADD CONSTRAINT "Schedules_pkey" PRIMARY KEY (id);


--
-- Name: SendReleases SendReleases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SendReleases"
    ADD CONSTRAINT "SendReleases_pkey" PRIMARY KEY (id);


--
-- Name: SequelizeMeta SequelizeMeta_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SequelizeMeta"
    ADD CONSTRAINT "SequelizeMeta_pkey" PRIMARY KEY (name);


--
-- Name: Settings Settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Settings"
    ADD CONSTRAINT "Settings_pkey" PRIMARY KEY (key);


--
-- Name: SiteStats SiteStats_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SiteStats"
    ADD CONSTRAINT "SiteStats_pkey" PRIMARY KEY (id);


--
-- Name: SocialAccounts SocialAccounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SocialAccounts"
    ADD CONSTRAINT "SocialAccounts_pkey" PRIMARY KEY (id);


--
-- Name: SocialPosts SocialPosts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SocialPosts"
    ADD CONSTRAINT "SocialPosts_pkey" PRIMARY KEY (id);


--
-- Name: StageAutomationRuns StageAutomationRuns_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StageAutomationRuns"
    ADD CONSTRAINT "StageAutomationRuns_pkey" PRIMARY KEY (id);


--
-- Name: StageAutomations StageAutomations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StageAutomations"
    ADD CONSTRAINT "StageAutomations_pkey" PRIMARY KEY (id);


--
-- Name: StageSuggestions StageSuggestions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StageSuggestions"
    ADD CONSTRAINT "StageSuggestions_pkey" PRIMARY KEY (id);


--
-- Name: StudentTokens StudentTokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StudentTokens"
    ADD CONSTRAINT "StudentTokens_pkey" PRIMARY KEY (id);


--
-- Name: Students Students_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Students"
    ADD CONSTRAINT "Students_pkey" PRIMARY KEY (id);


--
-- Name: Tags Tags_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tags"
    ADD CONSTRAINT "Tags_name_key" UNIQUE (name);


--
-- Name: Tags Tags_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tags"
    ADD CONSTRAINT "Tags_pkey" PRIMARY KEY (id);


--
-- Name: TaskTemplates TaskTemplates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TaskTemplates"
    ADD CONSTRAINT "TaskTemplates_pkey" PRIMARY KEY (id);


--
-- Name: TemplateSubmissions TemplateSubmissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TemplateSubmissions"
    ADD CONSTRAINT "TemplateSubmissions_pkey" PRIMARY KEY (id);


--
-- Name: TicketEvents TicketEvents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketEvents"
    ADD CONSTRAINT "TicketEvents_pkey" PRIMARY KEY (id);


--
-- Name: TicketNotes TicketNotes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketNotes"
    ADD CONSTRAINT "TicketNotes_pkey" PRIMARY KEY (id);


--
-- Name: TicketPins TicketPins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketPins"
    ADD CONSTRAINT "TicketPins_pkey" PRIMARY KEY ("userId", "ticketId");


--
-- Name: TicketTags TicketTags_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketTags"
    ADD CONSTRAINT "TicketTags_pkey" PRIMARY KEY ("ticketId", "tagId");


--
-- Name: Tickets Tickets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tickets"
    ADD CONSTRAINT "Tickets_pkey" PRIMARY KEY (id);


--
-- Name: TutoringIssues TutoringIssues_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TutoringIssues"
    ADD CONSTRAINT "TutoringIssues_pkey" PRIMARY KEY (id);


--
-- Name: UserQueues UserQueues_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."UserQueues"
    ADD CONSTRAINT "UserQueues_pkey" PRIMARY KEY ("userId", "queueId");


--
-- Name: Users Users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Users"
    ADD CONSTRAINT "Users_email_key" UNIQUE (email);


--
-- Name: Users Users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Users"
    ADD CONSTRAINT "Users_pkey" PRIMARY KEY (id);


--
-- Name: WebhookDeliveries WebhookDeliveries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WebhookDeliveries"
    ADD CONSTRAINT "WebhookDeliveries_pkey" PRIMARY KEY (id);


--
-- Name: Webhooks Webhooks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Webhooks"
    ADD CONSTRAINT "Webhooks_pkey" PRIMARY KEY (id);


--
-- Name: WhatsappHistoryChoices WhatsappHistoryChoices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WhatsappHistoryChoices"
    ADD CONSTRAINT "WhatsappHistoryChoices_pkey" PRIMARY KEY (id);


--
-- Name: WhatsappQueues WhatsappQueues_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WhatsappQueues"
    ADD CONSTRAINT "WhatsappQueues_pkey" PRIMARY KEY ("whatsappId", "queueId");


--
-- Name: Whatsapps Whatsapps_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Whatsapps"
    ADD CONSTRAINT "Whatsapps_name_key" UNIQUE (name);


--
-- Name: Whatsapps Whatsapps_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Whatsapps"
    ADD CONSTRAINT "Whatsapps_pkey" PRIMARY KEY (id);


--
-- Name: WppKeys WppKeys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WppKeys"
    ADD CONSTRAINT "WppKeys_pkey" PRIMARY KEY (id);


--
-- Name: PoloCoverages_city_state; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "PoloCoverages_city_state" ON public."PoloCoverages" USING btree ("cityKey", COALESCE(state, ''::character varying));


--
-- Name: PoloCoverages_poloId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "PoloCoverages_poloId" ON public."PoloCoverages" USING btree ("poloId");


--
-- Name: academic_analyses_rgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX academic_analyses_rgm ON public."AcademicAnalyses" USING btree (rgm);


--
-- Name: academic_analyses_student_id_version; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX academic_analyses_student_id_version ON public."AcademicAnalyses" USING btree ("studentId", version);


--
-- Name: academic_analyses_user_id_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX academic_analyses_user_id_created_at ON public."AcademicAnalyses" USING btree ("userId", "createdAt");


--
-- Name: affiliate_audiences_target_type_target_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX affiliate_audiences_target_type_target_id ON public."AffiliateAudiences" USING btree ("targetType", "targetId");


--
-- Name: affiliate_bonuses_affiliate_id_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX affiliate_bonuses_affiliate_id_status ON public."AffiliateBonuses" USING btree ("affiliateId", status);


--
-- Name: affiliate_clicks_affiliate_id_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX affiliate_clicks_affiliate_id_created_at ON public."AffiliateClicks" USING btree ("affiliateId", "createdAt");


--
-- Name: affiliates_owner_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX affiliates_owner_id ON public."Affiliates" USING btree ("ownerId");


--
-- Name: agent_metric_events_agent_id_event_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX agent_metric_events_agent_id_event_created_at ON public."AgentMetricEvents" USING btree ("agentId", event, "createdAt");


--
-- Name: agent_metric_once; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX agent_metric_once ON public."AgentMetricEvents" USING btree ("leadId", event) WHERE ((once = true) AND ("leadId" IS NOT NULL));


--
-- Name: agent_notices_ends_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX agent_notices_ends_at ON public."AgentNotices" USING btree ("endsAt");


--
-- Name: agent_turn_logs_agent_id_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX agent_turn_logs_agent_id_created_at ON public."AgentTurnLogs" USING btree ("agentId", "createdAt");


--
-- Name: agent_turn_logs_flow_id_node_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX agent_turn_logs_flow_id_node_id ON public."AgentTurnLogs" USING btree ("flowId", "nodeId");


--
-- Name: agent_turn_logs_lead_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX agent_turn_logs_lead_id ON public."AgentTurnLogs" USING btree ("leadId");


--
-- Name: agent_turn_logs_ticket_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX agent_turn_logs_ticket_id ON public."AgentTurnLogs" USING btree ("ticketId");


--
-- Name: ai_agent_revisions_agent_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_agent_revisions_agent_idx ON public."AiAgentRevisions" USING btree ("agentId", "createdAt");


--
-- Name: ai_budget_expiry; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_budget_expiry ON public."AiBudgetReservations" USING btree ("expiresAt");


--
-- Name: ai_eval_cases_agent_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_eval_cases_agent_idx ON public."AiEvalCases" USING btree ("agentId");


--
-- Name: ai_learnings_agent_id_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_learnings_agent_id_status ON public."AiLearnings" USING btree ("agentId", status);


--
-- Name: ai_learnings_ticket_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_learnings_ticket_id ON public."AiLearnings" USING btree ("ticketId");


--
-- Name: ai_rules_agent_id_active_kind; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_rules_agent_id_active_kind ON public."AiRules" USING btree ("agentId", active, kind);


--
-- Name: ai_usage_agent_id_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_usage_agent_id_created_at ON public."AiUsage" USING btree ("agentId", "createdAt");


--
-- Name: ai_usage_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_usage_created_at ON public."AiUsage" USING btree ("createdAt");


--
-- Name: ai_usage_user_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ai_usage_user_created ON public."AiUsage" USING btree ("userId", "createdAt");


--
-- Name: aiagents_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX aiagents_institution_id ON public."AiAgents" USING btree ("institutionId");


--
-- Name: analysis_events_kind_analysis_id_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX analysis_events_kind_analysis_id_created_at ON public."AnalysisEvents" USING btree (kind, "analysisId", "createdAt");


--
-- Name: automation_traces_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX automation_traces_created_at ON public."AutomationTraces" USING btree ("createdAt");


--
-- Name: automation_traces_ticket_id_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX automation_traces_ticket_id_created_at ON public."AutomationTraces" USING btree ("ticketId", "createdAt");


--
-- Name: automationtriggers_event_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX automationtriggers_event_idx ON public."AutomationTriggers" USING btree (event, active);


--
-- Name: billet_access_log_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX billet_access_log_at ON public."BilletAccessLog" USING btree (at);


--
-- Name: billet_access_log_billet; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX billet_access_log_billet ON public."BilletAccessLog" USING btree ("billetId", at);


--
-- Name: billet_alert_logs_sent_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX billet_alert_logs_sent_idx ON public."BilletAlertLogs" USING btree ("sentAt");


--
-- Name: billet_alert_logs_window_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX billet_alert_logs_window_idx ON public."BilletAlertLogs" USING btree ("windowId");


--
-- Name: billet_batch_items_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX billet_batch_items_unique ON public."BilletBatchItems" USING btree ("batchId", "billetId");


--
-- Name: billet_collect_windows_polo_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX billet_collect_windows_polo_status_idx ON public."BilletCollectWindows" USING btree ("poloId", status);


--
-- Name: billet_cycles_month_polo; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX billet_cycles_month_polo ON public."BilletCycles" USING btree (month, "poloId");


--
-- Name: billet_events_billet; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX billet_events_billet ON public."BilletEvents" USING btree ("billetId", at);


--
-- Name: billet_export_logs_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX billet_export_logs_created_idx ON public."BilletExportLogs" USING btree ("createdAt");


--
-- Name: billet_imports_cycle; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX billet_imports_cycle ON public."BilletImports" USING btree ("cycleId");


--
-- Name: billet_refresh_open_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX billet_refresh_open_unique ON public."BilletRefreshRequests" USING btree ("billetId") WHERE ((status)::text = 'pedido'::text);


--
-- Name: billet_sends_provider_msg; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX billet_sends_provider_msg ON public."BilletSends" USING btree ("providerMsgId");


--
-- Name: billet_sends_sender; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX billet_sends_sender ON public."BilletSends" USING btree ("whatsappId", status);


--
-- Name: billet_sends_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX billet_sends_unique ON public."BilletSends" USING btree ("batchId", "billetId", channel);


--
-- Name: billets_current_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX billets_current_unique ON public."Billets" USING btree ("studentId", kind, "pdfDueDate") WHERE (("supersededById" IS NULL) AND ("canceledAt" IS NULL) AND ("studentId" IS NOT NULL) AND ("pdfDueDate" IS NOT NULL));


--
-- Name: billets_cycle_student_kind; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX billets_cycle_student_kind ON public."Billets" USING btree ("cycleId", "studentId", kind) WHERE (("studentId" IS NOT NULL) AND ("supersededById" IS NULL));


--
-- Name: billets_sha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX billets_sha ON public."Billets" USING btree ("fileSha256");


--
-- Name: campaign_shippings_campaign_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX campaign_shippings_campaign_status ON public."CampaignShippings" USING btree ("campaignId", status);


--
-- Name: campaign_shippings_number_sent; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX campaign_shippings_number_sent ON public."CampaignShippings" USING btree (number, "sentAt");


--
-- Name: campaigns_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX campaigns_institution_id ON public."Campaigns" USING btree ("institutionId");


--
-- Name: chat_flow_versions_flow_id_version; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chat_flow_versions_flow_id_version ON public."ChatFlowVersions" USING btree ("flowId", version);


--
-- Name: chatflowruns_flow_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chatflowruns_flow_created_idx ON public."ChatFlowRuns" USING btree ("flowId", "createdAt");


--
-- Name: chatflowruns_resume_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chatflowruns_resume_idx ON public."ChatFlowRuns" USING btree (status, "resumeAt");


--
-- Name: chatflowruns_ticket_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX chatflowruns_ticket_idx ON public."ChatFlowRuns" USING btree ("ticketId", status);


--
-- Name: chatflowstats_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX chatflowstats_unique ON public."ChatFlowStats" USING btree ("flowId", "nodeId");


--
-- Name: client_errors_code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX client_errors_code ON public."ClientErrors" USING btree (code);


--
-- Name: client_errors_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX client_errors_created_at ON public."ClientErrors" USING btree ("createdAt");


--
-- Name: client_errors_route; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX client_errors_route ON public."ClientErrors" USING btree (route);


--
-- Name: commercial_grades_catalog_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX commercial_grades_catalog_key ON public."CommercialGrades" USING btree ("catalogKey");


--
-- Name: commercial_grades_content_hash; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX commercial_grades_content_hash ON public."CommercialGrades" USING btree ("contentHash");


--
-- Name: commercial_grades_course_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX commercial_grades_course_name ON public."CommercialGrades" USING btree ("courseName");


--
-- Name: consent_terms_kind_version; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX consent_terms_kind_version ON public."ConsentTerms" USING btree (kind, version);


--
-- Name: consultant_reviews_day_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX consultant_reviews_day_idx ON public."ConsultantReviews" USING btree (day);


--
-- Name: consultant_reviews_ticket_day; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX consultant_reviews_ticket_day ON public."ConsultantReviews" USING btree ("ticketId", day);


--
-- Name: consultant_reviews_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX consultant_reviews_user_idx ON public."ConsultantReviews" USING btree ("userId", "createdAt");


--
-- Name: contact_list_items_list; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contact_list_items_list ON public."ContactListItems" USING btree ("contactListId");


--
-- Name: contacts_community_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contacts_community_id_idx ON public."Contacts" USING btree ("communityId") WHERE ("communityId" IS NOT NULL);


--
-- Name: contacts_is_personal_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contacts_is_personal_idx ON public."Contacts" USING btree ("isPersonal") WHERE ("isPersonal" = true);


--
-- Name: contacts_is_staff_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contacts_is_staff_idx ON public."Contacts" USING btree ("isStaff") WHERE ("isStaff" = true);


--
-- Name: contacts_kind_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contacts_kind_idx ON public."Contacts" USING btree (kind) WHERE ((kind)::text <> 'person'::text);


--
-- Name: contacts_parent_group_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contacts_parent_group_idx ON public."Contacts" USING btree ("parentGroupId") WHERE ("parentGroupId" IS NOT NULL);


--
-- Name: contacts_phone_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contacts_phone_key_idx ON public."Contacts" USING btree ((
CASE
    WHEN (((number)::text ~~ '55%'::text) AND (length((number)::text) = ANY (ARRAY[12, 13]))) THEN ((substr((number)::text, 3, 2) || "right"((number)::text, 8)))::character varying
    ELSE number
END));


--
-- Name: contacts_pic_checked_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX contacts_pic_checked_at ON public."Contacts" USING btree ("picCheckedAt");


--
-- Name: conversation_readings_lead; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX conversation_readings_lead ON public."ConversationReadings" USING btree ("leadId");


--
-- Name: conversation_readings_once; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX conversation_readings_once ON public."ConversationReadings" USING btree (kind, "ticketId", ref);


--
-- Name: conversation_readings_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX conversation_readings_status ON public."ConversationReadings" USING btree (status, kind);


--
-- Name: copilot_requests_connection_day; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX copilot_requests_connection_day ON public."CopilotRequests" USING btree ("whatsappId", "createdAt");


--
-- Name: copilot_requests_daily; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX copilot_requests_daily ON public."CopilotRequests" USING btree ("createdAt");


--
-- Name: copilot_requests_message_version; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX copilot_requests_message_version ON public."CopilotRequests" USING btree ("ticketId", "contextKey", "configVersion");


--
-- Name: copilot_requests_outcome; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX copilot_requests_outcome ON public."CopilotRequests" USING btree ("ticketId", "userId", outcome);


--
-- Name: copilot_requests_user_day; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX copilot_requests_user_day ON public."CopilotRequests" USING btree ("userId", "createdAt");


--
-- Name: copilot_snapshots_user_id_updated_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX copilot_snapshots_user_id_updated_at ON public."CopilotSnapshots" USING btree ("userId", "updatedAt");


--
-- Name: course_cohorts_course_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_cohorts_course_idx ON public."CourseCohorts" USING btree ("courseId", "intakeTerm");


--
-- Name: course_materials_course_id_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_materials_course_id_created_at ON public."CourseMaterials" USING btree ("courseId", "createdAt");


--
-- Name: course_regulations_course_id_intake_term; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX course_regulations_course_id_intake_term ON public."CourseRegulations" USING btree ("courseId", "intakeTerm");


--
-- Name: crm_list_items_list_value; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX crm_list_items_list_value ON public."CrmListItems" USING btree (list, value);


--
-- Name: curricular_analyses_lead_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX curricular_analyses_lead_id ON public."CurricularAnalyses" USING btree ("leadId");


--
-- Name: curricular_analyses_user_id_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX curricular_analyses_user_id_created_at ON public."CurricularAnalyses" USING btree ("userId", "createdAt");


--
-- Name: curricular_followup_due_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX curricular_followup_due_idx ON public."CurricularAnalyses" USING btree ("followUpDueAt") WHERE ("followUpDueAt" IS NOT NULL);


--
-- Name: data_purge_runs_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX data_purge_runs_created ON public."DataPurgeRuns" USING btree ("createdAt");


--
-- Name: demo_requests_status_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX demo_requests_status_created_at ON public."DemoRequests" USING btree (status, "createdAt");


--
-- Name: enrollment_forms_lead; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX enrollment_forms_lead ON public."EnrollmentForms" USING btree ("leadId");


--
-- Name: enrollment_proofs_lead_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX enrollment_proofs_lead_id ON public."EnrollmentProofs" USING btree ("leadId");


--
-- Name: goal_changes_goal_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX goal_changes_goal_id ON public."GoalChanges" USING btree ("goalId");


--
-- Name: goal_members_goal_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX goal_members_goal_idx ON public."GoalMembers" USING btree ("goalId", "position");


--
-- Name: goal_polos_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX goal_polos_unique ON public."GoalPolos" USING btree ("goalId", "poloId");


--
-- Name: instagram_comment_actions_trigger_id_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX instagram_comment_actions_trigger_id_created_at ON public."InstagramCommentActions" USING btree ("triggerId", "createdAt");


--
-- Name: instagram_comment_actions_whatsapp_id_from_id_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX instagram_comment_actions_whatsapp_id_from_id_created_at ON public."InstagramCommentActions" USING btree ("whatsappId", "fromId", "createdAt");


--
-- Name: instagram_comments_whatsapp_id_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX instagram_comments_whatsapp_id_created_at ON public."InstagramComments" USING btree ("whatsappId", "createdAt");


--
-- Name: institutions_one_default; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX institutions_one_default ON public."Institutions" USING btree ((true)) WHERE ("isDefault" = true);


--
-- Name: institutions_slug; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX institutions_slug ON public."Institutions" USING btree (slug);


--
-- Name: kb_chunks_document_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX kb_chunks_document_id ON public."KbChunks" USING btree ("documentId");


--
-- Name: kb_chunks_tsv_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX kb_chunks_tsv_idx ON public."KbChunks" USING gin (tsv);


--
-- Name: kb_documents_topic; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX kb_documents_topic ON public."KbDocuments" USING btree (topic);


--
-- Name: lead_activities_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_activities_created_idx ON public."LeadActivities" USING btree ("createdAt");


--
-- Name: lead_activities_lead; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_activities_lead ON public."LeadActivities" USING btree ("leadId");


--
-- Name: lead_activities_type_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_activities_type_created ON public."LeadActivities" USING btree (type, "createdAt");


--
-- Name: lead_activities_type_user_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_activities_type_user_created ON public."LeadActivities" USING btree (type, "userId", "createdAt");


--
-- Name: lead_activities_user_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_activities_user_created_idx ON public."LeadActivities" USING btree ("userId", "createdAt");


--
-- Name: lead_commercials_ready_for_consultant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_commercials_ready_for_consultant ON public."LeadCommercials" USING btree ("readyForConsultant");


--
-- Name: lead_commercials_ready_for_proposal; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_commercials_ready_for_proposal ON public."LeadCommercials" USING btree ("readyForProposal");


--
-- Name: lead_commercials_temperature; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_commercials_temperature ON public."LeadCommercials" USING btree (temperature);


--
-- Name: lead_documents_lead_id_name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX lead_documents_lead_id_name ON public."LeadDocuments" USING btree ("leadId", name);


--
-- Name: lead_enrollments_enrolled_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_enrollments_enrolled_idx ON public."LeadEnrollments" USING btree ("enrolledAt");


--
-- Name: lead_enrollments_lead_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_enrollments_lead_id ON public."LeadEnrollments" USING btree ("leadId");


--
-- Name: lead_enrollments_owner_id_enrolled_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_enrollments_owner_id_enrolled_at ON public."LeadEnrollments" USING btree ("ownerId", "enrolledAt");


--
-- Name: lead_enrollments_polo_id_enrolled_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_enrollments_polo_id_enrolled_at ON public."LeadEnrollments" USING btree ("poloId", "enrolledAt");


--
-- Name: lead_magnet_submissions_day; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_magnet_submissions_day ON public."LeadMagnetSubmissions" USING btree ("createdAt");


--
-- Name: lead_magnet_submissions_phone; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_magnet_submissions_phone ON public."LeadMagnetSubmissions" USING btree ("phoneHash", "createdAt");


--
-- Name: lead_pilots_active_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX lead_pilots_active_unique ON public."LeadPilots" USING btree ("leadId") WHERE ((status)::text = 'active'::text);


--
-- Name: lead_pilots_due; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_pilots_due ON public."LeadPilots" USING btree ("nextDueAt") WHERE ((status)::text = 'active'::text);


--
-- Name: lead_reminder_logs_lead_id_key_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_reminder_logs_lead_id_key_created_at ON public."LeadReminderLogs" USING btree ("leadId", key, "createdAt");


--
-- Name: lead_stages_pipeline_position; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_stages_pipeline_position ON public."LeadStages" USING btree ("pipelineId", "position");


--
-- Name: lead_tasks_automation_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX lead_tasks_automation_key ON public."LeadTasks" USING btree ("automationKey");


--
-- Name: lead_tasks_due_unnotified; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_tasks_due_unnotified ON public."LeadTasks" USING btree ("dueAt") WHERE (("doneAt" IS NULL) AND ("notifiedAt" IS NULL));


--
-- Name: lead_tasks_lead; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_tasks_lead ON public."LeadTasks" USING btree ("leadId");


--
-- Name: lead_tasks_lead_kind; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_tasks_lead_kind ON public."LeadTasks" USING btree ("leadId", kind);


--
-- Name: lead_tasks_user_open; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX lead_tasks_user_open ON public."LeadTasks" USING btree ("userId", "doneAt", "dueAt");


--
-- Name: leads_affiliate_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_affiliate_id ON public."Leads" USING btree ("affiliateId");


--
-- Name: leads_arrived; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_arrived ON public."Leads" USING btree (COALESCE("firstMessageAt", "createdAt")) WHERE ((origin)::text = 'novo'::text);


--
-- Name: leads_contact_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_contact_idx ON public."Leads" USING btree ("contactId");


--
-- Name: leads_cpf_hash; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_cpf_hash ON public."Leads" USING btree ("cpfHash");


--
-- Name: leads_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_created_at ON public."Leads" USING btree ("createdAt");


--
-- Name: leads_email; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_email ON public."Leads" USING btree (email);


--
-- Name: leads_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_institution_id ON public."Leads" USING btree ("institutionId");


--
-- Name: leads_next_follow_up_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_next_follow_up_idx ON public."Leads" USING btree ("nextFollowUpAt") WHERE ("nextFollowUpAt" IS NOT NULL);


--
-- Name: leads_onboarding_enrolled_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_onboarding_enrolled_idx ON public."Leads" USING btree ("onboardingStatus", "enrolledAt") WHERE ("enrolledAt" IS NOT NULL);


--
-- Name: leads_onboarding_tutor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_onboarding_tutor_id ON public."Leads" USING btree ("onboardingTutorId");


--
-- Name: leads_owner_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_owner_id ON public."Leads" USING btree ("ownerId");


--
-- Name: leads_phone; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_phone ON public."Leads" USING btree (phone);


--
-- Name: leads_phone_key_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_phone_key_idx ON public."Leads" USING btree ((
CASE
    WHEN (((phone)::text ~~ '55%'::text) AND (length((phone)::text) = ANY (ARRAY[12, 13]))) THEN ((substr((phone)::text, 3, 2) || "right"((phone)::text, 8)))::character varying
    ELSE phone
END));


--
-- Name: leads_pipeline_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_pipeline_idx ON public."Leads" USING btree ("pipelineId");


--
-- Name: leads_polo_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_polo_id_idx ON public."Leads" USING btree ("poloId") WHERE ("poloId" IS NOT NULL);


--
-- Name: leads_queue_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_queue_idx ON public."Leads" USING btree ("updatedAt" DESC) WHERE (("ownerId" IS NULL) AND ("enrolledAt" IS NULL) AND ("wonAt" IS NULL) AND ("lostAt" IS NULL) AND ("isHistorical" = false) AND (("onboardingStatus")::text = 'none'::text));


--
-- Name: leads_recovery_state; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_recovery_state ON public."Leads" USING btree ("recoveryState");


--
-- Name: leads_rgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_rgm ON public."Leads" USING btree (rgm);


--
-- Name: leads_stage_historical; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_stage_historical ON public."Leads" USING btree ("stageId", "isHistorical");


--
-- Name: leads_stage_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_stage_id ON public."Leads" USING btree ("stageId");


--
-- Name: leads_won_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leads_won_at_idx ON public."Leads" USING btree ("wonAt") WHERE ("wonAt" IS NOT NULL);


--
-- Name: marketing_spends_month_source; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX marketing_spends_month_source ON public."MarketingSpends" USING btree (month, source);


--
-- Name: mcp_oauth_grants_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX mcp_oauth_grants_user ON public."McpOAuthGrants" USING btree ("userId");


--
-- Name: mcp_oauth_tokens_expires; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX mcp_oauth_tokens_expires ON public."McpOAuthTokens" USING btree ("expiresAt");


--
-- Name: mcp_oauth_tokens_grant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX mcp_oauth_tokens_grant ON public."McpOAuthTokens" USING btree ("grantId");


--
-- Name: messages_author_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messages_author_created ON public."Messages" USING btree ("authorUserId", "createdAt") WHERE ("fromMe" = true);


--
-- Name: messages_contact_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messages_contact_idx ON public."Messages" USING btree ("contactId") WHERE ("contactId" IS NOT NULL);


--
-- Name: messages_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messages_created_at ON public."Messages" USING btree ("createdAt");


--
-- Name: messages_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messages_created_at_idx ON public."Messages" USING btree ("createdAt");


--
-- Name: messages_finance_billet; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messages_finance_billet ON public."Messages" USING btree ("financeBilletId") WHERE ("financeBilletId" IS NOT NULL);


--
-- Name: messages_ticket_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messages_ticket_created_idx ON public."Messages" USING btree ("ticketId", "createdAt");


--
-- Name: messages_ticket_unread_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messages_ticket_unread_idx ON public."Messages" USING btree ("ticketId") WHERE ((read = false) AND ("fromMe" = false));


--
-- Name: messages_unconfirmed_ack; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX messages_unconfirmed_ack ON public."Messages" USING btree ("createdAt") WHERE (("fromMe" = true) AND (ack < 3));


--
-- Name: meta_conversion_events_once; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX meta_conversion_events_once ON public."MetaConversionEvents" USING btree ("eventId");


--
-- Name: meta_conversion_events_queue; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX meta_conversion_events_queue ON public."MetaConversionEvents" USING btree (status, "nextAttemptAt");


--
-- Name: meta_webhook_events_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX meta_webhook_events_status_idx ON public."MetaWebhookEvents" USING btree (status, "nextAt");


--
-- Name: notifications_user_dedupe; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX notifications_user_dedupe ON public."Notifications" USING btree ("userId", "dedupeKey");


--
-- Name: notifications_user_read; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notifications_user_read ON public."Notifications" USING btree ("userId", "readAt", "createdAt");


--
-- Name: nps_surveys_contact_id_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX nps_surveys_contact_id_status ON public."NpsSurveys" USING btree ("contactId", status);


--
-- Name: nps_surveys_lead_id_kind; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX nps_surveys_lead_id_kind ON public."NpsSurveys" USING btree ("leadId", kind);


--
-- Name: nps_surveys_sent_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX nps_surveys_sent_at_idx ON public."NpsSurveys" USING btree ("sentAt");


--
-- Name: openbot_insights_dedupe_live; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX openbot_insights_dedupe_live ON public."OpenbotInsights" USING btree ("dedupeKey") WHERE ("resolvedAt" IS NULL);


--
-- Name: openbot_insights_expires; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX openbot_insights_expires ON public."OpenbotInsights" USING btree ("expiresAt");


--
-- Name: outbound_daily_usage; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_daily_usage ON public."OutboundDeliveries" USING btree ("createdAt", status);


--
-- Name: outbound_deliveries_number_automated_day; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_deliveries_number_automated_day ON public."OutboundDeliveries" USING btree ("whatsappId", automated, "createdAt");


--
-- Name: outbound_deliveries_number_category_month; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_deliveries_number_category_month ON public."OutboundDeliveries" USING btree ("whatsappId", category, "createdAt");


--
-- Name: outbound_deliveries_status_updated; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_deliveries_status_updated ON public."OutboundDeliveries" USING btree (status, "updatedAt");


--
-- Name: outbound_deliveries_user_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_deliveries_user_created ON public."OutboundDeliveries" USING btree ("userId", "createdAt");


--
-- Name: outbound_messages_status_next; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_messages_status_next ON public."OutboundMessages" USING btree (status, "nextAttemptAt");


--
-- Name: outbound_messages_ticket_client_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX outbound_messages_ticket_client_key ON public."OutboundMessages" USING btree ("ticketId", "clientKey");


--
-- Name: outbound_messages_user_sent; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX outbound_messages_user_sent ON public."OutboundMessages" USING btree ("userId", "sentAt");


--
-- Name: password_resets_token_hash; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX password_resets_token_hash ON public."PasswordResets" USING btree ("tokenHash");


--
-- Name: password_resets_user_id_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX password_resets_user_id_created_at ON public."PasswordResets" USING btree ("userId", "createdAt");


--
-- Name: payments_lead_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payments_lead_id ON public."Payments" USING btree ("leadId");


--
-- Name: payments_recipient_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payments_recipient_idx ON public."Payments" USING btree ("recipientUserId", status);


--
-- Name: payments_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payments_status ON public."Payments" USING btree (status);


--
-- Name: polo_course_offers_course; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX polo_course_offers_course ON public."PoloCourseOffers" USING btree ("courseId");


--
-- Name: polo_course_offers_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX polo_course_offers_unique ON public."PoloCourseOffers" USING btree ("poloId", "courseId", modality);


--
-- Name: polo_members_polo_id_user_id_role; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX polo_members_polo_id_user_id_role ON public."PoloMembers" USING btree ("poloId", "userId", role);


--
-- Name: polo_page_links_page_id_position; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX polo_page_links_page_id_position ON public."PoloPageLinks" USING btree ("pageId", "position");


--
-- Name: polo_page_submissions_page_id_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX polo_page_submissions_page_id_created_at ON public."PoloPageSubmissions" USING btree ("pageId", "createdAt");


--
-- Name: polo_page_submissions_phone_hash_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX polo_page_submissions_phone_hash_created_at ON public."PoloPageSubmissions" USING btree ("phoneHash", "createdAt");


--
-- Name: polo_pages_polo_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX polo_pages_polo_id ON public."PoloPages" USING btree ("poloId");


--
-- Name: polos_siaa_code; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX polos_siaa_code ON public."Polos" USING btree ("siaaCode") WHERE ("siaaCode" IS NOT NULL);


--
-- Name: proposal_template_institutions_template_id_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX proposal_template_institutions_template_id_institution_id ON public."ProposalTemplateInstitutions" USING btree ("templateId", "institutionId");


--
-- Name: proposals_affiliate_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX proposals_affiliate_id ON public."Proposals" USING btree ("affiliateId");


--
-- Name: proposals_recipient_cpf_hash; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX proposals_recipient_cpf_hash ON public."Proposals" USING btree ("recipientCpfHash");


--
-- Name: refresh_sessions_expires_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX refresh_sessions_expires_at ON public."RefreshSessions" USING btree ("expiresAt");


--
-- Name: refresh_sessions_family; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX refresh_sessions_family ON public."RefreshSessions" USING btree (family);


--
-- Name: refresh_sessions_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX refresh_sessions_user_id ON public."RefreshSessions" USING btree ("userId");


--
-- Name: reseller_invoices_slug_mes; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX reseller_invoices_slug_mes ON public."ResellerInvoices" USING btree (slug, mes);


--
-- Name: retention_contacts_lead_id_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX retention_contacts_lead_id_created_at ON public."RetentionContacts" USING btree ("leadId", "createdAt");


--
-- Name: retention_messages_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX retention_messages_created_at ON public."RetentionMessages" USING btree ("createdAt");


--
-- Name: retention_messages_lead_id_kind; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX retention_messages_lead_id_kind ON public."RetentionMessages" USING btree ("leadId", kind);


--
-- Name: retention_messages_whatsapp_id_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX retention_messages_whatsapp_id_created_at ON public."RetentionMessages" USING btree ("whatsappId", "createdAt");


--
-- Name: schedules_status_send; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX schedules_status_send ON public."Schedules" USING btree (status, "sendAt");


--
-- Name: send_releases_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX send_releases_status ON public."SendReleases" USING btree (status);


--
-- Name: send_releases_user_month; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX send_releases_user_month ON public."SendReleases" USING btree ("userId", month);


--
-- Name: site_stats_day_event_source; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX site_stats_day_event_source ON public."SiteStats" USING btree (day, event, source);


--
-- Name: social_accounts_network_external_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX social_accounts_network_external_id ON public."SocialAccounts" USING btree (network, "externalId");


--
-- Name: social_posts_group_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX social_posts_group_id ON public."SocialPosts" USING btree ("groupId");


--
-- Name: social_posts_scheduled_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX social_posts_scheduled_at ON public."SocialPosts" USING btree ("scheduledAt");


--
-- Name: social_posts_status_next_attempt_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX social_posts_status_next_attempt_at ON public."SocialPosts" USING btree (status, "nextAttemptAt");


--
-- Name: stage_automation_runs_due_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stage_automation_runs_due_idx ON public."StageAutomationRuns" USING btree (status, "dueAt");


--
-- Name: stage_automation_runs_pending_uq; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX stage_automation_runs_pending_uq ON public."StageAutomationRuns" USING btree ("automationId", "leadId") WHERE ((status)::text = 'pending'::text);


--
-- Name: stage_automations_stage_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stage_automations_stage_idx ON public."StageAutomations" USING btree ("stageId", active);


--
-- Name: stage_suggestions_pending_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX stage_suggestions_pending_unique ON public."StageSuggestions" USING btree ("leadId") WHERE ((status)::text = 'pending'::text);


--
-- Name: stage_suggestions_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX stage_suggestions_status ON public."StageSuggestions" USING btree (status, "createdAt");


--
-- Name: student_tokens_token_hash; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX student_tokens_token_hash ON public."StudentTokens" USING btree ("tokenHash");


--
-- Name: students_responsible_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX students_responsible_user_id ON public."Students" USING btree ("responsibleUserId");


--
-- Name: students_rgm; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX students_rgm ON public."Students" USING btree (rgm);


--
-- Name: ticket_events_ticket_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ticket_events_ticket_created_idx ON public."TicketEvents" USING btree ("ticketId", "createdAt");


--
-- Name: ticket_notes_lead; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ticket_notes_lead ON public."TicketNotes" USING btree ("leadId");


--
-- Name: ticket_notes_ticket; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ticket_notes_ticket ON public."TicketNotes" USING btree ("ticketId", "createdAt");


--
-- Name: tickets_contact_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_contact_idx ON public."Tickets" USING btree ("contactId");


--
-- Name: tickets_handoff_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_handoff_at ON public."Tickets" USING btree ("handoffAt");


--
-- Name: tickets_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_institution_id ON public."Tickets" USING btree ("institutionId");


--
-- Name: tickets_last_message_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_last_message_at_idx ON public."Tickets" USING btree ("lastMessageAt");


--
-- Name: tickets_lead_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_lead_id ON public."Tickets" USING btree ("leadId");


--
-- Name: tickets_one_live_per_number; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX tickets_one_live_per_number ON public."Tickets" USING btree ("contactId", "whatsappId") WHERE (("isGroup" = false) AND ("isHistorical" = false));


--
-- Name: tickets_queue_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_queue_idx ON public."Tickets" USING btree ("queueId");


--
-- Name: tickets_status_last_message_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_status_last_message_idx ON public."Tickets" USING btree (status, "lastMessageAt" DESC);


--
-- Name: tickets_user_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_user_status_idx ON public."Tickets" USING btree ("userId", status);


--
-- Name: tickets_waiting_response; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_waiting_response ON public."Tickets" USING btree (status, "lastMessageFromMe", "lastMessageAt");


--
-- Name: tickets_whatsapp_contact_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tickets_whatsapp_contact_idx ON public."Tickets" USING btree ("whatsappId", "contactId");


--
-- Name: tutoring_issues_ticket; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tutoring_issues_ticket ON public."TutoringIssues" USING btree ("ticketId");


--
-- Name: tutoring_issues_tutor_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX tutoring_issues_tutor_status ON public."TutoringIssues" USING btree ("tutorId", status);


--
-- Name: webhook_deliveries_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX webhook_deliveries_created_at ON public."WebhookDeliveries" USING btree ("createdAt");


--
-- Name: webhook_deliveries_status_next_attempt_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX webhook_deliveries_status_next_attempt_at ON public."WebhookDeliveries" USING btree (status, "nextAttemptAt");


--
-- Name: whatsapp_history_choices_number; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX whatsapp_history_choices_number ON public."WhatsappHistoryChoices" USING btree ("whatsappId", "createdAt");


--
-- Name: whatsapps_institution_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX whatsapps_institution_id ON public."Whatsapps" USING btree ("institutionId");


--
-- Name: wpp_keys_connection_type_key_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX wpp_keys_connection_type_key_unique ON public."WppKeys" USING btree ("connectionId", type, "keyId");


--
-- Name: AcademicAnalyses AcademicAnalyses_studentId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AcademicAnalyses"
    ADD CONSTRAINT "AcademicAnalyses_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES public."Students"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: AffiliateAudiences AffiliateAudiences_affiliateId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateAudiences"
    ADD CONSTRAINT "AffiliateAudiences_affiliateId_fkey" FOREIGN KEY ("affiliateId") REFERENCES public."Affiliates"(id) ON DELETE CASCADE;


--
-- Name: AffiliateAudiences AffiliateAudiences_ownerId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateAudiences"
    ADD CONSTRAINT "AffiliateAudiences_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES public."Users"(id) ON DELETE CASCADE;


--
-- Name: AffiliateBonuses AffiliateBonuses_affiliateId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateBonuses"
    ADD CONSTRAINT "AffiliateBonuses_affiliateId_fkey" FOREIGN KEY ("affiliateId") REFERENCES public."Affiliates"(id) ON DELETE CASCADE;


--
-- Name: AffiliateBonuses AffiliateBonuses_approvedBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateBonuses"
    ADD CONSTRAINT "AffiliateBonuses_approvedBy_fkey" FOREIGN KEY ("approvedBy") REFERENCES public."Users"(id) ON DELETE SET NULL;


--
-- Name: AffiliateBonuses AffiliateBonuses_campaignId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateBonuses"
    ADD CONSTRAINT "AffiliateBonuses_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES public."AffiliateCampaigns"(id) ON DELETE SET NULL;


--
-- Name: AffiliateBonuses AffiliateBonuses_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateBonuses"
    ADD CONSTRAINT "AffiliateBonuses_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON DELETE CASCADE;


--
-- Name: AffiliateBonuses AffiliateBonuses_paidBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateBonuses"
    ADD CONSTRAINT "AffiliateBonuses_paidBy_fkey" FOREIGN KEY ("paidBy") REFERENCES public."Users"(id) ON DELETE SET NULL;


--
-- Name: AffiliateCampaigns AffiliateCampaigns_createdBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateCampaigns"
    ADD CONSTRAINT "AffiliateCampaigns_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES public."Users"(id) ON DELETE SET NULL;


--
-- Name: AffiliateClicks AffiliateClicks_affiliateId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateClicks"
    ADD CONSTRAINT "AffiliateClicks_affiliateId_fkey" FOREIGN KEY ("affiliateId") REFERENCES public."Affiliates"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: AffiliateMaterials AffiliateMaterials_campaignId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateMaterials"
    ADD CONSTRAINT "AffiliateMaterials_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES public."AffiliateCampaigns"(id) ON DELETE SET NULL;


--
-- Name: AffiliateMaterials AffiliateMaterials_courseId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateMaterials"
    ADD CONSTRAINT "AffiliateMaterials_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES public."Courses"(id) ON DELETE SET NULL;


--
-- Name: AffiliateMaterials AffiliateMaterials_createdBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AffiliateMaterials"
    ADD CONSTRAINT "AffiliateMaterials_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES public."Users"(id) ON DELETE SET NULL;


--
-- Name: Affiliates Affiliates_ownerId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Affiliates"
    ADD CONSTRAINT "Affiliates_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES public."Users"(id) ON DELETE SET NULL;


--
-- Name: Affiliates Affiliates_poloId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Affiliates"
    ADD CONSTRAINT "Affiliates_poloId_fkey" FOREIGN KEY ("poloId") REFERENCES public."Polos"(id) ON DELETE SET NULL;


--
-- Name: AgentNotices AgentNotices_createdBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AgentNotices"
    ADD CONSTRAINT "AgentNotices_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: AgentNotices AgentNotices_endedBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AgentNotices"
    ADD CONSTRAINT "AgentNotices_endedBy_fkey" FOREIGN KEY ("endedBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: AgentNotices AgentNotices_institutionId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AgentNotices"
    ADD CONSTRAINT "AgentNotices_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES public."Institutions"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: AiAgentRevisions AiAgentRevisions_agentId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiAgentRevisions"
    ADD CONSTRAINT "AiAgentRevisions_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES public."AiAgents"(id) ON DELETE CASCADE;


--
-- Name: AiAgents AiAgents_institutionId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiAgents"
    ADD CONSTRAINT "AiAgents_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES public."Institutions"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: AiAgents AiAgents_queueId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiAgents"
    ADD CONSTRAINT "AiAgents_queueId_fkey" FOREIGN KEY ("queueId") REFERENCES public."Queues"(id) ON DELETE SET NULL;


--
-- Name: AiAgents AiAgents_whatsappId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiAgents"
    ADD CONSTRAINT "AiAgents_whatsappId_fkey" FOREIGN KEY ("whatsappId") REFERENCES public."Whatsapps"(id) ON DELETE SET NULL;


--
-- Name: AiEvalCases AiEvalCases_agentId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiEvalCases"
    ADD CONSTRAINT "AiEvalCases_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES public."AiAgents"(id) ON DELETE CASCADE;


--
-- Name: AiLearnings AiLearnings_agentId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiLearnings"
    ADD CONSTRAINT "AiLearnings_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES public."AiAgents"(id) ON DELETE CASCADE;


--
-- Name: AiRules AiRules_agentId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AiRules"
    ADD CONSTRAINT "AiRules_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES public."AiAgents"(id) ON DELETE CASCADE;


--
-- Name: AutomationTriggers AutomationTriggers_flowId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AutomationTriggers"
    ADD CONSTRAINT "AutomationTriggers_flowId_fkey" FOREIGN KEY ("flowId") REFERENCES public."ChatFlows"(id) ON DELETE SET NULL;


--
-- Name: BilletAccessLog BilletAccessLog_billetId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletAccessLog"
    ADD CONSTRAINT "BilletAccessLog_billetId_fkey" FOREIGN KEY ("billetId") REFERENCES public."Billets"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletAccessLog BilletAccessLog_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletAccessLog"
    ADD CONSTRAINT "BilletAccessLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletAlertLogs BilletAlertLogs_windowId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletAlertLogs"
    ADD CONSTRAINT "BilletAlertLogs_windowId_fkey" FOREIGN KEY ("windowId") REFERENCES public."BilletCollectWindows"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: BilletBatchEvents BilletBatchEvents_batchId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletBatchEvents"
    ADD CONSTRAINT "BilletBatchEvents_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES public."BilletBatches"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: BilletBatchEvents BilletBatchEvents_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletBatchEvents"
    ADD CONSTRAINT "BilletBatchEvents_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletBatchItems BilletBatchItems_batchId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletBatchItems"
    ADD CONSTRAINT "BilletBatchItems_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES public."BilletBatches"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: BilletBatchItems BilletBatchItems_billetId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletBatchItems"
    ADD CONSTRAINT "BilletBatchItems_billetId_fkey" FOREIGN KEY ("billetId") REFERENCES public."Billets"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: BilletBatches BilletBatches_createdBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletBatches"
    ADD CONSTRAINT "BilletBatches_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletBatches BilletBatches_cycleId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletBatches"
    ADD CONSTRAINT "BilletBatches_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES public."BilletCycles"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: BilletBatches BilletBatches_decidedBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletBatches"
    ADD CONSTRAINT "BilletBatches_decidedBy_fkey" FOREIGN KEY ("decidedBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletBatches BilletBatches_submittedBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletBatches"
    ADD CONSTRAINT "BilletBatches_submittedBy_fkey" FOREIGN KEY ("submittedBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletCollectWindows BilletCollectWindows_createdBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletCollectWindows"
    ADD CONSTRAINT "BilletCollectWindows_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletCollectWindows BilletCollectWindows_poloId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletCollectWindows"
    ADD CONSTRAINT "BilletCollectWindows_poloId_fkey" FOREIGN KEY ("poloId") REFERENCES public."Polos"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: BilletCycles BilletCycles_channelBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletCycles"
    ADD CONSTRAINT "BilletCycles_channelBy_fkey" FOREIGN KEY ("channelBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletCycles BilletCycles_createdBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletCycles"
    ADD CONSTRAINT "BilletCycles_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletCycles BilletCycles_poloId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletCycles"
    ADD CONSTRAINT "BilletCycles_poloId_fkey" FOREIGN KEY ("poloId") REFERENCES public."Polos"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: BilletCycles BilletCycles_selectedBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletCycles"
    ADD CONSTRAINT "BilletCycles_selectedBy_fkey" FOREIGN KEY ("selectedBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletCycles BilletCycles_termSetBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletCycles"
    ADD CONSTRAINT "BilletCycles_termSetBy_fkey" FOREIGN KEY ("termSetBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletDeskLog BilletDeskLog_actorId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletDeskLog"
    ADD CONSTRAINT "BilletDeskLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletDeskLog BilletDeskLog_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletDeskLog"
    ADD CONSTRAINT "BilletDeskLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletEvents BilletEvents_actorId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletEvents"
    ADD CONSTRAINT "BilletEvents_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletEvents BilletEvents_billetId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletEvents"
    ADD CONSTRAINT "BilletEvents_billetId_fkey" FOREIGN KEY ("billetId") REFERENCES public."Billets"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: BilletExportLogs BilletExportLogs_poloId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletExportLogs"
    ADD CONSTRAINT "BilletExportLogs_poloId_fkey" FOREIGN KEY ("poloId") REFERENCES public."Polos"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: BilletExportLogs BilletExportLogs_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletExportLogs"
    ADD CONSTRAINT "BilletExportLogs_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletImports BilletImports_cycleId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletImports"
    ADD CONSTRAINT "BilletImports_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES public."BilletCycles"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: BilletImports BilletImports_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletImports"
    ADD CONSTRAINT "BilletImports_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletPayments BilletPayments_billetId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletPayments"
    ADD CONSTRAINT "BilletPayments_billetId_fkey" FOREIGN KEY ("billetId") REFERENCES public."Billets"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: BilletPayments BilletPayments_importedBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletPayments"
    ADD CONSTRAINT "BilletPayments_importedBy_fkey" FOREIGN KEY ("importedBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletPayments BilletPayments_undoneBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletPayments"
    ADD CONSTRAINT "BilletPayments_undoneBy_fkey" FOREIGN KEY ("undoneBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletRefreshRequests BilletRefreshRequests_billetId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletRefreshRequests"
    ADD CONSTRAINT "BilletRefreshRequests_billetId_fkey" FOREIGN KEY ("billetId") REFERENCES public."Billets"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: BilletRefreshRequests BilletRefreshRequests_requestedBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletRefreshRequests"
    ADD CONSTRAINT "BilletRefreshRequests_requestedBy_fkey" FOREIGN KEY ("requestedBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletSenders BilletSenders_resumedBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletSenders"
    ADD CONSTRAINT "BilletSenders_resumedBy_fkey" FOREIGN KEY ("resumedBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletSenders BilletSenders_whatsappId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletSenders"
    ADD CONSTRAINT "BilletSenders_whatsappId_fkey" FOREIGN KEY ("whatsappId") REFERENCES public."Whatsapps"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: BilletSends BilletSends_batchId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletSends"
    ADD CONSTRAINT "BilletSends_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES public."BilletBatches"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: BilletSends BilletSends_billetId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletSends"
    ADD CONSTRAINT "BilletSends_billetId_fkey" FOREIGN KEY ("billetId") REFERENCES public."Billets"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: BilletSends BilletSends_studentId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletSends"
    ADD CONSTRAINT "BilletSends_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES public."Students"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletSends BilletSends_tutorId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletSends"
    ADD CONSTRAINT "BilletSends_tutorId_fkey" FOREIGN KEY ("tutorId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: BilletSends BilletSends_whatsappId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."BilletSends"
    ADD CONSTRAINT "BilletSends_whatsappId_fkey" FOREIGN KEY ("whatsappId") REFERENCES public."Whatsapps"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Billets Billets_canceledBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Billets"
    ADD CONSTRAINT "Billets_canceledBy_fkey" FOREIGN KEY ("canceledBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Billets Billets_chargedBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Billets"
    ADD CONSTRAINT "Billets_chargedBy_fkey" FOREIGN KEY ("chargedBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Billets Billets_confirmedBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Billets"
    ADD CONSTRAINT "Billets_confirmedBy_fkey" FOREIGN KEY ("confirmedBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Billets Billets_createdBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Billets"
    ADD CONSTRAINT "Billets_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Billets Billets_cycleId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Billets"
    ADD CONSTRAINT "Billets_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES public."BilletCycles"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Billets Billets_holdBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Billets"
    ADD CONSTRAINT "Billets_holdBy_fkey" FOREIGN KEY ("holdBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Billets Billets_paidBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Billets"
    ADD CONSTRAINT "Billets_paidBy_fkey" FOREIGN KEY ("paidBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Billets Billets_pdfReopenedBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Billets"
    ADD CONSTRAINT "Billets_pdfReopenedBy_fkey" FOREIGN KEY ("pdfReopenedBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Billets Billets_replacesBilletId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Billets"
    ADD CONSTRAINT "Billets_replacesBilletId_fkey" FOREIGN KEY ("replacesBilletId") REFERENCES public."Billets"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Billets Billets_studentId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Billets"
    ADD CONSTRAINT "Billets_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES public."Students"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Billets Billets_supersededById_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Billets"
    ADD CONSTRAINT "Billets_supersededById_fkey" FOREIGN KEY ("supersededById") REFERENCES public."Billets"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: CampaignShippings CampaignShippings_campaignId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CampaignShippings"
    ADD CONSTRAINT "CampaignShippings_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES public."Campaigns"(id) ON DELETE CASCADE;


--
-- Name: Campaigns Campaigns_contactListId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Campaigns"
    ADD CONSTRAINT "Campaigns_contactListId_fkey" FOREIGN KEY ("contactListId") REFERENCES public."ContactLists"(id) ON DELETE CASCADE;


--
-- Name: Campaigns Campaigns_flowId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Campaigns"
    ADD CONSTRAINT "Campaigns_flowId_fkey" FOREIGN KEY ("flowId") REFERENCES public."ChatFlows"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Campaigns Campaigns_institutionId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Campaigns"
    ADD CONSTRAINT "Campaigns_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES public."Institutions"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Campaigns Campaigns_whatsappId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Campaigns"
    ADD CONSTRAINT "Campaigns_whatsappId_fkey" FOREIGN KEY ("whatsappId") REFERENCES public."Whatsapps"(id) ON DELETE SET NULL;


--
-- Name: ChatFlowRuns ChatFlowRuns_flowId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatFlowRuns"
    ADD CONSTRAINT "ChatFlowRuns_flowId_fkey" FOREIGN KEY ("flowId") REFERENCES public."ChatFlows"(id) ON DELETE CASCADE;


--
-- Name: ChatFlowRuns ChatFlowRuns_ticketId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatFlowRuns"
    ADD CONSTRAINT "ChatFlowRuns_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES public."Tickets"(id) ON DELETE CASCADE;


--
-- Name: ChatFlowStats ChatFlowStats_flowId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatFlowStats"
    ADD CONSTRAINT "ChatFlowStats_flowId_fkey" FOREIGN KEY ("flowId") REFERENCES public."ChatFlows"(id) ON DELETE CASCADE;


--
-- Name: ChatFlowVersions ChatFlowVersions_flowId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatFlowVersions"
    ADD CONSTRAINT "ChatFlowVersions_flowId_fkey" FOREIGN KEY ("flowId") REFERENCES public."ChatFlows"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ChatbotNodes ChatbotNodes_whatsappId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ChatbotNodes"
    ADD CONSTRAINT "ChatbotNodes_whatsappId_fkey" FOREIGN KEY ("whatsappId") REFERENCES public."Whatsapps"(id) ON DELETE CASCADE;


--
-- Name: ConsultantReviews ConsultantReviews_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ConsultantReviews"
    ADD CONSTRAINT "ConsultantReviews_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: ConsultantReviews ConsultantReviews_ticketId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ConsultantReviews"
    ADD CONSTRAINT "ConsultantReviews_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES public."Tickets"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ConsultantReviews ConsultantReviews_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ConsultantReviews"
    ADD CONSTRAINT "ConsultantReviews_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: ContactCustomFields ContactCustomFields_contactId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContactCustomFields"
    ADD CONSTRAINT "ContactCustomFields_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES public."Contacts"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ContactListItems ContactListItems_contactListId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContactListItems"
    ADD CONSTRAINT "ContactListItems_contactListId_fkey" FOREIGN KEY ("contactListId") REFERENCES public."ContactLists"(id) ON DELETE CASCADE;


--
-- Name: ContactTags ContactTags_contactId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContactTags"
    ADD CONSTRAINT "ContactTags_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES public."Contacts"(id) ON DELETE CASCADE;


--
-- Name: ContactTags ContactTags_tagId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContactTags"
    ADD CONSTRAINT "ContactTags_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES public."Tags"(id) ON DELETE CASCADE;


--
-- Name: ConversationReadings ConversationReadings_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ConversationReadings"
    ADD CONSTRAINT "ConversationReadings_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: ConversationReadings ConversationReadings_ticketId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ConversationReadings"
    ADD CONSTRAINT "ConversationReadings_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES public."Tickets"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: CopilotProgress CopilotProgress_ticketId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CopilotProgress"
    ADD CONSTRAINT "CopilotProgress_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES public."Tickets"(id) ON DELETE CASCADE;


--
-- Name: CopilotProgress CopilotProgress_updatedBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CopilotProgress"
    ADD CONSTRAINT "CopilotProgress_updatedBy_fkey" FOREIGN KEY ("updatedBy") REFERENCES public."Users"(id) ON DELETE SET NULL;


--
-- Name: CopilotRequests CopilotRequests_ticketId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CopilotRequests"
    ADD CONSTRAINT "CopilotRequests_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES public."Tickets"(id) ON DELETE CASCADE;


--
-- Name: CopilotRequests CopilotRequests_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CopilotRequests"
    ADD CONSTRAINT "CopilotRequests_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON DELETE CASCADE;


--
-- Name: CopilotRequests CopilotRequests_whatsappId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CopilotRequests"
    ADD CONSTRAINT "CopilotRequests_whatsappId_fkey" FOREIGN KEY ("whatsappId") REFERENCES public."Whatsapps"(id) ON DELETE CASCADE;


--
-- Name: CourseCohorts CourseCohorts_courseId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CourseCohorts"
    ADD CONSTRAINT "CourseCohorts_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES public."Courses"(id) ON DELETE CASCADE;


--
-- Name: CourseMaterials CourseMaterials_courseId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CourseMaterials"
    ADD CONSTRAINT "CourseMaterials_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES public."Courses"(id) ON DELETE CASCADE;


--
-- Name: CourseRegulations CourseRegulations_courseId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CourseRegulations"
    ADD CONSTRAINT "CourseRegulations_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES public."Courses"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Courses Courses_institutionId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Courses"
    ADD CONSTRAINT "Courses_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES public."Institutions"(id) ON DELETE SET NULL;


--
-- Name: EnrollmentForms EnrollmentForms_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."EnrollmentForms"
    ADD CONSTRAINT "EnrollmentForms_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: EnrollmentProofs EnrollmentProofs_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."EnrollmentProofs"
    ADD CONSTRAINT "EnrollmentProofs_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON DELETE CASCADE;


--
-- Name: GoalChanges GoalChanges_goalId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."GoalChanges"
    ADD CONSTRAINT "GoalChanges_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES public."Goals"(id) ON DELETE CASCADE;


--
-- Name: GoalMembers GoalMembers_goalId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."GoalMembers"
    ADD CONSTRAINT "GoalMembers_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES public."Goals"(id) ON DELETE CASCADE;


--
-- Name: GoalPolos GoalPolos_goalId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."GoalPolos"
    ADD CONSTRAINT "GoalPolos_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES public."Goals"(id) ON DELETE CASCADE;


--
-- Name: GoalPolos GoalPolos_poloId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."GoalPolos"
    ADD CONSTRAINT "GoalPolos_poloId_fkey" FOREIGN KEY ("poloId") REFERENCES public."Polos"(id) ON DELETE CASCADE;


--
-- Name: InstagramCommentActions InstagramCommentActions_triggerId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."InstagramCommentActions"
    ADD CONSTRAINT "InstagramCommentActions_triggerId_fkey" FOREIGN KEY ("triggerId") REFERENCES public."AutomationTriggers"(id) ON DELETE SET NULL;


--
-- Name: InstagramCommentActions InstagramCommentActions_whatsappId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."InstagramCommentActions"
    ADD CONSTRAINT "InstagramCommentActions_whatsappId_fkey" FOREIGN KEY ("whatsappId") REFERENCES public."Whatsapps"(id) ON DELETE CASCADE;


--
-- Name: InstagramComments InstagramComments_repliedBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."InstagramComments"
    ADD CONSTRAINT "InstagramComments_repliedBy_fkey" FOREIGN KEY ("repliedBy") REFERENCES public."Users"(id) ON DELETE SET NULL;


--
-- Name: InstagramComments InstagramComments_whatsappId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."InstagramComments"
    ADD CONSTRAINT "InstagramComments_whatsappId_fkey" FOREIGN KEY ("whatsappId") REFERENCES public."Whatsapps"(id) ON DELETE CASCADE;


--
-- Name: InstitutionSettings InstitutionSettings_institutionId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."InstitutionSettings"
    ADD CONSTRAINT "InstitutionSettings_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES public."Institutions"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: KbChunks KbChunks_documentId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."KbChunks"
    ADD CONSTRAINT "KbChunks_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES public."KbDocuments"(id) ON DELETE CASCADE;


--
-- Name: KbDocuments KbDocuments_agentId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."KbDocuments"
    ADD CONSTRAINT "KbDocuments_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES public."AiAgents"(id) ON DELETE CASCADE;


--
-- Name: LeadActivities LeadActivities_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadActivities"
    ADD CONSTRAINT "LeadActivities_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON DELETE CASCADE;


--
-- Name: LeadActivities LeadActivities_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadActivities"
    ADD CONSTRAINT "LeadActivities_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON DELETE SET NULL;


--
-- Name: LeadCommercials LeadCommercials_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadCommercials"
    ADD CONSTRAINT "LeadCommercials_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: LeadDocuments LeadDocuments_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadDocuments"
    ADD CONSTRAINT "LeadDocuments_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: LeadEnrollments LeadEnrollments_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadEnrollments"
    ADD CONSTRAINT "LeadEnrollments_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: LeadMagnetSubmissions LeadMagnetSubmissions_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadMagnetSubmissions"
    ADD CONSTRAINT "LeadMagnetSubmissions_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: LeadPilots LeadPilots_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadPilots"
    ADD CONSTRAINT "LeadPilots_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: LeadPilots LeadPilots_ticketId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadPilots"
    ADD CONSTRAINT "LeadPilots_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES public."Tickets"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: LeadReminderLogs LeadReminderLogs_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadReminderLogs"
    ADD CONSTRAINT "LeadReminderLogs_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: LeadStages LeadStages_pipelineId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadStages"
    ADD CONSTRAINT "LeadStages_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES public."Pipelines"(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: LeadTags LeadTags_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadTags"
    ADD CONSTRAINT "LeadTags_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON DELETE CASCADE;


--
-- Name: LeadTags LeadTags_tagId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadTags"
    ADD CONSTRAINT "LeadTags_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES public."Tags"(id) ON DELETE CASCADE;


--
-- Name: LeadTasks LeadTasks_createdById_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadTasks"
    ADD CONSTRAINT "LeadTasks_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: LeadTasks LeadTasks_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadTasks"
    ADD CONSTRAINT "LeadTasks_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON DELETE CASCADE;


--
-- Name: LeadTasks LeadTasks_ticketId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadTasks"
    ADD CONSTRAINT "LeadTasks_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES public."Tickets"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: LeadTasks LeadTasks_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LeadTasks"
    ADD CONSTRAINT "LeadTasks_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON DELETE SET NULL;


--
-- Name: Leads Leads_affiliateId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Leads"
    ADD CONSTRAINT "Leads_affiliateId_fkey" FOREIGN KEY ("affiliateId") REFERENCES public."Affiliates"(id) ON DELETE SET NULL;


--
-- Name: Leads Leads_contactId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Leads"
    ADD CONSTRAINT "Leads_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES public."Contacts"(id) ON DELETE SET NULL;


--
-- Name: Leads Leads_courseId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Leads"
    ADD CONSTRAINT "Leads_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES public."Courses"(id) ON DELETE SET NULL;


--
-- Name: Leads Leads_institutionId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Leads"
    ADD CONSTRAINT "Leads_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES public."Institutions"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Leads Leads_ownerId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Leads"
    ADD CONSTRAINT "Leads_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES public."Users"(id) ON DELETE SET NULL;


--
-- Name: Leads Leads_pipelineId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Leads"
    ADD CONSTRAINT "Leads_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES public."Pipelines"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Leads Leads_poloId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Leads"
    ADD CONSTRAINT "Leads_poloId_fkey" FOREIGN KEY ("poloId") REFERENCES public."Polos"(id) ON DELETE SET NULL;


--
-- Name: Leads Leads_practicePoloId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Leads"
    ADD CONSTRAINT "Leads_practicePoloId_fkey" FOREIGN KEY ("practicePoloId") REFERENCES public."Polos"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Leads Leads_stageId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Leads"
    ADD CONSTRAINT "Leads_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES public."LeadStages"(id) ON DELETE RESTRICT;


--
-- Name: MarketingSpends MarketingSpends_poloId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MarketingSpends"
    ADD CONSTRAINT "MarketingSpends_poloId_fkey" FOREIGN KEY ("poloId") REFERENCES public."Polos"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: McpOAuthCodes McpOAuthCodes_clientId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."McpOAuthCodes"
    ADD CONSTRAINT "McpOAuthCodes_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES public."McpOAuthClients"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: McpOAuthCodes McpOAuthCodes_grantId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."McpOAuthCodes"
    ADD CONSTRAINT "McpOAuthCodes_grantId_fkey" FOREIGN KEY ("grantId") REFERENCES public."McpOAuthGrants"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: McpOAuthCodes McpOAuthCodes_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."McpOAuthCodes"
    ADD CONSTRAINT "McpOAuthCodes_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: McpOAuthGrants McpOAuthGrants_clientId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."McpOAuthGrants"
    ADD CONSTRAINT "McpOAuthGrants_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES public."McpOAuthClients"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: McpOAuthGrants McpOAuthGrants_revokedBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."McpOAuthGrants"
    ADD CONSTRAINT "McpOAuthGrants_revokedBy_fkey" FOREIGN KEY ("revokedBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: McpOAuthGrants McpOAuthGrants_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."McpOAuthGrants"
    ADD CONSTRAINT "McpOAuthGrants_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: McpOAuthTokens McpOAuthTokens_grantId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."McpOAuthTokens"
    ADD CONSTRAINT "McpOAuthTokens_grantId_fkey" FOREIGN KEY ("grantId") REFERENCES public."McpOAuthGrants"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Messages Messages_contactId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Messages"
    ADD CONSTRAINT "Messages_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES public."Contacts"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Messages Messages_financeBilletId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Messages"
    ADD CONSTRAINT "Messages_financeBilletId_fkey" FOREIGN KEY ("financeBilletId") REFERENCES public."Billets"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Messages Messages_quotedMsgId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Messages"
    ADD CONSTRAINT "Messages_quotedMsgId_fkey" FOREIGN KEY ("quotedMsgId") REFERENCES public."Messages"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Messages Messages_ticketId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Messages"
    ADD CONSTRAINT "Messages_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES public."Tickets"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: MetaConversionEvents MetaConversionEvents_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MetaConversionEvents"
    ADD CONSTRAINT "MetaConversionEvents_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: MetaWebhookEvents MetaWebhookEvents_whatsappId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MetaWebhookEvents"
    ADD CONSTRAINT "MetaWebhookEvents_whatsappId_fkey" FOREIGN KEY ("whatsappId") REFERENCES public."Whatsapps"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Notifications Notifications_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Notifications"
    ADD CONSTRAINT "Notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: NpsSurveys NpsSurveys_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."NpsSurveys"
    ADD CONSTRAINT "NpsSurveys_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: OutboundDeliveries OutboundDeliveries_ticketId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OutboundDeliveries"
    ADD CONSTRAINT "OutboundDeliveries_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES public."Tickets"(id) ON DELETE SET NULL;


--
-- Name: OutboundMessages OutboundMessages_ticketId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OutboundMessages"
    ADD CONSTRAINT "OutboundMessages_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES public."Tickets"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: OutboundMessages OutboundMessages_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OutboundMessages"
    ADD CONSTRAINT "OutboundMessages_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: PasswordResets PasswordResets_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PasswordResets"
    ADD CONSTRAINT "PasswordResets_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Payments Payments_createdBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Payments"
    ADD CONSTRAINT "Payments_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES public."Users"(id) ON DELETE SET NULL;


--
-- Name: Payments Payments_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Payments"
    ADD CONSTRAINT "Payments_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON DELETE CASCADE;


--
-- Name: Payments Payments_proposalId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Payments"
    ADD CONSTRAINT "Payments_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES public."Proposals"(id) ON DELETE SET NULL;


--
-- Name: PoloCourseOffers PoloCourseOffers_courseId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloCourseOffers"
    ADD CONSTRAINT "PoloCourseOffers_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES public."Courses"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: PoloCourseOffers PoloCourseOffers_poloId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloCourseOffers"
    ADD CONSTRAINT "PoloCourseOffers_poloId_fkey" FOREIGN KEY ("poloId") REFERENCES public."Polos"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: PoloCoverages PoloCoverages_poloId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloCoverages"
    ADD CONSTRAINT "PoloCoverages_poloId_fkey" FOREIGN KEY ("poloId") REFERENCES public."Polos"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: PoloInstitutions PoloInstitutions_institutionId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloInstitutions"
    ADD CONSTRAINT "PoloInstitutions_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES public."Institutions"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: PoloInstitutions PoloInstitutions_poloId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloInstitutions"
    ADD CONSTRAINT "PoloInstitutions_poloId_fkey" FOREIGN KEY ("poloId") REFERENCES public."Polos"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: PoloMembers PoloMembers_poloId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloMembers"
    ADD CONSTRAINT "PoloMembers_poloId_fkey" FOREIGN KEY ("poloId") REFERENCES public."Polos"(id) ON DELETE CASCADE;


--
-- Name: PoloMembers PoloMembers_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloMembers"
    ADD CONSTRAINT "PoloMembers_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON DELETE CASCADE;


--
-- Name: PoloPageLinks PoloPageLinks_pageId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloPageLinks"
    ADD CONSTRAINT "PoloPageLinks_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES public."PoloPages"(id) ON DELETE CASCADE;


--
-- Name: PoloPageSubmissions PoloPageSubmissions_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloPageSubmissions"
    ADD CONSTRAINT "PoloPageSubmissions_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON DELETE SET NULL;


--
-- Name: PoloPageSubmissions PoloPageSubmissions_pageId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloPageSubmissions"
    ADD CONSTRAINT "PoloPageSubmissions_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES public."PoloPages"(id) ON DELETE CASCADE;


--
-- Name: PoloPages PoloPages_courseId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloPages"
    ADD CONSTRAINT "PoloPages_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES public."Courses"(id) ON DELETE SET NULL;


--
-- Name: PoloPages PoloPages_institutionId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloPages"
    ADD CONSTRAINT "PoloPages_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES public."Institutions"(id) ON DELETE SET NULL;


--
-- Name: PoloPages PoloPages_poloId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PoloPages"
    ADD CONSTRAINT "PoloPages_poloId_fkey" FOREIGN KEY ("poloId") REFERENCES public."Polos"(id) ON DELETE CASCADE;


--
-- Name: Polos Polos_billetDeskBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Polos"
    ADD CONSTRAINT "Polos_billetDeskBy_fkey" FOREIGN KEY ("billetDeskBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Polos Polos_billetDeskWhatsappId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Polos"
    ADD CONSTRAINT "Polos_billetDeskWhatsappId_fkey" FOREIGN KEY ("billetDeskWhatsappId") REFERENCES public."Whatsapps"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Polos Polos_enrollPoloId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Polos"
    ADD CONSTRAINT "Polos_enrollPoloId_fkey" FOREIGN KEY ("enrollPoloId") REFERENCES public."Polos"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: ProposalTemplateInstitutions ProposalTemplateInstitutions_institutionId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProposalTemplateInstitutions"
    ADD CONSTRAINT "ProposalTemplateInstitutions_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES public."Institutions"(id) ON DELETE CASCADE;


--
-- Name: ProposalTemplateInstitutions ProposalTemplateInstitutions_templateId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProposalTemplateInstitutions"
    ADD CONSTRAINT "ProposalTemplateInstitutions_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES public."ProposalTemplates"(id) ON DELETE CASCADE;


--
-- Name: ProposalTemplates ProposalTemplates_institutionId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ProposalTemplates"
    ADD CONSTRAINT "ProposalTemplates_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES public."Institutions"(id) ON DELETE SET NULL;


--
-- Name: Proposals Proposals_affiliateId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Proposals"
    ADD CONSTRAINT "Proposals_affiliateId_fkey" FOREIGN KEY ("affiliateId") REFERENCES public."Affiliates"(id) ON DELETE SET NULL;


--
-- Name: Proposals Proposals_courseId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Proposals"
    ADD CONSTRAINT "Proposals_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES public."Courses"(id) ON DELETE SET NULL;


--
-- Name: Proposals Proposals_createdBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Proposals"
    ADD CONSTRAINT "Proposals_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES public."Users"(id) ON DELETE SET NULL;


--
-- Name: Proposals Proposals_institutionId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Proposals"
    ADD CONSTRAINT "Proposals_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES public."Institutions"(id) ON DELETE SET NULL;


--
-- Name: Proposals Proposals_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Proposals"
    ADD CONSTRAINT "Proposals_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON DELETE CASCADE;


--
-- Name: Proposals Proposals_recipientContactId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Proposals"
    ADD CONSTRAINT "Proposals_recipientContactId_fkey" FOREIGN KEY ("recipientContactId") REFERENCES public."Contacts"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Proposals Proposals_recipientOwnerId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Proposals"
    ADD CONSTRAINT "Proposals_recipientOwnerId_fkey" FOREIGN KEY ("recipientOwnerId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Proposals Proposals_templateId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Proposals"
    ADD CONSTRAINT "Proposals_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES public."ProposalTemplates"(id) ON DELETE SET NULL;


--
-- Name: Queues Queues_poloId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Queues"
    ADD CONSTRAINT "Queues_poloId_fkey" FOREIGN KEY ("poloId") REFERENCES public."Polos"(id) ON DELETE SET NULL;


--
-- Name: RefreshSessions RefreshSessions_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."RefreshSessions"
    ADD CONSTRAINT "RefreshSessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: ResellerPlanLogs ResellerPlanLogs_actorId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ResellerPlanLogs"
    ADD CONSTRAINT "ResellerPlanLogs_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: ResellerPlans ResellerPlans_updatedBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ResellerPlans"
    ADD CONSTRAINT "ResellerPlans_updatedBy_fkey" FOREIGN KEY ("updatedBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: RetentionContacts RetentionContacts_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."RetentionContacts"
    ADD CONSTRAINT "RetentionContacts_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: RetentionMessages RetentionMessages_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."RetentionMessages"
    ADD CONSTRAINT "RetentionMessages_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Schedules Schedules_contactId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Schedules"
    ADD CONSTRAINT "Schedules_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES public."Contacts"(id) ON DELETE CASCADE;


--
-- Name: Schedules Schedules_ticketId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Schedules"
    ADD CONSTRAINT "Schedules_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES public."Tickets"(id) ON DELETE SET NULL;


--
-- Name: Schedules Schedules_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Schedules"
    ADD CONSTRAINT "Schedules_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON DELETE SET NULL;


--
-- Name: Schedules Schedules_whatsappId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Schedules"
    ADD CONSTRAINT "Schedules_whatsappId_fkey" FOREIGN KEY ("whatsappId") REFERENCES public."Whatsapps"(id) ON DELETE SET NULL;


--
-- Name: SendReleases SendReleases_decidedBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SendReleases"
    ADD CONSTRAINT "SendReleases_decidedBy_fkey" FOREIGN KEY ("decidedBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: SendReleases SendReleases_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SendReleases"
    ADD CONSTRAINT "SendReleases_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: SocialAccounts SocialAccounts_ownerId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SocialAccounts"
    ADD CONSTRAINT "SocialAccounts_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES public."Users"(id) ON DELETE SET NULL;


--
-- Name: SocialPosts SocialPosts_accountId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SocialPosts"
    ADD CONSTRAINT "SocialPosts_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES public."SocialAccounts"(id) ON DELETE SET NULL;


--
-- Name: SocialPosts SocialPosts_createdBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SocialPosts"
    ADD CONSTRAINT "SocialPosts_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES public."Users"(id) ON DELETE SET NULL;


--
-- Name: SocialPosts SocialPosts_poloId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SocialPosts"
    ADD CONSTRAINT "SocialPosts_poloId_fkey" FOREIGN KEY ("poloId") REFERENCES public."Polos"(id) ON DELETE SET NULL;


--
-- Name: SocialPosts SocialPosts_triggerId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SocialPosts"
    ADD CONSTRAINT "SocialPosts_triggerId_fkey" FOREIGN KEY ("triggerId") REFERENCES public."AutomationTriggers"(id) ON DELETE SET NULL;


--
-- Name: SocialPosts SocialPosts_whatsappId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."SocialPosts"
    ADD CONSTRAINT "SocialPosts_whatsappId_fkey" FOREIGN KEY ("whatsappId") REFERENCES public."Whatsapps"(id) ON DELETE SET NULL;


--
-- Name: StageAutomationRuns StageAutomationRuns_automationId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StageAutomationRuns"
    ADD CONSTRAINT "StageAutomationRuns_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES public."StageAutomations"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: StageAutomationRuns StageAutomationRuns_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StageAutomationRuns"
    ADD CONSTRAINT "StageAutomationRuns_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: StageAutomations StageAutomations_createdBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StageAutomations"
    ADD CONSTRAINT "StageAutomations_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: StageAutomations StageAutomations_stageId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StageAutomations"
    ADD CONSTRAINT "StageAutomations_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES public."LeadStages"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: StageSuggestions StageSuggestions_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StageSuggestions"
    ADD CONSTRAINT "StageSuggestions_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: StageSuggestions StageSuggestions_toStageId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StageSuggestions"
    ADD CONSTRAINT "StageSuggestions_toStageId_fkey" FOREIGN KEY ("toStageId") REFERENCES public."LeadStages"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: StudentTokens StudentTokens_studentId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."StudentTokens"
    ADD CONSTRAINT "StudentTokens_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES public."Students"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Students Students_financeOverrideBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Students"
    ADD CONSTRAINT "Students_financeOverrideBy_fkey" FOREIGN KEY ("financeOverrideBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Students Students_whatsappOptInBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Students"
    ADD CONSTRAINT "Students_whatsappOptInBy_fkey" FOREIGN KEY ("whatsappOptInBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: TemplateSubmissions TemplateSubmissions_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TemplateSubmissions"
    ADD CONSTRAINT "TemplateSubmissions_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: TicketEvents TicketEvents_ticketId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketEvents"
    ADD CONSTRAINT "TicketEvents_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES public."Tickets"(id) ON DELETE CASCADE;


--
-- Name: TicketNotes TicketNotes_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketNotes"
    ADD CONSTRAINT "TicketNotes_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: TicketNotes TicketNotes_ticketId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketNotes"
    ADD CONSTRAINT "TicketNotes_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES public."Tickets"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: TicketNotes TicketNotes_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketNotes"
    ADD CONSTRAINT "TicketNotes_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: TicketPins TicketPins_ticketId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketPins"
    ADD CONSTRAINT "TicketPins_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES public."Tickets"(id) ON DELETE CASCADE;


--
-- Name: TicketPins TicketPins_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketPins"
    ADD CONSTRAINT "TicketPins_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON DELETE CASCADE;


--
-- Name: TicketTags TicketTags_tagId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketTags"
    ADD CONSTRAINT "TicketTags_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES public."Tags"(id) ON DELETE CASCADE;


--
-- Name: TicketTags TicketTags_ticketId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketTags"
    ADD CONSTRAINT "TicketTags_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES public."Tickets"(id) ON DELETE CASCADE;


--
-- Name: Tickets Tickets_aiReturnUserId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tickets"
    ADD CONSTRAINT "Tickets_aiReturnUserId_fkey" FOREIGN KEY ("aiReturnUserId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Tickets Tickets_contactId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tickets"
    ADD CONSTRAINT "Tickets_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES public."Contacts"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: Tickets Tickets_institutionId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tickets"
    ADD CONSTRAINT "Tickets_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES public."Institutions"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Tickets Tickets_queueId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tickets"
    ADD CONSTRAINT "Tickets_queueId_fkey" FOREIGN KEY ("queueId") REFERENCES public."Queues"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Tickets Tickets_userId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tickets"
    ADD CONSTRAINT "Tickets_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Tickets Tickets_whatsappId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tickets"
    ADD CONSTRAINT "Tickets_whatsappId_fkey" FOREIGN KEY ("whatsappId") REFERENCES public."Whatsapps"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: TutoringIssues TutoringIssues_leadId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TutoringIssues"
    ADD CONSTRAINT "TutoringIssues_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES public."Leads"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: TutoringIssues TutoringIssues_ticketId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TutoringIssues"
    ADD CONSTRAINT "TutoringIssues_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES public."Tickets"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: TutoringIssues TutoringIssues_tutorId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TutoringIssues"
    ADD CONSTRAINT "TutoringIssues_tutorId_fkey" FOREIGN KEY ("tutorId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Users Users_billetDeskBy_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Users"
    ADD CONSTRAINT "Users_billetDeskBy_fkey" FOREIGN KEY ("billetDeskBy") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Users Users_whatsappId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Users"
    ADD CONSTRAINT "Users_whatsappId_fkey" FOREIGN KEY ("whatsappId") REFERENCES public."Whatsapps"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: WebhookDeliveries WebhookDeliveries_webhookId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WebhookDeliveries"
    ADD CONSTRAINT "WebhookDeliveries_webhookId_fkey" FOREIGN KEY ("webhookId") REFERENCES public."Webhooks"(id) ON DELETE CASCADE;


--
-- Name: Whatsapps Whatsapps_institutionId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Whatsapps"
    ADD CONSTRAINT "Whatsapps_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES public."Institutions"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: Whatsapps Whatsapps_ownerId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Whatsapps"
    ADD CONSTRAINT "Whatsapps_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES public."Users"(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: WppKeys WppKeys_connectionId_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WppKeys"
    ADD CONSTRAINT "WppKeys_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES public."Whatsapps"(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: AiAgents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."AiAgents" ENABLE ROW LEVEL SECURITY;

--
-- Name: AiBudgetReservations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."AiBudgetReservations" ENABLE ROW LEVEL SECURITY;

--
-- Name: ApiTokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."ApiTokens" ENABLE ROW LEVEL SECURITY;

--
-- Name: CampaignShippings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."CampaignShippings" ENABLE ROW LEVEL SECURITY;

--
-- Name: Campaigns; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Campaigns" ENABLE ROW LEVEL SECURITY;

--
-- Name: ChatbotNodes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."ChatbotNodes" ENABLE ROW LEVEL SECURITY;

--
-- Name: ContactCustomFields; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."ContactCustomFields" ENABLE ROW LEVEL SECURITY;

--
-- Name: ContactListItems; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."ContactListItems" ENABLE ROW LEVEL SECURITY;

--
-- Name: ContactLists; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."ContactLists" ENABLE ROW LEVEL SECURITY;

--
-- Name: ContactTags; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."ContactTags" ENABLE ROW LEVEL SECURITY;

--
-- Name: Contacts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Contacts" ENABLE ROW LEVEL SECURITY;

--
-- Name: CopilotProgress; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."CopilotProgress" ENABLE ROW LEVEL SECURITY;

--
-- Name: CopilotRequests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."CopilotRequests" ENABLE ROW LEVEL SECURITY;

--
-- Name: Courses; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Courses" ENABLE ROW LEVEL SECURITY;

--
-- Name: Institutions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Institutions" ENABLE ROW LEVEL SECURITY;

--
-- Name: LeadActivities; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."LeadActivities" ENABLE ROW LEVEL SECURITY;

--
-- Name: LeadStages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."LeadStages" ENABLE ROW LEVEL SECURITY;

--
-- Name: LeadTags; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."LeadTags" ENABLE ROW LEVEL SECURITY;

--
-- Name: LeadTasks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."LeadTasks" ENABLE ROW LEVEL SECURITY;

--
-- Name: Leads; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Leads" ENABLE ROW LEVEL SECURITY;

--
-- Name: Messages; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Messages" ENABLE ROW LEVEL SECURITY;

--
-- Name: OutboundDeliveries; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."OutboundDeliveries" ENABLE ROW LEVEL SECURITY;

--
-- Name: Payments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Payments" ENABLE ROW LEVEL SECURITY;

--
-- Name: ProposalTemplates; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."ProposalTemplates" ENABLE ROW LEVEL SECURITY;

--
-- Name: Proposals; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Proposals" ENABLE ROW LEVEL SECURITY;

--
-- Name: Queues; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Queues" ENABLE ROW LEVEL SECURITY;

--
-- Name: QuickAnswers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."QuickAnswers" ENABLE ROW LEVEL SECURITY;

--
-- Name: Schedules; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Schedules" ENABLE ROW LEVEL SECURITY;

--
-- Name: SequelizeMeta; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."SequelizeMeta" ENABLE ROW LEVEL SECURITY;

--
-- Name: Settings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Settings" ENABLE ROW LEVEL SECURITY;

--
-- Name: Tags; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Tags" ENABLE ROW LEVEL SECURITY;

--
-- Name: TicketEvents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."TicketEvents" ENABLE ROW LEVEL SECURITY;

--
-- Name: TicketTags; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."TicketTags" ENABLE ROW LEVEL SECURITY;

--
-- Name: Tickets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Tickets" ENABLE ROW LEVEL SECURITY;

--
-- Name: UserQueues; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."UserQueues" ENABLE ROW LEVEL SECURITY;

--
-- Name: Users; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Users" ENABLE ROW LEVEL SECURITY;

--
-- Name: WebhookDeliveries; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."WebhookDeliveries" ENABLE ROW LEVEL SECURITY;

--
-- Name: Webhooks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Webhooks" ENABLE ROW LEVEL SECURITY;

--
-- Name: WhatsappQueues; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."WhatsappQueues" ENABLE ROW LEVEL SECURITY;

--
-- Name: Whatsapps; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."Whatsapps" ENABLE ROW LEVEL SECURITY;

--
-- Name: WppKeys; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."WppKeys" ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--



-- Migrations já aplicadas (assim o `npm run db:migrate` não tenta criar de novo)
SET search_path TO public;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200717133438-create-users.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200717144403-create-contacts.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200717145643-create-tickets.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200717151645-create-messages.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200717170223-create-whatsapps.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200723200315-create-contacts-custom-fields.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200723202116-add-email-field-to-contacts.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200730153237-remove-user-association-from-messages.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200730153545-add-fromMe-to-messages.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200813114236-change-ticket-lastMessage-column-type.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200901235509-add-profile-column-to-users.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200903215941-create-settings.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200904220257-add-name-to-whatsapp.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200906122228-add-name-default-field-to-whatsapp.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200906155658-add-whatsapp-field-to-tickets.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200919124112-update-default-column-name-on-whatsappp.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200927220708-add-isDeleted-column-to-messages.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200929145451-add-user-tokenVersion-column.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200930162323-add-isGroup-column-to-tickets.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20200930194808-add-isGroup-column-to-contacts.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20201004150008-add-contactId-column-to-messages.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20201004155719-add-vcardContactId-column-to-messages.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20201004955719-remove-vcardContactId-column-to-messages.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20201026215410-add-retries-to-whatsapps.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20201028124427-add-quoted-msg-to-messages.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20210108001431-add-unreadMessages-to-tickets.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20210108164404-create-queues.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20210108164504-add-queueId-to-tickets.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20210108174594-associate-whatsapp-queue.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20210108204708-associate-users-queue.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20210109192513-add-greetingMessage-to-whatsapp.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20210818102605-create-quickAnswers.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20211016014719-add-farewellMessage-to-whatsapp.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20220223095932-add-whatsapp-to-user.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20241202230000-create-wpp-keys.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20241203000000-add-lid-to-contacts.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20241203000001-allow-null-number-in-contacts.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261013000001-channels-foundation.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261013000002-create-tags.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261013000003-create-api-webhooks-schedules.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261013000004-create-campaigns.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261013000005-create-chatbot-ai.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261014000001-create-crm.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261015000001-create-proposals.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261015144841-webhook-deliveries.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261016000001-crm-admission-cpf-payments.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261017000001-lead-decision-and-extra-semesters.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261018000001-ticket-events-and-hardening.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261018000002-send-safety.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261019000001-utc-and-app-settings.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261019000002-row-level-security.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261020000001-roles-and-polos.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261021000001-message-star-reactions.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261021000002-groups-mode.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261022000001-proposal-rules.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261023000001-efi-bolix-payee.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261024000001-enrollment-onboarding.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261025000001-campaign-steps.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261026000001-ticket-pin-archive.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261027000001-ai-v2.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261028000001-ai-learning.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261029000001-whatsapp-owner.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261030000001-long-urls.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261030000002-historical-flag.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261030000003-sla-and-preferences.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261030000004-history-and-pictures.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261031000001-message-edited.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261031000002-ticket-last-message-state.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261101000001-ticket-last-message-backfill.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261101000002-affiliates.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261101000003-ticket-last-message-kind.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261101000004-ticket-last-message-at.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261101000005-ticket-dangling-last-message.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261102000001-message-gif-staff.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261102000002-groups-open.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261102000003-affiliate-external-link.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261102000004-merge-duplicate-tickets.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261103000001-clean-vcard-preview.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261103000002-contact-kind.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261103000003-default-quick-answers.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261104000001-performance-indexes.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261104000002-commission-settlement.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261104000003-user-coord-area.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261104000004-team-goals.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261104000005-affiliate-central.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261104000006-admin-role-consistency.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261104000007-affiliate-first-monthly.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261105000001-contact-community.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261105000002-dedupe-reactions.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261106000001-goal-polos.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261106000002-goal-semester.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261106000003-merge-tutoria-academico.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261107000001-chat-flows.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261108000001-whatsapp-status-since.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261109000001-ai-agent-functions.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261110000001-client-errors.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261110000002-contact-community-role.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261110000003-password-resets.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261111000001-analysis.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261111000002-commercial-grades.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261112000001-ticket-wa-pinned.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261113000001-curricular-follow-up.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261116000001-client-errors-build.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261117000001-affiliate-clicks.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261118000001-lead-reminder-log.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261118000002-lead-documents.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261118000003-marketing-spend.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261118000004-retention.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261119000001-contact-personal.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261119000002-retention-messages.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261119000003-sticker-last-message.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261120000001-relationship-department.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261121000001-agent-graphs.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261122000001-commercial-agent.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261123000001-ai-handoff.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261124000001-ai-claim.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261125000001-onboarding-checklist.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261126000001-polo-coverage.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261126000002-lead-commercial-ready.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261127000001-indexes.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261127000002-polo-enrollment.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261128000001-whatsapp-ai-first.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261129000001-goal-extra-holidays.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261130000001-analysis-polo.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261201000001-quick-answer-owner.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261202000001-outbound-messages.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261203000001-outbound-sent-at.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261204000001-user-last-seen.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261205000001-handoff-tasks-follow-conversation.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261205000002-ai-rules.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261205000003-media-names-to-labels.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261206000001-tasks-follow-who-answers.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261206000002-ticket-wa-chat-timestamp.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261207000001-lead-enrollments.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261207000002-task-done-by.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261207000003-retention-contacts.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261207000004-whatsapp-pairing.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261207000005-seal-channel-secrets.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261207000006-ai-eval-cases.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261207000007-hot-path-indexes.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261207000008-ai-agent-revisions.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261208000001-course-cohorts-and-norms.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261209000001-agent-connections.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261210000001-goal-polo-updated-by.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261211000001-automation-traces.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261211000002-whatsapp-status-note.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261212000001-group-contacts-fix.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261212000001-operational-continuity.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261212000002-enrollment-rgm.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261212000003-analysis-documents.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261212000004-consultant-copilot.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261212000005-analysis-events.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261212000006-followup-escalation.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261212000007-course-materials.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261212000008-ticket-last-user.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261212000009-copilot-feedback.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261212000010-whatsapp-team.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261219000001-copilot-snapshots.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261219000002-campaign-template-params.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261220000001-enrollment-proofs-goal-changes.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261220000002-campaign-owner.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261221000001-schedule-steps.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261222000001-ticket-ai-return.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261222000002-lead-indexes.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261222000003-standard-week.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261222000004-meta-webhook-events.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261222000005-contact-consent.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261222000006-consultant-reviews.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261222000007-speed-indexes.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261222000008-tasks-and-notifications.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261222000009-institutions.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261222000010-message-transcript.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261223000001-legacy-institution.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261223000002-messages-created-at.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261224000001-lead-polo-source.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261225000001-outbound-category.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261226000001-enrollment-forms.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261227000001-ticket-reply-dismissed.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261227000002-tutoring-issues.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261228000001-one-conversation-per-number.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261229000001-course-aliases.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261229000001-goal-entry-term.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261230000001-send-quota-and-costs.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261231000001-fix-buritis-entry-term.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270101000001-content-retention.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270101000001-proposal-template-active.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270101000101-api-token-scopes.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270101000102-hash-api-tokens.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270101000103-consultant-reviews-day-idx.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270101000104-api-token-usage.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270101000201-message-transcribe-tried.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270101000301-leads-queue-index.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270101000352-phone-key-indexes.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270102000001-installment-plans.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270102000002-installment-plan-models.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270102000003-proposal-template-levels.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270103000001-conversation-readings.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270103000001-openbot-insights.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270103000002-recovery-offer.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270103000003-recovery-reply-index.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270104000001-proposal-standalone.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270105000001-lead-course-level.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270105000001-whatsapp-history-report.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270105000002-campaign-flow.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270105000003-sested-bot.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270106000001-message-forwarded.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270107000001-proposal-recipient-contact.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270107000001-reading-recovery-fields.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270108000001-proposal-crm-owner.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270129000001-proposal-recipient-contact-id.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270129000002-message-author.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270129000003-proposal-disclaimer-student.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270130000001-lead-first-message-origin.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270201000002-campaign-reply-agent-number.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270202000001-remove-recovery-lists.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270202000009-close-recovery-tasks.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270203000001-cost-per-enrollment.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270204000001-refresh-sessions.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270204000002-seal-cpf.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270204000003-legacy-api-token-off.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270210000001-outbound-automated.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270211000001-notification-body-longer.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270212000001-company-profile.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270212000001-kb-chunk-embeddings.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270212000002-company-texts.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270212000003-staff-invites.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270212000201-whatsapp-history-choice.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270212000401-reseller-billing.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270213000001-captacao.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270214000001-polo-course-offers.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270215000001-ticket-notes.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270216000001-billets.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270216000001-lead-fields-and-lists.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270216000002-billet-cycle-selection.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270216000003-billet-qr-sending.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270217000001-pipelines.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270218000001-stage-automations.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270219000001-lead-activities-stage-index.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270220000001-card-and-stale.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270221000001-webhook-breaker.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270222000001-billet-pdf-saved-at.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270223000001-polo-fee-split.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270224000001-site-demo-and-stats.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270225000001-ai-follow-up-cadence.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270226000001-instagram-comment-actions.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270227000001-chat-flow-runs-by-flow.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270228000001-task-notes-and-routine.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270302000001-polo-pages.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270304000001-instagram-comments.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270304000002-instagram-comment-follow.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270304000003-instagram-comment-replies.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270306000001-social-posts.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270306000002-social-post-automation.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270307000001-social-accounts.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270310000001-billet-collect-windows.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270311000001-billet-export-log.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270312000001-billet-pay-status.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270313000001-billet-batch-item-approved-sha.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270313000101-chat-flow-folder.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270313000201-chat-flow-stat-outcomes.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270314000001-billet-desk.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270315000001-billet-second-copy.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270316000001-whatsapp-last-attempt.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270320000001-reseller-plans.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270321000001-polo-pages-content.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270322000001-notification-cleared.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270323000001-social-post-groups.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270324000001-nps-on-close.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270325000001-win-chance.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270326000001-ticket-reply-campaign.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270326000002-ai-faq-offense-idle.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270327000001-lead-pilots.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270327000101-agent-notices.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270328000001-conversation-tools.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270328000001-stage-suggestions.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270329000001-flow-run-hook-and-stage-rules.js') ON CONFLICT DO NOTHING;
INSERT INTO "SequelizeMeta" (name) VALUES ('20270331000001-mcp-oauth.js') ON CONFLICT DO NOTHING;

-- Row Level Security: o Supabase publica as tabelas do schema public pela API REST (chave anon).
-- Todo o acesso passa pelo backend (conexão direta ao Postgres), então fechamos tudo.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tablename);
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated;
  END IF;
END $$;
