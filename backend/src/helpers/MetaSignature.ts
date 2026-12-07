import { createHmac, timingSafeEqual } from "crypto";

// The signature of a delivery of the Meta (X-Hub-Signature-256): the HMAC of the raw body with the secret of the app. The app webhook
// (/webhooks/meta) receives from two apps of the Meta panel: the Instagram app (Instagram login) and the Facebook app (Pages login), each
// with its own secret; a delivery is valid when it matches one of them. Compared in constant time.
export const signatureMatches = (raw: Buffer | undefined, header: string, secrets: string[]): boolean => {
  const signature = String(header || "");
  if (!signature) return false;
  return secrets.filter(Boolean).some(secret => {
    const expected = `sha256=${createHmac("sha256", secret).update(raw || Buffer.alloc(0)).digest("hex")}`;
    return signature.length === expected.length && timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  });
};
