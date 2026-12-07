import { getSetting, setSetting } from "../../helpers/AppSettings";
import { platformFeeOf } from "../../helpers/PlatformFee";
import * as Efi from "../PaymentServices/EfiClient";
import * as Billet from "../PaymentServices/EfiBilletClient";

// Segurança S-C3 — the Wallet ID of the reseller (PLATFORM_PAYEE_CODE, set by the reseller in the environment of the client): a wrong but valid one
// would send the platform fee of every enrollment to someone else, and an invalid one would make every split fail, both without a word. Efí has no lookup of
// a Wallet ID, so it is checked the way Efí itself checks it: a charge with the repass, created and cancelled at once (no boleto is issued).
// It runs when the client saves or tests the payments (Configurações → Pagamentos). The reseller's panel sees, through the statement, only
// the last 4 characters and the result; the full code never leaves the environment. The setting starts with "reseller_": the client's
// administrator cannot write it through /settings (SettingController).
export interface WalletCheck { final: string; situacao: "conferido" | "recusado" | "nao_conferido" | "sem_wallet"; em: string | null; erro?: string }
const KEY = "reseller_platform_wallet_check";
const finalOf = (code: string): string => code.slice(-4);

const read = async (): Promise<{ code?: string; situacao?: WalletCheck["situacao"]; em?: string; erro?: string }> => {
  try { return JSON.parse(await getSetting(KEY, "{}")) || {}; } catch { return {}; }
};

// what the panel of the reseller sees (null: the platform fee is off, the operation of the owner)
export const walletView = async (): Promise<WalletCheck | null> => {
  const fee = platformFeeOf();
  if (!fee) return null;
  if (!fee.payeeCode) return { final: "", situacao: "sem_wallet", em: null };
  const saved = await read();
  // a check of another code (PLATFORM_PAYEE_CODE changed since) is worth nothing
  if (saved.code !== fee.payeeCode || !saved.situacao) return { final: finalOf(fee.payeeCode), situacao: "nao_conferido", em: null };
  return { final: finalOf(fee.payeeCode), situacao: saved.situacao, em: saved.em || null, ...(saved.erro ? { erro: saved.erro } : {}) };
};

export const verifyPlatformWallet = async (check: typeof Billet.checkPayeeCode = Billet.checkPayeeCode, now = new Date()): Promise<WalletCheck | null> => {
  const fee = platformFeeOf();
  if (!fee) return null;
  if (!fee.payeeCode) return walletView();
  const cfg = await Efi.loadConfig();
  if (!cfg.clientId || !cfg.clientSecret) return walletView();
  let situacao: WalletCheck["situacao"] = "conferido";
  let erro: string | undefined;
  try {
    await check(cfg, fee.payeeCode);
  } catch (err: any) {
    const status = Number(err?.data?.efiStatus || 0);
    // Efí refused the data (4xx, other than its own login): the Wallet ID is wrong; anything else (network, 5xx) proves nothing
    situacao = status >= 400 && status < 500 && status !== 401 && status !== 403 ? "recusado" : "nao_conferido";
    erro = String(err?.message || err).slice(0, 200);
  }
  await setSetting(KEY, JSON.stringify({ code: fee.payeeCode, situacao, em: now.toISOString(), ...(erro ? { erro } : {}) }));
  return walletView();
};
