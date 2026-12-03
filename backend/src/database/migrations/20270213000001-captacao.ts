import { QueryInterface, DataTypes } from "sequelize";

// Captação:
//  - MetaConversionEvents: the queue of the events sent to the Meta Conversions API (MarketingServices/MetaConversions). One row per
//    event_id (never two "enroll-<lead>"), with the attempts and the last error, shown in Configurações > Captação. The row keeps only
//    the payload already hashed (no raw phone or e-mail).
//  - LeadMagnetSubmissions: each submission of the public page "/aproveitamento" (the daily caps count them). The phone is kept only as
//    a SHA-256 hash, enough to count the submissions of one number in the day.
module.exports = {
  up: async (q: QueryInterface) => {
    await q.createTable("MetaConversionEvents", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      eventId: { type: DataTypes.STRING(80), allowNull: false },
      eventName: { type: DataTypes.STRING(40), allowNull: false },
      leadId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Leads", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
      payload: { type: DataTypes.TEXT, allowNull: false },
      value: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
      test: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "pending" },
      attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      nextAttemptAt: { type: DataTypes.DATE, allowNull: true },
      claimedAt: { type: DataTypes.DATE, allowNull: true },
      sentAt: { type: DataTypes.DATE, allowNull: true },
      lastError: { type: DataTypes.STRING(500), allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.addIndex("MetaConversionEvents", ["eventId"], { unique: true, name: "meta_conversion_events_once" });
    await q.addIndex("MetaConversionEvents", ["status", "nextAttemptAt"], { name: "meta_conversion_events_queue" });

    await q.createTable("LeadMagnetSubmissions", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      leadId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Leads", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
      phoneHash: { type: DataTypes.STRING(64), allowNull: false },
      courseId: { type: DataTypes.INTEGER, allowNull: true },
      analysisId: { type: DataTypes.INTEGER, allowNull: true },
      // analyzed | unreadable
      status: { type: DataTypes.STRING(20), allowNull: false },
      // whether the confirmation went by WhatsApp (sent | skipped | failed)
      confirmation: { type: DataTypes.STRING(20), allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.addIndex("LeadMagnetSubmissions", ["phoneHash", "createdAt"], { name: "lead_magnet_submissions_phone" });
    await q.addIndex("LeadMagnetSubmissions", ["createdAt"], { name: "lead_magnet_submissions_day" });
  },
  down: async (q: QueryInterface) => {
    await q.dropTable("LeadMagnetSubmissions");
    await q.dropTable("MetaConversionEvents");
  }
};
