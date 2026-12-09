import React from "react";

import { num, useAnalytics } from "./kit";
import { GlowPanel, GlowRank, GlowStat, rankRows } from "../peak";

// Tutoria in numbers (GET /analytics/tutoria): the students followed, without contact, at risk, re-enrolled, where the onboarding stops
// and each tutor. Used by Estatísticas → Tutoria (pages/Statistics/TutoriaStats.js) in both the screen of always and the new one.
const Failed = ({ onRetry }) => <GlowPanel error onRetry={onRetry} />;

export const Tutoring = ({ params }) => {
  const { data, loading, error, reload } = useAnalytics("/analytics/tutoria", params);
  if (error && !data) return <Failed onRetry={reload} />;
  const d = data || { totals: {}, onboardingStalled: [], tutors: [] };
  const t = d.totals || {};
  const wait = loading && !data;
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="pk-grid">
        <GlowStat id="students" label="Alunos acompanhados" loading={wait} value={num(t.students)} hint={`${num(t.onboardingOpen)} em ambientação`} />
        <GlowStat id="noContact" label={`Sem contato há ${d.noContactDays || 7} dias`} tone={t.noContact ? "warn" : undefined} loading={wait} value={num(t.noContact)} hint="Nenhuma mensagem do tutor" />
        <GlowStat id="atRisk" label="Risco de evasão" tone={t.atRisk ? "bad" : undefined} loading={wait} value={num(t.atRisk)} hint={`${num(t.atRiskWithFee)} com taxa em aberto`} />
        <GlowStat id="reenrolled" label="Rematrículas" tone="good" loading={wait} value={num(t.reenrolled)} hint="No período" />
      </div>
      <div className="pk-grid-wide">
        <GlowPanel tone="warn" title="Onde a ambientação para" sub="Alunos com a etapa ainda aberta" loading={wait} empty={!d.onboardingStalled.some((s) => s.n)} emptyText="Nenhuma etapa da ambientação parada.">
          <GlowRank rows={rankRows(d.onboardingStalled.filter((s) => s.n), "label", "n")} />
        </GlowPanel>
        <GlowPanel title="Cada tutor" loading={wait} empty={!d.tutors.length} emptyText="Nenhum tutor com alunos.">
          <table className="pk-table pk-stack">
            <thead><tr><th>Tutor</th><th className="r">Alunos</th><th className="r">Sem contato</th><th className="r">Em risco</th><th className="r">Rematrículas</th><th className="r">NPS</th></tr></thead>
            <tbody>
              {d.tutors.map((r) => (
                <tr key={r.tutorId}>
                  <td data-main="1" style={{ fontWeight: 600 }}>{r.name}</td>
                  <td className="r" data-label="Alunos">{num(r.students)}</td>
                  <td className="r" data-label="Sem contato" style={{ color: r.noContact ? "var(--pk-warn)" : undefined }}>{num(r.noContact)}</td>
                  <td className="r" data-label="Em risco" style={{ color: r.atRisk ? "var(--pk-bad)" : undefined }}>{num(r.atRisk)}</td>
                  <td className="r" data-label="Rematrículas">{num(r.reenrolled)}</td>
                  <td className="r" data-label="NPS">{r.nps && r.nps.avg !== undefined && r.nps.avg !== null ? String(Math.round(r.nps.avg * 10) / 10).replace(".", ",") : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </GlowPanel>
      </div>
    </div>
  );
};
