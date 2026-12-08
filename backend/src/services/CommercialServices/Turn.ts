import { cpfLookup, cpfWhere } from "../../helpers/Cpf";
import { Op } from "sequelize";
import { lastReplyOf } from "./LastReply";
import { getSetting } from "../../helpers/AppSettings";
import AgentTurnLog from "../../models/AgentTurnLog";
import AiAgent from "../../models/AiAgent";
import Lead from "../../models/Lead";
import Polo from "../../models/Polo";
import Ticket from "../../models/Ticket";
import { applyToLead } from "../AiServices/Tools";
import { captureUnknown } from "../AiServices/Learning";
import { ChatTurn, respond } from "../AiServices/RunAiAgent";
import { StageData } from "../FlowServices/StageSpec";
import { StageTurn } from "../FlowServices/Engine";
import { commercialTurn, CommercialTrace } from "./Hook";
import { CommercialPorts } from "./Ports";
import { matchFaq } from "../AiServices/Kb";
import { unsafeAnswer } from "./Guards";
import { DOUBTS_QUESTION, ENTRY_LABEL, modalityShortOf, PRESENT_BRIDGE, REUSE_TEXT, PRESENT_BRIDGE_PLAIN, ENROLL_BRIDGE, PRICE_ASKS, THINK_PROBE, THINK_BYE, laneAsksName, lanePending, personName, affirms, asksSomething, asksForTime, saysNoInterest, cityCandidateOf, priorStudy, afterCourseChange, formatPending, reuseAlreadySaid, VALUE_BRIDGE, VALUE_BRIDGE_SHORT, holdsProposal, durationLine, alreadyIntroduces, entryAnswer, isQualified, modalityQuestion, proceeds, consultantMention, courseMention, modalityMention, entryOf, fastIntent, interestOf, hasBolsaData, humanReason, introText, isGreeting, needsBolsaData, modalityExplained, modalityTextOf, needsModalityExplanation, nextQuestionOf, openingText, readyForConsultantOf, retractsBuying, stageFieldsDone, supportIntent, topicsOf, gradeRequest, withoutClosingQuestion, oneQuestion, RESUME_QUESTION, wantsAnotherCourse } from "./Rules";
import { coreOf, foldCourse, sameCourseName } from "./CourseMatch";
import { is20, offer20Text, previousFrom, regularText, routeFor, text20, twinOf } from "./Graduacao2";
import { configOf } from "./Config";
import { detectFromText, findConsultantByName } from "./Detect";
import { AcademicCtx, findCourse, notOfferedText, offeredCourses, runAcademicTool, sendGradeFor } from "./Academic";
import { addActivity } from "../CrmServices/LeadCore";
import { BOLSA_ASKS, bolsaDataFrom, bolsaRequestFor } from "./BolsaData";
import { stripGradeAnnouncement } from "./GradeChoice";
import { areaInContext, areaText, areasAsked, areasHelp, asksForCourses, courseLabel, unofferedMention } from "./InventedCourse";
import { TUTORING_PITCH } from "./GradeChoice";
import { studentFacts } from "./StudentFacts";
import { mirror } from "./Slots";
import { pendingSteps } from "../FlowServices/StepLock";
import { checkPoloOffer, notOfferedAtPoloText } from "../PoloServices/Offers";

// One turn of the commercial agent, the same in the real conversation and in the simulator (only the ports and the history change):
//   1. what is obvious (a request for a person, a price) is answered by the system, without the model;
//   2. the rest goes to the model, once, with the little context it needs;
//   3. whatever the model understood goes through the rules (state, funnel, tasks, notes) and the exit of the stage is decided there.
// the words of the team at each step of the script (the standard of the process where the team wrote nothing)
const scriptTexts = (d: { ports: { config?: any } }): { entry?: string; course?: string; city?: string; doubts?: string; bolsa?: string; handoff?: string; proposal?: string; tutoring?: string; secretary?: string; unknown?: string; unknownHeld?: string } => (d.ports.config && d.ports.config.texts) || {};

// a ready answer in the words of the team (Como ele atende → Respostas prontas) or the standard one; "unknown" also honours the
// "message when it does not know" of the agent
const fixedText = (d: { ports: { config?: any }; agent?: any }, key: "proposal" | "tutoring" | "secretary" | "unknown" | "unknownHeld"): string =>
  (scriptTexts(d) as any)[key] || (key === "unknown" && d.agent && d.agent.persona && String(d.agent.persona.unknownMessage || "").trim()) || FIXED[key];

// after the tutoring: the next step is offered, not one more "ficou alguma dúvida?"
const BOLSA_OFFER = "Quer que eu já peça ao consultor do seu polo para simular a sua bolsa?";
const plainText = (v: string): string => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const FIXED = {
  human: "Claro! Vou chamar um consultor para continuar com você. Um momento, por favor.",
  proposal: "Ótima pergunta! Valores e bolsas dependem da sua situação e do seu polo, então quem apresenta a melhor condição é o consultor do seu polo. Vou encaminhar o seu atendimento agora para ele montar a proposta certinha. Se tiver um melhor horário para ele te chamar, é só avisar por aqui.",
  tutoring: "Entendi! Vou chamar a tutoria do seu polo para te ajudar com isso. Um momento, por favor.",
  secretary: "Entendi! Vou chamar a secretaria do seu polo para cuidar disso. Um momento, por favor.",
  askCity: "Para chamar a equipe do seu polo, em qual cidade você estuda ou mora?",
  unknown: "Essa informação eu prefiro confirmar para não te passar nada incorreto. Vou encaminhar para o consultor verificar certinho para você.",
  // the conversation goes on: the question waits for the consultant, who sees it in the summary
  unknownHeld: "Essa informação eu prefiro confirmar com a equipe para não te passar nada incorreto. Já anotei a sua pergunta para o consultor te responder.",
  // the doubts are over and the data for the scholarship is in: the consultant of the polo simulates the scholarships and makes the proposal
  toProposal: "Vou encaminhar o seu atendimento para o consultor do seu polo, que vai simular as bolsas disponíveis e montar a sua proposta. Um momento, por favor."
};

// the person is back after a while (the conversation did not stop an hour ago)
const returningSince = (iso: any): boolean => !!iso && Date.now() - new Date(String(iso)).getTime() > 6 * 3600000;


export interface TurnDeps {
  agent: AiAgent;
  stage: StageData;
  nodeId: string;
  flowId?: number | null;
  ports: CommercialPorts;
  ticket: Ticket | null;
  lead: Lead | null;
  // the conversation so far (the last message is the person's; at the opening it is a hint to speak first)
  history: ChatTurn[];
  // what the person wrote; null when the stage opens the conversation
  input: string | null;
  sandbox: boolean;
  contactName?: string | null;
  // how many turns this stage already had
  turns?: number;
  // what the person sent since the last answer (files, audio, stickers) and what they wrote before (for the request that repeats)
  media?: MediaItem[];
  priorUserTexts?: string[];
  // a voice note that could not be transcribed (nothing in the settings, or it failed)
  audioUnreadable?: boolean;
  // the daily limit of tokens was reached: only the answers that need no model are still given
  capped?: boolean;
  // the person came back after a while: where the conversation stopped (see resumeContextOf)
  resume?: string | null;
  // the checklist of the stage: the steps (1-based) already done in this run, and what the lock refused to end in the last turn
  stepsDone?: number[];
  stepsHeld?: string;
}

export interface MediaItem {
  kind: "pdf" | "image" | "audio" | "video" | "sticker" | "other";
  name: string;
}

export interface CommercialTurnResult extends StageTurn {
  // why the conversation goes to a person, when the turn decided it (the Router writes it down)
  why?: string;
  trace: {
    userText: string;
    deterministic: boolean;
    intent: string | null;
    tools: Array<{ name: string; args: any; result: string }>;
    knowledge: string[];
    commercial: CommercialTrace;
    entry: string;
    llmCalls: number;
    cacheHits: number;
    tokens: { input: number; output: number; cacheRead: number };
    latencyMs: number;
  };
}

// The polo of the person restricts what it sells (Polos e equipes, PoloServices/Offers) and the course, or its format, is not there: the
// agent says so plainly and the consultant takes over. Never a promise; nothing changes for a polo with no course ticked.
const poloOfferStop = async (d: TurnDeps, slots: Record<string, any>): Promise<string | null> => {
  if (slots.enrolledStudent) return null;
  const poloId = Number(slots.poloId) || Number(d.lead?.poloId) || 0;
  const courseId = Number(slots.courseId) || 0;
  if (!poloId || !courseId) return null;
  try {
    const decision = await checkPoloOffer(poloId, courseId, slots.courseModality);
    if (decision.allowed) return null;
    const polo = await Polo.findByPk(poloId, { attributes: ["id", "name"] });
    return notOfferedAtPoloText(String(slots.courseName || ""), polo ? polo.name : slots.poloName || null, slots.courseModality);
  } catch (err) {
    // without the check the conversation goes on as before; the proposal still refuses the course
    return null;
  }
};

// the slots that changed, as flat text for the variables of the flow ({{courseName}}, a condition on var:entryType)
const flat = (changed: Record<string, [any, any]>): Record<string, string> => {
  const out: Record<string, string> = {};
  Object.entries(changed).forEach(([k, [, v]]) => { if (v !== null && v !== undefined && v !== "") out[k] = String(v); });
  return out;
};

const commercialAiTurnInner = async (d: TurnDeps): Promise<CommercialTurnResult> => {
  const started = Date.now();
  const lastText = d.input === null ? "" : d.input;
  const state = d.ports.state;
  // the company's rule for handing a qualified lead to the consultant (Setting ai_qualified_replies, default 2 answers; 0 turns it off)
  const qualifiedSetting = Number(await getSetting("ai_qualified_replies", "2"));
  d.ports.config = configOf(d.agent);
  d.ports.detect = detectFromText;
  d.ports.qualifyAfter = d.ports.config.qualifyAfter !== null ? d.ports.config.qualifyAfter : Number.isFinite(qualifiedSetting) && qualifiedSetting >= 0 ? qualifiedSetting : 2;
  const base = { userText: lastText, tools: [] as any[], knowledge: [] as string[], llmCalls: 0, cacheHits: 0, tokens: { input: 0, output: 0, cacheRead: 0 } };
  // a contact who is already a student is recognised before anything is explained
  if (d.lead && !d.sandbox) await studentFacts(d.lead, state.slots);
  // one course only: an id and the name of another course side by side (older states) are put right before anything is said; the name is
  // what the conversation recognised last, so it decides
  if (state.slots.courseId && state.slots.courseName) {
    const byId = await findCourse({ courseId: state.slots.courseId }).catch(() => null);
    if (byId && !sameCourseName(String(state.slots.courseName), byId.name)) {
      const byName = await findCourse({ courseName: state.slots.courseName }).catch(() => null);
      if (byName && sameCourseName(String(state.slots.courseName), byName.name)) Object.assign(state.slots, { courseId: byName.id, offerId: byName.id, courseName: byName.name, courseModality: byName.modality || null });
      else Object.assign(state.slots, { courseName: byId.name, offerId: byId.id });
      ["courseExplained", "modalityExplained", "mecExplained", "internshipExplained", "gradeSent"].forEach(k => { state.slots[k] = false; });
    }
  }
  // the answer to "Você continua com interesse nesse curso ou quer ver outro?" (asked to who came back) is read once
  const resumeAsked = !!state.slots.resumeConfirm && d.input !== null;
  if (resumeAsked) state.slots.resumeConfirm = false;

  const log = async (r: { intent: string | null; deterministic: boolean; llmCalls: number; toolCalls: number; cacheHits: number; tokens: { input: number; output: number; cacheRead: number }; outcome: string | null; latencyMs: number }) => {
    if (d.sandbox) return;
    await AgentTurnLog.create({
      agentId: d.agent.id, flowId: d.flowId || null, nodeId: d.nodeId, ticketId: d.ticket?.id || null, leadId: state.leadId || null, intent: r.intent, deterministic: r.deterministic,
      llmCalls: r.llmCalls, toolCalls: r.toolCalls, cacheHits: r.cacheHits, inputTokens: r.tokens.input, outputTokens: r.tokens.output, cacheReadTokens: r.tokens.cacheRead,
      latencyMs: r.latencyMs, outcome: r.outcome, model: d.agent.model
    } as any).catch(() => undefined);
  };

  // what a turn answered by the system returns
  const answered = async (text: string, exit: string | null, intent: string, hookInput: any, why?: string, outcome?: string | null): Promise<CommercialTurnResult> => {
    const hook = await commercialTurn(d.ports, { userText: lastText, tools: [], hadText: !!text, replied: d.input !== null, nodeId: d.nodeId, ...hookInput });
    const latencyMs = Date.now() - started;
    const out = exit || hook.exit;
    await log({ intent, deterministic: true, llmCalls: 0, toolCalls: 0, cacheHits: 0, tokens: base.tokens, outcome: outcome ?? out, latencyMs });
    if (d.lead && !d.sandbox) await syncLead(d, hook.trace.changed);
    return { text, exit: out, ...(why ? { why } : {}), collected: flat(hook.trace.changed), trace: { ...base, deterministic: true, intent, commercial: hook.trace, entry: ENTRY_LABEL[state.slots.entryType || "unknown"], latencyMs } };
  };

  // files and voice notes: a sticker alone says nothing; a voice note nobody can read is asked once in writing, then a person takes it;
  // an image when the transcript is waited for asks for the PDF
  const media = d.media || [];
  const wrote = lastText.replace(/\[[^\]]*\]/g, "").trim().length > 0;
  if (d.input !== null && !wrote && media.length && media.every(m => m.kind === "sticker")) {
    return { text: "", exit: null, collected: {}, trace: { ...base, deterministic: true, intent: "other", commercial: { intent: "other", changed: {}, crmBefore: null, crmAfter: null, actions: [], temperature: state.temperature, score: state.commercialScore, nextAction: state.nextAction, readyForProposal: state.readyForProposal, reasons: ["Figurinha: sem resposta, nada a decidir."], missing: [], exitWhy: null }, entry: ENTRY_LABEL[state.slots.entryType || "unknown"], latencyMs: Date.now() - started } };
  }
  if (d.audioUnreadable && !wrote) {
    const asked = Number(state.slots.audioAsked || 0);
    state.slots.audioAsked = asked + 1;
    if (asked >= 1) return answered(d.agent.handoffMessage || FIXED.human, "human", "other", { fast: undefined }, "media");
    return answered("Ainda não consigo ouvir áudios por aqui. Pode escrever a sua mensagem? Assim eu te ajudo mais rápido.", null, "other", {});
  }
  const needsTranscript = (state.slots.entryType === "transfer" || state.slots.entryType === "second_degree") && !state.slots.hasTranscript;
  if (d.input !== null && !wrote && needsTranscript && media.some(m => m.kind === "image") && !media.some(m => m.kind === "pdf")) {
    return answered("Recebi a imagem, mas para a análise curricular eu preciso do histórico em PDF. Consegue me enviar o arquivo em PDF?", null, "analysis", {});
  }

  // a reason that needs a person (an unhappy person, a payment, a wrong number, the same request again): no model, straight to the team
  const reason = d.input === null ? null : humanReason(lastText, d.priorUserTexts || []);
  if (reason) return answered(d.agent.handoffMessage || FIXED.human, "human", "human", { fast: "human" }, reason);

  // a person names the consultant they want or already talked to ("Quero falar com João", "Já conversei com a Gabrielli"): the handoff goes to the team
  // of the polo, with that person first when they belong to it (the Router decides; nobody is promised before it confirms)
  const mention = d.input === null ? null : consultantMention(lastText);
  if (mention) {
    const person = await findConsultantByName(mention.name).catch(() => null);
    const patch = person ? { preferredConsultantId: person.id, preferredConsultantName: person.name } : { preferredConsultantName: `${mention.name} (não encontrado entre os consultores)` };
    const text = `Entendi! Vou encaminhar seu atendimento para a equipe do seu polo${person ? `, priorizando ${person.name.split(" ")[0]}` : ""}. Um momento, por favor.`;
    return answered(text, "human", "human", { fast: "human", patch }, "human_request");
  }

  // the course already chosen is not offered at the polo of the person: no model, the consultant takes over
  if (d.input !== null) {
    const stop = await poloOfferStop(d, state.slots);
    if (stop) return answered(stop, "human", "human", { fast: "human" }, "polo_offer");
  }

  // "Já sou aluno": the person is not a prospect; the system asks which team they need (tutoring or secretary) instead of selling
  if (d.input !== null && wrote && interestOf(lastText, {}) === "aluno" && !supportIntent(lastText, true) && !fastIntent(lastText) && !state.slots.supportNeed && !state.slots.enrolledStudent) {
    return answered("Entendi! Para te direcionar para a equipe certa: é sobre plataforma, atividades ou provas (tutoria), ou sobre documentos, boletos e declarações (secretaria)?", null, "other", { patch: { enrolledStudent: true, interestKind: "aluno" } });
  }

  // the full name and the CPF asked for the scholarship: read here, answered by the system (the CPF never goes to the model, the log or the brief)
  // (read when it was asked, and also when the person offers a valid CPF on their own: it is the data the consultant needs, asked or not)
  const bolsaAsked = Number(state.slots.bolsaDataAsked || 0) > 0;
  const bolsaGiven = d.input !== null && wrote && !hasBolsaData(state.slots) ? bolsaDataFrom(lastText) : null;
  if (bolsaGiven && (bolsaAsked ? bolsaGiven.cpf || bolsaGiven.fullName || bolsaGiven.invalidCpf : !!bolsaGiven.cpf)) {
    const given = bolsaGiven;
    {
      const patch: Record<string, any> = {};
      if (given.fullName) patch.fullName = given.fullName;
      if (given.cpf) patch.cpfGiven = true;
      if (given.cpf && d.lead && !d.sandbox) {
        const other = await Lead.findOne({ where: { [Op.and]: [cpfWhere(given.cpf), { id: { [Op.ne]: d.lead.id } }] } as any, attributes: ["id"] });
        // through the instance, so the CPF is sealed and its hash kept (models/Lead)
        if (!other) await Lead.findByPk(d.lead.id).then(l => l && l.update({ cpf: given.cpf })).catch(() => undefined);
      }
      const after = { ...state.slots, ...patch };
      const missing = { name: !after.fullName, cpf: !after.cpfGiven };
      const asked = Number(state.slots.bolsaDataAsked || 0);
      const complete = !missing.name && !missing.cpf;
      // the person is answering (sent the name, the CPF comes next): the piece that is missing is asked, a couple of times at most
      const gavePart = !complete && !!(given.fullName || given.cpf) && asked < BOLSA_ASKS + 2;
      patch.bolsaDataAsked = complete || (asked >= BOLSA_ASKS && !gavePart) ? asked : asked + 1;
      const first = String(after.fullName || state.slots.leadName || d.contactName || "").trim().split(/\s+/)[0];
      let text = given.invalidCpf && !given.cpf
        ? "Esse CPF não parece válido. Confere os 11 números e me envia de novo, por favor?"
        : complete
          ? `Agradeço${first ? `, ${first}` : ""}. Anotei os seus dados.`
          : asked >= BOLSA_ASKS && !gavePart ? `Agradeço${first ? `, ${first}` : ""}. Anotei o que você enviou.` : bolsaRequestFor(missing);
      // same way out as an answer of the model: when this completes a qualified lead, the Router hears why (the warm handover message follows this text)
      // name and CPF complete and the lead qualified: the consultant simulates the scholarships and makes the proposal now (the conversation does not stop here)
      const toProposal = bolsaAsked && complete && isQualified(after) && !(needsModalityExplanation(after) && !modalityExplained(after));
      const hook = await commercialTurn(d.ports, { userText: lastText.replace(/\d/g, "•"), intent: toProposal ? "proposal" : "other", ...(toProposal ? { fast: "proposal" } : {}), patch, tools: [], hadText: true, replied: true, nodeId: d.nodeId,
        // still asking for what is missing: nobody takes the conversation in the middle of the question
        ...(!complete && (asked < BOLSA_ASKS || gavePart) ? { stay: true, endsWithQuestion: true } : {}) });
      // the conversation goes to the consultant now: the person is always told so
      if (hook.exit) text = `${text}\n\n${scriptTexts(d).handoff || FIXED.toProposal}`;
      await log({ intent: "other", deterministic: true, llmCalls: 0, toolCalls: 0, cacheHits: 0, tokens: base.tokens, outcome: hook.exit, latencyMs: Date.now() - started });
      if (d.lead && !d.sandbox) await syncLead(d, hook.trace.changed);
      return { text, exit: hook.exit, ...(hook.why ? { why: hook.why } : {}), collected: flat(hook.trace.changed), trace: { ...base, deterministic: true, intent: "other", commercial: hook.trace, entry: ENTRY_LABEL[state.slots.entryType || "unknown"], latencyMs: Date.now() - started } };
    }
  }

  // 0) the opening: a greeting (or nobody wrote yet) is answered by the system, with the next question, without the model
  const lastBot = [...(d.history || [])].reverse().find(h => h.role === "assistant")?.content || "";
  // the agent's whole last reply: its bubbles can be stored one by one (a slower server keeps them apart), and "nessa área" refers to the
  // bubble that named the area, not only to the last one ("Qual deles te interessa?")
  const lastBotTurn = lastReplyOf(d.history || [], lastText);
  const fresh = !state.slots.lastOutboundAt || returningSince(state.slots.lastOutboundAt);
  // the question of the course was already asked and nothing came of it: the areas are offered instead of the same question again
  const courseAskOrHelp = async (next: string | null): Promise<string | null> => {
    if (!next || !/qual curso voce tem interesse/.test(plainText(next)) || !/qual curso voce tem interesse/.test(plainText(lastBot))) return next;
    const help = areasHelp(await offeredCourses().catch(() => []));
    return help || next;
  };
  if (fresh && !d.turns && (d.input === null || isGreeting(lastText))) {
    const first = personName(String(state.slots.fullName || state.slots.leadName || d.contactName || "").trim().split(/\s+/)[0] || "");
    const text = openingText(state.slots, first, !!state.slots.lastOutboundAt, d.agent.persona);
    const confirms = text.includes(RESUME_QUESTION);
    const hook = await commercialTurn(d.ports, { userText: lastText, intent: d.input === null ? null : "greeting", tools: [], hadText: true, replied: d.input !== null, firstContactSent: true, nodeId: d.nodeId, ...(confirms ? { patch: { resumeConfirm: true }, endsWithQuestion: true } : {}) });
    const latencyMs = Date.now() - started;
    await log({ intent: "greeting", deterministic: true, llmCalls: 0, toolCalls: 0, cacheHits: 0, tokens: base.tokens, outcome: null, latencyMs });
    if (d.lead && !d.sandbox) await syncLead(d, hook.trace.changed);
    return { text, exit: null, collected: flat(hook.trace.changed), trace: { ...base, deterministic: true, intent: "greeting", commercial: hook.trace, entry: ENTRY_LABEL[state.slots.entryType || "unknown"], latencyMs } };
  }

  // the person says hello again (or only "quero saber mais") after the opening: the system answers short, without presenting itself again, and
  // asks the next step of the process; a stage that starts without a message in a conversation already going on does the same (no model, no
  // "cumprimente" to a person already greeted)
  const stageNeeds = d.stage.fields.filter(f => f.required).map(f => (f.key === "courseName" ? "course" : f.key === "entryType" ? "entry" : f.key));
  if (!fresh && !media.length && d.input !== null && isGreeting(lastText) && !affirms(lastText, lastBot)) {
    // no emoji with the leads, even with the old "may use emojis" saved in the persona
    const next = state.slots.enrolledStudent ? null : await courseAskOrHelp(nextQuestionOf(state.slots, d.ports.config ? d.ports.config.ask : {}, undefined, scriptTexts(d)));
    return answered(`Oi! Estou por aqui\n\n${next || "Em que posso te ajudar?"}`, null, "greeting", { intent: "greeting" });
  }
  if (!fresh && d.input === null && !state.slots.enrolledStudent) {
    const next = nextQuestionOf(state.slots, d.ports.config ? d.ports.config.ask : {}, stageNeeds, scriptTexts(d));
    if (next) return answered(next, null, "greeting", {});
  }

  const ask = d.ports.config ? d.ports.config.ask : {};

  // the short answer to "essa será a sua primeira graduação?" ("sim", "a primeira"): kept by the system, which asks the next thing at once
  const entryNow = d.input !== null && wrote && (!state.slots.entryType || state.slots.entryType === "unknown") ? entryAnswer(lastText, lastBot) : null;
  // (only when the message is just that answer: "Quero Direito em Porto Velho, primeira graduação" says more, and goes the usual way)
  const saysMore = entryNow ? await detectFromText(lastText).then(x => !!(x.courseName || x.city || x.poloId)).catch(() => true) : true;
  if (entryNow === "first_degree" && !saysMore && !courseMention(lastText) && !/\?/.test(lastText) && lastText.trim().length <= 60) {
    const next = nextQuestionOf({ ...state.slots, entryType: entryNow }, ask, stageNeeds, scriptTexts(d));
    if (next) return answered(next, null, "other", { patch: { entryType: entryNow }, endsWithQuestion: true });
    const shown = await presentCourse(d, { ...state.slots, entryType: entryNow });
    if (shown) return answered(shown.text, null, "course_modality", { intent: "course_modality", patch: { entryType: entryNow, ...shown.patch }, endsWithQuestion: true });
  }

  // who came back and wants another course, without naming it: the choice is opened again (the old course is not pushed)
  if (resumeAsked && wrote && !media.length && wantsAnotherCourse(lastText) && !(await detectFromText(lastText).then(x => x.courseName || x.courseOptions).catch(() => null))) {
    return answered("Sem problema. Qual curso você tem interesse agora?", null, "other", { patch: { courseChoosing: true, resumeConfirm: false }, endsWithQuestion: true });
  }

  // Graduação 2.0 (Graduacao2.ts): the answer to "Você já tem essa formação?" and to "Quer seguir pela Graduação 2.0?"
  if (d.input !== null && wrote && !media.length && !state.slots.enrolledStudent && lastText.trim().length <= 60) {
    const bot = foldCourse(lastBot);
    const said = foldCourse(lastText);
    const yes = /^(sim|s|ss|tenho|tenho sim|ja tenho|isso|claro|com certeza|sou|sou sim|quero|quero sim|pode ser|pode|ok|bora|vamos)\b/.test(said);
    const no = /^(nao|n|ainda nao|nao tenho|nao sou)\b/.test(said);
    const current = String(state.slots.courseName || "");
    const list20 = yes || no ? await offeredCourses().catch(() => [] as Awaited<ReturnType<typeof offeredCourses>>) : [];
    const next20 = (slots: Record<string, any>) => nextQuestionOf(slots, d.ports.config ? d.ports.config.ask : {}, stageNeeds, scriptTexts(d));
    if (/voce ja tem essa formacao/.test(bot) && is20(current) && (yes || no)) {
      if (yes) {
        const after = { ...state.slots, entryType: "second_degree", hasHigherEducation: true };
        return answered(`Ótimo. Com essa formação você faz a *${current}* aproveitando o que já cursou; o consultor confirma pelo seu diploma.\n\n${next20(after) || "Quer que eu te explique como o curso funciona?"}`, null, "other", { patch: { entryType: "second_degree", hasHigherEducation: true }, endsWithQuestion: true });
      }
      const twin = twinOf(current, list20);
      if (twin) return answered(regularText(current), null, "other", { patch: { courseId: twin.id, courseName: twin.name }, endsWithQuestion: true });
    }
    if (/quer seguir pela graduacao 2 0/.test(bot) && !is20(current) && (yes || no)) {
      const twin = yes ? twinOf(current, list20) : null;
      if (twin) return answered(`Combinado, seguimos pela *${twin.name}*.\n\n${next20({ ...state.slots, entryType: "second_degree" }) || "Quer que eu te explique como o curso funciona?"}`, null, "other", { patch: { courseId: twin.id, courseName: twin.name, entryType: "second_degree", hasHigherEducation: true }, endsWithQuestion: true });
      if (no) return answered(`Tudo bem, seguimos com *${courseLabel(current)}*.\n\n${next20(state.slots) || "Quer que eu te explique como o curso funciona?"}`, null, "other", { endsWithQuestion: true });
    }
  }

  // "não tenho dúvidas, pode prosseguir": the process goes on by itself (next question, the format, the data for the scholarship, the consultant)
  if (d.input !== null && wrote && !media.length && (proceeds(lastText) || affirms(lastText, lastBot)) && !state.slots.enrolledStudent && !state.slots.courseChoosing) {
    const slots = state.slots;
    const next = await courseAskOrHelp(nextQuestionOf(slots, ask, stageNeeds, scriptTexts(d)));
    if (next) return answered(next, null, "other", { endsWithQuestion: true });
    // the format and the changes of the MEC first, whatever the kind of entry
    if (!modalityExplained(slots) && !slots.formatTried) {
      const explained = await explainModality(d, slots.courseId, slots.courseName);
      if (explained) return answered(explained.text, null, "course_modality", { intent: "course_modality", patch: explained.patch, endsWithQuestion: true });
    }
    // the grade comes before the scholarship (with the tutoring and the internship), then the doubts of the person
    if (!slots.gradeSent && (slots.courseId || slots.courseName) && d.ticket) {
      try {
        const course = await findCourse({ courseId: slots.courseId, courseName: slots.courseName });
        if (course) {
          const ctx: AcademicCtx = { ticket: d.ticket, dryRun: d.sandbox, slots: { ...slots }, patch: {}, cacheHits: 0, agentId: d.agent.id };
          const g = await sendGradeFor(course, ctx);
          if (g.sent || g.simulated) {
            const text = `${g.text || ""}\n\n${scriptTexts(d).doubts || DOUBTS_QUESTION}`.trim();
            return answered(text, null, "curriculum", { intent: "curriculum", patch: { ...ctx.patch, courseId: course.id, courseName: course.name, gradeAsked: true, gradeSent: true, courseExplained: true, internshipExplained: true, tutoringExplained: true }, tools: ["buscar_grade", "enviar_material"], endsWithQuestion: true });
          }
        }
      } catch (err) {
        // without the grade the process goes on to the scholarship
      }
    }
    // the tutoring and the doubts come before the data for the scholarship, also when there is no grade to send
    if (!slots.tutoringExplained && (slots.courseId || slots.courseName)) {
      return answered(`${TUTORING_PITCH}\n\n${BOLSA_OFFER}`, null, "other", { patch: { tutoringExplained: true, courseExplained: true }, endsWithQuestion: true });
    }
    if (needsBolsaData(slots)) {
      const text = bolsaRequestFor({ name: !slots.fullName, cpf: !slots.cpfGiven }, scriptTexts(d).bolsa);
      return answered(text, null, "other", { patch: { bolsaDataAsked: Number(slots.bolsaDataAsked || 0) + 1, courseExplained: true }, endsWithQuestion: true });
    }
    if (isQualified({ ...slots, courseExplained: true })) {
      return answered(scriptTexts(d).handoff || FIXED.toProposal, null, "proposal", { fast: "proposal", patch: { courseExplained: true } }, "qualified");
    }
  }

  // a course that is not in the catalogue of the system is not offered: said at once, with the ones that are (the model never gets to talk about it)
  const namedRaw = d.input !== null && wrote ? courseMention(lastText) : null;
  const priorNow = d.input !== null && wrote && priorStudy(lastText);
  const areasNow = d.input !== null && wrote && !state.slots.enrolledStudent ? areasAsked(lastText) : [];
  // (the name of an area is not a course: "cursos da área da saúde"; a course the person already HAS is not asked for: "já tenho faculdade de ed. física")
  const named = namedRaw && !priorNow && !(areasNow.length && /\b(area|areas|saude|tecnologia|gestao|educacao)\b/.test(plainText(namedRaw))) ? namedRaw : null;
  const hasCourse = !!(state.slots.courseId || state.slots.courseName) && !state.slots.courseChoosing;
  const notOffered = async (name: string) => {
    const list = await offeredCourses();
    if (!list.length) return null;
    // the person is told, with the closest courses that are offered, and asked which one interests them; the course they had before is not
    // pushed back (it stays in the record: naming it, or any other course, goes on from there)
    return answered(notOfferedText(name, list), null, "other", { patch: { unofferedCourse: name, courseChoosing: true }, endsWithQuestion: true });
  };
  const heardNow = d.input !== null && wrote && !state.slots.enrolledStudent ? await detectFromText(lastText).catch(() => ({} as Record<string, any>)) : {};
  if (named && !heardNow.courseName && !(await findCourse({ courseName: named }, modalityMention(lastText)))) {
    const out = await notOffered(named.replace(/\b([a-z])/g, m => m.toUpperCase()));
    if (out) return out;
  }
  // (the same for a known course named without "curso de": "Quero saber sobre enfermagem")
  if (d.input !== null && wrote && !named && !priorNow && !heardNow.courseName && !state.slots.enrolledStudent) {
    const list = await offeredCourses();
    const bare = list.length ? unofferedMention(lastText, list) : null;
    if (bare) { const out = await notOffered(bare); if (out) return out; }
  }
  // two courses of the catalogue in one message, without a choice: the person is helped to choose (nothing is decided for them)
  if (Array.isArray(heardNow.courseOptions) && heardNow.courseOptions.length >= 2 && !priorNow) {
    const names = heardNow.courseOptions.map((n: string) => `*${courseLabel(n)}*`);
    return answered(`Temos os dois: ${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}.\n\nPosso te explicar como funciona cada um. Por qual deles você quer começar?`, null, "other", { patch: { courseChoosing: true }, endsWithQuestion: true });
  }

  // Graduação 2.0: a 2.0 course is explained with who may take it (never offered to who does not have that degree); a person whose degree
  // opens the 2.0 version of the course they named hears about the shorter path, once
  if (heardNow.courseName && !state.slots.enrolledStudent) {
    const said = previousFrom(lastText);
    const previous = said || state.slots.previousCourse || null;
    const prevPatch = said ? { previousCourse: said, hasHigherEducation: true } : {};
    const list20 = await offeredCourses().catch(() => [] as Awaited<ReturnType<typeof offeredCourses>>);
    if (is20(String(heardNow.courseName))) {
      const text = text20(String(heardNow.courseName), previous);
      const route = routeFor(String(heardNow.courseName), previous);
      const twin = route === null ? twinOf(String(heardNow.courseName), list20) : null;
      if (text) return answered(text, null, "other", { patch: { ...prevPatch, ...(route ? { entryType: "second_degree" } : {}), ...(twin ? { courseId: twin.id, courseName: twin.name } : {}) }, endsWithQuestion: true });
    } else if (previous) {
      const twin = twinOf(String(heardNow.courseName), list20);
      const route = twin ? routeFor(twin.name, previous) : null;
      if (twin && route && state.slots.offered20 !== twin.name) {
        return answered(offer20Text(twin.name, route), null, "other", { patch: { ...prevPatch, offered20: twin.name, entryType: "second_degree", courseId: heardNow.courseId, courseName: heardNow.courseName }, endsWithQuestion: true });
      }
    }
  }

  // "cursos na área da saúde", "gestão ou educação?": the courses of the catalogue of those areas (the model never lists from memory)
  const areaCtx = d.input !== null && wrote && !named && !heardNow.courseName && !state.slots.enrolledStudent ? areaInContext(lastText, lastBotTurn) : null;
  const areas = areasNow.length && !heardNow.courseName ? areasNow : areaCtx ? [areaCtx] : [];
  if (areas.length && !named) {
    const list = await offeredCourses();
    if (list.length) {
      const blocks = areas.map(a => areaText(a, list));
      const text = blocks.length === 1 ? blocks[0] : `${blocks.map(b => b.replace(/\n\n(Qual deles te interessa\?|Quer que eu te explique como ele funciona\?|Qual outra área ou curso te interessa\?)$/, "")).join("\n\n")}\n\nQual deles te interessa?`;
      return answered(text, null, "other", { patch: hasCourse ? {} : { courseChoosing: true }, endsWithQuestion: true });
    }
  }
  // "quais cursos tem?", "o que você indica?", "qualquer um": the areas are offered (once), never the same question again
  if (d.input !== null && wrote && !hasCourse && !heardNow.courseName && !state.slots.enrolledStudent && asksForCourses(lastText) && !/qual dessas areas/.test(plainText(lastBot))) {
    const help = areasHelp(await offeredCourses().catch(() => []));
    if (help) return answered(help, null, "other", { patch: { courseChoosing: true }, endsWithQuestion: true });
  }

  // the transcript arrives (a PDF among what the person just sent): the stage that asked for it goes on without the model
  const sentFile = d.input !== null && media.some(m => m.kind === "pdf");
  if (sentFile && (state.slots.entryType === "transfer" || state.slots.entryType === "second_degree") && d.stage.outcomes.some(o => o.id === "enviou_historico")) {
    const hook = await commercialTurn(d.ports, { userText: lastText, intent: "analysis", patch: { hasTranscript: true }, tools: [], hadText: true, replied: true, nodeId: d.nodeId });
    const latencyMs = Date.now() - started;
    await log({ intent: "analysis", deterministic: true, llmCalls: 0, toolCalls: 0, cacheHits: 0, tokens: base.tokens, outcome: "enviou_historico", latencyMs });
    return {
      text: "Recebi o seu histórico, obrigado! Vou iniciar a análise curricular para verificar quais disciplinas poderão ser aproveitadas.", exit: hook.exit || "enviou_historico",
      collected: flat(hook.trace.changed), trace: { ...base, deterministic: true, intent: "analysis", commercial: hook.trace, entry: ENTRY_LABEL[state.slots.entryType || "unknown"], latencyMs }
    };
  }

  // 1) the obvious: no model
  const fast = d.input === null ? null : fastIntent(lastText);
  // the price, the scholarship or the enrollment asked before the course was worked: the agent presents the course and asks the data for the
  // scholarship, and the consultant is called after that (Rules.holdsProposal)
  // (once: whoever asks the price again is handed over)
  const slotsHeard = afterCourseChange(state.slots, { ...(heardNow.courseId ? { courseId: heardNow.courseId, courseName: heardNow.courseName } : {}), ...(heardNow.city ? { city: heardNow.city } : {}), ...(heardNow.poloId ? { poloId: heardNow.poloId } : {}) });
  const priceAsks = Number(state.slots.priceAsks || 0);
  // The commercial lane: the price (or "quero me matricular") is answered at once, never with a value; only what the consultant needs and
  // is not known is asked, one thing at a time; the second question about the price calls the consultant right away.
  const laneStep = async (intent: string, bridge: string | null): Promise<CommercialTurnResult> => {
    const kind = intent === "enrollment" || state.slots.fastLane === "enrollment" ? "enrollment" : "price";
    const patch: Record<string, any> = { fastLane: kind, ...(intent === "price" || intent === "proposal" ? { priceAsks: priceAsks + 1 } : {}) };
    // what the person says in this very message counts (the kind of entry, the city asked for)
    const entrySaid = !slotsHeard.entryType || slotsHeard.entryType === "unknown" ? entryAnswer(lastText, lastBot) : null;
    if (entrySaid) patch.entryType = entrySaid;
    if (!slotsHeard.city && !slotsHeard.poloId && /reside em qual cidade|qual (e )?a sua cidade/.test(plainText(lastBot)) && !asksSomething(lastText)) {
      const saidCity = cityCandidateOf(lastText, false) || (lastText.trim().split(/\s+/).length <= 4 ? lastText.trim().replace(/[.,!]+$/, "") : null);
      if (saidCity && saidCity.length >= 3 && !/^(sim|nao|ok|oi|ola)$/i.test(plainText(saidCity))) patch.city = saidCity.replace(/\b([a-zà-ú])/g, m => m.toUpperCase()).slice(0, 60);
    }
    const probe = { ...slotsHeard, ...patch };
    const next = await courseAskOrHelp(nextQuestionOf(probe, ask, undefined, scriptTexts(d)));
    const head = bridge ? `${bridge}\n\n` : "";
    const run = async (text: string, extra: Record<string, any>, hold: boolean) => {
      const hook = await commercialTurn(d.ports, { userText: lastText.replace(/\d{6,}/g, "•"), fast: fast && fast.intent !== "human" ? fast.intent : (kind === "enrollment" ? "enrollment" : "price"), patch: { ...patch, ...extra }, tools: [], hadText: true, replied: true, retract: false, nodeId: d.nodeId, hasPolo: !!d.lead?.poloId, endsWithQuestion: hold, holdValue: hold });
      const latencyMs = Date.now() - started;
      await log({ intent: kind, deterministic: true, llmCalls: 0, toolCalls: 0, cacheHits: 0, tokens: base.tokens, outcome: hook.exit, latencyMs });
      if (d.lead && !d.sandbox) await syncLead(d, hook.trace.changed);
      return { text, exit: hook.exit, ...(hook.why ? { why: hook.why } : {}), collected: flat(hook.trace.changed), trace: { ...base, deterministic: true, intent: kind, commercial: hook.trace, entry: ENTRY_LABEL[probe.entryType || "unknown"], latencyMs } } as CommercialTurnResult;
    };
    if (next) return run(`${head}${bridge ? "Para ele já te atender certo: " : ""}${bridge ? next.replace(/^./, c => c.toLowerCase()) : next}`, {}, true);
    if (laneAsksName(probe)) return run(`${head}${bolsaRequestFor({ name: true, cpf: !probe.cpfGiven }, scriptTexts(d).bolsa)}`, { bolsaDataAsked: Number(probe.bolsaDataAsked || 0) + 1 }, true);
    // everything the consultant needs is known: the conversation goes to them now
    return run(`${head}${scriptTexts(d).handoff || FIXED.toProposal}`.trim(), {}, false);
  };
  if (fast && fast.intent !== "human") {
    // (the price asked again: the consultant now, with what is known; "quero me matricular" is never "insisting on the price")
    // (the wish to enroll said again instead of answering what was asked: the candidate is ready, the consultant takes it with what is known)
    // (the question may be followed by a line of help, "Se você já é aluno… é só me dizer.", so it is looked for anywhere in the message)
    const insists = (fast.intent !== "enrollment" && priceAsks >= PRICE_ASKS) || (fast.intent === "enrollment" && !!state.slots.fastLane && /\?/.test(lastBot));
    if (!insists && lanePending({ ...slotsHeard, fastLane: "x" })) return laneStep(fast.intent, fast.intent === "enrollment" ? ENROLL_BRIDGE : VALUE_BRIDGE_SHORT);
    const text = scriptTexts(d).handoff || FIXED.toProposal;
    const hook = await commercialTurn(d.ports, { userText: lastText, fast: fast.intent, patch: { fastLane: state.slots.fastLane || (fast.intent === "enrollment" ? "enrollment" : "price"), ...(heardNow.courseId ? { courseId: heardNow.courseId, courseName: heardNow.courseName } : {}) }, tools: [], hadText: true, replied: true, retract: false, nodeId: d.nodeId, holdValue: false });
    const latencyMs = Date.now() - started;
    await log({ intent: fast.intent, deterministic: true, llmCalls: 0, toolCalls: 0, cacheHits: 0, tokens: base.tokens, outcome: hook.exit, latencyMs });
    if (d.lead && !d.sandbox) await syncLead(d, hook.trace.changed);
    return { text, exit: hook.exit, collected: flat(hook.trace.changed), trace: { ...base, deterministic: true, intent: fast.intent, commercial: hook.trace, entry: ENTRY_LABEL[state.slots.entryType || "unknown"], latencyMs } };
  }
  if (fast) {
    const text = d.agent.handoffMessage || FIXED.human;
    const hook = await commercialTurn(d.ports, { userText: lastText, fast: fast.intent, tools: [], hadText: true, replied: true, retract: false, nodeId: d.nodeId, holdValue: false });
    const latencyMs = Date.now() - started;
    await log({ intent: fast.intent, deterministic: true, llmCalls: 0, toolCalls: 0, cacheHits: 0, tokens: base.tokens, outcome: hook.exit, latencyMs });
    if (d.lead && !d.sandbox) await syncLead(d, hook.trace.changed);
    return { text, exit: hook.exit, collected: flat(hook.trace.changed), trace: { ...base, deterministic: true, intent: fast.intent, commercial: hook.trace, entry: ENTRY_LABEL[state.slots.entryType || "unknown"], latencyMs } };
  }
  // on the lane, an answer to what was asked (the kind of entry, the city, the course) moves straight to the next thing the consultant needs
  if (state.slots.fastLane && d.input !== null && wrote && !media.length && !state.slots.enrolledStudent && !asksSomething(lastText) && !asksForTime(lastText) && !saysNoInterest(lastText) && !named) {
    return laneStep(String(state.slots.fastLane), null);
  }
  // "sim", "ok", "pode" to the request of the name and the CPF: the same question is not asked again; the person is told how to send it
  if (d.input !== null && wrote && !media.length && /nome completo e cpf|falta so o seu (cpf|nome completo)/.test(plainText(lastBot)) && /^(sim|s|ok|okay|pode|pode sim|claro|blz|beleza|ta|ta bom|certo|tudo bem)[ .!]*$/.test(plainText(lastText).trim())) {
    return answered("Pode enviar por aqui mesmo, quando quiser: o nome completo e, em seguida, o CPF.", null, "other", { stay: true });
  }
  // "vou pensar": one gentle question about what may still be unclear; said again (or "não, é só isso"), the decision is respected
  const thinkAnswered = !!state.slots.thinkAsked && /ficou alguma duvida sobre o curso, o formato ou o processo/.test(plainText(lastBot)) && /^(nao|n|nada|so isso|e so isso|tudo certo|ta tudo certo|nenhuma|sem duvidas?|nao,? obrigad[oa]|por enquanto nao)\b/.test(plainText(lastText).trim());
  if (d.input !== null && wrote && !state.slots.enrolledStudent && (asksForTime(lastText) || thinkAnswered) && !saysNoInterest(lastText)) {
    // (the first time goes through the model, which keeps the reason and the day the person gave: see thinkProbe below)
    if (state.slots.thinkAsked) return answered(THINK_BYE, null, "follow_up", { intent: "follow_up", followUp: { reason: (state as any).followUpReason || "pediu um tempo para pensar", at: null } });
  }

  // a student who needs the tutoring or the secretary: the team of the polo takes it, without a sales talk (and without a model)
  const teamAnswer = d.input !== null && /tutoria/.test(plainText(lastBot)) && /secretaria/.test(plainText(lastBot)) ? (/^(e |a |da |com a |pra |para a )?tutoria\b/.test(plainText(lastText)) ? "tutoring" : /^(e |a |da |com a |pra |para a )?secretaria\b/.test(plainText(lastText)) ? "secretary" : null) : null;
  const support = d.input === null ? null : supportIntent(lastText, !!state.slots.enrolledStudent) || (teamAnswer as "tutoring" | "secretary" | null);
  if (support) {
    const hook = await commercialTurn(d.ports, { userText: lastText, fast: support, tools: [], hadText: true, replied: true, retract: false, nodeId: d.nodeId, hasPolo: !!d.lead?.poloId });
    const text = hook.exit ? fixedText(d, support as "tutoring" | "secretary") : FIXED.askCity;
    const latencyMs = Date.now() - started;
    await log({ intent: support, deterministic: true, llmCalls: 0, toolCalls: 0, cacheHits: 0, tokens: base.tokens, outcome: hook.exit, latencyMs });
    if (d.lead && !d.sandbox) await syncLead(d, hook.trace.changed);
    return { text, exit: hook.exit, ...(hook.why ? { why: hook.why } : {}), collected: flat(hook.trace.changed), trace: { ...base, deterministic: true, intent: support, commercial: hook.trace, entry: ENTRY_LABEL[state.slots.entryType || "unknown"], latencyMs } };
  }

  // the grade asked for: the system finds it and sends the PDF itself (a model that only says it will send, and never calls the tool, leaves the person without the file)
  const gradeAsk = d.input === null || d.sandbox || !d.ticket || !wrote ? null : gradeRequest(lastText);
  if (gradeAsk) {
    const ctx: AcademicCtx = { ticket: d.ticket, dryRun: false, slots: { ...state.slots }, patch: {}, cacheHits: 0, agentId: d.agent.id };
    try {
      const named2 = gradeAsk.course ? await findCourse({ courseName: gradeAsk.course }) : null;
      const course = named2 || (ctx.slots.courseId || ctx.slots.courseName ? await findCourse({ courseId: ctx.slots.courseId, courseName: ctx.slots.courseName }) : null);
      const again = /\b(de novo|novamente|outra vez|reenvia|reenviar)\b/i.test(lastText);
      if (course && !(ctx.slots.gradeSent && Number(ctx.slots.courseId) === course.id && !again)) {
        const sent = await sendGradeFor(course, ctx);
        if (sent.sent) {
          let text = sent.text || "Qualquer dúvida sobre o estágio ou a rotina do curso, é só me falar.";
          let patchOut: Record<string, any> = { ...ctx.patch, courseId: course.id, courseName: course.name, gradeAsked: true, courseExplained: true, internshipExplained: true, tutoringExplained: true };
          const probe = { ...state.slots, ...patchOut };
          // the full name and the CPF for the scholarship (same rule as after any answer)
          if (needsBolsaData(probe)) {
            text = `${text}\n\n${bolsaRequestFor({ name: !probe.fullName, cpf: !probe.cpfGiven }, scriptTexts(d).bolsa)}`.trim();
            patchOut = { ...patchOut, bolsaDataAsked: Number(probe.bolsaDataAsked || 0) + 1 };
          } else if (!probe.enrolledStudent) {
            // the conversation never stops at the grade: the next thing the process needs, or the doubts of the person
            text = `${text}\n\n${nextQuestionOf(probe, ask, stageNeeds, scriptTexts(d)) || scriptTexts(d).doubts || DOUBTS_QUESTION}`.trim();
          }
          const hook = await commercialTurn(d.ports, { userText: lastText, intent: "curriculum", patch: patchOut, tools: ["buscar_grade", "enviar_material"], hadText: true, replied: true, nodeId: d.nodeId, hasPolo: !!d.lead?.poloId, endsWithQuestion: /\?[\s"”')]*$/.test(text) });
          const latencyMs = Date.now() - started;
          await log({ intent: "curriculum", deterministic: true, llmCalls: 0, toolCalls: 2, cacheHits: 0, tokens: base.tokens, outcome: hook.exit, latencyMs });
          if (d.lead) await syncLead(d, hook.trace.changed);
          return { text, exit: hook.exit, ...(hook.why ? { why: hook.why } : {}), collected: flat(hook.trace.changed), trace: { ...base, deterministic: true, intent: "curriculum", commercial: hook.trace, entry: ENTRY_LABEL[state.slots.entryType || "unknown"], latencyMs } };
        }
      }
    } catch (err) {
      // the model answers as before when the system could not send it
    }
  }

  // "É 100% EAD?", "tem aula presencial?": the system explains the format of the course from its rule, in the words of the team (never "vou confirmar")
  if (d.input !== null && wrote && !media.length && modalityQuestion(lastText) && !state.slots.enrolledStudent) {
    const named3 = courseMention(lastText);
    const sameCourse = !named3 || plainText(String(state.slots.courseName || "")).includes(plainText(named3));
    // the explanation was the last thing said: the answer comes short, from the same rule, never the whole text again
    if (sameCourse && modalityExplained(state.slots) && /ate aqui voce compreendeu|ficou claro como funciona|mesmas mudancas do mec/.test(plainText(lastBot))) {
      const short = await shortModality(d, state.slots.courseId, state.slots.courseName);
      if (short) return answered(short, null, "course_modality", { intent: "course_modality", endsWithQuestion: true });
    } else {
      const explained = await explainModality(d, named3 ? null : state.slots.courseId, named3 || state.slots.courseName);
      if (explained) return answered(explained.text, null, "course_modality", { intent: "course_modality", patch: explained.patch, endsWithQuestion: true });
    }
  }

  // an FAQ with a ready answer (the team's or one the agent learned) needs no model
  if (d.input !== null && d.stage.useKnowledge && wrote) {
    const faq = await matchFaq(d.agent.id, lastText);
    if (faq) return answered(faq.content, null, "other", {});
  }

  // the day's limit was reached: the model is not called, a person takes over
  if (d.capped) return answered(d.agent.handoffMessage || FIXED.human, "limit", "other", {}, "limit_tokens");

  // 2) the model, once
  const result = await respond(d.agent, {
    resume: d.resume || null,
    ticket: d.ticket, history: d.history, summary: state.summary, collected: null, sandbox: d.sandbox, stage: d.stage, flowId: d.flowId, nodeId: d.nodeId,
    commercial: { slots: mirror(state) }, topics: topicsOf(lastText), leadId: state.leadId || null, stepsDone: d.stepsDone, stepsHeld: d.stepsHeld
  });
  const stepsDone = result.stepsDone || d.stepsDone || [];
  const stepsPending = pendingSteps(d.stage, stepsDone).length > 0;
  const turn = result.turn || {};
  const intent = d.input === null ? null : String(turn.intent || "other");
  const unknownQuestion = turn.pergunta_sem_resposta ? String(turn.pergunta_sem_resposta) : intent === "unknown" ? lastText : null;

  // 3) what the model understood goes through the rules
  let text = result.text;
  // the grade went with its own text under the PDF: the agent does not announce it
  if (result.tools.includes("enviar_material")) text = stripGradeAnnouncement(text);
  // after the grade (or once the lead is qualified) the consultant needs the full name and the CPF to simulate the scholarship: the system asks, once the
  // answer of the model has no question of its own (or after a few answers anyway)
  let patchOut: Record<string, any> = { ...(result.academicPatch || {}) };
  // the kind of entry said in the person's words ("nunca fiz faculdade", "primeira") is kept even when the model did not register it; it goes
  // through the rules like any other finding, so the flow sees it too (the transcript step of a transfer)
  const said = d.input !== null && wrote && (!state.slots.entryType || state.slots.entryType === "unknown") && !turn.tipo_ingresso ? entryAnswer(lastText, lastBot) : null;
  if (said && !patchOut.entryType) patchOut.entryType = said;
  // the city said as the answer to "Você reside em qual cidade?" is kept even when no polo serves it (the consultant sees it; the question is not repeated)
  if (d.input !== null && wrote && !state.slots.city && !state.slots.poloId && !patchOut.city && !heardNow.city && /reside em qual cidade|qual (e )?a sua cidade/.test(plainText(lastBot)) && !asksSomething(lastText)) {
    const saidCity = cityCandidateOf(lastText, false) || (lastText.trim().split(/\s+/).length <= 4 ? lastText.trim().replace(/^(moro|sou|to|estou|aqui|resido)\s+(em|de|no|na|e)\s+/i, "").replace(/[.,!]+$/, "") : null);
    if (saidCity && saidCity.length >= 3 && !/^(sim|nao|ok|oi|ola)$/i.test(plainText(saidCity))) patchOut.city = saidCity.replace(/\b([a-zà-ú])/g, m => m.toUpperCase()).slice(0, 60);
  }
  // (another course named in this message: the steps start again for it; a course named ends the choosing)
  if (patchOut.courseId || patchOut.courseName) patchOut = { ...patchOut, courseChoosing: false };
  // (the course named in the words of the person counts too, as the rules will see it)
  const heard = d.input !== null && wrote ? await detectFromText(lastText).catch(() => ({} as Record<string, any>)) : {};
  if (heard.courseName && !heard.courseWished && (state.slots.courseId || state.slots.courseName) && priorStudy(lastText)) { delete heard.courseName; delete heard.courseId; }
  let probe = afterCourseChange(state.slots, { ...(heard.courseId ? { courseId: heard.courseId, courseName: heard.courseName } : {}), ...(heard.city ? { city: heard.city } : {}), ...(heard.poloId ? { poloId: heard.poloId } : {}), ...patchOut });
  const comesWithStudies = probe.entryType === "transfer" || probe.entryType === "second_degree";
  // The person asked something, named another course, or the model did not know: this message is the answer and nothing else. What the
  // script still owes (the reuse of subjects, the format, the grade, the tutoring) waits for the next message, one step at a time.
  const switched = !!heard.courseName && !!(state.slots.courseId || state.slots.courseName) && !sameCourseName(String(heard.courseName), String(state.slots.courseName || ""));
  const answerOnly = d.input !== null && wrote && (asksSomething(lastText) || switched || intent === "unknown" || intent === "objection");
  // the model said a course is not offered and the catalogue has it (the person named it): the catalogue is right
  if (heard.courseName && /\bn[aã]o (est[aá] entre|oferec|ofert|temos|dispomos|disponibiliz|faz parte|consta)/i.test(String(text || "")) && foldCourse(String(text || "")).includes(coreOf(String(heard.courseName)))) {
    text = `Temos sim o curso de *${courseLabel(String(heard.courseName))}*.\n\nQuer que eu te explique como ele funciona?`;
  }
  // who comes from another course or already has a degree hears, once, that the subjects may be reused by the curricular analysis
  if (d.input !== null && !answerOnly && comesWithStudies && !probe.reuseExplained && !probe.enrolledStudent && (probe.courseId || probe.courseName)) {
    if (!reuseAlreadySaid(text) && !reuseAlreadySaid(lastBot)) text = `${withoutClosingQuestion(String(text || "").trim())}\n\n${REUSE_TEXT}`.trim();
    patchOut = { ...patchOut, reuseExplained: true };
    probe = { ...probe, reuseExplained: true };
  }
  // the format and the changes of the MEC come before the grade and the data for the scholarship: a first degree hears them in the presentation
  // of the course (presentCourse, below); a transfer or a second degree hears them here, from the rule of the course
  let formatNow = false;
  if (d.input !== null && !answerOnly && comesWithStudies && !probe.enrolledStudent && !probe.courseChoosing && (probe.courseId || probe.courseName) && (probe.city || probe.poloId) && !modalityExplained(probe) && !result.tools.includes("buscar_regra_modalidade")) {
    const explained = await explainModality(d, probe.courseId, probe.courseName);
    if (explained) {
      text = `${withoutClosingQuestion(String(text || "").trim())}\n\n${explained.text}`.trim();
      patchOut = { ...patchOut, ...explained.patch };
      probe = { ...probe, ...explained.patch };
      formatNow = true;
    } else {
      // no rule registered for this course: the process does not wait for it forever
      patchOut = { ...patchOut, formatTried: true };
      probe = { ...probe, formatTried: true };
    }
  }
  // "não tenho mais interesse", "vou pensar": read in the words of the person, whatever the model registered
  const intentOut = d.input !== null && wrote && saysNoInterest(lastText) ? "no_interest" : d.input !== null && wrote && asksForTime(lastText) && intent !== "no_interest" ? "follow_up" : intent;
  // nothing is asked on top of a doubt of the person, nor of who asked for time or lost the interest
  // "vou pensar" for the first time: what the person said (the reason, the day) is kept, and one gentle question is asked before letting go
  const thinkProbe = d.input !== null && wrote && intentOut === "follow_up" && !state.slots.thinkAsked && !state.slots.enrolledStudent;
  const quiet = asksSomething(lastText) || ["follow_up", "no_interest", "objection", "unknown"].includes(String(intentOut));
  const bolsaDue = d.input !== null && !formatNow && !quiet && needsBolsaData(probe) && (!/\?[\s"”')]*$/.test(String(text || "").trim()) || Number(probe.qualifiedReplies || 0) >= (d.ports.qualifyAfter || 2) + 1);
  // The grade goes to every person who has a course, even if nobody asked for it and the model did not call the tool: it is part of the process.
  // (Not to someone who is already a student; once per course, the slot is cleared when the course changes.)
  let toolsOut = result.tools;
  const courseNow = patchOut.courseId || state.slots.courseId || patchOut.courseName || state.slots.courseName;
  // (in the order of the team: after the format was explained; a transfer or a second degree gets it at once)
  const entryNowOut = patchOut.entryType || state.slots.entryType;
  const formatFirst = formatNow || probe.courseChoosing === true || (!modalityExplained(probe) && !probe.formatTried);
  if (d.input !== null && wrote && !answerOnly && courseNow && !formatFirst && !(patchOut.gradeSent ?? state.slots.gradeSent) && !state.slots.enrolledStudent && !result.tools.includes("enviar_material") && !result.exit) {
    try {
      const course = await findCourse({ courseId: patchOut.courseId || state.slots.courseId, courseName: patchOut.courseName || state.slots.courseName });
      if (course) {
        const live = !d.sandbox && !!d.ticket;
        const mk = (dryRun: boolean): AcademicCtx => ({ ticket: d.ticket, dryRun, slots: { ...state.slots, ...patchOut, courseId: course.id }, patch: {}, cacheHits: 0, agentId: d.agent.id });
        // checked now (the file exists?), sent after the answer: the person reads the presentation and the answer first, then receives the file
        const ctx = mk(true);
        const g = await sendGradeFor(course, ctx);
        if (live && g.simulated) {
          const ticket = d.ticket!;
          const leadId = d.lead?.id;
          setTimeout(async () => {
            // the person may have been handed to the team meanwhile: then nothing is sent by the AI
            const fresh = await Ticket.findByPk(ticket.id, { attributes: ["id", "aiActive", "userId", "status"] }).catch(() => null);
            if (fresh && (fresh.aiActive === false || fresh.userId || fresh.status === "closed")) return;
            sendGradeFor(course, mk(false)).catch(async () => {
              if (leadId) await addActivity(leadId, null, "system", `Não consegui enviar a grade do curso ${course.name}. Envie manualmente.`).catch(() => undefined);
            });
          }, 3500).unref?.();
        }
        if (g.sent || g.simulated) {
          patchOut = { ...patchOut, ...ctx.patch, courseId: course.id, courseName: course.name, gradeAsked: true, gradeSent: true, courseExplained: true, internshipExplained: true, tutoringExplained: true };
          toolsOut = [...result.tools, "buscar_grade", "enviar_material"];
          if ((g.sent || (live && g.simulated)) && g.text && g.text.length <= 800 && !/est[aá]gio/i.test(text)) text = `${String(text || "").trim()}\n\n${g.text}`.trim();
        } else if (g.missing && d.lead && !d.sandbox) {
          await addActivity(d.lead.id, null, "system", `A grade do curso ${course.name} não está cadastrada: o agente não pôde enviá-la. Envie manualmente e cadastre a grade em Grades.`).catch(() => undefined);
        }
      }
    } catch (err) {
      // the answer goes without the file; the person can ask for it and the team sees it in the health of the agent
    }
  }
  // the full name and the CPF are asked after all that, never in the message that carries the grade
  if (bolsaDue && !patchOut.gradeSent && !probe.tutoringExplained && !/tutoria/i.test(String(text || ""))) {
    // the tutoring and the doubts come first (the grade usually carries them; here there was none)
    text = `${withoutClosingQuestion(String(text || "").trim())}\n\n${TUTORING_PITCH}\n\n${BOLSA_OFFER}`.trim();
    patchOut = { ...patchOut, tutoringExplained: true };
  } else if (bolsaDue && !patchOut.gradeSent) {
    text = `${String(text || "").trim()}\n\n${bolsaRequestFor({ name: !probe.fullName, cpf: !probe.cpfGiven }, scriptTexts(d).bolsa)}`.trim();
    patchOut = { ...patchOut, bolsaDataAsked: Number(probe.bolsaDataAsked || 0) + 1 };
  }
  // one question per message, whatever the model wrote
  text = oneQuestion(String(text || ""));
  const hook = await commercialTurn(d.ports, {
    userText: lastText, intent: intentOut, patch: thinkProbe ? { ...patchOut, thinkAsked: true } : patchOut, tools: toolsOut, hadText: !!text, replied: d.input !== null,
    ...(thinkProbe ? { stay: true } : {}),
    followUp: intent === "follow_up" ? { reason: turn.motivo_retorno || turn.duvida_principal || null, at: turn.retorno_em || null } : null,
    unknownQuestion, objection: turn.objecao || (intent === "objection" ? lastText : null), question: turn.duvida_principal || null, topics: result.topics,
    firstContactSent: d.input === null && !!text, nodeId: d.nodeId, retract: d.input !== null && retractsBuying(lastText), hasPolo: !!d.lead?.poloId,
    endsWithQuestion: /\?[\s"”')]*$/.test(String(text || "").trim()), stepsPending
  });

  if (thinkProbe && !hook.exit) text = THINK_PROBE;
  // what the person reads is also decided by the rules; what the model wrote is checked against what the tools and the base returned
  const guard = unsafeAnswer(text, `${result.evidence}\n${lastText}`);
  const moneyLike = guard.unsafe && (guard.kind === "price" || guard.kind === "percent" || guard.kind === "free");
  // a qualified lead keeps the answer to the last question; the handover message follows it (the flow says it)
  if (hook.exit === "human" && hook.why !== "qualified") text = d.agent.handoffMessage || FIXED.human;
  else if (hook.exit === "tutoria" || hook.exit === "secretaria") text = hook.exit === "secretaria" ? fixedText(d, "secretary") : fixedText(d, "tutoring");
  else if (hook.ask === "city") text = FIXED.askCity;
  else if (hook.exit === "proposta" && !moneyLike && state.slots.valueHeld && text) {
    // the course was presented after the price was asked: the answer to the last doubt stays, the handover follows it
    text = `${withoutClosingQuestion(String(text).trim())}\n\n${scriptTexts(d).handoff || FIXED.toProposal}`.trim();
  } else if (hook.exit === "proposta" || moneyLike) {
    // a price was asked (the model did not notice) or the answer carries a value: the proposal is for a person
    text = fixedText(d, "proposal");
    if (hook.exit !== "proposta") {
      const again = await commercialTurn(d.ports, { userText: lastText, fast: "price", tools: [], hadText: true, replied: true, nodeId: d.nodeId, holdValue: false });
      hook.exit = again.exit;
      hook.trace = { ...hook.trace, ...again.trace, actions: [...hook.trace.actions, ...again.trace.actions] };
    }
  } else if (hook.exit === "off" && !text) text = fixedText(d, "unknown");
  // nothing confirmed in the base: never a guess; the next question of the process follows (below)
  else if (hook.unknownHeld && (!hook.exit || hook.why === "qualified")) text = fixedText(d, "unknownHeld");
  else if (guard.unsafe) {
    // a promise or a fact that no tool or approved text backs: the agent says it will confirm, and the question is kept for the team
    text = fixedText(d, "unknown");
    if (d.ticket && !d.sandbox && d.agent.learnFromTeam !== false) await captureUnknown(d.agent, d.ticket, unknownQuestion || lastText, d.contactName || undefined).catch(() => undefined);
  }
  if (guard.unsafe) await d.ports.event("agent_guard", { kind: guard.kind, token: guard.token || null }, false);
  // the course (or the polo) found in this turn is not offered there: said plainly, whatever the model wrote, and the consultant takes over
  if (d.input !== null && (!hook.exit || hook.exit === "done" || hook.why === "qualified")) {
    const stop = await poloOfferStop(d, state.slots);
    if (stop) {
      text = stop;
      hook.exit = "human";
      hook.why = "polo_offer";
    }
  }
  // no reason from the rules to leave: the stage ends by itself when what it asks for is known, or by the exit the model chose
  if (!hook.exit) {
    if (result.exit) hook.exit = result.exit;
    else if (stageFieldsDone(d.stage.fields, state.slots) && !stepsPending) hook.exit = "done";
  }
  // a qualified lead goes to the consultant now: the answer does not end asking something nobody will read
  if (hook.exit === "human" && hook.why === "qualified") text = withoutClosingQuestion(text);
  // a semipresencial course is never handed over before the format and the rule of the MEC were explained: once course, city and kind of entry
  // are known and the lead is due for the consultant, the system explains it itself (from the rule registered for the course), so the process does not depend on the model calling the tool
  // (when the lead would go to the consultant now, if not for this: earlier it would only interrupt the conversation)
  const dueForConsultant = readyForConsultantOf({ ...state.slots, modalityExplained: true }, Number(state.slots.qualifiedReplies || 0), d.ports.qualifyAfter, d.ports.config ? d.ports.config.qualifyRequires : undefined);
  if (!hook.exit && d.input !== null && dueForConsultant && !state.slots.enrolledStudent && needsModalityExplanation(state.slots) && !modalityExplained(state.slots)) {
    try {
      const ctx: AcademicCtx = { ticket: d.ticket, dryRun: d.sandbox || !d.ticket, slots: { ...state.slots }, patch: {}, cacheHits: 0, agentId: d.agent.id };
      const view = await runAcademicTool("buscar_regra_modalidade", { courseId: state.slots.courseId, courseName: state.slots.courseName }, ctx);
      const explanation = modalityTextOf(String(state.slots.courseName || "o curso"), view);
      if (explanation) {
        // the answer already ends asking something: the explanation goes before that question, which stays alone at the end
        const parts = String(text || "").trim().split(/\n{2,}/).filter(Boolean);
        const last = parts[parts.length - 1] || "";
        if (parts.length && /\?[\s"”')]*$/.test(last)) {
          const body = explanation.replace(/\n\nFicou claro como funciona\?$/, "");
          text = [...parts.slice(0, -1), body, last].join("\n\n");
        } else text = `${String(text || "").trim()}\n\n${explanation}`.trim();
        state.slots.modalityExplained = true;
        if (state.slots.mecImpacted) state.slots.mecExplained = true;
        await d.ports.event("modality_explained", { course: state.slots.courseName || null }, true).catch(() => undefined);
      }
    } catch (err) {
      // without the rule the model still explains it (buscar_regra_modalidade); the handover keeps waiting for it
    }
  }
  // the answer that completes course, city and first degree: the team presents the course (bridge, duration, format) instead of the model
  if (!thinkProbe && (!hook.exit || hook.exit === "done") && d.input !== null && !state.slots.enrolledStudent && !state.slots.courseExplained && !modalityExplained(state.slots) && !nextQuestionOf(state.slots, d.ports.config ? d.ports.config.ask : {}, undefined, scriptTexts(d))) {
    const shown = await presentCourse(d, state.slots);
    if (shown) {
      text = shown.text;
      Object.assign(state.slots, shown.patch);
      await d.ports.save().catch(() => undefined);
    }
  }
  // the stage goes on and the answer asks nothing: the system asks the next thing the stage needs (course, city, kind of entry), once
  if (!hook.exit && d.input !== null && text && !/\?/.test(text) && !state.slots.enrolledStudent) {
    const next = nextQuestionOf(state.slots, d.ports.config ? d.ports.config.ask : {}, stageNeeds, scriptTexts(d));
    if (next) text = `${String(text).trim()}\n\n${next}`;
  }
  if ((hook.exit === "off" || hook.unknownHeld) && d.ticket && !d.sandbox && d.agent.learnFromTeam !== false && unknownQuestion) {
    await captureUnknown(d.agent, d.ticket, unknownQuestion, d.contactName || undefined).catch(() => undefined);
  }
  if (d.lead && !d.sandbox) await syncLead(d, hook.trace.changed);

  const latencyMs = Date.now() - started;
  await log({ intent, deterministic: false, llmCalls: result.rounds, toolCalls: result.tools.length, cacheHits: result.cacheHits, tokens: result.tokens, outcome: hook.exit, latencyMs });
  return {
    text,
    // an answer to a question: two bubbles and the question, never the five of a presentation
    ...(answerOnly ? { blocks: 3 } : {}),
    exit: hook.exit,
    ...(hook.exit === "human" && Number(state.slots.unknownStreak || 0) >= 3 ? { why: "loop" } : hook.why ? { why: hook.why } : {}),
    collected: flat(hook.trace.changed),
    stepsDone,
    trace: {
      ...base, userText: lastText, deterministic: false, intent, tools: result.toolLog, knowledge: result.sources, commercial: hook.trace, entry: ENTRY_LABEL[state.slots.entryType || "unknown"],
      llmCalls: result.rounds, cacheHits: result.cacheHits, tokens: result.tokens, latencyMs
    }
  };
};

// The presentation of the course for a first degree, as the team does it: the bridge, the duration and the format, ending "Até aqui você compreendeu?".
// A transfer or a second degree goes to the transcript first (the stages of the flow), so it is not presented here.
// The answer to the price (or to "quero me matricular") before the consultant: values come from the consultant; then the next thing the
// process needs, in the order of the team: what is missing (course, kind of entry, city), the format and the MEC, the data for the
// scholarship. Never a value; one question at the end.
const valueReply = async (d: TurnDeps, slots: Record<string, any>, ask: any, stageNeeds: any, intent: string = "price"): Promise<{ text: string; patch: Record<string, any>; tools: string[] }> => {
  const texts = scriptTexts(d);
  let patch: Record<string, any> = {};
  const tools: string[] = [];
  const short = intent === "enrollment" ? "Que bom! Quem conduz a sua matrícula e simula a bolsa é o consultor do seu polo." : VALUE_BRIDGE_SHORT;
  const next = nextQuestionOf(slots, ask, undefined, texts);
  if (next) return { text: `${short}\n\nAntes de encaminhar, preciso de algumas informações para ele te atender certo. ${next}`, patch, tools };
  if (!modalityExplained(slots) && !slots.formatTried && (slots.courseId || slots.courseName)) {
    let duration: string | null = null;
    try {
      const ctx: AcademicCtx = { ticket: d.ticket, dryRun: true, slots: { ...slots }, patch: {}, cacheHits: 0, agentId: d.agent.id };
      const view = await runAcademicTool("buscar_curso", { courseId: slots.courseId || undefined, courseName: slots.courseName || undefined }, ctx);
      if (view && view.nome) { duration = durationLine(courseLabel(String(view.nome)), view.duracaoSemestres); patch = { ...patch, ...ctx.patch }; tools.push("buscar_curso"); }
    } catch (err) {
      // without the duration the format still goes
    }
    const explained = await explainModality(d, slots.courseId, slots.courseName);
    if (explained) {
      tools.push("buscar_regra_modalidade");
      return { text: [intent === "enrollment" ? ENROLL_BRIDGE : VALUE_BRIDGE, duration, duration ? explained.text.replace(/^Sobre o curso de \*[^*]+\*:\n\n/, "") : explained.text].filter(Boolean).join("\n\n"), patch: { ...patch, ...explained.patch, courseExplained: true }, tools };
    }
    patch = { ...patch, formatTried: true, courseExplained: true };
  }
  const probe = { ...slots, ...patch };
  if (!probe.tutoringExplained) return { text: `${short}\n\n${TUTORING_PITCH}\n\n${texts.doubts || DOUBTS_QUESTION}`, patch: { ...patch, tutoringExplained: true, courseExplained: true }, tools };
  if (needsBolsaData(probe)) return { text: `${short}\n\n${bolsaRequestFor({ name: !probe.fullName, cpf: !probe.cpfGiven }, texts.bolsa)}`, patch: { ...patch, bolsaDataAsked: Number(probe.bolsaDataAsked || 0) + 1 }, tools };
  return { text: `${short}\n\n${texts.doubts || DOUBTS_QUESTION}`, patch, tools };
};

const presentCourse = async (d: TurnDeps, slots: Record<string, any>): Promise<{ text: string; patch: Record<string, any> } | null> => {
  if (slots.entryType !== "first_degree" || !(slots.courseId || slots.courseName) || !(slots.city || slots.poloId)) return null;
  const explained = await explainModality(d, slots.courseId, slots.courseName);
  if (!explained) return null;
  let duration: string | null = null;
  try {
    const ctx: AcademicCtx = { ticket: d.ticket, dryRun: true, slots: { ...slots }, patch: {}, cacheHits: 0, agentId: d.agent.id };
    const view = await runAcademicTool("buscar_curso", { courseId: slots.courseId || undefined, courseName: slots.courseName || undefined }, ctx);
    if (view && view.nome) duration = durationLine(courseLabel(String(view.nome)), view.duracaoSemestres);
    explained.patch = { ...ctx.patch, ...explained.patch };
  } catch (err) {
    // without the duration the format still goes
  }
  return { text: [explained.patch.mecExplained ? PRESENT_BRIDGE : PRESENT_BRIDGE_PLAIN, duration, duration ? explained.text.replace(/^Sobre o curso de \*[^*]+\*:\n\n/, "") : explained.text].filter(Boolean).join("\n\n"), patch: explained.patch };
};

// the explanation of the format of a course, from its rule (buscar_regra_modalidade), with what it marks as done; null when the course is unknown
const explainModality = async (d: TurnDeps, courseId: any, courseName: any): Promise<{ text: string; patch: Record<string, any> } | null> => {
  if (!courseId && !courseName) return null;
  try {
    const ctx: AcademicCtx = { ticket: d.ticket, dryRun: d.sandbox || !d.ticket, slots: { ...d.ports.state.slots }, patch: {}, cacheHits: 0, agentId: d.agent.id };
    const view = await runAcademicTool("buscar_regra_modalidade", { courseId: courseId || undefined, courseName: courseName || undefined }, ctx);
    if (!view || view.erro || !view.explicacao) return null;
    const name = courseLabel(String(ctx.patch.courseName || courseName || "o curso"));
    let text = modalityTextOf(name, view);
    if (!text) return null;
    // the same explanation was just given for another course of the same area: said in one line, not sent all over again
    const mark = plainText(text.split(name).join("")).replace(/[^a-z0-9]/g, "").slice(0, 400);
    if (d.ports.state.slots.formatMark && d.ports.state.slots.formatMark === mark && d.ports.state.slots.formatMarkCourse && d.ports.state.slots.formatMarkCourse !== name) text = `O curso de *${name}* segue o mesmo formato e as mesmas mudanças do MEC que acabei de te explicar.\n\nAté aqui você compreendeu?`;
    else if (!text.includes(name)) text = `Sobre o curso de *${name}*:\n\n${text}`;
    ctx.patch.formatMark = mark;
    ctx.patch.formatMarkCourse = name;
    await d.ports.event("modality_explained", { course: name }, true).catch(() => undefined);
    return { text, patch: { ...ctx.patch, modalityExplained: true, courseExplained: true, ...(view.mecImpactado ? { mecExplained: true } : {}) } };
  } catch (err) {
    return null;
  }
};

// the format in one or two lines, for the question asked right after the explanation (null: the model answers from what was already said)
const shortModality = async (d: TurnDeps, courseId: any, courseName: any): Promise<string | null> => {
  if (!courseId && !courseName) return null;
  try {
    const ctx: AcademicCtx = { ticket: d.ticket, dryRun: d.sandbox || !d.ticket, slots: { ...d.ports.state.slots }, patch: {}, cacheHits: 0, agentId: d.agent.id };
    const view = await runAcademicTool("buscar_regra_modalidade", { courseId: courseId || undefined, courseName: courseName || undefined }, ctx);
    if (!view || view.erro) return null;
    return modalityShortOf(courseLabel(String(ctx.patch.courseName || courseName || "o curso")), view);
  } catch (err) {
    return null;
  }
};

// what the conversation found out goes to the CRM fields that exist (only into empty fields: a person's data is not overwritten)
const syncLead = async (d: TurnDeps, changed: Record<string, [any, any]>): Promise<void> => {
  if (!d.ticket || !Object.keys(changed).length) return;
  const s = d.ports.state.slots;
  const c: Record<string, string> = {};
  if (changed.leadName && s.leadName) c.nome = String(s.leadName);
  if (changed.email && s.email) c.email = String(s.email);
  if (changed.city && s.city) c.cidade = String(s.city);
  if (changed.state && s.state) c.estado = String(s.state);
  if (changed.shift && s.shift) c.turno = String(s.shift);
  if (changed.decisionTimeline && s.decisionTimeline) c.prazo_decisao = String(s.decisionTimeline);
  if (changed.motivation && s.motivation) c.motivacao = String(s.motivation);
  if (changed.financing && s.financing) c.financiamento = String(s.financing);
  if (changed.courseName && s.courseName) c.curso = String(s.courseName);
  if (changed.courseModality && s.courseModality) c.modalidade = String(s.courseModality);
  if (changed.entryType && s.entryType === "transfer") c.forma_ingresso = "Transferência externa";
  if (changed.entryType && s.entryType === "second_degree") c.forma_ingresso = "Portador de diploma (2ª graduação)";
  if (changed.semesterEntry && s.semesterEntry) c.semestre_transferencia = String(s.semesterEntry);
  if (Object.keys(c).length) await applyToLead(d.ticket, { ...(d.ticket.aiSlots || {}), ...c }, { allowCourseChange: !!changed.courseName });
  // the polo the tools found (or the city pointed to) belongs to the lead, so the handoff goes to that polo's commercial team
  if (s.poloId && d.lead && !d.lead.poloId) {
    await Lead.update({ poloId: Number(s.poloId) }, { where: { id: d.lead.id, poloId: null as any } }).catch(() => undefined);
    // and the conversation moves to that polo's commercial queue, with a consultant of the polo as owner
    const polo = await Polo.findByPk(Number(s.poloId));
    if (polo) {
      const { assignToPolo } = await import("./Router");
      await assignToPolo(d.ticket, await Lead.findByPk(d.lead.id), polo);
    }
  }
};

// The agent always presents itself in the first answer of a conversation, whatever the person wrote (a question, a price, a course): the opening
// that answers a greeting already does it; every other first answer gets the presentation in front.
export const commercialAiTurn = async (d: TurnDeps): Promise<CommercialTurnResult> => {
  const slots = d.ports.state.slots;
  const first = d.input !== null && !d.turns && !slots.lastOutboundAt;
  const out = await commercialAiTurnInner(d);
  if (first && out.text && out.text.trim() && !alreadyIntroduces(out.text)) {
    const name = personName(String(slots.fullName || slots.leadName || d.contactName || "").trim().split(/\s+/)[0] || "");
    out.text = `${introText(d.agent.persona, name)}\n\n${out.text.trim()}`;
  }
  return out;
};
