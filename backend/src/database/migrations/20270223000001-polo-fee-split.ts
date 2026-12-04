import { QueryInterface, DataTypes } from "sequelize";

// The polo's part of the enrollment fee (docs/PROPOSTA.md, "Taxa de matrícula: repasse ao consultor e ao polo"): the Wallet ID of the polo's Efí account and its share, set only
// by the administration; each charge keeps what was sent to Efí for the polo, beside the consultant's recipientCode and splitPct.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("Polos", "efiPayeeCode", { type: DataTypes.STRING, allowNull: true });
    await queryInterface.addColumn("Polos", "efiSplitPct", { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 });
    await queryInterface.addColumn("Payments", "poloId", { type: DataTypes.INTEGER, allowNull: true });
    await queryInterface.addColumn("Payments", "poloCode", { type: DataTypes.STRING, allowNull: true });
    await queryInterface.addColumn("Payments", "poloPct", { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 });
  },
  down: async (queryInterface: QueryInterface) => {
    for (const c of ["poloPct", "poloCode", "poloId"]) {
      // eslint-disable-next-line no-await-in-loop
      await queryInterface.removeColumn("Payments", c);
    }
    await queryInterface.removeColumn("Polos", "efiSplitPct");
    await queryInterface.removeColumn("Polos", "efiPayeeCode");
  }
};
