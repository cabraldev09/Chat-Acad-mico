import React, { useRef, useState } from "react";
import { Button, Typography } from "@material-ui/core";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { downloadFile } from "../../utils/saveBlob";
import { confirmDialog } from "../../components/ConfirmDialog";
import { ErrorState } from "../../components/ui";
import { SetCard } from "./ui";

// Configurações > Backup do catálogo (só o administrador). Exporta o que teria de ser enviado de novo num servidor e num banco novos
// (cursos, grades, polos, filas, agentes, fluxos, modelos de proposta, configurações sem senhas nem chaves) e importa esse arquivo.
// A importação primeiro simula e mostra o resumo; só grava depois da confirmação, e nunca altera o que já existe.

const TABLES = {
  Institutions: "Universidades", InstitutionSettings: "Ajustes por universidade", Polos: "Polos", PoloInstitutions: "Universidades dos polos",
  PoloCoverages: "Cidades atendidas", Queues: "Filas", Tags: "Etiquetas", QuickAnswers: "Respostas rápidas", LeadStages: "Etapas do funil",
  Courses: "Cursos", CourseCohorts: "Turmas", CourseRegulations: "Regras dos cursos", CourseMaterials: "Prints dos cursos",
  CommercialGrades: "Grades", RegulatoryNorms: "Normas", AiAgents: "Agentes de IA", AiRules: "Regras dos agentes", KbDocuments: "Base de conhecimento",
  ChatFlows: "Fluxos", ChatFlowVersions: "Versões dos fluxos", ProposalTemplates: "Modelos de proposta", ProposalTemplateInstitutions: "Universidades dos modelos",
  Settings: "Configurações",
};
const MAX_MB = 100;
const n = (v) => Number(v || 0).toLocaleString("pt-BR");
const hint = { fontSize: 12.5, opacity: 0.75, lineHeight: 1.5 };
const table = { width: "100%", borderCollapse: "collapse", fontSize: 13.5 };
const cell = { padding: "6px 8px", borderTop: "1px solid var(--line)", textAlign: "left" };
const num = { ...cell, textAlign: "right", fontVariantNumeric: "tabular-nums" };
const btn = { minHeight: 40, textTransform: "none" };

export const Summary = ({ data }) => {
  const rows = Object.entries(data.tables || {}).filter(([, s]) => s.created || s.skipped || (s.errors || []).length);
  const errors = rows.flatMap(([t, s]) => (s.errors || []).map((e) => `${TABLES[t] || t}: ${e}`));
  const created = rows.reduce((a, [, s]) => a + (s.created || 0), 0);
  if (!rows.length) return <div style={hint}>O arquivo não tem nenhum registro.</div>;
  return (
    <div style={{ display: "grid", gap: 8, minWidth: 0 }}>
      <Typography style={{ fontWeight: 700 }}>
        {data.dryRun ? (created ? `${n(created)} registros seriam criados` : "Nada novo: tudo já existe neste sistema") : `${n(created)} registros criados`}
      </Typography>
      <div style={{ overflowX: "auto" }}>
        <table style={table} className="pk-stack">
          <thead><tr><th style={cell}>Parte</th><th style={num}>{data.dryRun ? "A criar" : "Criados"}</th><th style={num}>Já existem</th><th style={num}>Erros</th></tr></thead>
          <tbody>
            {rows.map(([t, s]) => (
              <tr key={t}><td style={cell} data-main="1">{TABLES[t] || t}</td><td style={num} data-label={data.dryRun ? "A criar" : "Criados"}>{n(s.created)}</td><td style={num} data-label="Já existem">{n(s.skipped)}</td><td style={num} data-label="Erros">{n((s.errors || []).length)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={hint}>
        Arquivos: {n(data.files && data.files.copied)} {data.dryRun ? "a copiar" : "copiados"}, {n(data.files && data.files.skipped)} já existiam
        {data.files && data.files.missing ? `, ${n(data.files.missing)} não estão no arquivo` : ""}.
      </div>
      {errors.length > 0 && (
        <details>
          <summary style={{ ...hint, cursor: "pointer" }}>Ver os {n(errors.length)} erros</summary>
          <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 12.5, overflowWrap: "anywhere" }}>{errors.slice(0, 100).map((e, i) => <li key={i}>{e}</li>)}</ul>
        </details>
      )}
    </div>
  );
};

const CatalogBackup = () => {
  const inputRef = useRef(null);
  const [exporting, setExporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(null);

  const exportCatalog = async () => {
    setExporting(true);
    const ok = await downloadFile("/catalog/export", undefined, "catalogo.zip");
    setExporting(false);
    if (ok) toast.success("Catálogo exportado. Guarde o arquivo fora do servidor.");
  };

  const send = (file, dryRun) => {
    const form = new FormData();
    form.append("file", file);
    return api.post(`/catalog/import${dryRun ? "?dryRun=1" : ""}`, form, { timeout: 10 * 60 * 1000 });
  };

  const importCatalog = async (file) => {
    setResult(null);
    setFailed(null);
    if (!/\.zip$/i.test(file.name)) { toast.error("Escolha o arquivo .zip gerado em Exportar catálogo."); return; }
    if (file.size > MAX_MB * 1024 * 1024) { toast.error(`O arquivo passa de ${MAX_MB} MB. Veja docs/MIGRACAO.md para copiar os arquivos à parte.`); return; }
    setBusy(true);
    try {
      const { data: dry } = await send(file, true);
      setResult(dry);
      const created = Object.values(dry.tables || {}).reduce((a, s) => a + (s.created || 0), 0);
      const copies = (dry.files && dry.files.copied) || 0;
      if (!created && !copies) { setBusy(false); return; }
      const ok = await confirmDialog({
        title: "Importar o catálogo?",
        message: `${n(created)} registros e ${n(copies)} arquivos serão criados. O que já existe neste sistema não muda. Agentes de IA chegam desligados e fluxos como rascunho.`,
        confirmText: "Importar",
      });
      if (!ok) { setBusy(false); return; }
      const { data } = await send(file, false);
      setResult(data);
      toast.success("Catálogo importado.");
    } catch (err) {
      setFailed("Nada foi gravado. Confira o arquivo e tente de novo.");
      toastError(err);
    }
    setBusy(false);
  };

  const onPick = (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (file) importCatalog(file);
  };

  return (
    <SetCard title="Backup do catálogo" sub="Cursos, grades, polos, filas, etiquetas, agentes, fluxos, modelos de proposta e configurações. Sem pessoas, conversas, senhas nem chaves.">
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Button variant="contained" color="primary" disableElevation style={btn} disabled={exporting || busy} onClick={exportCatalog}>
          {exporting ? "Exportando..." : "Exportar catálogo"}
        </Button>
        <Button variant="outlined" style={btn} disabled={busy || exporting} onClick={() => inputRef.current && inputRef.current.click()}>
          {busy ? "Conferindo..." : "Importar catálogo"}
        </Button>
        <input ref={inputRef} type="file" accept=".zip,application/zip" hidden onChange={onPick} aria-label="Arquivo do catálogo" />
      </div>
      <div style={hint}>
        A importação primeiro mostra o que seria criado e só grava depois da sua confirmação. Ela cria só o que falta e nunca altera o que já existe.
        Arquivo de até {MAX_MB} MB. Para trocar de servidor ou de banco, siga docs/MIGRACAO.md: este arquivo é uma segurança a mais, não substitui o backup completo.
      </div>
      {failed && !result && <ErrorState compact title="Não foi possível importar." text={failed} />}
      {result && <Summary data={result} />}
    </SetCard>
  );
};

export default CatalogBackup;
