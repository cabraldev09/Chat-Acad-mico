import React from "react";
import { Check } from "lucide-react";

import { Arrow } from "../Shell";
import { contactHref } from "../config";
import { useInView } from "../motion";

// The dark band after the opening: what the virtual assistant does, and on the side a card with one conversation turned into a lead of the
// CRM. The lines of the card come in one after the other while it is on screen, and a light runs around its border. Illustrative example:
// no real person, course price or scholarship.

const DID = ["Consultou os cursos cadastrados", "Respondeu sobre a modalidade do curso", "Perguntou se é a primeira graduação", "Registrou o interesse no CRM"];
const LEAD = ["Lead criado com o curso de interesse", "Etapa: primeiro contato", "Passado ao consultor do polo, com o resumo"];

const Assistant = () => {
  const [ref, on] = useInView(0.25);
  return (
    <section id="assistente" className={`sl-dark sl-loop ${on ? "on" : ""}`} ref={ref}>
      <div className="st-wrap sl-dark-in">
        <div className="sl-rv">
          <span className="sl-eb left light">01 · Atendimento com IA</span>
          <h2 className="sl-dark-h">Uma assistente que atende a qualquer hora e passa a conversa para a equipe</h2>
          <p className="sl-dark-sub">Ela conversa com os futuros alunos no tom da sua instituição, responde só com o que está cadastrado e entrega cada lead pronto para o consultor, dentro do CRM.</p>
          <ul className="sl-dark-list">
            <li><Check size={18} aria-hidden="true" />Fala só dos cursos cadastrados, sem inventar valores, bolsas ou prazos</li>
            <li><Check size={18} aria-hidden="true" />Uma pergunta por vez, no jeito de falar que você ajustar</li>
            <li><Check size={18} aria-hidden="true" />Passa para o consultor do polo com o resumo da conversa</li>
            <li><Check size={18} aria-hidden="true" />Com o consultor, um copiloto mostra o próximo passo e sugere a resposta no jeito dele</li>
          </ul>
          <div className="sl-dark-acts">
            <a href={contactHref()} className="st-btn p lg">Solicitar demonstração</a>
            <a href="#como-funciona" className="st-btn lg sl-btn-line">Ver como funciona<Arrow /></a>
          </div>
        </div>
        <div className="sl-rv">
          <div className="sl-ai sl-spin" aria-hidden="true">
            <div className="sl-ai-in">
              <div className="sl-ai-ask">Oi, quero saber de Pedagogia. Dá para começar neste semestre?</div>
              <span className="sl-ai-who"><i />Assistente virtual</span>
              <ul className="sl-ai-did">
                {DID.map((t, k) => <li key={t} style={{ "--d": `${0.3 + k * 0.45}s` }}><Check size={14} />{t}</li>)}
              </ul>
              <div className="sl-ai-flow">
                <div className="sl-ai-fh"><span>No seu CRM</span><b>Novo lead</b></div>
                {LEAD.map((t, k) => (
                  <React.Fragment key={t}>
                    {k > 0 && <i className="sl-ai-link" />}
                    <div className="sl-ai-step" style={{ "--d": `${2.2 + k * 0.45}s` }}><em>{k + 1}</em>{t}</div>
                  </React.Fragment>
                ))}
                <span className="sl-ai-note"><i />Exemplo ilustrativo</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Assistant;
