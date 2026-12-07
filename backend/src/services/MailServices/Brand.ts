// The brand of the university an e-mail is about (its lead, or the conversation being worked on). Every e-mail is built on one layout with the
// brand of the company (Templates.ts); when the person belongs to another university of the group, the same message goes out with that
// university's color, name and footer, and its logo in the header. Pure: no database, no files (the tests read it as it is).
export interface MailBrand { name: string; color: string; footer: string }

const HEX = /^#[0-9a-f]{6}$/i;
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const escRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// the html of the company turned into the html of the university: the color (every place it was used), the name the logo stands for (its
// alt text) and the footer line. A brand piece that is missing or invalid keeps the company's.
export const rebrandHtml = (html: string, from: MailBrand, to: Partial<MailBrand>): string => {
  let out = html;
  if (to.color && HEX.test(to.color) && HEX.test(from.color) && to.color.toLowerCase() !== from.color.toLowerCase()) {
    out = out.replace(new RegExp(escRe(from.color), "gi"), to.color);
  }
  if (to.name && to.name !== from.name) out = out.split(`alt="${esc(from.name)}"`).join(`alt="${esc(to.name)}"`);
  if (to.footer && to.footer !== from.footer) out = out.split(`${esc(from.footer)} · ©`).join(`${esc(to.footer)} · ©`);
  return out;
};

// the plain text version: only the footer and the name of the company (there is no color in text)
export const rebrandText = (text: string, from: MailBrand, to: Partial<MailBrand>): string => {
  let out = text;
  if (to.footer && to.footer !== from.footer) out = out.split(from.footer).join(to.footer);
  return out;
};

// only an image every mail app shows can go in the header
export const mailLogoType = (file: string | null | undefined): "image/png" | "image/jpeg" | null => {
  const ext = String(file || "").split(".").pop()!.toLowerCase();
  return ext === "png" ? "image/png" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : null;
};
