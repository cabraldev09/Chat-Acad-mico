import { QueryInterface, DataTypes } from "sequelize";

// ESP-021: the area "Boletos" (the monthly bank slips of the students, issued by the institution in the SIAA and imported here as PDFs).
// New tables only (Payment stays the fee of the enrollment): the cycle of a polo in a month, the slips, the batches the owner approves and
// their history, the terms of consent shown on the enrollment form and the record of every template the CRM submits to the Meta (3C).
// The students get the status the SIAA gives them (D1) and the consent to receive the slips by WhatsApp (O-01). Everything is off by
// default: nothing here is written in the settings, and an empty setting is "off" (services/BilletServices/Settings).
const ts = { createdAt: { type: DataTypes.DATE, allowNull: false }, updatedAt: { type: DataTypes.DATE, allowNull: false } };
const user = { type: DataTypes.INTEGER, allowNull: true, references: { model: "Users", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" };

module.exports = {
  up: async (q: QueryInterface) => {
    await q.createTable("BilletCycles", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      month: { type: DataTypes.STRING(7), allowNull: false },
      poloId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Polos", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      // aberto | fechado
      status: { type: DataTypes.STRING(10), allowNull: false, defaultValue: "aberto" },
      createdBy: user,
      // the last time the status of the students (SIAA) was imported for this polo and month
      statusImportedAt: { type: DataTypes.DATE, allowNull: true },
      ...ts
    });
    await q.addIndex("BilletCycles", ["month", "poloId"], { unique: true, name: "billet_cycles_month_polo" });

    await q.createTable("Billets", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      cycleId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "BilletCycles", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      poloId: { type: DataTypes.INTEGER, allowNull: false },
      // null while the PDF names nobody of the polo (to check, or blocked)
      studentId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "Students", key: "id" }, onUpdate: "CASCADE", onDelete: "SET NULL" },
      // mensal | cobranca
      kind: { type: DataTypes.STRING(10), allowNull: false, defaultValue: "mensal" },
      // relative to the private folder of the slips (never under the public folder); null for a charge typed without a PDF, or after the purge
      filePath: { type: DataTypes.STRING(200), allowNull: true },
      fileSha256: { type: DataTypes.STRING(64), allowNull: true },
      pdfRgm: { type: DataTypes.STRING(40), allowNull: true },
      pdfAmountCents: { type: DataTypes.INTEGER, allowNull: true },
      pdfDueDate: { type: DataTypes.DATEONLY, allowNull: true },
      // ok | conferir | bloqueado | sem_boleto ("check" is a reserved word of SQL)
      checkStatus: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "conferir" },
      checkReason: { type: DataTypes.STRING(200), allowNull: true },
      // "sem boleto" (an active student with no PDF): nao_existem_boletos | acordo_sem_2a_via | outro (the text, short and without
      // personal data, goes in checkReason)
      noBilletReason: { type: DataTypes.STRING(30), allowNull: true },
      // the administrator confirmed or corrected the three fields by hand
      confirmedBy: user,
      confirmedAt: { type: DataTypes.DATE, allowNull: true },
      // "cobrar": who marked it and when (kind cobranca)
      chargedBy: user,
      chargedAt: { type: DataTypes.DATE, allowNull: true },
      purgedAt: { type: DataTypes.DATE, allowNull: true },
      createdBy: user,
      ...ts
    });
    // one slip of each kind per student in the cycle (a PDF that names nobody yet has no student)
    await q.sequelize.query(`CREATE UNIQUE INDEX "billets_cycle_student_kind" ON "Billets" ("cycleId", "studentId", "kind") WHERE "studentId" IS NOT NULL`);
    await q.addIndex("Billets", ["fileSha256"], { name: "billets_sha" });

    await q.createTable("BilletBatches", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      cycleId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "BilletCycles", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      poloId: { type: DataTypes.INTEGER, allowNull: false },
      // mensal | cobranca | lembrete
      kind: { type: DataTypes.STRING(10), allowNull: false },
      // rascunho | aguardando | aprovado | recusado | enviando | concluido | cancelado | pausado
      status: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "rascunho" },
      contentHash: { type: DataTypes.STRING(64), allowNull: true },
      // what the approval saw (counts and the total only)
      summary: { type: DataTypes.JSONB, allowNull: true },
      templateName: { type: DataTypes.STRING(120), allowNull: true },
      templateVersion: { type: DataTypes.STRING(64), allowNull: true },
      scheduledFor: { type: DataTypes.DATE, allowNull: true },
      submittedBy: user,
      submittedAt: { type: DataTypes.DATE, allowNull: true },
      decidedBy: user,
      decidedAt: { type: DataTypes.DATE, allowNull: true },
      decisionNote: { type: DataTypes.STRING(300), allowNull: true },
      createdBy: user,
      ...ts
    });
    await q.createTable("BilletBatchItems", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      batchId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "BilletBatches", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      billetId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "Billets", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      ...ts
    });
    await q.addIndex("BilletBatchItems", ["batchId", "billetId"], { unique: true, name: "billet_batch_items_unique" });
    await q.createTable("BilletBatchEvents", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      batchId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "BilletBatches", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      userId: user,
      // criado | enviado_para_aprovacao | aprovado | recusado | voltou_para_rascunho | cancelado
      action: { type: DataTypes.STRING(30), allowNull: false },
      note: { type: DataTypes.STRING(300), allowNull: true },
      ...ts
    });

    // every import of the relation of the SIAA (WACDREL19) of a polo in a cycle: the polo code and the semester of the title, the SHA-256 of
    // the file (computed in the browser; the file never reaches the server) and the counts. A second one of the same polo and semester, or of
    // the same file, is refused as a copy unless the administrator asks to replace (recorded here: who, and which import it replaced).
    await q.createTable("BilletImports", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      cycleId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "BilletCycles", key: "id" }, onUpdate: "CASCADE", onDelete: "CASCADE" },
      poloId: { type: DataTypes.INTEGER, allowNull: false },
      siaaCode: { type: DataTypes.STRING(20), allowNull: false },
      term: { type: DataTypes.STRING(7), allowNull: false },
      fileSha256: { type: DataTypes.STRING(64), allowNull: false },
      // only counts and line numbers, never a name or a value of a cell
      summary: { type: DataTypes.JSONB, allowNull: true },
      replacesId: { type: DataTypes.INTEGER, allowNull: true },
      userId: user,
      ...ts
    });
    await q.addIndex("BilletImports", ["cycleId"], { name: "billet_imports_cycle" });

    // the terms a person accepts on the enrollment form (the text stays here; the form keeps the version and the hash of what it showed)
    await q.createTable("ConsentTerms", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      kind: { type: DataTypes.STRING(30), allowNull: false },
      version: { type: DataTypes.STRING(30), allowNull: false },
      text: { type: DataTypes.TEXT, allowNull: false },
      hash: { type: DataTypes.STRING(64), allowNull: false },
      ...ts
    });
    await q.addIndex("ConsentTerms", ["kind", "version"], { unique: true, name: "consent_terms_kind_version" });

    // every template the CRM created or removed on the Meta (3C, O-03): who, when, the name, the category asked and the hash of the body;
    // for a template of the slips, the text the owner approved. Never any data of a student.
    await q.createTable("TemplateSubmissions", {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      // create | delete
      action: { type: DataTypes.STRING(10), allowNull: false },
      name: { type: DataTypes.STRING(120), allowNull: false },
      category: { type: DataTypes.STRING(20), allowNull: true },
      headerFormat: { type: DataTypes.STRING(10), allowNull: true },
      bodyHash: { type: DataTypes.STRING(64), allowNull: true },
      approvedText: { type: DataTypes.TEXT, allowNull: true },
      approvedBy: { type: DataTypes.STRING(120), allowNull: true },
      approvedAt: { type: DataTypes.DATEONLY, allowNull: true },
      result: { type: DataTypes.STRING(200), allowNull: true },
      whatsappId: { type: DataTypes.INTEGER, allowNull: true },
      userId: user,
      ...ts
    });

    // D1: the status of the student in the SIAA (as it came), the month it was imported for, and the administrator's adjustment
    // "0 - Em Curso" → code "0", text "Em Curso"; the semester of the relation ("2026/2")
    await q.addColumn("Students", "siaaStatusCode", { type: DataTypes.STRING(10), allowNull: true });
    await q.addColumn("Students", "siaaStatusText", { type: DataTypes.STRING(60), allowNull: true });
    await q.addColumn("Students", "siaaTerm", { type: DataTypes.STRING(7), allowNull: true });
    await q.addColumn("Students", "siaaStatusAt", { type: DataTypes.DATE, allowNull: true });
    await q.addColumn("Students", "siaaStatusMonth", { type: DataTypes.STRING(7), allowNull: true });
    await q.addColumn("Students", "financeActiveOverride", { type: DataTypes.BOOLEAN, allowNull: true });
    await q.addColumn("Students", "financeOverrideBy", user);
    await q.addColumn("Students", "financeOverrideAt", { type: DataTypes.DATE, allowNull: true });
    await q.addColumn("Students", "financeOverrideNote", { type: DataTypes.STRING(200), allowNull: true });
    // O-01: the consent to receive the slips by WhatsApp; withdrawing it only writes the date (nothing is erased)
    await q.addColumn("Students", "whatsappOptInAt", { type: DataTypes.DATE, allowNull: true });
    await q.addColumn("Students", "whatsappOptInSource", { type: DataTypes.STRING(60), allowNull: true });
    await q.addColumn("Students", "whatsappOptInBy", user);
    await q.addColumn("Students", "whatsappOptInTermVersion", { type: DataTypes.STRING(30), allowNull: true });
    await q.addColumn("Students", "whatsappOptInDocRef", { type: DataTypes.STRING(120), allowNull: true });
    await q.addColumn("Students", "whatsappOptInNote", { type: DataTypes.STRING(200), allowNull: true });
    await q.addColumn("Students", "whatsappOptInRevokedAt", { type: DataTypes.DATE, allowNull: true });
    // the enrollment form: the financial consent, separate from the consent of the data (LGPD)
    await q.addColumn("EnrollmentForms", "financeCommsConsentAt", { type: DataTypes.DATE, allowNull: true });
    await q.addColumn("EnrollmentForms", "financeCommsTermVersion", { type: DataTypes.STRING(30), allowNull: true });
    await q.addColumn("EnrollmentForms", "financeCommsTermHash", { type: DataTypes.STRING(64), allowNull: true });
    // the contact of the polo for the slips (only in the e-mail: on the WhatsApp the number is the polo's own)
    await q.addColumn("Polos", "financeContact", { type: DataTypes.STRING(120), allowNull: true });
    // the code of the polo in the SIAA (the title of the relation says it): set by the administrator, one per polo
    await q.addColumn("Polos", "siaaCode", { type: DataTypes.STRING(20), allowNull: true });
    await q.sequelize.query(`CREATE UNIQUE INDEX "polos_siaa_code" ON "Polos" ("siaaCode") WHERE "siaaCode" IS NOT NULL`);
  },
  // migracao-destrutiva-aprovada: desfaz só o que esta migração criou (apaga os dados de boletos: só com o dono)
  down: async (q: QueryInterface) => {
    await q.removeColumn("Polos", "siaaCode");
    await q.removeColumn("Polos", "financeContact");
    for (const c of ["financeCommsConsentAt", "financeCommsTermVersion", "financeCommsTermHash"]) await q.removeColumn("EnrollmentForms", c);
    for (const c of ["siaaStatusCode", "siaaStatusText", "siaaTerm", "siaaStatusAt", "siaaStatusMonth", "financeActiveOverride", "financeOverrideBy", "financeOverrideAt", "financeOverrideNote", "whatsappOptInAt", "whatsappOptInSource", "whatsappOptInBy", "whatsappOptInTermVersion", "whatsappOptInDocRef", "whatsappOptInNote", "whatsappOptInRevokedAt"]) {
      await q.removeColumn("Students", c);
    }
    for (const t of ["TemplateSubmissions", "ConsentTerms", "BilletImports", "BilletBatchEvents", "BilletBatchItems", "BilletBatches", "Billets", "BilletCycles"]) await q.dropTable(t);
  }
};
