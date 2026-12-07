import { createHash } from "crypto";

// the pure part of the reorganization of the portfolio (CRM-D): the rules, the token of a preview and its summary
export type Rule = "primeiro_contato" | "ultimo_contato" | "dono" | "nome";
export const RULES: Rule[] = ["primeiro_contato", "ultimo_contato", "dono", "nome"];
export const RULE_LABEL: Record<Rule, string> = {
  primeiro_contato: "Primeiro contato com a data real",
  ultimo_contato: "Último contato com a data real",
  dono: "Dono pelo número QR por onde a pessoa escreveu",
  nome: "Nome da agenda no lugar do número"
};
export const FIELD: Record<Rule, "firstContactAt" | "lastContactAt" | "ownerId" | "name"> = {
  primeiro_contato: "firstContactAt",
  ultimo_contato: "lastContactAt",
  dono: "ownerId",
  nome: "name"
};
export interface Change { rule: Rule; leadId: number; name: string; from: any; to: any; toLabel?: string | null }

// the token of a preview: the exact list of changes (so "apply" applies what the owner saw, or nothing). One token per rule: a change in the
// list of one rule does not stop the owner from applying another one that did not change.
export const tokenOf = (changes: Change[]): string =>
  createHash("sha256").update(JSON.stringify(changes.map(c => [c.rule, c.leadId, c.from, c.to]))).digest("hex").slice(0, 32);
export const tokenOfRule = (changes: Change[], rule: Rule): string => tokenOf(changes.filter(c => c.rule === rule));

// the most leads one call changes: the rest stays for the next preview (the screen says how many are left)
export const MAX_LEADS_PER_CALL = 500;

export const summaryOf = (changes: Change[]) =>
  RULES.map(rule => {
    const list = changes.filter(c => c.rule === rule);
    return { rule, label: RULE_LABEL[rule], count: list.length, token: tokenOf(list), sample: list.slice(0, 10) };
  });

