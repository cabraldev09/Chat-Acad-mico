import React from "react";

import {
  ClaudeBrand, FacebookBrand, GeminiBrand, InstagramBrand, MessengerBrand, OpenAIBrand, PixBrand, TelegramBrand, TiktokBrand, WhatsAppBrand,
} from "../../../icons/brands";

// The platforms the system really connects to (backend: channels/meta.ts and telegram.ts, whatsapp-web.js, PostServices for Instagram,
// Facebook and TikTok, AiServices for OpenAI, Gemini and Anthropic, PaymentServices/Efi* for Pix). Logos only say that it connects
// (Simple Icons, CC0, in each brand's color); no partnership is implied and the footer says the brands belong to their owners.
export const BRANDS = {
  whatsapp: { name: "WhatsApp", Logo: WhatsAppBrand },
  instagram: { name: "Instagram", Logo: InstagramBrand },
  messenger: { name: "Messenger", Logo: MessengerBrand },
  telegram: { name: "Telegram", Logo: TelegramBrand },
  facebook: { name: "Facebook", Logo: FacebookBrand },
  tiktok: { name: "TikTok", Logo: TiktokBrand },
  openai: { name: "OpenAI", Logo: OpenAIBrand },
  gemini: { name: "Google Gemini", Logo: GeminiBrand },
  claude: { name: "Claude", Logo: ClaudeBrand },
  pix: { name: "Pix", Logo: PixBrand },
};

// one logo with its name; the name is the accessible text, so the glyph itself stays out of the reading
export const BrandChip = ({ id, size = 20 }) => {
  const b = BRANDS[id];
  if (!b) return null;
  return <li className="sl-brand" title={b.name}><b.Logo size={size} aria-hidden="true" /><span>{b.name}</span></li>;
};

export const BrandRow = ({ ids, label, size }) => (
  <ul className="sl-brands" aria-label={label}>
    {ids.map((id) => <BrandChip key={id} id={id} size={size} />)}
  </ul>
);

const GROUPS = [
  ["Conversas na mesma caixa", ["whatsapp", "instagram", "messenger", "telegram"], "WhatsApp oficial da Meta e por QR Code."],
  ["Postagens agendadas", ["instagram", "facebook", "tiktok"], "Feed, carrossel, Reels, Stories e vídeo."],
  ["IA da assistente", ["openai", "gemini", "claude"], "Com a chave da sua conta em cada provedor."],
  ["Cobrança", ["pix"], "Mensalidades do SIAA pelo WhatsApp e taxa de matrícula com Pix pela Efí."],
];

// "Integra com": right under the opening, the platforms grouped by what the polo does with each one
const Integrations = () => (
  <section id="integracoes" className="lx-int" aria-labelledby="int-title">
    <div className="st-wrap">
      <h2 className="lx-int-h" id="int-title">Integra com as plataformas que o polo já usa</h2>
      <div className="lx-int-g">
        {GROUPS.map(([title, ids, note]) => (
          <div key={title} className="lx-int-col">
            <h3>{title}</h3>
            <BrandRow ids={ids} label={title} />
            <p>{note}</p>
          </div>
        ))}
      </div>
    </div>
  </section>
);

export default Integrations;
