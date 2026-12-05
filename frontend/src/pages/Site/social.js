import React from "react";
import { siLinkedin } from "simple-icons";
import { InstagramBrand, FacebookBrand } from "../../icons/brands";
import { useCompany } from "../../context/Company/CompanyContext";

// The social networks shown in the footer of the site. The administrator fills the addresses in Configurações → Empresa e marca (company.socialInstagram,
// socialFacebook, socialLinkedin); a VITE_SITE_INSTAGRAM, VITE_SITE_FACEBOOK or VITE_SITE_LINKEDIN variable of the deploy, when set, wins.
// An icon only shows when its address exists and starts with https:// (no dead button). With none filled in, the whole row is hidden.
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

export const socialValues = (company) => ({
  instagram: env("VITE_SITE_INSTAGRAM") || (company && company.socialInstagram) || "",
  facebook: env("VITE_SITE_FACEBOOK") || (company && company.socialFacebook) || "",
  linkedin: env("VITE_SITE_LINKEDIN") || (company && company.socialLinkedin) || "",
});

export const SocialLinks = ({ values }) => {
  const { company } = useCompany();
  const links = socialLinks(values || socialValues(company));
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
