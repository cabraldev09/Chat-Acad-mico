import { describe, expect, it } from "vitest";
import { MESSAGES, fill, hashtagOf } from "../pages/AffiliatePortal/promoContent";

// The captions of the affiliate carry the hashtag of the company of the installation, never the one of the current operation in another client
const caption = MESSAGES.find((m) => m.key === "instagram").text;

describe("legenda do afiliado: hashtag da empresa", () => {
  it("instalação atual: a mesma hashtag de sempre", () => {
    const text = fill(caption, { nome: "Ana", link: "x.com/a", instituicao: "Cruzeiro do Sul Virtual", hashtag: hashtagOf("Cruzeiro do Sul Virtual") });
    expect(text).toMatch(/#estudaradistancia #cruzeirodosulvirtual #educacao #graduacao$/);
  });

  it("instalação nova: a hashtag vem do nome da empresa, sem acento nem espaço", () => {
    const text = fill(caption, { nome: "Ana", link: "x.com/a", instituicao: "Rede Educação Ágil", hashtag: hashtagOf("Rede Educação Ágil") });
    expect(text).toMatch(/#estudaradistancia #redeeducacaoagil #educacao #graduacao$/);
    expect(text).not.toMatch(/cruzeiro/i);
  });

  it("empresa sem nome: sem hashtag da empresa e sem espaço sobrando", () => {
    const text = fill(caption, { nome: "Ana", link: "x.com/a", instituicao: "Chat Acadêmico", hashtag: hashtagOf("") });
    expect(text).toMatch(/#estudaradistancia #educacao #graduacao$/);
  });

  it("nenhum texto pronto do afiliado cita a operação atual", () => {
    for (const m of MESSAGES) expect(m.text).not.toMatch(/cruzeiro|sested|porto velho/i);
  });
});
