import { QueryInterface, DataTypes } from "sequelize";

// ESP-018 — the billing of the reseller:
//  * Payments: the platform fee of each enrollment fee (percentage, value, how it is collected: "split" by Efí or "fatura" with the monthly invoice)
//    and the moment a paid fee was refunded, and by whom (only a refund confirmed by Efí is a credit of the client). All nullable: the operation of the owner (fee off) keeps nulls.
//  * ResellerBillings: what each client pays per month (price per polo, minimum of polos, due day, who pays), only in the installation of the reseller.
//  * ResellerInvoices: the monthly invoice of each client (one per client and month), charged in the reseller's own Efí account.
module.exports = {
  up: async (q: QueryInterface) => {
    await q.addColumn("Payments", "platformFeePct", { type: DataTypes.DECIMAL(5, 2), allowNull: true });
    await q.addColumn("Payments", "platformFeeAmount", { type: DataTypes.DECIMAL(10, 2), allowNull: true });
    await q.addColumn("Payments", "platformFeeMode", { type: DataTypes.STRING(10), allowNull: true });
    await q.addColumn("Payments", "refundedAt", { type: DataTypes.DATE, allowNull: true });
    // who said it was refunded: "efi" (the charge at Efí says so) or "manual" (someone of the client marked it). Only "efi" is a credit (S-C1)
    await q.addColumn("Payments", "refundSource", { type: DataTypes.STRING(10), allowNull: true });
    await q.createTable("ResellerBillings", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      slug: { type: DataTypes.STRING(30), allowNull: false, unique: true },
      plano: { type: DataTypes.STRING(20), allowNull: true },
      valorPorPolo: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
      minimoPolos: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
      diaVencimento: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 10 },
      // who pays the invoice (a company: name and CNPJ; it is the client, never a student)
      pagadorNome: { type: DataTypes.STRING(160), allowNull: true },
      pagadorDocumento: { type: DataTypes.STRING(20), allowNull: true },
      pagadorEmail: { type: DataTypes.STRING(160), allowNull: true },
      responsavelNome: { type: DataTypes.STRING(160), allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.createTable("ResellerInvoices", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      slug: { type: DataTypes.STRING(30), allowNull: false },
      // YYYY-MM: the month the invoice charges (the fees of that month; the monthly fee of that month)
      mes: { type: DataTypes.STRING(7), allowNull: false },
      polos: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      mensalidade: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
      aFaturar: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
      creditos: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
      total: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
      // pendente | paga | cancelada | sem_valor
      status: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "pendente" },
      dueDate: { type: DataTypes.DATEONLY, allowNull: true },
      chargeId: { type: DataTypes.STRING(40), allowNull: true },
      billetLink: { type: DataTypes.TEXT, allowNull: true },
      barcode: { type: DataTypes.STRING(80), allowNull: true },
      pixCopiaECola: { type: DataTypes.TEXT, allowNull: true },
      paidAt: { type: DataTypes.DATE, allowNull: true },
      warnedAt: { type: DataTypes.DATE, allowNull: true },
      suspendSuggestedAt: { type: DataTypes.DATE, allowNull: true },
      suspendedAt: { type: DataTypes.DATE, allowNull: true },
      lastError: { type: DataTypes.TEXT, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false },
      updatedAt: { type: DataTypes.DATE, allowNull: false }
    });
    await q.addIndex("ResellerInvoices", ["slug", "mes"], { unique: true, name: "reseller_invoices_slug_mes" });
  },
  down: async (q: QueryInterface) => {
    await q.dropTable("ResellerInvoices");
    await q.dropTable("ResellerBillings");
    for (const c of ["refundSource", "refundedAt", "platformFeeMode", "platformFeeAmount", "platformFeePct"]) {
      // eslint-disable-next-line no-await-in-loop
      await q.removeColumn("Payments", c);
    }
  }
};
