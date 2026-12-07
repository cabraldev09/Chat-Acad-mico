import { QueryInterface, DataTypes } from "sequelize";

// Two facts about a connection that "status" and "statusSince" do not tell. ADDITIVE, all optional:
//   - lastAttemptAt: when it was last tried (each attempt to open, and the reading of the QR Code). statusSince keeps meaning "since when it is
//     like this", which the watchdog, the alerts and "offline since" use; this one is only for the text of the warning on the screen.
//   - disconnectedAt / disconnectedByName: a person turned it off on purpose (the screen says who and when, and nothing turns it on again).
const COLUMNS: Array<[string, any]> = [
  ["lastAttemptAt", { type: DataTypes.DATE, allowNull: true }],
  ["disconnectedAt", { type: DataTypes.DATE, allowNull: true }],
  ["disconnectedByName", { type: DataTypes.STRING(120), allowNull: true }]
];

module.exports = {
  up: async (q: QueryInterface) => {
    for (const [name, def] of COLUMNS) await q.addColumn("Whatsapps", name, def); // eslint-disable-line no-await-in-loop
  },
  down: async (q: QueryInterface) => {
    for (const [name] of [...COLUMNS].reverse()) await q.removeColumn("Whatsapps", name); // eslint-disable-line no-await-in-loop
  }
};
