import React, { useState } from "react";
import { toast } from "react-toastify";
import { Link, useParams } from "react-router-dom";

import { ErrorState } from "../../components/ui";
import BrandLoader from "../../components/BrandLoader";
import { BillingForm, WalletLine } from "../SettingsHub/ResellerBilling";
import { askChange, askPlan } from "./actions";
import { copyDialog } from "../../components/ConfirmDialog";
import { PLAN_OPTIONS, brl, dbText, usageOf, monthLabel, number, pendingOf, pendingText, planName, secretNameOf, situationOf } from "./model";
import useResellerData from "./useResellerData";

const TABS = [["resumo", "Resumo"], ["banco", "Banco"], ["cobranca", "Cobrança"], ["acoes", "Ações"]];
const Row = ({ label, children }) => <div className="rv-row"><span>{label}</span><div>{children}</div></div>;

const copy = async (text) => {
  try { await navigator.clipboard.writeText(text); toast.success("Copiado."); } catch { copyDialog({ title: "Copie o nome", text }); }
};

// T-R1: cada cliente com o seu banco no Supabase. A conexão nunca é digitada aqui: o dono a guarda como secret do GitHub e roda o workflow.
const DbGuide = ({ c }) => {
  const secret = secretNameOf(c.cliente);
  const own = c.banco && c.banco.tipo === "supabase";
  return (
    <section className="rv-card" role="tabpanel">
      <Row label="Banco">{dbText(c)}</Row>
      {own ? (
        <p className="rv-note">Este cliente já usa um banco só dele. O backup de toda noite lê esse banco, e o servidor não guarda mais os dados dele.</p>
      ) : (
        <>
          <p className="rv-note">Hoje os dados deste cliente ficam no banco compartilhado do servidor. Com um projeto do Supabase só dele, o servidor fica mais leve e um cliente não pesa no outro.</p>
          <h3>Mover para o Supabase</h3>
          <ol className="rv-steps">
            <li>
              <b>Crie o projeto.</b> No Supabase, crie um projeto só para {c.cliente}, na região São Paulo. Guarde a senha do banco num lugar seguro.
            </li>
            <li>
              <b>Guarde a conexão no GitHub.</b> No projeto, abra Connect e copie a conexão do <i>Session pooler</i> (porta 5432), já com a senha. No GitHub do sistema, em Settings, Secrets and variables, Actions, crie um secret com o nome abaixo e cole a conexão. Nunca envie a conexão por mensagem.
              <span className="rv-copy"><code>{secret}</code><button type="button" className="rv-btn" onClick={() => copy(secret)}>Copiar o nome</button></span>
            </li>
            <li>
              <b>Rode o workflow.</b> No GitHub, em Actions, abra "Banco próprio do cliente (Supabase)", informe o cliente <code>{c.cliente}</code> e rode primeiro com a ação "testar". Se passar, rode com "mover": o cliente fica suspenso por alguns minutos, os dados são copiados e conferidos, e ele volta sozinho. Se algo falhar, ele volta ao banco do servidor como estava.
            </li>
          </ol>
          <p className="rv-note">Os dados antigos continuam no servidor depois da mudança, até você conferir o cliente.</p>
        </>
      )}
    </section>
  );
};

const ClientDetail = () => {
  const { cliente } = useParams();
  const { data, error, billing, mes, load } = useResellerData();
  const [tab, setTab] = useState("resumo");
  const [newPlan, setNewPlan] = useState("");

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
          <Row label="Banco">{dbText(c)}</Row>
          <Row label="Criado em">{c.criadoEm ? new Date(c.criadoEm).toLocaleDateString("pt-BR") : "—"}</Row>
          <Row label="Versão">{m.versao || "—"}</Row>
          <Row label="Polos">{number(m.polos)}</Row>
          <Row label="Usuários">{number(m.usuarios)}</Row>
          <Row label="Conexões ligadas">{m.conexoes === undefined ? "—" : `${number(m.conexoesLigadas)} de ${number(m.conexoes)}`}</Row>
          <Row label="Mensagens no mês">{number(m.mensagensNoMes)}</Row>
          {m.bancoMb !== undefined && m.bancoMb !== null && <Row label="Tamanho do banco">{number(m.bancoMb)} MB</Row>}
          <Row label="IA no mês (tokens)">{number(m.iaTokensNoMes)}</Row>
          {s.id === "fora" && <p className="rv-alert">O ambiente não respondeu à conferência. Os números acima podem faltar.</p>}
          {usageOf(m).length > 0 && (
            <>
              <h3>Uso do plano</h3>
              <ul className="rv-usage" aria-label="Uso do plano">
                {usageOf(m).map((u) => (
                  <li key={u.key} data-tone={u.tone}>
                    <div className="rv-usage__top"><span>{u.label}</span><b>{number(u.used)}{u.limit === null ? " (sem limite)" : ` de ${number(u.limit)}`}</b></div>
                    {u.pct !== null && <div className="rv-usage__bar" role="progressbar" aria-label={u.label} aria-valuenow={Math.min(u.pct, 100)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${Math.min(u.pct, 100)}%` }} /></div>}
                    {u.pct !== null && u.pct >= 100 && <small>Chegou ao limite do plano: ofereça o plano acima ou ajuste os limites.</small>}
                    {u.pct !== null && u.pct >= 80 && u.pct < 100 && <small>Perto do limite ({u.pct}%).</small>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {tab === "banco" && <DbGuide c={c} />}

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
        <div role="tabpanel">
        <section className="rv-card">
          <h3>Plano</h3>
          <p className="rv-note">Hoje: {planName(c.plano)}. Os limites vêm do que você salvou em Planos e preços. O sistema do cliente reinicia em cerca de um minuto.</p>
          <div className="rv-filters">
            <label className="rv-field">Novo plano
              <select value={newPlan} onChange={(e) => setNewPlan(e.target.value)} disabled={!!pending}>
                <option value="">Escolha</option>
                {PLAN_OPTIONS.filter(([id]) => id !== c.plano).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            <button type="button" className="rv-btn rv-btn--primary rv-btn--end" disabled={!newPlan || !!pending} onClick={() => askPlan(c.cliente, newPlan, planName(newPlan), () => { setNewPlan(""); load(); })}>Trocar o plano</button>
          </div>
        </section>
        <section className="rv-card">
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
        </div>
      )}
    </>
  );
};

export default ClientDetail;
