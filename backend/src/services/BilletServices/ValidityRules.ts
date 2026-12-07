// ESP-024 B.4 and B.5 (PR 4a): WHEN A SLIP MAY GO TO THE STUDENT, with no database and no clock of its own (the caller gives today and now,
// so the tests move the calendar). One function for the click and for the send: the caller reads the facts again at each moment.
//
// "Válido" never comes alone: while there is no source of payment, every valid slip also says "pagamento não verificado"
// (paymentVerified = false). "Vencido" is the calendar only: it never means "did not pay" and never changes payStatus.

import { effectiveDueDate, effectivePayStatus } from "./StatusRules";

// the batches whose content the owner approved (B.4 item 6): pausado, cancelado, recusado, rascunho and aguardando are not worth
export const APPROVED_BATCH_STATUSES = ["aprovado", "enviando", "concluido"] as const;

export const INVALID_REASONS = [
  "nao_conferido", "bloqueado", "sem_boleto", "substituido", "cancelado", "baixa_registrada", "pago_informado", "em_analise", "vencido", "sem_pdf",
  "aluno_inativo", "polo_nao_selecionado", "fora_de_lote_aprovado", "aguardando_aprovador", "opt_out", "sem_opt_in", "numero_nao_usado",
  "fora_do_horario"
] as const;
export type InvalidReason = typeof INVALID_REASONS[number];

// what the screen says (pt-BR, short, no personal data)
export const REASON_LABEL: Record<InvalidReason, string> = {
  nao_conferido: "aguardando conferência",
  bloqueado: "bloqueado na conferência",
  sem_boleto: "aluno sem boleto",
  substituido: "substituído por uma 2ª via",
  cancelado: "boleto cancelado",
  baixa_registrada: "pago (baixa registrada)",
  pago_informado: "pago informado",
  em_analise: "em análise",
  vencido: "vencido (sem confirmação de pagamento)",
  sem_pdf: "PDF não disponível",
  aluno_inativo: "aluno não está ativo no mês",
  polo_nao_selecionado: "polo fora do envio do mês",
  fora_de_lote_aprovado: "fora de lote aprovado",
  aguardando_aprovador: "aguardando o aprovador: o PDF é diferente do aprovado",
  opt_out: "o aluno pediu para não receber mensagens",
  sem_opt_in: "sem opt-in",
  numero_nao_usado: "número nunca usado pelo aluno",
  fora_do_horario: "fora do horário comercial"
};
export const VALID_LABEL = "válido";
export const NOT_VERIFIED_LABEL = "pagamento não verificado";

// one batch that holds the slip: its status and the SHA-256 of the PDF the approver saw (null = not recorded: never approved, or unknown)
export interface Approval { status: string; approvedSha256: string | null }

export interface ValidityFacts {
  checkStatus: string;
  payStatus: string | null;
  paidInformedUntil: Date | string | null;
  holdAt: Date | string | null;
  canceledAt: Date | string | null;
  supersededById: number | null;
  dueDate: string | null;
  fileSha256: string | null;
  // the file is there: purgedAt empty and the file on the disk
  pdfPresent: boolean;
  // active in the month of the cycle (financeActive, with the administrator's adjustment); null = no status imported (not active)
  studentActive: boolean | null;
  poloSelected: boolean;
  approvals: Approval[];
  optOut: boolean;
  optIn: boolean;
  // the number is a contact the student already used with us (B-18)
  numberUsed: boolean;
  // business hours of the number of the send (B.5); null = not asked (no number chosen yet)
  withinHours: boolean | null;
}

export interface Validity {
  valid: boolean;
  reasons: InvalidReason[];
  labels: string[];
  // false while there is no source of payment: a valid slip is never "paid"
  paymentVerified: boolean;
  effectiveDueDate: string | null;
}

// S-2: the slip is in a batch the owner approved AND its PDF now is the one the approver saw; else "fora_de_lote_aprovado" (no approved batch)
// or "aguardando_aprovador" (approved, but the PDF changed: it waits for a new approval)
export const approvalReason = (approvals: Approval[], fileSha256: string | null): InvalidReason | null => {
  const approved = approvals.filter(a => (APPROVED_BATCH_STATUSES as readonly string[]).includes(a.status));
  if (!approved.length) return "fora_de_lote_aprovado";
  if (!fileSha256 || !approved.some(a => !!a.approvedSha256 && a.approvedSha256 === fileSha256)) return "aguardando_aprovador";
  return null;
};

// every condition of B.4 is looked at (the screen shows all that fail, not only the first)
export const validityOf = (f: ValidityFacts, today: string, now: Date, holidays: string[] = []): Validity => {
  const reasons: InvalidReason[] = [];
  if (f.checkStatus === "bloqueado") reasons.push("bloqueado");
  else if (f.checkStatus === "sem_boleto") reasons.push("sem_boleto");
  else if (f.checkStatus !== "ok") reasons.push("nao_conferido");
  if (f.supersededById) reasons.push("substituido");
  if (f.canceledAt) reasons.push("cancelado");
  const pay = effectivePayStatus(f, now);
  if (pay === "pago") reasons.push("baixa_registrada");
  if (pay === "pago_informado") reasons.push("pago_informado");
  if (f.holdAt) reasons.push("em_analise");
  const effective = effectiveDueDate(f.dueDate, holidays);
  // no due date read = nothing to compare: it is a slip still to check, never "vencido"
  if (!effective) { if (f.checkStatus === "ok") reasons.push("nao_conferido"); }
  else if (effective < today) reasons.push("vencido");
  if (!f.pdfPresent) reasons.push("sem_pdf");
  if (f.studentActive !== true) reasons.push("aluno_inativo");
  if (!f.poloSelected) reasons.push("polo_nao_selecionado");
  const approval = approvalReason(f.approvals, f.fileSha256);
  if (approval) reasons.push(approval);
  if (f.optOut) reasons.push("opt_out");
  if (!f.optIn) reasons.push("sem_opt_in");
  if (!f.numberUsed) reasons.push("numero_nao_usado");
  if (f.withinHours === false) reasons.push("fora_do_horario");
  const valid = reasons.length === 0;
  return {
    valid,
    reasons,
    labels: valid ? [VALID_LABEL, NOT_VERIFIED_LABEL] : reasons.map(r => REASON_LABEL[r]),
    paymentVerified: pay === "pago",
    effectiveDueDate: effective
  };
};
