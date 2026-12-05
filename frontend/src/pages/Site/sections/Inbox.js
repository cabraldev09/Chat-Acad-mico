import React from "react";
import { Sparkles, Users } from "lucide-react";

import { WhatsAppBrand, InstagramBrand } from "../../../icons/brands";
import { spot } from "../motion";

// "A caixa única": three small cards (several numbers, one number with several attendants, Instagram together) and, below, a drawn screen of
// the inbox with the assistant's reading of the conversation. Illustrative example: invented names, no real person, number or result.

const Q = [["Vendas", 3], ["Recepção", 2], ["Pós-venda", 1]];
const CHATS = [
  ["Lívia S.", "Pode ser! Amanhã às 10h então", "10:42", "wa", "Quente"],
  ["Carlos M.", "Áudio (0:31)", "10:37", "wa"],
  ["@ana.reformas", "Vocês atendem em Santos?", "10:30", "ig"],
  ["Juliana P.", "Meu sócio vai entrar na conversa", "10:12", "wa", "Quente"],
  ["Paulo T.", "Recebi a proposta, obrigado", "09:58", "wa"],
];
const initials = (n) => n.replace("@", "").split(/[ .]/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join("");

const Inbox = () => (
  <section id="caixa" className="sl-inb">
    <div className="st-wrap">
      <div className="sl-rv sl-head">
        <span className="sl-pill dark">Atendimento no WhatsApp e no Instagram</span>
        <h2 className="sl-h2">O atendimento do polo inteiro numa caixa só, <em className="sl-serif">com a IA apontando o próximo passo</em></h2>
        <p className="sl-sub">Sua equipe atende todos os números e o Instagram no mesmo lugar, e cada conversa já vira lead no funil. A assistente resume a conversa e sugere o que fazer em seguida.</p>
      </div>
      <div className="sl-inb-3">
        <article className="sl-mini sl-rv" onMouseMove={spot}>
          <header><span className="ic wa"><WhatsAppBrand size={22} /></span><h3>Vários números, uma caixa só</h3></header>
          <p>Cada consultor conecta o seu WhatsApp e todas as conversas do polo aparecem no mesmo lugar.</p>
          <div className="box" aria-hidden="true">{Q.map(([n, c]) => <span key={n} className="chip"><WhatsAppBrand size={16} />{n}<b>{c}</b></span>)}</div>
        </article>
        <article className="sl-mini sl-rv" onMouseMove={spot}>
          <header><span className="ic"><Users size={22} /></span><h3>Um número, vários atendentes</h3></header>
          <p>Fila, distribuição e transferência no mesmo número, e você vê quem está com cada aluno.</p>
          <div className="box" aria-hidden="true">
            <span className="avs">{["CA", "RA", "MB", "JL"].map((a) => <i key={a}>{a}</i>)}</span>
            <span className="chip">Carla transferiu para Rafael</span>
          </div>
        </article>
        <article className="sl-mini sl-rv" onMouseMove={spot}>
          <header><span className="ic ig"><InstagramBrand size={22} /></span><h3>Instagram Direct junto</h3></header>
          <p>O Direct cai na mesma caixa do WhatsApp. Ninguém esquece de responder.</p>
          <div className="box row" aria-hidden="true"><i className="av">AR</i><span><b>@ana.reformas</b><br />Vocês atendem em Santos?</span></div>
        </article>
      </div>
      <div className="sl-inb-app sl-rv" aria-hidden="true">
        <div className="l">
          <b>Conversas</b>
          {CHATS.map(([n, t, h, ch, tag]) => (
            <div key={n} className={`row ${tag ? "hot" : ""}`}>
              <i className="av">{initials(n)}<em className={ch}>{ch === "ig" ? <InstagramBrand size={10} /> : <WhatsAppBrand size={10} />}</em></i>
              <span><b>{n}{tag && <u>{tag}</u>}</b>{t}</span><small>{h}</small>
            </div>
          ))}
        </div>
        <div className="m">
          <div className="top"><i className="av">LS</i><span><b>Lívia S.</b>WhatsApp · Vendas</span></div>
          <p className="in">Oi! Vi o anúncio de Pedagogia. Dá para começar neste semestre?</p>
          <p className="aud">Áudio transcrito pela IA: "Moro perto do polo e queria fazer a primeira graduação."</p>
        </div>
        <div className="r">
          <header><Sparkles size={18} /><b>Leitura da IA</b></header>
          <ul><li>Primeira graduação</li><li>Mora perto do polo</li><li>Pediu horário para visita</li></ul>
          <small>Exemplo ilustrativo. A IA resume a conversa e sugere o próximo passo; quem decide é o consultor.</small>
        </div>
      </div>
    </div>
  </section>
);

export default Inbox;
