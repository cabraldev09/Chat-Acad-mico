import React from "react";
import { Link } from "react-router-dom";
import { CheckCheck, Clock, Headphones, History, Hourglass, MessagesSquare, Timer } from "lucide-react";

import { Block, DataTable, DayBars, Heatmap, ShareList, Stat, duration, durationOr, nf, t } from "./parts";

const CHANNEL = { whatsapp: "WhatsApp", whatsapp_cloud: "WhatsApp oficial", instagram: "Instagram", telegram: "Telegram", webchat: "Chat do site", facebook: "Messenger" };
const channelName = (c) => CHANNEL[c] || c || "Outro";

const minutesOf = (secs) => (secs === null || secs === undefined ? null : Math.round(Number(secs) / 6) / 10);
const minutesText = (m) => `${String(m).replace(".", ",")} min`;

// T03, aba Atendimento: os números das conversas de clientes do período (data = a resposta de GET /painel/atendimento)
const Atendimento = ({ data, state }) => {
  const d = data || {};
  const totals = d.totals || {};
  const loading = state.loading;
  const blockState = state;
  const nothing = !loading && !state.error && !totals.started;
  const tableCols = (kind) => [
    { key: "name", label: t("att.col.name") },
    { key: "started", label: t("att.col.started"), num: true, render: (r) => nf(r.started) },
    { key: "finished", label: t("att.col.finished"), num: true, render: (r) => nf(r.finished) },
    { key: "inProgress", label: t("att.col.inProgress"), num: true, render: (r) => nf(r.inProgress) },
    { key: "waiting", label: t("att.col.waiting"), num: true, render: (r) => nf(r.waiting) },
    { key: "reply", label: t("att.col.reply"), num: true, render: (r) => durationOr(r.avgReplySeconds) },
    { key: "start", label: t("att.col.start"), num: true, render: (r) => durationOr(r.avgStartSeconds) },
    { key: "duration", label: t("att.col.duration"), num: true, render: (r) => durationOr(r.avgDurationSeconds) },
  ].map((c) => ({ ...c, kind }));
  const live = d.live || [];
  const statusChip = (s) => (s === "pending"
    ? <span className="v2-chip" data-tone="warn"><Hourglass size={12} aria-hidden="true" />{t("att.statusPending")}</span>
    : <span className="v2-chip" data-tone="info"><Headphones size={12} aria-hidden="true" />{t("att.statusOpen")}</span>);

  return (
    <div className="pn-grid">
      <Stat id="started" icon={MessagesSquare} label={t("att.started")} value={nf(totals.started)} hint={t("att.startedHint")} loading={loading} />
      <Stat id="finished" icon={CheckCheck} label={t("att.finished")} value={nf(totals.finished)} hint={t("att.finishedHint")} loading={loading} />
      <Stat id="inProgress" icon={Headphones} label={t("att.inProgress")} value={nf(totals.inProgress)} hint={t("att.inProgressHint")} loading={loading} />
      <Stat id="waiting" icon={Hourglass} label={t("att.waiting")} value={nf(totals.waiting)} hint={t("att.waitingHint")} loading={loading} />

      <Stat id="reply" span={4} small icon={Timer} label={t("att.reply")} value={durationOr(totals.avgReplySeconds)} hint={t("att.replyHint")} loading={loading} />
      <Stat id="start" span={4} small icon={Clock} label={t("att.start")} value={durationOr(totals.avgStartSeconds)} hint={t("att.startHint")} loading={loading} />
      <Stat id="duration" span={4} small icon={History} label={t("att.duration")} value={durationOr(totals.avgDurationSeconds)} hint={t("att.durationHint")} loading={loading} />

      <Block id="per-day" title={t("att.perDay")} hint={t("att.perDayHint")} state={blockState} empty={nothing}>
        <DayBars rows={d.perDay || []} pick={(r) => r.started} label={t("att.perDay")} />
      </Block>
      <Block id="heat" title={t("att.heat")} hint={t("att.heatHint")} state={blockState} empty={nothing}>
        <Heatmap grid={d.heat || []} />
      </Block>
      <Block id="reply-heat" title={t("att.replyHeat")} hint={t("att.replyHeatHint")} state={blockState} empty={!loading && !state.error && !(d.replyHeat || []).some((row) => row.some((n) => n > 0))}>
        <Heatmap grid={d.replyHeat || []} label="att.replyHeat" peakKey="att.replyHeatPeak" />
      </Block>

      <Block id="reply-by-day" title={t("att.replyByDay")} hint={t("att.replyByDayHint")} state={blockState} empty={!loading && !state.error && !(d.replyByDay || []).some((r) => r.avgReplySeconds !== null)}>
        <DayBars rows={d.replyByDay || []} pick={(r) => minutesOf(r.avgReplySeconds)} format={minutesText} label={t("att.replyByDay")} />
      </Block>
      <Block id="start-by-day" title={t("att.startByDay")} hint={t("att.startByDayHint")} state={blockState} empty={!loading && !state.error && !(d.perDay || []).some((r) => r.avgStartSeconds !== null)}>
        <DayBars rows={d.perDay || []} pick={(r) => minutesOf(r.avgStartSeconds)} format={minutesText} label={t("att.startByDay")} />
      </Block>

      <Block id="by-queue" span={3} title={t("att.byQueue")} hint={t("att.byQueueHint")} state={blockState} empty={nothing}>
        <ShareList rows={d.byQueue || []} />
      </Block>
      <Block id="by-user" span={3} title={t("att.byUser")} hint={t("att.byUserHint")} state={blockState} empty={nothing}>
        <ShareList rows={d.byUser || []} />
      </Block>
      <Block id="by-connection" span={3} title={t("att.byConnection")} hint={t("att.byConnectionHint")} state={blockState} empty={nothing}>
        <ShareList rows={d.byConnection || []} />
      </Block>
      <Block id="by-channel" span={3} title={t("att.byChannel")} hint={t("att.byChannelHint")} state={blockState} empty={nothing}>
        <ShareList rows={(d.byChannel || []).map((r) => ({ ...r, name: channelName(r.channel) }))} />
      </Block>

      <Block id="queues" span={12} title={t("att.queues")} state={blockState} empty={nothing}>
        <DataTable caption={t("att.queues")} columns={tableCols("queue")} rows={d.byQueue || []} rowKey={(r) => `q${r.id ?? "none"}`} />
      </Block>
      <Block id="users" span={12} title={t("att.users")} state={blockState} empty={nothing}>
        <DataTable caption={t("att.users")} columns={tableCols("user")} rows={d.byUser || []} rowKey={(r) => `u${r.id ?? "none"}`} />
      </Block>

      <Block id="live" span={12} title={t("att.live")} hint={t("att.liveHint")} state={blockState} empty={!loading && !state.error && !live.length ? t("att.liveEmpty") : false}>
        <DataTable
          caption={t("att.live")}
          rowKey={(r) => r.ticketId}
          rows={live}
          columns={[
            { key: "contact", label: t("att.col.contact"), render: (r) => r.contactName },
            { key: "queue", label: t("att.col.queue"), render: (r) => r.queueName },
            { key: "status", label: t("att.col.status"), render: (r) => statusChip(r.status) },
            { key: "user", label: t("att.col.user"), render: (r) => r.userName || t("att.nobody") },
            { key: "code", label: t("att.col.code"), num: true, render: (r) => `#${r.ticketId}` },
            { key: "wait", label: t("att.col.wait"), num: true, render: (r) => duration(r.waitingSeconds) || "0 s" },
            { key: "duration", label: t("att.col.duration"), num: true, render: (r) => duration(r.durationSeconds) || "0 s" },
            { key: "open", label: t("att.col.open"), render: (r) => <Link className="pn-btn pn-btn-quiet v2-touch" to={`/tickets/${r.ticketId}`} aria-label={t("att.openConversation", { code: `#${r.ticketId}` })}>{t("att.col.open")}</Link> },
          ]}
        />
      </Block>
    </div>
  );
};

export default Atendimento;
