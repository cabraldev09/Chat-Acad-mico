import { QueryInterface, DataTypes } from "sequelize";

// Whether each send was automatic (AI, flows, follow-ups, cadences, reminders; campaigns have their own ceiling and stay out) or made
// by a person. The daily cap of automatic
// sends of each QR Code number (setting qr_auto_daily_cap) counts these rows by number and day, so the count survives a restart
// and is the same on every server. What was sent before stays as "not automatic" (it does not count against today's cap).
module.exports = {
  up: async (q: QueryInterface) => {
    const cols = await q.describeTable("OutboundDeliveries");
    if (!(cols as any).automated) await q.addColumn("OutboundDeliveries", "automated", { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
    await q.addIndex("OutboundDeliveries", ["whatsappId", "automated", "createdAt"], { name: "outbound_deliveries_number_automated_day" }).catch(() => undefined);
  },
  down: async (q: QueryInterface) => {
    await q.removeIndex("OutboundDeliveries", "outbound_deliveries_number_automated_day").catch(() => undefined);
    await q.removeColumn("OutboundDeliveries", "automated");
  }
};
