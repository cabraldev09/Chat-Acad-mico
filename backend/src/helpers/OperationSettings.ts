export const OPERATION_DEFAULTS: Record<string, string> = {
  crm_sla_minutes: "15", crm_escalation_minutes: "30",
  crm_followup_enabled: "true", crm_proposal_unopened_minutes: "120", crm_proposal_viewed_minutes: "60", crm_payment_followup_minutes: "120",
  ai_daily_token_cap: "0", ai_daily_usd_cap: "0", ai_monthly_budget_usd: "0", outbound_daily_messages: "0", outbound_daily_usd: "0",
  outbound_allow_templates: "false", outbound_meta_service_usd: "", outbound_meta_template_usd: "",
  // the cap of the month for the Meta ("0" = no cap, the same the send applies: before, the screen showed US$ 148 that no send respected),
  // the rate used to show the values in reais, and whether a campaign may use a Marketing template (about 9 times the price of a Utility one)
  outbound_monthly_usd: "0", outbound_usd_brl: "5.40", outbound_allow_marketing: "false",
  // Instagram and Messenger: a person may answer up to 7 days after the client's last message with the tag HUMAN_AGENT (helpers/HumanAgentTag).
  // Off until the Meta approves the "Human Agent" permission of the app.
  outbound_meta_human_agent: "false",
  // the quota of sends of each person in the month (campaigns and notices of the tutoring; 0 = no limit). The management has none.
  send_quota_monthly: "200",
  // automatic messages (AI, flows, follow-ups, cadences, reminders) of each QR Code number per day; 0 = no cap. The same default as
  // QR_AUTO_DAILY_CAP_DEFAULT in SafetyServices/SendGuard.ts, where the reason for 300 is written.
  qr_auto_daily_cap: "300",
  // the pages of a PDF without text read as pictures by the AI (knowledge base and curricular analysis), and the leads reached by one run
  // of a "Data e hora" trigger (0 goes back to the default)
  ai_vision_max_pages: "6", flow_datetime_max_leads: "200",
  // the leads the reactivation triggers ("perdido há N dias", "sem resposta há N dias na etapa") may reach in a day, together
  flow_reactivation_daily_max: "100"
};
// only the administration reads and changes these (money and the limits that protect the numbers)
export const FINANCIAL_KEYS = Object.keys(OPERATION_DEFAULTS).filter(k => k.startsWith("ai_") || k.startsWith("outbound_") || k === "qr_auto_daily_cap");
export const validateOperationSetting = (key: string, value: unknown): string => {
  if (!Object.hasOwnProperty.call(OPERATION_DEFAULTS, key)) throw new Error("ERR_OPERATION_SETTING");
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") throw new Error("ERR_OPERATION_SETTING");
  const text = String(value);
  if (["crm_followup_enabled", "outbound_allow_templates", "outbound_allow_marketing", "outbound_meta_human_agent"].includes(key)) {
    if (!["true", "false"].includes(text)) throw new Error("ERR_OPERATION_SETTING");
  } else if (!(text === "" && key.includes("meta_"))) {
    const n = Number(text);
    if (!Number.isFinite(n) || n < 0 || n > 1000000000) throw new Error("ERR_OPERATION_SETTING");
    if (!key.includes("usd") && !Number.isInteger(n)) throw new Error("ERR_OPERATION_SETTING");
  }
  return text;
};
