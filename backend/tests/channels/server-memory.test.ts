import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";

import { PER_QR_MB, RESERVE_MB, browserRssMb, memoryItems, readMemoryLimitMb, suggestedMaxQr } from "../../src/services/SystemServices/ServerMemory";

describe("memória do servidor e números QR", () => {
  it("sugestão: (RAM total menos a reserva) dividido pelo que cada número usa", () => {
    expect(RESERVE_MB).toBe(3072);
    expect(PER_QR_MB).toBe(800);
    expect(suggestedMaxQr(8192)).toBe(Math.floor((8192 - 3072) / 800));
    expect(suggestedMaxQr(8192)).toBe(6);
    // com o gasto real medido (1,9 GB) cabem 2 numeros na VPS de 8 GB, nao 17
    expect(suggestedMaxQr(8192, RESERVE_MB, 1900)).toBe(2);
    expect(suggestedMaxQr(2048)).toBe(0);
    expect(suggestedMaxQr(512)).toBe(0);
    expect(suggestedMaxQr(16384, RESERVE_MB, 1900)).toBe(7);
  });

  it("o teto do contêiner (cgroup) vale no lugar da RAM da máquina quando é menor", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cg-"));
    fs.writeFileSync(path.join(dir, "memory.max"), `${8 * 1024 * 1024 * 1024}\n`);
    expect(readMemoryLimitMb(dir)).toBe(8192);
    fs.writeFileSync(path.join(dir, "memory.max"), "max\n");
    expect(readMemoryLimitMb(dir)).toBeNull();
    expect(readMemoryLimitMb(path.join(dir, "nao-existe"))).toBeNull();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("memória medida de um número: soma o VmRSS dos processos do navegador dele", () => {
    const proc = fs.mkdtempSync(path.join(os.tmpdir(), "proc-"));
    const mk = (pid: number, ppid: number, args: string[], rssKb: number) => {
      fs.mkdirSync(path.join(proc, String(pid)));
      fs.writeFileSync(path.join(proc, String(pid), "stat"), `${pid} (chrome) S ${ppid} 1 1 0`);
      fs.writeFileSync(path.join(proc, String(pid), "cmdline"), `${args.join("\0")}\0`);
      fs.writeFileSync(path.join(proc, String(pid), "status"), `Name:\tchrome\nVmRSS:\t${rssKb} kB\n`);
    };
    mk(1, 0, ["node"], 90000);
    mk(100, 1, ["chromium", "--user-data-dir=/data/wwebjs/session-bd_3"], 204800);
    mk(101, 100, ["chromium", "--type=renderer"], 102400);
    mk(200, 1, ["chromium", "--user-data-dir=/data/wwebjs/session-bd_30"], 999999);
    expect(browserRssMb("/data/wwebjs/session-bd_3", proc)).toBe(300);
    expect(browserRssMb("/data/wwebjs/session-bd_9", proc)).toBeNull();
    fs.rmSync(proc, { recursive: true, force: true });
  });

  it("avisos da Prontidão: o máximo configurado acima do sugerido e a memória livre baixa", () => {
    const base = { totalMb: 8192, availableMb: 4000, processMb: 300, limitedByContainer: true, perQrMb: 800, reserveMb: 3072, connected: 3, registered: 4, measuredMb: null, estimatedMb: 1200, measured: false, perNumber: [], configuredMaxQr: 3, suggestedMaxQr: 6 };
    const ok = memoryItems(base);
    expect(ok.find(i => i.key === "max_qr")).toMatchObject({ ok: true });
    expect(ok.find(i => i.key === "memory")).toMatchObject({ ok: true, level: "recommended" });
    const over = memoryItems({ ...base, totalMb: 4096, suggestedMaxQr: 2, configuredMaxQr: 10 });
    const maxQr = over.find(i => i.key === "max_qr")!;
    expect(maxQr.ok).toBe(false);
    expect(maxQr.detail).toContain("WHATSAPP_MAX_QR");
    expect(maxQr.detail).toMatch(/10/);
    expect(maxQr.detail).toMatch(/2/);
    const low = memoryItems({ ...base, availableMb: 300 });
    expect(low.find(i => i.key === "memory")).toMatchObject({ ok: false });
  });

  it("sem /proc (não mediu) o texto diz que é estimativa", () => {
    const [mem] = memoryItems({ totalMb: 8192, availableMb: 4000, processMb: 300, limitedByContainer: false, perQrMb: 800, reserveMb: 3072, connected: 2, registered: 2, measuredMb: null, estimatedMb: 800, measured: false, perNumber: [], configuredMaxQr: 3, suggestedMaxQr: 6 });
    expect(mem.detail).toMatch(/estimativa/i);
  });
});
