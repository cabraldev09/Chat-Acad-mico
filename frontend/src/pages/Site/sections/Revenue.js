import React from "react";
import {
  Coins, EyeOff, Timer, Hourglass, HeartHandshake, Inbox, Moon, Receipt, RefreshCw, Route, ShieldAlert, TrendingDown, TrendingUp, UserX,
} from "lucide-react";

import { Arrow } from "../Shell";
import { contactHref } from "../config";

// For the owner of the polo (mantenedor): where the money is lost today, what the system does about it and what that means for the
// revenue. Every line is a feature that exists (docs: AGENTE-COMERCIAL, IA-E-CONVERSAS, TAREFAS-E-AVISOS, PROPOSTA, BOLETOS, ANALYTICS,
// WHATSAPP-NUMEROS, UNIVERSIDADES). No number, percentage or result is promised.
export const LEAKS = [
  [Moon, "O lead escreve fora do horário e ninguém responde.", "A assistente de IA responde a qualquer hora, só com os cursos cadastrados, e deixa o lead na fila com o resumo da conversa.", "Mais leads atendidos enquanto o interesse ainda está quente."],
  [Hourglass, "O lead fica esquecido depois do primeiro contato.", "Cada lead tem a próxima tarefa com prazo, e quem para de responder recebe as retomadas automáticas.", "Menos lead perdido por falta de retorno."],
  [Timer, "A proposta demora e o lead esfria.", "A proposta de bolsa sai em poucos cliques, dentro da conversa, com a grade do curso.", "O lead decide enquanto ainda está conversando."],
  [Receipt, "A matrícula para na taxa que não foi paga.", "O consultor gera a taxa com Pix na conversa e a tarefa de cobrança fica aberta até o pagamento cair.", "Menos matrícula parada na taxa."],
  [UserX, "O aluno some e o polo só percebe na rematrícula.", "Nota de risco de evasão por aluno, aviso ao tutor de quem ficou sem falar e NPS baixo virando tarefa.", "Mais alunos pagando a mensalidade até o fim do curso."],
  [ShieldAlert, "O número do consultor é bloqueado no meio da campanha.", "Campanhas pelo número oficial da Meta e, no QR Code, aquecimento e limite diário de envios automáticos.", "O canal que traz as matrículas continua no ar."],
  [Route, "Cada consultor atende de um jeito.", "O processo guiado mostra o próximo passo, e a IA lê as conversas e sugere o treinamento de cada pessoa.", "Mais conversão com a mesma equipe."],
  [EyeOff, "A gestão decide no escuro.", "Painel com o funil, a meta e o ritmo de cada polo e o desempenho de cada consultor.", "O dono vê onde agir antes do fim do semestre."],
  [Coins, "Ninguém sabe quanto custa cada matrícula.", "O gasto com anúncios, com as mensagens da Meta e com a IA dividido pelas matrículas confirmadas.", "Dinheiro de anúncio vai para o que traz matrícula."],
];

// the levers of the revenue of a polo, each one tied to what the system does
export const LEVERS = [
  [TrendingUp, Inbox, "Mais leads atendidos", "IA a qualquer hora e fila comum para a equipe."],
  [TrendingUp, Route, "Mais conversão", "Próximo passo, resposta sugerida e proposta na conversa."],
  [TrendingDown, Receipt, "Menos taxa em aberto", "Taxa com Pix e cobrança acompanhada até o pagamento."],
  [TrendingDown, HeartHandshake, "Menos evasão", "Risco de evasão, aviso ao tutor e NPS que vira ação."],
  [TrendingUp, RefreshCw, "Mais rematrícula", "Campanha para quem precisa renovar, dentro do prazo."],
  [TrendingDown, Coins, "Custo menor por matrícula", "Gasto de anúncio, Meta e IA comparado às matrículas."],
];

const Revenue = () => (
  <section id="faturamento" className="lx-sec lx-soft" aria-labelledby="rev-title">
    <div className="st-wrap">
      <header className="lx-head sl-rv">
        <p className="lx-eyebrow">Para o mantenedor do polo</p>
        <h2 className="lx-h2" id="rev-title">Onde o polo perde dinheiro hoje e como o sistema resolve</h2>
      </header>
      <div className="lx-leak-head" aria-hidden="true"><span>Onde o polo perde</span><span>O que o sistema faz</span><span>Efeito no faturamento</span></div>
      <ul className="lx-leaks">
        {LEAKS.map(([Icon, pain, fix, effect]) => (
          <li key={pain} className="lx-leak sl-rv">
            <div className="lx-leak-pain"><span className="lx-ic sm" aria-hidden="true"><Icon size={16} /></span><h3>{pain}</h3></div>
            <p className="lx-leak-fix"><span className="lx-leak-k">O que o sistema faz: </span>{fix}</p>
            <p className="lx-leak-eff"><span className="lx-leak-k">Efeito: </span>{effect}</p>
          </li>
        ))}
      </ul>

      <div className="lx-levers sl-rv" aria-labelledby="lev-title">
        <h3 className="lx-levers-h" id="lev-title">Como o sistema aumenta o faturamento do polo</h3>
        <ul>
          {LEVERS.map(([Dir, Icon, title, text]) => (
            <li key={title}>
              <span className="lx-lever-ic" aria-hidden="true"><Icon size={18} /><Dir size={14} className="dir" /></span>
              <b>{title}</b>
              <span>{text}</span>
            </li>
          ))}
        </ul>
        <div className="lx-levers-cta">
          <a href="#simulador" className="lx-btn ghost">Simular com os números do seu polo</a>
          <a href={contactHref("Quero ver onde o meu polo perde matrículas")} className="lx-btn primary">Solicitar demonstração<Arrow /></a>
        </div>
      </div>
    </div>
  </section>
);

export default Revenue;
