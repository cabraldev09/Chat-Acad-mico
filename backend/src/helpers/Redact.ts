// the secret of the Efí webhook is part of its address: it never goes to the log or to Sentry
export const redactUrl = (url: string): string => String(url || "").replace(/(\/webhooks\/efi\/)[^/?#]+/, "$1***");

// a slow query goes to the log without its values (phones, names, CPF): only its shape
export const sqlShape = (sql: string): string =>
  String(sql || "")
    .replace(/'(?:[^']|'')*'/g, "?")
    .replace(/\b\d+(?:\.\d+)?\b/g, "?")
    .replace(/\s+/g, " ")
    .slice(0, 300);
