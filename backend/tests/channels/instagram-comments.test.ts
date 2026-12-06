import { describe, expect, it } from "vitest";

import { commentTriggerProblem, hasKeyword, keywordsOf, normalize, pickCommentTrigger, pickVariant, variantsOf } from "../../src/services/ChannelServices/InstagramComments";

const t = (id: number, config: Record<string, any>) => ({ id, config: JSON.stringify(config) });

describe("comentários do Instagram: palavras, variações e qual gatilho responde", () => {
  it("maiúsculas e acentos não importam", () => {
    expect(normalize("  Matrícula ")).toBe("matricula");
    expect(keywordsOf("Bolsa, MATRÍCULA\nquero ;bolsa")).toEqual(["bolsa", "matricula", "quero"]);
  });
  it("a palavra precisa aparecer inteira; sem palavras, vale qualquer comentário", () => {
    expect(hasKeyword("Quero saber da matricula!", ["matricula"])).toBe(true);
    expect(hasKeyword("Qual o valor da MATRÍCULA?", keywordsOf("matrícula"))).toBe(true);
    expect(hasKeyword("rematriculado", ["matricula"])).toBe(false);
    expect(hasKeyword("quero info", keywordsOf("tenho interesse"))).toBe(false);
    expect(hasKeyword("eu tenho interesse sim", keywordsOf("tenho interesse"))).toBe(true);
    expect(hasKeyword("qualquer coisa", [])).toBe(true);
    expect(hasKeyword("a+b", ["a+b"])).toBe(true);
  });
  it("uma variação da resposta é sorteada entre as linhas", () => {
    expect(variantsOf("Oi!\n\n  Te chamei no direct \n")).toEqual(["Oi!", "Te chamei no direct"]);
    expect(pickVariant("A\nB\nC", () => 0)).toBe("A");
    expect(pickVariant("A\nB\nC", () => 0.99)).toBe("C");
    expect(pickVariant("", () => 0.5)).toBe("");
  });
  it("vence o gatilho mais específico: post escolhido, depois palavras, depois o mais antigo", () => {
    const ctx = { whatsappId: 7, mediaId: "111", text: "quero a bolsa" };
    const generic = t(1, {});
    const words = t(2, { keywords: "bolsa" });
    const post = t(3, { mediaId: "111" });
    const otherPost = t(4, { mediaId: "222" });
    const otherAccount = t(5, { whatsappId: 8 });
    expect(pickCommentTrigger([generic, words, post, otherPost, otherAccount], ctx)?.id).toBe(3);
    expect(pickCommentTrigger([generic, words, otherPost], ctx)?.id).toBe(2);
    expect(pickCommentTrigger([words, generic], { ...ctx, text: "oi" })?.id).toBe(1);
    expect(pickCommentTrigger([otherPost, otherAccount], ctx)).toBeNull();
    expect(pickCommentTrigger([t(9, {}), t(6, {})], ctx)?.id).toBe(6);
  });
  it("o gatilho precisa responder em público, mandar a mensagem privada ou os dois", () => {
    expect(commentTriggerProblem({})).toBe("ERR_TRIGGER_IG_NO_ACTION");
    expect(commentTriggerProblem({ publicReplies: "  \n " })).toBe("ERR_TRIGGER_IG_NO_ACTION");
    expect(commentTriggerProblem({ publicReplies: "Oi" })).toBeNull();
    expect(commentTriggerProblem({ dmText: "Oi" })).toBeNull();
  });
});
