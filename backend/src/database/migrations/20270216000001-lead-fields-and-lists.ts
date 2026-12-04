import { QueryInterface, DataTypes } from "sequelize";

// The CRM's own fields and lists (as the custom fields of the big CRMs): fields the management adds to the lead (text, number,
// date, list, several, yes/no, phone, link), which may be required to enter a stage; and the reasons of loss and the sources,
// which stop being fixed in the code. The items of today come in as "system" items, with the same text, so nothing already
// recorded in the leads changes; the management may hide them or add new ones.
const LOST = ["Preço / mensalidade", "Escolheu outra instituição", "Sem resposta", "Horário incompatível", "Curso indisponível", "Desistiu de estudar", "Sem documentação", "Reprovou / não elegível", "Outro"];
const SOURCES = ["WhatsApp", "Anúncio no WhatsApp", "Instagram", "Facebook", "Telegram", "Site / formulário", "Análise de aproveitamento", "Google", "Indicação", "Evento / feira", "Visita presencial", "Ligação", "Importação", "Outro"];

module.exports = {
  up: async (q: QueryInterface) => {
    await q.createTable("LeadFieldDefs", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      code: { type: DataTypes.STRING(40), allowNull: false, unique: true },
      name: { type: DataTypes.STRING(80), allowNull: false },
      type: { type: DataTypes.STRING(16), allowNull: false, defaultValue: "text" },
      options: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
      group: { type: DataTypes.STRING(60), allowNull: true },
      position: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      requiredStageIds: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
      active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.addColumn("Leads", "customFields", { type: DataTypes.JSONB, allowNull: false, defaultValue: {} });
    await q.createTable("CrmListItems", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      list: { type: DataTypes.STRING(20), allowNull: false },
      value: { type: DataTypes.STRING(80), allowNull: false },
      position: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      system: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.addIndex("CrmListItems", ["list", "value"], { unique: true, name: "crm_list_items_list_value" });
    const now = new Date();
    const rows = [
      ...LOST.map((value, i) => ({ list: "lostReasons", value, position: i, active: true, system: true, createdAt: now, updatedAt: now })),
      ...SOURCES.map((value, i) => ({ list: "sources", value, position: i, active: true, system: true, createdAt: now, updatedAt: now }))
    ];
    await q.bulkInsert("CrmListItems", rows);
  },
  // undoes only what was created above
  down: async (q: QueryInterface) => {
    await q.dropTable("CrmListItems");
    await q.removeColumn("Leads", "customFields");
    await q.dropTable("LeadFieldDefs");
  }
};
