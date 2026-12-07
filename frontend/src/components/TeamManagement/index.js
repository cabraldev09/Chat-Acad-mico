import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";
import {
  Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Menu, MenuItem, TableBody, TableCell, TableHead,
  TableRow, TextField, Typography,
} from "@material-ui/core";
import { Autocomplete } from "@material-ui/lab";
import EditIcon from "@material-ui/icons/Edit";
import MoreVertIcon from "@material-ui/icons/MoreVert";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import ResponsiveTable from "../ResponsiveTable";
import TableRowSkeleton from "../TableRowSkeleton";
import { EmptyState, ErrorState } from "../ui";
import { roleLabel } from "../../utils/access";
import { brl } from "../../utils/masks";
import { appTz } from "../../utils/appTime";

// Gestão da equipe (Configurações → Usuários): a tabela com os números do mês de cada pessoa e o diálogo "Transferir carteira".
// Os números vêm de GET /team (uma consulta para a página inteira; backend/src/services/TeamServices/TeamOverview.ts).

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

// o mês atual e os cinco anteriores, no fuso da empresa: [{ value: "2026-12", label: "dezembro de 2026" }]
export const monthOptions = (now = new Date(), n = 6) => {
  const key = new Intl.DateTimeFormat("en-CA", { timeZone: appTz(), year: "numeric", month: "2-digit" }).format(now).slice(0, 7);
  let [y, m] = key.split("-").map(Number);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    out.push({ value: `${y}-${String(m).padStart(2, "0")}`, label: `${MONTHS[m - 1]} de ${y}` });
    m -= 1;
    if (m === 0) { m = 12; y -= 1; }
  }
  return out;
};

export const money = (n) => brl(Number(n) || 0) || "R$ 0,00";

// "hoje, 14:02", "ontem", "há 5 dias", "nunca entrou"
export const lastSeenText = (iso, now = new Date()) => {
  if (!iso) return "Nunca entrou";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Nunca entrou";
  const day = (x) => new Intl.DateTimeFormat("en-CA", { timeZone: appTz() }).format(x);
  const days = Math.round((new Date(`${day(now)}T00:00:00Z`) - new Date(`${day(d)}T00:00:00Z`)) / 86400000);
  if (days <= 0) return `Hoje, ${new Intl.DateTimeFormat("pt-BR", { timeZone: appTz(), hour: "2-digit", minute: "2-digit" }).format(d)}`;
  if (days === 1) return "Ontem";
  if (days < 60) return `Há ${days} dias`;
  return `Em ${new Intl.DateTimeFormat("pt-BR", { timeZone: appTz(), day: "2-digit", month: "2-digit", year: "numeric" }).format(d)}`;
};

const pill = (paused) => ({
  display: "inline-block", padding: "1px 8px", borderRadius: 999, fontSize: 12, fontWeight: 600, whiteSpace: "nowrap",
  color: paused ? "var(--c-warn, #b45309)" : "var(--c-won, #15803d)",
  background: paused ? "color-mix(in srgb, var(--c-warn, #b45309) 14%, transparent)" : "color-mix(in srgb, var(--c-won, #15803d) 13%, transparent)",
});
const sub = { display: "block", fontSize: 12, color: "var(--text-2)", overflowWrap: "break-word" };
const num = { fontVariantNumeric: "tabular-nums", fontWeight: 600, whiteSpace: "nowrap" };

const RowActions = ({ user, canChange, canDelete, onEdit, onDelete, onTransfer, onTogglePause, onStats }) => {
  const [anchor, setAnchor] = useState(null);
  if (!canChange) return null;
  const close = () => setAnchor(null);
  const paused = user.acceptsNewTickets === false;
  return (
    <>
      <IconButton aria-label="Editar" size="small" onClick={() => onEdit(user)}><EditIcon /></IconButton>
      <IconButton aria-label={`Mais ações de ${user.name}`} size="small" onClick={(e) => setAnchor(e.currentTarget)}><MoreVertIcon /></IconButton>
      <Menu anchorEl={anchor} open={!!anchor} onClose={close} keepMounted={false}>
        <MenuItem onClick={() => { close(); onTransfer(user); }}>Transferir carteira</MenuItem>
        <MenuItem onClick={() => { close(); onTogglePause(user); }}>{paused ? "Retomar recebimento de leads" : "Pausar recebimento de leads"}</MenuItem>
        <MenuItem onClick={() => { close(); onStats(user); }}>Ver em Estatísticas</MenuItem>
        {canDelete && <MenuItem onClick={() => { close(); onDelete(user); }} style={{ color: "var(--c-lost, #b91c1c)" }}>Excluir</MenuItem>}
      </Menu>
    </>
  );
};

// a tabela: no celular cada linha vira um cartão (ResponsiveTable usa o data-label de cada célula)
export const TeamTable = ({ loading, error, onRetry, users, filtered, onClearFilters, onAdd, canChange, canDelete, pendingOf, onResend, resending, onEdit, onDelete, onTransfer, onTogglePause, onStats }) => {
  if (error) return <ErrorState title="Não foi possível carregar a equipe." onRetry={onRetry} />;
  if (!loading && !users.length) {
    return filtered
      ? <EmptyState title="Ninguém com esses filtros" text="Troque o polo, o perfil ou a busca."
        action={onClearFilters ? <Button variant="outlined" color="primary" onClick={onClearFilters}>Limpar filtros</Button> : null} />
      : <EmptyState title="Nenhuma pessoa na equipe" text="Convide a equipe ou adicione um usuário para começar."
        action={onAdd ? <Button variant="contained" color="primary" onClick={onAdd}>Adicionar usuário</Button> : null} />;
  }
  return (
    <ResponsiveTable>
      <TableHead>
        <TableRow>
          <TableCell style={{ minWidth: 140 }}>Nome</TableCell>
          <TableCell>Polo</TableCell>
          <TableCell>Situação</TableCell>
          <TableCell align="right">Matrículas</TableCell>
          <TableCell align="right">Taxa paga</TableCell>
          <TableCell align="right">Carteira</TableCell>
          <TableCell align="right">Ações</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {users.map((u) => {
          const s = u.stats || {};
          const pending = pendingOf ? pendingOf(u.id) : null;
          const paused = u.acceptsNewTickets === false;
          return (
            <TableRow key={u.id} data-testid={`team-row-${u.id}`}>
              <TableCell>
                <span style={{ fontWeight: 600, overflowWrap: "break-word" }}>{u.name}</span>
                <span style={sub}>{roleLabel(u)}</span>
                {u.email && <span style={sub}>{u.email}</span>}
                {pending && <span style={{ ...sub, color: pending.expired ? "var(--c-lost, #b91c1c)" : "var(--c-warn, #b45309)" }}>{pending.expired ? "Convite vencido" : "Convite pendente"}</span>}
              </TableCell>
              <TableCell data-label="Polo">{(u.polos || []).length ? u.polos.map((p) => p.name).join(", ") : "Sem polo"}</TableCell>
              <TableCell data-label="Situação">
                <span style={pill(paused)}>{paused ? "Pausado" : "Recebendo leads"}</span>
                <span style={sub}>{lastSeenText(u.lastSeenAt)}</span>
              </TableCell>
              <TableCell align="right" data-label="Matrículas no mês"><span style={num}>{s.enrollments || 0}</span></TableCell>
              <TableCell align="right" data-label="Taxa paga no mês">
                <span style={num}>{money(s.feePaid)}</span>
                {s.feeCount > 0 && <span style={{ ...sub, display: "inline", marginLeft: 4 }}>({s.feeCount})</span>}
              </TableCell>
              <TableCell align="right" data-label="Carteira"><span style={num}>{s.portfolio || 0}</span></TableCell>
              <TableCell align="right">
                {pending && onResend && (
                  <Button size="small" variant="outlined" disabled={resending === u.id} onClick={() => onResend(u)} style={{ marginRight: 4 }}>Reenviar convite</Button>
                )}
                <RowActions user={u} canChange={canChange(u)} canDelete={canDelete} onEdit={onEdit} onDelete={onDelete} onTransfer={onTransfer} onTogglePause={onTogglePause} onStats={onStats} />
              </TableCell>
            </TableRow>
          );
        })}
        {loading && <TableRowSkeleton columns={7} />}
      </TableBody>
    </ResponsiveTable>
  );
};

// "Transferir carteira": todos os leads em aberto de uma pessoa vão para outra (a coordenação: só os leads dos seus polos)
export const TransferDialog = ({ open, from, users, onClose, onDone }) => {
  const [to, setTo] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setTo(null); }, [open]);
  if (!from) return null;
  const options = (users || []).filter((u) => u.id !== from.id);
  const count = (from.stats && from.stats.portfolio) || 0;
  const save = async () => {
    setBusy(true);
    try {
      const { data } = await api.post(`/team/${from.id}/transfer`, { toUserId: to.id });
      toast.success(data.moved ? `${data.moved} ${data.moved === 1 ? "lead transferido" : "leads transferidos"} para ${to.name}.` : "Nenhum lead em aberto para transferir.");
      onDone();
      onClose();
    } catch (err) {
      toastError(err);
    }
    setBusy(false);
  };
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Transferir carteira</DialogTitle>
      <DialogContent>
        <Typography variant="body2" gutterBottom>
          {count ? `${from.name} tem ${count} ${count === 1 ? "lead em aberto" : "leads em aberto"}.` : `${from.name} não tem leads em aberto agora.`}{" "}
          Os leads em aberto vão para a pessoa escolhida, com as tarefas abertas. Matriculados e perdidos ficam como estão.
        </Typography>
        <Autocomplete
          options={options}
          value={to}
          onChange={(e, v) => setTo(v)}
          getOptionLabel={(u) => u.name}
          getOptionSelected={(a, b) => a.id === b.id}
          noOptionsText="Ninguém para receber."
          renderInput={(params) => <TextField {...params} variant="outlined" margin="dense" label="Para quem" />}
        />
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" color="secondary" onClick={onClose}>Cancelar</Button>
        <Button variant="contained" color="primary" disabled={busy || !to} onClick={save}>{busy ? <CircularProgress size={18} /> : "Transferir"}</Button>
      </DialogActions>
    </Dialog>
  );
};
