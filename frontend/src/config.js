function getConfig(name, defaultValue = null) {
  // If inside a docker container, use window.ENV
  if (window.ENV !== undefined) {
    return window.ENV[name] || defaultValue;
  }

  return import.meta.env[name] || defaultValue;
}

// ESP-017: one build for every client. With VITE_TENANT_HOST_SUFFIX (e.g. ".app.exemplo.com.br") and VITE_BACKEND_URL_TEMPLATE
// (e.g. "https://{cliente}.clientes.exemplo.com.br/"), the screens opened at "escola.app.exemplo.com.br" talk to the API of the client "escola";
// any other address (the operation) keeps VITE_BACKEND_URL.
export const backendUrlFor = (hostname, template, suffix, fallback) => {
  const host = String(hostname || "").toLowerCase();
  const end = String(suffix || "").toLowerCase();
  if (!template || !end || !host.endsWith(end)) return fallback;
  const client = host.slice(0, -end.length);
  if (!/^[a-z][a-z0-9-]{2,29}$/.test(client)) return fallback;
  return template.split("{cliente}").join(client);
};

export function getBackendUrl() {
  return backendUrlFor(
    typeof window !== "undefined" && window.location ? window.location.hostname : "",
    getConfig("VITE_BACKEND_URL_TEMPLATE"),
    getConfig("VITE_TENANT_HOST_SUFFIX"),
    getConfig("VITE_BACKEND_URL")
  );
}
