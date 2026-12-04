import { companyIsCurrentOperation } from "../../helpers/Company";

// The texts the commercial agent receives with the rules of the MEC (MecDoc, InstitutionDocs) were written for the current operation: its
// polos released for the semipresencial courses, its state and its brand (QA-R07). In any other installation, when the rules of the MEC are
// turned on, those passages become neutral: "the polos released for it" (the consultant says which one; the polos are the company's,
// Polos → "Matricula semipresencial"), no state and no brand. The current operation keeps every word (companyIsCurrentOperation).
// Each pair is [what the text of the current operation says, what any other installation reads]; the test checks that every passage still
// exists in the texts, so a change in them cannot let the name of the operation through again.
export const NEUTRAL_PASSAGES: Array<[string, string]> = [
  [
    "é feita somente nos polos de Porto Velho e de Vilhena, que são os liberados para isso. Quem mora em outra cidade se matricula em um deles",
    "é feita somente nos polos liberados para isso. Quem mora em uma cidade sem polo liberado se matricula em um deles"
  ],
  [" Fora de Rondônia só há cursos a distância (EAD).", ""],
  ["não é uma decisão só da Cruzeiro do Sul.", "não é uma decisão só desta instituição."],
  [
    "Cursos semipresenciais são matriculados nos polos de Porto Velho e Vilhena.",
    "Cursos semipresenciais são matriculados só nos polos liberados para isso; o consultor diz qual é o mais indicado."
  ]
];

export const neutralText = (text: string): string => NEUTRAL_PASSAGES.reduce((t, [from, to]) => t.split(from).join(to), text);

// the text as this installation gives it to an agent
export const forThisInstallation = (text: string): string => (companyIsCurrentOperation() ? text : neutralText(text));
export const docForThisInstallation = <T extends { content: string }>(doc: T): T => ({ ...doc, content: forThisInstallation(doc.content) });
