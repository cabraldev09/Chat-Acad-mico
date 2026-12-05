import axios, { AxiosRequestConfig } from "axios";

import AppError from "../../errors/AppError";
import { logger } from "../../utils/logger";
import { EfiConfig } from "./EfiClient";

// Efí Cobranças API (boleto / Bolix = boleto with Pix, card). Unlike the Pix API
// it needs no client certificate: OAuth2 client credentials over Basic auth.
// Docs: https://dev.efipay.com.br/docs/api-cobrancas
const baseUrl = (cfg: EfiConfig): string =>
  process.env.EFI_BILLET_API_URL ||
  (cfg.env === "production" ? "https://cobrancas.api.efipay.com.br" : "https://cobrancas-h.api.efipay.com.br");

const tokens = new Map<string, { value: string; exp: number }>();
export const clearBilletTokens = (): void => tokens.clear();

const explain = (err: any): AppError => {
  const d = err?.response?.data;
  const msg = d?.error_description?.message || d?.error_description || d?.message || d?.error || err?.message || "falha na API";
  logger.warn(`Efí billet API error: ${JSON.stringify(d || err?.message)}`);
  // the status Efí answered with travels along: the caller tells a refusal of the data (4xx) from a failure of the network
  return new AppError(`Efí: ${typeof msg === "string" ? msg : JSON.stringify(msg)}`, 400, { efiStatus: Number(err?.response?.status) || 0 });
};

const request = async (cfg: EfiConfig, config: AxiosRequestConfig) => {
  const url = baseUrl(cfg);
  const key = `${cfg.env}:${cfg.clientId}`;
  let tk = tokens.get(key);
  if (!tk || tk.exp < Date.now() + 60000) {
    try {
      const res = await axios.post(
        `${url}/v1/authorize`,
        { grant_type: "client_credentials" },
        { timeout: 20000, auth: { username: cfg.clientId, password: cfg.clientSecret } }
      );
      tk = { value: res.data.access_token, exp: Date.now() + (res.data.expires_in || 600) * 1000 };
      tokens.set(key, tk);
    } catch (err) {
      throw explain(err);
    }
  }
  try {
    const res = await axios({
      ...config,
      url: `${url}${config.url}`,
      timeout: 25000,
      headers: { ...(config.headers || {}), Authorization: `Bearer ${tk.value}` }
    });
    return res.data;
  } catch (err) {
    if (err?.response?.status === 401) tokens.delete(key);
    throw explain(err);
  }
};

export interface BilletCharge {
  charge_id: number | string;
  status: string; // new | waiting | paid | unpaid | refunded | contested | canceled | settled | expired
  total?: number;
  custom_id?: string;
  barcode?: string;
  link?: string;
  billet_link?: string;
  pdf?: { charge?: string };
  expire_at?: string;
  pix?: { qrcode?: string; qrcode_image?: string };
  payment?: string;
}

export const testBilletConnection = async (cfg: EfiConfig): Promise<void> => {
  try {
    await axios.post(
      `${baseUrl(cfg)}/v1/authorize`,
      { grant_type: "client_credentials" },
      { timeout: 20000, auth: { username: cfg.clientId, password: cfg.clientSecret } }
    );
  } catch (err) {
    throw explain(err);
  }
};

// One-step boleto charge. Each repasse routes `percentage` (1% = 100, so 10000 = all of it) of the amount to another Efí
// account by its "payee_code" (the Wallet ID, the only thing needed): the consultant and the polo (helpers/FeeSplit). Whatever is not
// routed stays with the account that owns the credentials; the sum may not pass 100% and one account may not appear twice. `feeMode`
// says who pays the Efí fee: 1 = only the account that issued the charge, 2 = each receiving account in proportion to what it gets
// (the default of Efí).
// Docs: https://dev.efipay.com.br/en/docs/api-cobrancas/split-de-pagamento/
export const createBolix = async (
  cfg: EfiConfig,
  p: {
    customId: string;
    name: string;
    cpf: string;
    phone?: string | null;
    amountCents: number;
    dueDate: string; // YYYY-MM-DD
    description: string;
    notificationUrl?: string;
    // the split of the enrollment fee (helpers/FeeSplit: the consultant, the polo and the platform): the receivers and who pays the Efí fee
    repass?: { repasses: Array<{ payeeCode: string; percentage: number }>; feeMode?: 1 | 2 } | null;
    // the same, flat (the monthly invoice of a client of the reseller, ESP-018); the shares never pass 10000 together
    repasses?: Array<{ payeeCode: string; percentage: number }>;
    feeMode?: 1 | 2;
    // a company paying (the monthly invoice of a client of the reseller): name and CNPJ instead of a person's CPF
    cnpj?: string | null;
  }
): Promise<BilletCharge> => {
  const item: any = { name: p.description.slice(0, 255), value: p.amountCents, amount: 1 };
  const list = p.repasses && p.repasses.length ? p.repasses : p.repass && p.repass.repasses.length ? p.repass.repasses : [];
  if (list.length) {
    let left = 10000;
    const repasses = list.map(r => {
      const pct = Math.min(left, Math.max(1, Math.round(r.percentage)));
      left -= pct;
      return { payee_code: r.payeeCode, percentage: pct };
    }).filter(r => r.percentage > 0);
    item.marketplace = { mode: (p.feeMode || p.repass?.feeMode) === 1 ? 1 : 2, repasses };
  }
  const data = await request(cfg, {
    method: "POST",
    url: "/v1/charge/one-step",
    data: {
      items: [item],
      metadata: { custom_id: p.customId, ...(p.notificationUrl ? { notification_url: p.notificationUrl } : {}) },
      payment: {
        banking_billet: {
          expire_at: p.dueDate,
          message: p.description.slice(0, 80),
          customer: p.cnpj
            ? { juridical_person: { corporate_name: p.name.slice(0, 255), cnpj: p.cnpj } }
            : {
                name: p.name.slice(0, 255),
                cpf: p.cpf,
                ...(p.phone && p.phone.length >= 10 ? { phone_number: p.phone.slice(-11) } : {})
              }
        }
      }
    }
  });
  return data.data || data;
};

// Segurança S-C3: Efí has no lookup of a Wallet ID (payee_code); it only accepts or refuses one in a charge. So the check creates a charge in
// the two-step flow (POST /v1/charge: items only, no payment method, so no boleto is issued and nobody is charged) with a repass of 1% to the
// code, and cancels it at once. A refusal comes as the usual error (efiStatus 4xx).
export const checkPayeeCode = async (cfg: EfiConfig, payeeCode: string): Promise<void> => {
  const data = await request(cfg, {
    method: "POST",
    url: "/v1/charge",
    data: { items: [{ name: "Conferência do repasse da plataforma", value: 500, amount: 1, marketplace: { mode: 2, repasses: [{ payee_code: payeeCode, percentage: 100 }] } }] }
  });
  const id = (data?.data || data)?.charge_id;
  if (id) await request(cfg, { method: "PUT", url: `/v1/charge/${id}/cancel` }).catch(err => logger.warn(`Efí: a cobrança de conferência ${id} não foi cancelada: ${err.message}`));
};

export const getBilletCharge = async (cfg: EfiConfig, chargeId: string): Promise<BilletCharge> => {
  const data = await request(cfg, { method: "GET", url: `/v1/charge/${chargeId}` });
  return data.data || data;
};

export const cancelBilletCharge = async (cfg: EfiConfig, chargeId: string): Promise<void> => {
  await request(cfg, { method: "PUT", url: `/v1/charge/${chargeId}/cancel` });
};

// Notification token (sent by Efí to our webhook) -> the charge ids it talks about
export const notificationCharges = async (cfg: EfiConfig, token: string): Promise<string[]> => {
  const data = await request(cfg, { method: "GET", url: `/v1/notification/${encodeURIComponent(token)}` });
  const events: any[] = Array.isArray(data.data) ? data.data : [];
  return [...new Set(events.map(e => String(e?.identifiers?.charge_id || "")).filter(Boolean))];
};
