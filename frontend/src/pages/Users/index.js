import React, { useState, useEffect, useContext, useCallback, useMemo } from "react";
import { useHistory } from "react-router-dom";
import { toast } from "react-toastify";
import { makeStyles } from "@material-ui/core/styles";
import { Button, InputAdornment, MenuItem, Paper, TextField } from "@material-ui/core";
import SearchIcon from "@material-ui/icons/Search";

import { AuthContext } from "../../context/Auth/AuthContext";
import { isStrictAdmin } from "../../utils/access";
import openSocket from "../../services/socket-io";
import MainContainer from "../../components/MainContainer";
import MainHeader from "../../components/MainHeader";
import MainHeaderButtonsWrapper from "../../components/MainHeaderButtonsWrapper";
import Title from "../../components/Title";
import api from "../../services/api";
import { i18n } from "../../translate/i18n";
import UserModal from "../../components/UserModal";
import InviteStaffDialog from "../../components/InviteStaffDialog";
import ConfirmationModal from "../../components/ConfirmationModal";
import { confirmDialog } from "../../components/ConfirmDialog";
import toastError from "../../errors/toastError";
import { TeamTable, TransferDialog, monthOptions, money } from "../../components/TeamManagement";

const ROLES = [
  { value: "", label: "Todos os perfis" },
  { value: "admin", label: "Administrador" },
  { value: "coordenacao", label: "Coordenação" },
  { value: "consultor", label: "Consultor" },
  { value: "tutor", label: "Tutor (acadêmico)" },
  { value: "relacionamento", label: "Relacionamento" },
];

const useStyles = makeStyles((theme) => ({
  filters: { display: "flex", flexWrap: "wrap", gap: theme.spacing(1), alignItems: "center", padding: theme.spacing(0, 0, 1.5) },
  field: { flex: "1 1 180px", minWidth: 0, maxWidth: 280, [theme.breakpoints.down("xs")]: { maxWidth: "none" } },
  totals: { display: "flex", flexWrap: "wrap", gap: theme.spacing(1), padding: theme.spacing(0, 0, 1.5) },
  total: { flex: "1 1 150px", minWidth: 0, padding: theme.spacing(1, 1.5), borderRadius: 12, border: "1px solid var(--line, rgba(0,0,0,.1))", background: "var(--surface, transparent)" },
  totalLabel: { fontSize: 12, color: "var(--text-2)" },
  totalValue: { fontSize: 20, fontWeight: 700, letterSpacing: "-0.02em", fontVariantNumeric: "tabular-nums" },
  mainPaper: { flex: 1, padding: theme.spacing(1), overflowY: "auto", minWidth: 0, ...theme.scrollbarStyles },
}));

const Users = () => {
  const { user: me } = useContext(AuthContext);
  const history = useHistory();
  // the coordination manages the team but never an administrator: those rows are read-only for it
  const canChange = (row) => isStrictAdmin(me) || (row.role !== "admin" && row.profile !== "admin");
  const classes = useStyles();
  const months = useMemo(() => monthOptions(), []);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [users, setUsers] = useState([]);
  const [polos, setPolos] = useState([]);
  const [searchParam, setSearchParam] = useState("");
  const [poloId, setPoloId] = useState("");
  const [role, setRole] = useState("");
  const [month, setMonth] = useState(months[0].value);
  const [selectedUser, setSelectedUser] = useState(null);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [deletingUser, setDeletingUser] = useState(null);
  const [transferFrom, setTransferFrom] = useState(null);
  // invites (PM-01, PM-02): what this person may invite into and who still has an open invite (GET /invites, cut by who asks)
  const [invites, setInvites] = useState(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [resent, setResent] = useState(null);
  const [resending, setResending] = useState(null);
  const [reload, setReload] = useState(0);
  const loadInvites = useCallback(() => api.get("/invites").then(({ data }) => setInvites(data)).catch(() => setInvites(null)), []);
  useEffect(() => { loadInvites(); }, [loadInvites]);
  const pendingOf = (id) => invites && invites.pending && invites.pending.find((p) => p.userId === id);
  const resend = async (row) => {
    setResending(row.id);
    try {
      const { data } = await api.post(`/invites/${row.id}/resend`, {});
      // the link comes back only to the administrator; the coordination's new invite went by e-mail
      if (data.link) setResent(data);
      else toast.success(`Novo convite enviado por e-mail para ${data.email}.`);
      loadInvites();
    } catch (err) { toastError(err); } finally { setResending(null); }
  };

  // the team with the numbers of the month: one request (GET /team), filtered by the server (the coordination sees only its polos)
  useEffect(() => {
    let alive = true;
    setLoading(true);
    const t = setTimeout(() => {
      api.get("/team", { params: { search: searchParam, poloId, role, month } })
        .then(({ data }) => { if (!alive) return; setUsers(data.users || []); setPolos(data.polos || []); setError(false); })
        .catch((err) => { if (!alive) return; setError(true); toastError(err); })
        .finally(() => { if (alive) setLoading(false); });
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [searchParam, poloId, role, month, reload]);

  useEffect(() => {
    const socket = openSocket();
    socket.on("user", (data) => {
      // an edit keeps the numbers and the polos of the row; a new person or a removal reads the list again
      if (data.action === "update" && data.user) setUsers((list) => list.map((u) => (u.id === data.user.id ? { ...u, ...data.user, role: u.role, polos: u.polos, stats: u.stats } : u)));
      if (data.action === "create" || data.action === "delete") setReload((n) => n + 1);
    });
    return () => { socket.disconnect(); };
  }, []);

  const handleDeleteUser = async (userId) => {
    try {
      await api.delete(`/users/${userId}`);
      toast.success(i18n.t("users.toasts.deleted"));
      setReload((n) => n + 1);
    } catch (err) {
      toastError(err);
    }
    setDeletingUser(null);
  };

  // "Pausar recebimento de leads": the person leaves the round of new leads and conversations (User.acceptsNewTickets)
  const togglePause = async (row) => {
    const pausing = row.acceptsNewTickets !== false;
    const ok = await confirmDialog({
      title: pausing ? `Pausar ${row.name}?` : `Retomar ${row.name}?`,
      message: pausing
        ? "A pessoa deixa de receber leads e conversas novas pelo rodízio. O que ela já tem continua com ela."
        : "A pessoa volta a receber leads e conversas novas pelo rodízio.",
      confirmText: pausing ? "Pausar" : "Retomar",
    });
    if (!ok) return;
    try {
      await api.put(`/users/${row.id}`, { acceptsNewTickets: !pausing });
      setUsers((list) => list.map((u) => (u.id === row.id ? { ...u, acceptsNewTickets: !pausing } : u)));
      toast.success(pausing ? `${row.name} não recebe leads novos até ser retomado.` : `${row.name} volta a receber leads.`);
    } catch (err) {
      toastError(err);
    }
  };

  const sum = (k) => users.reduce((t, u) => t + Number((u.stats && u.stats[k]) || 0), 0);
  const filtered = !!(searchParam || poloId || role);

  return (
    <MainContainer>
      <ConfirmationModal
        title={deletingUser && `${i18n.t("users.confirmationModal.deleteTitle")} ${deletingUser.name}?`}
        open={!!deletingUser}
        onClose={() => setDeletingUser(null)}
        onConfirm={() => handleDeleteUser(deletingUser.id)}
      >
        {i18n.t("users.confirmationModal.deleteMessage")}
      </ConfirmationModal>
      <UserModal open={userModalOpen} onClose={() => { setSelectedUser(null); setUserModalOpen(false); }} aria-labelledby="form-dialog-title" userId={selectedUser && selectedUser.id} />
      <TransferDialog open={!!transferFrom} from={transferFrom} users={users.filter(canChange)} onClose={() => setTransferFrom(null)} onDone={() => setReload((n) => n + 1)} />
      <InviteStaffDialog open={inviteOpen} onClose={() => setInviteOpen(false)} options={invites} onInvited={() => { loadInvites(); setReload((n) => n + 1); }} />
      <InviteStaffDialog open={!!resent} onClose={() => setResent(null)} result={resent} />
      <MainHeader>
        <Title>{i18n.t("users.title")}</Title>
        <MainHeaderButtonsWrapper>
          {invites && <Button variant="outlined" color="primary" onClick={() => setInviteOpen(true)}>Convidar</Button>}
          <Button variant="contained" color="primary" onClick={() => { setSelectedUser(null); setUserModalOpen(true); }}>{i18n.t("users.buttons.add")}</Button>
        </MainHeaderButtonsWrapper>
      </MainHeader>
      <div className={classes.filters}>
        <TextField className={classes.field} size="small" variant="outlined" placeholder="Buscar por nome ou e-mail" type="search" value={searchParam}
          onChange={(e) => setSearchParam(e.target.value)} inputProps={{ "aria-label": "Buscar por nome ou e-mail" }}
          InputProps={{ startAdornment: (<InputAdornment position="start"><SearchIcon style={{ color: "gray" }} /></InputAdornment>) }} />
        <TextField className={classes.field} select size="small" variant="outlined" label="Polo" value={poloId} onChange={(e) => setPoloId(e.target.value)}>
          <MenuItem value="">Todos os polos</MenuItem>
          {polos.map((p) => (<MenuItem key={p.id} value={String(p.id)}>{p.name}</MenuItem>))}
          <MenuItem value="none">Sem polo</MenuItem>
        </TextField>
        <TextField className={classes.field} select size="small" variant="outlined" label="Perfil" value={role} onChange={(e) => setRole(e.target.value)}>
          {ROLES.map((r) => (<MenuItem key={r.value} value={r.value}>{r.label}</MenuItem>))}
        </TextField>
        <TextField className={classes.field} select size="small" variant="outlined" label="Mês" value={month} onChange={(e) => setMonth(e.target.value)}>
          {months.map((m) => (<MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>))}
        </TextField>
      </div>
      {!error && !loading && users.length > 0 && (
        <div className={classes.totals} aria-label="Totais da equipe no mês">
          <div className={classes.total}><div className={classes.totalLabel}>Matrículas no mês</div><div className={classes.totalValue}>{sum("enrollments")}</div></div>
          <div className={classes.total}><div className={classes.totalLabel}>Taxa paga no mês</div><div className={classes.totalValue}>{money(sum("feePaid"))}</div></div>
          <div className={classes.total}><div className={classes.totalLabel}>Leads em aberto nas carteiras</div><div className={classes.totalValue}>{sum("portfolio")}</div></div>
        </div>
      )}
      <Paper className={classes.mainPaper} variant="outlined">
        <TeamTable
          loading={loading}
          error={error}
          onRetry={() => setReload((n) => n + 1)}
          users={users}
          filtered={filtered}
          onClearFilters={() => { setSearchParam(""); setPoloId(""); setRole(""); }}
          onAdd={() => { setSelectedUser(null); setUserModalOpen(true); }}
          canChange={canChange}
          canDelete={isStrictAdmin(me)}
          pendingOf={pendingOf}
          onResend={resend}
          resending={resending}
          onEdit={(u) => { setSelectedUser(u); setUserModalOpen(true); }}
          onDelete={(u) => setDeletingUser(u)}
          onTransfer={(u) => setTransferFrom(u)}
          onTogglePause={togglePause}
          onStats={() => history.push("/estatisticas")}
        />
      </Paper>
    </MainContainer>
  );
};

export default Users;
