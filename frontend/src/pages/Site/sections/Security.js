import React from "react";
import { Link } from "react-router-dom";
import { Lock, ShieldCheck, Users } from "lucide-react";

import MetaLogo from "../../../components/MetaLogo";
import { spot } from "../motion";

const ITEMS = [
  [ShieldCheck, "Integrações oficiais", "WhatsApp Business pela Cloud API e Instagram e Messenger pelas APIs da Meta, com as permissões que você autoriza."],
  [Users, "Controle de acesso", "Perfis de administrador, coordenação, consultor e tutor. Cada pessoa vê só o que precisa, e as chaves dos canais ficam criptografadas."],
  [Lock, "Uso limitado ao atendimento", "Histórico de alterações da assistente com restauração e exclusão de dados a pedido."],
];

const Security = () => (
  <section id="seguranca" className="sl-sec-sec lx-sec lx-soft">
    <div className="st-wrap">
      <header className="lx-head sl-rv">
        <p className="lx-eyebrow">Segurança e LGPD</p>
        <h2 className="lx-h2">Seus dados, suas regras, desde o primeiro dia</h2>
      </header>
      <div className="sl-sec-g">
        {ITEMS.map(([Icon, t, d]) => (
          <article key={t} className="sl-card sl-card-flat sl-rv" onMouseMove={spot}>
            <div className="sl-card-body">
              <span className="sl-card-ic static" aria-hidden="true"><Icon size={24} /></span>
              <h3>{t}</h3>
              <p>{d}</p>
              {t === "Integrações oficiais" && <MetaLogo height={14} style={{ marginTop: 14 }} />}
            </div>
          </article>
        ))}
      </div>
      <p className="sl-legal"><Link to="/privacidade">Política de Privacidade</Link> · <Link to="/termos">Termos de Uso</Link> · <Link to="/exclusao-de-dados">Exclusão de dados</Link></p>
    </div>
  </section>
);

export default Security;
