// The actions an agent may take besides answering: "só acompanha" (writes a note for the team, never talks to the lead), marking a call or
// a visit as a CRM task, and ending the attendance by itself. Everything runs on the compiled code with in-memory dependencies: no database,
// no WhatsApp, no paid AI call (the provider is a fake that answers what each test queues).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const options = require('../dist/services/AiServices/AgentOptions');

function isolated(relative, mocks) {
  const filename = path.resolve(__dirname, '../dist', relative);
  const instance = new Module(filename, module);
  const realRequire = Module.createRequire(filename);
  instance.require = id => Object.hasOwn(mocks, id) ? mocks[id] : realRequire(id);
  instance._compile(fs.readFileSync(filename, 'utf8'), filename);
  return instance.exports;
}

// ------------------------------------------------------------------ options of the agent

test('mode: an agent answers unless the administrator chose "só acompanha"', () => {
  assert.equal(options.agentModeOf(null), 'responde');
  assert.equal(options.agentModeOf({ mode: 'qualquer' }), 'responde');
  assert.equal(options.agentModeOf({ mode: 'acompanha' }), 'acompanha');
  assert.equal(options.observesOnly({ mode: 'acompanha' }), true);
  assert.equal(options.normalizeOptions({ mode: 'acompanha' }).mode, 'acompanha');
  assert.equal(options.normalizeOptions({}).mode, 'responde');
});

test('the new actions are off by default and saved explicitly', () => {
  assert.equal(options.toolEnabled({}, 'agendar_horario'), false);
  assert.equal(options.toolEnabled({}, 'encerrar_atendimento'), false);
  assert.equal(options.toolEnabled({ tools: { agendar_horario: true } }, 'agendar_horario'), true);
  const saved = options.normalizeOptions({ tools: { encerrar_atendimento: true } }).tools;
  assert.equal(saved.agendar_horario, false);
  assert.equal(saved.encerrar_atendimento, true);
  assert.equal(saved.buscar_curso, true);
});

// ------------------------------------------------------------------ booking: timezone and working hours

const booking = isolated('services/AiServices/Booking.js', {});
const week = { enabled: true, days: { 0: [], 1: [{ start: '08:00', end: '18:00' }], 2: [{ start: '08:00', end: '18:00' }], 3: [{ start: '08:00', end: '18:00' }], 4: [{ start: '08:00', end: '18:00' }], 5: [{ start: '08:00', end: '17:00' }], 6: [{ start: '09:00', end: '12:00' }] } };
// Monday 07/12/2026, 10:00 in Porto Velho (UTC-4)
const NOW = new Date('2026-12-07T14:00:00Z');

test('booking: the hour the lead gives is read in the company timezone', () => {
  const pv = booking.planBooking({ dia: '2026-12-08', hora: '14:00' }, week, NOW, 'America/Porto_Velho');
  assert.equal(pv.ok, true);
  assert.equal(pv.at.toISOString(), '2026-12-08T18:00:00.000Z');
  assert.match(pv.quando, /terça-feira, 08\/12, às 14:00/);
  const sp = booking.planBooking({ dia: '2026-12-08', hora: '14h' }, week, NOW, 'America/Sao_Paulo');
  assert.equal(sp.at.toISOString(), '2026-12-08T17:00:00.000Z');
  assert.equal(booking.planBooking({ dia: '2026-12-08', hora: '9h30' }, week, NOW, 'America/Sao_Paulo').at.toISOString(), '2026-12-08T12:30:00.000Z');
});

test('booking: outside the working hours of the settings is refused with the hours to offer', () => {
  const night = booking.planBooking({ dia: '2026-12-08', hora: '19:00' }, week, NOW, 'America/Porto_Velho');
  assert.equal(night.ok, false);
  assert.match(night.erro, /fora do horário/i);
  assert.match(night.horario_atendimento, /08:00 às 18:00/);
  const sunday = booking.planBooking({ dia: '2026-12-13', hora: '10:00' }, week, NOW, 'America/Porto_Velho');
  assert.equal(sunday.ok, false);
  assert.match(sunday.erro, /fora do horário/i);
  // Saturday morning is open in these settings, Friday 17:30 is not
  assert.equal(booking.planBooking({ dia: '2026-12-12', hora: '10:00' }, week, NOW, 'America/Porto_Velho').ok, true);
  assert.equal(booking.planBooking({ dia: '2026-12-11', hora: '17:30' }, week, NOW, 'America/Porto_Velho').ok, false);
});

test('booking: without company hours turned on, the standard week holds (no weekend, no night)', () => {
  const off = { enabled: false, days: {} };
  assert.equal(booking.planBooking({ dia: '2026-12-12', hora: '10:00' }, off, NOW, 'America/Porto_Velho').ok, false);
  assert.equal(booking.planBooking({ dia: '2026-12-09', hora: '10:00' }, off, NOW, 'America/Porto_Velho').ok, true);
});

test('booking: a vague hour, a past or too close time, a bad day and a far day are never booked', () => {
  assert.match(booking.planBooking({ dia: '2026-12-08', hora: 'de tarde' }, week, NOW, 'America/Porto_Velho').erro, /horário exato/);
  assert.match(booking.planBooking({ dia: '2026-12-07', hora: '10:15' }, week, NOW, 'America/Porto_Velho').erro, /já passou|muito perto/);
  assert.match(booking.planBooking({ dia: '2026-02-30', hora: '10:00' }, week, NOW, 'America/Porto_Velho').erro, /dia/);
  assert.match(booking.planBooking({ dia: 'amanhã', hora: '10:00' }, week, NOW, 'America/Porto_Velho').erro, /AAAA-MM-DD/);
  assert.match(booking.planBooking({ dia: '2027-02-10', hora: '10:00' }, week, NOW, 'America/Porto_Velho').erro, /30 dias/);
});

// ------------------------------------------------------------------ the tools

function toolsHarness(state = {}) {
  const created = [], closed = [];
  const lead = state.lead === undefined ? { id: 7, contactId: 20, ownerId: 5 } : state.lead;
  const mocks = {
    '../../models/Course': { findAll: async () => [] },
    '../../helpers/sqlDialect': { isPg: () => true },
    '../CrmServices/LeadCore': { addActivity: async () => {} },
    './Kb': { norm: text => text.toLowerCase() },
    '../../models/Lead': { findOne: async () => lead },
    '../../models/LeadTask': {
      findOne: async ({ where }) => created.find(t => t.leadId === where.leadId && t.automationKey === where.automationKey && !t.doneAt) || null,
      findAll: async () => created.filter(t => !t.doneAt).map(t => ({ ...t, update: async patch => { Object.assign(t, patch); closed.push(t.id); } })),
      create: async data => { const t = { id: created.length + 1, ...data }; created.push(t); return t; }
    },
    '../../helpers/BusinessTime': { getBusinessConfig: async () => week, standardWeek: () => week.days },
    '../../helpers/AppTime': { getAppTz: () => 'America/Porto_Velho', dayBounds: () => ({ start: new Date(0) }) }
  };
  for (const model of ['Polo', 'Ticket', 'AiAgent']) mocks[`../../models/${model}`] = {};
  const tools = isolated('services/AiServices/Tools.js', mocks);
  return { tools, created, closed };
}

test('tools: scheduling and ending are offered only when the administrator turns them on', () => {
  const { tools } = toolsHarness();
  const names = persona => tools.toolDefs({ persona, slots: null, functions: [{ name: 'boleto', description: 'Segunda via', flowId: 3 }] }).map(t => t.name);
  assert.equal(names({}).includes('agendar_horario'), false);
  assert.equal(names({}).includes('encerrar_atendimento'), false);
  const on = names({ tools: { agendar_horario: true, encerrar_atendimento: true } });
  assert.ok(on.includes('agendar_horario'));
  assert.ok(on.includes('encerrar_atendimento'));
  // "só acompanha": only what reads; nothing that talks, books, ends or starts a flow
  const watching = names({ mode: 'acompanha', tools: { agendar_horario: true, encerrar_atendimento: true } });
  assert.deepEqual(watching.filter(n => ['agendar_horario', 'encerrar_atendimento', 'fluxo_boleto'].includes(n)), []);
  assert.ok(watching.includes('buscar_curso'));
});

test('tools: a booking the model asks for becomes a task for the lead owner, at the hour in the company timezone', async () => {
  const { tools, created } = toolsHarness();
  const agent = { id: 1, persona: { tools: { agendar_horario: true } } };
  const ctx = { agent, ticket: { id: 10, contactId: 20 }, dryRun: false, collected: {}, userText: 'Pode ser terça às 14h' };
  const realNow = Date.now;
  Date.now = () => NOW.getTime();
  try {
    const out = await tools.runTool('agendar_horario', { tipo: 'ligacao', dia: '2026-12-08', hora: '14:00', observacao: 'quer falar sobre transferência' }, ctx);
    assert.equal(out.agendado, true);
    assert.match(out.quando, /08\/12, às 14:00/);
    assert.equal(created.length, 1);
    assert.equal(created[0].userId, 5);
    assert.equal(created[0].leadId, 7);
    assert.equal(created[0].ticketId, 10);
    assert.equal(created[0].type, 'ligar');
    assert.equal(created[0].kind, 'callback');
    assert.equal(created[0].dueAt.toISOString(), '2026-12-08T18:00:00.000Z');
    assert.match(created[0].title, /Ligação marcada pelo agente de IA/);
    // the same moment asked twice is one task
    await tools.runTool('agendar_horario', { tipo: 'ligacao', dia: '2026-12-08', hora: '14:00' }, ctx);
    assert.equal(created.length, 1);
    // a new hour replaces the booking the agent made before
    const moved = await tools.runTool('agendar_horario', { tipo: 'visita', dia: '2026-12-09', hora: '10:00' }, ctx);
    assert.equal(moved.agendado, true);
    assert.equal(created.length, 2);
    assert.ok(created[0].doneAt);
    assert.equal(created[1].type, 'visita');
    // outside the hours: nothing stored, nothing confirmed
    const night = await tools.runTool('agendar_horario', { tipo: 'ligacao', dia: '2026-12-09', hora: '21:00' }, ctx);
    assert.equal(night.agendado, false);
    assert.equal(created.length, 2);
  } finally { Date.now = realNow; }
});

test('tools: no booking without the switch, in the tester or without a lead; the result never confirms', async () => {
  const realNow = Date.now;
  Date.now = () => NOW.getTime();
  try {
    const off = toolsHarness();
    const denied = await off.tools.runTool('agendar_horario', { dia: '2026-12-08', hora: '14:00' }, { agent: { persona: {} }, ticket: { id: 1, contactId: 2 }, dryRun: false, collected: {} });
    assert.match(denied.erro, /não habilitada/);
    assert.equal(off.created.length, 0);
    const test1 = toolsHarness();
    const sim = await test1.tools.runTool('agendar_horario', { dia: '2026-12-08', hora: '14:00' }, { agent: { persona: { tools: { agendar_horario: true } } }, ticket: null, dryRun: true, collected: {} });
    assert.equal(sim.agendado, false);
    assert.equal(sim.simulado, true);
    assert.equal(test1.created.length, 0);
    const noLead = toolsHarness({ lead: null });
    const none = await noLead.tools.runTool('agendar_horario', { dia: '2026-12-08', hora: '14:00' }, { agent: { persona: { tools: { agendar_horario: true } } }, ticket: { id: 1, contactId: 2 }, dryRun: false, collected: {} });
    assert.equal(none.agendado, false);
    assert.match(none.aviso, /não confirme/i);
  } finally { Date.now = realNow; }
});

test('tools: ending the attendance only records what the agent decided (the conversation code acts on it)', async () => {
  const { tools } = toolsHarness();
  const ctx = { agent: { persona: { tools: { encerrar_atendimento: true } } }, ticket: { id: 1 }, dryRun: false, collected: {} };
  const out = await tools.runTool('encerrar_atendimento', { resultado: 'resolvido', motivo: 'tirou a dúvida do polo' }, ctx);
  assert.equal(out.ok, true);
  assert.equal(ctx.endAction, 'resolvido');
  assert.equal(ctx.endReason, 'tirou a dúvida do polo');
  assert.ok((await tools.runTool('encerrar_atendimento', { resultado: 'sumir' }, ctx)).erro);
  const off = { agent: { persona: {} }, ticket: { id: 1 }, dryRun: false, collected: {} };
  assert.match((await tools.runTool('encerrar_atendimento', { resultado: 'equipe' }, off)).erro, /não habilitada/);
  assert.equal(off.endAction, undefined);
});

// ------------------------------------------------------------------ the live conversation (simulated model tool calls)

function conversation(persona = {}, provider = 'openai', extra = {}) {
  const calls = [], sent = [], handoffs = [], ended = [], events = [], metrics = [];
  const agent = { id: 1, name: 'Matrículas', provider, model: 'test-model', apiKey: 'test-key', persona, maxHistory: 12, dailyTokenCap: 0, handoffAfterTurns: 14 };
  const inbound = { id: 'in-1', fromMe: false, body: 'Era só isso, obrigado!', createdAt: new Date() };
  const ticket = { id: 10, contactId: 20, aiActive: true, status: 'pending', aiTurns: 0, aiSlots: {}, contact: { name: 'Ana', update: async data => Object.assign(ticket.contact, data) }, whatsapp: { channel: 'whatsapp_cloud' }, update: async data => Object.assign(ticket, data) };
  const state = { responses: [], historyQuery: null };
  const toolCall = (name, input) => provider === 'openai'
    ? { choices: [{ message: { role: 'assistant', content: '', tool_calls: [{ id: 't1', type: 'function', function: { name, arguments: JSON.stringify(input) } }] } }], usage: { prompt_tokens: 50 } }
    : { content: [{ type: 'tool_use', id: 't1', name, input }], stop_reason: 'tool_use', usage: { input_tokens: 50 } };
  const response = text => provider === 'openai'
    ? { choices: [{ message: { role: 'assistant', content: text } }], usage: { prompt_tokens: 50, completion_tokens: 10 } }
    : { content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 30, output_tokens: 10 } };
  const realTools = toolsHarness().tools;
  const service = isolated('services/AiServices/RunAiAgent.js', {
    axios: { post: async (url, body) => { calls.push({ url, body }); const next = state.responses.shift(); if (!next) throw new Error('Unexpected API call'); return { data: next }; } },
    '../../models/AiAgent': { findAll: async () => [agent], findByPk: async () => agent },
    '../../models/ChatFlow': { findAll: async () => [] },
    '../../models/Message': { findOne: async () => inbound, findAll: async q => { state.historyQuery = q; return [inbound]; } },
    '../../models/TicketEvent': { findOne: async ({ where }) => events.find(e => e.ticketId === where.ticketId && e.type === where.type) || null, create: async data => { events.push(data); return data; } },
    './AgentMetrics': { recordToolUse: async (_a, _t, _l, name, out) => { metrics.push({ tool: name, out }); }, recordMessageSent: async () => { metrics.push({ message: true }); } },
    '../../models/Ticket': { findByPk: async () => ticket },
    '../../helpers/Institution': { institutionName: () => 'Cruzeiro do Sul Virtual', institutionFor: async () => ({ id: 1 }), legacyInstitutionId: async () => 1 },
    '../../helpers/AppSettings': { getSetting: async () => '' },
    '../../utils/logger': { logger: { warn() {}, error() {}, info() {} } },
    '../TicketServices/ShowTicketService': async () => ticket,
    './Kb': { ensureLegacy: async () => {}, matchFaq: async () => null, searchChunks: async () => [] },
    './Budget': { callWithBudget: async (_a, _k, _t, body, call) => call(body) },
    './Usage': { logUsage: async () => {}, tokensToday: async () => 0 },
    './Tools': { ...realTools, slotsOf: () => [], missingSlots: () => [] },
    './Handoff': { handoffToHuman: async (_id, _agent, reason) => { handoffs.push(reason); ticket.aiActive = false; }, endByAgent: async (id, _agent, why) => { ended.push({ id, why }); ticket.aiActive = false; } },
    './Learning': { captureUnknown: async () => {}, notifyOwner: async () => {} },
    './Training': { trainingBlock: async () => '' },
    './Media': { textOfMessage: m => m.body || '', burstOf: async () => [] },
    './Transcribe': { isVoiceNote: () => false, transcribeMessage: async () => null },
    '../../models/Lead': { findOne: async () => null },
    '../../models/LeadStage': {},
    '../../helpers/AppTime': { getAppTz: () => 'America/Porto_Velho' },
    '../CommercialServices/Academic': { offeredCourses: async () => [] },
    '../CommercialServices/Hours': { todayLine: () => 'Hoje é segunda-feira, 07/12/2026 (fuso de Porto Velho).' },
    '../CommercialServices/Guards': { unsupportedFact: () => null },
    '../CommercialServices/Blocks': { splitIntoBlocks: text => [text] },
    '../FlowServices/Claim': { claimAi: async () => true, releaseAi: async () => {} },
    '../AutomationServices/AutomationTrace': { noteAutomation: () => {} },
    './Style': { styleRules: () => '', styleOf: () => ({}), signed: t => t },
    ...extra
  });
  return { agent, ticket, inbound, state, calls, sent, handoffs, ended, events, metrics, service, toolCall, response, say: async (_t, body) => { sent.push(body); } };
}

for (const provider of ['openai', 'anthropic']) {
  test(`${provider}: the agent ends a resolved attendance by itself, with a short goodbye and no question`, async () => {
    const h = conversation({ tools: { encerrar_atendimento: true } }, provider);
    h.state.responses.push(h.toolCall('encerrar_atendimento', { resultado: 'resolvido', motivo: 'dúvida respondida' }), h.response('Por nada, Ana. Bons estudos! Quer saber mais alguma coisa?'));
    await h.service.runAiForTicket(h.ticket.id, h.say);
    assert.deepEqual(h.sent, ['Por nada, Ana. Bons estudos!']);
    assert.deepEqual(h.ended, [{ id: 10, why: 'dúvida respondida' }]);
    assert.deepEqual(h.handoffs, []);
  });
  test(`${provider}: the agent passes the conversation to the team by itself through the usual handoff`, async () => {
    const h = conversation({ tools: { encerrar_atendimento: true } }, provider);
    h.state.responses.push(h.toolCall('encerrar_atendimento', { resultado: 'equipe', motivo: 'quer negociar uma dívida' }), h.response('Vou chamar a equipe.'));
    await h.service.runAiForTicket(h.ticket.id, h.say);
    assert.deepEqual(h.handoffs, ['pedido']);
    assert.equal(h.ended.length, 0);
    assert.equal(h.sent.length, 1);
  });
}

test('the scheduling tool brings today and the working hours to the prompt in the company timezone', async () => {
  const h = conversation({ tools: { agendar_horario: true } });
  h.state.responses.push(h.response('Que dia fica melhor para você?'));
  await h.service.respond(h.agent, { ticket: null, sandbox: true, history: [{ role: 'user', content: 'Quero marcar uma visita ao polo' }] });
  const prompt = JSON.stringify(h.calls[0].body);
  assert.match(prompt, /Hoje é segunda-feira, 07\/12\/2026/);
  assert.match(prompt, /agendar_horario/);
  assert.match(prompt, /uma pergunta por vez/i);
});

test('"só acompanha": the agent never answers the lead, even when it is the only agent of the connection', async () => {
  const h = conversation({ mode: 'acompanha' });
  h.state.responses.push(h.response('Olá! Posso ajudar?'));
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.equal(h.calls.length, 0);
  assert.equal(h.sent.length, 0);
  assert.deepEqual(h.handoffs, []);
  assert.equal(await h.service.findAgentForTicket(h.ticket), null);
  assert.equal(await h.service.agentForTicketInstitution(h.ticket, 1), null);
});

// ------------------------------------------------------------------ the observer

function observerHarness(persona = { mode: 'acompanha' }) {
  const notes = [], emitted = [], sent = [], asked = [];
  const agent = { id: 3, name: 'Observador', active: true, provider: 'openai', model: 'm', persona, dailyTokenCap: 0, queueId: null, whatsappIds: [] };
  const inbound = { id: 'in-9', fromMe: false, body: 'Quanto tempo dura o curso de Direito?', createdAt: new Date('2026-12-07T14:00:00Z') };
  const ticket = { id: 44, contactId: 20, userId: 8, status: 'open', aiActive: false, aiSlots: {}, aiSummary: null, whatsappId: 2, queueId: null, segment: null, contact: { name: 'Ana' } };
  const state = { result: { text: 'O curso de Direito tem 10 semestres. Quer saber da modalidade?', handoff: false, unknown: false, collected: { curso: 'Direito' }, tools: ['buscar_curso'] }, lastNote: null, responding: null };
  const service = isolated('services/AiServices/Observe.js', {
    '../../models/AiAgent': { findAll: async () => [agent] },
    '../../models/Message': { findOne: async () => inbound },
    '../../models/TicketNote': { findOne: async () => state.lastNote, create: async data => { const n = { id: notes.length + 1, ...data, createdAt: new Date() }; notes.push(n); return n; } },
    '../../models/Lead': { findOne: async () => ({ id: 7 }) },
    '../TicketServices/ShowTicketService': async () => ticket,
    '../../helpers/AgentScope': { robotMayTalk: () => true },
    '../../helpers/Institution': { institutionFor: async () => ({ id: 1 }), legacyInstitutionId: async () => 1 },
    '../../helpers/AgentConnections': { connectionsOf: a => a.whatsappIds || [] },
    '../../libs/socket': { getIO: () => ({ to: () => ({ emit: (ev, payload) => emitted.push({ ev, payload }) }) }) },
    '../../utils/logger': { logger: { warn() {}, info() {} } },
    './Usage': { tokensToday: async () => 0 },
    './RunAiAgent': {
      findAgentForTicket: async () => state.responding,
      loadHistory: async () => [{ role: 'user', content: inbound.body }],
      respond: async (_agent, opts) => { asked.push(opts); return state.result; }
    },
    '../WbotServices/SendWhatsAppMessage': async (...args) => { sent.push(args); },
    './CrmTools': { recordObserved: async (t, a, collected, toolLog) => { state.recorded.push({ t, collected, toolLog }); return persona.observeWrites ? ['email'] : []; } }
  });
  state.recorded = [];
  return { agent, ticket, inbound, state, notes, emitted, sent, asked, service };
}

test('"só acompanha": the agent reads the conversation and leaves a note for the team, never a message to the lead', async () => {
  const h = observerHarness();
  assert.equal(await h.service.observeTicket(h.ticket.id), true);
  assert.equal(h.sent.length, 0);
  assert.equal(h.asked.length, 1);
  assert.equal(h.asked[0].sandbox, true);
  assert.equal(h.asked[0].usageKind, 'copilot');
  assert.equal(h.notes.length, 1);
  assert.equal(h.notes[0].userId, null);
  assert.equal(h.notes[0].ticketId, 44);
  assert.equal(h.notes[0].leadId, 7);
  assert.match(h.notes[0].body, /^Agente de IA "Observador" \(só acompanha\)/);
  assert.match(h.notes[0].body, /Sugestão de resposta:\nO curso de Direito tem 10 semestres/);
  assert.match(h.notes[0].body, /Curso: Direito/);
  assert.equal(h.emitted[0].ev, 'ticketNote');
});

test('"só acompanha": one note per new message, none when another agent answers, a handoff or unknown becomes advice', async () => {
  const h = observerHarness();
  h.state.lastNote = { createdAt: new Date('2026-12-07T14:01:00Z') };
  assert.equal(await h.service.observeTicket(h.ticket.id), false);
  assert.equal(h.asked.length, 0);
  const busy = observerHarness();
  busy.ticket.aiActive = true; busy.state.responding = { id: 9 };
  assert.equal(await busy.service.observeTicket(busy.ticket.id), false);
  const ask = observerHarness();
  ask.state.result = { text: '[HANDOFF]', handoff: true, unknown: false, collected: {} };
  await ask.service.observeTicket(ask.ticket.id);
  assert.match(ask.notes[0].body, /uma pessoa da equipe assuma/);
  assert.doesNotMatch(ask.notes[0].body, /\[HANDOFF\]/);
  const unknown = observerHarness();
  unknown.state.result = { text: '[DESCONHECIDO]', handoff: false, unknown: true, collected: {} };
  await unknown.service.observeTicket(unknown.ticket.id);
  assert.match(unknown.notes[0].body, /não achou a resposta na base/);
  const answering = observerHarness({});
  assert.equal(await answering.service.observeTicket(answering.ticket.id), false);
  assert.equal(answering.notes.length, 0);
});

// ------------------------------------------------------------------ internal tools that change the CRM (all off by default)

function crmHarness(state = {}) {
  const log = { leads: [], updates: [], stages: [], tasks: [], activities: [], tagsRemoved: [], tagsAdded: [], fired: [], judged: [], suggested: [] };
  // the one rule of the funnel (CrmServices/StageJudge, tested in tests/channels/stage-judge.test.ts): here, the facts prove the column only
  // when state.proven says so; otherwise the owner gets a suggestion
  const KEYS = { 1: 'new_lead', 2: 'qualified', 3: 'proposal', 6: 'enrollment_in_progress' };
  const STAGES = {
    1: { id: 1, name: 'Novo', type: 'open', position: 1, pipelineId: 1 },
    2: { id: 2, name: 'Qualificado', type: 'open', position: 2, pipelineId: 1 },
    3: { id: 3, name: 'Proposta', type: 'open', position: 3, pipelineId: 1 },
    4: { id: 4, name: 'Matriculado', type: 'won', position: 9, pipelineId: 1 },
    5: { id: 5, name: 'Pós: Novo', type: 'open', position: 1, pipelineId: 2 },
    6: { id: 6, name: 'Matrícula em andamento', type: 'open', position: 4, pipelineId: 1 }
  };
  const lead = state.lead === undefined ? { id: 7, contactId: 20, ownerId: 5, stageId: 2, name: 'Ana', email: 'velho@x.com', city: 'Porto Velho', poloId: 3, poloSource: 'manual' } : state.lead;
  if (lead) lead.update = async patch => { Object.assign(lead, patch); log.updates.push(patch); };
  const contact = state.contact || { id: 20, name: 'Ana Perfil', number: '5569999990000', isGroup: false, isStaff: false, isPersonal: false, kind: 'person' };
  const crm = isolated('services/AiServices/CrmTools.js', {
    '../../models/Contact': { findByPk: async () => contact },
    '../../models/Lead': { findOne: async () => lead },
    '../../models/LeadStage': { findByPk: async id => STAGES[id] || null },
    '../../models/LeadTask': {
      findOne: async ({ where }) => log.tasks.find(t => t.automationKey === where.automationKey && !t.doneAt) || null,
      create: async data => { const t = { id: log.tasks.length + 1, ...data }; log.tasks.push(t); return t; }
    },
    '../../models/LeadTag': { destroy: async ({ where }) => { log.tagsRemoved.push(where); return 1; }, findOrCreate: async ({ where }) => { log.tagsAdded.push(where); return [where, true]; } },
    '../../models/Tag': { findByPk: async id => ({ id }) },
    '../../models/Course': { findOne: async () => ({ id: 77, name: 'Direito' }) },
    '../../helpers/sqlDialect': { isPg: () => true },
    '../../helpers/Institution': { institutionFor: async () => ({ id: 2 }), courseInstitutionWhere: async () => ({}) },
    '../../helpers/Fire': { fire: (...args) => log.fired.push(args) },
    '../CrmServices/LeadCore': {
      addActivity: async (leadId, _u, type, body) => { log.activities.push({ leadId, type, body }); },
      changeStage: async (leadId, stageId) => { log.stages.push({ leadId, stageId }); },
      upsertLead: async input => { const l = { id: 90, ...input }; log.leads.push(input); return { lead: l, created: true }; },
      stampArrival: async () => {},
      numberOwnerOf: async () => state.numberOwner || null
    },
    '../CrmServices/crmOptions': { channelSource: ch => `canal:${ch}` },
    '../CrmServices/WonOrEnrolled': { isWonOrEnrolled: async () => !!state.enrolled },
    '../CrmServices/Pipelines': { pipelineOfStage: async s => s.pipelineId },
    '../CommercialServices/Pipeline': { effectiveMap: async () => KEYS, keyOfStage: (_map, id) => KEYS[id] || null },
    '../CrmServices/StageSuggestions': {
      provenFloorOf: async () => (state.proven ? 'proposal' : null),
      applyJudgement: async (leadId, j) => {
        log.judged.push(j);
        if (!state.proven) return { suggested: true };
        const id = Number(Object.keys(KEYS).find(k => KEYS[k] === j.target));
        log.stages.push({ leadId, stageId: id });
        return { moved: true };
      },
      suggest: async (_lead, s) => { log.suggested.push(s); }
    },
    '../AffiliateServices/AffiliateLane': { findAffiliateByPhone: async () => state.affiliate || null },
    '../PoloServices/LeadPolo': { settleLeadPolo: async () => ({}) }
  });
  const tools = isolated('services/AiServices/Tools.js', {
    '../../models/Course': { findAll: async () => [] },
    '../../helpers/sqlDialect': { isPg: () => true },
    '../CrmServices/LeadCore': { addActivity: async () => {} },
    './Kb': { norm: text => text.toLowerCase() },
    './CrmTools': crm,
    '../../models/Lead': { findOne: async () => lead },
    '../../models/LeadTag': { findOrCreate: async ({ where }) => { log.tagsAdded.push(where); return [where, true]; } },
    '../../models/Tag': { findByPk: async id => ({ id }) },
    '../../helpers/Fire': { fire: (...args) => log.fired.push(args) },
    '../../models/Polo': {}, '../../models/Ticket': {}, '../../models/AiAgent': {}
  });
  const ctx = (persona, extra = {}) => ({ agent: { id: 1, name: 'Matrículas', persona }, ticket: { id: 10, contactId: 20, whatsapp: { channel: 'whatsapp' } }, dryRun: false, collected: {}, ...extra });
  return { crm, tools, log, lead, ctx, STAGES };
}

test('internal tools: nothing that writes in the CRM is offered until the administrator turns it on', () => {
  const { tools } = crmHarness();
  const names = persona => tools.toolDefs({ persona, slots: null, functions: [] }).map(t => t.name);
  const writes = ['criar_lead', 'atualizar_lead', 'mover_etapa', 'criar_tarefa', 'adicionar_nota', 'tirar_etiqueta'];
  assert.deepEqual(names({}).filter(n => writes.includes(n)), []);
  const all = { tools: Object.fromEntries(writes.map(n => [n, true])), leadFields: ['email'], toolStages: [{ id: 3, name: 'Proposta' }], toolTags: [{ id: 4, name: 'Quer bolsa' }] };
  assert.deepEqual(names(all).filter(n => writes.includes(n)).sort(), [...writes].sort());
  // without fields, columns or tags chosen, the tool that needs them is not offered
  assert.deepEqual(names({ tools: { atualizar_lead: true, mover_etapa: true, tirar_etiqueta: true } }).filter(n => writes.includes(n)), []);
  // "só acompanha" never gets a tool that writes
  assert.deepEqual(names({ ...all, mode: 'acompanha' }).filter(n => writes.includes(n)), []);
  // the columns offered never include a won one, and no tool deletes anything
  assert.ok(!names(all).some(n => /apagar|excluir|deletar/.test(n)));
});

test('internal tools: a disabled or unknown tool is refused before anything is written', async () => {
  const { tools, log, ctx } = crmHarness();
  assert.match((await tools.runTool('criar_lead', {}, ctx({}))).erro, /não habilitada/);
  assert.match((await tools.runTool('apagar_lead', {}, ctx({ tools: { criar_lead: true } }))).erro, /não habilitada/);
  assert.equal(log.leads.length + log.updates.length + log.stages.length + log.tasks.length, 0);
});

test('criar_lead: only when the contact has no lead, in the entry column, with the institution of the conversation', async () => {
  const none = crmHarness({ lead: null, numberOwner: 8 });
  const out = await none.tools.runTool('criar_lead', { nome: 'Ana Souza' }, none.ctx({ tools: { criar_lead: true } }));
  assert.equal(out.criado, true);
  assert.equal(none.log.leads.length, 1);
  const input = none.log.leads[0];
  assert.equal(input.contactId, 20);
  assert.equal(input.institutionId, 2);
  assert.equal(input.name, 'Ana Souza');
  assert.equal(input.phone, '5569999990000');
  assert.equal(input.ownerId, 8);
  assert.equal(input.stageId, undefined, 'the entry column is chosen by the CRM');
  const has = crmHarness();
  const again = await has.tools.runTool('criar_lead', {}, has.ctx({ tools: { criar_lead: true } }));
  assert.equal(again.criado, false);
  assert.equal(has.log.leads.length, 0);
  const sim = crmHarness({ lead: null });
  assert.equal((await sim.tools.runTool('criar_lead', {}, sim.ctx({ tools: { criar_lead: true } }, { dryRun: true }))).simulado, true);
  assert.equal(sim.log.leads.length, 0);
  const partner = crmHarness({ lead: null, affiliate: { id: 1 } });
  assert.equal((await partner.tools.runTool('criar_lead', {}, partner.ctx({ tools: { criar_lead: true } }))).criado, false);
  assert.equal(partner.log.leads.length, 0);
});

test('atualizar_lead: overwrites only the fields the administrator chose', async () => {
  const h = crmHarness();
  const persona = { tools: { atualizar_lead: true }, leadFields: ['email'] };
  const def = h.tools.toolDefs({ persona, slots: null, functions: [] }).find(t => t.name === 'atualizar_lead');
  assert.deepEqual(Object.keys(def.input_schema.properties), ['email']);
  const out = await h.tools.runTool('atualizar_lead', { email: 'novo@x.com', cidade: 'Ariquemes', nome: 'Outro' }, h.ctx(persona));
  assert.deepEqual(out.atualizado, ['E-mail']);
  assert.equal(h.lead.email, 'novo@x.com');
  assert.equal(h.lead.city, 'Porto Velho');
  assert.equal(h.lead.name, 'Ana');
  assert.match(h.log.activities.at(-1).body, /E-mail/);
  // an invalid e-mail is not saved
  const bad = await h.tools.runTool('atualizar_lead', { email: 'sem-arroba' }, h.ctx(persona));
  assert.equal(bad.atualizado.length, 0);
  assert.equal(h.lead.email, 'novo@x.com');
});

test('mover_etapa: only to a chosen column, only forward, never to the won column (checked on the server)', async () => {
  const persona = { tools: { mover_etapa: true }, toolStages: [{ id: 1, name: 'Novo' }, { id: 3, name: 'Proposta' }, { id: 4, name: 'Matriculado' }, { id: 5, name: 'Pós: Novo' }, { id: 6, name: 'Matrícula em andamento' }] };
  const ok = crmHarness({ proven: true });
  const def = ok.tools.toolDefs({ persona, slots: null, functions: [] }).find(t => t.name === 'mover_etapa');
  assert.ok(!def.input_schema.properties.etapa.enum.includes('Matriculado'));
  assert.ok(!def.input_schema.properties.etapa.enum.includes('Matrícula em andamento'));
  assert.equal((await ok.tools.runTool('mover_etapa', { etapa: 'Proposta' }, ok.ctx(persona))).movido, true);
  assert.deepEqual(ok.log.stages, [{ leadId: 7, stageId: 3 }]);
  assert.equal(ok.log.judged[0].source, 'ferramenta');
  // the agent's word alone, without the facts of the conversation: a suggestion to the owner, the lead stays
  const word = crmHarness();
  const said = await word.tools.runTool('mover_etapa', { etapa: 'Proposta' }, word.ctx(persona));
  assert.equal(said.movido, false);
  assert.equal(said.sugerido, true);
  assert.equal(word.log.stages.length, 0);
  const back = crmHarness();
  assert.equal((await back.tools.runTool('mover_etapa', { etapa: 'Novo' }, back.ctx(persona))).movido, false);
  const won = crmHarness();
  assert.equal((await won.tools.runTool('mover_etapa', { etapa: 'Matriculado' }, won.ctx(persona))).movido, false);
  const other = crmHarness();
  assert.equal((await other.tools.runTool('mover_etapa', { etapa: 'Pós: Novo' }, other.ctx(persona))).movido, false);
  const free = crmHarness();
  assert.equal((await free.tools.runTool('mover_etapa', { etapa: 'Qualificado' }, free.ctx(persona))).movido, false);
  const student = crmHarness({ enrolled: true });
  assert.equal((await student.tools.runTool('mover_etapa', { etapa: 'Proposta' }, student.ctx(persona))).movido, false);
  const accent = crmHarness();
  assert.equal((await accent.tools.runTool('mover_etapa', { etapa: 'Matrícula em andamento' }, accent.ctx(persona))).movido, false);
  for (const h of [back, won, other, free, student, accent]) assert.equal(h.log.stages.length, 0);
});

test('criar_tarefa, adicionar_nota and tirar_etiqueta write once, for the lead of the conversation', async () => {
  const h = crmHarness();
  const persona = { tools: { criar_tarefa: true, adicionar_nota: true, tirar_etiqueta: true }, toolTags: [{ id: 4, name: 'Quer bolsa' }] };
  const task = await h.tools.runTool('criar_tarefa', { titulo: 'Enviar a grade de Direito', prazo_horas: 4 }, h.ctx(persona));
  assert.equal(task.criada, true);
  await h.tools.runTool('criar_tarefa', { titulo: 'Enviar a grade de Direito' }, h.ctx(persona));
  assert.equal(h.log.tasks.length, 1);
  assert.equal(h.log.tasks[0].userId, 5);
  assert.equal(h.log.tasks[0].leadId, 7);
  assert.equal(h.log.tasks[0].ticketId, 10);
  const note = await h.tools.runTool('adicionar_nota', { texto: 'Prefere estudar à noite.' }, h.ctx(persona));
  assert.equal(note.ok, true);
  assert.equal(h.log.activities.at(-1).type, 'note');
  assert.match(h.log.activities.at(-1).body, /Prefere estudar à noite/);
  assert.equal((await h.tools.runTool('tirar_etiqueta', { etiqueta: 'Outra' }, h.ctx(persona))).erro, 'Etiqueta não permitida.');
  assert.equal((await h.tools.runTool('tirar_etiqueta', { etiqueta: 'Quer bolsa' }, h.ctx(persona))).retirada, true);
  assert.deepEqual(h.log.tagsRemoved, [{ leadId: 7, tagId: 4 }]);
  // the tester writes nothing
  const sim = crmHarness();
  await sim.tools.runTool('criar_tarefa', { titulo: 'X' }, sim.ctx(persona, { dryRun: true }));
  await sim.tools.runTool('adicionar_nota', { texto: 'Nota de teste' }, sim.ctx(persona, { dryRun: true }));
  assert.equal(sim.log.tasks.length + sim.log.activities.length, 0);
});

test('"só acompanha" with "gravar no CRM": only empty fields and allowed tags are written, nothing is sent', async () => {
  const h = crmHarness({ lead: { id: 7, contactId: 20, name: 'Ana', email: null, city: 'Porto Velho', courseId: null } });
  const persona = { mode: 'acompanha', observeWrites: true, tools: { colocar_etiqueta: true }, toolTags: [{ id: 4, name: 'Quer bolsa' }] };
  const written = await h.crm.recordObserved({ id: 10, contactId: 20 }, { persona }, { email: 'ana@x.com', cidade: 'Ariquemes', curso: 'Direito', nome: 'Outra' }, [{ name: 'colocar_etiqueta', args: { etiqueta: 'Quer bolsa' } }, { name: 'colocar_etiqueta', args: { etiqueta: 'Nao permitida' } }]);
  assert.equal(h.lead.email, 'ana@x.com');
  assert.equal(h.lead.city, 'Porto Velho');
  assert.equal(h.lead.name, 'Ana');
  assert.equal(h.lead.courseId, 77);
  assert.deepEqual(h.log.tagsAdded, [{ leadId: 7, tagId: 4 }]);
  assert.ok(written.length >= 2);
  const off = crmHarness({ lead: { id: 7, contactId: 20, email: null } });
  assert.deepEqual(await off.crm.recordObserved({ id: 10, contactId: 20 }, { persona: { mode: 'acompanha' } }, { email: 'a@x.com' }, []), []);
  assert.equal(off.log.updates.length, 0);
});

// ------------------------------------------------------------------ settings of the attendance (simple mode)

test('greeting: the agent sends its greeting as the first message of the conversation, once, without emoji', async () => {
  const h = conversation({ greeting: { enabled: true, text: 'Olá! Sou a Bia, da equipe de matrículas. 😊' } });
  h.inbound.body = 'Oi, quero saber de Direito';
  h.state.responses.push(h.response('O curso de Direito tem 10 semestres. Em qual cidade você mora?'));
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.deepEqual(h.sent, ['Olá! Sou a Bia, da equipe de matrículas.', 'O curso de Direito tem 10 semestres. Em qual cidade você mora?']);
  assert.equal(h.events.filter(e => e.type === 'ai_greeting').length, 1);
  // the model is told it already greeted (it does not greet again)
  assert.match(JSON.stringify(h.calls[0].body), /já cumprimentou/);
  h.ticket.aiActive = true;
  h.state.responses.push(h.response('Porto Velho tem polo, sim.'));
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.equal(h.sent.filter(t => /Sou a Bia/.test(t)).length, 1);
  assert.equal(h.events.filter(e => e.type === 'ai_greeting').length, 1);
});

test('greeting: off by default, nothing extra is sent', async () => {
  const h = conversation({ guideSale: false });
  h.state.responses.push(h.response('Posso ajudar com o curso.'));
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.deepEqual(h.sent, ['Posso ajudar com o curso.']);
  assert.equal(h.events.length, 0);
});

test('emoji: nothing the AI agent sends carries an emoji', async () => {
  const h = conversation({ guideSale: false });
  h.state.responses.push(h.response('Claro! 😊 O curso dura 8 semestres. 🎓'));
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.deepEqual(h.sent, ['Claro! O curso dura 8 semestres.']);
  assert.ok(h.metrics.some(m => m.message));
});

test('reply limit: the team takes it by default; "encerrar" ends the attendance without a handoff message', async () => {
  const team = conversation({});
  team.ticket.aiTurns = 14;
  await team.service.runAiForTicket(team.ticket.id, team.say);
  assert.deepEqual(team.handoffs, ['limite_turnos']);
  assert.equal(team.sent.length, 1);
  const end = conversation({ turnLimitAction: 'encerrar' });
  end.ticket.aiTurns = 14;
  await end.service.runAiForTicket(end.ticket.id, end.say);
  assert.deepEqual(end.handoffs, []);
  assert.equal(end.sent.length, 0);
  assert.equal(end.ended.length, 1);
  assert.match(end.ended[0].why, /limite/);
  assert.equal(end.calls.length, 0);
});

test('"apenas atendimento atual": the history starts at the current attendance and the old summary stays out', async () => {
  const all = conversation({});
  all.ticket.aiSummary = 'RESUMO-DO-ATENDIMENTO-ANTIGO';
  all.ticket.createdAt = new Date('2026-12-07T10:00:00Z');
  all.state.responses.push(all.response('Oi!'));
  await all.service.runAiForTicket(all.ticket.id, all.say);
  assert.equal(all.state.historyQuery.where.createdAt, undefined);
  assert.match(JSON.stringify(all.calls[0].body), /RESUMO-DO-ATENDIMENTO-ANTIGO/);
  const now = conversation({ currentOnly: true });
  now.ticket.aiSummary = 'RESUMO-DO-ATENDIMENTO-ANTIGO';
  now.ticket.createdAt = new Date('2026-12-07T10:00:00Z');
  now.state.responses.push(now.response('Oi!'));
  await now.service.runAiForTicket(now.ticket.id, now.say);
  const since = now.state.historyQuery.where.createdAt;
  const [op] = Object.getOwnPropertySymbols(since);
  assert.equal(since[op].toISOString(), '2026-12-07T10:00:00.000Z');
  assert.doesNotMatch(JSON.stringify(now.calls[0].body), /RESUMO-DO-ATENDIMENTO-ANTIGO/);
});

test('analytics: each tool the agent uses in a real conversation is recorded (never in the tester)', async () => {
  const h = conversation({ tools: { encerrar_atendimento: true } });
  h.state.responses.push(h.toolCall('encerrar_atendimento', { resultado: 'resolvido' }), h.response('Por nada. Bons estudos!'));
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.deepEqual(h.metrics.filter(m => m.tool).map(m => m.tool), ['encerrar_atendimento']);
  const t = conversation({ tools: { encerrar_atendimento: true } });
  t.state.responses.push(t.toolCall('encerrar_atendimento', { resultado: 'resolvido' }), t.response('Tchau.'));
  await t.service.respond(t.agent, { ticket: null, sandbox: true, history: [{ role: 'user', content: 'obrigado' }] });
  assert.equal(t.metrics.length, 0);
});

test('analytics: what counts as an activity in the CRM', () => {
  const m = require('../dist/services/AiServices/AgentMetrics');
  assert.equal(m.wroteToCrm('salvar_lead', { salvo: ['nome'] }), true);
  assert.equal(m.wroteToCrm('salvar_lead', { salvo: [] }), false);
  assert.equal(m.wroteToCrm('colocar_etiqueta', { colocada: true }), true);
  assert.equal(m.wroteToCrm('colocar_etiqueta', { colocada: false, simulado: true }), false);
  assert.equal(m.wroteToCrm('mover_etapa', { movido: true }), true);
  assert.equal(m.wroteToCrm('criar_lead', { criado: true }), true);
  assert.equal(m.wroteToCrm('atualizar_lead', { atualizado: ['E-mail'] }), true);
  assert.equal(m.wroteToCrm('criar_tarefa', { criada: true }), true);
  assert.equal(m.wroteToCrm('adicionar_nota', { ok: true }), true);
  assert.equal(m.wroteToCrm('tirar_etiqueta', { retirada: true }), true);
  assert.equal(m.wroteToCrm('agendar_horario', { agendado: true }), true);
  assert.equal(m.wroteToCrm('buscar_curso', { encontrados: 2 }), false);
});

// ------------------------------------------------------------------ who takes the conversation (Comportamentos, "Transferir para humano")

function handoffHarness(persona, state = {}) {
  const log = { routed: [], updates: [], events: [], metrics: [] };
  const ticket = { id: 10, contactId: 20, queueId: 1, aiSlots: {}, update: async () => {} };
  const USERS = { 5: { id: 5, name: 'Bia', acceptsNewTickets: true, maxOpenTickets: 0 }, 6: { id: 6, name: 'Caio', acceptsNewTickets: false, maxOpenTickets: 0 }, 7: { id: 7, name: 'Duda', acceptsNewTickets: true, maxOpenTickets: 2 } };
  const service = isolated('services/AiServices/Handoff.js', {
    '../../models/Ticket': { findByPk: async () => ticket, update: async patch => log.updates.push(patch), count: async ({ where }) => (where.userId === 7 ? 2 : 0) },
    '../../models/Lead': { findOne: async () => state.lead || null },
    '../../models/LeadStage': {},
    '../../models/LeadTask': {},
    '../../models/TicketEvent': { create: async data => { log.events.push(data); return data; } },
    '../../models/User': { findAll: async ({ where }) => where.id.map(id => USERS[id]).filter(Boolean) },
    '../../models/Queue': { findByPk: async id => (id === 3 ? { id: 3, name: 'Central', users: [] } : null) },
    '../../models/AgentMetricEvent': { create: async data => { log.metrics.push(data); return data; } },
    '../CrmServices/LeadCore': { addActivity: async () => {}, changeStage: async () => {} },
    '../CrmServices/WonOrEnrolled': { isWonOrEnrolled: async () => false },
    '../WebhookServices/DispatchWebhook': { __esModule: true, default: async () => {} },
    './Tools': { slotsOf: () => [], missingSlots: () => [{}] },
    '../CommercialServices/Brief': { briefIfCommercial: async () => false },
    '../CommercialServices/Router': { WHY_TEXT: new Proxy({}, { get: () => 'motivo' }), routeToCommercial: async (_t, opts) => { log.routed.push(opts); return { queueId: 99 }; } },
    '../TicketServices/UpdateTicketService': { __esModule: true, default: async ({ ticketData }) => { log.updates.push(ticketData); } },
    '../AutomationServices/AutoAssignTicket': { pickUserForQueue: async () => null },
    '../../utils/logger': { logger: { warn() {}, error() {}, info() {} } }
  });
  const agent = { id: 1, name: 'Matrículas', persona };
  return { service, log, agent, ticket };
}

test('handoff: the polo team by default (the commercial router)', async () => {
  const h = handoffHarness({});
  await h.service.handoffToHuman(10, h.agent, 'pedido');
  assert.equal(h.log.routed.length, 1);
});

test('handoff: a chosen queue receives the conversation', async () => {
  const h = handoffHarness({ handoffTarget: { kind: 'fila', queueId: 3 } });
  const out = await h.service.handoffToHuman(10, h.agent, 'pedido');
  assert.equal(h.log.routed.length, 0);
  assert.equal(out.queueId, 3);
  assert.ok(h.log.updates.some(u => u.queueId === 3 && u.status === 'pending'));
  assert.ok(h.log.updates.some(u => u.aiActive === false));
  assert.equal(h.log.events.filter(e => e.type === 'transfer').length, 1);
});

test('handoff: chosen attendants, at random among the ACTIVE ones only; nobody active falls back to the polo', async () => {
  const realRandom = Math.random;
  try {
    for (const r of [0, 0.99]) {
      Math.random = () => r;
      const h = handoffHarness({ handoffTarget: { kind: 'atendentes', userIds: [5, 6, 7] } });
      const out = await h.service.handoffToHuman(10, h.agent, 'pedido');
      // 6 does not take new conversations and 7 is full: always 5
      assert.equal(out.userId, 5);
      assert.ok(h.log.updates.some(u => u.userId === 5 && u.status === 'open'));
      assert.equal(h.log.routed.length, 0);
    }
    const none = handoffHarness({ handoffTarget: { kind: 'atendentes', userIds: [6, 7] } });
    await none.service.handoffToHuman(10, none.agent, 'pedido');
    assert.equal(none.log.routed.length, 1);
    // a handoff of the commercial process (with its own reason) keeps the polo routing
    const flow = handoffHarness({ handoffTarget: { kind: 'fila', queueId: 3 } });
    await flow.service.handoffToHuman(10, flow.agent, 'pedido', undefined, 'tutoring');
    assert.equal(flow.log.routed.length, 1);
  } finally { Math.random = realRandom; }
});

test('"só acompanha" + "gravar no CRM": what was perceived goes to the CRM and the note says so; nothing is sent', async () => {
  const h = observerHarness({ mode: 'acompanha', observeWrites: true });
  assert.equal(await h.service.observeTicket(h.ticket.id), true);
  assert.equal(h.state.recorded.length, 1);
  assert.deepEqual(h.state.recorded[0].collected, { curso: 'Direito' });
  assert.match(h.notes[0].body, /Gravado no CRM: email/);
  assert.equal(h.sent.length, 0);
  const off = observerHarness();
  await off.service.observeTicket(off.ticket.id);
  assert.equal(off.state.recorded.length, 0);
});
