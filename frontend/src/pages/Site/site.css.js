// The CSS of the public site. Its look follows a modern product landing page: white and soft-gray sections of 96px, 12px and 20px corners,
// titles of 36px in a grotesque face, a dark band, strips that run slowly and blocks that rise 14px when they enter the screen. The colors
// are variables of the frame (Shell.js: --brand, --ink, --navy...), so the brand changes in one place. `.sl-still` (reduced motion) and
// `.sl-loop:not(.on)` (off screen) stop every animation. The scenes of the phones (proposal, projection, fee, grade) are the drawn ones.
const css = `
@property --ang{syntax:"<angle>";initial-value:0deg;inherits:false}
.sl{--t:#7cc4ff;--t2:#0b4279;--t3:#7cc4ff;color:var(--text);overflow-x:clip}
.sl *{box-sizing:border-box}
:where(.sl) :where(h1,h2,h3,p,ul,ol,figure){margin:0}
.sl img{max-width:100%;display:block}
/* reveal: the blocks rise 14px and fade in over .5s (the same curve and time as the reference) */
.sl-rv{opacity:0;transform:translateY(14px);transition:opacity .5s var(--ease),transform .5s var(--ease)}
.sl-rv.in{opacity:1;transform:none}
.sl-loop:not(.on) *,.sl-loop:not(.on) *::before,.sl-loop:not(.on) *::after{animation-play-state:paused!important}
.sl-still *,.sl-still *::before,.sl-still *::after{animation:none!important;transition:none!important}
.sl-still .sl-rv,.sl-still .sl-word{opacity:1;transform:none}
.sl-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@keyframes sl-rise{from{opacity:0;transform:translateY(.5em)}to{opacity:1;transform:none}}
@keyframes sl-pop{from{opacity:0;transform:translateY(10px) scale(.97)}to{opacity:1;transform:none}}
@keyframes sl-spin{to{--ang:360deg}}
@keyframes sl-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-10px)}}
@keyframes sl-marq{to{transform:translateX(-50%)}}
@keyframes sl-fillx{from{width:0}to{width:100%}}
@keyframes sl-blink{0%,80%,100%{opacity:.25;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}
@keyframes sl-pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.4;transform:scale(.8)}}
@keyframes sl-tick{from{opacity:0;transform:translateX(-8px)}to{opacity:1;transform:none}}
.sl-word{display:inline-block;opacity:0;animation:sl-rise .6s var(--ease) both}

/* section heads: the small blue line, the 36px title and the 16px text, centered */
.sl-head{text-align:center;margin-bottom:clamp(32px,1rem + 3vw,52px)}
.sl-eb{display:block;font-family:var(--display);font-weight:500;font-size:15px;line-height:20px;color:var(--brand);margin-bottom:12px}
.sl-eb.left{text-align:left;margin-bottom:12px}
.sl-eb.light{color:var(--brand-light)}
.sl-h2{font-family:var(--display);font-weight:500;font-size:clamp(1.75rem,.711rem + 2.051vw,2.25rem);line-height:1.22;letter-spacing:-.02em;color:var(--ink);margin-bottom:12px}
.sl-sub{max-width:720px;margin:0 auto;font-size:clamp(.875rem,.615rem + .513vw,1rem);line-height:1.5;color:var(--text)}
.sl-hl{color:var(--brand)}

/* opening */
.sl-hero{padding:clamp(40px,6vw,64px) 0 clamp(56px,8vw,96px);background:radial-gradient(60% 80% at 85% 20%,rgba(11,66,121,.09),transparent 60%),radial-gradient(50% 60% at 10% 90%,rgba(11,66,121,.06),transparent 60%),#fff;overflow:hidden}
.sl-hero-in{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:32px;align-items:center}
.sl-hero-copy{min-width:0}
.sl-hpill{display:inline-flex;align-items:center;gap:10px;max-width:100%;margin-bottom:18px;padding:5px 14px 5px 5px;border:1px solid rgba(11,66,121,.3);border-radius:999px;background:rgba(11,66,121,.06);color:var(--navy);font-size:14px;font-weight:600;line-height:1.3;transition:border-color .2s,background .2s}
.sl-hpill:hover{border-color:var(--brand);background:rgba(11,66,121,.1)}
.sl-hpill-tag{flex:none;padding:3px 9px;border-radius:999px;background:var(--brand);color:#fff;font-size:12px;font-weight:700}
.sl-hpill svg{color:var(--brand)}
.sl-h1{font-family:var(--display);font-weight:500;font-size:clamp(2.25rem,4.4vw,3.5rem);line-height:1.07;letter-spacing:-.04em;color:var(--ink);margin:0 0 28px}
.sl-rot{display:inline-grid;vertical-align:top;overflow:hidden;color:var(--brand);padding-bottom:.08em}
.sl-rot-w{grid-area:1/1;opacity:0;transform:translateY(100%);transition:transform .5s var(--ease),opacity .4s}
.sl-rot-w.on{opacity:1;transform:none}
.sl-rot-w.out{opacity:0;transform:translateY(-100%)}
.sl-lead{max-width:540px;font-size:18px;line-height:1.6;color:var(--muted);margin-bottom:28px}
.sl-lead strong{font-weight:600;color:var(--navy)}
.sl-hero-cta{display:flex;align-items:center;gap:20px;flex-wrap:wrap;margin-bottom:26px}
.sl-hero-note{display:flex;align-items:center;gap:8px;max-width:230px;font-size:12px;line-height:1.4;color:var(--navy)}
.sl-hero-note svg{flex:none}
.sl-roles{display:flex;flex-direction:column;align-items:flex-start;gap:10px;margin-bottom:18px}
.sl-roles p{font-size:14.5px;font-weight:600;color:var(--muted)}
.sl-roles-stack{display:flex}
.sl-roles-stack span{width:40px;height:40px;border-radius:50%;border:2.5px solid #fff;margin-left:-10px;display:grid;place-items:center;color:#fff;background:var(--brand)}
.sl-roles-stack span:first-child{margin-left:0}
.sl-roles-stack span:nth-child(2){background:var(--navy)}
.sl-roles-stack span:nth-child(3){background:var(--brand-2)}
.sl-roles-stack span:nth-child(4){background:#3b6d8c}
.sl-roles-stack span:nth-child(5){background:var(--ink)}
.sl-meta-badge{display:inline-flex;align-items:center;gap:10px;font-family:var(--display);font-weight:600;font-size:17px;color:var(--navy)}
.sl-hv{position:relative;perspective:1200px;padding:34px 18px 40px 40px;min-width:0}
.sl-float{position:absolute;z-index:3;display:grid;place-items:center;width:68px;height:68px;animation:sl-float 6s ease-in-out infinite}
.sl-float img{width:100%;height:100%;filter:drop-shadow(0 10px 18px rgba(15,27,61,.22))}.sl-float.f1{top:0;left:0}
.sl-float.f2{left:-4px;bottom:110px;animation-delay:-2s}
.sl-float.f3{right:-2px;bottom:-2px;animation-delay:-4s;width:60px;height:60px}
.sl-float.f4{right:14px;top:6px;animation-delay:-1s;width:54px;height:54px}
.sl-mach{--rx:0deg;--ry:0deg;position:relative;transform:rotateX(var(--rx)) rotateY(var(--ry));transition:transform .25s ease-out;border-radius:24px;padding:18px;background:linear-gradient(160deg,#0b2f55,#071f38);color:#fff;box-shadow:var(--shadow-lg)}
.sl-mach-top{display:flex;align-items:center;gap:10px;font-size:14px;padding:2px 4px 14px}
.sl-mach-top .sl-live{margin-left:auto;font-size:12px}
.sl-live{display:inline-flex;align-items:center;gap:8px;color:var(--t3);font-size:13px;font-weight:600}
.sl-live i{width:9px;height:9px;border-radius:50%;background:var(--t3);animation:sl-pulse 1.8s ease-in-out infinite}
.sl-mach-steps{list-style:none;margin:0 0 14px;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.sl-mach-steps li{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:600;color:rgba(255,255,255,.55);padding:8px 9px;border-radius:12px;border:1px solid rgba(255,255,255,.1);transition:color .3s,background .3s,border-color .3s;min-width:0}
.sl-mach-steps em{width:22px;height:22px;border-radius:7px;display:grid;place-items:center;font-style:normal;font-size:11.5px;background:rgba(255,255,255,.1);flex:none;transition:background .3s,color .3s}
.sl-mach-steps li.on{color:#fff;background:rgba(6,147,227,.18);border-color:rgba(124,196,255,.55)}
.sl-mach-steps li.on em,.sl-mach-steps li.done em{background:var(--t);color:#041a33}
.sl-mach-steps li.done{color:rgba(255,255,255,.8)}
.sl-mach-chat{display:flex;flex-direction:column;gap:9px;min-height:250px;padding:14px;border-radius:16px;background:rgba(4,20,27,.55);border:1px solid rgba(255,255,255,.08)}
.sl-mach-cap{margin:14px 4px 2px;text-align:center;font-family:var(--display);font-weight:600;font-size:18px;color:#fff}
.sl-mm{max-width:86%;padding:10px 13px;border-radius:15px;font-size:14px;line-height:1.42;animation:sl-pop .38s var(--ease) both}
.sl-mm.r{align-self:flex-end;background:var(--t);color:#041a33;border-bottom-right-radius:4px}
.sl-mm.l{align-self:flex-start;background:#fff;color:#0f1d33;border-bottom-left-radius:4px}
.sl-mm.hand{align-self:stretch;max-width:none;display:flex;align-items:center;gap:10px;background:rgba(124,196,255,.12);border:1px dashed rgba(124,196,255,.6);color:#dbeeff;font-weight:600}
.sl-mm.typing{display:flex;gap:5px;padding:13px 14px}
.sl-mm.typing i{width:7px;height:7px;border-radius:50%;background:#8a99ab;animation:sl-blink 1.2s infinite}
.sl-mm.typing i:nth-child(2){animation-delay:.15s}.sl-mm.typing i:nth-child(3){animation-delay:.3s}
@media(max-width:860px){
  .sl-hero-in{grid-template-columns:1fr;gap:36px}
  .sl-hero-copy{text-align:center;display:flex;flex-direction:column;align-items:center}
  .sl-hpill{text-align:left}.sl-eb.left{text-align:center}
  .sl-hero-cta{justify-content:center}.sl-hero-note{text-align:left}
  .sl-roles{align-items:center}
  .sl-hv{max-width:480px;margin:0 auto;width:100%}
}
@media(max-width:480px){.sl-hv{padding:26px 4px 26px 22px}.sl-float{width:54px;height:54px;border-radius:16px}.sl-float svg{width:28px;height:28px}.sl-mach-steps li{font-size:11px;padding:7px 6px;gap:5px}.sl-mach-steps em{display:none}.sl-hero-cta .st-btn{width:100%}}

/* dark band: the virtual assistant */
.sl-dark{padding:clamp(64px,8vw,104px) 0;background:radial-gradient(60% 80% at 100% 0%,rgba(11,66,121,.3),transparent 60%),#071f38;color:#c3cfdb;overflow:hidden}
.sl-dark-in{display:grid;grid-template-columns:1fr 1fr;gap:clamp(32px,5vw,72px);align-items:center}
.sl-dark-in>*{min-width:0}
.sl-dark-h{font-family:var(--display);font-weight:500;font-size:clamp(2rem,3.6vw,2.75rem);letter-spacing:-.03em;line-height:1.12;color:#fff;margin-bottom:16px}
.sl-dark-sub{font-size:17px;margin-bottom:24px}
.sl-dark-list{list-style:none;padding:0;display:grid;gap:12px;margin-bottom:32px}
.sl-dark-list li{display:flex;align-items:flex-start;gap:10px;color:#fff;font-weight:500}
.sl-dark-list svg{flex:none;margin-top:3px;color:var(--brand-light)}
.sl-dark-acts{display:flex;flex-wrap:wrap;gap:12px}
.sl-btn-line{border:1.5px solid rgba(255,255,255,.35);color:#fff;background:none}
.sl-btn-line:hover{border-color:#fff}
.sl-spin{padding:2px;border-radius:24px;background:conic-gradient(from var(--ang),rgba(255,255,255,.1) 0,var(--brand-light) 14%,rgba(255,255,255,.1) 32%,rgba(255,255,255,.1) 100%);animation:sl-spin 7s linear infinite}
.sl-ai-in{border-radius:22px;background:#fff;color:var(--text);padding:20px;box-shadow:var(--shadow-lg)}
.sl-ai-ask{margin-left:auto;max-width:88%;padding:11px 14px;border-radius:16px 16px 4px 16px;background:var(--brand);color:#fff;font-size:14.5px;line-height:1.45}
.sl-ai-who{display:flex;align-items:center;gap:8px;margin:16px 0 8px;font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted)}
.sl-ai-who i{width:9px;height:9px;border-radius:50%;background:var(--brand-hi)}
.sl-ai-did{list-style:none;padding:12px 14px;margin:0;display:grid;gap:8px;border-radius:14px;background:var(--bg-soft);max-width:92%;font-size:13.5px}
.sl-ai-did li{display:flex;align-items:center;gap:8px;color:var(--navy);animation:sl-tick .4s var(--ease) var(--d) both}
.sl-ai-did svg{flex:none;color:var(--brand-hi)}
.sl-ai-flow{margin-top:16px;padding:14px;border:1px solid var(--border);border-radius:16px}
.sl-ai-fh{display:flex;justify-content:space-between;gap:10px;font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);margin-bottom:12px}
.sl-ai-fh b{color:var(--ink);text-transform:none;letter-spacing:0;font-size:13.5px}
.sl-ai-step{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--border);border-radius:10px;font-size:13.5px;font-weight:600;color:var(--navy);animation:sl-tick .4s var(--ease) var(--d) both}
.sl-ai-step em{width:22px;height:22px;border-radius:6px;display:grid;place-items:center;background:var(--brand-soft);color:var(--brand-2);font-style:normal;font-size:12px;flex:none}
.sl-ai-link{display:block;width:2px;height:12px;margin:0 0 0 20px;background:var(--border-2)}
.sl-ai-note{display:flex;align-items:center;gap:8px;margin-top:12px;font-size:12px;color:var(--muted)}
.sl-ai-note i{width:8px;height:8px;border-radius:50%;border:2px solid var(--yellow)}
@media(max-width:960px){.sl-dark-in{grid-template-columns:1fr}}
@media(max-width:480px){.sl-dark-acts .st-btn{width:100%}.sl-ai-in{padding:14px}}

/* strip of what is connected */
.sl-int{background:var(--bg-soft);padding:36px 0 clamp(48px,6vw,72px)}
.sl-marq{position:relative;overflow:hidden;-webkit-mask-image:linear-gradient(90deg,transparent,#000 10%,#000 90%,transparent);mask-image:linear-gradient(90deg,transparent,#000 10%,#000 90%,transparent)}
.sl-marq:hover .sl-track{animation-play-state:paused}
.sl-track{display:flex;align-items:center;gap:25px;width:max-content;animation:sl-marq 60s linear infinite reverse}
.sl-tile{flex:none;display:grid;place-items:center;width:60px;height:60px;border-radius:12px;color:#fff;transition:transform .18s var(--ease)}
.sl-tile:hover{transform:translateY(-2px)}
.sl-tile.brand{background:#fff;box-shadow:var(--shadow-card)}.sl-tile.d3{background:transparent}
.sl-tile.c1{background:#0b4279}.sl-tile.c2{background:#14283a}.sl-tile.c3{background:#e5484d}.sl-tile.c4{background:#3b6d8c}.sl-tile.c5{background:#7c5cff}.sl-tile.c6{background:#f08a24}.sl-tile.c7{background:#1f7ae0}.sl-tile.c8{background:#061a30}
.sl-int-call{text-align:center;margin-top:36px}
.sl-int-call h2{font-family:var(--display);font-weight:500;font-size:clamp(1.4rem,3vw,1.75rem);line-height:1.3;color:var(--ink);margin-bottom:20px;max-width:760px;margin-left:auto;margin-right:auto}
.st-btn.sm{padding:4px 20px;font-size:14px;font-weight:500;line-height:24px;border-radius:8px}

/* differentials: wide bands, a colored panel with a phone on one side and the text on the other */
.sl-dif{padding-top:0}
.sl-ribbons{position:relative;height:150px;margin:-78px 0 40px;pointer-events:none;z-index:4}
.sl-ribbon{position:absolute;left:-8vw;right:-8vw;top:50%;padding:15px 0}
.sl-ribbon .sl-marq{-webkit-mask-image:none;mask-image:none}
.sl-ribbon .sl-track{gap:30px;animation-duration:32s}
.sl-ribbon .sl-chip{font:700 clamp(15px,1.7vw,21px) "Geist",sans-serif;text-transform:uppercase;letter-spacing:.05em;gap:30px}
.sl-ribbon em{display:inline-block;width:9px;height:9px;transform:rotate(45deg);background:currentColor;opacity:.75}
.sl-ribbon.front{transform:translateY(-50%) rotate(-3deg);background:linear-gradient(90deg,#fef84c,#fffa8a 55%,#fef84c);color:#0b4279;box-shadow:0 18px 40px -18px rgba(7,31,56,.55)}
.sl-ribbon.back{transform:translateY(-50%) rotate(3.4deg);background:#0b2f55;color:#7cc4ff;filter:blur(1.2px);opacity:.92}
.sl-ribbon.back .sl-track{animation-direction:reverse;animation-duration:40s}
.sl-dif-head{display:grid;grid-template-columns:1fr auto;gap:40px;align-items:center}
.sl-dif-head .sl-sub{margin:12px 0 0;max-width:640px;text-align:left}
.sl-strike{position:relative;color:#8a99ab;white-space:nowrap}
.sl-strike svg{position:absolute;left:-3%;width:106%;top:50%;height:.42em;transform:translateY(-35%);overflow:visible}
.sl-strike path{fill:none;stroke:#0693e3;stroke-width:4;stroke-linecap:round;stroke-dasharray:230;stroke-dashoffset:230;transition:stroke-dashoffset 1s .55s cubic-bezier(.6,0,.2,1)}
.sl-dif-head.in .sl-strike path,.sl-still .sl-strike path{stroke-dashoffset:0}
.sl-seal{position:relative;width:168px;height:168px;flex:none}
.sl-seal>svg{width:100%;height:100%;animation:sl-rot 24s linear infinite}
.sl-seal text{font:700 11px "Geist",sans-serif;letter-spacing:.12em;fill:#0b4279}
.sl-seal-in{position:absolute;inset:25%;border-radius:50%;background:var(--deep);color:#fef84c;display:grid;place-items:center;box-shadow:0 16px 34px -16px rgba(4,20,27,.8)}
.sl-dif-row{display:grid;grid-template-columns:1fr 1.06fr;gap:64px;align-items:center;margin-top:96px}
.sl-dif-row.rev .sl-dif-txt{order:2}
.sl-dif-n{display:inline-flex;align-items:center;gap:12px;font-size:14px;font-weight:700;letter-spacing:.1em;color:var(--t2)}
.sl-dif-n::after{content:"";width:40px;height:2px;background:currentColor;opacity:.5}
.sl-dif-txt h3{font-size:clamp(24px,2.6vw,34px);line-height:1.12;letter-spacing:-.025em;margin:14px 0 0}
.sl-dif-txt p{font-size:17px;line-height:1.65;color:#4a5b70;margin:14px 0 0}
.sl-dif-txt ul{list-style:none;padding:0;margin:22px 0 0;display:grid;gap:11px}
.sl-dif-txt li{position:relative;padding-left:32px;font-weight:500;line-height:1.45}
.sl-dif-txt li::before{content:"";position:absolute;left:0;top:0;width:21px;height:21px;border-radius:50%;background:#dbeeff}
.sl-dif-txt li::after{content:"";position:absolute;left:8px;top:4px;width:5px;height:10px;border:solid var(--t2);border-width:0 2px 2px 0;transform:rotate(45deg)}
.sl-dsc{position:relative;border-radius:26px;background:linear-gradient(160deg,#eef6ff,#eaf0f7);border:1px solid #e1e9f1;padding:32px;min-height:340px;overflow:hidden;isolation:isolate}
.sl-dsc::before{content:"";position:absolute;width:260px;height:260px;right:-80px;top:-90px;border-radius:50%;background:radial-gradient(circle,rgba(124,196,255,.45),transparent 70%);z-index:-1}
.sl-dsc b,.sl-dsc small{display:block}
.sl-dsc small{color:#6b7b8f;font-size:12.5px}
.sl-dsc-note{margin-top:12px}
.sl-card{background:#fff;border-radius:16px;box-shadow:0 22px 46px -28px rgba(6,32,43,.5)}
.sl-pdf{flex:none;width:38px;height:44px;border-radius:8px;background:#e5484d;color:#fff;font-size:11px;font-weight:800;display:grid;place-items:center;letter-spacing:.04em}
/* proposta */
.sl-prop{display:flex;flex-direction:column}
.sl-doc{background:#fff;border-radius:16px;box-shadow:0 22px 46px -28px rgba(6,32,43,.5);padding:20px 22px 12px;max-width:380px}
.sl-doc-h{display:flex;align-items:center;gap:10px;padding-bottom:12px}
.sl-doc-h b{flex:1;font-size:16px}
.sl-doc-h small{background:#eef3f8;border-radius:99px;padding:2px 10px}
.sl-doc-logo{width:26px;height:26px;border-radius:8px;background:linear-gradient(135deg,#0b4279,#7cc4ff)}
.sl-doc-r{display:flex;justify-content:space-between;gap:14px;padding:10px 0;border-top:1px dashed #e1e8f0;font-size:14px}
.sl-doc-r span{color:#6b7b8f}
.sl-doc-r b{text-align:right;animation:sl-docfill 10s var(--d) infinite both}
@keyframes sl-docfill{0%{opacity:0;transform:translateX(10px)}5%,82%{opacity:1;transform:none}90%,100%{opacity:0;transform:translateX(10px)}}
.sl-wa-msg{position:relative;align-self:flex-end;display:flex;align-items:center;gap:12px;max-width:100%;margin-top:-22px;background:#dcf8e7;border-radius:16px 16px 4px 16px;padding:10px 14px;box-shadow:0 18px 36px -22px rgba(6,32,43,.55);animation:sl-wain 10s infinite both}
@keyframes sl-wain{0%,30%{opacity:0;transform:translateY(16px) scale(.96)}36%,88%{opacity:1;transform:none}95%,100%{opacity:0;transform:translateY(16px) scale(.96)}}
.sl-seen{position:relative;width:46px;height:18px;font-size:12px;font-weight:600;align-self:flex-end}
.sl-seen i{position:absolute;right:0;bottom:0;font-style:normal}
.sl-seen i.a{color:#6b7b8f;opacity:0;animation:sl-seena 10s infinite both}
.sl-seen i.b{color:var(--t2);animation:sl-seenb 10s infinite both}
@keyframes sl-seena{0%,58%{opacity:1}62%,100%{opacity:0}}
@keyframes sl-seenb{0%,60%{opacity:0}64%,100%{opacity:1}}
/* previsão */
.sl-proj-h{display:flex;justify-content:space-between;align-items:center;gap:10px 16px;flex-wrap:wrap;font-size:14px}
.sl-proj-h span{display:inline-flex;align-items:center;gap:6px;color:#4a5b70;font-size:13px}
.sl-proj-h i{width:11px;height:11px;border-radius:3px;margin-left:6px}
.sl-proj-h i.mn,.sl-col-bar i.mn{background:linear-gradient(#7cc4ff,#0b4279)}
.sl-proj-h i.mx,.sl-col-bar i.mx{background:repeating-linear-gradient(135deg,#bccbdc 0 5px,#d9e3ee 5px 10px)}
.sl-proj-g{display:grid;grid-template-columns:repeat(8,1fr);gap:clamp(5px,1.2vw,12px);height:200px;margin-top:22px;border-bottom:1px solid #c9d6e3}
.sl-col{display:flex;flex-direction:column;align-items:center;gap:6px;height:100%;min-width:0}
.sl-col small{font-weight:600;margin-bottom:-24px}
.sl-col-bar{position:relative;flex:1;width:100%}
.sl-col-bar i{position:absolute;bottom:0;left:0;right:0;border-radius:6px 6px 0 0;transform-origin:bottom;animation:sl-grow 10s infinite both}
.sl-col-bar i.mx{height:var(--b);animation-delay:calc(var(--d) + .25s)}
.sl-col-bar i.mn{height:var(--a);left:16%;right:16%;animation-delay:var(--d)}
@keyframes sl-grow{0%{transform:scaleY(0)}16%,84%{transform:scaleY(1)}94%,100%{transform:scaleY(0)}}
.sl-proj-f{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:4px 14px;margin-top:34px;padding:12px 16px;background:#fff;border-radius:12px;font-size:14px}
.sl-proj-f span{color:#6b7b8f}
.sl-proj-f b{color:#0b4279}
/* taxa */
.sl-bolix{position:relative;display:grid;grid-template-columns:auto 1fr;gap:16px;align-items:center;background:#fff;border-radius:16px;padding:16px 18px;box-shadow:0 22px 46px -28px rgba(6,32,43,.5)}
.sl-bolix b{font-size:16px}
.sl-qrx{position:relative;display:block;width:88px;height:88px;padding:4px;border:1px solid #e1e8f0;border-radius:12px;background:#fff}
.sl-qrx svg{display:block;width:100%;height:100%}
.sl-qrx-pix{position:absolute;left:50%;top:50%;display:grid;place-items:center;width:30px;height:30px;margin:-15px 0 0 -15px;border-radius:9px;background:#fff;box-shadow:0 0 0 3px #fff}
.sl-fee-tag{display:flex;align-items:center;justify-content:center;gap:8px;margin:16px 0 0;padding:10px 14px;border-radius:12px;background:#fff;font-size:13.5px;color:#34455a;box-shadow:0 12px 28px -22px rgba(6,32,43,.5)}
.sl-fee-tag b{display:inline;color:#0b4279;font-family:var(--display);font-size:16px}
.sl-barcode{display:block;height:20px;margin-top:9px;max-width:150px;background:repeating-linear-gradient(90deg,#071f38 0 2px,transparent 2px 4px,#071f38 4px 5px,transparent 5px 8px,#071f38 8px 11px,transparent 11px 13px)}
.sl-paid{position:absolute;right:16px;bottom:14px;border:2px solid #16a34a;color:#16a34a;background:#fff;font-size:12px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;padding:3px 10px;border-radius:8px;transform:rotate(-8deg);animation:sl-stamp 10s infinite both}
@keyframes sl-stamp{0%,20%{opacity:0;transform:rotate(-8deg) scale(1.9)}26%,90%{opacity:1;transform:rotate(-8deg) scale(1)}96%,100%{opacity:0;transform:rotate(-8deg) scale(1)}}
.sl-split{position:relative;height:44px;margin:24px 25% 0;border:2px solid #c3d2e1;border-bottom:0;border-radius:14px 14px 0 0}
.sl-split::before{content:"";position:absolute;left:50%;top:-26px;width:2px;height:24px;margin-left:-1px;background:#c3d2e1}
.sl-flow{position:absolute;inset:-2px -2px 0}
.sl-flow i{position:absolute;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:var(--t);box-shadow:0 0 0 4px rgba(6,147,227,.2);opacity:0;animation:sl-flowa 10s infinite both}
.sl-flow.b i{background:#0b2f55;box-shadow:0 0 0 4px rgba(11,51,64,.15);animation-name:sl-flowb}
@keyframes sl-flowa{0%,28%{left:50%;top:-24px;opacity:0}31%{left:50%;top:-24px;opacity:1}36%{left:50%;top:1px}44%{left:1px;top:1px}52%{left:1px;top:100%;opacity:1}56%,100%{left:1px;top:100%;opacity:0}}
@keyframes sl-flowb{0%,28%{left:50%;top:-24px;opacity:0}31%{left:50%;top:-24px;opacity:1}36%{left:50%;top:1px}44%{left:calc(100% - 1px);top:1px}52%{left:calc(100% - 1px);top:100%;opacity:1}56%,100%{left:calc(100% - 1px);top:100%;opacity:0}}
.sl-accts{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.sl-accts.three{grid-template-columns:repeat(3,1fr);gap:10px}.sl-accts.three .sl-acct{padding:12px 10px;font-size:12.5px}.sl-acct.c b i{background:#0693e3}
.sl-split.three{margin:24px calc(16.66% - 1px) 0}.sl-split.three::after{content:"";position:absolute;left:50%;top:0;bottom:0;width:2px;margin-left:-1px;background:#c3d2e1}
.sl-flow.c i{background:#0693e3;animation-name:sl-flowc}
@keyframes sl-flowc{0%,28%{left:50%;top:-24px;opacity:0}31%{left:50%;top:-24px;opacity:1}36%{left:50%;top:1px}52%{left:50%;top:100%;opacity:1}56%,100%{left:50%;top:100%;opacity:0}}
.sl-acct{background:#fff;border-radius:14px;padding:14px;font-size:13.5px;box-shadow:0 16px 34px -24px rgba(6,32,43,.5);min-width:0}
.sl-acct span{font-weight:700}
.sl-acct b{height:8px;border-radius:99px;background:#e6edf4;margin:10px 0 8px;overflow:hidden}
.sl-acct b i{display:block;height:100%;width:var(--w);border-radius:inherit;background:linear-gradient(90deg,#0b4279,#7cc4ff);animation:sl-acc 10s infinite both}
.sl-acct.b b i{background:#0b2f55}
@keyframes sl-acc{0%,50%{width:0}62%,90%{width:var(--w)}97%,100%{width:0}}
/* grade */
.sl-grade{display:flex;flex-direction:column;gap:10px;background:linear-gradient(160deg,#edf3fa,#e8f0f6)}
.sl-gm{max-width:84%;padding:10px 14px;border-radius:16px;font-size:14.5px;line-height:1.45;background:#fff;box-shadow:0 12px 26px -20px rgba(6,32,43,.5);overflow:hidden}
.sl-gm.r{align-self:flex-end;background:#d9f7e6;border-bottom-right-radius:4px;animation:sl-g1 10s infinite both}
.sl-gm.l{align-self:flex-start;border-bottom-left-radius:4px}
.sl-gm.typing{display:flex;gap:5px;max-height:0;padding-top:0;padding-bottom:0;margin-top:-10px;opacity:0;animation:sl-g2 10s infinite both}
.sl-gm.typing i{width:7px;height:7px;border-radius:50%;background:#8a99ab;animation:sl-blink 1.2s infinite}
.sl-gm.typing i:nth-child(2){animation-delay:.15s}.sl-gm.typing i:nth-child(3){animation-delay:.3s}
.sl-gm.file{display:flex;align-items:center;gap:12px;animation:sl-g3 10s infinite both}
.sl-gm.l:not(.typing):not(.file){animation:sl-g4 10s infinite both}
.sl-gchips{display:flex;flex-wrap:wrap;gap:8px;animation:sl-g5 10s infinite both}
.sl-gchips i{font-style:normal;font-size:12.5px;font-weight:600;padding:6px 12px;border-radius:99px;background:#fff;border:1px solid #c4defa;color:#0b4279}
@keyframes sl-g1{0%{opacity:0;transform:translateY(10px)}5%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
@keyframes sl-g2{0%,8%{opacity:0;max-height:0;padding-top:0;padding-bottom:0;margin-top:-10px}11%,26%{opacity:1;max-height:40px;padding-top:12px;padding-bottom:12px;margin-top:0}29%,100%{opacity:0;max-height:0;padding-top:0;padding-bottom:0;margin-top:-10px}}
@keyframes sl-g3{0%,28%{opacity:0;transform:translateY(10px)}33%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
@keyframes sl-g4{0%,42%{opacity:0;transform:translateY(10px)}47%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
@keyframes sl-g5{0%,56%{opacity:0;transform:translateY(10px)}62%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
@media(max-width:860px){.sl-dif-head{grid-template-columns:1fr;gap:28px}.sl-seal{width:124px;height:124px}.sl-dif-row{grid-template-columns:1fr;gap:30px;margin-top:72px}.sl-dif-row.rev .sl-dif-txt{order:0}}
@media(max-width:640px){.sl-ribbons{height:112px;margin:-60px 0 24px}.sl-ribbon{padding:12px 0}.sl-dsc{padding:20px;min-height:0;border-radius:22px}.sl-split{margin-left:22%;margin-right:22%}.sl-acct{padding:12px;font-size:12.5px}.sl-paid{right:12px;bottom:10px}.sl-barcode{max-width:110px}.sl-proj-g{height:170px}}

/* Quem usa (sections/Proof.js): only with real, authorized content */

@keyframes sl-rot{to{transform:rotate(360deg)}}
.sl-glow::after{content:"";position:absolute;inset:0;border-radius:inherit;padding:1.5px;pointer-events:none;background:conic-gradient(from var(--ang),transparent 0deg,var(--t) 60deg,#fef84c 95deg,transparent 150deg,transparent 360deg);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;opacity:0;transition:opacity .4s}
.sl-card.sl-glow::before{content:"";position:absolute;inset:0;border-radius:inherit;padding:1.5px;pointer-events:none;background:conic-gradient(from var(--ang),transparent 0deg,var(--t) 60deg,#fef84c 95deg,transparent 150deg,transparent 360deg);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;opacity:0;transition:opacity .4s;z-index:2}
.sl-card.sl-glow:hover::before,.sl-card.sl-glow:focus-within::before{opacity:1;animation:sl-spin 3.2s linear infinite}
.sl-glow:hover::after,.sl-glow:focus-within::after{opacity:1;animation:sl-spin 3.2s linear infinite}

/* channel and resource cards */
.sl-res{background:var(--bg-soft);padding:clamp(64px,7vw,96px) 0}
.sl-res-g{display:grid;grid-template-columns:repeat(5,1fr);gap:20px}
.sl-card{position:relative;background:#fff;border:1px solid var(--border);border-radius:var(--radius-lg);overflow:hidden;transition:transform .18s var(--ease),box-shadow .18s var(--ease),border-color .18s var(--ease)}
.sl-card:hover,.sl-card:focus-within{transform:translateY(-3px);border-color:var(--border-2);box-shadow:var(--shadow-lg)}
.sl-card::after{content:"";position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .25s;background:radial-gradient(240px circle at var(--mx,50%) var(--my,50%),rgba(11,66,121,.1),transparent 70%)}
.sl-card:hover::after{opacity:1}
.sl-card-pic{aspect-ratio:16/10;overflow:hidden;background:var(--bg-softer)}
.sl-card-pic img{width:100%;height:100%;object-fit:cover;object-position:top left}
.sl-card-body{position:relative;padding:22px 20px 24px}
.sl-card-ic{position:absolute;top:-22px;left:18px;display:grid;place-items:center;width:44px;height:44px;border-radius:12px;background:#fff;color:var(--brand);box-shadow:var(--shadow-card)}
.sl-card-ic.static{position:static;margin-bottom:14px}
.sl-card h3{font-family:var(--display);font-weight:700;font-size:18px;color:var(--ink);margin:20px 0 4px;transition:color .18s}
.sl-card-ic.static+h3{margin-top:0}
.sl-card:hover h3{color:var(--brand)}
.sl-card p{font-size:14px;line-height:1.45;color:var(--muted)}
.sl-art{position:relative;height:100%;display:grid;place-items:center;overflow:hidden;color:#fff;background:linear-gradient(135deg,#0b4279,#071f38)}
.sl-art.ig{background:linear-gradient(135deg,#f6f8fc,#dfe7f3)}.sl-art.ms{background:linear-gradient(135deg,#00b2ff,#006aff)}.sl-art.tg{background:linear-gradient(135deg,#2aabee,#1c7bb8)}.sl-art.wa{background:linear-gradient(135deg,#f6f8fc,#dfe7f3)}.sl-art.wa .sl-art-msgs i,.sl-art.ig .sl-art-msgs i{background:rgba(11,66,121,.1)}.sl-art.st{background:linear-gradient(135deg,#14283a,#3b6d8c)}.sl-art.tu{background:linear-gradient(135deg,#7c5cff,#3b3a8c)}
.sl-art-big{opacity:.95;filter:drop-shadow(0 10px 18px rgba(0,0,0,.25))}
.sl-art-big svg{fill:#fff!important}
.sl-art-big svg path{fill:#fff}
.sl-art-msgs i,.sl-art-dots i,.sl-art-bars i{position:absolute;background:rgba(255,255,255,.22);border-radius:99px}
.sl-art-msgs i:nth-child(1){left:12%;top:18%;width:34%;height:12px}.sl-art-msgs i:nth-child(2){right:12%;bottom:18%;width:28%;height:12px}
.sl-art-dots i{width:10px;height:10px;bottom:16%}.sl-art-dots i:nth-child(1){left:36%}.sl-art-dots i:nth-child(2){left:48%}.sl-art-dots i:nth-child(3){left:60%}
.sl-art-bars i{bottom:0;width:7%;border-radius:6px 6px 0 0}.sl-art-bars i:nth-child(1){left:14%;height:30%}.sl-art-bars i:nth-child(2){left:26%;height:46%}.sl-art-bars i:nth-child(3){left:38%;height:36%}.sl-art-bars i:nth-child(4){left:50%;height:60%}.sl-art-bars i:nth-child(5){left:62%;height:50%}
@media(max-width:1100px){.sl-res-g{grid-template-columns:repeat(3,1fr)}}
@media(max-width:860px){.sl-res-g{grid-template-columns:repeat(2,1fr)}}
@media(max-width:560px){.sl-res-g{grid-template-columns:1fr}}

/* the system from the inside */
.sl-gal-sec{padding:clamp(64px,7vw,96px) 0;background:#fff;overflow:hidden}
.sl-tabs{display:flex;gap:8px;justify-content:center;margin:0 auto;max-width:100%;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding:2px}
.sl-tabs::-webkit-scrollbar{display:none}
.sl-tab{all:unset;box-sizing:border-box;cursor:pointer;flex:none;scroll-snap-align:center;position:relative;padding:11px 18px 14px;border-radius:12px;font-size:15px;font-weight:600;color:var(--muted);transition:color .2s,background .2s}
.sl-tab:hover{color:var(--ink)}
.sl-tab:focus-visible{outline:2px solid var(--brand)}
.sl-tab.on{color:var(--ink);background:var(--bg-soft)}
.sl-tab-bar{position:absolute;left:14px;right:14px;bottom:5px;height:2px;border-radius:2px;background:var(--border);overflow:hidden}
.sl-tab-bar i{display:block;height:100%;width:0;background:var(--brand);animation:sl-fillx linear both}
.sl-gal{position:relative;max-width:1000px;margin:26px auto 0;perspective:1600px}
.sl-gal-frame{--rx:0deg;--ry:0deg;transform:rotateX(var(--rx)) rotateY(var(--ry));transition:transform .3s ease-out;border-radius:var(--radius-lg);overflow:hidden;background:#fff;border:1px solid var(--border);box-shadow:var(--shadow-lg)}
.sl-gal-bar{display:flex;align-items:center;gap:7px;padding:11px 14px;border-bottom:1px solid var(--border);background:var(--bg-softer);font-size:12.5px;color:var(--muted)}
.sl-gal-bar i{width:9px;height:9px;border-radius:50%;background:var(--border-2)}
.sl-gal-bar span{margin-left:8px}
.sl-gal-imgs{position:relative;aspect-ratio:16/10;background:#fff}
.sl-gal-imgs img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:top left;opacity:0;transform:scale(1.03);transition:opacity .6s ease,transform 1.2s ease}
.sl-gal-imgs img.on{opacity:1;transform:none}
.sl-gal-cap{text-align:center;color:var(--text);font-size:16px;margin:20px auto 0;max-width:620px;min-height:3em}

/* who uses it (only with authorized content) */
.sl-proof{background:var(--bg-soft);padding:clamp(64px,7vw,96px) 0}
.sl-proof-logos{list-style:none;margin:0 auto;padding:0;display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:20px 44px;max-width:980px}
.sl-proof-logos img{display:block;height:44px;width:auto;max-width:180px;object-fit:contain;filter:grayscale(1);opacity:.75;transition:filter .3s,opacity .3s}
.sl-proof-logos li:hover img{filter:none;opacity:1}
.sl-proof-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:20px;margin-top:44px}
.sl-proof-card{margin:0;border-radius:16px;padding:28px;background:#fff;border:1px solid var(--border);display:flex;flex-direction:column;gap:20px}
.sl-proof-card blockquote{margin:0;font-size:16px;line-height:26px;color:var(--text)}
.sl-proof-card figcaption{display:flex;flex-direction:column;gap:2px;margin-top:auto;font-size:14px;color:var(--muted)}
.sl-proof-card figcaption b{color:var(--ink);font-size:16px;font-weight:500}

/* examples of the assistant: cards that pass across the screen */
.sl-tst{background:var(--bg-soft);padding:clamp(64px,7vw,96px) 0;overflow-x:clip}
.sl-tst-marq{width:100%;overflow:hidden;outline-offset:-2px;-webkit-mask-image:linear-gradient(90deg,transparent,#000 4%,#000 96%,transparent);mask-image:linear-gradient(90deg,transparent,#000 4%,#000 96%,transparent)}
.sl-tst-track{display:flex;gap:20px;width:max-content;padding:4px 0;animation:sl-marq 90s linear infinite}
.sl-tst-copy{display:contents}
.sl-tst-marq:hover .sl-tst-track,.sl-tst-marq:focus-within .sl-tst-track{animation-play-state:paused}
.sl-tc{flex:0 0 360px;width:360px;min-height:300px;display:flex;flex-direction:column;gap:20px;padding:28px;background:#fff;border:1px solid var(--border);border-radius:16px}
.sl-tc-h{display:flex;align-items:center;gap:16px}
.sl-tc-h .sl-av{width:44px;height:44px}
.sl-tc-h b{display:block;font-weight:500;color:var(--ink);font-size:16px}
.sl-tc-h small{font-size:12px;color:var(--muted)}
.sl-tc-b{display:flex;flex-direction:column;gap:10px;padding-top:20px;border-top:1px solid var(--border);flex:1}
.sl-tc-b p{max-width:90%;padding:10px 13px;border-radius:14px;font-size:14.5px;line-height:1.5}
.sl-tc-b p.a{align-self:flex-end;background:#d9f7e6;color:#0f1d33;border-bottom-right-radius:4px}
.sl-tc-b p.z{align-self:flex-start;background:var(--bg-soft);color:var(--navy);border-bottom-left-radius:4px}
@media(max-width:560px){.sl-tc{flex-basis:300px;width:300px;padding:22px}}

/* how it works: four cards side by side, like the plans of a price table */
.sl-how{background:var(--bg-soft);padding:clamp(64px,7vw,96px) 0}
.sl-how-g{display:grid;grid-template-columns:repeat(4,1fr);gap:24px;align-items:stretch}
.sl-plan{all:unset;box-sizing:border-box;cursor:pointer;position:relative;display:flex;flex-direction:column;gap:6px;padding:32px 26px 36px;background:#fff;border:1px solid var(--border);border-radius:var(--radius-lg);box-shadow:var(--shadow-card);text-align:left;overflow:hidden;transition:transform .18s var(--ease),box-shadow .18s var(--ease),border-color .18s var(--ease)}
.sl-plan:hover{transform:translateY(-3px);border-color:var(--border-2)}
.sl-plan:focus-visible{outline:2px solid var(--brand);outline-offset:3px}
.sl-plan.on{border:2px solid var(--brand);padding:31px 25px 35px;box-shadow:0 12px 32px rgba(11,66,121,.18)}
.sl-plan-badge{align-self:flex-start;padding:4px 16px;border-radius:999px;background:#98a2b3;color:#fff;font-family:var(--display);font-weight:700;font-size:13px;transition:background .3s}
.sl-plan.on .sl-plan-badge,.sl-plan.done .sl-plan-badge{background:var(--brand)}
.sl-plan-n{font-family:var(--display);font-weight:800;font-size:3.5rem;line-height:1.08;color:var(--navy);margin-top:10px}
.sl-plan-t{font-family:var(--display);font-weight:700;font-size:20px;color:var(--ink)}
.sl-plan-d{font-size:15px;line-height:1.5;color:var(--muted);margin-bottom:16px;min-height:66px}
.sl-plan-div{height:1px;background:var(--border);margin-bottom:12px}
.sl-plan-ck{position:relative;padding-left:30px;margin-bottom:10px;font-size:15px;color:var(--text)}
.sl-plan-ck::before{content:"";position:absolute;left:0;top:2px;width:20px;height:20px;border-radius:50%;background:rgba(11,66,121,.12) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%230b8279' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 6 9 17l-5-5'/%3E%3C/svg%3E") center/12px no-repeat}
.sl-plan-bar{position:absolute;left:0;right:0;bottom:0;height:4px;background:transparent}
.sl-plan-bar i{display:block;height:100%;width:0;background:var(--brand);animation:sl-fillx linear both}
.sl-plan:not(.on) .sl-plan-bar i{display:none}
.sl-still .sl-plan.on .sl-plan-bar i{width:100%}
@media(max-width:1040px){.sl-how-g{grid-template-columns:repeat(2,1fr)}}
@media(max-width:560px){.sl-how-g{grid-template-columns:1fr;max-width:440px;margin:0 auto}.sl-plan-d{min-height:0}}

/* hiring card */
.sl-offer{background:var(--bg-soft);padding:0 0 clamp(64px,7vw,96px)}
.sl-offer-c{background:conic-gradient(from var(--ang),rgba(11,66,121,.12) 0,var(--brand) 16%,rgba(11,66,121,.12) 34%,rgba(11,66,121,.12) 100%);border-radius:24px;box-shadow:0 12px 32px rgba(11,66,121,.15)}
.sl-offer-c:not(.on){animation-play-state:paused}
.sl-offer-in{display:grid;grid-template-columns:1.2fr .8fr;gap:32px;align-items:center;padding:clamp(24px,4vw,44px);border-radius:22px;background:#fff}
.sl-offer-in>*{min-width:0}
.sl-plan-badge.static{display:inline-block;margin-bottom:16px;background:var(--brand)}
.sl-offer h2{font-family:var(--display);font-weight:600;font-size:clamp(1.5rem,3vw,2.1rem);line-height:1.2;letter-spacing:-.02em;color:var(--ink);margin-bottom:18px}
.sl-offer ul{list-style:none;padding:0;display:grid;gap:12px}
.sl-offer li{position:relative;padding-left:30px;color:var(--text)}
.sl-offer li::before{content:"";position:absolute;left:0;top:2px;width:20px;height:20px;border-radius:50%;background:rgba(11,66,121,.12) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%230b8279' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 6 9 17l-5-5'/%3E%3C/svg%3E") center/12px no-repeat}
.sl-offer-box{padding:26px;border:1px solid var(--border);border-radius:16px;background:var(--bg-softer);display:grid;gap:12px}
.sl-offer-box b{font-family:var(--display);font-size:20px;color:var(--ink)}
.sl-offer-box p{font-size:15px}
.sl-offer-box .st-btn{width:100%}
@media(max-width:860px){.sl-offer-in{grid-template-columns:1fr}}

/* demonstration form */
.sl-demo{background:#fff;padding:clamp(64px,7vw,96px) 0}
.sl-demo-g{display:grid;grid-template-columns:1fr 1.1fr;gap:56px;align-items:start}
.sl-demo-g>*{min-width:0}
.sl-demo .sl-h2,.sl-demo .sl-sub{text-align:left;margin-left:0}
.sl-form{display:grid;grid-template-columns:1fr 1fr;gap:14px;background:#fff;border:1px solid var(--border);border-radius:var(--radius-lg);padding:26px;box-shadow:var(--shadow-card)}
.sl-form label{display:grid;gap:6px;font-size:14px;font-weight:600;color:var(--navy);min-width:0}
.sl-form .wide{grid-column:1/-1}
.sl-form input:not([type=checkbox]),.sl-form textarea{width:100%;font:inherit;font-weight:400;font-size:15px;color:var(--ink);border:1px solid var(--border);border-radius:var(--radius);padding:12px 14px;background:#fff;transition:border-color .2s,box-shadow .2s}
.sl-form textarea{resize:vertical;min-height:84px}
.sl-form input:focus,.sl-form textarea:focus{outline:none;border-color:var(--brand-hi);box-shadow:0 0 0 3px rgba(11,66,121,.18)}
.sl-check{display:flex!important;align-items:flex-start;gap:10px!important;font-weight:400!important;color:var(--text)!important}
.sl-check input{width:18px;height:18px;margin:2px 0 0;accent-color:var(--brand);flex:none}
.sl-check a{color:var(--brand-2);text-decoration:underline}
.sl-hp{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}
.sl-form-err{margin:0;color:#b91c1c;font-size:14px}
.sl-form .st-btn{width:100%;padding:14px 20px}
.sl-form .st-btn:disabled{opacity:.7;cursor:wait}
.sl-demo-ok{background:#eef6ff;border:1px solid #bcdcfa;border-radius:var(--radius-lg);padding:30px;scroll-margin:96px}
.sl-demo-ok:focus{outline:none}
.sl-demo-ok b{display:block;font-size:20px;color:var(--brand-2)}
.sl-demo-ok p{margin:8px 0 0;color:var(--text)}
@media(max-width:860px){.sl-demo-g{grid-template-columns:1fr;gap:28px}}
@media(max-width:520px){.sl-form{grid-template-columns:1fr;padding:20px}}

/* security */
.sl-sec-sec{padding:clamp(64px,7vw,96px) 0;background:var(--bg-soft)}
.sl-sec-g{display:grid;grid-template-columns:repeat(3,1fr);gap:20px}
.sl-card-flat .sl-card-body{padding:28px 24px}
.sl-legal{text-align:center;margin-top:28px;font-size:14px}
.sl-legal a{color:var(--brand-2);text-decoration:underline;text-underline-offset:3px}
@media(max-width:860px){.sl-sec-g{grid-template-columns:1fr}}

/* closing band, under a strip that crosses the page at an angle */
.sl-band{position:relative;padding:clamp(88px,10vw,128px) 0 clamp(64px,8vw,96px);background:radial-gradient(80% 120% at 85% 10%,rgba(11,66,121,.3),transparent 55%),linear-gradient(135deg,#061a30 0,#071f38 100%);overflow:hidden}
.sl-ribbon{position:absolute;top:28px;left:-4%;right:-4%;transform:rotate(-1.6deg);background:var(--brand);color:#fff;padding:12px 0;overflow:hidden}
.sl-ribbon .sl-marq{-webkit-mask-image:none;mask-image:none}
.sl-ribbon .sl-track{gap:30px;animation-duration:38s;animation-direction:normal}
.sl-chip{display:inline-flex;align-items:center;gap:30px;font-family:var(--display);font-weight:600;font-size:17px;white-space:nowrap}
.sl-chip em{width:8px;height:8px;border-radius:50%;background:#fff;opacity:.7}
.sl-band-in{display:flex;align-items:center;justify-content:center;gap:48px;text-align:center}
.sl-band-copy{min-width:0}
.sl-band-copy h2{font-family:var(--display);font-weight:800;font-size:clamp(1.75rem,3.5vw,2.5rem);line-height:1.15;color:#fff;margin:0 auto 12px;max-width:560px}
.sl-band-copy p{color:rgba(255,255,255,.75);font-size:18px;margin-bottom:28px}
.sl-band-cta{display:flex;flex-wrap:wrap;justify-content:center;gap:12px}
.sl-band-art{flex:0 0 auto;width:120px;height:120px;display:grid;place-items:center;border-radius:34px;background:linear-gradient(145deg,#0693e3,#0b4279);box-shadow:0 20px 40px -16px rgba(6,147,227,.6);animation:sl-float 6s ease-in-out infinite}
.sl-band-art.b{width:96px;height:96px;border-radius:28px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);box-shadow:none;transform:rotate(12deg);animation:none}
@media(max-width:860px){.sl-band-in{flex-direction:column;gap:32px}.sl-band-art.b{display:none}.sl-band-art{width:96px;height:96px}}
@media(max-width:480px){.sl-band-cta .st-btn{width:100%}}

/* questions */
.sl-faq-sec{padding:clamp(64px,7vw,96px) 0}
.sl-faq{max-width:812px;margin:0 auto;display:grid;gap:14px}
.sl-q{background:#fff;border:1px solid var(--border);border-radius:var(--radius);transition:border-color .18s var(--ease),box-shadow .18s var(--ease)}
.sl-q:hover,.sl-q:focus-within{border-color:var(--border-2);box-shadow:var(--shadow-card)}
.sl-q>button{all:unset;box-sizing:border-box;cursor:pointer;width:100%;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:22px 26px;font-family:var(--display);font-weight:700;font-size:17px;color:var(--navy);border-radius:var(--radius)}
.sl-q>button:focus-visible{outline:2px solid var(--brand);outline-offset:2px}
.sl-q .i{position:relative;flex:none;width:18px;height:18px}
.sl-q .i::before,.sl-q .i::after{content:"";position:absolute;background:var(--muted);border-radius:2px;transition:transform .2s,opacity .2s}
.sl-q .i::before{left:0;top:50%;width:100%;height:2px;margin-top:-1px}
.sl-q .i::after{top:0;left:50%;width:2px;height:100%;margin-left:-1px}
.sl-q.open .i::after{opacity:0;transform:rotate(90deg)}
.sl-qa{overflow:hidden;transition:max-height .3s var(--ease)}
.sl-qa p{padding:0 26px 22px;font-size:15.5px;line-height:1.65;color:var(--muted)}

/* the round WhatsApp button */
.sl-wa{position:fixed;right:20px;bottom:20px;width:58px;height:58px;border-radius:50%;background:#25d366;display:grid;place-items:center;box-shadow:0 14px 30px -10px rgba(37,211,102,.7);z-index:40;transition:transform .2s}
.sl-wa:hover{transform:scale(1.08)}
.sl-wa svg{filter:brightness(0) invert(1)}
@media(prefers-reduced-motion:reduce){.sl-card,.sl-plan,.sl-q{transition:none}.sl-card:hover,.sl-plan:hover{transform:none}}

/* scenes drawn with CSS */
.sl-av{width:26px;height:26px;border-radius:50%;flex:none;background:radial-gradient(circle at 50% 38%,#dbeeff 0 28%,transparent 30%),radial-gradient(circle at 50% 110%,#dbeeff 0 45%,transparent 47%),#0b4279}
@keyframes sl-gone{0%,45%{opacity:1;transform:none}60%,85%{opacity:0;transform:translateX(30%)}100%{opacity:1;transform:none}}
@keyframes sl-typing-out{0%,82%{opacity:1;max-height:40px}100%{opacity:0;max-height:0;padding-top:0;padding-bottom:0;margin-bottom:-12px}}
.sl-pdf{flex:none;width:38px;height:44px;border-radius:8px;background:#e5484d;color:#fff;font-size:11px;font-weight:800;display:grid;place-items:center;letter-spacing:.04em}
.sl-doc{background:#fff;border-radius:16px;box-shadow:0 22px 46px -28px rgba(6,32,43,.5);padding:20px 22px 12px;max-width:380px}
.sl-doc-h{display:flex;align-items:center;gap:10px;padding-bottom:12px}
.sl-doc-h b{flex:1;font-size:16px}
.sl-doc-h small{background:#eef3f8;border-radius:99px;padding:2px 10px}
.sl-doc-logo{width:26px;height:26px;border-radius:8px;background:linear-gradient(135deg,#0b4279,#7cc4ff)}
.sl-doc-r{display:flex;justify-content:space-between;gap:14px;padding:10px 0;border-top:1px dashed #e1e8f0;font-size:14px}
.sl-doc-r span{color:#6b7b8f}
.sl-doc-r b{text-align:right;animation:sl-docfill 10s var(--d) infinite both}
@keyframes sl-docfill{0%{opacity:0;transform:translateX(10px)}5%,82%{opacity:1;transform:none}90%,100%{opacity:0;transform:translateX(10px)}}
.sl-seen{position:relative;width:46px;height:18px;font-size:12px;font-weight:600;align-self:flex-end}
.sl-seen i{position:absolute;right:0;bottom:0;font-style:normal}
.sl-seen i.a{color:#6b7b8f;opacity:0;animation:sl-seena 10s infinite both}
.sl-seen i.b{color:var(--t2);animation:sl-seenb 10s infinite both}
@keyframes sl-seena{0%,58%{opacity:1}62%,100%{opacity:0}}
@keyframes sl-seenb{0%,60%{opacity:0}64%,100%{opacity:1}}
.sl-proj-h{display:flex;justify-content:space-between;align-items:center;gap:10px 16px;flex-wrap:wrap;font-size:14px}
.sl-proj-h span{display:inline-flex;align-items:center;gap:6px;color:#4a5b70;font-size:13px}
.sl-proj-h i{width:11px;height:11px;border-radius:3px;margin-left:6px}
.sl-proj-h i.mn,.sl-col-bar i.mn{background:linear-gradient(#7cc4ff,#0b4279)}
.sl-proj-h i.mx,.sl-col-bar i.mx{background:repeating-linear-gradient(135deg,#bccbdc 0 5px,#d9e3ee 5px 10px)}
.sl-proj-g{display:grid;grid-template-columns:repeat(8,1fr);gap:clamp(5px,1.2vw,12px);height:200px;margin-top:22px;border-bottom:1px solid #c9d6e3}
.sl-col{display:flex;flex-direction:column;align-items:center;gap:6px;height:100%;min-width:0}
.sl-col small{font-weight:600;margin-bottom:-24px}
.sl-col-bar{position:relative;flex:1;width:100%}
.sl-col-bar i{position:absolute;bottom:0;left:0;right:0;border-radius:6px 6px 0 0;transform-origin:bottom;animation:sl-grow 10s infinite both}
.sl-col-bar i.mx{height:var(--b);animation-delay:calc(var(--d) + .25s)}
.sl-col-bar i.mn{height:var(--a);left:16%;right:16%;animation-delay:var(--d)}
@keyframes sl-grow{0%{transform:scaleY(0)}16%,84%{transform:scaleY(1)}94%,100%{transform:scaleY(0)}}
.sl-proj-f{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:4px 14px;margin-top:34px;padding:12px 16px;background:#fff;border-radius:12px;font-size:14px}
.sl-proj-f span{color:#6b7b8f}
.sl-proj-f b{color:#0b4279}
@keyframes sl-acc{0%,50%{width:0}62%,90%{width:var(--w)}97%,100%{width:0}}
.sl-gchips{display:flex;flex-wrap:wrap;gap:8px;animation:sl-g5 10s infinite both}
.sl-gchips i{font-style:normal;font-size:12.5px;font-weight:600;padding:6px 12px;border-radius:99px;background:#fff;border:1px solid #c4defa;color:#0b4279}
@keyframes sl-g1{0%{opacity:0;transform:translateY(10px)}5%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
@keyframes sl-g2{0%,8%{opacity:0;max-height:0;padding-top:0;padding-bottom:0;margin-top:-10px}11%,26%{opacity:1;max-height:40px;padding-top:12px;padding-bottom:12px;margin-top:0}29%,100%{opacity:0;max-height:0;padding-top:0;padding-bottom:0;margin-top:-10px}}
@keyframes sl-g3{0%,28%{opacity:0;transform:translateY(10px)}33%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
@keyframes sl-g4{0%,42%{opacity:0;transform:translateY(10px)}47%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
@keyframes sl-g5{0%,56%{opacity:0;transform:translateY(10px)}62%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
.sl-about{background:#fff;padding:clamp(56px,6vw,88px) 0}
.sl-about-g{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}
.sl-about-b{background:var(--bg-soft);border:1px solid var(--border);border-radius:var(--radius-lg);padding:28px}
.sl-about-b h3{margin:0 0 10px;font-family:var(--display);font-size:20px;line-height:1.2;color:var(--ink)}
.sl-about-b p{margin:0;font-size:16px;line-height:1.55;color:var(--text)}
.sl-about-c{list-style:none;margin:20px 0 0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}
.sl-about-c li{display:flex;gap:12px;align-items:flex-start;padding:18px;border:1px solid var(--border);border-radius:var(--radius-lg);background:#fff}
.sl-about-c li>span{flex:none;display:grid;place-items:center;width:38px;height:38px;border-radius:12px;background:var(--bg-soft);color:var(--brand)}
.sl-about-c b{display:block;font-family:var(--display);font-size:16px;color:var(--ink);margin-bottom:4px}
.sl-about-c p{margin:0;font-size:14px;line-height:1.5;color:var(--text)}
@media(max-width:1100px){.sl-about-c{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:860px){.sl-about-g{grid-template-columns:1fr}}
@media(max-width:560px){.sl-about-c{grid-template-columns:1fr}}

/* orbit: the channels turn around the logo over the faint symbol; two glass strips run below */
.sl-orbit{position:relative;overflow:hidden;background:radial-gradient(60% 60% at 50% 20%,rgba(6,147,227,.28),transparent 70%),#050d18;color:#fff;padding:clamp(48px,6vw,80px) 0 clamp(110px,10vw,150px)}
.sl-orbit-bg{position:absolute;left:50%;top:-6%;width:min(900px,120vw);transform:translateX(-50%);opacity:.05;pointer-events:none;user-select:none}
.sl-orbit .st-wrap{position:relative}
.sl-orbit-stage{position:relative;width:min(540px,92vw);aspect-ratio:1;margin:0 auto 8px}
.sl-ring{position:absolute;left:50%;top:50%;border-radius:50%;border:1px solid rgba(255,255,255,.1);transform:translate(-50%,-50%);animation:sl-turn 60s linear infinite;background:radial-gradient(closest-side,rgba(255,255,255,.04),transparent)}
.sl-ring.outer{width:100%;height:100%}.sl-ring.inner{width:62%;height:62%;animation-duration:44s;animation-direction:reverse}
.sl-orb{position:absolute;left:50%;top:50%;width:0;height:0;transform:rotate(var(--a))}
.sl-orb-in{position:absolute;left:0;top:0;transform:translateY(calc(var(--r,0px) * -1)) rotate(calc(var(--a) * -1))}
.sl-ring.outer .sl-orb-in{--r:min(262px,44vw)}.sl-ring.inner .sl-orb-in{--r:min(164px,27vw)}
.sl-orb-up{position:absolute;display:grid;place-items:center;width:64px;height:64px;margin:-32px 0 0 -32px;border-radius:50%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(6px);box-shadow:0 10px 30px -8px rgba(0,0,0,.6);animation:sl-turn 60s linear infinite reverse;color:#cfe6ff}
.sl-ring.inner .sl-orb-up{width:52px;height:52px;margin:-26px 0 0 -26px;animation-duration:44s;animation-direction:normal}
.sl-orb-up>*{flex:none}
.sl-orbit-core{position:absolute;left:50%;top:50%;width:104px;height:104px;margin:-52px 0 0 -52px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 30% 25%,#1c4f86,#0b2f55);border:1px solid rgba(255,255,255,.25);box-shadow:0 0 0 10px rgba(124,196,255,.08),0 0 60px rgba(6,147,227,.55)}
.sl-orbit-core img{width:58px;height:58px}
@keyframes sl-turn{to{transform:translate(-50%,-50%) rotate(360deg)}}
.sl-orb-up{transform:none}
.sl-orbit-head{position:relative;text-align:center;max-width:820px;margin:0 auto 36px}
.sl-pill{display:inline-block;padding:7px 16px;border-radius:99px;border:1px solid rgba(124,196,255,.45);background:rgba(11,66,121,.45);font:600 12.5px var(--display);letter-spacing:.06em;text-transform:uppercase;color:#cfe6ff;margin-bottom:18px}
.sl-pill.dark{background:#fff;color:var(--brand);border-color:var(--border)}
.sl-orbit-head h2{font-family:var(--display);font-weight:700;font-size:clamp(1.9rem,4.4vw,3.2rem);line-height:1.08;letter-spacing:-.035em;margin-bottom:16px;color:#fff}
.sl-orbit-head h2 em,.sl-orbit-head em{font-family:"Instrument Serif",Georgia,serif;font-style:italic;font-weight:400;letter-spacing:0;background:linear-gradient(90deg,#fff,#9cc7ff);-webkit-background-clip:text;background-clip:text;color:transparent}
.sl-orbit-head p{font-size:17px;line-height:1.5;color:#9fb3c8;margin-bottom:22px}
.sl-orbit .sl-marq{margin-top:12px}
.sl-glass-track{gap:14px;animation-duration:48s}.sl-glass-track.rev{animation-direction:normal;animation-duration:56s}
.sl-gtile{flex:none;display:inline-flex;align-items:center;gap:10px;padding:12px 20px;border-radius:99px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);color:#dbe9f8;font:500 15px var(--display);backdrop-filter:blur(4px);transition:background .2s,border-color .2s,transform .2s}
.sl-gtile:hover{background:rgba(124,196,255,.16);border-color:rgba(124,196,255,.5);transform:translateY(-2px)}
.sl-gtile svg{color:#7cc4ff}
@media(max-width:640px){.sl-orbit-stage{margin-bottom:4px}.sl-orb-up{width:50px;height:50px;margin:-25px 0 0 -25px}.sl-orb-up img{max-width:34px}.sl-orbit-core{width:84px;height:84px;margin:-42px 0 0 -42px}.sl-orbit-core img{width:46px;height:46px}}
@media(max-width:640px){.sl-ring.outer .sl-orb-in{--r:36vw}.sl-ring.inner .sl-orb-in{--r:22vw}}

/* big cards of the channels and parts */
.sl-big-g{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}
.sl-big{position:relative;overflow:hidden;border-radius:24px;color:#fff;background:linear-gradient(160deg,#16418a 0%,#0b2f6b 45%,#071f44 100%);border:1px solid rgba(124,196,255,.22);min-height:360px;display:flex;flex-direction:column;box-shadow:0 20px 40px -24px rgba(7,31,68,.6);transition:transform .25s var(--ease),box-shadow .25s var(--ease)}
.sl-big.wide{grid-column:span 2}
.sl-big:hover{transform:translateY(-4px);box-shadow:0 28px 50px -22px rgba(7,31,68,.75)}
.sl-big::after{content:"";position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .25s;background:radial-gradient(260px circle at var(--mx,50%) var(--my,50%),rgba(255,255,255,.16),transparent 70%)}
.sl-big:hover::after{opacity:1}
.sl-big::before{content:"";position:absolute;right:-20%;top:-30%;width:90%;height:90%;background:linear-gradient(115deg,transparent 40%,rgba(180,170,255,.35) 60%,transparent 75%);transform:rotate(12deg);pointer-events:none}
.sl-big-bg{position:absolute;right:-8%;bottom:-18%;width:70%;opacity:.07;pointer-events:none;user-select:none}
.sl-big-pic{position:relative;flex:1;min-height:200px;display:grid;place-items:center;padding:22px 22px 0;transform:perspective(900px) rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg));transition:transform .2s}
.sl-scn.shot{width:100%;max-width:420px;border-radius:14px;overflow:hidden;border:1px solid rgba(255,255,255,.2);box-shadow:0 24px 40px -16px rgba(0,0,0,.6);aspect-ratio:16/10;background:#fff}
.sl-scn.shot img{width:100%;height:100%;object-fit:cover;object-position:top left}
.sl-scn.ch{position:relative;width:100%;height:220px}
.sl-scn.ch span{position:absolute;animation:sl-float 6s ease-in-out infinite;filter:drop-shadow(0 14px 22px rgba(0,0,0,.4))}
.sl-scn.ch .a{left:10%;top:18%}.sl-scn.ch .b{left:34%;top:42%;animation-delay:-1.5s}.sl-scn.ch .c{left:58%;top:14%;animation-delay:-3s}
.sl-scn.ch .d,.sl-scn.ch .e{display:grid;place-items:center;width:60px;height:60px;border-radius:18px;background:#fff;animation-delay:-4s}.sl-scn.ch .d{left:76%;top:52%}.sl-scn.ch .e{left:6%;top:62%;animation-delay:-2s}
.sl-scn.gl{position:relative;width:100%;height:200px;display:grid;place-items:center}
.sl-scn.gl>span{display:grid;place-items:center;width:120px;height:120px;border-radius:32px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.25);backdrop-filter:blur(6px);box-shadow:0 20px 40px -14px rgba(0,0,0,.5);animation:sl-float 6s ease-in-out infinite}
.sl-scn.gl b{position:absolute;left:12%;right:12%;bottom:0;height:60px;display:block}
.sl-scn.gl b i{position:absolute;bottom:0;width:9%;border-radius:8px 8px 0 0;background:rgba(124,196,255,.35)}
.sl-scn.gl b i:nth-child(1){left:6%;height:30%}.sl-scn.gl b i:nth-child(2){left:24%;height:55%}.sl-scn.gl b i:nth-child(3){left:42%;height:42%}.sl-scn.gl b i:nth-child(4){left:60%;height:78%}.sl-scn.gl b i:nth-child(5){left:78%;height:100%}
.sl-scn.gl b.dots i{bottom:8px;width:10px;height:10px;border-radius:50%;background:rgba(255,255,255,.5)}.sl-scn.gl b.dots i:nth-child(1){left:38%}.sl-scn.gl b.dots i:nth-child(2){left:48%}.sl-scn.gl b.dots i:nth-child(3){left:58%}
.sl-big-body{position:relative;padding:20px 24px 24px;padding-right:72px}
.sl-big-body h3{font-family:var(--display);font-weight:700;font-size:22px;letter-spacing:-.02em;margin-bottom:4px;color:#fff}
.sl-big-body p{font-size:15px;line-height:1.45;color:#b9cde3}
.sl-plus{position:absolute;right:20px;bottom:20px;z-index:3;display:grid;place-items:center;width:40px;height:40px;border-radius:50%;border:0;background:linear-gradient(135deg,#7c8cff,#5b5bf0);color:#fff;cursor:pointer;box-shadow:0 8px 20px -6px rgba(91,91,240,.8);transition:transform .25s var(--ease)}
.sl-plus:hover{transform:scale(1.1)}.sl-big.open .sl-plus{transform:rotate(45deg)}
.sl-plus:focus-visible{outline:2px solid #fff;outline-offset:3px}
.sl-big-more{position:absolute;inset:0;z-index:2;display:flex;flex-direction:column;justify-content:flex-end;gap:16px;padding:24px 24px 76px;background:linear-gradient(180deg,rgba(7,31,68,.72),rgba(7,31,68,.97) 55%);animation:sl-pop .25s var(--ease)}
.sl-big-more[hidden]{display:none}
.sl-big-more ul{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.sl-big-more li{position:relative;padding-left:22px;font-size:15px;color:#e5efff}
.sl-big-more li::before{content:"";position:absolute;left:0;top:7px;width:8px;height:8px;border-radius:50%;background:#7cc4ff}
.sl-big-more .st-btn{align-self:flex-start}
@media(max-width:1000px){.sl-big-g{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:640px){.sl-big-g{grid-template-columns:1fr}.sl-big.wide{grid-column:auto}.sl-scn.ch{height:200px}}
@media(prefers-reduced-motion:reduce){.sl-ring,.sl-orb-up,.sl-scn.ch span,.sl-scn.gl>span{animation:none}}

/* inbox: three small cards and a drawn screen with the reading of the assistant */
.sl-inb{background:#fff;padding:clamp(56px,6vw,88px) 0}
.sl-serif{font-family:"Instrument Serif",Georgia,serif;font-style:italic;font-weight:400;letter-spacing:0;color:var(--brand)}
.sl-inb-3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px;margin-bottom:28px}
.sl-mini{position:relative;overflow:hidden;padding:24px;border-radius:24px;border:1px solid var(--border);background:linear-gradient(180deg,#f0fbf5,#fff 45%);display:flex;flex-direction:column;gap:14px;transition:transform .2s var(--ease),box-shadow .2s var(--ease)}
.sl-mini:hover{transform:translateY(-3px);box-shadow:var(--shadow-lg)}
.sl-mini::after{content:"";position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .25s;background:radial-gradient(220px circle at var(--mx,50%) var(--my,50%),rgba(37,211,102,.12),transparent 70%)}.sl-mini:hover::after{opacity:1}
.sl-mini header{display:flex;align-items:center;gap:12px}
.sl-mini .ic{display:grid;place-items:center;flex:none;width:44px;height:44px;border-radius:14px;background:#dcf7e6;color:#1a9a55}.sl-mini .ic.ig{background:#fff}
.sl-mini h3{font-family:var(--display);font-weight:700;font-size:19px;letter-spacing:-.02em;color:var(--ink)}
.sl-mini p{font-size:15.5px;line-height:1.5;color:var(--text)}
.sl-mini .box{margin-top:auto;display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px;border-radius:16px;background:rgba(255,255,255,.7);border:1px solid var(--border)}
.sl-mini .chip{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:99px;background:#fff;border:1px solid var(--border);font:600 13.5px var(--display);color:var(--ink)}
.sl-mini .chip b{display:inline-grid;place-items:center;min-width:20px;height:20px;border-radius:99px;background:#dcf7e6;color:#1a9a55;font-size:12px}
.sl-mini .avs{display:inline-flex}.sl-mini .avs i,.av{display:inline-grid;place-items:center;font-style:normal;font:700 12px var(--display);width:34px;height:34px;border-radius:50%;background:#dbe7f5;color:var(--brand);border:2px solid #fff;position:relative}.sl-mini .avs i+i{margin-left:-10px}
.sl-mini .box.row{flex-wrap:nowrap;font-size:14px;color:var(--text);line-height:1.35}.sl-mini .box.row b{color:var(--ink)}
.sl-inb-app{display:grid;grid-template-columns:300px minmax(0,1fr) 260px;border-radius:24px;overflow:hidden;border:1px solid var(--border);background:#fff;box-shadow:var(--shadow-lg);text-align:left}
.sl-inb-app .l{padding:18px 8px;border-right:1px solid var(--border)}.sl-inb-app .l>b{display:block;padding:0 12px 10px;font:700 17px var(--display);color:var(--ink)}
.sl-inb-app .row{display:flex;align-items:center;gap:10px;padding:10px 12px;font-size:13.5px;color:var(--text);border-radius:12px;position:relative}.sl-inb-app .row.hot:first-of-type,.sl-inb-app .row:nth-of-type(1){background:#eef9f2}
.sl-inb-app .row span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sl-inb-app .row b{display:block;color:var(--ink);font-size:14px}.sl-inb-app .row u{text-decoration:none;margin-left:6px;padding:1px 7px;border-radius:99px;background:#fff1e6;color:#d4571a;font-size:11px;font-weight:700}
.sl-inb-app small{flex:none;font-size:11.5px;color:var(--muted)}
.sl-inb-app .av{flex:none}.sl-inb-app .av em{position:absolute;right:-3px;bottom:-3px;display:grid;place-items:center;width:16px;height:16px;border-radius:50%;background:#fff;border:1px solid var(--border)}
.sl-inb-app .m{padding:18px;display:flex;flex-direction:column;gap:12px;background:#efeae2}
.sl-inb-app .m .top{display:flex;align-items:center;gap:10px;margin:-18px -18px 6px;padding:12px 18px;background:#fff;border-bottom:1px solid var(--border);font-size:13px;color:var(--muted)}.sl-inb-app .m .top b{display:block;color:var(--ink);font-size:15px}
.sl-inb-app .m p{max-width:78%;padding:10px 14px;border-radius:14px;background:#fff;font-size:14.5px;line-height:1.45;color:var(--ink);box-shadow:0 1px 2px rgba(0,0,0,.06)}.sl-inb-app .m .aud{background:#fff;border-left:3px solid #1a9a55;font-size:13.5px;color:var(--text)}
.sl-inb-app .r{padding:18px;border-left:1px solid var(--border);background:linear-gradient(180deg,#f3f7ff,#fff);display:flex;flex-direction:column;gap:12px}.sl-inb-app .r header{display:flex;align-items:center;gap:8px;color:#4b5df0}.sl-inb-app .r header b{font:700 15px var(--display);color:var(--ink)}
.sl-inb-app .r ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}.sl-inb-app .r li{padding:8px 12px;border-radius:10px;background:#fff;border:1px solid var(--border);font-size:13.5px;color:var(--ink)}
.sl-inb-app .r small{margin-top:auto;line-height:1.4}
@media(max-width:1000px){.sl-inb-3{grid-template-columns:1fr}.sl-inb-app{grid-template-columns:minmax(0,1fr)}.sl-inb-app .l{border-right:0;border-bottom:1px solid var(--border)}.sl-inb-app .r{border-left:0;border-top:1px solid var(--border)}.sl-inb-app .m{min-height:200px}}
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.sl-about-strip{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0;margin:0 0 28px;border:1px solid var(--border);border-radius:var(--radius-lg);background:var(--bg-soft);overflow:hidden}
.sl-about-strip>div{padding:20px 24px;border-left:1px solid var(--border)}.sl-about-strip>div:first-child{border-left:0}
.sl-about-strip dt{font-family:var(--display);font-size:15px;color:var(--ink);margin-bottom:6px}.sl-about-strip dd{margin:0;font-size:14.5px;line-height:1.5;color:var(--text)}
.sl-ax{display:grid;grid-template-columns:240px minmax(0,1fr);gap:20px;align-items:stretch}
.sl-ax-tabs{display:flex;flex-direction:column;gap:6px}
.sl-ax-tabs button{display:flex;justify-content:space-between;align-items:center;gap:8px;text-align:left;padding:14px 16px;border:1px solid var(--border);border-radius:14px;background:#fff;font:inherit;font-family:var(--display);font-size:15px;color:var(--ink);cursor:pointer;transition:all .18s var(--ease)}
.sl-ax-tabs button em{font-style:normal;font-size:12px;min-width:24px;text-align:center;padding:2px 7px;border-radius:99px;background:var(--bg-soft);color:var(--brand)}
.sl-ax-tabs button:hover{transform:translateX(3px);box-shadow:var(--shadow-card)}
.sl-ax-tabs button.on{background:var(--brand);border-color:var(--brand);color:#fff}.sl-ax-tabs button.on em{background:rgba(255,255,255,.2);color:#fff}
.sl-ax-stage{position:relative;display:grid;gap:14px;padding:22px;border:1px solid var(--border);border-radius:var(--radius-lg);background:linear-gradient(180deg,#fff,var(--bg-soft));min-width:0}
.sl-ax-list{display:flex;flex-wrap:wrap;gap:8px}.sl-ax-list[hidden]{display:none}
.sl-ax-list button{display:inline-flex;align-items:center;gap:8px;padding:8px 14px 8px 8px;border:1px solid var(--border);border-radius:99px;background:#fff;font:inherit;font-size:14px;color:var(--ink);cursor:pointer;transition:all .18s var(--ease)}
.sl-ax-list button span{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--bg-soft);color:var(--brand)}
.sl-ax-list button:hover{box-shadow:var(--shadow-card);transform:translateY(-1px)}
.sl-ax-list button.on{border-color:var(--brand);box-shadow:0 0 0 3px rgba(0,60,120,.12)}.sl-ax-list button.on span{background:var(--brand);color:#fff}
.sl-ax-card{position:relative;overflow:hidden;padding:28px;border-radius:18px;background:#fff;border:1px solid var(--border);box-shadow:var(--shadow-card);animation:axIn .35s var(--ease)}
.sl-ax-ic{display:grid;place-items:center;width:56px;height:56px;border-radius:16px;background:var(--brand);color:#fff;margin-bottom:16px}
.sl-ax-card h3{margin:0 0 8px;font-family:var(--display);font-size:clamp(22px,2.4vw,28px);color:var(--ink)}
.sl-ax-card p{margin:0 0 16px;font-size:17px;line-height:1.55;color:var(--text);max-width:56ch}
.sl-ax-card ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:8px}
.sl-ax-card li{padding:6px 12px;border-radius:99px;background:var(--bg-soft);border:1px solid var(--border);font-size:13px;color:var(--brand)}
.sl-ax-bar{position:absolute;left:0;bottom:0;height:3px;width:100%;background:var(--brand);transform-origin:left;animation:axBar linear forwards}
.sl-ax-nav{display:flex;align-items:center;justify-content:flex-end;gap:10px;font-size:13px;color:var(--text)}
.sl-ax-nav button{width:34px;height:34px;border-radius:50%;border:1px solid var(--border);background:#fff;font-size:18px;cursor:pointer;color:var(--ink)}
@keyframes axIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes axBar{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@media(max-width:860px){.sl-about-strip{grid-template-columns:1fr}.sl-about-strip>div{border-left:0;border-top:1px solid var(--border)}.sl-about-strip>div:first-child{border-top:0}
.sl-ax{grid-template-columns:minmax(0,1fr)}.sl-ax-tabs{flex-direction:row;overflow-x:auto;padding-bottom:4px}.sl-ax-tabs button{flex:none;white-space:nowrap}.sl-ax-stage{padding:14px}.sl-ax-list{flex-wrap:nowrap;overflow-x:auto;padding-bottom:4px}.sl-ax-list button{flex:none;white-space:nowrap}.sl-ax-card{padding:20px}}
@media(prefers-reduced-motion:reduce){.sl-ax-card{animation:none}}
.sl-fun{position:relative;overflow:hidden;color:#fff;padding:clamp(64px,7vw,104px) 0;background:radial-gradient(900px 500px at 85% 10%,#1d5fb4 0%,transparent 60%),linear-gradient(160deg,#0a2a52 0%,#071a35 100%)}
.sl-fun-bg{position:absolute;left:-6%;bottom:-18%;width:min(640px,70vw);opacity:.06;pointer-events:none}
.sl-fun-in{position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:clamp(28px,4vw,64px);align-items:center;text-align:left}
.sl-fun .sl-h2{color:#fff;text-align:left}.sl-fun .sl-serif{color:#8cc8ff}.sl-fun .sl-sub{color:#c6d9ef;text-align:left;margin-left:0}
.sl-fun-list{list-style:none;margin:26px 0 28px;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.sl-fun-list li{display:flex;flex-direction:column;gap:6px;padding:16px;border-radius:16px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);font-size:13.5px;line-height:1.45;color:#c6d9ef}
.sl-fun-list li b{color:#fff;font:600 15px var(--display)}.sl-fun-list .ic{display:grid;place-items:center;width:36px;height:36px;border-radius:10px;background:rgba(124,196,255,.18);color:#bfe0ff}
.sl-fun-vis{position:relative;perspective:1200px}
.sl-fun-shot{border-radius:18px;overflow:hidden;border:1px solid rgba(255,255,255,.2);box-shadow:0 40px 80px rgba(0,0,0,.45);transform:rotateX(var(--rx,0deg)) rotateY(calc(-8deg + var(--ry,0deg)));transition:transform .25s ease;background:#fff}
.sl-fun-shot img{display:block;width:100%;height:auto}
.sl-fun-fl{position:absolute;display:flex;flex-direction:column;gap:6px;padding:12px 14px;border-radius:14px;background:rgba(10,30,60,.85);border:1px solid rgba(255,255,255,.22);backdrop-filter:blur(8px);font-size:12.5px;color:#dcebfb;box-shadow:0 14px 34px rgba(0,0,0,.4);animation:slFunFloat 6s ease-in-out infinite}
.sl-fun-fl b{color:#fff;font:600 13px var(--display)}.sl-fun-fl small{font-size:10.5px;color:#9fc0e4}
.sl-fun-fl i{display:block;height:8px;border-radius:99px;background:linear-gradient(90deg,#4da3ff,#7cc4ff)}.sl-fun-fl i:nth-of-type(2){width:72%}.sl-fun-fl i:nth-of-type(3){width:45%}
.sl-fun-fl span{padding:3px 10px;border-radius:99px;background:rgba(255,255,255,.12);align-self:flex-start}
.sl-fun-fl.a{left:-18px;bottom:-22px;width:190px}.sl-fun-fl.b{right:-10px;top:-20px;animation-delay:-3s}
@keyframes slFunFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
.sl-still .sl-fun-fl{animation:none}
@media(max-width:900px){.sl-fun-in{grid-template-columns:minmax(0,1fr)}.sl-fun-fl.a{left:6px}.sl-fun-fl.b{right:6px}.sl-fun-shot{transform:none}}
@media(max-width:520px){.sl-fun-list{grid-template-columns:minmax(0,1fr)}.sl-fun-fl.a{width:160px}}
@media(prefers-reduced-motion:reduce){.sl-fun-fl{animation:none}}
`;

export default css;

