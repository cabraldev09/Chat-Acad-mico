import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { ErrorState } from "../../components/ui";
import { PLAN_CARDS, addressPreview, planName, slugProblem } from "./model";

// T16: novo cliente em passos. Nada é pedido ao servidor antes da revisão; voltar mantém o digitado; um clique duplo não cria dois pedidos.
// Depois de criar, a tela acompanha o pedido até o ambiente ficar no ar ou o servidor dizer o motivo da falha.
const STEPS = ["Dados", "Plano", "Administrador", "Revisão"];
const POLL_MS = 5000;
const SLOW_MS = 3 * 60000;
const EMPTY = { cliente: "", plano: "basico", nome: "", email: "" };

const Tracking = ({ order, cliente, onAgain }) => {
  const [result, setResult] = useState(null);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    let alive = true;
    const started = Date.now();
    const ask = () => api.get("/revenda/clientes").then(({ data }) => {
      if (!alive) return;
      const found = (data.pedidos || []).find((p) => p.id === order);
      if (found && found.resultado) { setResult(found.resultado); clearInterval(timer); }
      else if (Date.now() - started > SLOW_MS) setSlow(true);
    }).catch(() => undefined);
    const timer = setInterval(ask, POLL_MS);
    return () => { alive = false; clearInterval(timer); };
  }, [order]);

  if (result && result.ok) {
    return (
      <section className="rv-card" role="status">
        <h3>{cliente} está no ar</h3>
        <p className="rv-note">{result.mensagem || "O ambiente foi criado."}</p>
        <Link className="rv-btn rv-btn--primary" to={`/revenda/clientes/${cliente}`}>Abrir o cliente</Link>
      </section>
    );
  }
  if (result) {
    return (
      <section className="rv-card" role="alert">
        <h3>Não foi possível criar {cliente}</h3>
        <p className="rv-note">{result.mensagem}</p>
        <button type="button" className="rv-btn rv-btn--primary" onClick={onAgain}>Corrigir e tentar de novo</button>
      </section>
    );
  }
  return (
    <section className="rv-card" role="status">
      <h3>Criando {cliente}</h3>
      <p className="rv-note">O pedido foi registrado. O servidor costuma executar em até um minuto; a primeira vez pode levar alguns minutos.</p>
      {slow && <p className="rv-alert">Está demorando mais que o normal. Confira se o servidor está ligado para executar os pedidos (docs/AMBIENTES-POR-CLIENTE.md).</p>}
      <Link className="rv-btn" to="/revenda/clientes">Ver os clientes</Link>
    </section>
  );
};

const NewClient = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(EMPTY);
  const [touched, setTouched] = useState(false);
  const [order, setOrder] = useState(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const load = useCallback(() => {
    setError(false);
    api.get("/revenda/clientes").then(({ data: d }) => setData(d)).catch(() => setError(true));
  }, []);
  useEffect(() => { load(); }, [load]);

  if (error) return <ErrorState onRetry={load} />;
  if (!data) return <ul className="rv-skels" aria-busy="true" aria-label="Carregando"><li /><li /></ul>;
  const set = (key) => (e) => { const v = e.target.value; setForm((f) => ({ ...f, [key]: key === "cliente" ? v.toLowerCase() : v })); };
  const problems = [
    slugProblem(form.cliente, data),
    "",
    /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email) ? "" : "Informe o e-mail do administrador do cliente.",
    "",
  ];
  const problem = problems[step];
  const next = () => { setTouched(true); if (!problem) { setStep(step + 1); setTouched(false); } };
  const preview = addressPreview(form.cliente, data);
  const create = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    try {
      const { data: d } = await api.post("/revenda/clientes", form);
      setOrder(d.pedido);
    } catch (err) { toastError(err); sending.current = false; }
    setBusy(false);
  };
  const again = () => { sending.current = false; setOrder(null); setStep(0); load(); };

  if (order) return <><h2 className="rv-title">Novo cliente</h2><Tracking order={order} cliente={form.cliente} onAgain={again} /></>;

  return (
    <>
      <h2 className="rv-title">Novo cliente</h2>
      <ol className="rv-steps" aria-label="Passos">
        {STEPS.map((label, i) => <li key={label} aria-current={i === step ? "step" : undefined} className={i < step ? "is-done" : undefined}>{i + 1}. {label}</li>)}
      </ol>
      <section className="rv-card">
        {step === 0 && (
          <label className="rv-field">Nome curto (endereço)
            <input value={form.cliente} autoComplete="off" spellCheck={false} placeholder="ex.: escola-norte" onChange={set("cliente")} />
            <small>{preview ? `Endereço: ${preview}` : "O endereço será o nome curto seguido do domínio da revenda."}</small>
          </label>
        )}
        {step === 1 && (
          <div className="rv-plans" role="radiogroup" aria-label="Plano">
            {PLAN_CARDS.map((p) => (
              <label key={p.id} className="rv-plan">
                <input type="radio" name="plano" value={p.id} checked={form.plano === p.id} onChange={set("plano")} />
                <b>{p.name}</b>
                <span>{p.includes}</span>
              </label>
            ))}
          </div>
        )}
        {step === 2 && (
          <>
            <label className="rv-field">Nome do administrador<input value={form.nome} onChange={set("nome")} maxLength={80} /></label>
            <label className="rv-field">E-mail do administrador<input type="email" value={form.email} onChange={set("email")} /></label>
            <p className="rv-note">Essa pessoa recebe o convite para criar a própria senha.</p>
          </>
        )}
        {step === 3 && (
          <>
            <div className="rv-row"><span>Nome curto</span><div>{form.cliente}</div></div>
            {preview && <div className="rv-row"><span>Endereço</span><div>{preview}</div></div>}
            <div className="rv-row"><span>Plano</span><div>{planName(form.plano)}</div></div>
            <div className="rv-row"><span>Administrador</span><div>{form.nome || "Administrador"} · {form.email}</div></div>
            <p className="rv-note">Criar um ambiente reserva memória no servidor e passa a valer a cobrança configurada para o cliente.</p>
          </>
        )}
        {touched && problem && <p className="rv-alert" role="alert">{problem}</p>}
        <div className="rv-wizard-foot">
          {step > 0 && <button type="button" className="rv-btn" onClick={() => { setStep(step - 1); setTouched(false); }}>Voltar</button>}
          {step < 3
            ? <button type="button" className="rv-btn rv-btn--primary" onClick={next}>Continuar</button>
            : <button type="button" className="rv-btn rv-btn--primary" disabled={busy} onClick={create}>{busy ? "Enviando…" : "Criar cliente"}</button>}
        </div>
      </section>
    </>
  );
};

export default NewClient;
