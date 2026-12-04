import React, { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";

import { getBackendUrl } from "../../config";
import BrandLogo from "../../components/BrandLogo";
import { brandName, useCompany } from "../../context/Company/CompanyContext";
import BrandLoader from "../../components/BrandLoader";

const API = String(getBackendUrl() || "").replace(/\/+$/, "");
const http = axios.create({ baseURL: API });

const css = `
.ap-root{min-height:100vh;background:#f5f8fc;color:#0b1a2e;font-family:"Geist",system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased;overflow-x:hidden}
@media (prefers-color-scheme: dark){.ap-root{background:#08111e;color:#eaf1fb}.ap-card{background:#0f1b2d!important;border-color:#1b2b44!important}.ap-in{background:#08111e!important;color:#eaf1fb!important;border-color:#1b2b44!important}.ap-muted{color:#93a6bf!important}.ap-file{border-color:#1b2b44!important}}
.ap-wrap{width:min(1000px,100% - 32px);margin:0 auto;padding:28px 0 48px}
.ap-top{display:flex;align-items:center;gap:12px;margin-bottom:28px}.ap-top img{height:32px}
@media (prefers-color-scheme: dark){.ap-top img{filter:brightness(0) invert(1)}}
.ap-grid{display:grid;grid-template-columns:1fr minmax(0,440px);gap:32px;align-items:start}
@media(max-width:860px){.ap-grid{grid-template-columns:minmax(0,1fr)}}
.ap-chip{display:inline-block;font-size:12.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#0693e3}
.ap-h1{font-size:clamp(30px,6vw,52px);line-height:1.05;letter-spacing:-.04em;font-weight:700;margin:12px 0 0}
.ap-lead{font-size:17px;line-height:1.55;margin:16px 0 0;max-width:520px}
.ap-muted{color:#5d6f86}
.ap-steps{list-style:none;padding:0;margin:24px 0 0;display:grid;gap:12px;max-width:520px}
.ap-steps li{display:flex;gap:12px;align-items:flex-start;font-size:15px;line-height:1.45}
.ap-num{flex:none;width:28px;height:28px;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:14px;color:#fff}
.ap-card{background:#fff;border:1px solid #e1e8f1;border-radius:22px;padding:24px;box-shadow:0 18px 40px -26px rgba(11,66,121,.45);min-width:0}
.ap-card h2{margin:0 0 4px;font-size:22px;letter-spacing:-.02em}
.ap-field{display:grid;gap:6px;font-size:13.5px;font-weight:600;margin-top:14px;min-width:0}
.ap-in{border:1px solid #d6dfeb;border-radius:12px;padding:12px;font:inherit;font-weight:400;background:#fff;color:inherit;min-width:0;width:100%;box-sizing:border-box}
.ap-in:focus-visible{outline:2px solid #0693e3;outline-offset:1px}
.ap-file{border:1.5px dashed #c7d3e3;border-radius:14px;padding:14px;font-weight:400;font-size:14px;display:grid;gap:6px;cursor:pointer}
.ap-file:focus-within{outline:2px solid #0693e3;outline-offset:1px}
.ap-file input{font:inherit;max-width:100%}
.ap-btn{margin-top:18px;width:100%;border:0;border-radius:14px;padding:14px;font:inherit;font-weight:700;font-size:16px;color:#fff;cursor:pointer}
.ap-btn:disabled{opacity:.6;cursor:default}
.ap-btn:focus-visible{outline:3px solid #0693e3;outline-offset:2px}
.ap-consent{display:flex;gap:10px;font-size:13px;line-height:1.45;margin-top:14px;align-items:flex-start}
.ap-consent input{margin-top:3px;flex:none}
.ap-err{margin-top:12px;background:rgba(220,38,38,.12);color:#dc2626;border-radius:12px;padding:10px 12px;font-size:14px}
.ap-state{text-align:center;padding:80px 16px 24px}
.ap-spinner{width:28px;height:28px;margin:0 auto 14px;border:3px solid #d6dfeb;border-top-color:#0693e3;border-radius:50%;animation:ap-spin .8s linear infinite}
@keyframes ap-spin{to{transform:rotate(360deg)}}
.ap-retry{margin-top:10px;border:0;border-radius:12px;padding:12px 18px;font:inherit;font-weight:700;color:#fff;background:#0b4279;cursor:pointer}
.ap-retry:focus-visible{outline:3px solid #0693e3;outline-offset:2px}
.ap-ok{text-align:center;padding:24px 8px}.ap-ok b{display:block;font-size:22px;margin-bottom:8px}
.ap-hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}
`;

const EMPTY = { name: "", phone: "", courseId: "", institution: "", consent: false, website: "" };

// The public page "Descubra quantas matérias você aproveita" (/aproveitamento), for people with a previous degree or a transfer: they
// send the transcript in PDF and a consultant returns with the analysis. It exists only while the administrator keeps it on
// (Configurações > Captação); off, it says it is unavailable. The origin of the visit (utm_* in the address) goes with the lead.
const Aproveitamento = () => {
  const embed = useMemo(() => new URLSearchParams(window.location.search).get("embed") === "1", []);
  const [data, setData] = useState(null);
  const [state, setState] = useState("loading");
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const load = useCallback(async () => {
    setState("loading");
    setError("");
    try {
      const { data: d } = await http.get("/public/aproveitamento", { timeout: 15000 });
      if (!d || !Array.isArray(d.courses)) throw new Error("bad payload");
      setData(d);
      setState("ready");
    } catch (err) {
      setState(err.response && err.response.status === 404 ? "off" : "error");
    }
  }, []);

  // the brand of the company of this installation (a new installation shows no brand of another client)
  const { company } = useCompany();
  useEffect(() => {
    document.title = `Descubra quantas matérias você aproveita · ${brandName(company)}`;
  }, [company]);
  useEffect(() => {
    load();
  }, [load]);

  const maxMb = (data && data.maxFileMb) || 10;
  const pick = (e) => {
    const f = e.target.files && e.target.files[0];
    setError("");
    if (!f) { setFile(null); return; }
    if (f.size > maxMb * 1024 * 1024) { setFile(null); setError(`O arquivo passa de ${maxMb} MB.`); return; }
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") { setFile(null); setError("Envie o histórico em PDF."); return; }
    setFile(f);
  };

  const send = async (e) => {
    e.preventDefault();
    if (!file) { setError("Envie o histórico em PDF."); return; }
    if (!form.courseId) { setError("Escolha o curso que você quer fazer."); return; }
    setBusy(true);
    setError("");
    const body = new FormData();
    Object.entries(form).forEach(([k, v]) => body.append(k, String(v)));
    const q = new URLSearchParams(window.location.search);
    ["utm_source", "utm_medium", "utm_campaign"].forEach((k) => { if (q.get(k)) body.append(k, q.get(k)); });
    body.append("file", file, file.name);
    try {
      const { data: r } = await http.post("/public/aproveitamento", body, { timeout: 60000 });
      setDone(r.message || "Recebemos seu histórico!");
    } catch (err) {
      setError((err.response && err.response.data && err.response.data.error) || "Não foi possível enviar agora. Tente de novo.");
    }
    setBusy(false);
  };

  if (state === "loading") return (
    <div className="ap-root"><style>{css}</style>
      <main className="ap-wrap ap-state" role="status" aria-live="polite">
        <div className="ap-spinner" aria-hidden="true" />
        <BrandLoader size={28} />
      </main>
    </div>
  );
  if (state !== "ready") return (
    <div className="ap-root"><style>{css}</style>
      <main className="ap-wrap ap-state">
        <h1 className="ap-h1" style={{ fontSize: 30 }}>{state === "off" ? "Esta página não está disponível" : "Não conseguimos abrir agora"}</h1>
        <p className="ap-lead ap-muted" style={{ margin: "12px auto" }}>{state === "off" ? "Fale com a gente pelo WhatsApp para analisar o seu histórico." : "Confira sua internet e tente de novo em instantes."}</p>
        {state === "error" && <button type="button" className="ap-retry" onClick={load}>Tentar novamente</button>}
      </main>
    </div>
  );

  const color = data.color || "#0B4279";
  const set = (k) => (e) => { const v = e.target.value; setForm((cur) => ({ ...cur, [k]: v })); };
  return (
    <div className="ap-root"><style>{css}</style>
      <div className="ap-wrap" style={embed ? { paddingTop: 12 } : undefined}>
        {!embed && <div className="ap-top"><BrandLogo height={32} /></div>}
        <div className="ap-grid">
          <div>
            <span className="ap-chip">Segunda graduação e transferência</span>
            <h1 className="ap-h1">Descubra quantas matérias você aproveita</h1>
            <p className="ap-lead ap-muted">Já tem uma graduação ou começou um curso em outra faculdade? Envie o seu histórico e veja quais disciplinas podem ser aproveitadas e em que semestre você pode começar.</p>
            <ol className="ap-steps">
              <li><span className="ap-num" style={{ background: color }}>1</span><span>Escolha o curso e envie o histórico em PDF, como a faculdade emitiu.</span></li>
              <li><span className="ap-num" style={{ background: color }}>2</span><span>A análise curricular compara as disciplinas com a grade do curso.</span></li>
              <li><span className="ap-num" style={{ background: color }}>3</span><span>Um consultor confere e envia o resultado pelo seu WhatsApp, sem compromisso.</span></li>
            </ol>
          </div>
          <div className="ap-card">
            {done ? (
              <div className="ap-ok" role="status"><b>Pronto!</b><span className="ap-muted">{done}</span></div>
            ) : (
              <form onSubmit={send} noValidate>
                <h2>Envie seu histórico</h2>
                <span className="ap-muted" style={{ fontSize: 14 }}>Leva menos de um minuto.</span>
                <label className="ap-field">Nome<input className="ap-in" required autoComplete="name" maxLength={120} value={form.name} onChange={set("name")} /></label>
                <label className="ap-field">WhatsApp com DDD<input className="ap-in" required inputMode="tel" autoComplete="tel" placeholder="(69) 99999-0000" value={form.phone} onChange={set("phone")} /></label>
                <label className="ap-field">Curso que você quer fazer
                  <select className="ap-in" required value={form.courseId} onChange={set("courseId")}>
                    <option value="">Escolha o curso</option>
                    {data.courses.map((c) => <option key={c.id} value={c.id}>{c.name}{c.modality ? ` (${c.modality})` : ""}</option>)}
                  </select>
                </label>
                <label className="ap-field">Faculdade atual ou anterior (opcional)<input className="ap-in" maxLength={120} value={form.institution} onChange={set("institution")} /></label>
                <label className="ap-field">Histórico acadêmico em PDF
                  <span className="ap-file">
                    <input type="file" accept="application/pdf,.pdf" onChange={pick} />
                    <span className="ap-muted" style={{ fontSize: 13 }}>{file ? `${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MB)` : `Somente PDF, até ${maxMb} MB.`}</span>
                  </span>
                </label>
                <input className="ap-hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.website} onChange={set("website")} />
                <label className="ap-consent"><input type="checkbox" checked={form.consent} onChange={(e) => { const checked = e.target.checked; setForm((cur) => ({ ...cur, consent: checked })); }} /> <span>{data.consent}</span></label>
                {error && <div className="ap-err" role="alert">{error}</div>}
                <button type="submit" className="ap-btn" style={{ background: color }} disabled={busy || !form.consent}>{busy ? "Enviando..." : "Quero minha análise"}</button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Aproveitamento;
