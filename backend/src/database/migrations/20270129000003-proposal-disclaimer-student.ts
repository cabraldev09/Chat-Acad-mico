import { QueryInterface } from "sequelize";

// The notice of the projection was written to the consultant ("Apresente ao aluno...") but goes in the proposal the STUDENT receives. The
// models that still have that exact default get the text for the student, with the numbers of the model; a text someone edited stays.
const OLD = "Apresente ao aluno uma faixa de planejamento: 5% é o cenário anual mínimo e 11% é o teto. A projeção é uma estimativa de planejamento, não uma promessa de mensalidade futura.";
const NEW = "A mensalidade é corrigida uma vez por ano, entre {{reajuste_min}}% e {{reajuste_max}}%. A projeção abaixo mostra os dois cenários para você planejar os próximos semestres; ela é uma estimativa, não um valor garantido.";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`UPDATE "ProposalTemplates" SET disclaimer = :next WHERE disclaimer = :old`, { replacements: { next: NEW, old: OLD } });
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.sequelize.query(`UPDATE "ProposalTemplates" SET disclaimer = :old WHERE disclaimer = :next`, { replacements: { next: NEW, old: OLD } });
  }
};
