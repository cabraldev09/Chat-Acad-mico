import React from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight } from "lucide-react";

// Aviso do topo do "Comece aqui" e da Prontidão: polos sem o código do SIAA. O servidor só manda a contagem ao administrador e com a área
// de boletos ligada; sem pendência, nada aparece.
const SiaaCodesNotice = ({ missing }) => {
  if (!missing) return null;
  return (
    <div role="status" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", border: "1px solid var(--line-strong)", borderRadius: 12, background: "var(--surface)", padding: "12px 14px", minWidth: 0 }}>
      <AlertTriangle size={18} style={{ flex: "none", color: "var(--ink-warn)" }} />
      <div style={{ flex: "1 1 220px", minWidth: 0 }}>
        <div style={{ fontWeight: 600, fontSize: 14 }}>Falta o código SIAA de {missing} {missing === 1 ? "polo" : "polos"}</div>
        <div style={{ fontSize: 13, color: "var(--text-2)" }}>Sem o código, a relação de alunos do SIAA desse polo não pode ser importada em Boletos.</div>
      </div>
      <Link to="/configuracoes?secao=boletos" style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 44, fontSize: 13, fontWeight: 600, color: "var(--accent)", textDecoration: "none", whiteSpace: "nowrap" }}>
        Informar os códigos <ArrowRight size={14} />
      </Link>
    </div>
  );
};

export default SiaaCodesNotice;
