import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";
import { format, parseISO } from "date-fns";

import MainContainer from "../../../components/MainContainer";
import MainHeader from "../../../components/MainHeader";
import Title from "../../../components/Title";
import ChannelIcon, { CHANNELS } from "../../../components/ChannelIcon";
import { confirmDialog } from "../../../components/ConfirmDialog";
import HistoryChoiceDialog, { historyChoiceText } from "../../../components/HistoryChoiceDialog";
import WhatsAppModal from "../../../components/WhatsAppModal";
import InstagramHealth from "../../../components/InstagramHealth";
import InstagramModeration from "../../../components/InstagramModeration";
import { AuthContext } from "../../../context/Auth/AuthContext";
import { WhatsAppsContext } from "../../../context/WhatsApp/WhatsAppsContext";
import api from "../../../services/api";
import openSocket from "../../../services/socket-io";
import toastError from "../../../errors/toastError";
import { i18n } from "../../../translate/i18n";
import { accessLevel, canOperateRetention, isManager, isOwnQrNumber, isStrictAdmin } from "../../../utils/access";
import InstagramDialog from "../InstagramDialog";
import FacebookDialog from "../FacebookDialog";
import MyNumberDialog from "../MyNumberDialog";
import ConnectDialog from "./ConnectDialog";
import DetailDialog from "./DetailDialog";
import { filterByName, healthOf, KEEP_ONLINE_TIPS, nextAction, statusOf, unstableNote } from "./catalog";

// T02 Conexões (ESP-025, chave ui_v2_conexoes): a tela nova. Resumo de saúde, lista com o estado em texto, "Conectar canal" (catálogo em modal) e o
// detalhe de cada canal. As mesmas permissões da tela de sempre: a gestão vê e conecta tudo (a coordenação, o que é do seu polo, como o servidor já
// entrega); quem não é da gestão vê só o próprio número por QR Code e o cartão "Conectar meu WhatsApp". O servidor confere tudo de novo.

const ConnectionsV2 = () => {
  const { whatsApps: all, loading, error, reload } = useContext(WhatsAppsContext);
  const { user } = useContext(AuthContext);
  const manager = isManager(user);
  const systemAdmin = isStrictAdmin(user);
  const list = useMemo(() => (manager ? all || [] : (all || []).filter((w) => isOwnQrNumber(user, w))), [all, manager, user]);
  const canManage = useCallback((w) => manager || isOwnQrNumber(user, w), [manager, user]);
  // o QR Code só vai para o administrador e para o dono do número (o servidor não o entrega a outros)
  const canReadQr = useCallback((w) => systemAdmin || isOwnQrNumber(user, w), [systemAdmin, user]);
  const coordination = accessLevel(user) === "coordenacao";
  const health = healthOf(list);

  const [connectOpen, setConnectOpen] = useState(false);
  const [detailId, setDetailId] = useState(null);
  const [editing, setEditing] = useState(null);
  const [myDialog, setMyDialog] = useState(null);
  const [igDialog, setIgDialog] = useState({ open: false, whatsApp: null });
  // o app do Facebook (e o ID do Cadastro Incorporado do WhatsApp oficial): só o administrador configura
  const [fbSetup, setFbSetup] = useState(false);
  const [igHealth, setIgHealth] = useState(null);
  const [igModeration, setIgModeration] = useState(null);
  const [history, setHistory] = useState(null);
  const [copying, setCopying] = useState({});
  const [connecting, setConnecting] = useState(false);
  const detail = list.find((w) => w.id === detailId) || null;
  const [search, setSearch] = useState("");
  const shown = filterByName(list, search);
  // o número do setor de relacionamento (escolhido em Retenção › Configurar) e a chave da cópia das conversas do celular
  const [relationshipId, setRelationshipId] = useState(0);
  const [copyOn, setCopyOn] = useState(null);
  useEffect(() => {
    if (!canOperateRetention(user)) return;
    api.get("/retention/config").then(({ data }) => setRelationshipId((data.relationship && data.relationship.whatsappId) || 0)).catch(() => undefined);
  }, [user]);
  useEffect(() => {
    if (!manager) return;
    api.get("/settings").then(({ data }) => { const row = (data || []).find((x) => x.key === "whatsapp_copy_enabled"); setCopyOn(!row || row.value !== "false"); }).catch(() => setCopyOn(null));
  }, [manager]);
  const toggleCopy = async (on) => {
    try {
      await api.put("/settings/whatsapp_copy_enabled", { value: on ? "true" : "false" });
      setCopyOn(on);
      toast.success(on ? "A cópia das conversas do celular está ligada." : "A cópia das conversas do celular está desligada.");
    } catch (err) { toastError(err); }
  };

  // a volta do login do Instagram feita na mesma página (janelinha bloqueada): o resultado vem no endereço
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const r = q.get("instagram");
    if (!r) return;
    if (r === "ok") toast.success("Instagram conectado. As conversas do Direct já chegam aqui.");
    else toast.error(q.get("motivo") || "Não foi possível conectar o Instagram.");
    window.history.replaceState({}, "", window.location.pathname);
  }, []);

  // o andamento de "trazer o histórico do celular": aviso quando termina
  useEffect(() => {
    const socket = openSocket();
    socket.on("historyImport", (d) => {
      setCopying((prev) => ({ ...prev, [d.whatsappId]: d.finished ? null : { done: d.done, total: d.total } }));
      const mine = user && (d.userId === user.id || !d.userId);
      if (!d.finished || !mine) return;
      if (!d.ok) {
        const text = i18n.t(`backendErrors.${d.message}`);
        toast.error(text && !text.startsWith("backendErrors.") ? text : "Não foi possível copiar as conversas.");
        return;
      }
      const whole = d.considered === undefined || d.chats >= d.considered;
      (whole ? toast.success : toast.warning)(`“${d.connection}”: ${d.text || `${d.chats} conversas copiadas`} (${d.newConversations} novas, ${d.messages} mensagens).`, { autoClose: 15000 });
    });
    return () => socket.disconnect();
  }, [user]);

  const onHistory = async (w) => {
    if (manager) { setHistory(w); return; }
    if (w.historyMode === "none") { toast.info("Este número traz só mensagens novas. Para trazer o histórico, peça à gestão para mudar a escolha."); return; }
    try {
      await api.post(`/whatsapp/${w.id}/import-history`, {});
      setCopying((p) => ({ ...p, [w.id]: { done: 0, total: 0 } }));
      toast.info("Copiando as conversas do WhatsApp. Pode continuar usando o sistema, aviso quando terminar.");
    } catch (err) { toastError(err); }
  };
  const onEraseCopy = async (w) => {
    if (!(await confirmDialog({ title: "Apagar o que foi copiado?", message: `As conversas copiadas do celular de "${w.name}" que ninguém usou saem do sistema, com as mensagens. As conversas em atendimento ficam.`, confirmText: "Apagar a cópia", tone: "danger" }))) return;
    try { const { data } = await api.delete(`/whatsapp/${w.id}/copied-history`); toast.success(`${data.conversations} conversas copiadas apagadas.`); } catch (err) { toastError(err); }
  };
  const onEdit = (w) => { if (manager) setEditing(w); else setMyDialog(w); };

  const connectMine = async () => {
    setConnecting(true);
    try {
      const { data } = await api.post("/whatsapp/mine");
      toast.success("Número criado. Leia o QR Code com o WhatsApp do seu celular.");
      setDetailId(data.id);
    } catch (err) { toastError(err); }
    setConnecting(false);
  };

  return (
    <MainContainer>
      <MainHeader>
        <Title>{i18n.t("connections.title")}</Title>
      </MainHeader>
      <div className="cx-screen v2-screen" data-testid="connections-v2">
        <div className="cx-head">
          <p className="cx-note" style={{ maxWidth: 560 }}>Os canais por onde a equipe conversa com os alunos. {manager ? "Conecte um novo em poucos passos." : "Aqui fica o seu número do WhatsApp."}</p>
          {manager && (loading || list.length > 0) && <button type="button" className="cx-btn cx-btn--primary" onClick={() => setConnectOpen(true)}>Conectar canal</button>}
        </div>

        {!loading && list.length > 0 && (
          <div className="cx-health" role="group" aria-label="Resumo dos canais">
            <div className="cx-stat"><b>{health.total}</b><span>{health.total === 1 ? "canal" : "canais"}</span></div>
            <div className="cx-stat"><b>{health.connected}</b><span>conectado{health.connected === 1 ? "" : "s"}</span></div>
            <div className="cx-stat"><b>{health.problem}</b><span>com problema</span></div>
            {health.connecting > 0 && <div className="cx-stat"><b>{health.connecting}</b><span>conectando ou aguardando QR</span></div>}
            {health.warned > 0 && <div className="cx-stat"><b>{health.warned}</b><span>com aviso de qualidade</span></div>}
          </div>
        )}

        {manager && copyOn !== null && (
          <label className="cx-switch">
            <input type="checkbox" role="switch" checked={copyOn} onChange={(e) => toggleCopy(e.target.checked)} />
            <span>Copiar as conversas do celular ao conectar um número por QR Code (e as anteriores ao rolar a conversa)</span>
          </label>
        )}

        {loading ? (
          <ul className="cx-list" aria-busy="true" aria-label="Carregando os canais"><li className="cx-skel" /><li className="cx-skel" /><li className="cx-skel" /></ul>
        ) : error && list.length === 0 ? (
          <div className="cx-empty" role="alert" data-testid="cx-error">
            <b>Não foi possível carregar os canais</b>
            <span>Confira a conexão com a internet e tente de novo.</span>
            <button type="button" className="cx-btn cx-btn--primary" onClick={() => reload && reload()}>Tentar de novo</button>
          </div>
        ) : list.length === 0 ? (
          <div className="cx-empty" data-testid="cx-empty">
            <b>Nenhum canal conectado</b>
            {manager ? (
              <>
                <span>Conecte o primeiro canal para começar a atender.</span>
                <button type="button" className="cx-btn cx-btn--primary" onClick={() => setConnectOpen(true)}>Conectar canal</button>
              </>
            ) : (
              <>
                <span>Use o seu próprio número para atender pelo sistema. Você lê o QR Code com o WhatsApp do seu celular, como no WhatsApp Web. É uma conexão não oficial: evite mandar a mesma mensagem para muita gente.</span>
                <button type="button" className="cx-btn cx-btn--primary" disabled={connecting} onClick={connectMine}>{connecting ? "Criando…" : "Conectar meu WhatsApp"}</button>
              </>
            )}
          </div>
        ) : (
          <>
            {list.length > 1 && (
              <div className="cx-field" style={{ maxWidth: 360 }}>
                <label htmlFor="cx-list-search">Buscar pelo nome</label>
                <input id="cx-list-search" type="search" value={search} onChange={(e) => { const v = e.target.value; setSearch(v); }} />
                {search.trim() && <small role="status">{shown.length === 0 ? "Nenhum canal com esse nome." : `${shown.length} de ${list.length} canais`}</small>}
              </div>
            )}
            <ul className="cx-list">
            {shown.map((w) => {
              const st = statusOf(w);
              const hint = nextAction(w);
              return (
                <li key={w.id} className="cx-row" data-testid={`cx-row-${w.id}`}>
                  <ChannelIcon channel={w.channel} size={28} />
                  <div className="cx-row__main">
                    <span className="cx-row__name">{w.name}</span>
                    <span className="cx-row__sub">{(CHANNELS[w.channel || "whatsapp"] || CHANNELS.whatsapp).label}{w.owner && manager ? ` · número de ${w.owner.name}` : ""}{w.updatedAt ? ` · atualizado em ${format(parseISO(w.updatedAt), "dd/MM/yy HH:mm")}` : ""}</span>
                    <span>
                      <span className="v2-chip" data-tone={st.tone}>{st.text}</span>
                      {w.isDefault && <span className="v2-chip" data-tone="info" style={{ marginLeft: "var(--sp-1)" }} title="Número padrão do sistema">Número padrão</span>}
                      {relationshipId > 0 && w.id === relationshipId && <span className="v2-chip" data-tone="muted" style={{ marginLeft: "var(--sp-1)" }} title="Número do setor de relacionamento">Relacionamento</span>}
                    </span>
                    {(w.statusNote || hint) && st.tone !== "won" && <span className="cx-row__sub">{w.statusNote || hint}</span>}
                    {w.statusNote && st.tone === "won" && <span className="cx-row__sub">{w.statusNote}</span>}
                    {unstableNote(w) && <span className="cx-row__sub" role="status" data-testid={`cx-unstable-${w.id}`}>⚠ {unstableNote(w)}</span>}
                  </div>
                  <div className="cx-row__actions">
                    <button type="button" className="cx-btn" onClick={() => setDetailId(w.id)} aria-label={`${w.status === "qrcode" && canReadQr(w) ? "Ler QR Code" : "Detalhes"} de ${w.name}`}>{w.status === "qrcode" && canReadQr(w) ? "Ler QR Code" : "Detalhes"}</button>
                  </div>
                </li>
              );
            })}
            </ul>
          </>
        )}
        {list.some((w) => (w.channel || "whatsapp") === "whatsapp") && (
          <details className="cx-note" data-testid="cx-keep-online">
            <summary>Como manter o WhatsApp por QR Code conectado</summary>
            <ul>{KEEP_ONLINE_TIPS.map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
        )}
        <p className="cx-note">O WhatsApp desconecta os aparelhos vinculados quando o celular fica cerca de 14 dias sem internet. Abra o WhatsApp no celular pelo menos uma vez por semana.</p>
      </div>

      {manager && (
        <ConnectDialog
          open={connectOpen}
          onClose={() => setConnectOpen(false)}
          whatsApps={all || []}
          canConfigureMeta={systemAdmin}
          coordination={coordination}
          canReadQr={canReadQr}
          userId={user && user.id}
          onSetupInstagram={() => { setConnectOpen(false); setIgDialog({ open: true, whatsApp: null }); }}
          onSetupFacebook={() => { setConnectOpen(false); setFbSetup(true); }}
        />
      )}
      <DetailDialog
        whatsApp={detail}
        onClose={() => setDetailId(null)}
        canManage={detail ? canManage(detail) : false}
        canReadQr={detail ? canReadQr(detail) : false}
        isManager={manager}
        isSystemAdmin={systemAdmin}
        onEdit={onEdit}
        onHistory={onHistory}
        onEraseCopy={onEraseCopy}
        onInstagramHealth={setIgHealth}
        onInstagramModeration={setIgModeration}
        onInstagramLogin={(w) => setIgDialog({ open: true, whatsApp: w })}
        copying={detail ? copying[detail.id] : null}
        historyText={detail ? historyChoiceText(detail) : ""}
      />
      <HistoryChoiceDialog open={!!history} whatsapp={history} onClose={() => setHistory(null)} onSaved={(w, data) => { if (data && data.started) setCopying((p) => ({ ...p, [w.id]: { done: 0, total: 0 } })); }} />
      <WhatsAppModal open={!!editing} onClose={() => setEditing(null)} whatsAppId={editing && editing.id} onCreated={() => undefined} />
      <MyNumberDialog open={!!myDialog} whatsApp={myDialog} onClose={() => setMyDialog(null)} />
      {systemAdmin && <FacebookDialog open={fbSetup} canConfigure onClose={() => setFbSetup(false)} />}
      <InstagramDialog open={igDialog.open} whatsApp={igDialog.whatsApp} canConfigure={systemAdmin} onClose={() => setIgDialog({ open: false, whatsApp: null })} />
      <InstagramHealth whatsApp={igHealth} onClose={() => setIgHealth(null)} />
      <InstagramModeration whatsApp={igModeration} onClose={() => setIgModeration(null)} />
    </MainContainer>
  );
};

export default ConnectionsV2;
