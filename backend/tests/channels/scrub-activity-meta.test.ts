import { describe, expect, it } from "vitest";

import { scrubActivityMeta } from "../../src/services/ContactServices/DataSubject";

// X-2 (e o ajuste do Auditor): o que sobra do meta de uma atividade depois de apagar o titular (dados fictícios)
const out = (v: unknown) => JSON.parse(scrubActivityMeta(JSON.stringify(v)) as string);

describe("o meta da atividade depois do apagamento do titular", () => {
  it("a matrícula perde a observação livre, o RGM e os nomes; ficam os ids e o tipo", () => {
    expect(out({ kind: "enrollment", rgm: "900123", courseId: 4, courseName: "Curso Exemplo", poloId: 2, tutorId: 7, studentId: 9, actorId: 1, note: "Obs livre do consultor" }))
      .toEqual({ kind: "enrollment", rgm: null, courseId: 4, courseName: null, poloId: 2, tutorId: 7, studentId: 9, actorId: 1, note: null });
  });
  it("o registro de mudanças troca os valores pessoais por \"apagado\" e mantém ids e origem", () => {
    expect(out({ via: "api", changes: { email: { from: "a@exemplo.com", to: "b@exemplo.com" }, ownerId: { from: 1, to: 2 }, source: { from: "X", to: "Y" }, "customFields.turno": { from: null, to: "Noite" } } }))
      .toEqual({ via: "api", changes: { email: { from: "apagado", to: "apagado" }, ownerId: { from: 1, to: 2 }, source: { from: "X", to: "Y" }, "customFields.turno": { from: null, to: "apagado" } } });
  });
  it("texto, lista e objeto desconhecidos somem; número e booleano ficam", () => {
    expect(out({ author: "person", link: "/x?a=1", emails: ["a@exemplo.com"], extra: { nome: "Ana" }, additional: true, from: 3, to: 4 })).toEqual({ author: "person", link: null, emails: null, extra: null, additional: true, from: 3, to: 4 });
  });
  it("sem nada a apagar, o texto é o mesmo; texto livre antigo (não JSON) é apagado; vazio continua vazio", () => {
    const raw = JSON.stringify({ kind: "enrollment", poloId: 2 });
    expect(scrubActivityMeta(raw)).toBe(raw);
    expect(scrubActivityMeta("nota antiga com nome")).toBeNull();
    expect(scrubActivityMeta(null)).toBeNull();
  });
});
