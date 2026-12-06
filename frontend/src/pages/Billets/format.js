import { appTz } from "../../utils/appTime";

// o dia de hoje no fuso da empresa (AAAA-MM-DD)
export const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: appTz() });

// formatos da tela de Boletos (reais em pt-BR, data AAAA-MM-DD em DD/MM/AAAA, data e hora no fuso da empresa)
export const brl = (c) => `R$ ${(Number(c || 0) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const brDate = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(String(iso || "")) ? String(iso).slice(0, 10).split("-").reverse().join("/") : "-");
export const when = (v) => (v ? new Date(v).toLocaleString("pt-BR", { timeZone: appTz(), dateStyle: "short", timeStyle: "short" }) : "-");
