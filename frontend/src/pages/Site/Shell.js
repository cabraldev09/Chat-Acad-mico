import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import IngressaLogo from "../../components/IngressaLogo";
import MetaLogo from "../../components/MetaLogo";
import { SocialLinks } from "./social";
import { glideTo } from "./smoothScroll";

import { SITE, appHref, contactHref, hasContact, isPublicHost, setCompany } from "./config";
import { useCompany } from "../../context/Company/CompanyContext";

// The frame of the public pages (/site and the legal pages): a white bar that stays on top, with a menu that opens on the phone, and a light
// footer. Its colors are variables (--brand, --ink...) so the whole site changes from here. The fonts come from Google Fonts, which the CSP of
// the deploy already allows (vercel.json): Schibsted Grotesk for the titles and Instrument Sans for the text.
export const css = `
@import url("https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=Instrument+Serif:ital@1&family=Sora:wght@700&family=Schibsted+Grotesk:wght@500;600;700;800&display=swap");
.st-root{--t:#0693e3;--t2:#0b4279;--t3:#7cc4ff;--deep:#061a30;--gorse:#fef84c;--brand:#0b4279;--brand-2:#08335f;--brand-hi:#0693e3;--brand-soft:rgba(11,66,121,.1);--brand-light:#7cc4ff;
--ink:#061a30;--navy:#14283a;--navy-3:#071f38;--text:#475467;--muted:#667085;--gray:#98a2b3;--border:#cbd1da;--border-2:#b4bdcb;
--bg-soft:#f1f3f7;--bg-softer:#f8f9fb;--yellow:#ffb800;--radius:12px;--radius-lg:20px;
--shadow-card:0 1px 2px rgba(16,24,40,.06),0 4px 10px -2px rgba(16,24,40,.09);--shadow-lg:0 2px 6px rgba(6,11,22,.06),0 20px 40px rgba(6,11,22,.14);
--ease:cubic-bezier(.22,.61,.36,1);--display:"Schibsted Grotesk","Instrument Sans",system-ui,sans-serif;--body:"Instrument Sans",system-ui,-apple-system,"Segoe UI",sans-serif;
min-height:100vh;background:#fff;color:var(--text);font-family:var(--body);-webkit-font-smoothing:antialiased;line-height:1.6;overflow-x:clip}
.st-root *{box-sizing:border-box}
.st-root a{color:inherit;text-decoration:none}
.st-root :focus-visible{outline:2px solid var(--brand);outline-offset:3px;border-radius:4px}
.st-wrap{width:min(1200px,100%);margin:0 auto;padding:0 24px}
@media(max-width:560px){.st-wrap{padding:0 20px}}
.st-skip{position:absolute;left:12px;top:-60px;z-index:200;background:#fff;color:var(--ink);padding:10px 14px;border-radius:8px;box-shadow:var(--shadow-lg);font-weight:600}
.st-skip:focus{top:12px}

.st-head{position:sticky;top:0;z-index:100;background:rgba(255,255,255,.92);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);border-bottom:1px solid transparent;transition:border-color .2s,box-shadow .2s}
.st-head.scrolled,.st-head.open{border-bottom-color:var(--border);box-shadow:0 2px 12px rgba(6,11,22,.05)}
.st-nav{display:flex;align-items:center;gap:32px;height:76px}
.st-brand{display:flex;align-items:center;gap:10px;flex:none;font-family:var(--display);font-weight:700;font-size:20px;letter-spacing:-.02em;color:var(--ink)}
.st-mark{width:36px;height:36px;border-radius:11px;background:var(--brand);display:grid;place-items:center;box-shadow:0 4px 14px rgba(11,66,121,.35);overflow:hidden;flex:none}.st-mark svg{display:block;width:100%;height:100%}.st-foot .st-mark{box-shadow:0 0 0 1px rgba(255,255,255,.25)}
.st-links{display:flex;gap:26px;flex:1;justify-content:center}
.st-links a{font-weight:500;font-size:15px;color:var(--navy);transition:color .15s}
.st-links a:hover{color:var(--brand)}
.st-acts{display:flex;align-items:center;gap:10px;flex:none}
.st-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;font-family:var(--body);font-weight:600;font-size:16px;line-height:1.25;padding:12px 24px;border-radius:var(--radius);border:0;cursor:pointer;white-space:nowrap;transition:background .2s var(--ease),transform .2s var(--ease),box-shadow .2s var(--ease),border-color .2s,color .2s}
.st-btn:active{transform:none}
.st-btn.p{background:var(--brand);color:#fff!important;box-shadow:0 4px 14px rgba(11,66,121,.35)}
.st-btn.p:hover{background:var(--brand-2);transform:translateY(-1px);box-shadow:var(--shadow-card)}
.st-btn.p:focus-visible{outline-color:var(--ink)}
.st-btn.g{color:var(--navy);background:none;padding-left:16px;padding-right:16px}
.st-btn.g:hover{color:var(--brand)}
.st-btn.o{background:#fff;color:var(--navy);border:1.5px solid var(--border-2)}
.st-btn.o:hover{border-color:var(--brand);color:var(--brand)}
.st-btn.w{background:#fff;color:var(--navy)}
.st-btn.w:hover{transform:translateY(-1px);box-shadow:0 8px 20px rgba(6,11,22,.25)}
.st-btn.w:focus-visible{outline-color:#fff}
.st-btn.lg{padding:16px 36px;font-size:17px}
.st-btn svg{flex:none;transition:transform .2s}
.st-btn:hover svg.arr{transform:translateX(2px)}
.st-burger{display:none;flex-direction:column;justify-content:center;gap:5px;width:44px;height:44px;padding:10px;margin-left:auto;background:none;border:0;cursor:pointer;border-radius:10px}
.st-burger span{display:block;width:24px;height:2.5px;border-radius:2px;background:var(--navy);transition:transform .2s,opacity .2s}
.st-head.open .st-burger span:nth-child(1){transform:translateY(7.5px) rotate(45deg)}
.st-head.open .st-burger span:nth-child(2){opacity:0}
.st-head.open .st-burger span:nth-child(3){transform:translateY(-7.5px) rotate(-45deg)}
.st-panel{display:contents}
@media(max-width:1040px){
  .st-burger{display:flex}
  .st-panel{display:none;position:absolute;top:76px;left:0;right:0;padding:24px;background:#fff;border-bottom:1px solid var(--border);box-shadow:0 12px 24px rgba(6,11,22,.08);max-height:calc(100dvh - 76px);overflow-y:auto}
  .st-head.open .st-panel{display:block}
  .st-links{flex-direction:column;align-items:flex-start;gap:18px}
  .st-links a{font-size:17px}
  .st-acts{flex-direction:column;align-items:stretch;gap:10px;margin-top:24px}
  .st-acts .st-btn.g{border:1.5px solid var(--border-2)}
}

.st-foot{background:var(--bg-soft);border-top:1px solid var(--border);color:var(--text);padding:72px 0 32px;font-size:14.5px}
.st-foot-top{display:grid;grid-template-columns:1.2fr 2fr;gap:64px;padding-bottom:48px;border-bottom:1px solid var(--border)}
.st-foot-brand .st-brand{margin-bottom:22px;width:max-content}
.st-foot-brand p{margin:0 0 14px;line-height:1.55;max-width:420px}
.st-foot-brand strong{color:var(--navy);font-weight:700}
.st-foot-brand p a{text-decoration:underline;text-underline-offset:2px}
.st-foot-cols{display:grid;grid-template-columns:repeat(3,1fr);gap:32px}
.st-foot-cols h4{margin:0 0 18px;font-family:var(--display);font-weight:600;font-size:16px;color:var(--muted)}
.st-foot-cols ul{list-style:none;margin:0;padding:0}
.st-foot-cols li{margin-bottom:12px}
.st-foot-cols a{transition:color .18s var(--ease);text-underline-offset:3px}
.st-foot-cols a:hover{color:var(--brand);text-decoration:underline}
.st-foot-bot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;padding-top:32px;color:var(--muted);font-size:14px}
.st-social{list-style:none;margin:0 0 16px;padding:0;display:flex;gap:10px}.st-social a{display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:#fff;border:1px solid var(--border);transition:transform .18s var(--ease),box-shadow .18s var(--ease)}.st-social a:hover{transform:translateY(-2px);box-shadow:var(--shadow-card)}.st-foot-note{flex:1;min-width:260px;max-width:560px;text-align:right;font-size:12px;font-style:italic;color:var(--text)}
@media(max-width:860px){.st-foot-top{grid-template-columns:1fr;gap:40px}.st-foot-cols{grid-template-columns:repeat(2,1fr)}.st-foot-bot{flex-direction:column;text-align:center}.st-foot-note{text-align:center}.st-foot-note .st-meta{margin:0 auto 6px!important}}
@media(max-width:420px){.st-foot-cols{grid-template-columns:1fr}}
[id][tabindex="-1"]:focus{outline:none}
.sl-arrive h1,.sl-arrive h2{animation:slArrive 1.1s cubic-bezier(.22,1,.36,1)}
@keyframes slArrive{0%{opacity:.35;transform:translateY(14px)}100%{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.sl-arrive h1,.sl-arrive h2{animation:none}.st-btn,.st-burger span{transition:none}.st-btn:hover{transform:none}}
`;

// on the public address the link to the system leaves for the address of the system; elsewhere it stays in the same app
export const AppLink = ({ to, children, ...rest }) => (isPublicHost() ? <a href={appHref(to)} {...rest}>{children}</a> : <Link to={to} {...rest}>{children}</Link>);

export const Arrow = () => (
  <svg className="arr" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);

// the page title and description of each public page (the crawlers of the ads and of the review read them)
export const useMeta = (title, description) => {
  useEffect(() => {
    const prev = document.title;
    document.title = title;
    let tag = document.querySelector('meta[name="description"]');
    const created = !tag;
    if (!tag) { tag = document.createElement("meta"); tag.setAttribute("name", "description"); document.head.appendChild(tag); }
    const before = tag.getAttribute("content");
    tag.setAttribute("content", description);
    return () => { document.title = prev; if (created) tag.remove(); else tag.setAttribute("content", before || ""); };
  }, [title, description]);
};

const useScrolled = () => {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const f = () => setOn(window.scrollY > 8);
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  return on;
};

const LINKS = [["/site#plataforma", "Plataforma"], ["/site#recursos", "Canais"], ["/site#diferenciais", "Proposta"], ["/site#analises", "Alunos"], ["/site#funil", "Gestão"], ["/site#precos", "Planos"], ["/site#perguntas", "Perguntas"]];

const SiteShell = ({ children }) => {
  // who is behind the site: the company of the installation (pages/Site/config.js); nothing is shown before it is known, so a new
  // installation never shows, even for a moment, the data of another one
  const { company, loaded } = useCompany();
  setCompany(company);
  const scrolled = useScrolled();
  const [open, setOpen] = useState(false);
  // the phone menu closes with Esc and when the screen grows past the phone size
  useEffect(() => {
    if (!open) return undefined;
    const key = (e) => { if (e.key === "Escape") setOpen(false); };
    const size = () => { if (window.innerWidth > 1040) setOpen(false); };
    document.addEventListener("keydown", key);
    window.addEventListener("resize", size);
    return () => { document.removeEventListener("keydown", key); window.removeEventListener("resize", size); };
  }, [open]);
  if (!loaded && !company.name) return null;
  const close = () => setOpen(false);
  return (
    <div className="st-root" onClick={glideTo}>
      <style>{css}</style>
      <a className="st-skip" href="#conteudo">Pular para o conteúdo</a>
      <header className={`st-head ${scrolled ? "scrolled" : ""} ${open ? "open" : ""}`}>
        <div className="st-wrap st-nav">
          <Link to="/site" className="st-brand" onClick={close}><IngressaLogo height={34} /></Link>
          <button type="button" className="st-burger" aria-label={open ? "Fechar o menu" : "Abrir o menu"} aria-expanded={open} aria-controls="st-panel" onClick={() => setOpen(!open)}><span /><span /><span /></button>
          <div className="st-panel" id="st-panel">
            <nav className="st-links" aria-label="Principal">
              {LINKS.map(([href, label]) => <a key={href} href={href} onClick={close}>{label}</a>)}
            </nav>
            <div className="st-acts">
              <AppLink to="/login" className="st-btn g" onClick={close}>Entrar</AppLink>
              <a href={contactHref()} className="st-btn p" onClick={close}>Solicitar demonstração</a>
            </div>
          </div>
        </div>
      </header>
      <div id="conteudo">{children}</div>
      <footer className="st-foot">
        <div className="st-wrap">
          <div className="st-foot-top">
            <div className="st-foot-brand">
              <Link to="/site" className="st-brand"><IngressaLogo height={34} /></Link>
              {SITE.company ? <p><strong>{SITE.company}</strong>{SITE.cnpj ? <><br />CNPJ {SITE.cnpj}</> : null}</p> : null}
              <p>Plataforma de atendimento e matrículas para mantenedores de polo de faculdade EAD e semipresencial: WhatsApp, Instagram, Messenger e Telegram, funil de matrículas, metas do polo e assistente virtual.</p>
              <SocialLinks />
              {hasContact ? <p><strong>Contato:</strong> <a href={contactHref("Contato")}>{SITE.email || "Falar no WhatsApp"}</a></p> : null}
            </div>
            <div className="st-foot-cols">
              <div>
                <h4>Produto</h4>
                <ul>
                  <li><a href="/site#plataforma">A plataforma</a></li>
                  <li><a href="/site#diferenciais">Diferenciais</a></li>
                  <li><a href="/site#analises">Análises</a></li>
                  <li><a href="/site#recursos">Recursos</a></li>
                  <li><a href="/site#como-funciona">Como funciona</a></li>
                  <li><a href="/site#precos">Planos e preços</a></li>
                  <li><a href="/site#perguntas">Perguntas frequentes</a></li>
                </ul>
              </div>
              <div>
                <h4>Acesso</h4>
                <ul>
                  <li><AppLink to="/login">Entrar no sistema</AppLink></li>
                  <li><a href="/site#demonstracao">Pedir demonstração</a></li>
                </ul>
              </div>
              <div>
                <h4>Legal</h4>
                <ul>
                  <li><Link to="/privacidade">Política de Privacidade</Link></li>
                  <li><Link to="/termos">Termos de Uso</Link></li>
                  <li><Link to="/exclusao-de-dados">Exclusão de dados</Link></li>
                </ul>
              </div>
            </div>
          </div>
          <div className="st-foot-bot">
            <span>© {new Date().getFullYear()} {SITE.company || SITE.name}. Todos os direitos reservados.</span>
            <span className="st-foot-note"><MetaLogo height={11} style={{ display: "block", margin: "0 0 6px auto" }} className="st-meta" />WhatsApp, Instagram e Messenger são marcas da Meta Platforms, Inc.; a {SITE.name} é um produto independente, sem vínculo com a Meta.</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default SiteShell;
