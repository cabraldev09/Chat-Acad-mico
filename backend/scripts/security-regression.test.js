const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { signedFileUrl, verifyFileToken } = require('../dist/helpers/SignedFile');
const auth = require('../dist/config/auth').default;
const { inMessagingWindow, validateTemplate } = require('../dist/services/OutboundServices/Policy');
const { eligibleForAssignment } = require('../dist/services/AutomationServices/AssignmentPolicy');
const { validateOperationSetting } = require('../dist/helpers/OperationSettings');

test('file capability is limited to one file and expires', () => {
  const url = new URL(signedFileUrl('contract.pdf', 'message-1'), 'http://localhost');
  const token = url.searchParams.get('access');
  assert.equal(verifyFileToken(token, 'contract.pdf').messageId, 'message-1');
  assert.throws(() => verifyFileToken(token, 'another.pdf'));
  assert.throws(() => verifyFileToken(token, '../contract.pdf'));
  const expired = jwt.sign({ purpose: 'file', file: 'contract.pdf' }, auth.secret, { expiresIn: -1 });
  assert.throws(() => verifyFileToken(expired, 'contract.pdf'));
});
test('access JWT cannot be reused as a file capability', () => {
  const token = jwt.sign({ id: 1 }, auth.secret);
  assert.throws(() => verifyFileToken(token, 'contract.pdf'));
});
test('the credentials/secrets guard admits only the administrator, not coordination', () => {
  const isSystemAdmin = require('../dist/middleware/isSystemAdmin').default;
  const admitted = user => { let passed = false; isSystemAdmin({ user }, {}, () => { passed = true; }); return passed; };
  assert.equal(admitted({ profile: 'admin' }), true);
  assert.equal(admitted({ role: 'admin' }), true);
  for (const user of [{ role: 'coordenacao' }, { role: 'coordenacao', coordArea: 'academica' }, { role: 'consultor' }, { role: 'tutor' }, {}]) {
    assert.throws(() => admitted(user), e => e.statusCode === 403 && e.message === 'ERR_NO_PERMISSION');
  }
});
test('Meta window checks all channels and the exact boundary', () => {
  const now = Date.now();
  for (const channel of ['whatsapp_cloud', 'instagram', 'messenger']) {
    assert.equal(inMessagingWindow(channel, null, now), false);
    assert.equal(inMessagingWindow(channel, new Date(now - 86400000), now), false);
    assert.equal(inMessagingWindow(channel, new Date(now - 86399000), now), true);
    assert.equal(inMessagingWindow(channel, new Date(now + 1000), now), false);
  }
  assert.equal(inMessagingWindow('telegram', null, now), true);
});
test('template parameters and identifiers must match provider format', () => {
  assert.equal(validateTemplate({ name: 'matricula_2027', language: 'pt_BR', params: ['Ana'] }), true);
  assert.equal(validateTemplate({ name: '../x', language: 'pt_BR', params: [] }), false);
  assert.equal(validateTemplate({ name: 'teste', language: 'pt_BR', params: [123] }), false);
});
test('paused or overloaded consultants do not receive assignments', () => {
  assert.equal(eligibleForAssignment({ acceptsNewTickets: false }, 0), false);
  assert.equal(eligibleForAssignment({ maxOpenTickets: 3 }, 3), false);
  assert.equal(eligibleForAssignment({ maxOpenTickets: 3 }, 2), true);
  assert.equal(eligibleForAssignment({ maxOpenTickets: 0 }, 200), true);
});
test('operation settings reject invalid costs, arbitrary keys and non-booleans', () => {
  for (const value of ['NaN', 'Infinity', '-10', {}, null]) assert.throws(() => validateOperationSetting('ai_daily_usd_cap', value));
  assert.throws(() => validateOperationSetting('ai_openai_key', 'exfiltrate'));
  assert.throws(() => validateOperationSetting('ai_gemini_key', 'exfiltrate'));
  assert.throws(() => validateOperationSetting('outbound_allow_templates', 'yes'));
  assert.equal(validateOperationSetting('outbound_allow_templates', true), 'true');
  assert.equal(validateOperationSetting('outbound_meta_template_usd', '0.02'), '0.02');
});

test('reactive attendance is scoped to the inbound reply and does not leak to workers', async () => {
  const { withReactiveReply, isReactiveReply } = require('../dist/helpers/ReactiveReply');
  assert.equal(isReactiveReply(), false);
  await withReactiveReply(async () => { await Promise.resolve(); assert.equal(isReactiveReply(), true); });
  assert.equal(isReactiveReply(), false);
});

// the AI suggestions come on by default (asked by the company: always tied to the sales process), but always inside daily limits
test('copilot starts on all connections with the AI suggestions on and bounded by daily limits', () => {
  const { defaultConfig, policyFor } = require('../dist/services/CopilotServices/Policy');
  const config = defaultConfig();
  assert.equal(config.enabled, true);
  assert.equal(config.aiEnabled, true);
  assert.ok(config.dailyLimit > 0 && config.userDailyLimit > 0 && config.connectionDailyLimit > 0);
  assert.deepEqual(policyFor(config, 999), { enabled: true, dailyLimit: 50 });
  config.connections['999'] = { enabled: false, dailyLimit: 2 };
  assert.equal(policyFor(config, 999).enabled, false);
  assert.equal(policyFor(config, 1000).enabled, true);
});
test('copilot validates limits and preserves actual enrollment as final step', () => {
  const { defaultConfig, validateConfig } = require('../dist/services/CopilotServices/Policy');
  for (const n of [-1, 1.1, NaN, Infinity, '20', null]) assert.throws(() => validateConfig({ ...defaultConfig(), dailyLimit: n }));
  assert.throws(() => validateConfig({ ...defaultConfig(), enabled: 'true' }));
  assert.throws(() => validateConfig({ ...defaultConfig(), steps: [] }));
  assert.throws(() => validateConfig({ ...defaultConfig(), steps: defaultConfig().steps.reverse() }));
  const config = defaultConfig();
  config.steps.splice(1, 0, { key: 'entry', label: 'Duplicada', instruction: '', message: '' });
  assert.throws(() => validateConfig(config));
  // only the tutoring/community and the referral steps may follow the enrollment
  const late = defaultConfig();
  late.steps.push({ key: 'custom_after', label: 'Depois', instruction: '', message: '' });
  assert.throws(() => validateConfig(late));
  assert.equal(validateConfig({ ...defaultConfig(), dailyLimit: 0 }).dailyLimit, 0);
});
test('copilot manual progress can reopen a detected step but cannot confirm enrollment', () => {
  const { completionOf } = require('../dist/services/CopilotServices/Policy');
  assert.equal(completionOf('entry', true, { entry: false }), false);
  assert.equal(completionOf('entry', false, { entry: true }), true);
  assert.equal(completionOf('enroll', false, { enroll: true }), false);
  assert.equal(completionOf('enroll', true, { enroll: false }), true);
});

// the Gemini key is kept like the others: sealed in the database, hidden from the generic settings, and never in an error text or an address
test('Gemini key is sealed, hidden from generic settings and never echoed in provider errors', async () => {
  const { SEALED_SETTINGS } = require('../dist/helpers/SecretSettings');
  assert.ok(SEALED_SETTINGS.includes('ai_gemini_key'));
  const { explainProviderError } = require('../dist/services/AiServices/Provider');
  const key = 'AIzaSyD0000000000000000000000000000000';
  const f = explainProviderError({ response: { status: 400, data: { error: { message: `API key not valid: ${key}`, status: 'INVALID_ARGUMENT' } } } });
  assert.equal(f.code, 'key_refused');
  assert.doesNotMatch(JSON.stringify(f), /AIzaSy/);
  assert.doesNotMatch(JSON.stringify(explainProviderError({ response: { status: 500, data: { error: { message: `boom ${key}` } } } })), /AIzaSy/);
  const { geminiChat } = require('../dist/services/AiServices/Gemini');
  let seen;
  await geminiChat(async (url, _body, config) => { seen = { url, config }; return { data: { candidates: [{ content: { parts: [{ text: 'ok' }] } }] } }; }, key, { model: 'gemini-2.5-flash', messages: [{ role: 'user', content: 'oi' }] });
  assert.doesNotMatch(seen.url, /AIza|key=/);
  assert.equal(seen.config.headers['x-goog-api-key'], key);
});

test('MCP: each tool asks for the scope of its API v1 route; a token without it is refused before the tool runs', async () => {
  const { handleRpc, toolsFor } = require('../dist/services/McpServices/Protocol');
  const { MCP_TOOLS, leadSummary } = require('../dist/services/McpServices/Catalog');
  const expected = { buscar_lead: 'leads:read', mover_etapa: 'leads:write', criar_tarefa: 'tasks:write', ver_funil: 'leads:read', ver_metas: 'indicators:read', ler_conversa: 'readings:work' };
  assert.deepEqual(Object.fromEntries(MCP_TOOLS.map(t => [t.name, t.scope])), expected);
  // no tool enrolls: no name, description or scope of a tool writes an enrollment
  for (const t of MCP_TOOLS) assert.doesNotMatch(t.name, /matric/i);
  let ran = 0;
  const run = async () => { ran += 1; return { ok: true }; };
  const reader = { id: 1, scopes: ['leads:read'], poloIds: [1], legacy: false };
  assert.deepEqual(toolsFor(reader).map(t => t.name).sort(), ['buscar_lead', 'ver_funil']);
  for (const name of ['mover_etapa', 'criar_tarefa', 'ver_metas', 'ler_conversa']) {
    const out = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { leadId: 1, titulo: 'x', prazo: '2026-12-10T10:00:00Z' } } }, { caller: reader, run });
    assert.equal(out.result.isError, true);
    assert.match(out.result.content[0].text, /ERR_API_TOKEN_SCOPE/);
  }
  assert.equal(ran, 0);
  // the lead that leaves has no personal field, whatever the model carries
  const out = JSON.stringify(leadSummary({ id: 3, name: 'Ana Paula', phone: '5569999990000', email: 'a@b.c', cpf: '12345678909', customFields: { x: 'y' } }));
  for (const leak of ['Ana', '99999', 'a@b', '12345678909', 'customFields']) assert.ok(!out.includes(leak), leak);
});
