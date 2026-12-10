// The files each network takes (docs/PUBLICACOES.md, "Conferência antes de agendar"): the proportion (width / height), the duration of a
// video and the size, by network, type of post and type of file. ONE table: the screen has the same one (frontend/src/pages/Posts/
// mediaRules.js, and tests/channels/post-improvements.test.ts checks that both are equal). A measure the screen could not read (an old
// post, a file it did not open) is not checked: the network still says no, and the queue shows why.
export interface MediaRule { minRatio?: number; maxRatio?: number; minSec?: number; maxSec?: number; maxMb?: number }
export interface MediaMeasures { type: string; width?: number; height?: number; durationSec?: number; size?: number }

export const MEDIA_RULES: Record<string, Record<string, Record<string, MediaRule>>> = {
  instagram: {
    image: { image: { minRatio: 0.8, maxRatio: 1.91, maxMb: 8 } },
    carousel: { image: { minRatio: 0.8, maxRatio: 1.91, maxMb: 8 }, video: { minRatio: 0.8, maxRatio: 1.91, minSec: 3, maxSec: 60, maxMb: 300 } },
    reel: { video: { minRatio: 0.01, maxRatio: 10, minSec: 3, maxSec: 900, maxMb: 300 } },
    story: { image: { maxMb: 8 }, video: { minSec: 3, maxSec: 60, maxMb: 100 } }
  },
  facebook: {
    image: { image: { maxMb: 10 } },
    video: { video: { minSec: 1, maxSec: 14400, maxMb: 10240 } }
  },
  // the longest video depends on the account (creator_info, TiktokOptions)
  tiktok: { video: { video: { minSec: 3, maxMb: 4096 } } }
};

// a 1% margin: 1080 x 1350 is 4:5 even after rounding
const TOLERANCE = 0.01;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);

// the first problem of one file: "ratio", "duration", "size" or null
export const fileProblem = (rule: MediaRule | undefined, m: MediaMeasures): "ratio" | "duration" | "size" | null => {
  if (!rule) return null;
  const w = num(m.width);
  const h = num(m.height);
  if (w && h && (rule.minRatio || rule.maxRatio)) {
    const r = w / h;
    if ((rule.minRatio && r < rule.minRatio * (1 - TOLERANCE)) || (rule.maxRatio && r > rule.maxRatio * (1 + TOLERANCE))) return "ratio";
  }
  const sec = num(m.durationSec);
  if (sec && m.type === "video" && ((rule.minSec && sec < rule.minSec) || (rule.maxSec && sec > rule.maxSec))) return "duration";
  const size = num(m.size);
  if (size && rule.maxMb && size > rule.maxMb * 1024 * 1024) return "size";
  return null;
};

const CODE = { ratio: "ERR_POST_MEDIA_RATIO", duration: "ERR_POST_MEDIA_DURATION", size: "ERR_POST_MEDIA_SIZE" };

// the error code (with a text in pt.js) of the first file that does not fit the network, or null
export const mediaRuleProblem = (network: string, kind: string, media: MediaMeasures[]): string | null => {
  const rules = (MEDIA_RULES[network] || {})[kind] || {};
  for (const m of media || []) {
    const p = fileProblem(rules[m.type], m);
    if (p) return CODE[p];
  }
  return null;
};
