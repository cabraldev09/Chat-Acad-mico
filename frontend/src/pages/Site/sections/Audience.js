import React from "react";
import { Building2, GraduationCap, Network, Briefcase } from "lucide-react";

// "Para quem é": who uses the system in a polo and what each one gains. Only what the system does today.
export const AUDIENCE = [
  [Building2, "Mantenedor de polo", "Vê o funil, a meta do semestre e o custo por matrícula do polo sem pedir relatório a ninguém."],
  [Network, "Rede de polos", "Cada polo com a sua fila, a sua meta e as suas contas; a coordenação vê só os seus polos."],
  [Briefcase, "Consultor e comercial", "Recebe o lead com o resumo e a resposta sugerida e envia a proposta e a taxa sem sair da conversa."],
  [GraduationCap, "Tutoria e secretaria", "Ambientação em etapas, aviso de quem está se afastando e boletos conferidos antes de sair."],
];

const Audience = () => (
  <section id="para-quem" className="lx-sec" aria-labelledby="aud-title">
    <div className="st-wrap">
      <header className="lx-head sl-rv">
        <p className="lx-eyebrow">Para quem é</p>
        <h2 className="lx-h2" id="aud-title">Cada pessoa do polo com o que precisa</h2>
      </header>
      <ul className="lx-aud">
        {AUDIENCE.map(([Icon, who, gain]) => (
          <li key={who} className="lx-card sl-rv">
            <span className="lx-ic" aria-hidden="true"><Icon size={20} /></span>
            <h3>{who}</h3>
            <p>{gain}</p>
          </li>
        ))}
      </ul>
    </div>
  </section>
);

export default Audience;
