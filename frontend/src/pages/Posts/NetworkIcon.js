import React from "react";

import { FacebookBrand, InstagramBrand, TiktokBrand } from "../../icons/brands";
import { networkOf } from "./calendar";

// o símbolo de cada rede (as cores das próprias marcas; o do TikTok segue a cor do texto, para aparecer nos dois temas)
const GLYPH = { instagram: InstagramBrand, facebook: FacebookBrand, tiktok: TiktokBrand };

const NetworkIcon = ({ network, size = 16, title }) => {
  const Glyph = GLYPH[network];
  if (!Glyph) return null;
  return (
    <span role="img" aria-label={title || networkOf(network).short} title={title || networkOf(network).short} style={{ display: "inline-flex", flex: "none", lineHeight: 0 }}>
      <Glyph size={size} />
    </span>
  );
};

export default NetworkIcon;
