import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogTitle, useMediaQuery } from "@material-ui/core";
import { toast } from "react-toastify";

import api from "../../../services/api";
import toastError from "../../../errors/toastError";
import ChannelIcon from "../../../components/ChannelIcon";
import { fetchAllUsersPage } from "../../../utils/fetchAllUsers";
import QrInline from "./QrInline";
import EmbeddedSignupBlock from "./EmbeddedSignupBlock";
import { useEmbeddedSignup } from "../embeddedSignup";
import { CATEGORIES, PROVIDERS, buildCreatePayload, makeVerifyToken, missingFields, providersOf, searchProviders, statusOf, suggestName } from "./catalog";

// T02: "Conectar canal". Um modal com as categorias à esquerda e os provedores à direita, com busca; escolher o provedor abre o formulário
// curto (só o que o canal exige; o resto em "Opções avançadas"); o que foi digitado fica guardado se a pessoa voltar. A conclusão (QR, aviso da
// Meta, código do site, login do Instagram) acontece na mesma janela. Só canais que o sistema realmente tem.

// o nome do campo no painel da Meta (não se traduz)
const WEBHOOK_FIELD = "messages";

const seconds = (ms) => `${(ms / 1000).toLocaleString("pt-BR")} s`;

const copy = async (text) => {
  try { await navigator.clipboard.writeText(text); toast.success("Copiado."); } catch (e) { toast.info(text); }
};

const Field = ({ id, field, value, onChange }) => (
  <div className="cx-field">
    <label htmlFor={id}>{field.label}</label>
    <input id={id} type={field.secret ? "password" : "text"} autoComplete="off" spellCheck={false} value={value || ""} onChange={(e) => { const v = e.target.value; onChange(v); }} style={field.mono ? { fontFamily: "monospace" } : undefined} />
    {field.help && <small>{field.help}</small>}
  </div>
);

const CopyBlock = ({ label, text }) => (
  <div className="cx-field">
    <label>{label}</label>
    <div className="cx-code">
      <pre>{text}</pre>
      <button type="button" className="cx-btn" onClick={() => copy(text)} aria-label={`Copiar ${label}`}>Copiar</button>
    </div>
  </div>
);

const ConnectDialog = ({ open, onClose, whatsApps, onSetupInstagram, onSetupFacebook, canConfigureMeta, onFinished, coordination = false, canReadQr = () => true, userId }) => {
  const small = useMediaQuery("(max-width: 700px)");
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState("whatsapp");
  const [providerId, setProviderId] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);
  const [info, setInfo] = useState(null);
  const [verifyToken, setVerifyToken] = useState("");
  const [ig, setIg] = useState({ loaded: false, configured: false, state: "idle", reason: "" });
  // as pessoas que podem ser responsáveis por um número por QR Code
  const [owners, setOwners] = useState(null);
  const popupRef = useRef(null);
  // as vagas de número por QR Code e o ritmo fixo de envio (o servidor entrega só à gestão)
  const [qrInfo, setQrInfo] = useState(null);

  const provider = providerId ? PROVIDERS[providerId] : null;
  // WhatsApp oficial: com o app do Facebook e o Cadastro Incorporado configurados, o botão "Entrar com o Facebook" vem na frente
  const [pin, setPin] = useState("");
  const [viaSignup, setViaSignup] = useState(false);
  const onSignup = useCallback((data) => { setViaSignup(true); setCreated({ id: data.id, name: data.name, channel: "whatsapp_cloud" }); if (onFinished) onFinished(data); }, [onFinished]);
  const signup = useEmbeddedSignup(open && providerId === "whatsapp_cloud", onSignup);
  const oneClick = !!(provider && provider.id === "whatsapp_cloud" && signup.status && signup.status.configured);
  // o nome já vem sugerido (único); no Telegram começa vazio e, vazio, usa o nome do bot
  const draft = (provider && drafts[provider.id]) || { values: {}, name: provider && !provider.nameFromVerify ? suggestName(provider.nameDefault, whatsApps) : "", pairingPhone: "", ownerId: "" };
  const setDraft = (patch) => setDrafts((d) => ({ ...d, [provider.id]: { ...draft, ...patch } }));

  // o modal começa do zero ao abrir E é esvaziado ao fechar: rascunhos, tokens digitados, o token de verificação e o resultado não ficam na memória
  useEffect(() => {
    setQuery(""); setCategoryId("whatsapp"); setProviderId(null); setDrafts({}); setResult(null); setBusy(false); setCreated(null); setInfo(null); setVerifyToken("");
    setIg({ loaded: false, configured: false, state: "idle", reason: "" });
    setOwners(null);
    setQrInfo(null);
    setPin("");
    setViaSignup(false);
    popupRef.current = null;
  }, [open]);

  // o responsável pelo número por QR Code: pessoas da equipe. A lista de usuários vem inteira; para a coordenação ficam só as dos polos
  // dela (é o que o servidor aceita: fora do polo, 403)
  useEffect(() => {
    if (!open || providerId !== "whatsapp" || owners !== null) return;
    const mine = coordination
      ? api.get("/polos").then(({ data }) => new Set((data || []).filter((p) => (p.members || []).some((m) => m.userId === userId)).flatMap((p) => p.members.map((m) => m.userId))))
      : Promise.resolve(null);
    Promise.all([fetchAllUsersPage(), mine])
      .then(([{ data }, ids]) => setOwners((data.users || []).filter((u) => u.profile !== "admin" && u.role !== "admin" && (!ids || ids.has(u.id)))))
      .catch(() => setOwners([]));
  }, [open, providerId, owners, coordination, userId]);

  useEffect(() => {
    if (!open || providerId !== "whatsapp") return;
    api.get("/channels").then(({ data }) => setQrInfo((Array.isArray(data) && data.find((c) => c.type === "whatsapp")) || null)).catch(() => setQrInfo(null));
  }, [open, providerId]);

  // o Instagram: o aplicativo da Meta já está cadastrado? (a conferência só acontece ao escolher o Instagram)
  useEffect(() => {
    if (!open || providerId !== "instagram" || ig.loaded) return;
    api.get("/channels/instagram/status").then(({ data }) => setIg((s) => ({ ...s, loaded: true, configured: !!data.configured }))).catch((e) => { toastError(e); setIg((s) => ({ ...s, loaded: true })); });
  }, [open, providerId, ig.loaded]);

  // a volta do login do Instagram: a janelinha avisa por mensagem (a tela não é recarregada)
  useEffect(() => {
    if (!open) return undefined;
    const onMessage = (e) => {
      // só a janelinha que esta tela abriu, da mesma origem, vale
      if (e.origin !== window.location.origin || !e.data || e.data.source !== "cx-instagram" || !popupRef.current || e.source !== popupRef.current) return;
      if (e.data.result === "ok") { setIg((s) => ({ ...s, state: "ok" })); if (onFinished) onFinished(); } else setIg((s) => ({ ...s, state: "error", reason: e.data.motivo || "Não foi possível conectar o Instagram." }));
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [open, onFinished]);

  // a coordenação só cria número por QR Code de alguém dos seus polos: o resto não aparece para ela
  const allowed = (p) => !coordination || p.channel === "whatsapp";
  const categories = useMemo(() => (coordination ? CATEGORIES.filter((c) => c.id === "whatsapp") : CATEGORIES), [coordination]);
  const results = useMemo(() => (query.trim() ? searchProviders(query) : providersOf(categoryId)).filter(allowed), [query, categoryId, coordination]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (p) => { setProviderId(p.id); setResult(null); };
  const back = () => { setProviderId(null); setResult(null); };

  const runVerify = useCallback(async () => {
    const config = {};
    [...provider.fields, ...provider.advanced].forEach((f) => { const v = String(draft.values[f.key] || "").trim(); if (v) config[f.key] = v; });
    try {
      const { data } = await api.post("/channels/verify", { type: provider.channel, config });
      setResult(data);
      return data;
    } catch (err) { toastError(err); return { ok: false, reason: "Não consegui conferir agora." }; }
  }, [provider, draft]);  // eslint-disable-line react-hooks/exhaustive-deps

  const verifyClick = async () => { setBusy(true); await runVerify(); setBusy(false); };

  const connect = async () => {
    const lacking = missingFields(provider, draft.values);
    if (lacking.length) { setResult({ ok: false, reason: `Falta preencher: ${lacking.join(", ")}.` }); return; }
    if (coordination && provider.qr && !draft.ownerId) { setResult({ ok: false, reason: "Escolha o responsável pelo número." }); return; }
    setBusy(true);
    try {
      let verified = result && result.ok ? result : null;
      if (provider.verify && !verified) {
        verified = await runVerify();
        if (!verified.ok) { setBusy(false); return; }
      }
      const name = String(draft.name || "").trim() || (provider.nameFromVerify && verified && verified.name) || suggestName(provider.nameDefault, whatsApps);
      const token = provider.tokenIsClientMade ? makeVerifyToken() : "";
      setVerifyToken(token);
      const { data } = await api.post("/whatsapp", buildCreatePayload(provider, draft.values, { name, pairingPhone: draft.pairingPhone, verifyToken: token, ownerId: draft.ownerId ? Number(draft.ownerId) : null }));
      setCreated(data);
      if (provider.webhook || provider.widget) {
        // o chat do site gera o seu código quando o canal liga (um instante depois de criar): pergunta de novo até ele vir
        for (let i = 0; i < 6; i += 1) {
          try {
            // eslint-disable-next-line no-await-in-loop
            const { data: got } = await api.get(`/channels/${data.id}/info`);
            setInfo(got);
            if (!provider.widget || got.token) break;
          } catch (e) { setInfo(null); }
          // eslint-disable-next-line no-await-in-loop
          await new Promise((r) => setTimeout(r, 700));
        }
      }
      if (onFinished) onFinished(data);
    } catch (err) { toastError(err); }
    setBusy(false);
  };

  const loginInstagram = async () => {
    setIg((s) => ({ ...s, state: "waiting", reason: "" }));
    try {
      const { data } = await api.get("/channels/instagram/authorize");
      const win = window.open(data.url, "cx-instagram-login", "width=560,height=760");
      popupRef.current = win;
      // janelinha bloqueada: entra na mesma página, como sempre foi
      if (!win) { window.location.href = data.url; return; }
      const timer = setInterval(() => {
        if (win.closed) { clearInterval(timer); setIg((s) => (s.state === "waiting" ? { ...s, state: "closed" } : s)); }
      }, 800);
    } catch (err) { toastError(err); setIg((s) => ({ ...s, state: "idle" })); }
  };

  const live = created && whatsApps.find((w) => w.id === created.id);
  const room = provider && provider.qr && qrInfo && qrInfo.limits ? Math.max(0, qrInfo.limits.max - qrInfo.limits.used) : null;
  const pace = qrInfo && qrInfo.pace;
  const title = created ? "Canal conectado" : provider ? provider.name : "Conectar canal";

  const catalog = (
    <div className="cx-modal">
      <div className="cx-modal__cats" role="group" aria-label="Categorias">
        {categories.map((c) => (
          <button key={c.id} type="button" className="cx-cat" aria-pressed={!query.trim() && categoryId === c.id} onClick={() => { setQuery(""); setCategoryId(c.id); }}>
            <ChannelIcon channel={c.id === "whatsapp" ? "whatsapp" : c.id} size={20} />
            <span>{c.label}</span>
          </button>
        ))}
      </div>
      <div className="cx-modal__body">
        <div className="cx-field">
          <label htmlFor="cx-search">Buscar canal</label>
          <input id="cx-search" type="search" placeholder="Ex.: QR Code, Telegram, site" value={query} onChange={(e) => { const v = e.target.value; setQuery(v); }} />
        </div>
        {results.length === 0 ? (
          <p className="cx-note" role="status">Nenhum canal com esse nome. Tente “WhatsApp”, “Instagram” ou “site”.</p>
        ) : (
          <ul className="cx-grid" aria-label="Canais" style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {results.map((p) => (
              <li key={p.id} style={{ display: "flex" }}>
                <button type="button" className="cx-pick" style={{ width: "100%" }} onClick={() => choose(p)}>
                  <ChannelIcon channel={p.channel} size={24} />
                  <b>{p.name}</b>
                  <span>{p.blurb}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );

  // o fim do formulário manual (Verificar e Conectar): na frente, ou dentro de "Opções avançadas" quando há o botão do Facebook
  const manualFoot = provider && (
    <>
      {result && <div className="cx-result" data-ok={result.ok ? "true" : "false"} role={result.ok ? "status" : "alert"}>{result.ok ? `Conferido: ${result.name || "tudo certo"}.` : result.reason}</div>}
      <div className="cx-foot">
        {provider.verify && <button type="button" className="cx-btn" disabled={busy} onClick={verifyClick}>Verificar</button>}
        <button type="button" className="cx-btn cx-btn--primary" disabled={busy || room === 0} onClick={connect}>{busy ? "Conectando…" : "Conectar"}</button>
      </div>
    </>
  );

  const form = provider && (
    <div className="cx-modal__body" style={{ maxWidth: 560 }}>
      <p className="cx-note">{provider.blurb}</p>
      {provider.guide && (
        <ol className="cx-note" style={{ paddingLeft: 18, margin: 0 }}>{provider.guide.map((g) => <li key={g}>{g}</li>)}</ol>
      )}
      {provider.login === "instagram" ? (
        <>
          {!ig.loaded ? <p role="status" className="cx-note">Conferindo o aplicativo da Meta…</p> : !ig.configured ? (
            <>
              <div className="cx-result" data-ok="false">O aplicativo da Meta ainda não foi cadastrado neste sistema. {canConfigureMeta ? "É feito uma só vez, pelo administrador." : "Peça ao administrador para cadastrar (é feito uma só vez)."}</div>
              {canConfigureMeta && <button type="button" className="cx-btn cx-btn--primary" onClick={onSetupInstagram}>Cadastrar o aplicativo da Meta</button>}
            </>
          ) : (
            <>
              <button type="button" className="cx-btn cx-btn--primary" disabled={ig.state === "waiting"} onClick={loginInstagram}>Entrar com o Instagram</button>
              {ig.state === "waiting" && <p role="status" className="cx-note">Termine o login na janelinha. Esta tela continua aqui.</p>}
              {ig.state === "closed" && <p role="status" className="cx-note">A janelinha foi fechada. Se terminou o login, a conta aparece na lista; senão, tente de novo.</p>}
              {ig.state === "ok" && <div className="cx-result" data-ok="true" role="status">Instagram conectado. As conversas do Direct já chegam aqui.</div>}
              {ig.state === "error" && <div className="cx-result" data-ok="false" role="alert">{ig.reason}</div>}
              <p className="cx-note">A conta precisa ser profissional (comercial ou criador). Enquanto o aplicativo estiver em análise na Meta, só contas de teste conectam.</p>
            </>
          )}
        </>
      ) : (
        <>
          {oneClick && (
            <>
              <EmbeddedSignupBlock signup={signup} name={draft.name} onName={(v) => setDraft({ name: v })} pin={pin} onPin={setPin} />
              <details className="cx-adv">
                <summary>Opções avançadas: conectar colando o ID do número e o token</summary>
                {[...provider.fields, ...provider.advanced].map((f) => <Field key={f.key} id={`cx-f-${f.key}`} field={f} value={draft.values[f.key]} onChange={(v) => { setResult(null); setDraft({ values: { ...draft.values, [f.key]: v } }); }} />)}
                {manualFoot}
              </details>
            </>
          )}
          {provider.id === "whatsapp_cloud" && signup.status && !signup.status.configured && (
            <p className="cx-note" data-testid="cx-es-off">
              {signup.failed
                ? "Não consegui saber se o login com o Facebook está configurado. Use o formulário abaixo."
                : `Para conectar em um clique (Entrar com o Facebook), o administrador cadastra uma vez o app do Facebook e o ID da configuração do Cadastro Incorporado${signup.status.missing && signup.status.missing.length ? ` (falta: ${signup.status.missing.join(", ")})` : ""}. Até lá, use o formulário abaixo.`}
            </p>
          )}
          {provider.id === "whatsapp_cloud" && signup.status && canConfigureMeta && onSetupFacebook && (
            <button type="button" className="cx-btn" onClick={onSetupFacebook}>
              {signup.status.configured ? "Editar o app e o ID da configuração" : "Configurar o login com o Facebook"}
            </button>
          )}
          {!oneClick && (
            <div className="cx-field">
              <label htmlFor="cx-name">Nome do canal</label>
              <input id="cx-name" value={draft.name} placeholder={provider.nameFromVerify ? "Em branco: usa o nome do bot" : ""} onChange={(e) => { const v = e.target.value; setDraft({ name: v }); }} />
            </div>
          )}
          {!oneClick && provider.fields.map((f) => <Field key={f.key} id={`cx-f-${f.key}`} field={f} value={draft.values[f.key]} onChange={(v) => { setResult(null); setDraft({ values: { ...draft.values, [f.key]: v } }); }} />)}
          {!oneClick && provider.advanced.length > 0 && (
            <details className="cx-adv">
              <summary>Opções avançadas</summary>
              {provider.advanced.map((f) => <Field key={f.key} id={`cx-f-${f.key}`} field={f} value={draft.values[f.key]} onChange={(v) => { setResult(null); setDraft({ values: { ...draft.values, [f.key]: v } }); }} />)}
            </details>
          )}
          {provider.qr && (coordination || (owners && owners.length > 0)) && (
            coordination ? (
              <div className="cx-field">
                <label htmlFor="cx-owner">Responsável pelo número</label>
                <select id="cx-owner" value={draft.ownerId} onChange={(e) => { const v = e.target.value; setResult(null); setDraft({ ownerId: v }); }}>
                  <option value="">Escolha uma pessoa do seu polo</option>
                  {(owners || []).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
                <small>O número é dessa pessoa: as conversas chegam para ela, e o QR Code é lido só por ela ou pelo administrador.</small>
              </div>
            ) : null
          )}
          {room !== null && (
            <div className="cx-result" data-ok={room > 0 ? "true" : "false"} role="status" data-testid="cx-qr-room">
              {room > 0
                ? `Vagas de número por QR Code: ${room} de ${qrInfo.limits.max} livres.`
                : `As ${qrInfo.limits.max} vagas de número por QR Code estão ocupadas. Exclua um número que não é usado ou use o WhatsApp oficial.`}
            </div>
          )}
          {provider.qr && (
            <details className="cx-adv">
              <summary>Opções avançadas</summary>
              <div className="cx-field">
                <label htmlFor="cx-phone">Conectar com código do telefone (em vez do QR)</label>
                <input id="cx-phone" inputMode="tel" placeholder="Número com DDD, só se não puder ler o QR" value={draft.pairingPhone} onChange={(e) => { const v = e.target.value; setDraft({ pairingPhone: v }); }} />
                <small>Função e mensagens: depois de criar, em Detalhes › Opções avançadas.</small>
              </div>
              {pace && (
                <div className="cx-field">
                  <label>Intervalos de envio (proteção contra bloqueio, iguais para todos os números)</label>
                  <ul className="cx-note" style={{ paddingLeft: 18, margin: 0 }}>
                    <li>Entre duas mensagens: pelo menos {seconds(pace.gapMs)} (equipe) e {seconds(pace.automatedGapMs)} (automações).</li>
                    <li>No máximo {pace.perMinute} mensagens por minuto.</li>
                    <li>“Digitando” antes das mensagens automáticas: de {seconds(pace.typingMinMs)} a {seconds(pace.typingMaxMs)}.</li>
                  </ul>
                </div>
              )}
              {!coordination && owners && owners.length > 0 && (
                <div className="cx-field">
                  <label htmlFor="cx-owner-adv">Responsável pelo número (opcional)</label>
                  <select id="cx-owner-adv" value={draft.ownerId} onChange={(e) => { const v = e.target.value; setDraft({ ownerId: v }); }}>
                    <option value="">Nenhum (número da empresa)</option>
                    {owners.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                  <small>Com um responsável, o número é dele: as conversas chegam para ele.</small>
                </div>
              )}
            </details>
          )}
          {!oneClick && manualFoot}
        </>
      )}
    </div>
  );

  const done = created && (
    <div className="cx-modal__body" style={{ maxWidth: 560 }}>
      <p role="status"><b>{created.name}</b>: {live ? statusOf(live).text : "criado"}.</p>
      {provider && provider.qr && (
        // o servidor só entrega o QR ao administrador e ao dono do número: para os outros, nem consulta nem "Tentar de novo"
        canReadQr({ channel: "whatsapp", ownerId: created.ownerId || Number(draft.ownerId) || null })
          ? <QrInline whatsAppId={created.id} onConnected={() => undefined} />
          : <p className="cx-note" role="status">Quem é responsável pelo número lê o QR Code com o próprio celular, em Conexões.</p>
      )}
      {provider && provider.channel === "telegram" && <p className="cx-note">O bot já está ouvindo. Mande uma mensagem para ele no Telegram para testar.</p>}
      {provider && provider.widget && info && info.snippet && (
        <>
          <CopyBlock label="Código para colar no seu site" text={info.snippet} />
          {info.demoUrl && <p className="cx-note">Para ver como fica antes de colar: <a href={info.demoUrl} target="_blank" rel="noopener noreferrer">abrir a prévia</a>.</p>}
          <p className="cx-note">Cole o código antes do fim da página (antes de fechar a marcação do corpo do site).</p>
        </>
      )}
      {viaSignup && <p className="cx-note">Número conectado pelo Facebook. As mensagens chegam pelo webhook do app, que o administrador configura uma vez na Meta.</p>}
      {provider && provider.webhook && !viaSignup && (
        <>
          <p className="cx-note">Falta um passo na Meta: em <b>Webhooks</b>, cole os dois valores abaixo, confirme e ative o campo <b>{WEBHOOK_FIELD}</b>.</p>
          <CopyBlock label="URL de callback" text={(info && info.webhookUrl) || "Carregando…"} />
          <CopyBlock label="Token de verificação" text={verifyToken || (info && info.verifyToken) || "Carregando…"} />
        </>
      )}
    </div>
  );

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth fullScreen={small} scroll="paper" aria-labelledby="cx-title">
      <DialogTitle id="cx-title" disableTypography>
        <h2 className="cx-title">{title}</h2>
      </DialogTitle>
      <DialogContent dividers style={{ padding: 0 }}>
        {created ? done : provider ? (
          <div>
            <div style={{ padding: "var(--sp-2) var(--sp-3) 0" }}><button type="button" className="cx-btn" onClick={back}>Voltar</button></div>
            {form}
          </div>
        ) : catalog}
      </DialogContent>
      <div className="cx-foot" style={{ padding: "var(--sp-2) var(--sp-3)" }}>
        <button type="button" className="cx-btn" onClick={onClose}>{created ? "Concluir" : "Fechar"}</button>
      </div>
    </Dialog>
  );
};

export default ConnectDialog;
