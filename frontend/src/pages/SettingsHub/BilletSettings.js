import React, { useCallback, useEffect, useState } from "react";
import { Button, FormControlLabel, Switch, TextField, Typography } from "@material-ui/core";
import { toast } from "react-toastify";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { ErrorState } from "../../components/ui";
import { confirmDialog } from "../../components/ConfirmDialog";
import { SetCard, Fields, Fold, SaveBar } from "./ui";
import BrandLoader from "../../components/BrandLoader";
import BilletQrSettings from "./BilletQrSettings";
import { notifyBilletsChanged } from "../../hooks/useBilletsArea";

// Configurações > Boletos (ESP-021, só o administrador). A chave da área segue o plano da instalação enquanto ninguém a salvou (no plano
// "completo", o padrão, vem ligada: docs/PLANOS.md); as outras começam desligadas. Aqui ficam a chave da área, as situações do SIAA
// que contam como aluno ativo, como ler os PDFs, os modelos da Meta dos boletos, o termo de aceite da ficha e o registro do
// opt-in dos alunos atuais pela matrícula, e o ritmo e as variantes do envio pelo número QR do tutor (2C). O envio pelo número oficial e o
// e-mail (Parte 3) ainda não existem nesta versão.
const hint = { fontSize: 12.5, opacity: 0.75 };
const KIND_LABEL = { mensal: "Boleto do mês", lembrete: "Lembrete no vencimento", cobranca: "Mensalidade em aberto", confirmacao: "Confirmação do número" };

const Toggle = ({ label, checked, onChange, disabled }) => (
  <FormControlLabel style={{ margin: 0 }} control={<Switch color="primary" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />} label={label} />
);

export default function BilletSettings() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statuses, setStatuses] = useState("");
  const [rules, setRules] = useState({ rgm: "", amount: "", due: "" });
  const [names, setNames] = useState({});
  const [term, setTerm] = useState({ version: "", text: "" });
  const [docRef, setDocRef] = useState("");
  const [codes, setCodes] = useState({});
  const [keepDays, setKeepDays] = useState("");

  const fill = (d) => {
    setData(d);
    setStatuses((d.activeStatuses || []).join("\n"));
    setKeepDays(String(d.pdfRetentionDays || 7));
    setRules(d.parseRules || { rgm: "", amount: "", due: "" });
    setNames(Object.fromEntries(Object.keys(d.templateKinds || {}).map((k) => [k, (d.templates && d.templates[k] && d.templates[k].name) || ""])));
    setTerm({ version: d.financeTerm && !d.financeTerm.draft ? d.financeTerm.version : "", text: (d.financeTerm && d.financeTerm.text) || "" });
    setDocRef((cur) => cur || d.currentStudentsDoc || "");
    setCodes(Object.fromEntries((d.polos || []).map((p) => [p.id, p.siaaCode || ""])));
  };
  const load = useCallback(() => {
    setFailed(false);
    api.get("/billet-settings").then(({ data: d }) => fill(d)).catch((e) => { toastError(e); setFailed(true); });
  }, []);
  useEffect(() => { load(); }, [load]);

  const put = async (body, ok) => {
    setBusy(true);
    try {
      const { data: d } = await api.put("/billet-settings", body);
      fill(d);
      // o menu lateral desta tela refaz a checagem na hora (os outros conectados recebem o aviso do servidor)
      if (body.switches && body.switches.billets_enabled !== undefined) notifyBilletsChanged();
      if (ok) toast.success(ok);
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const setSwitch = async (key, on, ask) => {
    if (on && ask && !(await confirmDialog(ask))) return;
    put({ switches: { [key]: on } }, "Salvo.");
  };

  if (failed) return <ErrorState title="Não foi possível carregar os boletos." text="Nada foi alterado. Tente de novo." onRetry={load} />;
  if (!data) return <BrandLoader size={28} />;
  // a shorter retention erases at once every PDF already past the new limit (Auditor, G-02): said on the screen, and asked again on save
  const savedDays = data.pdfRetentionDays || 7;
  const fewerDays = Number(keepDays) > 0 && Number(keepDays) < savedDays;
  const saveKeepDays = async () => {
    if (fewerDays && !(await confirmDialog({ title: `Baixar a guarda de ${savedDays} para ${Number(keepDays)} dias?`, message: "Os PDFs que já passaram do novo prazo são apagados de uma vez, na próxima rodada (até 30 minutos). Valor, vencimento e histórico continuam. Isso não se desfaz.", confirmText: "Baixar e apagar" }))) return;
    put({ pdfRetentionDays: Number(keepDays) }, "Prazo salvo.");
  };

  const sw = data.switches || {};
  const fromPlan = (data.switchSources || {}).billets_enabled === "plano";
  const areaLabel = sw.billets_enabled ? (fromPlan ? "Ligada (padrão do plano)" : "Ligada") : (fromPlan ? "Desligada (padrão do plano)" : "Desligada");
  const statusesDirty = statuses.split("\n").map((s) => s.trim()).filter(Boolean).join("|") !== (data.activeStatuses || []).join("|");
  const rulesDirty = ["rgm", "amount", "due"].some((k) => (rules[k] || "") !== ((data.parseRules || {})[k] || ""));
  const namesDirty = Object.keys(data.templateKinds || {}).some((k) => (names[k] || "") !== ((data.templates && data.templates[k] && data.templates[k].name) || ""));
  const termDirty = !!term.version.trim() && (term.version.trim() !== data.financeTerm.version || term.text.trim() !== data.financeTerm.text);

  const codesDirty = (data.polos || []).some((p) => (codes[p.id] || "") !== (p.siaaCode || ""));
  const saveCodes = async () => {
    setBusy(true);
    try { const { data: d } = await api.put("/billet-settings/polo-codes", { codes }); fill(d); toast.success("Códigos salvos."); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  // the official number of the desk (secretaria) of each polo: one official connection of the polo, or none (the panel then says "sem canal")
  const saveDesk = async (poloId, value) => {
    setBusy(true);
    try { await api.put("/billet-settings/polo-desk", { poloId, whatsappId: value ? Number(value) : null }); toast.success("Número da secretaria salvo."); load(); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const saveTemplates = async () => {
    setBusy(true);
    try { await api.put("/billet-settings/templates", { templates: names }); toast.success("Modelos dos boletos conferidos e salvos."); load(); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const saveTerm = async () => {
    if (/^rascunho/i.test(term.version.trim())) { toast.error("A versão do termo aprovado não pode começar com “rascunho”."); return; }
    if (!(await confirmDialog({ title: `Salvar o termo versão ${term.version.trim()}?`, message: "Use só o texto que o dono aprovou. Uma versão salva não muda: para trocar o texto, salve uma versão nova.", confirmText: "Salvar termo" }))) return;
    setBusy(true);
    try { await api.post("/billet-settings/consent-term", { version: term.version.trim(), text: term.text.trim() }); toast.success("Termo salvo."); load(); } catch (e) { toastError(e); } finally { setBusy(false); }
  };
  const registerCurrent = async () => {
    setBusy(true);
    try {
      const { data: c } = await api.post("/billet-settings/current-students-opt-in", { confirm: false });
      if (!c.count) { toast.info("Nenhum aluno atual sem opt-in."); return; }
      const ok = await confirmDialog({
        title: `Registrar o opt-in de ${c.count} aluno(s)?`,
        message: `Vale para os alunos matriculados que ainda não têm opt-in nem o retiraram. A data é a da matrícula (ou a de hoje, se não houver). Documento: ${docRef.trim() || data.currentStudentsDoc}. Quem retirou o opt-in não é alterado.`,
        confirmText: "Registrar",
      });
      if (!ok) return;
      const { data: r } = await api.post("/billet-settings/current-students-opt-in", { confirm: true, expected: c.count, docRef: docRef.trim() || data.currentStudentsDoc });
      toast.success(`Opt-in registrado para ${r.registered} aluno(s).`);
      load();
    } catch (e) { toastError(e); } finally { setBusy(false); }
  };

  return (
    <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
      <SetCard title="Área de boletos" sub="Liga a tela Boletos no menu: importar a situação dos alunos e os PDFs, conferir e montar os lotes para a aprovação. O lote aprovado sai pelo número QR do tutor de cada aluno, numa fila espaçada.">
        <Toggle label={areaLabel} checked={sw.billets_enabled} disabled={busy}
          onChange={(on) => setSwitch("billets_enabled", on, { title: "Ligar a área de boletos?", message: "A administração e a coordenação passam a ver a tela Boletos. Nada é enviado aos alunos sem um lote aprovado.", confirmText: "Ligar" })} />
        {data.plan && (
          <div style={hint}>
            Plano da instalação: {data.plan.known ? data.plan.label : `“${data.plan.id}” (plano desconhecido)`}.
            {fromPlan ? " A chave segue o plano até alguém salvar; depois vale o que foi salvo." : " A chave já foi salva: vale o que foi salvo, não o plano."}
          </div>
        )}
        <div style={hint}>Aprovadores configurados no servidor: {data.approvers}{data.approvers ? "" : " (sem aprovador, nenhum lote pode ser enviado para aprovação)"}. {data.iAmApprover ? "Você é um dos aprovadores." : ""}</div>
      </SetCard>

      <SetCard title="Pagamento dos boletos" sub="Liga as ações do administrador sobre o pagamento de cada boleto: dar baixa (com a data e um motivo), marcar “pago informado” (vale 14 dias), pôr em análise, cancelar e desfazer a baixa. Tudo fica registrado no histórico do boleto. Um boleto pago, informado, em análise ou cancelado não sai no lote. A coordenação só avisa que o aluno diz ter pago. Sem uma fonte de baixa, nenhum boleto vira “pago” sozinho.">
        <Toggle label={sw.billets_payment_check_enabled ? "Ações de pagamento ligadas" : "Ações de pagamento desligadas"} checked={sw.billets_payment_check_enabled} disabled={busy}
          onChange={(on) => setSwitch("billets_payment_check_enabled", on, { title: "Ligar as ações de pagamento?", message: "O administrador passa a poder dar baixa, informar pagamento, pôr em análise e cancelar boletos, sempre com um motivo registrado. Um boleto pago ou em análise não sai no lote.", confirmText: "Ligar" })} />
      </SetCard>

      <SetCard title="Código de cada polo no SIAA" sub="O número que aparece no título da relação de alunos do SIAA (WACDREL19), por exemplo “Polo: 1893 - ...”. A importação confere a planilha contra este código: a de outro polo é recusada inteira.">
        {(data.polos || []).length === 0 ? <div style={hint}>Nenhum polo ativo.</div> : (
          <Fields>
            {data.polos.map((p) => (
              <TextField key={p.id} id={`siaa-polo-${p.id}`} variant="outlined" size="small" label={p.name} value={codes[p.id] || ""} disabled={busy} inputProps={{ inputMode: "numeric", maxLength: 10 }}
                onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setCodes((c) => ({ ...c, [p.id]: v })); }} />
            ))}
          </Fields>
        )}
        <SaveBar dirty={codesDirty} busy={busy} onSave={saveCodes} onDiscard={() => fill(data)} />
      </SetCard>

      <SetCard title="Número oficial da secretaria, por polo" sub="O número oficial (API da Meta) do polo que a secretaria dos boletos usa. Sem número escolhido, o painel do aluno mostra “sem canal” e não envia nada. Só entram números oficiais ligados às filas do polo.">
        {(data.polos || []).length === 0 ? <div style={hint}>Nenhum polo ativo.</div> : (
          <Fields>
            {data.polos.map((p) => (
              <TextField key={p.id} id={`desk-polo-${p.id}`} select variant="outlined" size="small" label={`${p.name} (secretaria)`} value={p.billetDeskWhatsappId || ""} disabled={busy}
                SelectProps={{ native: true }} InputLabelProps={{ shrink: true }}
                helperText={(p.officialNumbers || []).length ? "" : "Este polo não tem número oficial ligado às filas."}
                onChange={(e) => saveDesk(p.id, e.target.value)}>
                <option value="">Nenhum (sem canal)</option>
                {(p.officialNumbers || []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </TextField>
            ))}
          </Fields>
        )}
      </SetCard>

      <SetCard title="Guarda do PDF" sub="Quantos dias o PDF do boleto fica no servidor depois do vencimento ou do último envio (o que vier por último). Depois disso ele é apagado do servidor (e das próximas cópias de segurança): valor, vencimento e histórico continuam, mas o PDF não abre mais. Nunca é apagado enquanto o boleto espera envio. Padrão: 7 dias.">
        <TextField variant="outlined" size="small" type="number" label="Dias depois do vencimento ou do envio" value={keepDays} disabled={busy}
          inputProps={{ min: 1, max: 60, inputMode: "numeric" }} onChange={(e) => setKeepDays(e.target.value)} />
        {fewerDays && (
          <Typography color="error" style={{ fontSize: 12.5 }}>
            Prazo menor que o atual ({savedDays} dias): ao salvar, os PDFs que já passaram do novo prazo são apagados de uma vez, na próxima rodada (até 30 minutos). Isso não se desfaz.
          </Typography>
        )}
        <SaveBar dirty={keepDays !== String(savedDays)} busy={busy} onDiscard={() => setKeepDays(String(savedDays))} onSave={saveKeepDays} />
      </SetCard>

      <SetCard title="Aluno ativo" sub="As situações do SIAA que contam como aluno ativo, uma por linha: o código (“0”) ou o texto (“Em Curso”). Maiúsculas e acentos não importam. Padrão: só o código 0 (Em Curso). Só aluno ativo entra num lote.">
        <TextField variant="outlined" size="small" multiline minRows={3} value={statuses} onChange={(e) => setStatuses(e.target.value)} disabled={busy} label="Situações ativas" />
        <SaveBar dirty={statusesDirty} busy={busy} onDiscard={() => setStatuses((data.activeStatuses || []).join("\n"))}
          onSave={() => put({ activeStatuses: statuses.split("\n").map((s) => s.trim()).filter(Boolean) }, "Situações salvas.")} />
      </SetCard>

      <SetCard title="Leitura dos PDFs" sub="Como o sistema acha o RGM, o valor e o vencimento no texto do boleto. Mude só se os boletos chegarem como “conferir” por campo faltando.">
        <Fold label="Regras de leitura">
          <Fields>
            <TextField variant="outlined" size="small" label="RGM" value={rules.rgm} onChange={(e) => { const v = e.target.value; setRules((r) => ({ ...r, rgm: v })); }} disabled={busy} />
            <TextField variant="outlined" size="small" label="Valor" value={rules.amount} onChange={(e) => { const v = e.target.value; setRules((r) => ({ ...r, amount: v })); }} disabled={busy} />
            <TextField variant="outlined" size="small" label="Vencimento" value={rules.due} onChange={(e) => { const v = e.target.value; setRules((r) => ({ ...r, due: v })); }} disabled={busy} />
          </Fields>
          <SaveBar dirty={rulesDirty} busy={busy} onDiscard={() => setRules(data.parseRules)} onSave={() => put({ parseRules: rules }, "Regras salvas.")}>
            <Button size="small" disabled={busy} onClick={() => setRules(data.defaultParseRules)}>Voltar ao padrão</Button>
          </SaveBar>
        </Fold>
      </SetCard>

      <SetCard title="Modelos da Meta dos boletos" sub="O nome de cada modelo aprovado na Meta. Ao salvar, o sistema confere: aprovado, categoria Utilidade, número de variáveis, PDF no cabeçalho e enviado pelo administrador neste CRM com o texto aprovado pelo dono. Os modelos são criados em Modelos da Meta.">
        <Fields>
          {Object.keys(data.templateKinds || {}).map((k) => (
            <TextField key={k} variant="outlined" size="small" label={KIND_LABEL[k] || k} placeholder={data.templateKinds[k].suggested} value={names[k] || ""} disabled={busy}
              onChange={(e) => { const v = e.target.value; setNames((cur) => ({ ...cur, [k]: v })); }}
              helperText={data.templates && data.templates[k] ? `Conferido em ${new Date(data.templates[k].checkedAt).toLocaleDateString("pt-BR")}` : "Não definido"} />
          ))}
        </Fields>
        <SaveBar dirty={namesDirty} busy={busy} onSave={saveTemplates} onDiscard={() => fill(data)} label="Conferir e salvar" />
        <Toggle label={sw.billets_templates_enabled ? "Envio dos modelos dos boletos liberado" : "Envio dos modelos dos boletos travado"} checked={sw.billets_templates_enabled} disabled={busy}
          onChange={(on) => setSwitch("billets_templates_enabled", on, { title: "Liberar os modelos dos boletos?", message: "Libera só os modelos salvos acima, e só quando houver um envio aprovado. Os outros modelos continuam travados.", confirmText: "Liberar" })} />
      </SetCard>

      <BilletQrSettings />

      <SetCard title="Termo de aceite na ficha" sub="O texto que a pessoa marca na ficha de matrícula para receber os boletos por WhatsApp e e-mail. Separado do aceite dos dados (LGPD).">
        {data.financeTerm.draft && <div style={hint}>O termo atual é o rascunho do sistema ({data.financeTerm.version}). Ele não vai para a ficha: salve a versão com o texto que o dono aprovou.</div>}
        <Fields>
          <TextField variant="outlined" size="small" label="Versão" placeholder="Ex.: 1" value={term.version} disabled={busy} onChange={(e) => { const v = e.target.value; setTerm((t) => ({ ...t, version: v })); }} />
        </Fields>
        <TextField variant="outlined" size="small" multiline minRows={3} label="Texto do termo" value={term.text} disabled={busy} onChange={(e) => { const v = e.target.value; setTerm((t) => ({ ...t, text: v })); }} />
        <SaveBar dirty={termDirty} busy={busy} onSave={saveTerm} label="Salvar termo" note={!term.version.trim() ? "Informe a versão para salvar." : undefined} />
        <Toggle label={sw.finance_consent_in_form ? "Aparece na ficha" : "Não aparece na ficha"} checked={sw.finance_consent_in_form} disabled={busy || data.financeTerm.draft}
          onChange={(on) => setSwitch("finance_consent_in_form", on, { title: "Mostrar o termo na ficha?", message: `A ficha passa a pedir o aceite da versão ${data.financeTerm.version} para ser enviada.`, confirmText: "Mostrar" })} />
      </SetCard>

      <SetCard title="Opt-in dos alunos atuais" sub="O dono confirmou que o aceite dos alunos já matriculados está no contrato de matrícula. Esta ação registra o opt-in de todos de uma vez, com a origem e o documento.">
        <div style={hint}>Alunos atuais sem opt-in: {data.currentStudentsWithoutOptIn}</div>
        <Fields>
          <TextField variant="outlined" size="small" label="Documento" value={docRef} disabled={busy} onChange={(e) => setDocRef(e.target.value)} />
        </Fields>
        <div><Button variant="outlined" disabled={busy || !data.currentStudentsWithoutOptIn} onClick={registerCurrent}>Registrar opt-in pela matrícula</Button></div>
      </SetCard>
    </div>
  );
}
