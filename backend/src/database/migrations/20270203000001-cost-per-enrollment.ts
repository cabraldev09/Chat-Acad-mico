import { QueryInterface, DataTypes } from "sequelize";

// Cost per enrollment by polo and campaign:
//  - MarketingSpends: the polo the money was spent for (empty = every polo: it is split by the share of new leads) and the university.
//  - Leads: the ad that brought the person (Click-to-WhatsApp, Instagram and Messenger ads send it with the first message); the first one wins.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const spend: any = await queryInterface.describeTable("MarketingSpends");
    if (!spend.poloId) {
      await queryInterface.addColumn("MarketingSpends", "poloId", {
        type: DataTypes.INTEGER, allowNull: true, references: { model: "Polos", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL"
      });
    }
    if (!spend.institutionId) await queryInterface.addColumn("MarketingSpends", "institutionId", { type: DataTypes.INTEGER, allowNull: true });
    const lead: any = await queryInterface.describeTable("Leads");
    const strings: Array<[string, number]> = [["adSourceId", 120], ["adHeadline", 255], ["adSourceUrl", 1000], ["adSourceType", 40], ["ctwaClid", 255]];
    for (const [name, size] of strings) {
      // eslint-disable-next-line no-await-in-loop
      if (!lead[name]) await queryInterface.addColumn("Leads", name, { type: DataTypes.STRING(size), allowNull: true });
    }
    if (!lead.adAt) await queryInterface.addColumn("Leads", "adAt", { type: DataTypes.DATE, allowNull: true });
  },
  down: async (queryInterface: QueryInterface) => {
    for (const name of ["adSourceId", "adHeadline", "adSourceUrl", "adSourceType", "ctwaClid", "adAt"]) {
      // eslint-disable-next-line no-await-in-loop
      await queryInterface.removeColumn("Leads", name);
    }
    await queryInterface.removeColumn("MarketingSpends", "institutionId");
    await queryInterface.removeColumn("MarketingSpends", "poloId");
  }
};
