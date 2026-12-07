import React, { useCallback, useEffect, useState } from "react";
import { Button, MenuItem, TextField, Typography } from "@material-ui/core";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { confirmDialog } from "../../components/ConfirmDialog";
import { ErrorState } from "../../components/ui";
import { SetCard } from "./ui";
import ResellerBilling from "./ResellerBilling";

// Configurações > Clientes da revenda (só o dono da revenda, RESELLER_OWNER_EMAILS, ESP-017): um ambiente por cliente no mesmo servidor. A lista vem do que os scripts do
// servidor registraram; os números vêm de cada ambiente (só contagens). Criar, suspender e reativar viram pedidos que o servidor executa em até
// um minuto (a API não mexe no servidor).
const SLUG = /^[a-z][a-z0-9-]{2,29}$/;
const n = (v) => (v === null || v === undefined ? "—" : Number(v).toLocaleString("pt-BR"));

export const NewClientForm = ({ onCreated }) => {
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ cliente: "", email: "", nome: "", plano: "basico" });
  const create = async () => {
    setBusy(true);
    try {
      const { data: d } = await api.post("/revenda/clientes", form);
      toast.success(d.aviso || "Pedido registrado.");
      setForm({ cliente: "", email: "", nome: "", plano: "basico" });
      if (onCreated) onCreated();
    } catch (err) { toastError(err); }
    setBusy(false);
  };
  const valid = SLUG.test(form.cliente) && /\S+@\S+\.\S+/.test(form.email);
  return (
    <SetCard title="Novo cliente" sub="O endereço será cliente.domínio; o administrador recebe um convite por e-mail para criar a senha.">
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-start" }}>
        <TextField size="small" variant="outlined" label="Nome curto (endereço)" value={form.cliente} helperText="letras minúsculas, números e hífen"
          onChange={(e) => { const v = e.target.value.toLowerCase(); setForm((f) => ({ ...f, cliente: v })); }} />
        <TextField size="small" variant="outlined" label="E-mail do administrador" value={form.email} type="email"
          onChange={(e) => { const v = e.target.value; setForm((f) => ({ ...f, email: v })); }} />
        <TextField size="small" variant="outlined" label="Nome do administrador" value={form.nome}
          onChange={(e) => { const v = e.target.value; setForm((f) => ({ ...f, nome: v })); }} />
        <TextField select size="small" variant="outlined" label="Plano" value={form.plano} style={{ minWidth: 140 }}
          onChange={(e) => { const v = e.target.value; setForm((f) => ({ ...f, plano: v })); }}>
          <MenuItem value="basico">Básico</MenuItem>
          <MenuItem value="completo">Completo</MenuItem>
          <MenuItem value="captacao">Captação</MenuItem>
          <MenuItem value="polo">Polo</MenuItem>
          <MenuItem value="rede">Rede</MenuItem>
          <MenuItem value="gestao">Gestão Completa</MenuItem>
        </TextField>
        <Button variant="contained" color="primary" disabled={!valid || busy} onClick={create} style={{ height: 40 }}>{busy ? "Enviando…" : "Criar cliente"}</Button>
      </div>
    </SetCard>
  );
};

const Reseller = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [notOwner, setNotOwner] = useState(false);
  const load = useCallback(() => {
    setError(false);
    api.get("/revenda/clientes").then(({ data: d }) => setData(d)).catch((err) => {
      // only the owner of the resale (RESELLER_OWNER_EMAILS) uses the panel; another administrator sees why, not an error to retry
      if (err && err.response && err.response.status === 403) setNotOwner(true); else setError(true);
    });
  }, []);
  useEffect(() => { load(); }, [load]);

  const act = async (cliente, acao) => {
    if (acao === "suspender") {
      const ok = await confirmDialog({ title: `Suspender ${cliente}?`, message: "O endereço do cliente passa a mostrar \"Ambiente suspenso\" e o sistema dele para. Nada é apagado: reativar volta como estava.", confirmText: "Suspender", tone: "danger" });
      if (!ok) return;
    }
    try {
      const { data: d } = await api.post(`/revenda/clientes/${cliente}/${acao}`);
      toast.success(d.aviso || "Pedido registrado.");
      load();
    } catch (err) { toastError(err); }
  };

  if (notOwner) {
    return (
      <Typography variant="body2" color="textSecondary">
        Este painel é só do dono da revenda. O acesso é liberado pelo e-mail dele na variável RESELLER_OWNER_EMAILS do servidor (veja docs/AMBIENTES-POR-CLIENTE.md).
      </Typography>
    );
  }
  if (error) return <ErrorState onRetry={load} />;
  if (!data) return <Typography variant="body2" color="textSecondary">Carregando…</Typography>;
  return (
    <>
      {!data.ativo && (
        <Typography variant="body2" style={{ marginBottom: 12, color: "#b45309" }}>
          O painel ainda não está ligado neste servidor (a pasta dos clientes não está montada). Veja docs/AMBIENTES-POR-CLIENTE.md.
        </Typography>
      )}
      <SetCard title="Clientes" sub="Um ambiente por cliente: banco, arquivos e senhas próprios. Números do mês, sem dados de pessoas.">
        {data.clientes.length === 0 ? (
          <Typography variant="body2" color="textSecondary">Nenhum cliente ainda.</Typography>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
              <thead>
                <tr style={{ textAlign: "left" }}>
                  {["Cliente", "Plano", "Situação", "Polos", "Usuários", "Conexões", "Mensagens no mês", "IA no mês (tokens)", "Versão", ""].map((h) => (
                    <th key={h} style={{ padding: "6px 8px", whiteSpace: "nowrap" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.clientes.map((c) => {
                  const m = c.metricas || {};
                  const situation = c.estado === "suspenso" ? "Suspenso" : c.saude === "ok" ? "No ar" : "Fora do ar";
                  return (
                    <tr key={c.cliente} style={{ borderTop: "1px solid rgba(128,128,128,.2)" }}>
                      <td style={{ padding: "6px 8px" }}><b>{c.cliente}</b><Typography variant="caption" display="block" color="textSecondary">{c.dominio}</Typography></td>
                      <td style={{ padding: "6px 8px" }}>{c.plano}</td>
                      <td style={{ padding: "6px 8px", color: situation === "No ar" ? "#15803d" : situation === "Suspenso" ? "#6b7280" : "#dc2626", fontWeight: 600 }}>{situation}</td>
                      <td style={{ padding: "6px 8px" }}>{n(m.polos)}</td>
                      <td style={{ padding: "6px 8px" }}>{n(m.usuarios)}</td>
                      <td style={{ padding: "6px 8px" }}>{m.conexoes === undefined ? "—" : `${n(m.conexoesLigadas)} de ${n(m.conexoes)}`}</td>
                      <td style={{ padding: "6px 8px" }}>{n(m.mensagensNoMes)}</td>
                      <td style={{ padding: "6px 8px" }}>{n(m.iaTokensNoMes)}</td>
                      <td style={{ padding: "6px 8px" }}>{m.versao || "—"}</td>
                      <td style={{ padding: "6px 8px", whiteSpace: "nowrap" }}>
                        {c.estado === "suspenso"
                          ? <Button size="small" variant="outlined" onClick={() => act(c.cliente, "reativar")}>Reativar</Button>
                          : <Button size="small" variant="outlined" onClick={() => act(c.cliente, "suspender")}>Suspender</Button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SetCard>
      <NewClientForm onCreated={load} />
      <ResellerBilling />
      {data.pedidos.length > 0 && (
        <SetCard title="Pedidos recentes" sub="O servidor executa os pedidos em até um minuto.">
          {data.pedidos.map((p) => (
            <Typography key={p.id} variant="body2" style={{ padding: "4px 0" }}>
              {new Date(p.pedidoEm).toLocaleString("pt-BR")} · {p.acao} {p.cliente} · {p.resultado ? (p.resultado.ok ? "feito" : `erro: ${p.resultado.mensagem}`) : "aguardando o servidor"}
            </Typography>
          ))}
        </SetCard>
      )}
    </>
  );
};

export default Reseller;
