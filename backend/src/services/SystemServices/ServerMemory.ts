import fs from "fs";
import os from "os";
import path from "path";

import { WWEBJS_AUTH_DIR } from "../../config/paths";
import Whatsapp from "../../models/Whatsapp";
import { leftoverBrowserPids } from "../../providers/WhatsApp/Implementations/browserProcesses";

// Prontidão: how much memory the server has and how much each WhatsApp number by QR Code takes (every one runs its own Chromium). It only informs
// and warns: the limit that is really applied (WHATSAPP_MAX_QR, see maxQr) is not changed here.

// memory kept for the API (heap of 1.5 GB), the database, the proxy, the operating system and the peaks of everything else (MB).
// Seen on a KVM 2 (8 GB): about 3 GB used with a single QR number off, so 3 GB is kept.
export const RESERVE_MB = 3072;
// what one connected QR Code number takes (its Chromium and the page of WhatsApp Web), in MB: a cautious estimate (a real server measured 1.9 GB).
// WHATSAPP_QR_MB replaces it when the real use is known. Used when no number can be measured; with measured numbers their average is used.
export const PER_QR_MB = 800;
export const perQrMb = (): number => (Number(process.env.WHATSAPP_QR_MB) > 0 ? Number(process.env.WHATSAPP_QR_MB) : PER_QR_MB);

// the maximum of QR numbers this server holds: (total memory - reserve) / use of one number, rounded down, never below 0
export const suggestedMaxQr = (totalMb: number, reserveMb = RESERVE_MB, perQr = PER_QR_MB): number => Math.max(0, Math.floor((totalMb - reserveMb) / perQr));

// the maximum in force today (the same expression the screens of Conexões use to refuse a number past it)
export const maxQr = (): number => Number(process.env.WHATSAPP_MAX_QR || 3);

const readNum = (file: string): number | null => {
  try {
    const raw = fs.readFileSync(file, "utf8").trim();
    return /^\d+$/.test(raw) ? Number(raw) : null;
  } catch (e) {
    return null;
  }
};

// the memory ceiling of the container (cgroup v2, then v1), in MB; null without a ceiling (or outside Linux)
export const readMemoryLimitMb = (dir = "/sys/fs/cgroup"): number | null => {
  const bytes = readNum(path.join(dir, "memory.max")) ?? readNum(path.join(dir, "memory", "memory.limit_in_bytes"));
  // cgroup v1 shows a huge number when there is no ceiling
  return bytes && bytes < 2 ** 50 ? Math.round(bytes / 1048576) : null;
};

const kb = (text: string, field: string): number | null => {
  const m = text.match(new RegExp(`^${field}:?\\s+(\\d+)`, "m"));
  return m ? Number(m[1]) : null;
};

// memory the system can still use, in MB: inside a container with a ceiling, the ceiling less the working set; else MemAvailable of the machine
const readAvailableMb = (limitMb: number | null, cgDir = "/sys/fs/cgroup", procMeminfo = "/proc/meminfo"): number => {
  if (limitMb) {
    const current = readNum(path.join(cgDir, "memory.current")) ?? readNum(path.join(cgDir, "memory", "memory.usage_in_bytes"));
    if (current !== null) {
      let inactive = 0;
      try { inactive = kb(fs.readFileSync(path.join(cgDir, "memory.stat"), "utf8").replace(/^(\w+) (\d+)$/gm, "$1: $2"), "inactive_file") || 0; } catch (e) { inactive = 0; }
      return Math.max(0, Math.round(limitMb - (current - inactive) / 1048576));
    }
  }
  try {
    const avail = kb(fs.readFileSync(procMeminfo, "utf8"), "MemAvailable");
    if (avail !== null) return Math.round(avail / 1024);
  } catch (e) { /* not Linux */ }
  return Math.round(os.freemem() / 1048576);
};

// the memory (resident set, MB) of the browser of one number: its Chromium and every process it started; null when none is running or /proc is missing.
// The sum counts shared pages more than once, so it is a little above the real use.
export const browserRssMb = (profileDir: string, procDir = "/proc"): number | null => {
  const pids = leftoverBrowserPids(profileDir, procDir);
  if (!pids.length) return null;
  let total = 0;
  pids.forEach(pid => {
    try {
      total += kb(fs.readFileSync(path.join(procDir, String(pid), "status"), "utf8"), "VmRSS") || 0;
    } catch (e) { /* the process ended */ }
  });
  return Math.round(total / 1024);
};

export interface ServerMemory {
  totalMb: number;
  availableMb: number;
  processMb: number;
  limitedByContainer: boolean;
  perQrMb: number;
  reserveMb: number;
  registered: number;
  connected: number;
  measured: boolean;
  measuredMb: number | null;
  estimatedMb: number;
  perNumber: Array<{ id: number; name: string; mb: number | null }>;
  configuredMaxQr: number;
  suggestedMaxQr: number;
}

export const serverMemory = async (): Promise<ServerMemory> => {
  const limit = readMemoryLimitMb();
  const machine = Math.round(os.totalmem() / 1048576);
  const totalMb = limit && limit < machine ? limit : machine;
  const limitedByContainer = !!limit && limit < machine;
  const numbers = await Whatsapp.findAll({ where: { channel: "whatsapp" } as any, attributes: ["id", "name", "status"] });
  const live = numbers.filter(w => w.status === "CONNECTED");
  const perNumber = live.map(w => ({ id: w.id, name: w.name, mb: browserRssMb(path.join(WWEBJS_AUTH_DIR, `session-bd_${w.id}`)) }));
  const measuredSum = perNumber.reduce((n, p) => n + (p.mb || 0), 0);
  const allMeasured = perNumber.length > 0 && perNumber.every(p => p.mb !== null);
  // with numbers measured, the suggestion uses their average (the real use wins over the estimate)
  const seen = perNumber.filter(p => p.mb !== null) as Array<{ mb: number }>;
  const perQr = seen.length ? Math.round(seen.reduce((n, p) => n + p.mb, 0) / seen.length) : perQrMb();
  return {
    totalMb,
    availableMb: readAvailableMb(limitedByContainer ? limit : null),
    processMb: Math.round(process.memoryUsage().rss / 1048576),
    limitedByContainer,
    perQrMb: perQr,
    reserveMb: RESERVE_MB,
    registered: numbers.length,
    connected: live.length,
    measured: allMeasured,
    measuredMb: allMeasured ? measuredSum : null,
    // what the numbers take: the measured ones as they are, the others at the average
    estimatedMb: perNumber.reduce((n, p) => n + (p.mb !== null ? p.mb : perQr), 0),
    perNumber,
    configuredMaxQr: maxQr(),
    suggestedMaxQr: suggestedMaxQr(totalMb, RESERVE_MB, perQr)
  };
};

const size = (mb: number): string => (mb >= 1024 ? `${(mb / 1024).toFixed(1).replace(".", ",")} GB` : `${Math.round(mb)} MB`);

export interface MemoryItem { key: string; label: string; ok: boolean; level: "required" | "recommended"; detail: string; where: string }

// the items of the Prontidão: the memory in use and the limit of QR numbers against what the memory holds
export const memoryItems = (m: ServerMemory): MemoryItem[] => {
  const low = m.availableMb < 512 || m.availableMb < m.totalMb * 0.1;
  const qrText = !m.connected
    ? "Nenhum número QR conectado agora."
    : m.measured
      ? `${m.connected} número(s) QR conectado(s) usam ${size(m.measuredMb || 0)} (medido nos navegadores deles).`
      : `${m.connected} número(s) QR conectado(s) usam cerca de ${size(m.estimatedMb)} (estimativa de ${m.perQrMb} MB por número, pois o servidor não deixou medir todos).`;
  const memory: MemoryItem = {
    key: "memory",
    label: "Memória do servidor",
    ok: !low,
    level: "recommended",
    detail: `${size(m.totalMb)}${m.limitedByContainer ? " (teto do contêiner)" : ""}, ${size(m.availableMb)} livres. A API usa ${size(m.processMb)}. ${qrText}${low ? " Pouca memória livre: o servidor pode derrubar números ou reiniciar." : ""}`,
    where: "Servidor → aumentar a memória ou reduzir os números QR"
  };
  const over = m.configuredMaxQr > m.suggestedMaxQr;
  const maxQrItem: MemoryItem = {
    key: "max_qr",
    label: "Limite de números QR",
    ok: !over,
    level: "recommended",
    detail: over
      ? `O limite configurado (WHATSAPP_MAX_QR) é ${m.configuredMaxQr}, mas pela memória o servidor comporta cerca de ${m.suggestedMaxQr} (${size(m.totalMb)} menos ${size(m.reserveMb)} de reserva, ${m.perQrMb} MB por número). Passando disso, o servidor pode ficar sem memória. O limite atual não foi alterado.`
      : `Limite configurado: ${m.configuredMaxQr}. Sugerido pela memória: ${m.suggestedMaxQr} (${size(m.totalMb)} menos ${size(m.reserveMb)} de reserva, ${m.perQrMb} MB por número). ${m.registered} cadastrado(s).`,
    where: "Servidor → .env (WHATSAPP_MAX_QR)"
  };
  return [memory, maxQrItem];
};
