import { describe, expect, it } from "vitest";

import { advance, applyFieldOps, buildApiRequest, pickPath, ruleHolds, ApiRequest, Effects } from "../../../src/services/FlowServices/Engine";
import { apiIssues, fieldOpIssues, maskGraphSecrets, restoreGraphSecrets, stripGraphSecrets, validateGraph, Graph } from "../../../src/services/FlowServices/Graph";
import { TEMPLATES, TEMPLATE_GROUPS } from "../../../src/services/FlowServices/Templates";

// effects that record what the flow did, with a lead and an API that answer what the test says
const fakeFx = (opts: { lead?: Record<string, string>; answer?: { ok: boolean; status: number; data?: any } } = {}) => {
  const calls: ApiRequest[] = [];
  const saved: Array<[string, string]> = [];
  const said: string[] = [];
  const fx = {
    say: async (t: string) => { said.push(t); },
    readField: async (f: string) => (opts.lead || {})[f] ?? "",
    saveField: async (f: string, v: string) => { saved.push([f, v]); },
    webhook: async (req: ApiRequest) => { calls.push(req); return opts.answer || { ok: true, status: 200, data: {} }; },
    who: () => ({ name: "Ana Souza", first: "Ana" }),
    close: async () => undefined
  } as unknown as Effects;
  return { fx, calls, saved, said };
};

const graph = (nodes: any[], edges: Array<[string, string, string?]>): Graph => ({
  nodes: nodes.map(([id, type, data]) => ({ id, type, data })),
  edges: edges.map(([source, target, handle], i) => ({ id: `e${i}`, source, target, sourceHandle: handle || null }))
});

describe("bloco Requisição de API", () => {
  it("monta GET com as variáveis codificadas no endereço e sem corpo", async () => {
    const { fx } = fakeFx();
    const req = await buildApiRequest({ method: "get", url: "https://api.exemplo.com/alunos/{{rgm}}?n={{nome}}", body: "{\"x\":1}" }, { rgm: "12 3" }, fx);
    expect(req).toEqual({ url: "https://api.exemplo.com/alunos/12%203?n=Ana%20Souza", method: "GET", headers: {} });
  });

  it("o corpo JSON recebe valores com aspas sem quebrar, e lê campos do lead", async () => {
    const { fx } = fakeFx({ lead: { "lead.course": "Pedagogia" } });
    const req = await buildApiRequest({ method: "POST", url: "https://x.com/a", body: "{\"nome\":\"{{nome}}\",\"curso\":\"{{lead.course}}\",\"obs\":\"{{var:obs}}\"}" }, { obs: "disse \"oi\"\nlinha" }, fx);
    expect(req!.body).toEqual({ nome: "Ana Souza", curso: "Pedagogia", obs: "disse \"oi\"\nlinha" });
  });

  it("corpo vazio fica para o envio padrão; cabeçalhos perigosos e quebras de linha saem", async () => {
    const { fx } = fakeFx();
    const req = await buildApiRequest({ url: "https://x.com/a", headers: [{ name: "Authorization", value: "Bearer abc\r\nX: y" }, { name: "Host", value: "evil" }, { name: "X Key!", value: "1" }] }, {}, fx);
    expect(req).toEqual({ url: "https://x.com/a", method: "POST", headers: { Authorization: "Bearer abcX: y", XKey: "1" } });
  });

  it("guarda o que o sistema respondeu e segue pela saída ok", async () => {
    const { fx, saved } = fakeFx({ answer: { ok: true, status: 200, data: { dados: { situacao: "Ativa", itens: [{ nome: "Curso A" }] } } } });
    const g = graph([["s", "start", {}], ["api", "webhook", { url: "https://x.com/a", map: [{ path: "dados.situacao", field: "situacao" }, { path: "dados.itens.0.nome", field: "curso" }] }], ["ok", "end", {}], ["erro", "end", {}]],
      [["s", "api"], ["api", "ok"], ["api", "erro", "error"]]);
    const step = await advance(g, "s", { nodeId: null, vars: {}, tries: 0 }, fx);
    expect(step.path).toEqual(["s", "api", "ok"]);
    expect(step.state.vars).toMatchObject({ situacao: "Ativa", curso: "Curso A", api_status: "200" });
    expect(saved).toContainEqual(["curso", "Curso A"]);
  });

  it("um erro do sistema vai pela saída de erro, com o código guardado e nada mapeado", async () => {
    const { fx } = fakeFx({ answer: { ok: false, status: 503, data: { situacao: "x" } } });
    const g = graph([["s", "start", {}], ["api", "webhook", { url: "https://x.com/a", map: [{ path: "situacao", field: "situacao" }] }], ["ok", "end", {}], ["erro", "end", {}]],
      [["s", "api"], ["api", "ok"], ["api", "erro", "error"]]);
    const step = await advance(g, "s", { nodeId: null, vars: {}, tries: 0 }, fx);
    expect(step.path).toEqual(["s", "api", "erro"]);
    expect(step.state.vars.api_status).toBe("503");
    expect(step.state.vars.situacao).toBeUndefined();
  });

  it("sem saída de erro ligada, o fluxo segue (como o antigo webhook)", async () => {
    const { fx } = fakeFx({ answer: { ok: false, status: 0 } });
    const g = graph([["s", "start", {}], ["api", "webhook", { url: "https://x.com/a" }], ["ok", "end", {}]], [["s", "api"], ["api", "ok"]]);
    expect((await advance(g, "s", { nodeId: null, vars: {}, tries: 0 }, fx)).path).toEqual(["s", "api", "ok"]);
  });

  it("caminho na resposta: objetos, listas e o que não existe", () => {
    expect(pickPath({ a: { b: [1, { c: "z" }] } }, "a.b.1.c")).toBe("z");
    expect(pickPath({ a: 1 }, "a.b")).toBeUndefined();
    expect(pickPath(null, "a")).toBeUndefined();
  });

  it("validação: o domínio não pode ter variável, o corpo precisa ser JSON e o mapeamento precisa de destino", () => {
    expect(apiIssues({ url: "https://api.x.com/a/{{rgm}}" })).toEqual([]);
    expect(apiIssues({ url: "https://{{host}}/a" }).length).toBe(1);
    expect(apiIssues({ url: "ftp://x.com" }).length).toBe(1);
    expect(apiIssues({ url: "https://x.com", body: "{\"a\": \"{{nome}}\"}" })).toEqual([]);
    expect(apiIssues({ url: "https://x.com", body: "{a: 1" }).length).toBe(1);
    expect(apiIssues({ url: "https://x.com", map: [{ path: "a", field: "" }] }).length).toBe(1);
    expect(apiIssues({ url: "https://x.com", method: "TRACE" }).length).toBe(1);
  });
});

describe("chaves dos cabeçalhos", () => {
  const g = (url: string, value: string): Graph => graph([["api", "webhook", { url, headers: [{ name: "Authorization", value }] }]], []);
  it("aparecem mascaradas, a cópia não leva e a máscara devolvida mantém a chave salva", () => {
    const stored = g("https://x.com/a", "Bearer segredo123");
    const masked = maskGraphSecrets(stored);
    expect(masked.nodes[0].data.headers[0].value).toBe("••••o123");
    expect(stripGraphSecrets(stored).nodes[0].data.headers[0].value).toBe("");
    expect(restoreGraphSecrets(masked, stored).nodes[0].data.headers[0].value).toBe("Bearer segredo123");
  });
  it("a chave não segue o bloco para outro domínio, e uma chave nova colada sobre a máscara vale", () => {
    const stored = g("https://x.com/a", "Bearer segredo123");
    expect(restoreGraphSecrets(g("https://outro.com/a", "••••o123"), stored).nodes[0].data.headers[0].value).toBe("");
    expect(restoreGraphSecrets(g("https://x.com/a", "••••o123NOVA"), stored).nodes[0].data.headers[0].value).toBe("NOVA");
  });
});

describe("bloco Atualizar campo", () => {
  it("define, soma, acrescenta e limpa", async () => {
    const { fx, saved } = fakeFx();
    const vars: Record<string, any> = { tentativas: "2", obs: "primeira" };
    await applyFieldOps([
      { field: "curso", action: "set", value: "{{primeiro_nome}} quer Direito" },
      { field: "tentativas", action: "add", value: "1" },
      { field: "pontos", action: "add", value: "2,5" },
      { field: "obs", action: "append", value: "segunda" },
      { field: "lixo", action: "clear" },
      { field: "__crm", action: "set", value: "x" }
    ], vars, fx);
    expect(vars).toEqual({ curso: "Ana quer Direito", tentativas: "3", pontos: "2.5", obs: "primeira segunda", lixo: "" });
    expect(saved).toContainEqual(["curso", "Ana quer Direito"]);
  });
  it("validação", () => {
    expect(fieldOpIssues({ ops: [] }).length).toBe(1);
    expect(fieldOpIssues({ ops: [{ field: "a", action: "add", value: "x" }] })).toEqual(["para somar, informe um número."]);
    expect(fieldOpIssues({ ops: [{ field: "a b", action: "set" }] }).length).toBe(1);
    expect(fieldOpIssues({ ops: [{ field: "contador", action: "add", value: "1" }] })).toEqual([]);
  });
});

describe("condição E/OU", () => {
  const { fx } = fakeFx({ lead: { "lead.city": "Porto Velho" } });
  const rule = (match: string | undefined, all: any[]) => ({ id: "r", match, all });
  it("sem 'match' continua exigindo todas (fluxos antigos)", async () => {
    expect(await ruleHolds(rule(undefined, [{ field: "lead.city", op: "eq", value: "porto velho" }, { field: "var:x", op: "eq", value: "1" }]), { x: "1" }, fx)).toBe(true);
    expect(await ruleHolds(rule(undefined, [{ field: "lead.city", op: "eq", value: "porto velho" }, { field: "var:x", op: "eq", value: "2" }]), { x: "1" }, fx)).toBe(false);
  });
  it("'any' vale com uma regra só", async () => {
    expect(await ruleHolds(rule("any", [{ field: "var:x", op: "eq", value: "2" }, { field: "lead.city", op: "starts", value: "porto" }]), { x: "1" }, fx)).toBe(true);
    expect(await ruleHolds(rule("any", [{ field: "var:x", op: "eq", value: "2" }, { field: "lead.city", op: "starts", value: "ji" }]), { x: "1" }, fx)).toBe(false);
    expect(await ruleHolds(rule("any", []), {}, fx)).toBe(false);
  });
  it("maior que e menor que comparam números; vazio nunca vale", async () => {
    expect(await ruleHolds(rule(undefined, [{ field: "var:n", op: "gt", value: "2" }]), { n: "10" }, fx)).toBe(true);
    expect(await ruleHolds(rule(undefined, [{ field: "var:n", op: "lt", value: "2,5" }]), { n: "2" }, fx)).toBe(true);
    expect(await ruleHolds(rule(undefined, [{ field: "var:n", op: "gt", value: "2" }]), { n: "" }, fx)).toBe(false);
  });
});

describe("galeria de modelos", () => {
  it("todo modelo tem grupo, é válido e não tem emoji", () => {
    for (const t of TEMPLATES.filter(x => x.key !== "sested-qualificacao")) {
      expect(TEMPLATE_GROUPS).toContain(t.group);
      expect(validateGraph(t.graph).filter(i => i.level === "error")).toEqual([]);
      expect(JSON.stringify(t.graph)).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
    }
    expect(TEMPLATES.filter(t => t.group === "Instagram").length).toBe(2);
  });
});
