// "Entrar com o Facebook" (Páginas): what the dialog shows, from the status of the server. Tested in src/__tests__/facebook-login.test.js.
//   loading: still asking the server;   setup: the app is not registered (the administrator registers it here; the others are told to ask);
//   off: the login is switched off (until the Meta approves the permissions of Pages);   ready: the button logs in.
export const facebookState = (info) => {
  if (!info) return "loading";
  if (!info.configured) return "setup";
  if (!info.enabled) return "off";
  return "ready";
};

export const FACEBOOK_TEXT = {
  setup: (admin) => (admin
    ? "Falta um passo único: cadastrar o app do Facebook deste sistema (abaixo). Depois disso, quem cuida das Páginas conecta cada uma entrando com o Facebook."
    : "O app do Facebook ainda não foi cadastrado. Peça ao administrador para fazer a configuração única aqui em Conexões."),
  off: (admin) => (admin
    ? "O login do Facebook está desligado. Ligue abaixo depois que a Meta aprovar as permissões das Páginas. Enquanto isso, o Messenger continua pelo token colado em Outros canais."
    : "O login do Facebook está desligado. A administração liga depois que a Meta aprovar as permissões das Páginas. Enquanto isso, o Messenger continua pelo token colado."),
  ready: () => "Você vai entrar no Facebook e escolher as Páginas que o sistema pode usar. Cada Página vira uma conexão do Messenger, sem copiar tokens. Escolha só as Páginas em que você é administrador ou tem a tarefa de mensagens.",
};

// the result of the login, back in the address of Conexões (facebook=ok&paginas=2&faltou=pages_messaging)
export const facebookResult = (search) => {
  const q = new URLSearchParams(search || "");
  const r = q.get("facebook");
  if (!r) return null;
  if (r !== "ok") return { ok: false, text: q.get("motivo") || "Não foi possível conectar a Página do Facebook." };
  const n = Number(q.get("paginas")) || 0;
  const parts = [n === 1 ? "1 Página do Facebook conectada." : `${n} Páginas do Facebook conectadas.`];
  if (q.get("faltou")) parts.push(`Faltou permitir: ${q.get("faltou").split(",").join(", ")}. Entre de novo e marque essas permissões.`);
  if (q.get("semwebhook")) parts.push("Uma ou mais Páginas não aceitaram o aviso de mensagens; confira a permissão pages_manage_metadata e entre de novo.");
  return { ok: true, warn: parts.length > 1, text: parts.join(" ") };
};

// a Messenger connection made by the login (a pasted one has no mode): its Page
export const facebookLogin = (w) => {
  if (!w || w.channel !== "messenger") return null;
  try {
    const c = JSON.parse(w.config || "{}");
    return c.mode === "fb_login" ? c : null;
  } catch (e) {
    return null;
  }
};
