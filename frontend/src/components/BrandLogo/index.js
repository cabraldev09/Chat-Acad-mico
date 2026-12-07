import React from "react";
import logoWhite from "../../assets/logo-cruzeiro.svg";
import logoColor from "../../assets/logo-cruzeiro-color.svg";
import IngressaLogo from "../IngressaLogo";
import { companyLogoUrl, useCompany } from "../../context/Company/CompanyContext";

// The logo of the company of this installation (Configurações → Empresa).
//   logo "builtin": the files shipped with the system, as the installation that existed before always showed them
//     tone="color": navy text + blue star (light surfaces); tone="white": the white-text file turned into a white silhouette
//   logo "custom": the image the administrator uploaded (on dark surfaces, the same white silhouette)
//   no logo: the name of the company, in text (a new installation shows no brand of another client); with no name of its own either, the logo of the platform (Ingressa)
const mark = {
  userSelect: "none",
  WebkitUserDrag: "none",
  pointerEvents: "none",
  alignSelf: "flex-start",
};

// silhouette={false}: the white file as it is (the academic report always showed it so), with no white silhouette over it
// the installation has no logo of its own and no name of its own (nothing set, the name of the product, or Ingressa itself): the brand of the platform, Ingressa, takes over
export const usesPlatformBrand = (company) => !!company && company.logo !== "builtin" && company.logo !== "custom" && (!company.name || company.name === "Chat Acadêmico" || company.name === "Plataforma Ingressa" || company.name === "Ingressa");

const BrandLogo = ({ height = 40, tone = "color", silhouette = true, style, className }) => {
  const { company } = useCompany();
  if (company.logo === "builtin" || company.logo === "custom") {
    const src = company.logo === "builtin" ? (tone === "white" ? logoWhite : logoColor) : companyLogoUrl(company);
    return (
      <img
        className={className}
        src={src}
        alt={company.name || "Logo"}
        // a logo is a mark, not a picture to grab: no drag ghost, no selection
        draggable={false}
        onDragStart={(e) => e.preventDefault()}
        style={{ ...mark, height, width: "auto", maxWidth: "100%", filter: tone === "white" && silhouette ? "brightness(0) invert(1)" : undefined, ...style }}
      />
    );
  }
  if (usesPlatformBrand(company)) return <IngressaLogo className={className} tone={tone} height={height} style={{ ...mark, ...style }} />;
  return (
    <span
      className={className}
      style={{ ...mark, display: "inline-flex", alignItems: "center", height, fontWeight: 750, fontSize: Math.max(14, Math.round(height * 0.42)), letterSpacing: "-0.01em", lineHeight: 1.1, color: tone === "white" ? "#fff" : "var(--company-brand, #0b4279)", whiteSpace: "nowrap", ...style }}
    >
      {company.name || "Plataforma Ingressa"}
    </span>
  );
};

// the student portal and the affiliate portal: the logo of the person's university when the server sends one (`brand` of /portal/me and
// of the affiliate portal: another university of the group, with a logo); otherwise the brand of the company, as always
export const PortalLogo = ({ brand, height = 40, style, className, ...rest }) => {
  if (brand && brand.logo) {
    return (
      <img
        className={className}
        src={brand.logo}
        alt={brand.name || "Logo"}
        draggable={false}
        onDragStart={(e) => e.preventDefault()}
        style={{ ...mark, height, width: "auto", maxWidth: "100%", ...style }}
      />
    );
  }
  return <BrandLogo height={height} style={style} className={className} {...rest} />;
};

export default BrandLogo;
