import React from "react";

import { Arrow } from "../Shell";
import { useInView } from "../motion";

// The hiring card: no price on the page (it depends on the size of the operation). It looks like the highlighted plan of a price table, and a
// light runs around its border while it is on screen.

const Offer = () => {
  const [ref, on] = useInView(0.2);
  return (
    <section id="contratacao" className="sl-offer">
      <div className="st-wrap">
        {/* the reveal class lives on the wrapper: React rewrites the class of the card when `on` changes */}
        <div className="sl-rv">
          <div className={`sl-offer-c sl-spin ${on ? "on" : ""}`} ref={ref}>
            <div className="sl-offer-in">
              <div>
                <span className="sl-plan-badge static">Contratação</span>
                <h2>Um valor pensado para o tamanho da sua operação</h2>
                <ul>
                  <li>Todos os recursos em qualquer tamanho de equipe</li>
                  <li>O valor depende do número de atendentes e de canais</li>
                  <li>Demonstração com os cursos e os polos da sua instituição</li>
                  <li>Você vê funcionando antes de decidir</li>
                </ul>
              </div>
              <div className="sl-offer-box">
                <b>Peça sua demonstração</b>
                <p>Conte quantos atendentes e quais canais você usa e enviamos uma proposta.</p>
                <a href="#demonstracao" className="st-btn p">Preencher o pedido<Arrow /></a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Offer;
