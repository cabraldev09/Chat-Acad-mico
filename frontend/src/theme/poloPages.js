// As cores e o estilo das páginas públicas do polo (/p/<endereço> captura e /l/<endereço> links), em um só lugar (ESP-025: cor solta só no tema).
// A cor da marca (a do polo ou a da universidade) entra pela variável --pp-c, e um tom claro dela por --pp-cs, postos na raiz da página.
// O layout é feito para o celular primeiro; o de computador entra por "container query" na caixa .pp-page, então a prévia do editor (uma
// caixa estreita ao lado do formulário) mostra a página como no celular.

export const POLO_DEFAULT_COLOR = "#0B4279";
export const POLO_QR_COLORS = { fg: "#0b1a2e", bg: "#ffffff" };

export const poloPageCss = `
.pp-root{--pp-ink:#0b1a2e;--pp-paper:#f5f8fc;--pp-card:#ffffff;--pp-line:#e1e8f1;--pp-field:#d6dfeb;--pp-muted:#5d6f86;--pp-focus:#0693e3;--pp-wa:#14833f;--pp-err:#c81e1e;
  min-height:100vh;background:var(--pp-paper);color:var(--pp-ink);font-family:"Geist",system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased;overflow-x:hidden}
@media (prefers-color-scheme: dark){.pp-root{--pp-ink:#eaf1fb;--pp-paper:#08111e;--pp-card:#0f1b2d;--pp-line:#1b2b44;--pp-field:#263a57;--pp-muted:#93a6bf;--pp-err:#f87171}}
.pp-root.pp-preview{min-height:0}
.pp-page{container-type:inline-size;container-name:pp}
.pp-wrap{width:min(1080px,100% - 32px);margin:0 auto;padding:28px 0 48px}
.pp-narrow{width:min(520px,100% - 32px)}
.pp-muted{color:var(--pp-muted)}
.pp-h1{font-size:clamp(30px,8vw,54px);line-height:1.04;letter-spacing:-.035em;font-weight:700;margin:6px 0 0;overflow-wrap:anywhere}
.pp-lead{font-size:17px;line-height:1.55;margin:14px 0 0;max-width:560px;white-space:pre-line;overflow-wrap:anywhere}

/* hero: the photo of the polo (or a band in its color), the brand, the polo and the title */
.pp-hero{position:relative;color:#ffffff;background:var(--pp-c);overflow:hidden;isolation:isolate}
.pp-hero-band{position:absolute;inset:0;z-index:-1;background:repeating-linear-gradient(135deg,rgba(255,255,255,.07) 0 2px,transparent 2px 22px)}
.pp-hero-img{position:absolute;inset:0;z-index:-2;width:100%;height:100%;object-fit:cover}
.pp-hero-scrim{position:absolute;inset:0;z-index:-1;background:linear-gradient(180deg,rgba(6,14,26,.35) 0%,rgba(6,14,26,.55) 45%,rgba(6,14,26,.88) 100%)}
.pp-hero::after{content:"";position:absolute;left:0;right:0;bottom:0;height:6px;background:var(--pp-c)}
.pp-hero-in{width:min(1080px,100% - 32px);margin:0 auto;padding:22px 0 40px;min-height:340px;display:flex;flex-direction:column;justify-content:space-between;gap:28px;box-sizing:border-box}
.pp-hero-text{max-width:620px;animation:pp-rise .6s cubic-bezier(.2,.7,.2,1) both}
@keyframes pp-rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion: reduce){.pp-hero-text{animation:none}}
.pp-hero .pp-lead{color:rgba(255,255,255,.88)}
.pp-top{display:flex;align-items:center;gap:10px;min-width:0;flex-wrap:wrap}
.pp-logo{display:inline-flex;align-items:center;background:#ffffff;border-radius:12px;padding:7px 12px;max-width:100%;box-sizing:border-box}
.pp-logo img{height:26px;max-width:160px;object-fit:contain;display:block}
.pp-brand{font-size:17px;font-weight:700;letter-spacing:-.01em}
.pp-logo .pp-brand{color:var(--pp-c)}
.pp-badge{display:inline-flex;align-items:center;gap:6px;font-size:13.5px;font-weight:600;border-radius:999px;padding:6px 12px;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.28);max-width:100%;box-sizing:border-box;overflow-wrap:anywhere}
.pp-badge svg{flex:none}

/* body: the sections in one column; on a wide box the form sits on the right, over the bottom of the hero */
.pp-body{display:grid;grid-template-columns:minmax(0,1fr);gap:40px;padding-top:28px;overflow:visible}
.pp-formcol{order:2}
.pp-sec{min-width:0;order:1}
.pp-sec-late{order:3}
.pp-sec h2{font-size:23px;letter-spacing:-.02em;margin:0 0 14px;line-height:1.2}
@container pp (min-width: 860px){
  .pp-hero-in{min-height:420px;padding-bottom:64px}
  .pp-hero-text{max-width:calc(100% - 460px)}
  .pp-body{grid-template-columns:minmax(0,1fr) 400px;column-gap:56px;row-gap:44px;align-items:start}
  .pp-formcol{order:0;grid-column:2;grid-row:1 / span 8;align-self:stretch;margin-top:-210px;position:relative;z-index:1}
  .pp-formcol .pp-card{position:sticky;top:20px}
  .pp-sec,.pp-sec-late{grid-column:1;order:0}
}

.pp-high{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
@container pp (min-width: 560px){.pp-high{grid-template-columns:repeat(2,minmax(0,1fr))}}
.pp-high li{display:flex;gap:12px;align-items:flex-start;font-size:16px;line-height:1.45;font-weight:600;overflow-wrap:anywhere}
.pp-tick{flex:none;width:28px;height:28px;border-radius:50%;display:grid;place-items:center;background:var(--pp-cs);color:var(--pp-c)}

.pp-group+.pp-group{margin-top:18px}
.pp-group h3{font-size:14px;font-weight:600;margin:0 0 10px;color:var(--pp-muted)}
.pp-chips{display:flex;flex-wrap:wrap;gap:8px}
.pp-chip{display:inline-flex;align-items:center;min-height:40px;padding:8px 14px;border-radius:999px;border:1px solid var(--pp-field);background:var(--pp-card);color:inherit;font:inherit;font-size:14.5px;font-weight:600;cursor:pointer;text-align:left;max-width:100%;box-sizing:border-box;overflow-wrap:anywhere}
.pp-chip:hover{border-color:var(--pp-c)}
.pp-chip[aria-pressed="true"]{background:var(--pp-c);border-color:var(--pp-c);color:#ffffff}
.pp-chip:focus-visible{outline:3px solid var(--pp-focus);outline-offset:2px}
span.pp-chip{cursor:default}

.pp-steps{list-style:none;padding:0;margin:0;display:grid;gap:0;counter-reset:pp}
.pp-steps li{position:relative;display:grid;grid-template-columns:40px minmax(0,1fr);gap:14px;padding-bottom:22px}
.pp-steps li:last-child{padding-bottom:0}
.pp-steps li::before{counter-increment:pp;content:counter(pp);width:40px;height:40px;border-radius:50%;display:grid;place-items:center;background:var(--pp-c);color:#ffffff;font-weight:700;font-size:17px}
.pp-steps li:not(:last-child)::after{content:"";position:absolute;left:19px;top:44px;bottom:4px;width:2px;background:var(--pp-line)}
.pp-steps b{display:block;font-size:16.5px;margin-top:8px}
.pp-steps span{display:block;font-size:15px;line-height:1.5;margin-top:4px;color:var(--pp-muted)}
@container pp (min-width: 560px){
  .pp-steps{grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}
  .pp-steps li{grid-template-columns:minmax(0,1fr);gap:6px;padding-bottom:0}
  .pp-steps li:not(:last-child)::after{left:52px;right:-12px;top:19px;bottom:auto;width:auto;height:2px}
}

.pp-place{display:grid;gap:12px;font-size:16px;line-height:1.5}
.pp-place p{display:flex;gap:10px;margin:0;align-items:flex-start;overflow-wrap:anywhere;min-width:0}
.pp-place svg{flex:none;margin-top:2px;color:var(--pp-c)}
.pp-out{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:10px 16px;border-radius:12px;border:1px solid var(--pp-field);background:var(--pp-card);color:inherit;text-decoration:none;font-weight:700;font-size:15px;justify-self:start}
.pp-out:focus-visible{outline:3px solid var(--pp-focus);outline-offset:2px}

.pp-faq{display:grid;gap:10px}
.pp-q{border:1px solid var(--pp-line);border-radius:14px;background:var(--pp-card)}
.pp-q summary{list-style:none;cursor:pointer;display:flex;justify-content:space-between;gap:12px;align-items:center;padding:14px 16px;font-weight:700;font-size:16px;min-height:28px;overflow-wrap:anywhere}
.pp-q summary::-webkit-details-marker{display:none}
.pp-q summary:focus-visible{outline:3px solid var(--pp-focus);outline-offset:2px;border-radius:14px}
.pp-q summary svg{flex:none;transition:transform .2s ease}
.pp-q[open] summary svg{transform:rotate(45deg)}
@media (prefers-reduced-motion: reduce){.pp-q summary svg{transition:none}}
.pp-q div{padding:0 16px 16px;font-size:15.5px;line-height:1.55;white-space:pre-line;overflow-wrap:anywhere;color:var(--pp-muted)}

/* the form */
.pp-card{background:var(--pp-card);border:1px solid var(--pp-line);border-radius:22px;padding:24px;box-shadow:0 24px 48px -30px rgba(11,26,46,.55);min-width:0;scroll-margin-top:16px}
.pp-card h2{margin:0 0 4px;font-size:22px;letter-spacing:-.02em}
.pp-field{display:grid;gap:6px;font-size:13.5px;font-weight:600;margin-top:14px;min-width:0}
.pp-in{border:1px solid var(--pp-field);border-radius:12px;padding:12px;font:inherit;font-weight:400;background:var(--pp-card);color:inherit;min-width:0;width:100%;box-sizing:border-box;min-height:48px}
.pp-in:focus-visible{outline:2px solid var(--pp-focus);outline-offset:1px}
.pp-fixed{border:1px solid var(--pp-field);border-radius:12px;padding:12px;font-weight:600}
.pp-btn{margin-top:18px;width:100%;border:0;border-radius:14px;padding:14px;min-height:50px;font:inherit;font-weight:700;font-size:16px;color:#ffffff;cursor:pointer;background:var(--pp-c);display:inline-flex;align-items:center;justify-content:center;gap:8px;text-decoration:none;box-sizing:border-box}
.pp-btn:disabled{opacity:.6;cursor:default}
.pp-btn:focus-visible{outline:3px solid var(--pp-focus);outline-offset:2px}
.pp-btn-wa{background:var(--pp-wa)}
.pp-consent{display:flex;gap:10px;font-size:13px;line-height:1.45;margin-top:14px;align-items:flex-start}
.pp-consent input{margin-top:3px;flex:none}
.pp-err{margin-top:12px;background:rgba(220,38,38,.12);color:var(--pp-err);border-radius:12px;padding:10px 12px;font-size:14px}
.pp-ok{text-align:center;padding:16px 4px}
.pp-ok-mark{width:52px;height:52px;border-radius:50%;margin:0 auto 12px;display:grid;place-items:center;background:var(--pp-cs);color:var(--pp-c)}
.pp-ok b{display:block;font-size:22px;margin-bottom:8px}
.pp-hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}
.pp-foot{padding-top:18px;border-top:1px solid var(--pp-line);font-size:13px;line-height:1.5}

/* WhatsApp: a round button on the corner; on the phone, a bar at the bottom while the form is out of sight */
.pp-fab{position:fixed;right:18px;bottom:18px;z-index:20;width:58px;height:58px;border-radius:50%;display:grid;place-items:center;background:var(--pp-wa);color:#ffffff;box-shadow:0 14px 30px -12px rgba(6,14,26,.6)}
.pp-fab:focus-visible{outline:3px solid var(--pp-focus);outline-offset:3px}
.pp-bar{display:none}
@media (max-width: 859px){
  .pp-bar-on .pp-bar{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;position:fixed;left:0;right:0;bottom:0;z-index:20;padding:10px 16px calc(10px + env(safe-area-inset-bottom));background:var(--pp-card);border-top:1px solid var(--pp-line);box-shadow:0 -12px 28px -20px rgba(6,14,26,.5)}
  .pp-bar .pp-btn{margin:0;min-height:48px;height:48px;padding:0 14px}
  .pp-bar-wa{width:48px;height:48px;border-radius:14px;display:grid;place-items:center;background:var(--pp-wa);color:#ffffff}
  .pp-bar-wa:focus-visible{outline:3px solid var(--pp-focus);outline-offset:2px}
  .pp-bar-on .pp-fab{display:none}
  .pp-bar-on .pp-page{padding-bottom:76px}
}

/* states */
.pp-state{text-align:center;padding:80px 0 24px}
.pp-spinner{width:28px;height:28px;margin:0 auto 14px;border:3px solid var(--pp-field);border-top-color:var(--pp-focus);border-radius:50%;animation:pp-spin .8s linear infinite}
@keyframes pp-spin{to{transform:rotate(360deg)}}
.pp-retry{margin-top:10px;border:0;border-radius:12px;padding:12px 18px;font:inherit;font-weight:700;color:#ffffff;background:#0b4279;cursor:pointer}
.pp-retry:focus-visible{outline:3px solid var(--pp-focus);outline-offset:2px}

/* links page */
.pp-lcover{height:180px;background:var(--pp-c);position:relative;overflow:hidden}
.pp-lcover img{width:100%;height:100%;object-fit:cover;display:block}
.pp-lcover .pp-hero-band{z-index:0}
.pp-avatar{width:92px;height:92px;border-radius:50%;margin:-52px auto 14px;display:grid;place-items:center;color:#ffffff;font-weight:700;font-size:30px;overflow:hidden;background:var(--pp-card);border:4px solid var(--pp-paper);position:relative;z-index:1;box-sizing:border-box}
.pp-avatar img{width:72%;height:72%;object-fit:contain}
.pp-center{text-align:center}
.pp-links{display:grid;gap:12px;margin-top:24px;list-style:none;padding:0}
.pp-link{display:grid;grid-template-columns:24px minmax(0,1fr) 24px;align-items:center;gap:10px;min-height:56px;padding:12px 16px;border-radius:16px;background:var(--pp-card);border:1px solid var(--pp-line);color:var(--pp-ink);text-decoration:none;font-weight:700;font-size:16px;text-align:center;overflow-wrap:anywhere;box-shadow:0 10px 24px -20px rgba(11,66,121,.5);box-sizing:border-box}
.pp-link svg{color:var(--pp-c)}
.pp-link:focus-visible{outline:3px solid var(--pp-focus);outline-offset:2px}
.pp-link-main{background:var(--pp-c);color:#ffffff;border-color:transparent}
.pp-link-main svg{color:#ffffff}
.pp-lplace{margin-top:24px;text-align:left;background:var(--pp-card);border:1px solid var(--pp-line);border-radius:16px;padding:16px}
`;
