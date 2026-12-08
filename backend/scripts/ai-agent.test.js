const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const policy = require('../dist/services/AiServices/Policy');
const { maskNamedPerson, maskPii } = require('../dist/services/AiServices/ChatExport');

test('outgoing AI context masks contact identifiers before provider calls', () => {
  const prompt = maskPii(maskNamedPerson('Ana Silva, CPF 123.456.789-00, telefone (11) 99999-1234, ana@example.com quer Direito.', 'Ana Silva'));
  assert.doesNotMatch(prompt, /Ana Silva|123\.456\.789-00|99999-1234|ana@example\.com/);
  assert.match(prompt, /\[cliente\]/);
  assert.match(prompt, /\[cpf\]/);
  assert.match(prompt, /\[telefone\]/);
  assert.match(prompt, /\[email\]/);
  assert.equal(maskNamedPerson('Ana quer estudar.', 'Al'), 'Ana quer estudar.');
});

test('agent prompt keeps known fields without sending contact name or direct identifiers', async () => {
  const h = harness();
  h.state.responses.push(h.response('Posso ajudar com Direito.'));
  await h.service.respond(h.agent, {
    ticket: h.ticket,
    history: [{ role: 'user', content: 'Ana Silva, CPF 123.456.789-00, telefone 11999991234 e ana@example.com quer Direito.' }],
    collected: { nome: 'Ana Silva', telefone: '11999991234', curso: 'Direito' },
    summary: 'Ana Silva quer Direito.'
  });
  const payload = JSON.stringify(h.calls[0].body);
  assert.doesNotMatch(payload, /Ana Silva|123\.456\.789-00|11999991234|ana@example\.com/);
  assert.match(payload, /\[cliente\]/);
  assert.match(payload, /Direito/);
});

// Load compiled services with in-memory dependencies: no DB, WhatsApp or paid API requests.
function isolated(relative, mocks) {
  const filename = path.resolve(__dirname, '../dist', relative);
  const instance = new Module(filename, module);
  const realRequire = Module.createRequire(filename);
  instance.require = id => Object.hasOwn(mocks, id) ? mocks[id] : realRequire(id);
  instance._compile(fs.readFileSync(filename, 'utf8'), filename);
  return instance.exports;
}
function harness(provider = 'openai', model = 'test-model') {
  const calls = [], sent = [], handoffs = [], usages = [], ends = [];
  const agent = { id: 1, name: 'Matrículas', provider, model, apiKey: 'test-key', persona: { rules: 'Nunca solicitar CPF.', forbidden: 'Não prometer desconto.' }, maxHistory: 12, dailyTokenCap: 10000, handoffAfterTurns: 14 };
  const inbound = { id: 'in-1', fromMe: false, body: 'Quero estudar Direito.', createdAt: new Date() };
  const ticket = { id: 10, aiActive: true, status: 'pending', aiTurns: 0, aiSlots: {}, contact: { name: 'Ana', update: async data => Object.assign(ticket.contact, data) }, whatsapp: { channel: 'whatsapp_cloud' }, update: async data => Object.assign(ticket, data) };
  const state = { latest: inbound, history: [inbound], faq: null, used: 0, responses: [], toolRuns: 0, flow: false, emptySlots: false };
  const slots = () => [{ key: 'nome', label: 'Nome', required: true }, { key: 'curso', label: 'Curso', required: true }];
  const missing = (_a, c) => slots().filter(s => !c?.[s.key]);
  const tools = {
    slotsOf: slots, missingSlots: missing, bookingHoursLine: async () => 'Horário de atendimento: segunda a sexta, 08:00 às 18:00.',
    toolDefs: () => [{ name: 'salvar_lead', description: 'Salvar', input_schema: { type: 'object', properties: {} } }],
    runTool: async (_name, input, ctx) => { state.toolRuns++; Object.assign(ctx.collected, input); Object.assign(ticket.aiSlots, input); if (state.flow) ctx.flowStarted = true; return { completo: !missing(agent, ctx.collected).length }; }
  };
  const service = isolated('services/AiServices/RunAiAgent.js', {
    axios: { post: async (url, body, config) => { calls.push({ url, body, config }); const next = state.responses.shift(); if (next instanceof Error) throw next; if (!next) throw new Error('Unexpected API call'); return { data: next }; } },
    '../../models/AiAgent': { findAll: async () => [agent], findByPk: async id => (state.agents || []).find(a => a.id === Number(id)) || (Number(id) === agent.id ? agent : null) },
    '../../helpers/SecretSettings': { getSecretSetting: async () => '' },
    '../CampaignServices/ReplyAgent': { replyCampaignOf: async () => state.campaign || null, campaignBrief: c => `Esta conversa começou com a resposta da pessoa a uma campanha.\nObjetivo da campanha: ${c.objective}\n${c.aiInstructions}` },
    '../FlowServices/AgentInstitution': { sameAgentInstitution: () => true },
    '../../models/ChatFlow': { findAll: async () => state.flows || [] },
    '../../models/Message': { findOne: async () => state.latest, findAll: async () => [...state.history].reverse() },
    '../../models/Ticket': { findByPk: async () => ticket },
    '../../helpers/Institution': { institutionName: () => 'Cruzeiro do Sul Virtual', institutionFor: async () => ({ id: 1 }), legacyInstitutionId: async () => 1 },
    '../../helpers/AppSettings': { getSetting: async () => '' },
    '../../utils/logger': { logger: { warn() {}, error() {} } },
    '../TicketServices/ShowTicketService': async () => ticket,
    './Kb': { ensureLegacy: async () => {}, matchFaq: async () => state.faq, searchChunks: async () => [] },
    './Budget': { callWithBudget: async (_agent, kind, ticketId, body, call) => { if (kind !== "test" && _agent.dailyTokenCap > 0 && state.used >= _agent.dailyTokenCap) throw new Error("ERR_AI_TOKEN_CAP"); const data = await call(body); usages.push({ kind, ticketId, usage: data.usage }); state.used += policy.usageCounts(data.usage).input; return data; } },
    './Usage': { logUsage: async u => { usages.push(u); state.used += policy.usageCounts(u.usage).input; }, tokensToday: async () => state.used },
    './Tools': tools,
    './Handoff': { handoffToHuman: async (_id, _agent, reason, _q, _why, route) => { handoffs.push(reason); if (route) handoffs.push(route); ticket.aiActive = false; }, endByAgent: async (_id, _agent, why) => { ends.push(why); ticket.aiActive = false; } },
    './Learning': { captureUnknown: async () => {}, notifyOwner: async () => {} },
    './Training': { trainingBlock: async () => '' },
    './Media': { textOfMessage: m => m.body || '', burstOf: async () => state.burst || [] },
    './Transcribe': { isVoiceNote: m => !!m.voice, transcribeMessage: async m => m.heard || null },
    '../../models/Lead': { findOne: async () => null },
    '../../models/LeadStage': {},
    '../../helpers/AppTime': { getAppTz: () => 'America/Porto_Velho' },
    '../CommercialServices/Academic': { offeredCourses: async () => state.offered || [], notOfferedText: name => `Hoje a instituição não oferece o curso de ${name}.` },
    '../CommercialServices/Hours': { todayLine: async () => '' },
    '../CommercialServices/Guards': { unsupportedFact: () => null },
    '../CommercialServices/Blocks': { splitIntoBlocks: text => [text] },
    '../FlowServices/Claim': { claimAi: async () => true, releaseAi: async () => {} },
    '../AutomationServices/AutomationTrace': { noteAutomation: () => {} },
    './Style': { styleRules: () => '', styleOf: () => ({}), signed: t => t }

  });
  const geminiUsage = { promptTokenCount: 50, cachedContentTokenCount: 20, candidatesTokenCount: 10 };
  if (provider === 'gemini') return {
    agent, ticket, inbound, state, calls, sent, handoffs, usages, ends, service, say: async (_ticket, body) => { sent.push(body); },
    response: text => ({ candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }], usageMetadata: geminiUsage }),
    toolCall: input => ({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'salvar_lead', args: input }, thoughtSignature: 'assinatura' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 50 } })
  };
  const response = text => provider === 'openai' ? { choices: [{ message: { role: 'assistant', content: text } }], usage: { prompt_tokens: 50, completion_tokens: 10, prompt_tokens_details: { cached_tokens: 20 } } } : { content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 30, cache_read_input_tokens: 20, output_tokens: 10 } };
  const toolCall = input => provider === 'openai' ? { choices: [{ message: { role: 'assistant', content: '', tool_calls: [{ id: 'tool-1', type: 'function', function: { name: 'salvar_lead', arguments: JSON.stringify(input) } }] } }], usage: { prompt_tokens: 50 } } : { content: [{ type: 'tool_use', id: 'tool-1', name: 'salvar_lead', input }], stop_reason: 'tool_use', usage: { input_tokens: 50 } };
  return { agent, ticket, inbound, state, calls, sent, handoffs, usages, ends, service, response, toolCall, say: async (_ticket, body) => { sent.push(body); } };
}

// A campaign that chose an AI agent: that agent answers the conversations that answered the campaign (in its window), with its own tools,
// limits and options and the instructions of the campaign, even when it is not turned on for that number (CampaignServices/ReplyAgent).
const campaignHarness = () => {
  const h = harness('anthropic');
  const prospect = { ...h.agent, id: 2, name: 'Prospecção B2B', active: true, whatsappIds: [99], systemPrompt: 'Você prospecta mantenedores de polos.', persona: { tools: { agendar_horario: true, adicionar_nota: true } } };
  h.state.agents = [prospect];
  h.state.campaign = { id: 5, name: 'Mantenedores', aiAgentId: 2, objective: 'Marcar uma demonstração', aiInstructions: 'Confira se fala com quem decide.' };
  return { ...h, prospect };
};
test('campaign: the agent chosen by the campaign answers the conversation of the campaign, even off its number', async () => {
  const h = campaignHarness();
  assert.equal((await h.service.findAgentForTicket(h.ticket)).id, 2);
  h.state.responses.push(h.response('Você é a pessoa que decide sobre o sistema dos polos?'));
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.equal(h.calls.length, 1, `no call to the model: sent ${JSON.stringify(h.sent)}, handoffs ${JSON.stringify(h.handoffs)}`);
  const prompt = JSON.stringify(h.calls[0].body);
  assert.match(prompt, /Você prospecta mantenedores de polos/);
  assert.match(prompt, /Objetivo da campanha: Marcar uma demonstração/);
  assert.match(prompt, /Confira se fala com quem decide/);
  assert.deepEqual(h.sent, ['Você é a pessoa que decide sobre o sistema dos polos?']);
  assert.deepEqual(h.handoffs, []);
});
test('campaign: without a campaign in its window, or with the agent turned off, the agent of the number answers as before', async () => {
  const h = campaignHarness();
  h.state.campaign = null;
  assert.equal((await h.service.findAgentForTicket(h.ticket)).id, 1);
  h.state.responses.push(h.response('Posso ajudar com os cursos.'));
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.doesNotMatch(JSON.stringify(h.calls[0].body), /Objetivo da campanha|prospecta mantenedores/);
  const off = campaignHarness(); off.prospect.active = false;
  assert.equal((await off.service.findAgentForTicket(off.ticket)).id, 1);
});
test('campaign: the brief goes only to the agent of the campaign, never to another agent of the same conversation', async () => {
  const h = campaignHarness();
  h.state.responses.push(h.response('Olá.'));
  await h.service.respond(h.agent, { ticket: h.ticket, history: [{ role: 'user', content: 'oi' }] });
  assert.doesNotMatch(JSON.stringify(h.calls[0].body), /Objetivo da campanha/);
});
test('campaign: no API key for the agent of the campaign: the person is told and the team takes the conversation', async () => {
  const h = campaignHarness(); h.prospect.apiKey = '';
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.equal(h.calls.length, 0); assert.equal(h.sent.length, 1); assert.deepEqual(h.handoffs, ['ia_indisponivel']);
});
test('campaign: "não tenho interesse" to the agent of the campaign stops the automation without the model', async () => {
  const h = campaignHarness(); h.inbound.body = 'Não tenho interesse.';
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.equal(h.calls.length, 0); assert.equal(h.sent.length, 0); assert.equal(h.ticket.contact.optOut, true); assert.equal(h.ticket.aiActive, false);
});
test('economical defaults require explicit admin activation of follow-up, FAQ and scholarships', () => {
  const p = policy.policyOf(null);
  assert.equal(p.followUp.enabled, false);
  assert.equal(p.readyAnswers, false);
  assert.equal(p.simulateScholarship, false);
  assert.equal(p.guideSale, true);
  assert.equal(policy.policyOf({ followUp: { enabled: true, minutes: -10 } }).followUp.minutes, 5);
  assert.equal(policy.policyOf({ followUp: { minutes: Infinity } }).followUp.minutes, 30);
});
test('follow-up cadence: up to three retakes, legacy single retake kept, after-last defaults to waiting', () => {
  const legacy = policy.followUpOf({ followUp: { enabled: true, minutes: 40, message: 'Oi?' } });
  assert.deepEqual(legacy.steps, [{ minutes: 40, message: 'Oi?' }]);
  assert.equal(legacy.afterLast, 'nada');
  const many = policy.followUpOf({ followUp: { enabled: true, afterLast: 'equipe', steps: [{ minutes: 10, message: 'a' }, { minutes: 2000, message: '' }, { minutes: 60, message: 'c' }, { minutes: 90, message: 'd' }] } });
  assert.equal(many.steps.length, 3);
  assert.equal(many.steps[1].minutes, 1380);
  assert.ok(many.steps[1].message.length > 0);
  assert.equal(many.minutes, 10);
  assert.equal(many.afterLast, 'equipe');
  assert.equal(policy.followUpOf({ followUp: { afterLast: 'outra coisa' } }).afterLast, 'nada');
});
test('missing next step is specific; existing questions and handoff markers are preserved', () => {
  assert.equal(policy.withNextStep('Certo.', [{ key: 'cidade', label: 'Cidade' }], true), 'Certo.\n\nEm qual cidade você quer estudar?');
  assert.equal(policy.withNextStep('Qual curso?', [], true), 'Qual curso?');
  assert.equal(policy.withNextStep('[HANDOFF]', [], true), '[HANDOFF]');
  assert.equal(policy.withNextStep('Certo.', [], false), 'Certo.');
});
test('opt-out recognizes refusal without treating matrícula cancellation queries as opt-out', () => {
  for (const text of ['SAIR', 'Não tenho interesse.', 'Não quero receber mais mensagens', 'pare de me enviar mensagens']) assert.ok(policy.wantsToStop(text), text);
  assert.equal(policy.wantsToStop('Como cancelar minha matrícula?'), false);
});
test('provider usage includes all Anthropic cache tokens and avoids counting OpenAI cache twice', () => {
  assert.deepEqual(policy.usageCounts({ input_tokens: 10, cache_read_input_tokens: 80, cache_creation_input_tokens: 20, output_tokens: 5 }), { input: 110, output: 5, cacheRead: 80, cacheWrite: 20 });
  assert.deepEqual(policy.usageCounts({ prompt_tokens: 100, prompt_tokens_details: { cached_tokens: 80 }, completion_tokens: 5 }), { input: 100, output: 5, cacheRead: 80, cacheWrite: 0 });
});
const now = Date.now();
const due = { enabled: true, minutes: 30, now, lastInbound: now - 3600000, lastOutbound: now - 1800001, sent: 0, total: 1, active: true, assigned: false, closed: false, optedOut: false };
test('reminder is due after configured silence', () => assert.equal(policy.reminderIsDue(due), true));
for (const [name, patch] of Object.entries({ disabled: { enabled: false }, assigned: { assigned: true }, closed: { closed: true }, optOut: { optedOut: true }, alreadyReminded: { sent: 1 }, cadenceDone: { sent: 3, total: 3 }, inactive: { active: false }, recentReply: { lastOutbound: now - 1000 }, inboundLast: { lastInbound: now - 1000 }, expiredWindow: { lastInbound: now - 24 * 3600000 }, unknownInbound: { lastInbound: 0 } })) {
  test(`reminder blocked: ${name}`, () => assert.equal(policy.reminderIsDue({ ...due, ...patch }), false));
}
for (const provider of ['openai', 'anthropic']) {
  test(`${provider}: admin instructions, known context and approved FAQ reach the model`, async () => {
    const h = harness(provider);
    h.state.faq = { title: 'Direito', content: 'O curso tem dez semestres.' };
    h.state.responses.push(h.response('O curso tem dez semestres.'));
    const r = await h.service.respond(h.agent, { ticket: h.ticket, history: [{ role: 'user', content: 'Direito' }], collected: { nome: 'Ana' }, summary: 'Interesse em Direito EAD.' });
    const prompt = JSON.stringify(h.calls[0].body);
    assert.match(prompt, /Nunca solicitar CPF/);
    assert.match(prompt, /Não prometer desconto/);
    assert.match(prompt, /Interesse em Direito EAD/);
    assert.match(prompt, /dez semestres/);
    assert.match(r.text, /Qual curso/);
    assert.equal(r.tokens.cacheRead, 20);
    assert.equal(r.tokens.input, 50);
  });
  test(`${provider}: tool flow takeover immediately stops further generation`, async () => {
    const h = harness(provider); h.state.flow = true;
    h.state.responses.push(h.toolCall({ nome: 'Ana' }));
    const r = await h.service.respond(h.agent, { ticket: h.ticket, history: [{ role: 'user', content: 'Ana' }] });
    assert.equal(r.flowStarted, true); assert.equal(r.text, ''); assert.equal(h.calls.length, 1);
  });
  test(`${provider}: qualification preserves answer and includes actual handoff notice`, async () => {
    const h = harness(provider);
    h.state.responses.push(h.toolCall({ nome: 'Ana', curso: 'Direito' }), h.response('Os dados estão registrados.'));
    const r = await h.service.respond(h.agent, { ticket: h.ticket, history: [{ role: 'user', content: 'Ana, quero Direito' }] });
    // the answer is kept, ends in no question, and the notice that a consultant continues goes as its own message (handoffText)
    assert.equal(r.qualified, true); assert.match(r.text, /dados estão registrados/); assert.equal(r.text.includes('?'), false);
    assert.match(r.handoffText, /consultor/); assert.equal(r.text.includes(r.handoffText), false);
    assert.equal(h.calls.length, 2);
  });
  test(`${provider}: budget is checked before each tool round`, async () => {
    const h = harness(provider); h.agent.dailyTokenCap = 40;
    h.state.responses.push(h.toolCall({ nome: 'Ana' }));
    await assert.rejects(h.service.respond(h.agent, { ticket: h.ticket, history: [{ role: 'user', content: 'Ana' }] }), /ERR_AI_TOKEN_CAP/);
    assert.equal(h.calls.length, 1);
  });
}
test('simple mode: course, polo and scholarship rules only with the course or polo tools on; the identity comes from the company', async () => {
  const ask = async persona => {
    const h = harness(); h.agent.persona = { ...h.agent.persona, ...persona }; h.agent.systemPrompt = '';
    h.state.responses.push(h.response('Posso ajudar com os documentos.'));
    await h.service.respond(h.agent, { ticket: h.ticket, history: [{ role: 'user', content: 'Preciso de uma declaração' }] });
    return JSON.stringify(h.calls[0].body);
  };
  const off = await ask({ tools: { buscar_curso: false, listar_polos: false } });
  assert.doesNotMatch(off, /preços, cursos e polos/);
  assert.doesNotMatch(off, /regressão de bolsa/);
  assert.doesNotMatch(off, /assistente de matrículas de uma instituição de ensino superior/);
  assert.match(off, /Cruzeiro do Sul Virtual/);
  assert.match(off, /Nunca invente valores, datas ou condições/);
  const on = await ask({});
  assert.match(on, /preços, cursos e polos/);
  assert.match(on, /regressão de bolsa/);
  const polosOnly = await ask({ tools: { buscar_curso: false, listar_polos: true } });
  assert.match(polosOnly, /preços, cursos e polos/);
});
test('simple mode: an agent of companies (persona.catalog = false) gets no list of courses and is never corrected as if it invented one', async () => {
  const ask = async persona => {
    const h = harness(); h.agent.persona = { ...h.agent.persona, ...persona, tools: { buscar_curso: false, listar_polos: false } };
    h.state.offered = [{ name: 'Pedagogia', level: 'Graduação', modality: 'EAD' }];
    h.state.responses.push(h.response('Entendi. Hoje vocês atendem quem procura Administração e Direito pelo WhatsApp?'));
    const r = await h.service.respond(h.agent, { ticket: h.ticket, history: [{ role: 'user', content: 'Temos 3 polos de Administração e Direito' }] });
    return { payload: JSON.stringify(h.calls[0].body), text: r.text };
  };
  const b2b = await ask({ catalog: false });
  assert.doesNotMatch(b2b.payload, /Cursos que a instituição oferece/);
  assert.match(b2b.text, /Administração e Direito pelo WhatsApp/);
  // the same answer from an agent of the school: the list goes to the prompt and the course it named is corrected
  const school = await ask({});
  assert.match(school.payload, /Cursos que a instituição oferece/);
  assert.match(school.text, /não oferece o curso/);
});
test('data left from an earlier attendance does not hand over on the first message, and the question is kept', async () => {
  const h = harness(); h.state.responses.push(h.response('Que bom te ver de novo! Quer continuar de onde paramos?'));
  const r = await h.service.respond(h.agent, { ticket: h.ticket, history: [{ role: 'user', content: 'Oi' }], collected: { nome: 'Ana', curso: 'Direito' } });
  assert.equal(r.qualified, false); assert.equal(r.handoffText || null, null); assert.match(r.text, /continuar de onde paramos\?/);
});
test('a voice note that cannot be heard asks to write, without calling the model', async () => {
  const h = harness(); const voice = { id: 'v1', fromMe: false, body: '[áudio]', voice: true, createdAt: new Date() };
  h.state.burst = [voice]; h.state.history = [voice]; h.state.latest = voice;
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.equal(h.calls.length, 0); assert.equal(h.sent.length, 1); assert.match(h.sent[0], /não consigo ouvir/i); assert.deepEqual(h.handoffs, []);
});
test('ready FAQ uses no API key or paid request only when explicitly enabled', async () => {
  const h = harness(); h.agent.apiKey = ''; h.agent.persona.readyAnswers = true; h.state.faq = { title: 'Curso', content: 'Informação aprovada.' };
  const r = await h.service.respond(h.agent, { ticket: null, sandbox: true, history: [{ role: 'user', content: 'Curso' }] });
  assert.equal(h.calls.length, 0); assert.equal(r.tokens.input, 0); assert.match(r.text, /Informação aprovada/);
});
// FAQ "ação ao responder": the ready answer goes, then the conversation stays, goes to the team or ends (no model call in any case)
for (const [action, check] of [
  ['responder', h => { assert.deepEqual(h.handoffs, []); assert.deepEqual(h.ends, []); assert.match(h.sent[0], /\?$/); }],
  ['transferir', h => { assert.deepEqual(h.handoffs, ['faq']); assert.deepEqual(h.ends, []); assert.equal(h.sent[0], 'Resposta aprovada.'); }],
  ['encerrar', h => { assert.deepEqual(h.handoffs, []); assert.deepEqual(h.ends, ['resposta pronta: Boleto']); assert.equal(h.sent[0], 'Resposta aprovada.'); }]
]) test(`ready FAQ with action "${action}"`, async () => {
  const h = harness(); h.agent.persona.readyAnswers = true; h.inbound.body = 'Boleto';
  h.state.faq = { title: 'Boleto', content: 'Resposta aprovada.', faqAction: action };
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.equal(h.calls.length, 0); assert.equal(h.sent.length, 1); assert.equal(h.ticket.aiTurns, 1);
  check(h);
});
test('offenses at the limit hand off to the team without calling the model', async () => {
  const h = harness(); h.inbound.body = 'Seu idiota'; h.ticket.aiOffenses = 1;
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.equal(h.calls.length, 0); assert.deepEqual(h.handoffs, ['ofensas']); assert.equal(h.ticket.aiOffenses, 2); assert.equal(h.sent.length, 1);
});
test('an offense below the limit is answered normally with the respect rule in the prompt', async () => {
  const h = harness(); h.inbound.body = 'Seu idiota, quero Direito'; h.state.responses.push(h.response('Claro, posso ajudar com Direito.'));
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.equal(h.calls.length, 1); assert.deepEqual(h.handoffs, []); assert.equal(h.ticket.aiOffenses, 1);
  assert.match(JSON.stringify(h.calls[0].body), /palavras ofensivas/);
});
test('no offense: no respect rule in the prompt and no count', async () => {
  const h = harness(); h.state.responses.push(h.response('Posso ajudar com Direito.'));
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.doesNotMatch(JSON.stringify(h.calls[0].body), /palavras ofensivas/); assert.equal(h.ticket.aiOffenses, undefined);
});
test('blank model output informs lead and hands off instead of silently ending', async () => {
  const h = harness(); h.state.responses.push(h.response(''));
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.equal(h.sent.length, 1); assert.match(h.sent[0], /atendentes/); assert.deepEqual(h.handoffs, ['sem_resposta']);
});
test('API error informs lead and assigns human follow-up', async () => {
  const h = harness(); h.state.responses.push(new Error('API unavailable'));
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.equal(h.sent.length, 1); assert.deepEqual(h.handoffs, ['sem_resposta']);
});
for (const phrase of ['Quero falar com um consultor', 'quero falar com uma pessoa']) test(`human request bypasses model and FAQ: ${phrase}`, async () => {
  const h = harness(); h.inbound.body = phrase;
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.equal(h.calls.length, 0); assert.deepEqual(h.handoffs, ['pedido']);
});
test('an agent whose script was never published does not answer: the team takes the conversation, no model', async () => {
  const h = harness(); h.state.flows = [{ status: 'draft', name: 'Comercial', description: 'Faz toda a qualificação do lead' }];
  h.inbound.body = 'Gostaria de saber sobre os cursos na área da saúde';
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.equal(h.calls.length, 0); assert.deepEqual(h.handoffs, ['sem_roteiro']); assert.equal(h.sent.length, 1);
});
test('a draft made from an agent that answers by the form, or a published script, changes nothing', async () => {
  for (const flows of [[{ status: 'draft', name: 'Matrículas (em blocos)', description: 'Convertido do agente de prompt único' }], [{ status: 'draft', name: 'Matrículas (roteiro aprendido)', description: '' }], [{ status: 'draft', name: 'x' }, { status: 'published', name: 'y' }]]) {
    const h = harness(); h.state.flows = flows; h.inbound.body = 'Quero falar com um consultor';
    await h.service.runAiForTicket(h.ticket.id, h.say);
    assert.deepEqual(h.handoffs, ['pedido']);
  }
});
test('refusal persists opt-out and disables automation without using tokens', async () => {
  const h = harness(); h.inbound.body = 'Não tenho interesse.';
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.equal(h.calls.length, 0); assert.equal(h.ticket.contact.optOut, true); assert.equal(h.ticket.aiActive, false);
});
test('OpenAI refreshes rolling memory after four replies and carries previous summary', async () => {
  const h = harness(); h.ticket.aiTurns = 3; h.ticket.aiSummary = 'Busca EAD';
  h.state.history = [h.inbound, { fromMe: true, body: 'Qual cidade?' }, { fromMe: false, body: 'Porto Velho' }, { fromMe: true, body: 'Qual curso?' }, h.inbound];
  h.state.responses.push(h.response('Vamos continuar?'), h.response('Busca Direito EAD em Porto Velho.'));
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.equal(h.calls.length, 2); assert.match(JSON.stringify(h.calls[1].body), /Busca EAD/);
  assert.equal(h.ticket.aiSummary, 'Busca Direito EAD em Porto Velho.'); assert.equal(h.usages[1].kind, 'summary');
});

function followUpHarness() {
  const sent = [], handoffs = [];
  const state = { flow: false, lead: null, open: true, claims: 0, claimed: false, afterClaim: null };
  const ticket = { id: 10, contactId: 20, aiActive: true, status: 'pending', chatbotNodeId: -1, updatedAt: new Date(), contact: {}, whatsapp: { businessHours: 'configured' } };
  const inbound = { id: 'in', body: 'Quero Direito', fromMe: false, createdAt: new Date(Date.now() - 3600000) };
  const outbound = { id: 'out', fromMe: true, createdAt: new Date(Date.now() - 2400000) };
  state.latest = outbound;
  const agent = { persona: { followUp: { enabled: true, minutes: 30, message: 'Quer continuar sua matrícula?' } } };
  const service = isolated('services/AiServices/FollowUp.js', {
    '../../models/Ticket': { update: async (_patch, opts) => {
      state.claims++;
      assert.equal(opts.where.lastMessageId, outbound.id);
      if (state.claimed) return [0];
      state.claimed = true;
      if (state.afterClaim) state.afterClaim();
      return [1];
    } },
    '../../models/Lead': { findAll: async () => state.lead ? [{ id: 1, wonAt: null, lostAt: null, ...state.lead }] : [], findOne: async () => state.lead },
    '../../models/ChatFlowRun': { count: async () => state.flow ? 1 : 0 },
    '../../models/Message': { findOne: async opts => opts.where.fromMe === false ? inbound : state.latest },
    '../TicketServices/ShowTicketService': async () => ticket,
    '../AutomationServices/BusinessHours': { isWithinBusinessHours: () => state.open },
    './RunAiAgent': { findAgentForTicket: async () => agent },
    './Handoff': { handoffToHuman: async (_id, _agent, reason) => handoffs.push(reason) }
  });
  return { state, ticket, inbound, agent, sent, handoffs, run: (say = async (_t, text) => sent.push(text)) => service.remindAiTicket(10, say) };
}
test('concurrent reminder workers claim once and send once', async () => {
  const h = followUpHarness(); await Promise.all([h.run(), h.run()]);
  assert.equal(h.sent.length, 1); assert.equal(h.sent[0], 'Quer continuar sua matrícula?');
});
for (const mode of ['outsideHours', 'activeFlow', 'won', 'lost', 'optOut', 'alreadyReminded', 'classicMenu']) {
  test(`actual reminder respects ${mode}`, async () => {
    const h = followUpHarness();
    if (mode === 'outsideHours') h.state.open = false;
    if (mode === 'activeFlow') h.state.flow = true;
    if (mode === 'won') h.state.lead = { wonAt: new Date() };
    if (mode === 'lost') h.state.lead = { lostAt: new Date() };
    if (mode === 'optOut') h.ticket.contact.optOut = true;
    if (mode === 'alreadyReminded') { h.ticket.botReminderAt = new Date(); h.ticket.botReminderCount = 1; }
    if (mode === 'classicMenu') h.ticket.chatbotNodeId = 3;
    await h.run(); assert.equal(h.sent.length, 0); assert.equal(h.state.claims, 0);
  });
}
test('cadence: the second retake goes out after its own wait and claims the next count', async () => {
  const h = followUpHarness();
  h.agent.persona.followUp = { enabled: true, steps: [{ minutes: 10, message: 'Primeira' }, { minutes: 30, message: 'Segunda' }] };
  h.ticket.botReminderCount = 1;
  await h.run();
  assert.deepEqual(h.sent, ['Segunda']);
  assert.equal(h.handoffs.length, 0);
});
test('cadence: the second retake waits while its time has not passed', async () => {
  const h = followUpHarness();
  h.agent.persona.followUp = { enabled: true, steps: [{ minutes: 10, message: 'Primeira' }, { minutes: 60, message: 'Segunda' }] };
  h.ticket.botReminderCount = 1;
  await h.run();
  assert.equal(h.sent.length, 0); assert.equal(h.state.claims, 0);
});
test('cadence: after the last retake the team takes over when chosen', async () => {
  const h = followUpHarness();
  h.agent.persona.followUp = { enabled: true, afterLast: 'equipe', steps: [{ minutes: 30, message: 'Última' }] };
  await h.run();
  assert.deepEqual(h.sent, ['Última']);
  assert.deepEqual(h.handoffs, ['sem_resposta']);
});
test('inbound arriving during reminder claim cancels delivery', async () => {
  const h = followUpHarness(); h.state.afterClaim = () => { h.state.latest = h.inbound; };
  await h.run(); assert.equal(h.sent.length, 0);
});
test('human assignment during reminder claim cancels delivery', async () => {
  const h = followUpHarness(); h.state.afterClaim = () => { h.ticket.userId = 7; };
  await h.run(); assert.equal(h.sent.length, 0);
});
test('ambiguous reminder delivery hands off without retrying and duplicating charges', async () => {
  const h = followUpHarness();
  await assert.rejects(h.run(async () => { throw new Error('delivery timeout'); }), /delivery timeout/);
  await h.run(); assert.equal(h.sent.length, 0); assert.deepEqual(h.handoffs, ['sem_resposta']);
});
test('ticket query includes opt-out and business hours needed by automation guards', async () => {
  let query;
  const mocks = { '../../models/Ticket': { findByPk: async (_id, opts) => { query = opts; return {}; } } };
  for (const model of ['Contact', 'User', 'Queue', 'Whatsapp', 'Tag']) mocks[`../../models/${model}`] = class {};
  const service = isolated('services/TicketServices/ShowTicketService.js', mocks).default;
  await service(10);
  assert.ok(query.include.find(i => i.as === 'contact').attributes.includes('optOut'));
  assert.ok(query.include.find(i => i.as === 'whatsapp').attributes.includes('businessHours'));
});
test('scholarship tool is disabled by default and cannot use an invented percentage', async () => {
  let catalogReads = 0;
  const mocks = {
    '../../models/Course': { findAll: async () => { catalogReads++; return [{ name: 'Direito', monthlyFee: 1000 }]; } },
    '../../helpers/sqlDialect': { isPg: () => true },
    '../CrmServices/LeadCore': { addActivity: async () => {} },
    './Kb': { norm: text => text.toLowerCase() }
  };
  for (const model of ['Polo', 'Lead', 'Ticket', 'AiAgent']) mocks[`../../models/${model}`] = {};
  const tools = isolated('services/AiServices/Tools.js', mocks);
  const stage = { hooks: ['commercial'], tools: [], fields: [], http: [], steps: [], outcomes: [{ id: 'sem_historico', when: 'a pessoa não tem o histórico' }] };
  const exit = tools.stageToolDefs(stage).find(t => t.name === 'escolher_resultado');
  assert.deepEqual(exit.input_schema.properties.resultado.enum, ['sem_historico']);
  const stageContext = { agent: { persona: {} }, stage, dryRun: true, collected: {} };
  await tools.runTool('escolher_resultado', { resultado: 'sem_historico' }, stageContext);
  assert.equal(stageContext.exit, 'sem_historico');
  assert.ok((await tools.runTool('simular_bolsa', { percentual_bolsa: 90 }, stageContext)).erro);

  const agent = { persona: {} };
  const ctx = { agent, ticket: null, dryRun: true, collected: {}, userText: 'Tenho interesse.' };
  assert.equal(tools.toolDefs(agent).some(t => t.name === 'simular_bolsa'), false);
  assert.ok((await tools.runTool('simular_bolsa', { curso: 'Direito', percentual_bolsa: 90 }, ctx)).erro);
  agent.persona.simulateScholarship = true;
  assert.ok((await tools.runTool('simular_bolsa', { curso: 'Direito', percentual_bolsa: 90 }, ctx)).erro);
  assert.equal(catalogReads, 0);
  ctx.userText = 'Como fica com 20%?';
  const result = await tools.runTool('simular_bolsa', { curso: 'Direito', percentual_bolsa: 20 }, ctx);
  assert.equal(result.mensalidade_estimada, 800); assert.match(result.aviso, /Estimativa/);
});
test('reply from model is discarded if a human assumes the conversation', async () => {
  const h = harness();
  const answer = h.response('Você pode se matricular.');
  Object.defineProperty(answer, 'usage', { get() { h.ticket.userId = 7; return { prompt_tokens: 50 }; } });
  h.state.responses.push(answer);
  await h.service.runAiForTicket(h.ticket.id, h.say);
  assert.equal(h.sent.length, 0); assert.equal(h.handoffs.length, 0);
});

test('Gemini: tool round trip with the key in the header, the model turn sent back as it came and the usage counted', async () => {
  const h = harness('gemini', 'gemini-2.5-flash');
  h.state.responses.push(h.toolCall({ nome: 'Ana', curso: 'Direito' }), h.response('Ótimo, já anotei. Qual sua cidade?'));
  const result = await h.service.respond(h.agent, { ticket: h.ticket, history: [{ role: 'user', content: 'Sou a Ana e quero Direito.' }], collected: {} });
  assert.equal(h.calls.length, 2);
  assert.match(h.calls[0].url, /generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-2\.5-flash:generateContent$/);
  assert.doesNotMatch(h.calls[0].url, /key=/);
  assert.equal(h.calls[0].config.headers['x-goog-api-key'], 'test-key');
  assert.ok(h.calls[0].config.timeout > 0);
  assert.ok(h.calls[0].body.systemInstruction.parts[0].text.length > 0);
  assert.equal(h.calls[0].body.tools[0].functionDeclarations[0].name, 'salvar_lead');
  const second = h.calls[1].body.contents;
  assert.deepEqual(second[second.length - 2], { role: 'model', parts: [{ functionCall: { name: 'salvar_lead', args: { nome: 'Ana', curso: 'Direito' } }, thoughtSignature: 'assinatura' }] });
  assert.equal(second[second.length - 1].parts[0].functionResponse.name, 'salvar_lead');
  assert.equal(h.state.toolRuns, 1);
  assert.deepEqual(result.tools, ['salvar_lead']);
  // name and course complete the data: the agent qualifies (the closing question is dropped, the team continues)
  assert.match(result.text, /já anotei/);
  assert.equal(result.qualified, true);
  assert.deepEqual(result.tokens, { input: 100, output: 10, cacheRead: 20 });
  // the budget (callWithBudget) receives the usage already in the shape the accounting reads
  assert.deepEqual(policy.usageCounts(h.usages[1].usage), { input: 50, output: 10, cacheRead: 20, cacheWrite: 0 });
});

test('Gemini: the daily cap stops the agent before any call', async () => {
  const h = harness('gemini', 'gemini-2.5-flash');
  h.state.used = h.agent.dailyTokenCap;
  await assert.rejects(h.service.respond(h.agent, { ticket: h.ticket, history: [{ role: 'user', content: 'Oi' }], collected: {} }), /ERR_AI_TOKEN_CAP/);
  assert.equal(h.calls.length, 0);
});

test('Gemini: a plain answer (summary, rewrite) goes through the same provider', async () => {
  const h = harness('gemini', 'gemini-2.5-flash');
  h.state.responses.push(h.response('Resumo curto.'));
  const out = await h.service.askOnce(h.agent, 'test-key', 'Você resume.', 'Conversa', 200, { kind: 'summary' });
  assert.equal(out.text, 'Resumo curto.');
  assert.equal(h.calls[0].body.systemInstruction.parts[0].text, 'Você resume.');
  assert.equal(h.calls[0].body.generationConfig.maxOutputTokens, 200);
});
