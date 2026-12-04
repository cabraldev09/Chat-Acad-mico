import React from "react";
import logoWhite from "../../assets/logo-cruzeiro.svg";
import logoColor from "../../assets/logo-cruzeiro-color.svg";
import { companyLogoUrl, useCompany } from "../../context/Company/CompanyContext";
import { ProductLogo } from "../ProductMark";

// The logo of the company of this installation (Configurações → Empresa).
//   logo "builtin": the files shipped with the system, as the installation that existed before always showed them
//     tone="color": navy text + blue star (light surfaces); tone="white": the white-text file turned into a white silhouette
//   logo "custom": the image the administrator uploaded (on dark surfaces, the same white silhouette)
//   no logo: the name of the company, in text (a new installation shows no brand of another client)
//   no name either (never configured): the logo of the product, Ingressa
const mark = {
  userSelect: "none",
  WebkitUserDrag: "none",
  pointerEvents: "none",
  alignSelf: "flex-start",
};

// silhouette={false}: the white file as it is (the academic report always showed it so), with no white silhouette over it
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
  if (!company.name) return <ProductLogo className={className} height={height} tone={tone} style={style} />;
  return (
    <span
      className={className}
      style={{ ...mark, display: "inline-flex", alignItems: "center", height, fontWeight: 750, fontSize: Math.max(14, Math.round(height * 0.42)), letterSpacing: "-0.01em", lineHeight: 1.1, color: tone === "white" ? "#fff" : "var(--company-brand, #0b4279)", whiteSpace: "nowrap", ...style }}
    >
      {company.name}
    </span>
  );
};

export default BrandLogo;
