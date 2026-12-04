import React, { useCallback, useEffect, useRef, useState } from "react";

import { reduced, useInView } from "../motion";

// "Na prática": examples of how the assistant talks. The card in the middle shows the assistant typing before the answer; the carousel moves by
// itself while on screen and stops under the mouse.

const EXAMPLES = [
  ["Primeiro contato", [["a", "Oi"], ["z", "Olá! Tudo bem? Sou a Estela, assistente virtual. Essa seria a sua primeira graduação ou você já tem alguma faculdade concluída?"]]],
  ["Curso e modalidade", [["a", "Pedagogia é online?"], ["z", "É semipresencial: combina estudos digitais, aulas com professores e uma parte presencial. O calendário de cada turma o consultor confirma com você."]]],
  ["Passando para a equipe", [["a", "Quero me matricular"], ["z", "Perfeito! Vou passar você para um consultor do polo, já com o resumo da nossa conversa."]]],
  ["Já é aluno", [["a", "Já sou aluno, preciso de ajuda com a plataforma"], ["z", "Claro! Vou chamar a tutoria do seu polo para te ajudar."]]],
];

const Carousel = ({ running }) => {
  const ref = useRef(null);
  const [page, setPage] = useState(0);
  const paused = useRef(false);
  const go = useCallback((n) => {
    const el = ref.current;
    if (!el) return;
    const kids = el.children;
    const k = (n + kids.length) % kids.length;
    el.scrollTo({ left: kids[k].offsetLeft - (el.clientWidth - kids[k].clientWidth) / 2, behavior: "smooth" });
    setPage(k);
  }, []);
  useEffect(() => {
    if (reduced() || !running) return undefined;
    const t = setInterval(() => { if (!paused.current) go(page + 1); }, 5200);
    return () => clearInterval(t);
  }, [page, go, running]);
  const nearest = (el) => {
    const c = el.scrollLeft + el.clientWidth / 2;
    let best = 0;
    let d = 1e9;
    [...el.children].forEach((k, i) => { const m = Math.abs(k.offsetLeft + k.clientWidth / 2 - c); if (m < d) { d = m; best = i; } });
    return best;
  };
  return (
    <div style={{ position: "relative" }} onMouseEnter={() => { paused.current = true; }} onMouseLeave={() => { paused.current = false; }}>
      <button type="button" className="sl-ar" style={{ left: 0 }} aria-label="Anterior" onClick={() => go(page - 1)}>‹</button>
      <div className="sl-ctr" ref={ref} onScroll={(e) => { const best = nearest(e.currentTarget); if (best !== page) setPage(best); }}>
        {EXAMPLES.map(([tag, msgs], i) => (
          <div className={`sl-cc ${page === i ? "on" : ""}`} key={tag}>
            <span className="tag">{tag} · exemplo</span>
            {msgs.map(([w, t]) => (
              <React.Fragment key={t}>
                {w === "z" && <div className="b z typing" aria-hidden="true"><i /><i /><i /></div>}
                <div className={`b ${w}`}>{t}</div>
              </React.Fragment>
            ))}
          </div>
        ))}
      </div>
      <button type="button" className="sl-ar" style={{ right: 0 }} aria-label="Próximo" onClick={() => go(page + 1)}>›</button>
      <div className="sl-dotsr">{EXAMPLES.map(([t], i) => <button key={t} type="button" aria-label={`Exemplo ${i + 1}`} className={`sl-dt ${page === i ? "on" : ""}`} onClick={() => go(i)} />)}</div>
    </div>
  );
};

const Practice = () => {
  const [ref, on] = useInView(0.2);
  return (
    <section id="na-pratica" className="sl-car" ref={ref}>
      <div className="sl-wrap">
        <div className="sl-center sl-rv"><span className="sl-eb">Na prática</span><h2 className="sl-h2">Como a assistente conversa</h2><p className="sl-sub">Exemplos ilustrativos de respostas. Cada instituição ajusta o tom, as regras e o que a assistente pode dizer.</p></div>
        <Carousel running={on} />
      </div>
    </section>
  );
};

export default Practice;
