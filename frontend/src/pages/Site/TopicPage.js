import React, { useEffect } from "react";
import { Redirect, useParams } from "react-router-dom";

import SiteShell, { StickyCta, useMeta } from "./Shell";
import css from "./site.css.js";
import { contactHref } from "./config";
import { TOPIC_META } from "./meta";
import { Progress, Sky, reduced, spot, useReveal } from "./motion";
import { TOPICS, topicOf } from "./topics";
import { countVisit } from "./track";
import { CompareTable, PlanCards } from "./sections/Pricing";
import Closing from "./sections/Closing";
import { BrandRow } from "./sections/Integrations";

// The page of one subject (/site/captacao, /site/whatsapp...) and the page of the plans (/site/planos). They open from the "Recursos"
// panel and the links of the home page with the page transition (motion.js). Same frame, colors and motion as the home page.

const Page = ({ meta, children }) => {
  useMeta(meta.title, meta.description);
  useReveal();
  useEffect(() => { countVisit(); }, []);
  return (
    <SiteShell>
      <style>{css}</style>
      <Progress />
      <main className={`sl sl-page ${reduced() ? "sl-still" : ""}`}>{children}</main>
      <StickyCta />
    </SiteShell>
  );
};

const Faq = ({ items }) => (
  <div className="sl-tp-faq">
    {items.map(([q, a], i) => (
      <details key={q} open={i === 0}>
        <summary>{q}<span className="i" aria-hidden="true" /></summary>
        <p>{a}</p>
      </details>
    ))}
  </div>
);

// a window of the system around the picture of the subject; a subject with no real screen gets a drawn list of its parts, marked as example
const Frame = ({ t }) => (
  <div className="sl-tp-art" aria-hidden="true">
    <div className="sl-tp-bar"><i /><i /><i /><span>{t.title}</span></div>
    {t.shot ? <img src={t.shot} alt="" width="1600" height="1000" /> : (
      <div className="sl-tp-draw">
        {t.items.map(([Icon, title, , tags]) => (
          <div key={title} className="row"><span><Icon size={18} /></span><b>{title}</b><em>{tags[0]}</em></div>
        ))}
        <small>Exemplo ilustrativo</small>
      </div>
    )}
  </div>
);

const TopicPage = ({ t }) => {
  const others = TOPICS.filter((x) => x.slug !== t.slug);
  return (
    <Page meta={TOPIC_META[t.slug]}>
      <section className="sl-tp-hero dk" aria-labelledby="tp-title" onMouseMove={spot}>
        <Sky />
        <div className="st-wrap sl-tp-hero-in">
          <a href="/site#recursos" className="sl-tp-chip"><t.Icon size={16} aria-hidden="true" />{t.title}</a>
          <h1 id="tp-title">{t.h1}</h1>
          <p>{t.sub}</p>
          {t.brands ? <BrandRow ids={t.brands} label={`Plataformas de ${t.title}`} /> : null}
          <div className="sl-tp-cta">
            <a href={contactHref(`Quero ver ${t.title} na demonstração`)} className="st-btn p lg">Solicitar demonstração</a>
            <a href="/site/planos" className="st-btn o lg">Ver os planos</a>
          </div>
          <Frame t={t} />
        </div>
      </section>

      <section className="sl-tp-sec" aria-labelledby="tp-feat">
        <div className="st-wrap sl-tp-feat-in">
          <div className="sl-tp-stick">
            <h2 className="sl-tp-h2" id="tp-feat">O que o seu polo ganha</h2>
            <p>{t.line}</p>
          </div>
          <div className="sl-tp-feat">
            {t.items.map(([Icon, title, text, tags]) => (
              <article key={title} className="sl-rv">
                <h3><Icon size={22} aria-hidden="true" />{title}</h3>
                <p>{text}</p>
                <ul>{tags.map((x) => <li key={x}>{x}</li>)}</ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      {t.more ? (
        <section className="sl-tp-sec" aria-labelledby="tp-shots">
          <div className="st-wrap">
            <h2 className="sl-tp-h2 c" id="tp-shots">Veja as telas</h2>
            <div className={`sl-tp-shots n${t.more.length}`}>
              {t.more.map(([src, caption]) => (
                <figure key={caption} className="sl-rv">
                  <div className="sl-tp-win">
                    <div className="sl-tp-bar" aria-hidden="true"><i /><i /><i /></div>
                    <img src={src} alt={`${caption}, com dados de exemplo`} loading="lazy" width="1600" height="1000" />
                  </div>
                  <figcaption>{caption}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <section className="sl-tp-sec soft" aria-labelledby="tp-how">
        <div className="st-wrap">
          <h2 className="sl-tp-h2 c" id="tp-how">Como funciona</h2>
          <ol className="sl-tp-steps">
            {t.steps.map(([title, text], i) => (
              <li key={title} className="sl-rv"><span className="n" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span><h3>{title}</h3><p>{text}</p></li>
            ))}
          </ol>
        </div>
      </section>

      <section className="sl-tp-sec" aria-labelledby="tp-faq">
        <div className="st-wrap sl-tp-faq-in">
          <div>
            <h2 className="sl-tp-h2" id="tp-faq">Perguntas sobre {t.title.toLowerCase()}</h2>
            <p className="sl-tp-faq-more">As outras estão nas <a href="/site#perguntas">dúvidas frequentes</a>.</p>
          </div>
          <Faq items={t.faq} />
        </div>
      </section>

      <Closing />

      <nav className="sl-tp-sec sl-tp-next" aria-labelledby="tp-more">
        <div className="st-wrap">
          <h2 className="sl-tp-more-h" id="tp-more">Veja também</h2>
          <ul className="sl-tp-more">
            {others.map((x) => (
              <li key={x.slug}><a href={`/site/${x.slug}`}><x.Icon size={18} aria-hidden="true" />{x.title}</a></li>
            ))}
          </ul>
        </div>
      </nav>
    </Page>
  );
};

export const TopicRoute = ({ tema: given }) => {
  const params = useParams();
  const tema = given || params.tema;
  const t = topicOf(tema);
  return t ? <TopicPage key={t.slug} t={t} /> : <Redirect to="/site" />;
};

// what the setup covers: the steps of docs/IMPLANTACAO.md, done with the polo
export const SETUP = [
  "A chave de IA e os agentes: o comercial, que atende os leads, e o copiloto do consultor.",
  "Os números de WhatsApp, o oficial da Meta e os por QR Code, e os outros canais em Conexões.",
  "Os polos, as filas e o funil de matrículas.",
  "Os cursos, as grades e os modelos de proposta.",
  "Os usuários da equipe, cada um com o seu perfil.",
  "O primeiro dia da equipe e um teste de campanha antes de disparar para leads.",
];

export const PLAN_FAQ = [
  ["A taxa da Meta está no valor do plano?", "Não. A taxa por conversa da API oficial do WhatsApp é cobrada pela Meta e repassada à parte."],
  ["O que a implantação inclui?", "A configuração do sistema com os seus cursos, polos, equipe e canais, paga uma vez."],
  ["Posso mudar de plano depois?", "Pode. O plano muda quando a sua operação cresce, sem perder conversas, leads ou configurações."],
  ["Como é cobrada a taxa de matrícula?", "As condições da taxa de matrícula são combinadas em contrato. Taxa que o aluno não pagou não gera cobrança."],
  ["Consigo trazer os meus contatos?", "Consegue. Os contatos entram por planilha na tela de Contatos, e as listas de campanha são montadas a partir deles."],
  ["E se o número for bloqueado?", "Para campanhas, use o número oficial da Meta. O número por QR Code é uma conexão não oficial: ele ganha ritmo aos poucos, tem limite diário de envios automáticos e a gestão recebe aviso perto do limite."],
  ["Como ficam os dados e a LGPD?", "Cada perfil vê só o que precisa, as chaves dos canais ficam criptografadas e a exclusão dos dados pode ser pedida a qualquer momento. Veja a Política de Privacidade."],
  ["O que fica no contrato?", "O plano, a implantação e as condições da taxa sobre a matrícula paga. O plano muda quando a operação cresce, sem perder conversas nem configurações."],
  ["Como peço ajuda depois da implantação?", "O botão Ajuda, dentro do sistema, mostra a dica da tela aberta e o contato do suporte."],
];

export const PlansPage = () => (
  <Page meta={TOPIC_META.planos}>
    <section className="sl-tp-hero plans dk" aria-labelledby="pl-title" onMouseMove={spot}>
      <Sky />
      <div className="st-wrap sl-tp-hero-in">
        <h1 id="pl-title">Planos e valores</h1>
        <p>Todos os planos têm a caixa de entrada, a assistente de IA, o CRM de matrículas e a proposta de bolsa. O que muda é o tamanho da equipe, os polos, os números e os módulos.</p>
      </div>
    </section>
    <section className="sl-prs sl-tp-plans" aria-label="Planos">
      <div className="st-wrap"><PlanCards /></div>
    </section>
    <section className="sl-tp-sec soft" aria-labelledby="pl-cmp">
      <div className="st-wrap">
        <h2 className="sl-tp-h2 c" id="pl-cmp">Compare cada recurso antes de escolher</h2>
        <p className="sl-tp-lead">Os limites e os módulos de cada plano, lado a lado.</p>
        <CompareTable />
      </div>
    </section>
    <section className="sl-tp-sec" aria-labelledby="pl-setup">
      <div className="st-wrap sl-tp-faq-in">
        <div>
          <h2 className="sl-tp-h2" id="pl-setup">O que está incluso na implantação</h2>
          <p className="sl-tp-faq-more">Paga uma vez, no valor de cada plano. Feita com você, na ordem em que a equipe começa a usar.</p>
        </div>
        <ol className="sl-tp-setup">{SETUP.map((x) => <li key={x}>{x}</li>)}</ol>
      </div>
    </section>
    <section className="sl-tp-sec" aria-labelledby="pl-faq">
      <div className="st-wrap sl-tp-faq-in">
        <h2 className="sl-tp-h2" id="pl-faq">Dúvidas sobre os planos</h2>
        <Faq items={PLAN_FAQ} />
      </div>
    </section>
    <Closing />
  </Page>
);
