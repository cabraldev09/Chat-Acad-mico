import React, { useState } from "react";
import { Link } from "react-router-dom";

import { ErrorState, Skeleton } from "../../components/ui";
import { askChange } from "./actions";
import { brl, filterClients, nearLimit, monthLabel, number, pendingOf, pendingText, planName, situationOf } from "./model";
import useResellerData from "./useResellerData";

const Clients = () => {
  const { data, error, billing, mes, load } = useResellerData();
  const [query, setQuery] = useState("");
  const [situation, setSituation] = useState("");
  const [plan, setPlan] = useState("");

  if (error) return <ErrorState onRetry={load} />;
  if (!data) return <ul className="rv-skels" aria-busy="true" aria-label="Carregando os clientes"><li /><li /><li /></ul>;
  const shown = filterClients(data.clientes, { query, situation, plan });
  const plans = [...new Set(data.clientes.map((c) => c.plano).filter(Boolean))];

  return (
    <>
      <div className="rv-head">
        <div>
          <h2 className="rv-title">Clientes</h2>
          <p className="rv-note">Um ambiente por cliente. Só contagens e valores, nenhum dado de pessoas.</p>
        </div>
        <Link className="rv-btn rv-btn--primary" to="/revenda/novo">Novo cliente</Link>
      </div>
      {!data.ativo && <p className="rv-alert" role="status">O painel ainda não está ligado neste servidor (a pasta dos clientes não está montada). Veja docs/AMBIENTES-POR-CLIENTE.md.</p>}

      {data.clientes.length === 0 ? (
        <div className="rv-empty">
          <b>Nenhum cliente</b>
          <span>Crie o primeiro ambiente para começar.</span>
          <Link className="rv-btn rv-btn--primary" to="/revenda/novo">Novo cliente</Link>
        </div>
      ) : (
        <>
          <div className="rv-filters">
            <label className="rv-field">Buscar<input type="search" value={query} placeholder="Nome ou endereço" onChange={(e) => { const v = e.target.value; setQuery(v); }} /></label>
            <label className="rv-field">Situação
              <select value={situation} onChange={(e) => { const v = e.target.value; setSituation(v); }}>
                <option value="">Todas</option><option value="no-ar">No ar</option><option value="fora">Fora do ar</option><option value="suspenso">Suspenso</option>
              </select>
            </label>
            <label className="rv-field">Plano
              <select value={plan} onChange={(e) => { const v = e.target.value; setPlan(v); }}>
                <option value="">Todos</option>
                {plans.map((p) => <option key={p} value={p}>{planName(p)}</option>)}
              </select>
            </label>
          </div>
          {shown.length === 0 ? <p className="rv-note" role="status">Nenhum cliente com esses filtros.</p> : (
            <table className="rv-table">
              <thead><tr><th>Cliente</th><th>Plano</th><th>Situação</th><th>Polos</th><th>Mensalidade</th><th>Fatura de {monthLabel(mes)}</th><th><span className="rv-sr">Ações</span></th></tr></thead>
              <tbody>
                {shown.map((c) => {
                  const s = situationOf(c);
                  const pending = pendingOf(data.pedidos, c.cliente);
                  const bill = billing && billing[c.cliente];
                  const waiting = billing === null ? <Skeleton width={72} height={14} style={{ display: "inline-block" }} /> : "—";
                  return (
                    <tr key={c.cliente} data-testid={`rv-client-${c.cliente}`}>
                      <td data-label="Cliente"><Link className="rv-link" to={`/revenda/clientes/${c.cliente}`} title={`Abrir ${c.cliente}`}>{c.cliente}</Link><small>{c.dominio}</small></td>
                      <td data-label="Plano">{planName(c.plano)}<small>{c.banco && c.banco.tipo === "supabase" ? "Banco próprio (Supabase)" : "Banco do servidor"}</small></td>
                      <td data-label="Situação"><span className="v2-chip" data-tone={s.tone}>{s.text}</span>{pending && <small role="status">{pendingText(pending)}</small>}{nearLimit(c.metricas).length > 0 && <small className="rv-near">Perto do limite: {nearLimit(c.metricas).map((u) => u.label.toLowerCase()).join(", ")}</small>}</td>
                      <td data-label="Polos">{number(c.metricas && c.metricas.polos)}</td>
                      <td data-label="Mensalidade">{bill ? (bill.configurado ? brl(bill.mensalidade) : "A configurar") : waiting}</td>
                      <td data-label={`Fatura de ${monthLabel(mes)}`}>{bill ? bill.situacao : waiting}</td>
                      <td>
                        <div className="rv-actions">
                        {c.estado === "suspenso"
                          ? <button type="button" className="rv-btn" disabled={!!pending} aria-label={`Reativar ${c.cliente}`} onClick={() => askChange(c.cliente, "reativar", load)}>Reativar</button>
                          : <button type="button" className="rv-btn rv-btn--danger" disabled={!!pending} aria-label={`Suspender ${c.cliente}`} onClick={() => askChange(c.cliente, "suspender", load)}>Suspender</button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </>
      )}

      {data.pedidos.length > 0 && (
        <section className="rv-card">
          <h3>Pedidos recentes</h3>
          <p className="rv-note">O servidor executa os pedidos em até um minuto. <button type="button" className="rv-btn" onClick={load}>Atualizar</button></p>
          <ul className="rv-requests">
            {data.pedidos.map((p) => (
              <li key={p.id}>{new Date(p.pedidoEm).toLocaleString("pt-BR")} · {p.acao} {p.cliente} · {p.resultado ? (p.resultado.ok ? "feito" : `erro: ${p.resultado.mensagem}`) : "aguardando o servidor"}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
};

export default Clients;
