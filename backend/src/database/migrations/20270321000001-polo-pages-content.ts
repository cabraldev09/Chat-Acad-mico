import { QueryInterface, DataTypes } from "sequelize";

// Páginas do polo 2.0 (services/MarketingServices/PoloPages.ts). ADDITIVE, all optional:
//   PoloPages: the cover photo (coverUrl = the name of the file in the uploads folder, served at GET /public/polo-pages/<slug>/capa),
//   the address, the opening hours and the map link (https only) of the polo, up to 4 short highlights and up to 6 questions and answers
//   (JSONB), and a counter of visits of the capture page (only a number: nothing about who visited).
//   Leads: the other fields of the origin of a visit, next to utmSource/utmMedium/utmCampaign (utm_content, utm_term and the click ids of
//   the Meta and Google ads), each cut to 120 characters by whoever writes them.
const PAGE_COLUMNS: Array<[string, any]> = [
  ["coverUrl", { type: DataTypes.STRING(120), allowNull: true }],
  ["address", { type: DataTypes.STRING(200), allowNull: true }],
  ["mapsUrl", { type: DataTypes.STRING(500), allowNull: true }],
  ["hours", { type: DataTypes.STRING(200), allowNull: true }],
  ["highlights", { type: DataTypes.JSONB, allowNull: true }],
  ["faq", { type: DataTypes.JSONB, allowNull: true }],
  ["views", { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 }]
];
const LEAD_COLUMNS: Array<[string, any]> = [
  ["utmContent", { type: DataTypes.STRING(120), allowNull: true }],
  ["utmTerm", { type: DataTypes.STRING(120), allowNull: true }],
  ["fbclid", { type: DataTypes.STRING(120), allowNull: true }],
  ["gclid", { type: DataTypes.STRING(120), allowNull: true }]
];

module.exports = {
  up: async (q: QueryInterface) => {
    for (const [name, def] of PAGE_COLUMNS) await q.addColumn("PoloPages", name, def); // eslint-disable-line no-await-in-loop
    for (const [name, def] of LEAD_COLUMNS) await q.addColumn("Leads", name, def); // eslint-disable-line no-await-in-loop
  },
  down: async (q: QueryInterface) => {
    for (const [name] of [...LEAD_COLUMNS].reverse()) await q.removeColumn("Leads", name); // eslint-disable-line no-await-in-loop
    for (const [name] of [...PAGE_COLUMNS].reverse()) await q.removeColumn("PoloPages", name); // eslint-disable-line no-await-in-loop
  }
};
