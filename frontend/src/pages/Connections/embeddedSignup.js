import { useCallback, useEffect, useRef, useState } from "react";

import api from "../../services/api";
import { i18n } from "../../translate/i18n";

// WhatsApp oficial em um clique: o "Cadastro Incorporado" da Meta (docs/WHATSAPP-NUMEROS.md). A pessoa entra com o Facebook numa janelinha da
// Meta, escolhe a conta do WhatsApp Business e o número; a janelinha avisa por mensagem (WA_EMBEDDED_SIGNUP) o número e a conta escolhidos, e o
// login devolve um código. Os três vão para o servidor, que troca o código pelo acesso e cria a conexão. Nenhum token passa pelo navegador.
// Usado pela tela nova de Conexões (v2/ConnectDialog) e pelo formulário antigo (components/WhatsAppModal). Testado em
// src/__tests__/embedded-signup.test.js.

export const SDK_URL = "https://connect.facebook.net/pt_BR/sdk.js";
const META_ORIGINS = ["https://www.facebook.com", "https://web.facebook.com"];

// a mensagem da janelinha da Meta: só a que vem do Facebook e é do Cadastro Incorporado conta
export const readSignupMessage = (event) => {
  if (!event || !META_ORIGINS.includes(event.origin)) return null;
  let data = event.data;
  if (typeof data === "string") {
    try { data = JSON.parse(data); } catch (e) { return null; }
  }
  if (!data || data.type !== "WA_EMBEDDED_SIGNUP") return null;
  const info = data.data || {};
  const ev = String(data.event || "");
  if (ev.startsWith("FINISH")) {
    return { kind: "finish", phoneNumberId: info.phone_number_id ? String(info.phone_number_id) : "", wabaId: info.waba_id ? String(info.waba_id) : "" };
  }
  if (ev === "CANCEL") {
    // a Meta manda um erro dentro do "cancelar" quando a janela fecha por falha
    if (info.error_message) return { kind: "error", text: String(info.error_message).slice(0, 200) };
    return { kind: "cancel", step: info.current_step ? String(info.current_step) : "" };
  }
  if (ev === "ERROR") return { kind: "error", text: String(info.error_message || "").slice(0, 200) };
  return null;
};

// as opções do login do Cadastro Incorporado (as da documentação da Meta)
export const loginOptions = (configId) => ({
  config_id: String(configId),
  response_type: "code",
  override_default_response_type: true,
  extras: { setup: {}, featureType: "", sessionInfoVersion: "3" },
});

// how long the code waits for the notice of the Meta window (the number and the account) before going alone
export const NOTICE_WAIT_MS = 3000;

export const SIGNUP_TEXT = {
  cancel: "O login foi cancelado antes do fim. Quando quiser, clique em Entrar com o Facebook de novo.",
  error: "A Meta não concluiu o cadastro do número. Tente de novo.",
  sdk: "Não consegui abrir o login do Facebook. Confira a internet e se o navegador bloqueia a janela do Facebook, e tente de novo.",
  pin: "O código PIN tem 6 números. Deixe em branco se não usa a confirmação em duas etapas.",
  name: "Dê um nome à conexão.",
  noConfig: "Falta o ID da configuração do Cadastro Incorporado da Meta. Peça a quem administra o sistema para preencher esse campo em Configurar o login com o Facebook e tente de novo.",
  notReady: "O login do Facebook ainda não está configurado neste sistema. Peça a quem administra para preencher o ID do app, a chave secreta e o ID da configuração.",
  unknown: "Não consegui ler a configuração do login do Facebook. Recarregue a página e tente de novo.",
};

// o ID da configuração tem só números; sem ele a Meta abre a janela com o erro "config_id é obrigatório"
export const hasConfigId = (configId) => /^\d{5,}$/.test(String(configId == null ? "" : configId).trim());

// o motivo que o servidor deu, em português (o código ERR_ tem texto em translate/languages/pt.js)
export const errorText = (err) => {
  const data = (err && err.response && err.response.data) || {};
  const code = data.message || data.error;
  if (code && i18n.exists(`backendErrors.${code}`)) return i18n.t(`backendErrors.${code}`);
  if (err && !err.response) return "Sem conexão com o servidor. Verifique a internet e tente de novo.";
  return "Não foi possível conectar o número. Tente de novo.";
};

// o SDK do Facebook, carregado uma vez por página
let sdkPromise = null;
export const loadFacebookSdk = (appId, version) => {
  if (window.FB && window.FB.__esReady) return Promise.resolve(window.FB);
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise((resolve, reject) => {
    const init = () => {
      try {
        window.FB.init({ appId: String(appId), autoLogAppEvents: false, xfbml: false, version });
        window.FB.__esReady = true;
        resolve(window.FB);
      } catch (e) { reject(e); }
    };
    if (window.FB) { init(); return; }
    window.fbAsyncInit = init;
    const script = document.createElement("script");
    script.id = "facebook-jssdk";
    script.src = SDK_URL;
    script.async = true;
    script.defer = true;
    script.crossOrigin = "anonymous";
    script.onerror = () => { sdkPromise = null; script.remove(); reject(new Error("sdk")); };
    document.body.appendChild(script);
  });
  return sdkPromise;
};
// só para os testes
export const resetFacebookSdk = () => { sdkPromise = null; };

// o estado do botão "Entrar com o Facebook": status (o servidor diz se está configurado), state (idle, waiting, saving, done, error) e o texto
export const useEmbeddedSignup = (active, onConnected) => {
  const [status, setStatus] = useState(null);
  const [failed, setFailed] = useState(false);
  const [state, setState] = useState("idle");
  const [message, setMessage] = useState("");
  const [result, setResult] = useState(null);
  const pending = useRef(null);

  useEffect(() => {
    if (!active) { setStatus(null); setFailed(false); setState("idle"); setMessage(""); setResult(null); pending.current = null; return; }
    let alive = true;
    api.get("/channels/meta/embedded-signup")
      .then(({ data }) => { if (alive) setStatus(data || { configured: false, missing: [] }); })
      .catch(() => { if (alive) { setFailed(true); setStatus({ configured: false, missing: [] }); } });
    return () => { alive = false; };
  }, [active]);

  // carregado antes do clique: o login abre direto no clique (sem isso o navegador pode bloquear a janelinha)
  useEffect(() => {
    if (status && status.configured) loadFacebookSdk(status.appId, status.version).catch(() => undefined);
  }, [status]);

  // sends when the code and the notice of the window are both here; without the notice (or with the account only), it sends after a few
  // seconds with what it has, and the server finds the number of the account with the token (force)
  const send = useCallback(async (force = false) => {
    const p = pending.current;
    if (!p || !p.code || (!p.session && !force)) return;
    pending.current = null;
    if (p.timer) clearTimeout(p.timer);
    const session = p.session || { phoneNumberId: "", wabaId: "" };
    setState("saving");
    try {
      const { data } = await api.post("/channels/meta/embedded-signup", {
        code: p.code, phoneNumberId: session.phoneNumberId || "", wabaId: session.wabaId || "", name: p.name, ...(p.pin ? { pin: p.pin } : {}),
      });
      setResult(data);
      setState("done");
      setMessage("");
      if (onConnected) onConnected(data);
    } catch (err) {
      setState("error");
      setMessage(errorText(err));
    }
  }, [onConnected]);

  useEffect(() => {
    if (!active) return undefined;
    const onMessage = (event) => {
      const got = readSignupMessage(event);
      if (!got || !pending.current) return;
      if (got.kind === "finish") { pending.current.session = got; send(); return; }
      pending.current.ended = got;
      if (got.kind === "cancel") { setState("error"); setMessage(SIGNUP_TEXT.cancel); }
      if (got.kind === "error") { setState("error"); setMessage(got.text ? `${SIGNUP_TEXT.error} (${got.text})` : SIGNUP_TEXT.error); }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [active, send]);

  // o clique: confere o nome e o PIN e abre o login da Meta
  const start = useCallback(({ name, pin }) => {
    const cleanName = String(name || "").trim();
    const cleanPin = String(pin || "").trim();
    if (cleanName.length < 2) { setState("error"); setMessage(SIGNUP_TEXT.name); return; }
    if (cleanPin && !/^\d{6}$/.test(cleanPin)) { setState("error"); setMessage(SIGNUP_TEXT.pin); return; }
    if (!status) { setState("error"); setMessage(SIGNUP_TEXT.unknown); return; }
    if (!status.configured || !hasConfigId(status.configId)) {
      const noConfig = !status.configId && (!status.missing || status.missing.length === 0 || status.missing.some((m) => /configuração/.test(m)));
      setState("error");
      setMessage(noConfig ? SIGNUP_TEXT.noConfig : SIGNUP_TEXT.notReady);
      return;
    }
    pending.current = { name: cleanName, pin: cleanPin, code: "", session: null, ended: null };
    setState("waiting");
    setMessage("");
    setResult(null);
    const open = (FB) => FB.login((response) => {
      const code = response && response.authResponse && response.authResponse.code;
      if (!pending.current) return;
      if (!code) {
        const ended = pending.current.ended;
        pending.current = null;
        if (!ended) { setState("error"); setMessage(SIGNUP_TEXT.cancel); }
        return;
      }
      pending.current.code = code;
      if (pending.current.session) { send(); return; }
      pending.current.timer = setTimeout(() => send(true), NOTICE_WAIT_MS);
    }, loginOptions(String(status.configId).trim()));
    if (window.FB && window.FB.__esReady) { open(window.FB); return; }
    loadFacebookSdk(status.appId, status.version).then(open).catch(() => { pending.current = null; setState("error"); setMessage(SIGNUP_TEXT.sdk); });
  }, [status, send]);

  return { status, failed, state, message, result, start };
};
