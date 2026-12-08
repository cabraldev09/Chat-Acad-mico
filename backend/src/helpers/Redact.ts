// the secrets that travel in an address never go to the log or to Sentry: the one of the Efí webhook (part of its path) and the verify
// token of the Meta (hub.verify_token, in the query of GET /webhooks/meta, Segurança G-05 W-5)
export const redactUrl = (url: string): string =>
  String(url || "")
    .replace(/(\/webhooks\/efi\/)[^/?#]+/i, "$1***")
    .replace(/(\/public\/flow-hooks\/)[^/?#]+/i, "$1***")
    .replace(/((?:^|[?&])hub(?:\.|%2e)verify_token=)[^&#]*/gi, "$1***");

// a slow query goes to the log without its values (phones, names, CPF): only its shape
export const sqlShape = (sql: string): string =>
  String(sql || "")
    .replace(/'(?:[^']|'')*'/g, "?")
    .replace(/\b\d+(?:\.\d+)?\b/g, "?")
    .replace(/\s+/g, " ")
    .slice(0, 300);
