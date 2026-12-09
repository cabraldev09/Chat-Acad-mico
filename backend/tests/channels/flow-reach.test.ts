import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/database", () => ({ default: { query: vi.fn(), getDialect: () => "postgres", transaction: vi.fn() } }));

import { advance, Effects, render } from "../../src/services/FlowServices/Engine";
import { exitsOf, firstActionIsTemplate, validateGraph } from "../../src/services/FlowServices/Graph";
import { LOOP_MAX, listItems, taskOptions, windowResumeAt } from "../../src/services/FlowServices/BlockRules";
import { templateRefusal } from "../../src/services/FlowServices/TemplateBlock";
import { mediaUrlProblem } from "../../src/services/FlowServices/RemoteMedia";
import { getAppTz } from "../../src/helpers/AppTime";

// Fluxos que alcançam o lead fora da janela de 24 h, campos personalizados, tarefa, anexo por endereço, espera com janela e
// repetição por lista. Dados fictícios.
const fx = (over: Partial<Effects> = {}): Effects => ({
  say: vi.fn(async () => undefined),
  readField: vi.fn(async () => ""),
  saveField: vi.fn(async () => undefined),
  crm: vi.fn(async () => ""),
  transfer: vi.fn(async () => undefined),
  handToAi: vi.fn(async () => undefined),
  close: vi.fn(async () => undefined),
  webhook: vi.fn(async () => ({ ok: true, status: 200, data: {} })),
  who: () => ({ name: "Pessoa Fictícia", first: "Pessoa" }),
  listPolos: vi.fn(async () => []),
  setPolo: vi.fn(async () => ""),
  aiTurn: vi.fn(async () => ({ text: "" })),
  humanHandoff: vi.fn(async () => undefined),
  startFlow: vi.fn(async () => true),
  commercial: vi.fn(async () => undefined),
  ...over
} as any);
const graph = (nodes: any[], edges: Array<[string, string, string?]>) => ({
  nodes: [{ id: "s", type: "start", data: {} }, ...nodes, { id: "e", type: "end", data: {} }, { id: "x", type: "end", data: { text: "Falhou" } }],
  edges: edges.map(([source, target, sourceHandle], i) => ({ id: String(i), source, target, sourceHandle: sourceHandle || "out" }))
}) as any;
const state = (vars: Record<string, any> = {}) => ({ nodeId: null, vars, tries: 0 });

describe("bloco Modelo aprovado", () => {
  const tpl = { id: "t", type: "template", data: { name: "aviso_matricula", language: "pt_BR", body: "Olá {{1}}, seu curso {{2}}.", params: ["{{primeiro_nome}}", "{{curso}}"] } };

  it("preenche as variáveis com os campos do fluxo e segue por “enviado”", async () => {
    const sendTemplate = vi.fn(async () => ({ ok: true as const }));
    const g = graph([tpl], [["s", "t"], ["t", "e", "sent"], ["t", "x", "failed"]]);
    const r = await advance(g, "s", state({ curso: "Pedagogia" }), fx({ sendTemplate } as any));
    expect(sendTemplate).toHaveBeenCalledWith({ name: "aviso_matricula", language: "pt_BR", params: ["Pessoa", "Pedagogia"], body: "Olá {{1}}, seu curso {{2}}." });
    expect(r.path).toEqual(["s", "t", "e"]);
    expect(r.outcomes).toEqual([{ node: "t", kind: "ok" }]);
  });

  it("recusado segue por “falhou”, conta erro e guarda o motivo", async () => {
    const sendTemplate = vi.fn(async () => ({ ok: false as const, reason: "A conexão não é da API oficial" }));
    const g = graph([tpl], [["s", "t"], ["t", "e", "sent"], ["t", "x", "failed"]]);
    const st = state();
    const r = await advance(g, "s", st, fx({ sendTemplate } as any));
    expect(r.path).toEqual(["s", "t", "x"]);
    expect(r.outcomes![0]).toEqual({ node: "t", kind: "error", code: "ERR_TEMPLATE_FAILED" });
    expect(st.vars.modelo_motivo).toBe("A conexão não é da API oficial");
  });

  it("um valor vazio não vai vazio para a Meta", async () => {
    const sendTemplate = vi.fn(async () => ({ ok: true as const }));
    await advance(graph([tpl], [["s", "t"], ["t", "e", "sent"]]), "s", state(), fx({ sendTemplate } as any));
    expect((sendTemplate.mock.calls[0] as any)[0].params).toEqual(["Pessoa", "-"]);
  });

  it("número de QR Code, quem saiu e quem não deu consentimento não recebem o modelo", async () => {
    expect(await templateRefusal({ channel: "whatsapp" } as any, { id: 1, optOut: false, consentAt: new Date() } as any)).toMatch(/API oficial/);
    expect(await templateRefusal({ channel: "whatsapp_cloud" } as any, { id: 1, optOut: true, consentAt: new Date() } as any)).toMatch(/não receber/);
    expect(await templateRefusal({ channel: "whatsapp_cloud" } as any, { id: 1, optOut: false, consentAt: null } as any)).toMatch(/consentimento/);
    expect(await templateRefusal({ channel: "whatsapp_cloud" } as any, { id: 1, optOut: false, consentAt: new Date() } as any)).toBeNull();
    // bloqueado pela equipe (spam): também não recebe o modelo, mesmo com consentimento
    expect(await templateRefusal({ channel: "whatsapp_cloud" } as any, { id: 1, optOut: false, consentAt: new Date(), blockedAt: new Date() } as any)).toMatch(/bloqueado/);
  });

  it("tem as saídas “enviado” e “falhou” e exige o modelo", () => {
    expect(exitsOf(tpl as any).map(x => x.handle)).toEqual(["sent", "failed"]);
    const issues = validateGraph(graph([{ id: "t", type: "template", data: {} }], [["s", "t"], ["t", "e", "sent"]]));
    expect(issues.some(i => i.level === "error" && /escolha o modelo/.test(i.text))).toBe(true);
  });

  it("o primeiro bloco que fala é o modelo: o fluxo alcança quem está fora da janela", () => {
    const g = graph([{ id: "c", type: "crm", data: { action: "add_tag" } }, tpl, { id: "m", type: "message", data: { text: "oi" } }], [["s", "c"], ["c", "t"], ["t", "m", "sent"]]);
    expect(firstActionIsTemplate(g)).toBe(true);
    const free = graph([{ id: "m", type: "message", data: { text: "oi" } }, tpl], [["s", "m"], ["m", "t"]]);
    expect(firstActionIsTemplate(free)).toBe(false);
  });
});

describe("campos personalizados e novas condições e variáveis", () => {
  it("Atualizar campo grava e limpa um campo personalizado do lead", async () => {
    const saveField = vi.fn(async () => undefined);
    const g = graph([{ id: "f", type: "setfield", data: { ops: [{ field: "cf_empresa", action: "set", value: "ACME {{primeiro_nome}}" }, { field: "cf_cargo", action: "clear" }] } }], [["s", "f"], ["f", "e"]]);
    await advance(g, "s", state(), fx({ saveField }));
    expect(saveField).toHaveBeenCalledWith("cf_empresa", "ACME Pessoa");
    expect(saveField).toHaveBeenCalledWith("cf_cargo", "");
  });

  it("a Condição lê o campo personalizado do lead, o anexo da mensagem e se o lead existe", async () => {
    const readField = vi.fn(async (f: string) => ({ "lead.cf_empresa": "ACME", "message.media": "yes", "lead.exists": "no" } as any)[f] || "");
    const g = graph([{ id: "c", type: "condition", data: { rules: [
      { id: "r1", all: [{ field: "lead.cf_empresa", op: "eq", value: "acme" }, { field: "message.media", op: "eq", value: "yes" }, { field: "lead.exists", op: "eq", value: "no" }] }
    ] } }], [["s", "c"], ["c", "e", "r1"], ["c", "x", "else"]]);
    const r = await advance(g, "s", state(), fx({ readField }));
    expect(r.path).toEqual(["s", "c", "e"]);
  });

  it("responsável, telefone, e-mail e data de hoje entram nas mensagens", async () => {
    const say = vi.fn(async () => undefined);
    const context = vi.fn(async () => ({ responsavel: "Ana", telefone: "(11) 90000-0000", email: "pessoa@exemplo.test", data_hoje: "08/12/2026" }));
    const g = graph([{ id: "m", type: "message", data: { text: "{{responsavel}} {{telefone}} {{email}} {{data_hoje}}" } }], [["s", "m"], ["m", "e"]]);
    const st = state();
    await advance(g, "s", st, fx({ say, context } as any));
    expect(say).toHaveBeenCalledWith("Ana (11) 90000-0000 pessoa@exemplo.test 08/12/2026");
    // the context never becomes a variable of the flow (it is not kept in the run nor sent in the default body of the API block)
    expect(Object.keys(st.vars)).toEqual([]);
    // an answer of the person wins over the context
    expect(render("{{email}}", { email: "outro@exemplo.test" }, { name: "", first: "" }, { email: "pessoa@exemplo.test" })).toBe("outro@exemplo.test");
    expect(render("{{email}}", {}, { name: "", first: "" }, { email: "pessoa@exemplo.test" })).toBe("pessoa@exemplo.test");
  });
});

describe("bloco Ação no CRM: tarefa com tipo, prioridade e responsável", () => {
  it("aceita só tipos, prioridades e responsáveis conhecidos", () => {
    expect(taskOptions({ taskType: "ligar", priority: "high", assignee: "user", userId: "7" })).toEqual({ type: "ligar", priority: "high", assignee: "user", userId: 7 });
    expect(taskOptions({ taskType: "qualquer", priority: "urgente", assignee: "outro" })).toEqual({ type: "outro", priority: "normal", assignee: "owner", userId: null });
    expect(taskOptions({})).toEqual({ type: "outro", priority: "normal", assignee: "owner", userId: null });
  });
  it("uma pessoa sem escolher quem é não passa na validação", () => {
    const issues = validateGraph(graph([{ id: "c", type: "crm", data: { action: "create_task", title: "Ligar", assignee: "user" } }], [["s", "c"], ["c", "e"]]));
    expect(issues.some(i => i.level === "error" && /quem faz a tarefa/.test(i.text))).toBe(true);
  });
});

describe("bloco Mensagem: anexo por endereço", () => {
  it("só https, sem usuário e senha, e com o tipo escolhido", () => {
    expect(mediaUrlProblem("http://exemplo.test/a.jpg", "image")).toMatch(/https/);
    expect(mediaUrlProblem("https://user:pw@exemplo.test/a.jpg", "image")).toMatch(/https/);
    expect(mediaUrlProblem("https://exemplo.test/a.jpg", "foto")).toMatch(/tipo/);
    expect(mediaUrlProblem("https://exemplo.test/{{arquivo}}", "file")).toBeNull();
  });
  it("o endereço com variável é montado na hora e vai para o envio do anexo", async () => {
    const sayRemote = vi.fn(async () => undefined);
    const g = graph([{ id: "m", type: "message", data: { text: "Seu boleto", mediaUrl: "https://arquivos.exemplo.test/{{codigo}}.pdf", mediaKind: "file" } }], [["s", "m"], ["m", "e"]]);
    await advance(g, "s", state({ codigo: "a b" }), fx({ sayRemote } as any));
    expect(sayRemote).toHaveBeenCalledWith("https://arquivos.exemplo.test/a%20b.pdf", "file", "Seu boleto");
  });
  it("na validação: endereço que não é https é erro", () => {
    const issues = validateGraph(graph([{ id: "m", type: "message", data: { text: "x", mediaUrl: "ftp://exemplo.test/a.pdf", mediaKind: "file" } }], [["s", "m"], ["m", "e"]]));
    expect(issues.some(i => i.level === "error" && /https/.test(i.text))).toBe(true);
  });
});

describe("bloco Espera com janela de horário", () => {
  const TZ = "America/Sao_Paulo"; // UTC-3
  it("dentro da janela fica como está; antes vai para dentro da janela do mesmo dia; depois, para o dia seguinte", () => {
    const win = { from: "09:00", to: "11:00" };
    const inside = new Date("2026-12-08T13:00:00Z"); // 10:00
    expect(windowResumeAt(inside, win, TZ, () => 0.5).toISOString()).toBe(inside.toISOString());
    // 07:00 -> 09:00 + half of 2 h = 10:00
    expect(windowResumeAt(new Date("2026-12-08T10:00:00Z"), win, TZ, () => 0.5).toISOString()).toBe("2026-12-08T13:00:00.000Z");
    // 15:00 -> next day 09:00 + 0
    expect(windowResumeAt(new Date("2026-12-08T18:00:00Z"), win, TZ, () => 0).toISOString()).toBe("2026-12-09T12:00:00.000Z");
    // an invalid window changes nothing
    expect(windowResumeAt(inside, { from: "11:00", to: "09:00" }, TZ, () => 0).toISOString()).toBe(inside.toISOString());
  });
  it("o motor usa a janela", async () => {
    const g = graph([{ id: "d", type: "delay", data: { seconds: 60, window: { from: "00:00", to: "00:01" } } }], [["s", "d"], ["d", "e"]]);
    const r = await advance(g, "s", state(), fx());
    expect(r.status).toBe("delayed");
    const wall = new Intl.DateTimeFormat("en-GB", { timeZone: getAppTz(), hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(r.resumeAt!);
    expect(wall).toBe("00:00");
  });
  it("na validação: janela com início depois do fim é erro", () => {
    const issues = validateGraph(graph([{ id: "d", type: "delay", data: { seconds: 60, window: { from: "11:00", to: "09:00" } } }], [["s", "d"], ["d", "e"]]));
    expect(issues.some(i => i.level === "error" && /janela/.test(i.text))).toBe(true);
  });
});

describe("bloco Repetir para cada item", () => {
  it("lê a lista de texto ou JSON e para em 50 itens", () => {
    expect(listItems("a, b;c\nd")).toEqual(["a", "b", "c", "d"]);
    expect(listItems('["x", "y"]')).toEqual(["x", "y"]);
    expect(listItems(Array.from({ length: 80 }, (_, i) => String(i))).length).toBe(LOOP_MAX);
    expect(LOOP_MAX).toBe(50);
  });
  it("passa por cada item e sai por “terminou”", async () => {
    const say = vi.fn(async () => undefined);
    const g = graph([
      { id: "l", type: "loop", data: { list: "cursos", saveTo: "item" } },
      { id: "m", type: "message", data: { text: "{{item_numero}}: {{item}}" } }
    ], [["s", "l"], ["l", "m", "each"], ["m", "l"], ["l", "e", "done"]]);
    const r = await advance(g, "s", state({ cursos: "Pedagogia, Letras, História" }), fx({ say }));
    expect(say.mock.calls.map(c => (c as any)[0])).toEqual(["1: Pedagogia", "2: Letras", "3: História"]);
    expect(r.status).toBe("done");
    expect(r.path[r.path.length - 1]).toBe("e");
  });
  it("50 itens com alguns blocos no meio não param no limite de passos", async () => {
    const say = vi.fn(async () => undefined);
    const g = graph([
      { id: "l", type: "loop", data: { list: "itens", saveTo: "item" } },
      { id: "f", type: "setfield", data: { ops: [{ field: "total", action: "add", value: "1" }] } },
      { id: "m", type: "message", data: { text: "{{item}}" } }
    ], [["s", "l"], ["l", "f", "each"], ["f", "m"], ["m", "l"], ["l", "e", "done"]]);
    const st = state({ itens: JSON.stringify(Array.from({ length: 60 }, (_, i) => `i${i}`)) });
    await advance(g, "s", st, fx({ say }));
    expect(say).toHaveBeenCalledTimes(50);
    expect(st.vars.total).toBe("50");
  });
  it("o ciclo de uma repetição não é um ciclo sem fim; precisa da lista e das duas saídas", () => {
    const g = graph([
      { id: "l", type: "loop", data: { list: "cursos", saveTo: "item" } },
      { id: "m", type: "message", data: { text: "{{item}}" } }
    ], [["s", "l"], ["l", "m", "each"], ["m", "l"], ["l", "e", "done"]]);
    expect(validateGraph(g).filter(i => i.level === "error")).toEqual([]);
    const bad = validateGraph(graph([{ id: "l", type: "loop", data: {} }], [["s", "l"]]));
    expect(bad.some(i => /lista/.test(i.text))).toBe(true);
    expect(bad.some(i => /cada item/.test(i.text))).toBe(true);
  });
});
