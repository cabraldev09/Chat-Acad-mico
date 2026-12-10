// Publicações: os arquivos que cada rede aceita (proporção largura / altura, duração do vídeo e tamanho), por rede, tipo de post e tipo
// de arquivo. A MESMA tabela do servidor (backend/src/services/PostServices/MediaRules.ts; o teste do servidor confere que são iguais).
// Uma medida que a tela não leu não é conferida.
export const MEDIA_RULES = {
  instagram: {
    image: { image: { minRatio: 0.8, maxRatio: 1.91, maxMb: 8 } },
    carousel: { image: { minRatio: 0.8, maxRatio: 1.91, maxMb: 8 }, video: { minRatio: 0.8, maxRatio: 1.91, minSec: 3, maxSec: 60, maxMb: 300 } },
    reel: { video: { minRatio: 0.01, maxRatio: 10, minSec: 3, maxSec: 900, maxMb: 300 } },
    story: { image: { maxMb: 8 }, video: { minSec: 3, maxSec: 60, maxMb: 100 } },
  },
  facebook: {
    image: { image: { maxMb: 10 } },
    video: { video: { minSec: 1, maxSec: 14400, maxMb: 10240 } },
  },
  tiktok: { video: { video: { minSec: 3, maxMb: 4096 } } },
};

const TOLERANCE = 0.01;
const num = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
const ratioText = (r) => {
  const known = { 0.8: "4:5", 1.91: "1,91:1", 0.01: "1:100", 10: "10:1" };
  return known[r] || String(r).replace(".", ",");
};
const secText = (s) => (s >= 60 ? `${Math.round(s / 60)} min` : `${s} s`);
const mbText = (mb) => (mb >= 1024 ? `${Math.round(mb / 1024)} GB` : `${mb} MB`);

// o problema de um arquivo, em palavras (ou null)
export const fileProblemText = (rule, m) => {
  if (!rule) return null;
  const w = num(m.width);
  const h = num(m.height);
  if (w && h && (rule.minRatio || rule.maxRatio)) {
    const r = w / h;
    if ((rule.minRatio && r < rule.minRatio * (1 - TOLERANCE)) || (rule.maxRatio && r > rule.maxRatio * (1 + TOLERANCE))) {
      return `a proporção precisa ficar entre ${ratioText(rule.minRatio)} e ${ratioText(rule.maxRatio)} (este tem ${w} x ${h})`;
    }
  }
  const sec = num(m.durationSec);
  if (sec && m.type === "video" && ((rule.minSec && sec < rule.minSec) || (rule.maxSec && sec > rule.maxSec))) {
    const range = rule.maxSec ? `de ${secText(rule.minSec || 1)} a ${secText(rule.maxSec)}` : `pelo menos ${secText(rule.minSec)}`;
    return `o vídeo precisa ter ${range} (este tem ${Math.round(sec)} s)`;
  }
  const size = num(m.size);
  if (size && rule.maxMb && size > rule.maxMb * 1024 * 1024) return `o arquivo pode ter até ${mbText(rule.maxMb)}`;
  return null;
};

// os arquivos que não servem para a rede: ["Arquivo 2 (aula.mp4): o vídeo precisa ter ..."]
export const mediaRuleProblems = (network, kind, media) => {
  const rules = (MEDIA_RULES[network] || {})[kind] || {};
  const out = [];
  (media || []).forEach((m, i) => {
    const t = fileProblemText(rules[m.type], m);
    if (t) out.push(`${(media || []).length > 1 ? `arquivo ${i + 1}` : "o arquivo"}${m.name ? ` (${m.name})` : ""}: ${t}`);
  });
  return out;
};
