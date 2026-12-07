import path from "path";

import { companyLogoBytes } from "../../helpers/Company";

// The logo of the company (Configurações → Empresa) that heads every e-mail. It travels inside the message (an inline attachment the HTML
// points to by its "cid"), so it shows even where the mail app blocks images from the web, and it is not a separate file for the person to
// open. No logo (or one the mail apps do not all show): the name of the company, written in the place of the image (its alt text).
export const LOGO_CID = "logo-empresa";
export const LOGO_FILE = path.join(__dirname, "..", "..", "..", "assets", "mail", "logo.png");

export const logoBytes = (): Buffer | null => companyLogoBytes()?.bytes || null;
const logoType = (): string => companyLogoBytes()?.type || "image/png";

// the attachment to send along when the message uses the logo (nothing when the file is missing: the alt text stays)
// `own`: the logo of the university the e-mail is about, in place of the company's (MailServices/Brand)
export const logoAttachments = (html: string, own?: { bytes: Buffer; type: string } | null) => {
  if (!html.includes(`cid:${LOGO_CID}`)) return [];
  const content = own ? own.bytes : logoBytes();
  const type = own ? own.type : logoType();
  return content ? [{ filename: type === "image/jpeg" ? "logo.jpg" : "logo.png", content, cid: LOGO_CID, contentType: type, contentDisposition: "inline" as const }] : [];
};

// for showing the message on a screen (the preview), where a "cid" does not exist: the same image as data
export const inlineLogoForScreen = (html: string): string => {
  const content = logoBytes();
  return content ? html.split(`cid:${LOGO_CID}`).join(`data:${logoType()};base64,${content.toString("base64")}`) : html;
};
