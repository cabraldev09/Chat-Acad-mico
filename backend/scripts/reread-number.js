#!/usr/bin/env node
// "Reler as conversas de um número" (workflow reler-conversas.yml, run inside the API container): the conversations of the consultants on a
// WhatsApp number are read again by the AI with the current rules. The readings of that number go back to the queue and the worker of the
// API reads them in its next round (up to 30 minutes); this script never calls the AI itself (two readers of the same item would collide).
//   node scripts/reread-number.js <id do número | todos> <nao | sim>
// Prints only identifiers and counts: no name, no phone, no text of a conversation.
require("reflect-metadata");

const [target = "todos", run = "nao"] = process.argv.slice(2);

(async () => {
  const db = require("../dist/database").default;
  const { QueryTypes } = require("sequelize");
  const { readingSettings } = require("../dist/services/ReadingServices/Queue");
  const { importCandidates, rereadNumber } = require("../dist/services/ReadingServices/ImportedLeads");
  const q = (sql, replacements = {}) => db.query(sql, { replacements, type: QueryTypes.SELECT });
  try {
    const cfg = await readingSettings();
    if (!cfg.enabled) {
      console.log("A leitura das conversas está desligada (Integrações). Nada foi alterado.");
      process.exitCode = 2;
      return;
    }
    if (target !== "todos" && !/^\d+$/.test(target)) {
      console.log(`Número inválido: use o id do número ou "todos".`);
      process.exitCode = 1;
      return;
    }
    const numbers = await q(`SELECT w.id, w.channel FROM "Whatsapps" w WHERE w.channel IN ('whatsapp', 'whatsapp_cloud') ${target === "todos" ? "" : "AND w.id = :id"} ORDER BY w.id`, { id: Number(target) || 0 });
    if (!numbers.length) {
      console.log("Nenhum número encontrado.");
      process.exitCode = 1;
      return;
    }
    let total = 0;
    for (const w of numbers) {
      const [counts] = await q(`SELECT
          SUM(CASE WHEN r.status = 'feita' THEN 1 ELSE 0 END) AS feitas,
          SUM(CASE WHEN r.status IN ('pendente', 'reservada') THEN 1 ELSE 0 END) AS fila,
          SUM(CASE WHEN r.status = 'falhou' THEN 1 ELSE 0 END) AS falhas
        FROM "ConversationReadings" r JOIN "Tickets" t ON t.id = r."ticketId" WHERE r.kind = 'importacao' AND t."whatsappId" = :id`, { id: w.id });
      const fresh = (await importCandidates(w.id, 5000)).length;
      const line = `número ${w.id} (${w.channel === "whatsapp" ? "QR Code" : "oficial"}): ${Number(counts.feitas) || 0} lidas, ${Number(counts.fila) || 0} na fila, ${Number(counts.falhas) || 0} com falha, ${fresh} novas para ler`;
      if (run !== "sim") {
        console.log(line);
        continue;
      }
      const queued = await rereadNumber(w.id);
      total += queued;
      console.log(`${line} -> ${queued} na fila para ler de novo`);
    }
    if (run === "sim") console.log(`Total: ${total} conversas na fila. A API lê na próxima rodada (até 30 minutos).`);
    else console.log("Só conferência: nada foi alterado. Rode com executar = sim para ler de novo.");
  } finally {
    await db.close();
  }
})().catch(err => {
  console.error(`Falhou: ${err && err.message}`);
  process.exit(1);
});
