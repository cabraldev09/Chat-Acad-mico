import React, { useCallback, useContext, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import { CheckCircle2, CircleDashed } from "lucide-react";

import MainContainer from "../../components/MainContainer";
import { ErrorState } from "../../components/ui";
import { confirmDialog } from "../../components/ConfirmDialog";
import { AuthContext } from "../../context/Auth/AuthContext";
import toastError from "../../errors/toastError";
import api from "../../services/api";

// Prospecção (só na instalação Ingressa Vendas): os mantenedores de polos, o agente que fala com eles e o que falta para começar.
// Junta o que já existe (funil Mantenedores, agente Prospecção B2B, campanha atendida pelo agente). Nada aqui envia mensagem nem liga
// chave: cada pendência leva à tela onde ela se resolve.
const number = (v) => Number(v || 0).toLocaleString("pt-BR");
const when = (d) => (d ? new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const dateOf = (d) => (d ? new Date(d).toLocaleDateString("pt-BR") : "—");

export const nextStep = (checks) => (checks || []).find((c) => !c.ok) || null;

const Prospect = () => {
  const { user } = useContext(AuthContext);
  const admin = user && user.profile === "admin";
  const [data, setData] = useState(null);
  const [list, setList] = useState(null);
  const [stageId, setStageId] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError(false);
    api.get("/prospeccao").then(({ data: d }) => setData(d)).catch(() => setError(true));
  }, []);
  const loadList = useCallback(() => {
    api.get("/prospeccao/mantenedores", { params: stageId ? { stageId } : {} }).then(({ data: d }) => setList(d)).catch(() => setList({ failed: true }));
  }, [stageId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadList(); }, [loadList]);

  const prepare = async () => {
    if (!(await confirmDialog({ title: "Preparar a prospecção?", message: "Cria o funil Mantenedores, os campos (instituição, cargo, cidade, quantidade de polos) e o agente Prospecção B2B desligado, com a base de conhecimento. Nada é enviado. O que já existe não muda.", confirmText: "Preparar" }))) return;
    setBusy(true);
    try {
      const { data: d } = await api.post("/prospeccao/preparar");
      setData(d);
      toast.success(d.criados && d.criados.length ? `Pronto: ${d.criados.length} item(ns) criado(s).` : "Tudo já estava pronto.");
      loadList();
    } catch (err) { toastError(err); }
    setBusy(false);
  };

  const makeList = async () => {
    const name = `Mantenedores ${new Date().toLocaleDateString("pt-BR")}`;
    if (!(await confirmDialog({ title: "Criar a lista da campanha?", message: `Cria a lista "${name}" com os mantenedores do funil que têm telefone (os que estão em etapas abertas). Quem não tem base legal ou pediu para sair não recebe a campanha. Nada é enviado agora.`, confirmText: "Criar a lista" }))) return;
    setBusy(true);
    try {
      await api.post("/contact-lists/from-leads", { pipelineId: data.pipelineId, name });
      toast.success(`Lista "${name}" criada. Agora crie a campanha em Campanhas.`);
    } catch (err) { toastError(err); }
    setBusy(false);
  };

  if (error) return <MainContainer><ErrorState onRetry={load} /></MainContainer>;
  if (!data) return <MainContainer><ul className="rv-skels" aria-busy="true" aria-label="Carregando a prospecção"><li /><li /><li /></ul></MainContainer>;

  const r = data.resultados || {};
  const next = nextStep(data.checks);
  const funnelReady = !!data.pipelineId;
  return (
    <MainContainer>
      <div className="rv v2-screen" data-testid="prospeccao" style={{ display: "flex", flexDirection: "column", gap: "var(--sp-3)" }}>
        <div className="rv-head">
          <div>
            <h1 className="rv-area">Prospecção</h1>
            <p className="rv-note">Os mantenedores de polos e o agente de IA que faz o primeiro contato com eles.</p>
          </div>
        </div>

        <section className="rv-card" aria-label="O que falta">
          <h3>{next ? "Para começar" : "Tudo pronto para a campanha"}</h3>
          <ul className="pp-checks">
            {data.checks.map((c) => (
              <li key={c.key} data-ok={c.ok ? "sim" : "nao"} className="pp-check">
                {c.ok ? <CheckCircle2 size={18} aria-label="Feito" style={{ color: "var(--ink-won)" }} /> : <CircleDashed size={18} aria-label="Falta" style={{ color: "var(--text-2)" }} />}
                {c.ok || !c.to ? c.text : <Link className="rv-link" to={c.to}>{c.text}</Link>}
                {c.key === "funil" && !c.ok && admin && <> <button type="button" className="rv-btn rv-btn--primary" disabled={busy} onClick={prepare}>Preparar</button></>}
                {c.key === "funil" && !c.ok && !admin && <span className="rv-note"> (a administração prepara)</span>}
              </li>
            ))}
          </ul>
          <p className="rv-note">A liberação de modelos e de marketing tem custo na Meta por mensagem: só a administração liga, em Configurações. O modelo de apresentação é aprovado na Meta (docs/INGRESSA-VENDAS.md).</p>
        </section>

        <section className="rv-card" aria-label="Resultados">
          <h3>Resultados</h3>
          <div className="pp-stats">
            {[["Mantenedores", r.mantenedores], ["Com base legal", r.comBaseLegal], ["Mensagens enviadas", r.enviados], ["Responderam", r.responderam], ["Demonstrações marcadas", r.demonstracoes]].map(([label, v]) => (
              <div key={label} className="pp-stat"><b>{number(v)}</b><span>{label}</span></div>
            ))}
          </div>
          {data.etapas.length > 0 && (
            <p className="rv-note">{data.etapas.map((s) => `${s.name}: ${number(s.total)}`).join(" · ")}</p>
          )}
        </section>

        {funnelReady && (
          <section className="rv-card" aria-label="Primeiro contato">
            <h3>Primeiro contato</h3>
            <p className="rv-note">1. Importe a planilha em CRM › Importar leads, com o funil Mantenedores e a base legal. 2. Crie a lista abaixo. 3. Em Campanhas, use a lista, o modelo aprovado e, em "Quem atende as respostas", o agente {data.agent ? data.agent.name : "Prospecção B2B"}.</p>
            <div className="rv-filters">
              <Link className="rv-btn" to="/crm">Importar planilha</Link>
              <button type="button" className="rv-btn rv-btn--primary" disabled={busy || !r.mantenedores} onClick={makeList}>Criar a lista da campanha</button>
              <Link className="rv-btn" to="/campaigns">Ir para Campanhas</Link>
            </div>
          </section>
        )}

        {funnelReady && (
          <section className="rv-card" aria-label="Mantenedores">
            <div className="rv-head">
              <h3>Mantenedores</h3>
              <label className="rv-field">Etapa
                <select value={stageId} onChange={(e) => setStageId(e.target.value)}>
                  <option value="">Todas</option>
                  {data.etapas.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            </div>
            {list && list.demonstracoes && list.demonstracoes.length > 0 && (
              <p className="rv-note"><b>Próximas demonstrações:</b> {list.demonstracoes.map((d) => `${when(d.quando)} ${d.instituicao || d.nome}`).join(" · ")}</p>
            )}
            {!list ? <p className="rv-note" role="status">Carregando…</p> : list.failed ? <ErrorState onRetry={loadList} /> : list.mantenedores.length === 0 ? (
              <p className="rv-note" role="status">Nenhum mantenedor{stageId ? " nesta etapa" : ""}. Importe a planilha em CRM › Importar leads.</p>
            ) : (
              <table className="rv-table">
                <thead><tr><th>Mantenedor</th><th>Instituição</th><th>Cargo</th><th>Cidade</th><th>Polos</th><th>Etapa</th><th>Último contato</th></tr></thead>
                <tbody>
                  {list.mantenedores.map((m) => (
                    <tr key={m.id}>
                      <td data-label="Mantenedor"><Link className="rv-link" to={`/crm?lead=${m.id}`}>{m.nome}</Link>{m.demonstracao && <small>Demonstração {when(m.demonstracao)}</small>}</td>
                      <td data-label="Instituição">{m.instituicao || "—"}</td>
                      <td data-label="Cargo">{m.cargo || "—"}</td>
                      <td data-label="Cidade">{m.cidade || "—"}</td>
                      <td data-label="Polos">{m.quantidade_polos ?? "—"}</td>
                      <td data-label="Etapa">{m.etapa || "—"}{m.respondeu && <small>Respondeu</small>}</td>
                      <td data-label="Último contato">{dateOf(m.ultimoContato)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {list && list.total > 50 && <p className="rv-note">Mostrando 50 de {number(list.total)}. Veja todos no Funil de captação, funil Mantenedores.</p>}
          </section>
        )}
      </div>
    </MainContainer>
  );
};

export default Prospect;
