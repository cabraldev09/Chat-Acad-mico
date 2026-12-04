export const inMessagingWindow = (channel: string, lastInbound: Date | null, now = Date.now()): boolean =>
  !["whatsapp_cloud", "instagram", "messenger"].includes(channel) ||
  (!!lastInbound && now >= lastInbound.getTime() && now - lastInbound.getTime() < 24 * 3600000);

// a header of a document (ESP-021, 3A: the PDF of the slip, already uploaded to the Meta) has the id of the media and a neutral file name
const headerOk = (h: any): boolean =>
  h === undefined || h === null || (h.type === "document" && /^[0-9A-Za-z_.:-]{1,200}$/.test(String(h.mediaId || "")) && /^[a-z0-9-]{1,80}\.pdf$/.test(String(h.filename || "")));
export const validateTemplate = (t: { name: string; language: string; params: string[]; header?: any }): boolean =>
  /^[a-z][a-z0-9_]{0,511}$/.test(t.name) && /^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(t.language) &&
  Array.isArray(t.params) && t.params.length <= 20 && t.params.every(p => typeof p === "string" && p.length <= 2000) && headerOk(t.header);
