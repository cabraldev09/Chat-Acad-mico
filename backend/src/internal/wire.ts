// How values travel between the containers (JSON over HTTP): a Buffer (a file or a picture) goes as base64 with a mark, everything else is plain JSON.
const MARK = "$buffer";

export const encode = (value: any): any => {
  if (Buffer.isBuffer(value)) return { [MARK]: value.toString("base64") };
  if (Array.isArray(value)) return value.map(encode);
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, any> = {};
    Object.keys(value).forEach(k => { if (value[k] !== undefined) out[k] = encode(value[k]); });
    return out;
  }
  return value;
};

export const decode = (value: any): any => {
  if (Array.isArray(value)) return value.map(decode);
  if (value && typeof value === "object") {
    const keys = Object.keys(value);
    if (keys.length === 1 && keys[0] === MARK && typeof value[MARK] === "string") return Buffer.from(value[MARK], "base64");
    const out: Record<string, any> = {};
    keys.forEach(k => { out[k] = decode(value[k]); });
    return out;
  }
  return value;
};
