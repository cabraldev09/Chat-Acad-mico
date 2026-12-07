import React from "react";
import { NavLink, Redirect, Route, Switch, useHistory } from "react-router-dom";

import MainContainer from "../../components/MainContainer";
import { useCompany } from "../../context/Company/CompanyContext";
import useResellerOwner from "../../hooks/useResellerOwner";
import ResellerBilling, { LateNotice } from "../SettingsHub/ResellerBilling";
import { NewClientForm } from "../SettingsHub/Reseller";
import ClientDetail from "./ClientDetail";
import Clients from "./Clients";

// T16 (chave ui_v2_revenda): a área própria do dono da revenda. Desligada, o endereço volta ao grupo de sempre em Configurações. As seções que
// ainda não ganharam tela nova (Novo cliente, Cobrança, Avisos) usam os blocos de hoje, para nada faltar com a chave ligada.
const SECTIONS = [["/revenda/clientes", "Clientes"], ["/revenda/novo", "Novo cliente"], ["/revenda/cobranca", "Cobrança"], ["/revenda/avisos", "Avisos"]];

const NewClient = () => {
  const history = useHistory();
  return <NewClientForm onCreated={() => history.push("/revenda/clientes")} />;
};

const Revenda = () => {
  const { v2, owner } = useResellerOwner();
  const { loaded } = useCompany();
  // a empresa ainda não chegou: não decide pela chave desligada antes da hora
  if (!v2) return loaded === false ? null : <Redirect to="/configuracoes?secao=revenda" />;
  return (
    <MainContainer>
      <div className="rv v2-screen" data-testid="revenda">
        <h1 className="rv-area">Revenda</h1>
        {owner === null ? <p className="rv-note" role="status">Carregando…</p> : !owner ? (
          <p className="rv-note">Este painel é só do dono da revenda.</p>
        ) : (
          <div className="rv-frame">
            <nav className="rv-nav" aria-label="Revenda">
              {SECTIONS.map(([to, label]) => <NavLink key={to} to={to} className="rv-nav__item" activeClassName="is-on">{label}</NavLink>)}
            </nav>
            <div className="rv-body">
              <Switch>
                <Route exact path="/revenda/clientes" component={Clients} />
                <Route exact path="/revenda/clientes/:cliente" component={ClientDetail} />
                <Route exact path="/revenda/novo" component={NewClient} />
                <Route exact path="/revenda/cobranca" render={() => <ResellerBilling hideNotice />} />
                <Route exact path="/revenda/avisos" component={LateNotice} />
                <Redirect to="/revenda/clientes" />
              </Switch>
            </div>
          </div>
        )}
      </div>
    </MainContainer>
  );
};

export default Revenda;
