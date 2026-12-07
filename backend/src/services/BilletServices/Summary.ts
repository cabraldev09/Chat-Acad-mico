import { Op, fn, col } from "sequelize";

import AppError from "../../errors/AppError";
import Billet from "../../models/Billet";
import BilletBatch from "../../models/BilletBatch";
import BilletCycle from "../../models/BilletCycle";
import BilletSend from "../../models/BilletSend";
import Polo from "../../models/Polo";
import Student from "../../models/Student";
import { isMonth } from "./Cycle";
import { countable, countedOf, stateContext } from "./Status";
import { emptyCounts, paymentCounts } from "./StatusRules";

// Resumo por polo do mês, para os cartões da tela de boletos: só números (nenhum nome, CPF ou telefone de aluno).
// `readable` = polos que quem pede pode ler (null = todos), o mesmo filtro das outras rotas da área.
export const monthSummary = async (month: string, readable: number[] | null) => {
  if (!isMonth(month)) throw new AppError("ERR_BILLET_MONTH", 400);
  const polos = await Polo.findAll({
    where: { active: true, ...(readable === null ? {} : { id: { [Op.in]: readable.length ? readable : [0] } }) } as any,
    attributes: ["id", "name", "siaaCode"], order: [["name", "ASC"]]
  });
  const ids = polos.map(p => p.id);
  const cycles = ids.length ? await BilletCycle.findAll({ where: { month, poloId: ids } as any, attributes: ["id", "poloId", "selected", "status"] }) : [];
  const cycleOf = new Map(cycles.map(c => [c.poloId, c]));
  const cycleIds = cycles.map(c => c.id);

  const studentRows: any[] = ids.length ? await Student.findAll({ where: { poloId: ids } as any, attributes: ["poloId", [fn("COUNT", col("id")), "n"]], group: ["poloId"], raw: true }) : [];
  const studentsOf = new Map(studentRows.map(r => [Number(r.poloId), Number(r.n)]));

  const billetRows: any[] = cycleIds.length ? await Billet.findAll({ where: { cycleId: cycleIds, kind: "mensal", supersededById: null } as any, attributes: ["cycleId", "checkStatus", [fn("COUNT", col("id")), "n"]], group: ["cycleId", "checkStatus"], raw: true }) : [];
  const billetsOf = new Map<number, Record<string, number>>();
  billetRows.forEach(r => { const m = billetsOf.get(Number(r.cycleId)) || {}; m[r.checkStatus] = Number(r.n); billetsOf.set(Number(r.cycleId), m); });

  // ESP-024 (1a): the payment numbers of each polo: only slips that exist (derived state; "pago" only with a recorded payment)
  const monthly = cycleIds.length ? await Billet.findAll({ where: { cycleId: cycleIds, kind: "mensal", studentId: { [Op.ne]: null } } as any }) : [];
  const stateCtx = await stateContext(monthly);
  const paymentOf = new Map<number, ReturnType<typeof paymentCounts>>();
  cycleIds.forEach(id => paymentOf.set(id, paymentCounts(monthly.filter(b => b.cycleId === id && countable(b)).map(b => countedOf(b, stateCtx)))));

  const batches = cycleIds.length ? await BilletBatch.findAll({ where: { cycleId: cycleIds } as any, attributes: ["id", "cycleId", "status"] }) : [];
  const batchesOf = new Map<number, Record<string, number>>();
  batches.forEach(b => { const m = batchesOf.get(b.cycleId) || {}; m[b.status] = (m[b.status] || 0) + 1; batchesOf.set(b.cycleId, m); });
  const cycleOfBatch = new Map(batches.map(b => [b.id, b.cycleId]));

  const sendRows: any[] = batches.length ? await BilletSend.findAll({ where: { batchId: batches.map(b => b.id) } as any, attributes: ["batchId", "status", [fn("COUNT", col("id")), "n"]], group: ["batchId", "status"], raw: true }) : [];
  const sendsOf = new Map<number, Record<string, number>>();
  sendRows.forEach(r => {
    const cid = cycleOfBatch.get(Number(r.batchId));
    if (!cid) return;
    const m = sendsOf.get(cid) || {};
    m[r.status] = (m[r.status] || 0) + Number(r.n);
    sendsOf.set(cid, m);
  });

  return {
    month,
    polos: polos.map(p => {
      const c = cycleOf.get(p.id);
      const b = c ? billetsOf.get(c.id) || {} : {};
      const bt = c ? batchesOf.get(c.id) || {} : {};
      const s = c ? sendsOf.get(c.id) || {} : {};
      const delivered = (s.entregue || 0) + (s.lido || 0);
      return {
        id: p.id, name: p.name, siaaCode: p.siaaCode || "",
        selected: !!c?.selected, imported: !!c, students: studentsOf.get(p.id) || 0,
        billets: { ok: b.ok || 0, conferir: b.conferir || 0, bloqueado: b.bloqueado || 0, semBoleto: b.sem_boleto || 0 },
        payment: c ? paymentOf.get(c.id) || emptyCounts() : emptyCounts(),
        batches: { rascunho: bt.rascunho || 0, aguardando: bt.aguardando || 0, aprovado: (bt.aprovado || 0) + (bt.enviando || 0) + (bt.pausado || 0), concluido: bt.concluido || 0 },
        sends: { total: Object.values(s).reduce((n, v) => n + v, 0), delivered, sent: s.enviado || 0, failed: (s.falhou || 0) + (s.sem_canal || 0), queued: (s.na_fila || 0) + (s.enviando || 0) }
      };
    })
  };
};
