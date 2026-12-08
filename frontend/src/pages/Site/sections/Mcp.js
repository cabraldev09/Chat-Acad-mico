import React from "react";
import { ShieldCheck } from "lucide-react";

import { ClaudeBrand } from "../../../icons/brands";

// "Conecte seu assistente de IA": the MCP server of the API (docs/API-V1.md, "Servidor MCP"). Any MCP client connects with a token that the
// administration creates, with its scopes and polos. The examples are the tools that exist: ver_funil, ver_metas, buscar_lead,
// criar_tarefa, mover_etapa, ler_conversa (pseudonymized). It never enrolls anyone.
export const ASKS = [
  "Quantos leads estão em cada etapa do funil agora?",
  "Como está a meta de cada polo neste semestre?",
  "Crie uma tarefa para amanhã às 10h no lead 1234.",
  "Mova o lead 1234 para a etapa de proposta enviada.",
];

const Mcp = () => (
  <section id="assistente-ia" className="lx-sec" aria-labelledby="mcp-title">
    <div className="st-wrap lx-mcp">
      <div className="sl-rv">
        <p className="lx-eyebrow">Conecte seu assistente de IA</p>
        <h2 className="lx-h2" id="mcp-title">Pergunte ao seu assistente e ele consulta o sistema</h2>
        <p className="lx-sub">Assistentes compatíveis com MCP, como o <span className="lx-inline-brand"><ClaudeBrand size={16} aria-hidden="true" />Claude</span>, se conectam ao sistema com um acesso que a administração cria, com as permissões e os polos escolhidos.</p>
        <p className="lx-mcp-safe"><ShieldCheck size={16} aria-hidden="true" />Nunca matricula ninguém, e as conversas saem sem nome, CPF ou telefone.</p>
      </div>
      <ul className="lx-mcp-asks sl-rv" aria-label="Exemplos de pedidos">
        {ASKS.map((a) => <li key={a}>{a}</li>)}
      </ul>
    </div>
  </section>
);

export default Mcp;
