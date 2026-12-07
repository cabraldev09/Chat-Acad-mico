import { QueryInterface, DataTypes } from "sequelize";

// When the connection was last tried (each attempt to open, and the reading of the QR Code). statusSince keeps meaning "since when it is like
// this", which the watchdog, the alerts and "offline since" use; this one is only for the text of the warning on the screen. ADDITIVE.
module.exports = {
  up: (q: QueryInterface) => q.addColumn("Whatsapps", "lastAttemptAt", { type: DataTypes.DATE, allowNull: true }),
  down: (q: QueryInterface) => q.removeColumn("Whatsapps", "lastAttemptAt")
};
