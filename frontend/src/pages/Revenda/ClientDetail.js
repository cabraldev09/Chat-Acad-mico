import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";

import { ErrorState } from "../../components/ui";
import BrandLoader from "../../components/BrandLoader";
import { BillingForm, WalletLine } from "../SettingsHub/ResellerBilling";
import { askChange } from "./actions";
import { brl, monthLabel, number, pendingOf, pendingText, planName, situationOf } from "./model";
import useResellerData from "./useResellerData";

const TABS = [["resumo", "Resumo"], ["cobranca", "Cobrança"], ["acoes", "Ações"]];
const Row = ({ label, children }) => <div className="rv-row"><span>{label}</span><div>{children}</div></div>;

const ClientDetail = () => {
  const { cliente } = useParams();
  const { data, error, billing, mes, load } = useResellerData();
  const [tab, setTab] = useState("resumo");

  if (error) return <ErrorState onRetry={load} />;
  if (!data) return <ul className="rv-skels" aria-busy="true" aria-label="Carregando o cliente"><li /><li /></ul>;
  const c = data.clientes.find((x) => x.cliente === cliente);
  if (!c) {
    return <div className="rv-empty"><b>Cliente não encontrado</b><Link className="rv-btn" to="/revenda/clientes">Voltar aos clientes</Link></div>;
  }
  const s = situationOf(c);
  const m = c.metricas || {};
  const pending = pendingOf(data.pedidos, c.cliente);
  const bill = billing && billing[c.cliente];
  const invoice = bill && bill.fatura;

  return (
    <>
      <p><Link className="rv-link" to="/revenda/clientes">← Clientes</Link></p>
      <div className="rv-head">
        <div>
          <h2 className="rv-title">{c.cliente}</h2>
          <p className="rv-note">{c.dominio}</p>
        </div>
        <span className="v2-chip" data-tone={s.tone}>{s.text}</span>
      </div>
      {pending && <p className="rv-alert" role="status">{pendingText(pending)}: o servidor executa em até um minuto. <button type="button" className="rv-btn" onClick={load}>Atualizar</button></p>}
      <div className="rv-tabs" role="tablist" aria-label="Detalhe do cliente">
        {TABS.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className="rv-tab" onClick={() => setTab(id)}>{label}</button>)}
      </div>

      {tab === "resumo" && (
        <section className="rv-card" role="tabpanel">
          <Row label="Plano">{planName(c.plano)}</Row>
          <Row label="Criado em">{c.criadoEm ? new Date(c.criadoEm).toLocaleDateString("pt-BR") : "—"}</Row>
          <Row label="Versão">{m.versao || "—"}</Row>
          <Row label="Polos">{number(m.polos)}</Row>
          <Row label="Usuários">{number(m.usuarios)}</Row>
          <Row label="Conexões ligadas">{m.conexoes === undefined ? "—" : `${number(m.conexoesLigadas)} de ${number(m.conexoes)}`}</Row>
          <Row label="Mensagens no mês">{number(m.mensagensNoMes)}</Row>
          <Row label="IA no mês (tokens)">{number(m.iaTokensNoMes)}</Row>
          {s.id === "fora" && <p className="rv-alert">O ambiente não respondeu à conferência. Os números acima podem faltar.</p>}
        </section>
      )}

      {tab === "cobranca" && (
        <div role="tabpanel">
          <section className="rv-card">
            <h3>Fatura de {monthLabel(mes)}</h3>
            {billing === null ? <BrandLoader size={28} label="Carregando a fatura" /> : !bill ? <p className="rv-note">Sem dados deste mês.</p> : (
              <>
                <Row label="Situação">{bill.situacao}</Row>
                <Row label="Total">{brl(bill.total)}</Row>
                {invoice && invoice.dueDate && <Row label="Vencimento">{invoice.dueDate.slice(0, 10).split("-").reverse().join("/")}</Row>}
                {invoice && invoice.billetLink && <Row label="Boleto"><a className="rv-link" href={invoice.billetLink} target="_blank" rel="noopener noreferrer">Abrir o boleto</a></Row>}
                {invoice && invoice.lastError && <p className="rv-alert">{invoice.lastError}</p>}
                {bill.wallet && <WalletLine wallet={bill.wallet} />}
              </>
            )}
          </section>
          <section className="rv-card">
            <h3>Mensalidade e pagador</h3>
            <BillingForm cliente={c.cliente} onSaved={load} />
          </section>
        </div>
      )}

      {tab === "acoes" && (
        <section className="rv-card" role="tabpanel">
          {c.estado === "suspenso" ? (
            <>
              <p className="rv-note">O endereço do cliente mostra "Ambiente suspenso". Nada foi apagado.</p>
              <button type="button" className="rv-btn rv-btn--primary" disabled={!!pending} onClick={() => askChange(c.cliente, "reativar", load)}>Reativar</button>
            </>
          ) : (
            <>
              <p className="rv-note">Suspender para o sistema do cliente. Nada é apagado, e reativar volta como estava.</p>
              <button type="button" className="rv-btn rv-btn--danger" disabled={!!pending} onClick={() => askChange(c.cliente, "suspender", load)}>Suspender</button>
            </>
          )}
        </section>
      )}
    </>
  );
};

export default ClientDetail;
