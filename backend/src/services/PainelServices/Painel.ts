import { QueryTypes } from "sequelize";

import sequelize from "../../database";
import AppError from "../../errors/AppError";
import { getAppTz } from "../../helpers/AppTime";
import { roleOf } from "../../helpers/Roles";
import { ticketPoloSql, ticketPolosOf } from "../../helpers/TicketPoloScope";
import { dayOf, portable } from "../../helpers/sqlDialect";
import { resolvePeriod } from "../AnalyticsServices/AnalyticsService";

// T03, o painel de atendimento e de atividades (tela /painel, chave ui_v2_dashboard). Só leitura.
// Quem vê o quê (nunca lido do pedido):
//   admin        tudo; pode filtrar por um polo
//   coordenacao  as conversas e as tarefas dos seus polos (PoloMembers) e as suas; o filtro só aceita um dos seus polos (outro = 403)
//   os demais    só o que é seu (conversas com eles, tarefas deles); o filtro de polo não vale para eles
// Conversas que contam: as de clientes (BASE): sem grupo, sem histórico importado, sem contato da equipe, pessoal ou de canal.

const q = async (sql: string, replacements: Record<string, any>): Promise<any[]> =>
  (await sequelize.query(portable(sql), { replacements, type: QueryTypes.SELECT })) as any[];

const num = (v: any): number => Number(v || 0);
const avg = (sum: number, n: number): number | null => (n ? Math.round(sum / n) : null);

const BASE = `t.isHistorical = false AND t.isGroup = false AND NOT EXISTS (SELECT 1 FROM Contacts sc WHERE sc.id = t.contactId AND (sc.isStaff = true OR sc.isPersonal = true OR sc.kind <> 'person'))`;

export const TASK_TYPE_LABEL: Record<string, string> = {
  ligar: "Ligação", whatsapp: "WhatsApp", email: "E-mail", visita: "Visita", proposta: "Proposta", documentos: "Documentos", matricula: "Matrícula", outro: "Outro"
};

export interface Viewer { id: number; role: string }
export interface Scope { kind: "all" | "polos" | "own"; me: number; polos: number[] | null; poloId: number | null }

export const viewerOf = (user: any): Viewer => ({ id: Number(user.id), role: roleOf(user) });

const idList = (ids: number[]): string => {
  const list = ids.map(Number).filter(n => Number.isInteger(n) && n > 0);
  return list.length ? list.join(",") : "0";
};

// the scope of the person, with the polo asked for checked against it
export const scopeOf = async (viewer: Viewer, poloIdRaw: unknown): Promise<Scope> => {
  const asked = poloIdRaw === undefined || poloIdRaw === null || poloIdRaw === "" ? null : Number(poloIdRaw);
  if (asked !== null && (!Number.isInteger(asked) || asked <= 0)) throw new AppError("ERR_NO_PERMISSION", 403);
  if (viewer.role === "admin") return { kind: "all", me: viewer.id, polos: null, poloId: asked };
  if (viewer.role === "coordenacao") {
    const polos = (await ticketPolosOf("coordenacao", viewer.id)) || [];
    if (asked !== null && !polos.includes(asked)) throw new AppError("ERR_NO_PERMISSION", 403);
    return { kind: "polos", me: viewer.id, polos, poloId: asked };
  }
  return { kind: "own", me: viewer.id, polos: [], poloId: null };
};

// SQL over the ticket alias `t`
export const ticketScopeSql = (s: Scope): string => {
  if (s.kind === "own") return `t.userId = ${s.me}`;
  if (s.poloId) return ticketPoloSql([s.poloId], false, "t", true);
  if (s.kind === "all") return "1=1";
  return `(${ticketPoloSql(s.polos || [], false, "t", true)} OR t.userId = ${s.me})`;
};

// SQL over the task alias `k` (its lead is `kl`)
export const taskScopeSql = (s: Scope): string => {
  const leadIn = (ids: number[]) => `EXISTS (SELECT 1 FROM Leads kl WHERE kl.id = k.leadId AND kl.poloId IN (${idList(ids)}))`;
  if (s.kind === "own") return `k.userId = ${s.me}`;
  if (s.poloId) return leadIn([s.poloId]);
  if (s.kind === "all") return "1=1";
  return `(${leadIn(s.polos || [])} OR k.userId = ${s.me})`;
};

// the polos the person may filter by
const polosFor = async (s: Scope): Promise<Array<{ id: number; name: string }>> => {
  if (s.kind === "own") return [];
  const where = s.kind === "polos" ? ` AND id IN (${idList(s.polos || [])})` : "";
  return (await q(`SELECT id, name FROM Polos WHERE active = true${where} ORDER BY name`, {})).map(p => ({ id: num(p.id), name: p.name }));
};

// every day of the period, so a day with nothing still shows (as zero)
export const daysOf = (from: string, to: string): string[] => {
  const out: string[] = [];
  const d = new Date(`${from}T12:00:00Z`);
  const end = new Date(`${to}T12:00:00Z`);
  while (d <= end && out.length < 400) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
};

const dayKey = (v: any): string => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

interface Acc { started: number; finished: number; inProgress: number; waiting: number; startSum: number; startN: number; durSum: number; durN: number; replySum: number; replyN: number }
const acc = (): Acc => ({ started: 0, finished: 0, inProgress: 0, waiting: 0, startSum: 0, startN: 0, durSum: 0, durN: 0, replySum: 0, replyN: 0 });
const out = (a: Acc) => ({
  started: a.started,
  finished: a.finished,
  inProgress: a.inProgress,
  waiting: a.waiting,
  avgReplySeconds: avg(a.replySum, a.replyN),
  avgStartSeconds: avg(a.startSum, a.startN),
  avgDurationSeconds: avg(a.durSum, a.durN)
});

// ------------------------------------------------------------------------------------------------ Atendimento
export const attendance = async (viewer: Viewer, query: any): Promise<any> => {
  const p = resolvePeriod({ range: query.range || "custom", from: query.from, to: query.to });
  const s = await scopeOf(viewer, query.poloId);
  const tz = getAppTz();
  const SCOPE = ticketScopeSql(s);
  const rep = { from: p.start, to: p.end };
  const local = `(t.createdAt AT TIME ZONE '${tz}')`;

  const [tickets, heat, replies, live, polos] = await Promise.all([
    // one row per conversation started in the period (with what the blocks need); the period is at most 12 months
    q(
      `SELECT t.id, t.status, t.userId, u.name AS userName, t.queueId, qu.name AS queueName, t.whatsappId, w.name AS connectionName,
              COALESCE(w.channel, 'whatsapp') AS channel, ${dayOf("t.createdAt")} AS day,
              CASE WHEN t.firstResponseAt >= t.createdAt THEN EXTRACT(EPOCH FROM (t.firstResponseAt - t.createdAt)) END AS startSecs,
              CASE WHEN t.status = 'closed' AND t.closedAt >= t.createdAt THEN EXTRACT(EPOCH FROM (t.closedAt - t.createdAt)) END AS durSecs
       FROM Tickets t LEFT JOIN Users u ON u.id = t.userId LEFT JOIN Queues qu ON qu.id = t.queueId LEFT JOIN Whatsapps w ON w.id = t.whatsappId
       WHERE t.createdAt BETWEEN :from AND :to AND ${BASE} AND ${SCOPE}
       LIMIT 200000`,
      rep
    ),
    q(
      `SELECT CAST(EXTRACT(DOW FROM ${local}) AS INTEGER) AS dow, CAST(EXTRACT(HOUR FROM ${local}) AS INTEGER) AS hour, COUNT(*) AS n
       FROM Tickets t WHERE t.createdAt BETWEEN :from AND :to AND ${BASE} AND ${SCOPE}
       GROUP BY 1, 2`,
      rep
    ),
    // reply time, computed in the database over EVERY message of the period (no cut): in each conversation, the first message of a run of
    // the customer starts the wait and the first message of the team after it ends it (the system's own messages, authorUserId 0, are not
    // an answer of the team). Clock time, like "para iniciar" and "duração". Summed by the day of the answer and the queue and person
    // of the conversation.
    q(
      `WITH seq AS (
         SELECT m.id AS mid, m.ticketId, m.createdAt, m.fromMe, LAG(m.fromMe) OVER (PARTITION BY m.ticketId ORDER BY m.createdAt, m.id) AS prevFromMe
         FROM Messages m JOIN Tickets t ON t.id = m.ticketId
         WHERE m.createdAt BETWEEN :from AND :to AND m.isDeleted = false AND (m.fromMe = false OR m.authorUserId IS NULL OR m.authorUserId <> 0)
           AND ${BASE} AND ${SCOPE}
       ), turns AS (
         SELECT ticketId, createdAt, fromMe,
                LAG(createdAt) OVER (PARTITION BY ticketId ORDER BY createdAt, mid) AS prevAt,
                LAG(fromMe) OVER (PARTITION BY ticketId ORDER BY createdAt, mid) AS prevTurnFromMe
         FROM seq WHERE prevFromMe IS NULL OR prevFromMe <> fromMe
       )
       SELECT ${dayOf("tu.createdAt")} AS day, t.queueId, qu.name AS queueName, t.userId, u.name AS userName,
              SUM(EXTRACT(EPOCH FROM (tu.createdAt - tu.prevAt))) AS secs, COUNT(*) AS n
       FROM turns tu JOIN Tickets t ON t.id = tu.ticketId LEFT JOIN Queues qu ON qu.id = t.queueId LEFT JOIN Users u ON u.id = t.userId
       WHERE tu.fromMe = true AND tu.prevTurnFromMe = false
       GROUP BY 1, t.queueId, qu.name, t.userId, u.name`,
      rep
    ),
    // in progress now (not tied to the period): waiting for someone, or with someone
    q(
      `SELECT t.id, t.status, c.name AS contactName, qu.name AS queueName, u.name AS userName, t.createdAt, t.lastMessageFromMe,
              COALESCE(t.lastMessageAt, t.updatedAt) AS lastAt
       FROM Tickets t JOIN Contacts c ON c.id = t.contactId LEFT JOIN Queues qu ON qu.id = t.queueId LEFT JOIN Users u ON u.id = t.userId
       WHERE t.status IN ('open', 'pending') AND t.archivedAt IS NULL AND ${BASE} AND ${SCOPE}
       ORDER BY t.createdAt ASC LIMIT 50`,
      {}
    ),
    polosFor(s)
  ]);

  const total = acc();
  const byQueue = new Map<string, Acc & { id: number | null; name: string }>();
  const byUser = new Map<string, Acc & { id: number | null; name: string }>();
  const byConnection = new Map<string, { id: number | null; name: string; channel: string; started: number }>();
  const byChannel = new Map<string, number>();
  const perDay = new Map<string, { started: number; startSum: number; startN: number }>();
  const days = daysOf(p.from, p.to);
  days.forEach(d => perDay.set(d, { started: 0, startSum: 0, startN: 0 }));

  const add = (a: Acc, r: any) => {
    a.started += 1;
    if (r.status === "closed") a.finished += 1;
    else if (r.status === "open") a.inProgress += 1;
    else if (r.status === "pending") a.waiting += 1;
    if (r.startSecs !== null && r.startSecs !== undefined) { a.startSum += num(r.startSecs); a.startN += 1; }
    if (r.durSecs !== null && r.durSecs !== undefined) { a.durSum += num(r.durSecs); a.durN += 1; }
  };
  tickets.forEach(r => {
    add(total, r);
    const qk = String(r.queueId ?? "none");
    if (!byQueue.has(qk)) byQueue.set(qk, { ...acc(), id: r.queueId === null ? null : num(r.queueId), name: r.queueName || "Sem fila" });
    add(byQueue.get(qk)!, r);
    const uk = String(r.userId ?? "none");
    if (!byUser.has(uk)) byUser.set(uk, { ...acc(), id: r.userId === null ? null : num(r.userId), name: r.userName || "Sem atendente" });
    add(byUser.get(uk)!, r);
    const ck = String(r.whatsappId ?? "none");
    if (!byConnection.has(ck)) byConnection.set(ck, { id: r.whatsappId === null ? null : num(r.whatsappId), name: r.connectionName || "Sem conexão", channel: r.channel, started: 0 });
    byConnection.get(ck)!.started += 1;
    byChannel.set(r.channel, (byChannel.get(r.channel) || 0) + 1);
    const d = perDay.get(dayKey(r.day));
    if (d) {
      d.started += 1;
      if (r.startSecs !== null && r.startSecs !== undefined) { d.startSum += num(r.startSecs); d.startN += 1; }
    }
  });

  // reply time (already summed in the database): the total, the day of the answer, and the queue and person of the conversation (a queue or
  // person with answers but no conversation started in the period shows with 0 started)
  const replyDay = new Map<string, { sum: number; n: number }>();
  replies.forEach(r => {
    const secs = num(r.secs);
    const n = num(r.n);
    if (!n) return;
    total.replySum += secs;
    total.replyN += n;
    const k = dayKey(r.day);
    const d = replyDay.get(k) || { sum: 0, n: 0 };
    replyDay.set(k, { sum: d.sum + secs, n: d.n + n });
    const qk = String(r.queueId ?? "none");
    if (!byQueue.has(qk)) byQueue.set(qk, { ...acc(), id: r.queueId === null ? null : num(r.queueId), name: r.queueName || "Sem fila" });
    byQueue.get(qk)!.replySum += secs;
    byQueue.get(qk)!.replyN += n;
    const uk = String(r.userId ?? "none");
    if (!byUser.has(uk)) byUser.set(uk, { ...acc(), id: r.userId === null ? null : num(r.userId), name: r.userName || "Sem atendente" });
    byUser.get(uk)!.replySum += secs;
    byUser.get(uk)!.replyN += n;
  });

  const grid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  heat.forEach(h => { if (grid[num(h.dow)] && num(h.hour) >= 0 && num(h.hour) < 24) grid[num(h.dow)][num(h.hour)] = num(h.n); });

  // onda 4: when the leads answer (the messages they wrote in the period, in the conversations of the scope, only people of the CRM)
  const mlocal = `(m.createdAt AT TIME ZONE '${tz}')`;
  const replyRows = await q(
    `SELECT CAST(EXTRACT(DOW FROM ${mlocal}) AS INTEGER) AS dow, CAST(EXTRACT(HOUR FROM ${mlocal}) AS INTEGER) AS hour, COUNT(*) AS n
     FROM Messages m JOIN Tickets t ON t.id = m.ticketId
     WHERE m.createdAt BETWEEN :from AND :to AND m.fromMe = false AND m.isDeleted = false AND ${BASE} AND ${SCOPE}
       AND EXISTS (SELECT 1 FROM Leads rl WHERE rl.contactId = t.contactId)
     GROUP BY 1, 2`,
    rep
  );
  const replyGrid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  replyRows.forEach(h => { if (replyGrid[num(h.dow)] && num(h.hour) >= 0 && num(h.hour) < 24) replyGrid[num(h.dow)][num(h.hour)] = num(h.n); });

  const now = Date.now();
  const isTrue = (v: any): boolean => v === true || v === 1 || v === "t" || v === "true";
  const sortRows = <T extends { started: number; name: string }>(list: T[]): T[] => list.sort((a, b) => b.started - a.started || a.name.localeCompare(b.name, "pt-BR"));

  return {
    period: { from: p.from, to: p.to },
    scope: s.kind,
    poloId: s.poloId,
    polos,
    totals: out(total),
    perDay: days.map(d => ({ day: d, started: perDay.get(d)!.started, avgStartSeconds: avg(perDay.get(d)!.startSum, perDay.get(d)!.startN) })),
    replyByDay: days.map(d => ({ day: d, avgReplySeconds: replyDay.has(d) ? avg(replyDay.get(d)!.sum, replyDay.get(d)!.n) : null })),
    heat: grid,
    replyHeat: replyGrid,
    byQueue: sortRows([...byQueue.values()].map(a => ({ id: a.id, name: a.name, ...out(a) }))),
    byUser: sortRows([...byUser.values()].map(a => ({ id: a.id, name: a.name, ...out(a) }))),
    byConnection: sortRows([...byConnection.values()]),
    byChannel: [...byChannel.entries()].map(([channel, started]) => ({ channel, started })).sort((a, b) => b.started - a.started),
    live: live.map(t => ({
      ticketId: num(t.id),
      status: t.status,
      contactName: t.contactName || "Sem nome",
      queueName: t.queueName || "Sem fila",
      userName: t.userName || null,
      // waiting: since it arrived (no one took it) or since the customer's last message without an answer
      waitingSeconds: t.status === "pending"
        ? Math.max(0, Math.round((now - new Date(t.createdAt).getTime()) / 1000))
        : !isTrue(t.lastMessageFromMe) && t.lastAt ? Math.max(0, Math.round((now - new Date(t.lastAt).getTime()) / 1000)) : 0,
      durationSeconds: Math.max(0, Math.round((now - new Date(t.createdAt).getTime()) / 1000))
    }))
  };
};

// ------------------------------------------------------------------------------------------------ Atividades
// The tasks of the CRM whose date (dueAt) is in the period: done (doneAt), open (not done, date still ahead) and late (not done, date gone).
export const activities = async (viewer: Viewer, query: any): Promise<any> => {
  const p = resolvePeriod({ range: query.range || "custom", from: query.from, to: query.to });
  const s = await scopeOf(viewer, query.poloId);
  const SCOPE = taskScopeSql(s);
  const rep = { from: p.start, to: p.end };
  const [rows, polos] = await Promise.all([
    q(
      `SELECT k.type, k.userId, u.name AS userName, ${dayOf("k.dueAt")} AS day,
              CASE WHEN k.doneAt IS NOT NULL THEN 1 ELSE 0 END AS done,
              CASE WHEN k.doneAt IS NULL AND k.dueAt < NOW() THEN 1 ELSE 0 END AS late,
              CASE WHEN k.doneAt IS NOT NULL AND k.doneAt >= k.createdAt THEN EXTRACT(EPOCH FROM (k.doneAt - k.createdAt)) END AS doneSecs
       FROM LeadTasks k LEFT JOIN Users u ON u.id = k.userId
       WHERE k.dueAt BETWEEN :from AND :to AND ${SCOPE}
       LIMIT 200000`,
      rep
    ),
    polosFor(s)
  ]);

  interface T { total: number; open: number; done: number; late: number; sum: number; n: number }
  const t0 = (): T => ({ total: 0, open: 0, done: 0, late: 0, sum: 0, n: 0 });
  const put = (a: T, r: any) => {
    a.total += 1;
    if (num(r.done)) a.done += 1;
    else if (num(r.late)) a.late += 1;
    else a.open += 1;
    if (r.doneSecs !== null && r.doneSecs !== undefined) { a.sum += num(r.doneSecs); a.n += 1; }
  };
  const view = (a: T) => ({ total: a.total, open: a.open, done: a.done, late: a.late, avgDoneSeconds: avg(a.sum, a.n) });
  const total = t0();
  const byUser = new Map<string, T & { id: number | null; name: string }>();
  const byType = new Map<string, T & { type: string; name: string }>();
  const days = daysOf(p.from, p.to);
  const doneDay = new Map<string, number>(days.map(d => [d, 0]));
  rows.forEach(r => {
    put(total, r);
    const uk = String(r.userId ?? "none");
    if (!byUser.has(uk)) byUser.set(uk, { ...t0(), id: r.userId === null ? null : num(r.userId), name: r.userName || "Sem responsável" });
    put(byUser.get(uk)!, r);
    const type = TASK_TYPE_LABEL[r.type] ? r.type : "outro";
    if (!byType.has(type)) byType.set(type, { ...t0(), type, name: TASK_TYPE_LABEL[type] });
    put(byType.get(type)!, r);
    const k = dayKey(r.day);
    if (num(r.done) && doneDay.has(k)) doneDay.set(k, (doneDay.get(k) || 0) + 1);
  });
  const sortRows = <X extends { total: number; name: string }>(list: X[]): X[] => list.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "pt-BR"));
  return {
    period: { from: p.from, to: p.to },
    scope: s.kind,
    poloId: s.poloId,
    polos,
    totals: view(total),
    doneByDay: days.map(d => ({ day: d, done: doneDay.get(d) || 0 })),
    byUser: sortRows([...byUser.values()].map(a => ({ id: a.id, name: a.name, ...view(a) }))),
    byType: sortRows([...byType.values()].map(a => ({ type: a.type, name: a.name, ...view(a) })))
  };
};

// ------------------------------------------------------------------------------------------------ Planilha (só administrador)
// Só números agregados (nenhum nome de contato, telefone ou mensagem): indicadores, dias, filas, atendentes e tipos.
const cell = (v: any): string => {
  const s = v === null || v === undefined ? "" : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const minutes = (secs: number | null): string => (secs === null ? "" : (secs / 60).toFixed(1).replace(".", ","));

export const exportCsv = async (viewer: Viewer, query: any): Promise<{ name: string; body: string }> => {
  const lines: any[][] = [];
  if (query.aba === "atividades") {
    const d = await activities(viewer, query);
    lines.push(["Painel de atividades", `${d.period.from} a ${d.period.to}`]);
    lines.push([]);
    lines.push(["Indicador", "Valor"]);
    lines.push(["Total", d.totals.total], ["Em aberto", d.totals.open], ["Finalizadas", d.totals.done], ["Atrasadas", d.totals.late], ["Tempo médio para concluir (min)", minutes(d.totals.avgDoneSeconds)]);
    lines.push([]);
    lines.push(["Dia", "Finalizadas"]);
    d.doneByDay.forEach((r: any) => lines.push([r.day, r.done]));
    for (const [title, list] of [["Responsável", d.byUser], ["Tipo", d.byType]] as Array<[string, any[]]>) {
      lines.push([]);
      lines.push([title, "Total", "Em aberto", "Finalizadas", "Atrasadas", "Tempo médio para concluir (min)"]);
      list.forEach(r => lines.push([r.name, r.total, r.open, r.done, r.late, minutes(r.avgDoneSeconds)]));
    }
    return { name: `painel-atividades-${d.period.from}-${d.period.to}.csv`, body: `\uFEFF${lines.map(l => l.map(cell).join(";")).join("\r\n")}` };
  }
  const d = await attendance(viewer, query);
  lines.push(["Painel de atendimento", `${d.period.from} a ${d.period.to}`]);
  lines.push([]);
  lines.push(["Indicador", "Valor"]);
  lines.push(
    ["Iniciados", d.totals.started], ["Finalizados", d.totals.finished], ["Em atendimento", d.totals.inProgress], ["Aguardando", d.totals.waiting],
    ["Tempo médio de resposta (min)", minutes(d.totals.avgReplySeconds)], ["Tempo médio para iniciar (min)", minutes(d.totals.avgStartSeconds)],
    ["Duração média (min)", minutes(d.totals.avgDurationSeconds)]
  );
  lines.push([]);
  lines.push(["Dia", "Iniciados", "Tempo para iniciar (min)", "Tempo de resposta (min)"]);
  d.perDay.forEach((r: any, i: number) => lines.push([r.day, r.started, minutes(r.avgStartSeconds), minutes(d.replyByDay[i].avgReplySeconds)]));
  for (const [title, list] of [["Fila", d.byQueue], ["Atendente", d.byUser]] as Array<[string, any[]]>) {
    lines.push([]);
    lines.push([title, "Iniciados", "Finalizados", "Em atendimento", "Aguardando", "Resposta (min)", "Iniciar (min)", "Duração (min)"]);
    list.forEach(r => lines.push([r.name, r.started, r.finished, r.inProgress, r.waiting, minutes(r.avgReplySeconds), minutes(r.avgStartSeconds), minutes(r.avgDurationSeconds)]));
  }
  lines.push([]);
  lines.push(["Conexão", "Canal", "Iniciados"]);
  d.byConnection.forEach((r: any) => lines.push([r.name, r.channel, r.started]));
  lines.push([]);
  lines.push(["Dia da semana", ...Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}h`)]);
  const DOW = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  d.heat.forEach((row: number[], i: number) => lines.push([DOW[i], ...row]));
  return { name: `painel-atendimento-${d.period.from}-${d.period.to}.csv`, body: `\uFEFF${lines.map(l => l.map(cell).join(";")).join("\r\n")}` };
};
