import { networkOf } from "./calendar";
import { mediaRuleProblems } from "./mediaRules";

// Publicações: uma publicação para várias redes (as regras puras da tela, testadas em src/__tests__/posts-publication.test.js). Cada
// destino (uma conta do Instagram, uma Página do Facebook, uma conta do TikTok) vira um post próprio no servidor, com o mesmo groupId:
// os arquivos, o dia e a hora são os mesmos; a legenda pode ser própria de uma rede; o tipo de cada rede sai dos arquivos.

// a rota não existe na API no ar (a página padrão "Cannot GET" do Express, sem código de erro): as telas foram atualizadas antes da API
export const routeMissing = (err) => {
  const r = err && err.response;
  if (!r || r.status !== 404) return false;
  return !(r.data && typeof r.data === "object" && r.data.error);
};
export const MISSING_ROUTE = {
  title: "Esta parte ainda não chegou ao servidor.",
  text: "As telas já foram atualizadas, mas a API ainda não. Ela passa a funcionar depois da próxima atualização do servidor.",
};

// o limite da legenda de cada rede (o mesmo do servidor, services/PostServices/Posts.ts)
export const CAPTION_LIMITS = { instagram: 2200, facebook: 63206, tiktok: 2200 };
export const HASHTAGS_MAX = 30;
const hashtags = (s) => (String(s || "").match(/(^|\s)#[^\s#]+/g) || []).length;

// a chave de uma publicação na tela: o grupo, ou o próprio post (os feitos antes dos grupos)
export const groupKey = (p) => p.groupId || String(p.id);

// os posts da semana, juntos por publicação, na ordem em que chegaram
export const groupPosts = (posts) => {
  const map = new Map();
  (posts || []).forEach((p) => {
    const k = groupKey(p);
    if (!map.has(k)) map.set(k, { key: k, posts: [] });
    map.get(k).posts.push(p);
  });
  // as redes sempre na mesma ordem (Instagram, Facebook, TikTok)
  const order = (p) => ["instagram", "facebook", "tiktok"].indexOf(p.network);
  return [...map.values()].map((g) => ({ ...g, posts: [...g.posts].sort((a, b) => order(a) - order(b) || a.id - b.id) })).map((g) => ({ ...g, ...groupSummary(g.posts) }));
};

const ORDER = ["failed", "publishing", "scheduled", "draft", "published"];
// a situação da publicação: a pior das redes (uma que falhou chama atenção primeiro); o horário é o da primeira rede
export const groupSummary = (posts) => {
  const statuses = posts.map((p) => p.status);
  const status = ORDER.find((s) => statuses.includes(s)) || statuses[0];
  const lead = posts.find((p) => p.publishedAt || p.scheduledAt) || posts[0];
  return { status, scheduledAt: lead.scheduledAt || null, publishedAt: posts.every((p) => p.status === "published") ? lead.publishedAt : null, caption: lead.caption, kind: lead.kind, network: lead.network, media: lead.media };
};

// a rede é só de ver (não muda numa edição): está saindo, reservada pela fila ou já saiu
export const isLocked = (p) => ["publishing", "published"].includes(p.status) || !!p.claimedAt;

// o tipo de cada rede, pelos arquivos. Instagram: 1 imagem, 1 vídeo (Reels), 2 a 10 (carrossel) ou Story; Página: texto, fotos ou vídeo;
// TikTok: um vídeo. null quando os arquivos não servem para a rede.
export const kindFor = (network, media, { story = false } = {}) => {
  const list = media || [];
  const videos = list.filter((m) => m.type === "video").length;
  const n = list.length;
  if (network === "instagram") {
    if (!n) return null;
    if (story) return n === 1 ? "story" : null;
    if (n === 1) return videos ? "reel" : "image";
    return n <= 10 ? "carousel" : null;
  }
  if (network === "facebook") {
    if (!n) return "text";
    if (!videos) return n <= 10 ? "image" : null;
    return n === 1 ? "video" : null;
  }
  if (network === "tiktok") return n === 1 && videos === 1 ? "video" : null;
  return null;
};

const MEDIA_RULE = {
  instagram: (story) => (story ? "O Story leva uma imagem ou um vídeo." : "O Instagram precisa de uma imagem ou de um vídeo (até 10 arquivos)."),
  facebook: (story, media) => ((media || []).some((m) => m.type === "video") && (media || []).some((m) => m.type !== "video")
    ? "Página do Facebook: fotos e vídeo juntos não servem para a Página. Deixe só as fotos ou só um vídeo, ou desmarque a Página."
    : "A Página publica texto, de 1 a 10 fotos ou um vídeo, não fotos e vídeo juntos."),
  tiktok: () => "O TikTok publica um vídeo, sozinho.",
};

// a legenda que vale para a rede: a própria, quando a pessoa personalizou, ou a comum
export const captionFor = (form, network) => {
  const own = form.custom && form.custom[network];
  return own && own.on ? own.caption || "" : form.caption || "";
};

// a rede mais rígida entre as escolhidas, para o contador da legenda comum (só as que usam a legenda comum)
export const strictestLimit = (networks, form = {}) => {
  const shared = (networks || []).filter((n) => !(form.custom && form.custom[n] && form.custom[n].on));
  const list = shared.length ? shared : networks || [];
  if (!list.length) return { network: null, max: CAPTION_LIMITS.instagram };
  const network = list.reduce((a, b) => (CAPTION_LIMITS[b] < CAPTION_LIMITS[a] ? b : a));
  return { network, max: CAPTION_LIMITS[network] };
};

// as redes escolhidas, sem repetir, na ordem da tela
export const networksOf = (destinations) => ["instagram", "facebook", "tiktok"].filter((n) => (destinations || []).some((d) => d.network === n));

// o que impede de agendar, rede por rede: [{ network, text }]
export const problemsOf = (form, { schedule = true, now = new Date(), scheduledAt = null } = {}) => {
  const out = [];
  const dests = (form.destinations || []).filter((d) => !d.locked);
  if (!dests.length) return [{ network: null, text: "Escolha pelo menos uma conta para publicar." }];
  networksOf(dests).forEach((network) => {
    const label = networkOf(network).short;
    const text = captionFor(form, network);
    if (text.length > CAPTION_LIMITS[network]) out.push({ network, text: `${label}: a legenda passou de ${CAPTION_LIMITS[network].toLocaleString("pt-BR")} caracteres.` });
    if (network === "instagram" && hashtags(text) > HASHTAGS_MAX) out.push({ network, text: `${label}: use no máximo ${HASHTAGS_MAX} hashtags.` });
    if (!schedule) return;
    const kind = kindFor(network, form.media, { story: form.story });
    if (!kind) out.push({ network, text: MEDIA_RULE[network](form.story, form.media) });
    // a proporção, a duração e o tamanho de cada arquivo (a tabela de mediaRules.js, a mesma do servidor)
    else mediaRuleProblems(network, kind, form.media).forEach((t) => out.push({ network, text: `${label}: ${t}.` }));
    if (network === "facebook" && !(form.media || []).length && !text.trim() && !(form.link || "").trim()) out.push({ network, text: "Página do Facebook: escreva o texto ou coloque um link." });
  });
  if (schedule) {
    if (!scheduledAt) out.push({ network: null, text: "Escolha o dia e a hora." });
    else if (new Date(scheduledAt).getTime() < now.getTime() - 60000) out.push({ network: null, text: "Esse horário já passou. Escolha um horário futuro." });
  }
  return out;
};

// o corpo que vai ao servidor: os campos comuns e um destino por conta
// as medidas que a tela leu de cada arquivo (o servidor confere as mesmas regras)
const MEASURES = ["width", "height", "durationSec", "size"];
const mediaBody = (m) => {
  const out = { file: m.file, name: m.name };
  MEASURES.forEach((k) => { if (typeof m[k] === "number" && m[k] > 0) out[k] = m[k]; });
  return out;
};
// as opções do Instagram: mostrar o Reels também no feed, o texto alternativo da imagem e a capa do Reels
const instagramOptions = (form, kind) => {
  if (kind === "reel") return { shareToFeed: form.shareToFeed !== false, ...(form.cover && form.cover.file ? { coverFile: form.cover.file } : {}) };
  if (kind === "image" && (form.altText || "").trim()) return { altText: form.altText.trim() };
  return {};
};

// `noComment`: as Páginas que não deram a permissão de comentar (o primeiro comentário não vai para elas)
export const payloadOf = (form, { status, scheduledAt, automation, noComment = [] }) => {
  const shared = (form.media || []).map(mediaBody);
  const dests = (form.destinations || []).filter((d) => !d.locked);
  const story = !!form.story;
  return {
    status,
    caption: form.caption || "",
    media: shared,
    scheduledAt,
    poloId: form.poloId || null,
    firstComment: form.firstComment || "",
    automation,
    destinations: dests.map((d) => {
      const own = form.custom && form.custom[d.network];
      const kind = kindFor(d.network, form.media, { story }) || (d.network === "facebook" ? "image" : d.network === "tiktok" ? "video" : "image");
      const options = d.network === "tiktok" ? (form.tiktok && form.tiktok[d.accountId]) || {}
        : d.network === "facebook" ? (kind === "text" && form.link ? { link: form.link } : {})
          : instagramOptions(form, kind);
      return {
        ...(d.id ? { id: d.id } : {}),
        network: d.network,
        ...(networkOf(d.network).ownAccounts ? { accountId: d.accountId || null } : { whatsappId: d.whatsappId || null }),
        kind,
        ...(own && own.on ? { caption: own.caption || "" } : {}),
        // o Story não leva legenda
        ...(d.network === "instagram" && kind === "story" ? { caption: "" } : {}),
        ...(d.network === "facebook" && noComment.includes(d.whatsappId) ? { firstComment: "" } : {}),
        options,
      };
    }),
  };
};

// as contas que a pessoa pode escolher, por rede, do overview ({ connections, accounts })
export const destinationChoices = (overview) => {
  const conns = (overview && overview.connections) || [];
  const accs = (overview && overview.accounts) || [];
  return [
    ...conns.filter((c) => (c.network || "instagram") === "instagram").map((c) => ({ network: "instagram", whatsappId: c.id, name: c.username || c.name, detail: c.username ? c.name : null, canPublish: c.canPublish, status: c.status })),
    ...conns.filter((c) => c.network === "facebook").map((c) => ({ network: "facebook", whatsappId: c.id, name: c.username || c.name, detail: c.username ? c.name : null, canPublish: c.canPublish, canComment: c.canComment || "unknown", status: c.status })),
    ...accs.filter((a) => a.network === "tiktok").map((a) => ({ network: "tiktok", accountId: a.id, name: a.name, detail: null, canPublish: a.canPublish, status: a.status })),
  ];
};
export const destKey = (d) => `${d.network}:${d.accountId || d.whatsappId || "none"}`;
// as Páginas que não deram a permissão de comentar (pages_manage_engagement)
export const noCommentPages = (overview) => ((overview && overview.connections) || []).filter((c) => c.network === "facebook" && c.canComment === "missing").map((c) => c.id);

// o formulário de uma publicação nova, ou o de uma que já existe (os posts do grupo)
export const emptyForm = (overview) => {
  const choices = destinationChoices(overview);
  // uma conta só no total: já vem escolhida
  return {
    caption: "", custom: {}, media: [], story: false, link: "", firstComment: "", poloId: "", automation: null, tiktok: {}, shareToFeed: true, altText: "", cover: null,
    destinations: choices.length === 1 ? [{ ...choices[0] }] : [],
  };
};
export const formOf = (posts) => {
  const list = posts || [];
  const counts = {};
  list.filter((p) => p.kind !== "story").forEach((p) => { counts[p.caption || ""] = (counts[p.caption || ""] || 0) + 1; });
  const common = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || "";
  const custom = {};
  list.forEach((p) => { if ((p.caption || "") !== common && p.kind !== "story" && !custom[p.network]) custom[p.network] = { on: true, caption: p.caption || "" }; });
  const tiktok = {};
  list.filter((p) => p.network === "tiktok" && p.accountId).forEach((p) => { tiktok[p.accountId] = p.options || {}; });
  const first = list[0] || {};
  const fb = list.find((p) => p.network === "facebook" && p.options && p.options.link);
  const auto = list.find((p) => p.automation);
  const ig = list.find((p) => p.network === "instagram") || {};
  const igOptions = ig.options || {};
  return {
    key: list.length ? groupKey(first) : null,
    caption: common,
    custom,
    media: first.media || [],
    story: list.some((p) => p.network === "instagram" && p.kind === "story"),
    link: fb ? fb.options.link : "",
    firstComment: (list.find((p) => p.firstComment) || {}).firstComment || "",
    poloId: first.poloId || "",
    automation: auto ? { enabled: true, ...auto.automation } : null,
    tiktok,
    shareToFeed: igOptions.shareToFeed !== false,
    altText: igOptions.altText || "",
    cover: igOptions.coverFile ? { file: igOptions.coverFile, name: null, url: igOptions.coverUrl || null } : null,
    scheduledAt: (list.find((p) => p.scheduledAt) || {}).scheduledAt || null,
    destinations: list.map((p) => ({ id: p.id, network: p.network, whatsappId: p.whatsappId || null, accountId: p.accountId || null, name: p.connectionName || networkOf(p.network).short, status: p.status, locked: isLocked(p) })),
  };
};

// duplicar: o mesmo conteúdo, as mesmas contas, sem data e como publicação nova (nada fica preso ao que já saiu)
export const duplicateForm = (posts) => {
  const f = formOf(posts);
  return {
    ...f,
    key: null,
    scheduledAt: null,
    destinations: f.destinations.map((d) => ({ network: d.network, whatsappId: d.whatsappId, accountId: d.accountId, name: d.name })),
  };
};

// o aviso único da publicação desligada: o que falta em cada rede (vazio quando tudo está ligado e pronto)
export const PUBLISHING = {
  instagram: {
    name: "no Instagram",
    need: "A Meta precisa aprovar a permissão instagram_business_content_publish e cada conta precisa usar Entrar de novo em Conexões.",
    missing: (c) => `A conta ${c.username || c.name} não deu a permissão de publicar. Use Entrar de novo nela em Conexões.`,
  },
  facebook: {
    name: "na Página do Facebook",
    need: "A Meta precisa aprovar a permissão pages_manage_posts e cada Página precisa usar Entrar de novo em Conexões.",
    missing: (c) => `A Página ${c.username || c.name} não deu a permissão de publicar (pages_manage_posts). Use Entrar de novo nela em Conexões.`,
  },
  tiktok: {
    name: "no TikTok",
    need: "A administração cadastra o app do TikTok em Publicações > Contas e liga a publicação. Até a auditoria do TikTok, os vídeos saem só como privados.",
    missing: (c) => `A conta ${c.name} do TikTok não deu a permissão de publicar (video.publish). Conecte de novo em Contas.`,
  },
};
export const noticeItems = (overview) => {
  const o = overview || {};
  const publishing = o.publishing || {};
  const items = [];
  Object.keys(PUBLISHING).forEach((network) => {
    if (!publishing[network]) items.push({ network, kind: "off", text: PUBLISHING[network].need });
  });
  [...(o.connections || []), ...(o.accounts || [])].forEach((c) => {
    const network = c.network || "instagram";
    if (c.canPublish === "missing" && publishing[network] && PUBLISHING[network]) items.push({ network, kind: "missing", text: PUBLISHING[network].missing(c) });
  });
  if (Object.values(publishing).some(Boolean) && o.publicUrlOk === false) {
    items.push({ network: null, kind: "url", text: "O endereço público do sistema não é https: as redes não conseguem buscar os arquivos. Peça ao suporte para ajustar o PUBLIC_URL do servidor." });
  }
  return items;
};
// a assinatura do aviso: fechado, ele só volta quando o que falta muda
export const noticeSignature = (items) => items.map((i) => `${i.network}:${i.kind}:${i.text}`).join("|");

// os filtros da tela: rede, situação, a busca (na legenda e no nome da conta, sem diferença de acento e maiúscula) e o polo
const fold = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const filterGroups = (groups, { network = "all", status = "all", q = "", poloId = "" } = {}) => {
  const term = fold(q).trim();
  return groups.filter((g) => (network === "all" || g.posts.some((p) => p.network === network))
    && (status === "all" || g.posts.some((p) => (status === "scheduled" ? ["scheduled", "publishing"].includes(p.status) : p.status === status)))
    && (!term || g.posts.some((p) => fold(p.caption).includes(term) || fold(p.connectionName).includes(term)))
    && (!poloId || g.posts.some((p) => String(p.poloId || "") === String(poloId))));
};
