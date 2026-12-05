import React from "react";
import { siLinkedin } from "simple-icons";
import { InstagramBrand, FacebookBrand } from "../../icons/brands";

// The social networks of Ingressa shown in the footer of the site. Each address comes from a VITE_SITE_* variable of the deploy
// (Vercel → Settings → Environment Variables: VITE_SITE_INSTAGRAM, VITE_SITE_FACEBOOK, VITE_SITE_LINKEDIN). An icon only shows when its address
// exists and starts with https:// (no dead button). With none filled in, the whole row is hidden.
const env = (name) => String(import.meta.env[name] || (typeof window !== "undefined" && window.ENV && window.ENV[name]) || "").trim();

const LinkedInBrand = ({ size = "1em" }) => (
  <svg role="img" viewBox="0 0 24 24" width={size} height={size} fill={`#${siLinkedin.hex}`}><path d={siLinkedin.path} /></svg>
);

export const NETWORKS = [
  { key: "instagram", name: "Instagram", Icon: InstagramBrand },
  { key: "facebook", name: "Facebook", Icon: FacebookBrand },
  { key: "linkedin", name: "LinkedIn", Icon: LinkedInBrand },
];

const isHttps = (url) => {
  try { return new URL(url).protocol === "https:"; } catch (e) { return false; }
};

// the networks that have a valid address, in the order above
export const socialLinks = (values) => NETWORKS.filter((n) => isHttps(values && values[n.key])).map((n) => ({ ...n, href: values[n.key] }));

export const SOCIAL = {
  instagram: env("VITE_SITE_INSTAGRAM"),
  facebook: env("VITE_SITE_FACEBOOK"),
  linkedin: env("VITE_SITE_LINKEDIN"),
};

export const SocialLinks = ({ values = SOCIAL }) => {
  const links = socialLinks(values);
  if (!links.length) return null;
  return (
    <ul className="st-social" aria-label="Redes sociais da Ingressa">
      {links.map(({ key, name, Icon, href }) => (
        <li key={key}>
          <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`${name} da Ingressa`} title={name}><Icon size={20} /></a>
        </li>
      ))}
    </ul>
  );
};
