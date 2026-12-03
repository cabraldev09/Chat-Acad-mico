import { QueryInterface, QueryTypes, DataTypes } from "sequelize";

import { sealSecret } from "../../helpers/Secrets";
import { cpfLookup } from "../../helpers/Cpf";

// LGPD: the CPF of the leads and of the loose proposals was stored as plain digits. From now on it is sealed (a copy of the database alone does
// not reveal it) and a keyed hash, in a column of its own, finds the same CPF again (duplicates, the search by CPF).
const seal = async (queryInterface: QueryInterface, table: string, column: string, hashColumn: string): Promise<void> => {
  const sq = queryInterface.sequelize;
  const cols: any = await queryInterface.describeTable(table);
  // migracao-destrutiva-aprovada: approved by the owner on 02/12/2026 (the column only grows from 11 characters to TEXT, to hold the sealed CPF;
  // nothing is lost, and the database backup runs before every migration)
  await queryInterface.changeColumn(table, column, { type: DataTypes.TEXT, allowNull: true });
  if (!cols[hashColumn]) await queryInterface.addColumn(table, hashColumn, { type: DataTypes.STRING(64), allowNull: true });
  const rows = (await sq.query(`SELECT id, "${column}" AS v FROM "${table}" WHERE "${column}" IS NOT NULL AND "${column}" <> '' AND "${column}" NOT LIKE 'enc:v1:%'`, { type: QueryTypes.SELECT })) as Array<{ id: number; v: string }>;
  for (const row of rows) {
    const digits = String(row.v).replace(/\D/g, "");
    // eslint-disable-next-line no-await-in-loop
    await sq.query(`UPDATE "${table}" SET "${column}" = :sealed, "${hashColumn}" = :hash WHERE id = :id`, {
      replacements: { sealed: digits ? sealSecret(digits) : null, hash: cpfLookup(digits), id: row.id }
    });
  }
};

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await seal(queryInterface, "Leads", "cpf", "cpfHash");
    await seal(queryInterface, "Proposals", "recipientCpf", "recipientCpfHash");
    const indexes: any[] = (await queryInterface.showIndex("Leads")) as any;
    if (indexes.some(i => i.name === "leads_cpf")) await queryInterface.removeIndex("Leads", "leads_cpf");
    if (!indexes.some(i => i.name === "leads_cpf_hash")) await queryInterface.addIndex("Leads", ["cpfHash"], { name: "leads_cpf_hash" });
    const pIndexes: any[] = (await queryInterface.showIndex("Proposals")) as any;
    if (!pIndexes.some(i => i.name === "proposals_recipient_cpf_hash")) await queryInterface.addIndex("Proposals", ["recipientCpfHash"], { name: "proposals_recipient_cpf_hash" });
  },
  // the sealed values are read by the models; going back would need the secret to open them, so nothing is undone here
  down: async () => undefined
};
