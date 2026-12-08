import { QueryInterface, DataTypes } from "sequelize";

// Onda 4 (PR A): a chance de matrícula de cada lead aberto (CrmServices/WinModel), a contagem de aberturas da proposta (alerta de lead
// quente) e o aviso da ficha começada e não enviada, dado uma vez só. Só colunas novas.
module.exports = {
  up: async (q: QueryInterface) => {
    const leads = (await q.describeTable("Leads")) as any;
    if (!leads.winChance) await q.addColumn("Leads", "winChance", { type: DataTypes.INTEGER, allowNull: true });
    if (!leads.winReasons) await q.addColumn("Leads", "winReasons", { type: DataTypes.TEXT, allowNull: true });
    const proposals = (await q.describeTable("Proposals")) as any;
    if (!proposals.viewCount) await q.addColumn("Proposals", "viewCount", { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 });
    if (!proposals.lastViewedAt) await q.addColumn("Proposals", "lastViewedAt", { type: DataTypes.DATE, allowNull: true });
    const forms = (await q.describeTable("EnrollmentForms")) as any;
    if (!forms.stalledNoticeAt) await q.addColumn("EnrollmentForms", "stalledNoticeAt", { type: DataTypes.DATE, allowNull: true });
  },
  down: async (q: QueryInterface) => {
    await q.removeColumn("Leads", "winChance");
    await q.removeColumn("Leads", "winReasons");
    await q.removeColumn("Proposals", "viewCount");
    await q.removeColumn("Proposals", "lastViewedAt");
    await q.removeColumn("EnrollmentForms", "stalledNoticeAt");
  }
};
