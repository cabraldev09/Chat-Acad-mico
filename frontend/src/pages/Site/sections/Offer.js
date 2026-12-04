import React from "react";

import { contactHref } from "../config";
import { useInView } from "../motion";

// The hiring box: no price on the page (it depends on the size of the operation). A light runs around the border while it is on screen.

const Offer = () => {
  const [ref, on] = useInView(0.2);
  return (
    <section id="contratacao" className="sl-sec" style={{ paddingTop: 0 }}>
      <div className="sl-wrap">
        {/* the reveal class lives on the wrapper: React rewrites the class of the box when `on` changes */}
        <div className="sl-rv">
          <div className={`sl-price sl-run ${on ? "on" : ""}`} ref={ref}>
            <div style={{ position: "relative" }}>
              <span className="sl-eb" style={{ color: "#5eead4" }}>Contratação</span>
              <h2 className="sl-h2" style={{ color: "#fff" }}>Um valor pensado para o tamanho da sua operação</h2>
              <ul>
                <li>Todos os recursos em qualquer tamanho de equipe</li>
                <li>O valor depende do número de atendentes e de canais</li>
                <li>Demonstração com os cursos e os polos da sua instituição</li>
                <li>Você vê funcionando antes de decidir</li>
              </ul>
            </div>
            <div className="sl-pbox">
              <b className="sl-pbox-t">Peça sua demonstração</b>
              <p>Conte quantos atendentes e quais canais você usa e enviamos uma proposta.</p>
              <a href={contactHref()} className="st-btn p sl-shine" style={{ width: "100%" }}>Solicitar demonstração</a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Offer;
