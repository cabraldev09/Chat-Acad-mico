// the original name of a file, safe to send: no folders, no control characters, at most 120 characters (the extension kept)
export const documentName = (raw?: string | null): string | null => {
  const base = String(raw || "").split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!base || base === "." || base === "..") return null;
  if (base.length <= 120) return base;
  const dot = base.lastIndexOf(".");
  const ext = dot > 0 && base.length - dot <= 8 ? base.slice(dot) : "";
  return base.slice(0, 120 - ext.length) + ext;
};
