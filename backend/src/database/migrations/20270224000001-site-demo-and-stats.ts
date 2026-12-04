import { QueryInterface, DataTypes } from "sequelize";

// The public sales page (/site): the demonstration requests (their own list, outside the enrollment CRM) and the counting of visits and
// clicks per day, event and origin (numbers only: no IP, no cookie). helpers/SiteForm.ts, controllers/SiteController.ts.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.createTable("DemoRequests", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      name: { type: DataTypes.STRING(120), allowNull: false },
      institution: { type: DataTypes.STRING(160), allowNull: false },
      phone: { type: DataTypes.STRING(20), allowNull: false },
      email: { type: DataTypes.STRING(160), allowNull: true },
      message: { type: DataTypes.TEXT, allowNull: true },
      source: { type: DataTypes.STRING(40), allowNull: false, defaultValue: "direto" },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "new" },
      note: { type: DataTypes.TEXT, allowNull: true },
      handledBy: { type: DataTypes.INTEGER, allowNull: true },
      createdAt: { type: DataTypes.DATE(6), allowNull: false },
      updatedAt: { type: DataTypes.DATE(6), allowNull: false }
    });
    await queryInterface.addIndex("DemoRequests", ["status", "createdAt"]);
    await queryInterface.createTable("SiteStats", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      day: { type: DataTypes.DATEONLY, allowNull: false },
      event: { type: DataTypes.STRING(20), allowNull: false },
      source: { type: DataTypes.STRING(40), allowNull: false },
      count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 }
    });
    await queryInterface.addIndex("SiteStats", ["day", "event", "source"], { unique: true, name: "site_stats_day_event_source" });
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("SiteStats");
    await queryInterface.dropTable("DemoRequests");
  }
};
