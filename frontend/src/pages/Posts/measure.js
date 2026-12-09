// Publicações: as medidas de um arquivo escolhido (largura, altura e duração), lidas no navegador para a conferência de cada rede
// (mediaRules.js). Um arquivo que o navegador não consegue abrir fica sem medidas e não é conferido aqui (a rede ainda confere).
const clean = (m) => Object.fromEntries(Object.entries(m).filter(([, v]) => typeof v === "number" && Number.isFinite(v) && v > 0));

export const measureFile = (file, url, { timeoutMs = 8000 } = {}) => new Promise((resolve) => {
  let settled = false;
  const finish = (m) => {
    if (settled) return;
    settled = true;
    resolve(clean({ size: file && file.size, ...m }));
  };
  const timer = setTimeout(() => finish({}), timeoutMs);
  const end = (m) => { clearTimeout(timer); finish(m); };
  try {
    if (/^video\//.test((file && file.type) || "") || /\.(mp4|mov)$/i.test((file && file.name) || "")) {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.muted = true;
      v.onloadedmetadata = () => end({ width: v.videoWidth, height: v.videoHeight, durationSec: Math.round(v.duration * 10) / 10 });
      v.onerror = () => end({});
      v.src = url;
    } else {
      const img = new Image();
      img.onload = () => end({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => end({});
      img.src = url;
    }
  } catch (e) {
    end({});
  }
});
