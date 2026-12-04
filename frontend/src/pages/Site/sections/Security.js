import React from "react";
import { Link } from "react-router-dom";
import { Lock, ShieldCheck, Users } from "lucide-react";

import { spot } from "../motion";

const ITEMS = [
  [ShieldCheck, "Integrações oficiais", "WhatsApp Business pela Cloud API e Instagram e Messenger pelas APIs da Meta, com as permissões que você autoriza."],
  [Users, "Controle de acesso", "Perfis de administrador, coordenação, consultor e tutor. Cada pessoa vê só o que precisa, e as chaves dos canais ficam criptografadas."],
  [Lock, "Uso limitado ao atendimento", "Histórico de alterações da assistente com restauração e exclusão de dados a pedido."],
];

const Security = () => (
  <section id="seguranca" className="sl-sec">
    <div className="sl-wrap">
      <div className="sl-rv sl-center"><span className="sl-eb">Segurança e privacidade</span><h2 className="sl-h2">Seus dados, suas regras, desde o primeiro dia</h2></div>
      <div className="sl-mods sl-mods-3">
        {ITEMS.map(([Icon, t, d]) => (
          <article key={t} className="sl-mod sl-glow sl-rv" onMouseMove={spot}>
            <span className="sl-mod-i"><Icon size={26} /></span>
            <h3>{t}</h3>
            <p>{d}</p>
          </article>
        ))}
      </div>
      <p className="sl-center sl-legal"><Link to="/privacidade">Política de Privacidade</Link> · <Link to="/termos">Termos de Uso</Link> · <Link to="/exclusao-de-dados">Exclusão de dados</Link></p>
    </div>
  </section>
);

export default Security;
