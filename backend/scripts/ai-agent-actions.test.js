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

function conversation(persona = {}, provider = 'openai') {
  const calls = [], sent = [], handoffs = [], ended = [];
  const agent = { id: 1, name: 'Matrículas', provider, model: 'test-model', apiKey: 'test-key', persona, maxHistory: 12, dailyTokenCap: 0, handoffAfterTurns: 14 };
  const inbound = { id: 'in-1', fromMe: false, body: 'Era só isso, obrigado!', createdAt: new Date() };
  const ticket = { id: 10, contactId: 20, aiActive: true, status: 'pending', aiTurns: 0, aiSlots: {}, contact: { name: 'Ana', update: async data => Object.assign(ticket.contact, data) }, whatsapp: { channel: 'whatsapp_cloud' }, update: async data => Object.assign(ticket, data) };
  const state = { responses: [] };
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
    '../../models/Message': { findOne: async () => inbound, findAll: async () => [inbound] },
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
    './Style': { styleRules: () => '', styleOf: () => ({}), signed: t => t }
  });
  return { agent, ticket, inbound, state, calls, sent, handoffs, ended, service, toolCall, response, say: async (_t, body) => { sent.push(body); } };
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
    '../WbotServices/SendWhatsAppMessage': async (...args) => { sent.push(args); }
  });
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
