import { format, parseISO } from "date-fns";

// T02 Conexões (ESP-025, chave ui_v2_conexoes): o catálogo de canais e os ajudantes sem React (testados à parte).
// Só entra aqui canal que o sistema realmente tem: WhatsApp oficial (API da Meta), WhatsApp por QR Code, Instagram (login), Messenger, Telegram e
// chat do site. Provedor que não temos não aparece, nem como "em breve".

export const CATEGORIES = [
  { id: "whatsapp", label: "WhatsApp", hint: "Oficial pela Meta ou por QR Code", providers: ["whatsapp_cloud", "whatsapp"] },
  { id: "instagram", label: "Instagram", hint: "Direct e comentários", providers: ["instagram"] },
  { id: "messenger", label: "Messenger", hint: "Páginas do Facebook", providers: ["messenger"] },
  { id: "telegram", label: "Telegram", hint: "Bot do Telegram", providers: ["telegram"] },
  { id: "webchat", label: "Chat do site", hint: "Janela de conversa no seu site", providers: ["webchat"] },
];

// fields: o que a pessoa precisa preencher (na frente); advanced: o que fica recolhido em "Opções avançadas"
export const PROVIDERS = {
  whatsapp_cloud: {
    id: "whatsapp_cloud", channel: "whatsapp_cloud", category: "whatsapp", name: "WhatsApp oficial (API da Meta)",
    blurb: "O número oficial da escola. Envios em massa e avisos saem por ele.",
    keywords: "oficial meta cloud api business número token phone",
    nameDefault: "WhatsApp oficial",
    fields: [
      { key: "phoneNumberId", label: "ID do número de telefone", help: "Na Meta: WhatsApp › Configuração da API, campo “Identificação do número de telefone”.", mono: true },
      { key: "accessToken", label: "Token de acesso", help: "O permanente (usuário do sistema) ou o de 24 horas da mesma tela.", secret: true },
    ],
    advanced: [
      { key: "appId", label: "App ID (opcional)", help: "Com ele, o token de 24 horas vira um de 60 dias." },
      { key: "appSecret", label: "App Secret (opcional)", help: "Confere a assinatura dos avisos que a Meta manda.", secret: true },
    ],
    verify: true, webhook: true, tokenIsClientMade: true,
  },
  whatsapp: {
    id: "whatsapp", channel: "whatsapp", category: "whatsapp", name: "WhatsApp por QR Code",
    blurb: "Leia o QR Code com o celular, como no WhatsApp Web. Não é oficial: evite mandar a mesma mensagem para muita gente.",
    keywords: "qr code celular aparelho web não oficial número pessoal",
    nameDefault: "WhatsApp",
    fields: [], advanced: [], qr: true,
  },
  instagram: {
    id: "instagram", channel: "instagram", category: "instagram", name: "Instagram (entrar com a conta)",
    blurb: "Entre com a conta profissional do Instagram numa janelinha; a conversa do Direct passa a chegar aqui.",
    keywords: "instagram direct login conta profissional comentários",
    nameDefault: "Instagram", fields: [], advanced: [], login: "instagram",
  },
  messenger: {
    id: "messenger", channel: "messenger", category: "messenger", name: "Messenger (página do Facebook)",
    blurb: "Receba e responda as mensagens da página do Facebook.",
    keywords: "messenger facebook página fan page",
    nameDefault: "Messenger",
    fields: [
      { key: "accessToken", label: "Token de acesso da página", help: "Na Meta: Messenger › Configurações da API › gerar token.", secret: true },
      { key: "appSecret", label: "App Secret", help: "Na Meta: Configurações do app › Básico. Confere a assinatura dos avisos.", secret: true },
    ],
    advanced: [], verify: true, webhook: true, tokenIsClientMade: true,
  },
  telegram: {
    id: "telegram", channel: "telegram", category: "telegram", name: "Telegram (bot)",
    blurb: "Crie um bot no @BotFather, cole o token e pronto.",
    keywords: "telegram bot botfather token",
    nameDefault: "Telegram",
    fields: [{ key: "botToken", label: "Token do bot", help: "Fale com o @BotFather, envie /newbot e copie o token.", secret: true, mono: true }],
    advanced: [], verify: true, nameFromVerify: true,
    guide: ["No Telegram, procure @BotFather e envie /newbot.", "Escolha um nome e um usuário para o bot.", "Copie o token que ele devolve e cole aqui."],
  },
  webchat: {
    id: "webchat", channel: "webchat", category: "webchat", name: "Chat do site",
    blurb: "Uma janela de conversa no seu site. Você só cola um código.",
    keywords: "chat site widget janela web página",
    nameDefault: "Chat do site",
    fields: [],
    advanced: [
      { key: "title", label: "Título do chat", help: "Aparece no topo da janela." },
      { key: "welcome", label: "Mensagem de boas-vindas" },
      { key: "color", label: "Cor principal (código hexadecimal)", help: "Deixe em branco para usar a cor padrão." },
    ],
    widget: true,
  },
};

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// a busca da lista de canais: pelo nome, sem acento nem maiúscula
export const filterByName = (list, query) => { const q = norm(query).trim(); return q ? list.filter((w) => norm(w.name).includes(q)) : list; };

// a busca: o que casa com o nome, a descrição ou as palavras do provedor (sem acento e sem maiúscula); vazio = tudo
export const searchProviders = (query) => {
  const q = norm(query).trim();
  const all = Object.values(PROVIDERS);
  if (!q) return all;
  return all.filter((p) => norm(`${p.name} ${p.blurb} ${p.keywords}`).includes(q));
};

export const providersOf = (categoryId) => {
  const cat = CATEGORIES.find((c) => c.id === categoryId);
  return cat ? cat.providers.map((id) => PROVIDERS[id]) : [];
};

// o texto do estado de uma conexão (nunca só cor) e o tom do selo
export const STATUS = {
  CONNECTED: { text: "Conectado", tone: "won" },
  qrcode: { text: "Aguardando a leitura do QR Code", tone: "warn" },
  OPENING: { text: "Conectando…", tone: "info" },
  PAIRING: { text: "Aguardando o pareamento", tone: "warn" },
  TIMEOUT: { text: "Sem resposta do celular", tone: "warn" },
  DISCONNECTED: { text: "Desconectado", tone: "lost" },
};
// o QR Code já foi lido (o servidor escreve "QR Code lido; carregando..."): o estado é "Conectando", nunca "Aguardando a leitura", mesmo que o status chegue atrasado
export const qrWasRead = (w) => !!w && ["qrcode", "PAIRING", "OPENING"].includes(w.status) && String(w.statusNote || "").startsWith("QR Code lido");
export const statusOf = (w) => (qrWasRead(w) ? { text: "QR Code lido, carregando as conversas…", tone: "info" } : STATUS[w && w.status] || { text: "Estado desconhecido", tone: "muted" });

// desligada por uma pessoa (não é falha): quem e quando
export const turnedOff = (w) => !!w && w.status === "DISCONNECTED" && !!w.disconnectedAt;
export const turnedOffText = (w) => `Desconectada${w.disconnectedByName ? ` por ${w.disconnectedByName}` : ""} em ${format(parseISO(w.disconnectedAt), "dd/MM 'às' HH:mm")}.`;

// o resumo de saúde do topo: quantos canais, quantos conectados, quantos pedem atenção
export const healthOf = (list) => {
  const items = list || [];
  const connected = items.filter((w) => w.status === "CONNECTED").length;
  const connecting = items.filter((w) => ["OPENING", "PAIRING", "qrcode"].includes(w.status)).length;
  const problem = items.filter((w) => ["DISCONNECTED", "TIMEOUT"].includes(w.status) && !turnedOff(w)).length;
  // um aviso de qualidade de um canal conectado (o servidor confere a cada 10 minutos) também pede atenção
  const warned = items.filter((w) => w.status === "CONNECTED" && w.statusNote).length;
  return { total: items.length, connected, connecting, problem, warned };
};

// o que dizer ao lado de um canal com problema: a causa que o servidor guardou, ou a ação padrão
export const nextAction = (w) => {
  if (!w) return "";
  if (turnedOff(w)) return turnedOffText(w);
  if (qrWasRead(w)) return "";
  if (w.status === "qrcode") return "Leia o QR Code com o celular do número.";
  if (w.status === "DISCONNECTED") return w.channel === "instagram" ? "Entre de novo com a conta do Instagram." : "Use Reiniciar. Se não voltar, leia o QR Code de novo ou confira o token.";
  if (w.status === "TIMEOUT") return "Abra o WhatsApp no celular e confira a internet; depois use Reiniciar.";
  return "";
};

// Aviso preventivo: a conexão ainda não caiu de vez, mas está instável. O sistema reconecta sozinho (com esperas cada vez maiores, por uns 20
// minutos); nesse tempo a pessoa só precisa manter o celular ligado e com internet, sem reler o QR Code. Só vale para WhatsApp por QR Code.
export const UNSTABLE_RECENT_MIN = 30;
export const unstableNote = (w, now = Date.now()) => {
  if (!w || (w.channel || "whatsapp") !== "whatsapp" || turnedOff(w)) return "";
  const retrying = ["OPENING", "TIMEOUT", "DISCONNECTED"].includes(w.status) && /tentativa|reconectando|abrindo de novo/i.test(String(w.statusNote || ""));
  const afterQr = w.status === "OPENING" && String(w.statusNote || "").startsWith("QR Code lido");
  if (retrying && !afterQr) return "Conexão instável: o sistema está tentando reconectar sozinho. Mantenha o celular ligado e com internet; não precisa ler o QR Code agora.";
  const recent = w.lastAttemptAt ? (now - new Date(w.lastAttemptAt).getTime()) / 60000 : Infinity;
  if (w.status === "CONNECTED" && recent >= 0 && recent < UNSTABLE_RECENT_MIN) return "Reconectou há pouco: a conexão pode estar instável. Confira a internet do celular e deixe o WhatsApp atualizado.";
  return "";
};

// Dicas para manter o número por QR Code conectado (mostradas na tela de Conexões)
export const KEEP_ONLINE_TIPS = [
  "Deixe o celular ligado, com internet (Wi-Fi ou dados) e com bateria.",
  "No celular, não restrinja a bateria do WhatsApp (modo economia pode desligá-lo).",
  "Não toque em “Sair” nem em “Desconectar” em Aparelhos conectados no WhatsApp.",
  "Abra o WhatsApp no celular pelo menos uma vez por semana: o WhatsApp desvincula o aparelho após cerca de 14 dias offline.",
  "Não use a mesma conta no WhatsApp Web em outro computador ao mesmo tempo.",
];

// o nome sugerido (único entre as conexões): "WhatsApp", "WhatsApp 2"...
export const suggestName = (base, existing) => {
  const names = new Set((existing || []).map((w) => norm(w.name)));
  if (!names.has(norm(base))) return base;
  for (let i = 2; i < 200; i += 1) if (!names.has(norm(`${base} ${i}`))) return `${base} ${i}`;
  return base;
};

// um token aleatório para o aviso da Meta (Verify Token): 24 bytes em hexadecimal, feito no navegador e guardado cifrado no servidor
export const makeVerifyToken = () => {
  const bytes = new Uint8Array(24);
  (window.crypto || globalThis.crypto).getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
};

// o corpo da criação: só o que o servidor pede (as opções avançadas entram como configuração do canal)
export const buildCreatePayload = (provider, values, { name, ownerId, pairingPhone, verifyToken } = {}) => {
  const config = {};
  [...provider.fields, ...provider.advanced].forEach((f) => { const v = String(values[f.key] || "").trim(); if (v) config[f.key] = v; });
  if (provider.tokenIsClientMade && verifyToken) config.verifyToken = verifyToken;
  const body = { name, channel: provider.channel, isDefault: false, queueIds: [] };
  if (provider.channel !== "whatsapp") body.config = JSON.stringify(config);
  if (provider.channel === "whatsapp" && ownerId) body.ownerId = ownerId;
  if (provider.channel === "whatsapp" && pairingPhone && String(pairingPhone).replace(/\D/g, "").length >= 10) body.pairingPhone = pairingPhone;
  return body;
};

// o que falta preencher antes de poder conectar
export const missingFields = (provider, values) => provider.fields.filter((f) => !String(values[f.key] || "").trim()).map((f) => f.label);
