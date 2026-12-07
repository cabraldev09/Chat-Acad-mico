import { QueryInterface, DataTypes, QueryTypes } from "sequelize";

// The public pages of a polo (services/MarketingServices/PoloPages.ts): the capture page (/p/<endereço>: name, WhatsApp, course and
// consent, the lead enters the CRM in the polo with the origin "Página de captura") and the links page (/l/<endereço>: the links of the
// polo for the bio). One row per address; the links have a click counter (only a number, never who clicked). The submissions keep the
// lead and the phone only as a hash (the daily caps count them).
const SOURCE = "Página de captura";

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.createTable("PoloPages", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      poloId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Polos", key: "id" }, onDelete: "CASCADE" },
      institutionId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Institutions", key: "id" }, onDelete: "SET NULL" },
      slug: { type: DataTypes.STRING(60), allowNull: false, unique: true },
      title: { type: DataTypes.STRING(120), allowNull: false },
      intro: { type: DataTypes.TEXT, allowNull: true },
      // the course of the page (none = the person chooses among the courses of the university)
      courseId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Courses", key: "id" }, onDelete: "SET NULL" },
      color: { type: DataTypes.STRING(9), allowNull: true },
      captureEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      linksEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      // the welcome message by WhatsApp: off by default; only an approved template of an official number
      welcomeEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      welcomeTemplate: { type: DataTypes.STRING(512), allowNull: true },
      welcomeLanguage: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "pt_BR" },
      createdAt: { type: DataTypes.DATE(6), allowNull: false },
      updatedAt: { type: DataTypes.DATE(6), allowNull: false }
    });
    await queryInterface.addIndex("PoloPages", ["poloId"]);

    await queryInterface.createTable("PoloPageLinks", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      pageId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "PoloPages", key: "id" }, onDelete: "CASCADE" },
      // whatsapp | capture | site | custom
      kind: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "custom" },
      label: { type: DataTypes.STRING(80), allowNull: false },
      // the address (whatsapp: only the digits of the number; capture: none, it is the page's own)
      url: { type: DataTypes.STRING(500), allowNull: true },
      position: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      clicks: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      createdAt: { type: DataTypes.DATE(6), allowNull: false },
      updatedAt: { type: DataTypes.DATE(6), allowNull: false }
    });
    await queryInterface.addIndex("PoloPageLinks", ["pageId", "position"]);

    await queryInterface.createTable("PoloPageSubmissions", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      pageId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "PoloPages", key: "id" }, onDelete: "CASCADE" },
      leadId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Leads", key: "id" }, onDelete: "SET NULL" },
      phoneHash: { type: DataTypes.STRING(64), allowNull: false },
      // a new lead (false = the person was already in the CRM: the lead was completed, never duplicated)
      created: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      // off | sent | skipped | failed
      welcome: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "off" },
      createdAt: { type: DataTypes.DATE(6), allowNull: false },
      updatedAt: { type: DataTypes.DATE(6), allowNull: false }
    });
    await queryInterface.addIndex("PoloPageSubmissions", ["pageId", "createdAt"]);
    await queryInterface.addIndex("PoloPageSubmissions", ["phoneHash", "createdAt"]);

    // the new origin in the list of sources of the CRM (Configurações > Campos e listas), after the ones that exist
    const [row] = (await queryInterface.sequelize.query(
      `SELECT COALESCE(MAX(position), -1) + 1 AS next FROM "CrmListItems" WHERE list = 'sources'`, { type: QueryTypes.SELECT }
    )) as Array<{ next: number }>;
    await queryInterface.sequelize.query(
      `INSERT INTO "CrmListItems" (list, value, position, active, system, "createdAt", "updatedAt")
       VALUES ('sources', :value, :position, true, true, NOW(), NOW()) ON CONFLICT (list, value) DO NOTHING`,
      { replacements: { value: SOURCE, position: Number(row?.next) || 0 } }
    );
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface.dropTable("PoloPageSubmissions");
    await queryInterface.dropTable("PoloPageLinks");
    await queryInterface.dropTable("PoloPages");
  }
};
