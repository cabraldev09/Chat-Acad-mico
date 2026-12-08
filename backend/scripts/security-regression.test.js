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
  // a token reaches only these (each with the scope of its API v1 route); every other tool is only with a person's account
  const expected = {
    buscar_lead: 'leads:read', ver_lead: 'leads:read', mover_etapa: 'leads:write', atribuir_responsavel: 'leads:write', adicionar_nota: 'notes:write',
    criar_tarefa: 'tasks:write', listar_tarefas: 'tasks:read', concluir_tarefa: 'tasks:write', listar_conversas: 'tickets:read', ler_conversa: 'readings:work',
    ver_funil: 'leads:read', ver_metas: 'indicators:read', ver_indicadores: 'indicators:read'
  };
  assert.deepEqual(Object.fromEntries(MCP_TOOLS.filter(t => t.scope).map(t => [t.name, t.scope])), expected);
  // no tool deletes or sends a message to a lead
  for (const t of MCP_TOOLS) assert.doesNotMatch(t.name, /apagar|excluir|remover_lead|enviar|mandar/i);
  // no tool enrolls: no name, description or scope of a tool writes an enrollment
  for (const t of MCP_TOOLS) assert.doesNotMatch(t.name, /matric/i);
  let ran = 0;
  const run = async () => { ran += 1; return { ok: true }; };
  const reader = { id: 1, scopes: ['leads:read'], poloIds: [1], legacy: false };
  assert.deepEqual(toolsFor(reader).map(t => t.name).sort(), ['buscar_lead', 'ver_funil', 'ver_lead']);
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

// ------------------------------------------------------------------ MCP with the person's account (OAuth 2.1)
// The models of OAuth in memory (their static methods replaced): the rules that run are the real ones of the service.
const oauthMemory = () => {
  const { Op } = require('sequelize');
  const db = { clients: [], codes: [], grants: [], tokens: [], seq: 1 };
  const test = (v, c) => {
    if (c === null) return v === null || v === undefined;
    if (c && typeof c === 'object' && !(c instanceof Date)) {
      return Object.getOwnPropertySymbols(c).every(op => {
        const n = x => (x instanceof Date ? x.getTime() : x);
        if (op === Op.lt) return v != null && n(v) < n(c[op]);
        if (op === Op.gte) return v != null && n(v) >= n(c[op]);
        throw new Error('op');
      });
    }
    return v === c;
  };
  const match = (r, w = {}) => Object.keys(w).every(k => test(r[k], w[k]));
  const patch = (Model, name) => {
    const rows = () => db[name];
    const wrap = d => {
      const r = { createdAt: new Date(), ...d };
      r.set = p => Object.assign(r, p); r.save = async () => r; r.destroy = async () => { db[name] = rows().filter(x => x !== r); };
      return r;
    };
    Object.assign(Model, {
      create: async d => { const r = wrap({ id: db.seq++, ...d }); rows().push(r); return r; },
      bulkCreate: async l => l.map(d => { const r = wrap({ id: db.seq++, ...d }); rows().push(r); return r; }),
      findOne: async o => rows().find(r => match(r, o.where)) || null,
      findByPk: async id => rows().find(r => r.id === Number(id)) || null,
      findAll: async o => rows().filter(r => match(r, o.where)),
      count: async o => rows().filter(r => match(r, o.where)).length,
      update: async (p, o) => { const hit = rows().filter(r => match(r, o.where)); hit.forEach(r => Object.assign(r, p)); return [hit.length]; },
      destroy: async o => { db[name] = rows().filter(r => !match(r, o.where)); }
    });
  };
  patch(require('../dist/models/McpOAuthClient').default, 'clients');
  patch(require('../dist/models/McpOAuthCode').default, 'codes');
  patch(require('../dist/models/McpOAuthGrant').default, 'grants');
  patch(require('../dist/models/McpOAuthToken').default, 'tokens');
  require('../dist/models/User').default.findByPk = async id => (Number(id) === 5 ? { id: 5, profile: 'user', role: 'consultor', coordArea: null } : null);
  return db;
};

test('MCP OAuth: PKCE obrigatório, endereço exato, código de um uso e reuso de refresh derruba a conexão', async () => {
  const crypto = require('crypto');
  process.env.PUBLIC_URL = 'https://api.exemplo.test';
  const db = oauthMemory();
  const OAuth = require('../dist/services/McpServices/OAuth');
  const REDIRECT = 'https://claude.ai/api/mcp/auth_callback';
  // only https or loopback, no fragment, no custom scheme
  for (const bad of ['http://exemplo.com/cb', 'https://x.com/cb#f', 'javascript:alert(1)', 'cursor://cb', 'https://u:p@x.com/']) assert.equal(OAuth.validRedirectUri(bad), false, bad);
  assert.equal(OAuth.validRedirectUri('http://127.0.0.1:4000/cb'), true);
  assert.deepEqual(OAuth.authorizationServerMetadata().code_challenge_methods_supported, ['S256']);
  const reg = await OAuth.registerClient({ client_name: 'Claude', redirect_uris: [REDIRECT] });
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const q = { response_type: 'code', client_id: reg.client_id, redirect_uri: REDIRECT, state: 's', code_challenge: challenge, code_challenge_method: 'S256' };
  // a different address is never a place to send the person (not redirectable)
  await assert.rejects(OAuth.checkAuthorize({ ...q, redirect_uri: REDIRECT + 'x' }), e => e.error === 'invalid_request' && e.redirectable === false);
  await assert.rejects(OAuth.checkAuthorize({ ...q, code_challenge: undefined }), e => e.error === 'invalid_request' && e.redirectable === true);
  await assert.rejects(OAuth.checkAuthorize({ ...q, code_challenge_method: 'plain' }), e => e.error === 'invalid_request');
  const back = new URL(await OAuth.approve(await OAuth.checkAuthorize(q), 5));
  const code = back.searchParams.get('code');
  const body = { client_id: reg.client_id, code, redirect_uri: REDIRECT, code_verifier: verifier };
  await assert.rejects(OAuth.exchangeCode({ ...body, code_verifier: undefined }), e => e.error === 'invalid_request');
  await assert.rejects(OAuth.exchangeCode({ ...body, code_verifier: crypto.randomBytes(32).toString('base64url') }), e => e.error === 'invalid_grant');
  await assert.rejects(OAuth.exchangeCode({ ...body, redirect_uri: 'https://claude.ai/outro' }), e => e.error === 'invalid_grant');
  const t = await OAuth.exchangeCode(body);
  assert.ok(await OAuth.authenticateAccess(t.access_token));
  // nothing secret is stored as given
  assert.ok(!JSON.stringify(db).includes(t.access_token) && !JSON.stringify(db).includes(code));
  // the same code again: refused, and the connection it made falls
  await assert.rejects(OAuth.exchangeCode(body), e => e.error === 'invalid_grant');
  assert.equal(await OAuth.authenticateAccess(t.access_token), null);
  // a new connection: rotation, then reuse of the old refresh token takes the whole connection down
  const back2 = new URL(await OAuth.approve(await OAuth.checkAuthorize(q), 5));
  const t2 = await OAuth.exchangeCode({ ...body, code: back2.searchParams.get('code') });
  const t3 = await OAuth.refresh({ client_id: reg.client_id, refresh_token: t2.refresh_token });
  assert.equal(await OAuth.authenticateAccess(t2.access_token), null);
  await assert.rejects(OAuth.refresh({ client_id: reg.client_id, refresh_token: t2.refresh_token }), e => e.error === 'invalid_grant');
  assert.equal(await OAuth.authenticateAccess(t3.access_token), null);
  // an expired access token is no access
  const back3 = new URL(await OAuth.approve(await OAuth.checkAuthorize(q), 5));
  const t4 = await OAuth.exchangeCode({ ...body, code: back3.searchParams.get('code') });
  db.tokens.filter(x => x.kind === 'access').forEach(x => { x.expiresAt = new Date(Date.now() - 1000); });
  assert.equal(await OAuth.authenticateAccess(t4.access_token), null);
});

test('MCP com a conta: o perfil decide as ferramentas; lead de outro polo não existe', async () => {
  const { refusalOf, toolByName } = require('../dist/services/McpServices/Catalog');
  const user = (role, scopes = ['mcp:read', 'mcp:write']) => ({ kind: 'user', userId: 5, role, scopes, grantId: 1 });
  for (const role of ['consultor', 'tutor', 'relacionamento']) {
    for (const name of ['criar_agente', 'desligar_agente', 'ligar_desligar_automacao', 'agendar_post_rascunho']) assert.equal(refusalOf(user(role), toolByName(name)), 'ERR_MCP_ROLE', `${role} ${name}`);
  }
  // nothing turns an agent on or publishes it through the MCP (only on its screen); testing an agent spends tokens: it needs "mcp:write"
  assert.equal(toolByName('publicar_e_ativar_agente'), undefined);
  assert.equal(refusalOf(user('coordenacao', ['mcp:read']), toolByName('testar_agente')), 'ERR_MCP_READ_ONLY');
  assert.equal(refusalOf(user('relacionamento'), toolByName('transferir_conversa')), 'ERR_MCP_ROLE');
  assert.equal(refusalOf(user('coordenacao'), toolByName('criar_agente')), null);
  assert.equal(refusalOf(user('coordenacao', ['mcp:read']), toolByName('criar_agente')), 'ERR_MCP_READ_ONLY');
  // a token never manages agents, automations or posts
  assert.equal(refusalOf({ kind: 'token', tokenId: 1, scopes: ['leads:write'], poloIds: null }, toolByName('criar_agente')), 'ERR_MCP_ACCOUNT_ONLY');
  // the lead out of reach answers as a lead that does not exist
  const Lead = require('../dist/models/Lead').default;
  const findOne = Lead.findOne;
  Lead.findOne = async () => null;
  try {
    const { leadFor } = require('../dist/services/McpServices/Tools');
    const admin = { user: { id: '1', profile: 'admin' }, mcpCaller: { ...user('admin'), userId: 1 } };
    await assert.rejects(leadFor(admin, 8, 'read'), e => e.message === 'ERR_LEAD_NOT_FOUND');
    await assert.rejects(leadFor(admin, 'abc', 'write'), e => e.message === 'ERR_LEAD_NOT_FOUND');
  } finally {
    Lead.findOne = findOne;
  }
});
