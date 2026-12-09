// The CSS of the public site. Its look follows a modern product landing page: white and soft-gray sections of 96px, 12px and 20px corners,
// titles of 36px in a grotesque face, a dark band, strips that run slowly and blocks that rise 14px when they enter the screen. The colors
// are variables of the frame (Shell.js: --brand, --ink, --navy...), so the brand changes in one place. `.sl-still` (reduced motion) and
// `.sl-loop:not(.on)` (off screen) stop every animation. The scenes of the phones (proposal, projection, fee, grade) are the drawn ones.
const css = `
@property --ang{syntax:"<angle>";initial-value:0deg;inherits:false}
.sl{--t:var(--h-7cc4ff);--t2:var(--h-0b4279);--t3:var(--h-7cc4ff);color:var(--text);overflow-x:clip}
.sl *{box-sizing:border-box}
:where(.sl) :where(h1,h2,h3,p,ul,ol,figure){margin:0}
.sl img{max-width:100%;display:block}
/* reveal: the blocks rise 14px and fade in over .5s (the same curve and time as the reference) */
.sl-rv{opacity:0;transform:translateY(14px);transition:opacity .5s var(--ease),transform .5s var(--ease)}
.sl-rv.in,.sl-rv[data-in]{opacity:1;transform:none}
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
.sl-h2{font-family:var(--display);font-weight:800;font-size:clamp(2rem,1.2rem + 2.4vw,3.2rem);line-height:1.04;letter-spacing:-.05em;color:var(--ink);margin-bottom:16px;text-wrap:balance}
.sl-sub{max-width:720px;margin:0 auto;font-size:clamp(.875rem,.615rem + .513vw,1rem);line-height:1.5;color:var(--text)}
.sl-hl{color:var(--brand)}

/* opening */
.sl-hero{padding:clamp(40px,6vw,64px) 0 clamp(56px,8vw,96px);background:radial-gradient(60% 80% at 85% 20%,rgba(11,66,121,.09),transparent 60%),radial-gradient(50% 60% at 10% 90%,rgba(11,66,121,.06),transparent 60%),var(--h-fff);overflow:hidden}
.sl-hero-in{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:32px;align-items:center}
.sl-hero-copy{min-width:0}
.sl-hpill{display:inline-flex;align-items:center;gap:10px;max-width:100%;margin-bottom:18px;padding:5px 14px 5px 5px;border:1px solid rgba(11,66,121,.3);border-radius:999px;background:rgba(11,66,121,.06);color:var(--navy);font-size:14px;font-weight:600;line-height:1.3;transition:border-color .2s,background .2s}
.sl-hpill:hover{border-color:var(--brand);background:rgba(11,66,121,.1)}
.sl-hpill-tag{flex:none;padding:3px 9px;border-radius:999px;background:var(--brand);color:var(--h-fff);font-size:12px;font-weight:700}
.sl-hpill svg{color:var(--brand)}
.sl-h1{font-family:var(--display);font-weight:800;font-size:clamp(2.4rem,4.8vw,4rem);line-height:1.02;letter-spacing:-.055em;color:var(--ink);margin:0 0 28px}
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
.sl-roles-stack span{width:40px;height:40px;border-radius:50%;border:2.5px solid var(--h-fff);margin-left:-10px;display:grid;place-items:center;color:var(--h-fff);background:var(--brand)}
.sl-roles-stack span:first-child{margin-left:0}
.sl-roles-stack span:nth-child(2){background:var(--navy)}
.sl-roles-stack span:nth-child(3){background:var(--brand-2)}
.sl-roles-stack span:nth-child(4){background:var(--h-3b6d8c)}
.sl-roles-stack span:nth-child(5){background:var(--ink)}
.sl-meta-badge{display:inline-flex;align-items:center;gap:10px;font-family:var(--display);font-weight:600;font-size:17px;color:var(--navy)}
.sl-hv{position:relative;perspective:1200px;padding:34px 18px 40px 40px;min-width:0}
.sl-float{position:absolute;z-index:3;display:grid;place-items:center;width:68px;height:68px;animation:sl-float 6s ease-in-out infinite}
.sl-float img{width:100%;height:100%;filter:drop-shadow(0 10px 18px rgba(15,27,61,.22))}.sl-float.f1{top:0;left:0}
.sl-float.f2{left:-4px;bottom:110px;animation-delay:-2s}
.sl-float.f3{right:-2px;bottom:-2px;animation-delay:-4s;width:60px;height:60px}
.sl-float.f4{right:14px;top:6px;animation-delay:-1s;width:54px;height:54px}
.sl-mach{--rx:0deg;--ry:0deg;position:relative;transform:rotateX(var(--rx)) rotateY(var(--ry));transition:transform .25s ease-out;border-radius:24px;padding:18px;background:linear-gradient(160deg,var(--h-0b2f55),var(--h-071f38));color:var(--h-fff);box-shadow:var(--shadow-lg)}
.sl-mach-top{display:flex;align-items:center;gap:10px;font-size:14px;padding:2px 4px 14px}
.sl-mach-top .sl-live{margin-left:auto;font-size:12px}
.sl-live{display:inline-flex;align-items:center;gap:8px;color:var(--t3);font-size:13px;font-weight:600}
.sl-live i{width:9px;height:9px;border-radius:50%;background:var(--t3);animation:sl-pulse 1.8s ease-in-out infinite}
.sl-mach-steps{list-style:none;margin:0 0 14px;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.sl-mach-steps li{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:600;color:rgba(255,255,255,.55);padding:8px 9px;border-radius:12px;border:1px solid rgba(255,255,255,.1);transition:color .3s,background .3s,border-color .3s;min-width:0}
.sl-mach-steps em{width:22px;height:22px;border-radius:7px;display:grid;place-items:center;font-style:normal;font-size:11.5px;background:rgba(255,255,255,.1);flex:none;transition:background .3s,color .3s}
.sl-mach-steps li.on{color:var(--h-fff);background:rgba(6,147,227,.18);border-color:rgba(124,196,255,.55)}
.sl-mach-steps li.on em,.sl-mach-steps li.done em{background:var(--t);color:var(--h-041a33)}
.sl-mach-steps li.done{color:rgba(255,255,255,.8)}
.sl-mach-chat{display:flex;flex-direction:column;gap:9px;min-height:250px;padding:14px;border-radius:16px;background:rgba(4,20,27,.55);border:1px solid rgba(255,255,255,.08)}
.sl-mach-cap{margin:14px 4px 2px;text-align:center;font-family:var(--display);font-weight:600;font-size:18px;color:var(--h-fff)}
.sl-mm{max-width:86%;padding:10px 13px;border-radius:15px;font-size:14px;line-height:1.42;animation:sl-pop .38s var(--ease) both}
.sl-mm.r{align-self:flex-end;background:var(--t);color:var(--h-041a33);border-bottom-right-radius:4px}
.sl-mm.l{align-self:flex-start;background:var(--h-fff);color:var(--h-0f1d33);border-bottom-left-radius:4px}
.sl-mm.hand{align-self:stretch;max-width:none;display:flex;align-items:center;gap:10px;background:rgba(124,196,255,.12);border:1px dashed rgba(124,196,255,.6);color:var(--h-dbeeff);font-weight:600}
.sl-mm.typing{display:flex;gap:5px;padding:13px 14px}
.sl-mm.typing i{width:7px;height:7px;border-radius:50%;background:var(--h-8a99ab);animation:sl-blink 1.2s infinite}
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
.sl-dark{padding:clamp(64px,8vw,104px) 0;background:radial-gradient(60% 80% at 100% 0%,rgba(11,66,121,.3),transparent 60%),var(--h-071f38);color:var(--h-c3cfdb);overflow:hidden}
.sl-dark-in{display:grid;grid-template-columns:1fr 1fr;gap:clamp(32px,5vw,72px);align-items:center}
.sl-dark-in>*{min-width:0}
.sl-dark-h{font-family:var(--display);font-weight:500;font-size:clamp(2rem,3.6vw,2.75rem);letter-spacing:-.03em;line-height:1.12;color:var(--h-fff);margin-bottom:16px}
.sl-dark-sub{font-size:17px;margin-bottom:24px}
.sl-dark-list{list-style:none;padding:0;display:grid;gap:12px;margin-bottom:32px}
.sl-dark-list li{display:flex;align-items:flex-start;gap:10px;color:var(--h-fff);font-weight:500}
.sl-dark-list svg{flex:none;margin-top:3px;color:var(--brand-light)}
.sl-dark-acts{display:flex;flex-wrap:wrap;gap:12px}
.sl-btn-line{border:1.5px solid rgba(255,255,255,.35);color:var(--h-fff);background:none}
.sl-btn-line:hover{border-color:var(--h-fff)}
.sl-spin{padding:2px;border-radius:24px;background:conic-gradient(from var(--ang),rgba(255,255,255,.1) 0,var(--brand-light) 14%,rgba(255,255,255,.1) 32%,rgba(255,255,255,.1) 100%);animation:sl-spin 7s linear infinite}
.sl-ai-in{border-radius:22px;background:var(--h-fff);color:var(--text);padding:20px;box-shadow:var(--shadow-lg)}
.sl-ai-ask{margin-left:auto;max-width:88%;padding:11px 14px;border-radius:16px 16px 4px 16px;background:var(--brand);color:var(--h-fff);font-size:14.5px;line-height:1.45}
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
.sl-marq{position:relative;overflow:hidden;-webkit-mask-image:linear-gradient(90deg,transparent,var(--h-000) 10%,var(--h-000) 90%,transparent);mask-image:linear-gradient(90deg,transparent,var(--h-000) 10%,var(--h-000) 90%,transparent)}
.sl-marq:hover .sl-track{animation-play-state:paused}
.sl-track{display:flex;align-items:center;gap:25px;width:max-content;animation:sl-marq 60s linear infinite reverse}
.sl-tile{flex:none;display:grid;place-items:center;width:60px;height:60px;border-radius:12px;color:var(--h-fff);transition:transform .18s var(--ease)}
.sl-tile:hover{transform:translateY(-2px)}
.sl-tile.brand{background:var(--h-fff);box-shadow:var(--shadow-card)}.sl-tile.d3{background:transparent}
.sl-tile.c1{background:var(--h-0b4279)}.sl-tile.c2{background:var(--h-14283a)}.sl-tile.c3{background:var(--h-e5484d)}.sl-tile.c4{background:var(--h-3b6d8c)}.sl-tile.c5{background:var(--h-7c5cff)}.sl-tile.c6{background:var(--h-f08a24)}.sl-tile.c7{background:var(--h-1f7ae0)}.sl-tile.c8{background:var(--h-061a30)}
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
.sl-ribbon.front{transform:translateY(-50%) rotate(-3deg);background:linear-gradient(90deg,var(--h-fef84c),var(--h-fffa8a) 55%,var(--h-fef84c));color:var(--h-0b4279);box-shadow:0 18px 40px -18px rgba(7,31,56,.55)}
.sl-ribbon.back{transform:translateY(-50%) rotate(3.4deg);background:var(--h-0b2f55);color:var(--h-7cc4ff);filter:blur(1.2px);opacity:.92}
.sl-ribbon.back .sl-track{animation-direction:reverse;animation-duration:40s}
.sl-dif-head{display:grid;grid-template-columns:1fr auto;gap:40px;align-items:center}
.sl-dif-head .sl-sub{margin:12px 0 0;max-width:640px;text-align:left}
.sl-strike{position:relative;color:var(--h-8a99ab);white-space:nowrap}
.sl-strike svg{position:absolute;left:-3%;width:106%;top:50%;height:.42em;transform:translateY(-35%);overflow:visible}
.sl-strike path{fill:none;stroke:var(--h-0693e3);stroke-width:4;stroke-linecap:round;stroke-dasharray:230;stroke-dashoffset:230;transition:stroke-dashoffset 1s .55s cubic-bezier(.6,0,.2,1)}
.sl-dif-head.in .sl-strike path,.sl-dif-head[data-in] .sl-strike path,.sl-still .sl-strike path{stroke-dashoffset:0}
.sl-seal{position:relative;width:168px;height:168px;flex:none}
.sl-seal>svg{width:100%;height:100%;animation:sl-rot 24s linear infinite}
.sl-seal text{font:700 11px "Geist",sans-serif;letter-spacing:.12em;fill:var(--h-0b4279)}
.sl-seal-in{position:absolute;inset:25%;border-radius:50%;background:var(--deep);color:var(--h-fef84c);display:grid;place-items:center;box-shadow:0 16px 34px -16px rgba(4,20,27,.8)}
.sl-dif-row{display:grid;grid-template-columns:1fr 1.06fr;gap:64px;align-items:center;margin-top:96px}
.sl-dif-row.rev .sl-dif-txt{order:2}
.sl-dif-n{display:inline-flex;align-items:center;gap:12px;font-size:14px;font-weight:700;letter-spacing:.1em;color:var(--t2)}
.sl-dif-n::after{content:"";width:40px;height:2px;background:currentColor;opacity:.5}
.sl-dif-txt h3{font-size:clamp(24px,2.6vw,34px);line-height:1.12;letter-spacing:-.025em;margin:14px 0 0}
.sl-dif-txt p{font-size:17px;line-height:1.65;color:var(--h-4a5b70);margin:14px 0 0}
.sl-dif-txt ul{list-style:none;padding:0;margin:22px 0 0;display:grid;gap:11px}
.sl-dif-txt li{position:relative;padding-left:32px;font-weight:500;line-height:1.45}
.sl-dif-txt li::before{content:"";position:absolute;left:0;top:0;width:21px;height:21px;border-radius:50%;background:var(--h-dbeeff)}
.sl-dif-txt li::after{content:"";position:absolute;left:8px;top:4px;width:5px;height:10px;border:solid var(--t2);border-width:0 2px 2px 0;transform:rotate(45deg)}
.sl-dsc{position:relative;border-radius:26px;background:linear-gradient(160deg,var(--h-eef6ff),var(--h-eaf0f7));border:1px solid var(--h-e1e9f1);padding:32px;min-height:340px;overflow:hidden;isolation:isolate}
.sl-dsc::before{content:"";position:absolute;width:260px;height:260px;right:-80px;top:-90px;border-radius:50%;background:radial-gradient(circle,rgba(124,196,255,.45),transparent 70%);z-index:-1}
.sl-dsc b,.sl-dsc small{display:block}
.sl-dsc small{color:var(--h-6b7b8f);font-size:12.5px}
.sl-dsc-note{margin-top:12px}
.sl-an-sec{padding-top:clamp(56px,6vw,88px)}
.sl-an-head{max-width:760px;margin:0 auto;text-align:center}.sl-an-head .sl-sub{margin:12px auto 0;text-align:center}
.sl-an-h{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;flex-wrap:wrap}
.sl-an-ver{display:inline-block;padding:4px 12px;border-radius:99px;background:var(--h-dff5e8);color:var(--h-14683a);font:600 12.5px var(--display)}.sl-an-ver.est{background:var(--h-fff2d6);color:var(--h-7a5200)}
.sl-an-r{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;margin-bottom:8px;border-radius:14px;background:var(--h-fff);border:1px solid var(--h-e1e9f1);font-weight:500;opacity:0;animation:sl-an-in .5s var(--d,0s) both}
.sl-an-r span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sl-an-r i{flex:none;font-style:normal;font:600 12.5px var(--display);padding:4px 10px;border-radius:99px;background:var(--h-dff5e8);color:var(--h-14683a)}
.sl-an-r.rv i{background:var(--h-fff2d6);color:var(--h-7a5200)}.sl-an-r.pd i{background:var(--h-e8edf3);color:var(--h-4a5b70)}
.sl-an-f{margin-top:12px;padding:12px 14px;border-radius:14px;border:1px dashed var(--h-b9cde2);color:var(--h-355372);font-size:14px}
.sl-an-path{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:8px 0 22px}
.sl-an-st{position:relative;display:grid;gap:8px;justify-items:center;text-align:center;font-size:12.5px;font-weight:600;color:var(--h-6b7b8f);opacity:0;animation:sl-an-in .5s var(--d,0s) both}
.sl-an-st i{width:18px;height:18px;border-radius:50%;background:var(--h-fff);border:3px solid var(--h-b9cde2);position:relative;z-index:1}
.sl-an-st.done i{background:var(--t2);border-color:var(--t2)}.sl-an-st.done{color:var(--ink)}
.sl-an-st::before{content:"";position:absolute;top:8px;left:-50%;width:100%;height:2px;background:var(--h-b9cde2)}.sl-an-st:first-child::before{display:none}
.sl-an-range{padding:14px;border-radius:14px;background:var(--h-fff);border:1px solid var(--h-e1e9f1);display:grid;gap:8px}
.sl-an-range>span{font-weight:600}.sl-an-range b{display:block;height:10px;border-radius:99px;background:var(--h-e8edf3);position:relative;overflow:hidden}
.sl-an-range b i{position:absolute;left:38%;width:34%;top:0;bottom:0;border-radius:99px;background:linear-gradient(90deg,var(--h-7cc4ff),var(--t2))}
@keyframes sl-an-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){.sl-an-r,.sl-an-st{opacity:1;animation:none}}
.sl-card{background:var(--h-fff);border-radius:16px;box-shadow:0 22px 46px -28px rgba(6,32,43,.5)}
.sl-pdf{flex:none;width:38px;height:44px;border-radius:8px;background:var(--h-e5484d);color:var(--h-fff);font-size:11px;font-weight:800;display:grid;place-items:center;letter-spacing:.04em}
/* proposta */
.sl-prop{display:flex;flex-direction:column}
.sl-doc{background:var(--h-fff);border-radius:16px;box-shadow:0 22px 46px -28px rgba(6,32,43,.5);padding:20px 22px 12px;max-width:380px}
.sl-doc-h{display:flex;align-items:center;gap:10px;padding-bottom:12px}
.sl-doc-h b{flex:1;font-size:16px}
.sl-doc-h small{background:var(--h-eef3f8);border-radius:99px;padding:2px 10px}
.sl-doc-logo{width:26px;height:26px;border-radius:8px;background:linear-gradient(135deg,var(--h-0b4279),var(--h-7cc4ff))}
.sl-doc-r{display:flex;justify-content:space-between;gap:14px;padding:10px 0;border-top:1px dashed var(--h-e1e8f0);font-size:14px}
.sl-doc-r span{color:var(--h-6b7b8f)}
.sl-doc-r b{text-align:right;animation:sl-docfill 10s var(--d) infinite both}
@keyframes sl-docfill{0%{opacity:0;transform:translateX(10px)}5%,82%{opacity:1;transform:none}90%,100%{opacity:0;transform:translateX(10px)}}
.sl-wa-msg{position:relative;align-self:flex-end;display:flex;align-items:center;gap:12px;max-width:100%;margin-top:-22px;background:var(--h-dcf8e7);border-radius:16px 16px 4px 16px;padding:10px 14px;box-shadow:0 18px 36px -22px rgba(6,32,43,.55);animation:sl-wain 10s infinite both}
@keyframes sl-wain{0%,30%{opacity:0;transform:translateY(16px) scale(.96)}36%,88%{opacity:1;transform:none}95%,100%{opacity:0;transform:translateY(16px) scale(.96)}}
.sl-seen{position:relative;width:46px;height:18px;font-size:12px;font-weight:600;align-self:flex-end}
.sl-seen i{position:absolute;right:0;bottom:0;font-style:normal}
.sl-seen i.a{color:var(--h-6b7b8f);opacity:0;animation:sl-seena 10s infinite both}
.sl-seen i.b{color:var(--t2);animation:sl-seenb 10s infinite both}
@keyframes sl-seena{0%,58%{opacity:1}62%,100%{opacity:0}}
@keyframes sl-seenb{0%,60%{opacity:0}64%,100%{opacity:1}}
/* previsão */
.sl-proj-h{display:flex;justify-content:space-between;align-items:center;gap:10px 16px;flex-wrap:wrap;font-size:14px}
.sl-proj-h span{display:inline-flex;align-items:center;gap:6px;color:var(--h-4a5b70);font-size:13px}
.sl-proj-h i{width:11px;height:11px;border-radius:3px;margin-left:6px}
.sl-proj-h i.mn,.sl-col-bar i.mn{background:linear-gradient(var(--h-7cc4ff),var(--h-0b4279))}
.sl-proj-h i.mx,.sl-col-bar i.mx{background:repeating-linear-gradient(135deg,var(--h-bccbdc) 0 5px,var(--h-d9e3ee) 5px 10px)}
.sl-proj-g{display:grid;grid-template-columns:repeat(8,1fr);gap:clamp(5px,1.2vw,12px);height:200px;margin-top:22px;border-bottom:1px solid var(--h-c9d6e3)}
.sl-col{display:flex;flex-direction:column;align-items:center;gap:6px;height:100%;min-width:0}
.sl-col small{font-weight:600;margin-bottom:-24px}
.sl-col-bar{position:relative;flex:1;width:100%}
.sl-col-bar i{position:absolute;bottom:0;left:0;right:0;border-radius:6px 6px 0 0;transform-origin:bottom;animation:sl-grow 10s infinite both}
.sl-col-bar i.mx{height:var(--b);animation-delay:calc(var(--d) + .25s)}
.sl-col-bar i.mn{height:var(--a);left:16%;right:16%;animation-delay:var(--d)}
@keyframes sl-grow{0%{transform:scaleY(0)}16%,84%{transform:scaleY(1)}94%,100%{transform:scaleY(0)}}
.sl-proj-f{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:4px 14px;margin-top:34px;padding:12px 16px;background:var(--h-fff);border-radius:12px;font-size:14px}
.sl-proj-f span{color:var(--h-6b7b8f)}
.sl-proj-f b{color:var(--h-0b4279)}
/* taxa */
.sl-bolix{position:relative;display:grid;grid-template-columns:auto 1fr;gap:16px;align-items:center;background:var(--h-fff);border-radius:16px;padding:16px 18px;box-shadow:0 22px 46px -28px rgba(6,32,43,.5)}
.sl-bolix b{font-size:16px}
.sl-qrx{position:relative;display:block;width:88px;height:88px;padding:4px;border:1px solid var(--h-e1e8f0);border-radius:12px;background:var(--h-fff)}
.sl-qrx svg{display:block;width:100%;height:100%}
.sl-qrx-pix{position:absolute;left:50%;top:50%;display:grid;place-items:center;width:30px;height:30px;margin:-15px 0 0 -15px;border-radius:9px;background:var(--h-fff);box-shadow:0 0 0 3px var(--h-fff)}
.sl-fee-tag{display:flex;align-items:center;justify-content:center;gap:8px;margin:16px 0 0;padding:10px 14px;border-radius:12px;background:var(--h-fff);font-size:13.5px;color:var(--h-34455a);box-shadow:0 12px 28px -22px rgba(6,32,43,.5)}
.sl-fee-tag b{display:inline;color:var(--h-0b4279);font-family:var(--display);font-size:16px}
.sl-barcode{display:block;height:20px;margin-top:9px;max-width:150px;background:repeating-linear-gradient(90deg,var(--h-071f38) 0 2px,transparent 2px 4px,var(--h-071f38) 4px 5px,transparent 5px 8px,var(--h-071f38) 8px 11px,transparent 11px 13px)}
.sl-paid{position:absolute;right:16px;bottom:14px;border:2px solid var(--h-16a34a);color:var(--h-16a34a);background:var(--h-fff);font-size:12px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;padding:3px 10px;border-radius:8px;transform:rotate(-8deg);animation:sl-stamp 10s infinite both}
@keyframes sl-stamp{0%,20%{opacity:0;transform:rotate(-8deg) scale(1.9)}26%,90%{opacity:1;transform:rotate(-8deg) scale(1)}96%,100%{opacity:0;transform:rotate(-8deg) scale(1)}}
.sl-split{position:relative;height:44px;margin:24px 25% 0;border:2px solid var(--h-c3d2e1);border-bottom:0;border-radius:14px 14px 0 0}
.sl-split::before{content:"";position:absolute;left:50%;top:-26px;width:2px;height:24px;margin-left:-1px;background:var(--h-c3d2e1)}
.sl-flow{position:absolute;inset:-2px -2px 0}
.sl-flow i{position:absolute;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:var(--t);box-shadow:0 0 0 4px rgba(6,147,227,.2);opacity:0;animation:sl-flowa 10s infinite both}
.sl-flow.b i{background:var(--h-0b2f55);box-shadow:0 0 0 4px rgba(11,51,64,.15);animation-name:sl-flowb}
@keyframes sl-flowa{0%,28%{left:50%;top:-24px;opacity:0}31%{left:50%;top:-24px;opacity:1}36%{left:50%;top:1px}44%{left:1px;top:1px}52%{left:1px;top:100%;opacity:1}56%,100%{left:1px;top:100%;opacity:0}}
@keyframes sl-flowb{0%,28%{left:50%;top:-24px;opacity:0}31%{left:50%;top:-24px;opacity:1}36%{left:50%;top:1px}44%{left:calc(100% - 1px);top:1px}52%{left:calc(100% - 1px);top:100%;opacity:1}56%,100%{left:calc(100% - 1px);top:100%;opacity:0}}
.sl-accts{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.sl-accts.three{grid-template-columns:repeat(3,1fr);gap:10px}.sl-accts.three .sl-acct{padding:12px 10px;font-size:12.5px}.sl-acct.c b i{background:var(--h-0693e3)}
.sl-split.three{margin:24px calc(16.66% - 1px) 0}.sl-split.three::after{content:"";position:absolute;left:50%;top:0;bottom:0;width:2px;margin-left:-1px;background:var(--h-c3d2e1)}
.sl-flow.c i{background:var(--h-0693e3);animation-name:sl-flowc}
@keyframes sl-flowc{0%,28%{left:50%;top:-24px;opacity:0}31%{left:50%;top:-24px;opacity:1}36%{left:50%;top:1px}52%{left:50%;top:100%;opacity:1}56%,100%{left:50%;top:100%;opacity:0}}
.sl-acct{background:var(--h-fff);border-radius:14px;padding:14px;font-size:13.5px;box-shadow:0 16px 34px -24px rgba(6,32,43,.5);min-width:0}
.sl-acct span{font-weight:700}
.sl-acct b{height:8px;border-radius:99px;background:var(--h-e6edf4);margin:10px 0 8px;overflow:hidden}
.sl-acct b i{display:block;height:100%;width:var(--w);border-radius:inherit;background:linear-gradient(90deg,var(--h-0b4279),var(--h-7cc4ff));animation:sl-acc 10s infinite both}
.sl-acct.b b i{background:var(--h-0b2f55)}
@keyframes sl-acc{0%,50%{width:0}62%,90%{width:var(--w)}97%,100%{width:0}}
/* grade */
.sl-grade{display:flex;flex-direction:column;gap:10px;background:linear-gradient(160deg,var(--h-edf3fa),var(--h-e8f0f6))}
.sl-gm{max-width:84%;padding:10px 14px;border-radius:16px;font-size:14.5px;line-height:1.45;background:var(--h-fff);box-shadow:0 12px 26px -20px rgba(6,32,43,.5);overflow:hidden}
.sl-gm.r{align-self:flex-end;background:var(--h-d9f7e6);border-bottom-right-radius:4px;animation:sl-g1 10s infinite both}
.sl-gm.l{align-self:flex-start;border-bottom-left-radius:4px}
.sl-gm.typing{display:flex;gap:5px;max-height:0;padding-top:0;padding-bottom:0;margin-top:-10px;opacity:0;animation:sl-g2 10s infinite both}
.sl-gm.typing i{width:7px;height:7px;border-radius:50%;background:var(--h-8a99ab);animation:sl-blink 1.2s infinite}
.sl-gm.typing i:nth-child(2){animation-delay:.15s}.sl-gm.typing i:nth-child(3){animation-delay:.3s}
.sl-gm.file{display:flex;align-items:center;gap:12px;animation:sl-g3 10s infinite both}
.sl-gm.l:not(.typing):not(.file){animation:sl-g4 10s infinite both}
.sl-gchips{display:flex;flex-wrap:wrap;gap:8px;animation:sl-g5 10s infinite both}
.sl-gchips i{font-style:normal;font-size:12.5px;font-weight:600;padding:6px 12px;border-radius:99px;background:var(--h-fff);border:1px solid var(--h-c4defa);color:var(--h-0b4279)}
@keyframes sl-g1{0%{opacity:0;transform:translateY(10px)}5%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
@keyframes sl-g2{0%,8%{opacity:0;max-height:0;padding-top:0;padding-bottom:0;margin-top:-10px}11%,26%{opacity:1;max-height:40px;padding-top:12px;padding-bottom:12px;margin-top:0}29%,100%{opacity:0;max-height:0;padding-top:0;padding-bottom:0;margin-top:-10px}}
@keyframes sl-g3{0%,28%{opacity:0;transform:translateY(10px)}33%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
@keyframes sl-g4{0%,42%{opacity:0;transform:translateY(10px)}47%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
@keyframes sl-g5{0%,56%{opacity:0;transform:translateY(10px)}62%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
@media(max-width:860px){.sl-dif-head{grid-template-columns:1fr;gap:28px}.sl-seal{width:124px;height:124px}.sl-dif-row{grid-template-columns:1fr;gap:30px;margin-top:72px}.sl-dif-row.rev .sl-dif-txt{order:0}}
@media(max-width:640px){.sl-ribbons{height:112px;margin:-60px 0 24px}.sl-ribbon{padding:12px 0}.sl-dsc{padding:20px;min-height:0;border-radius:22px}.sl-split{margin-left:22%;margin-right:22%}.sl-acct{padding:12px;font-size:12.5px}.sl-paid{right:12px;bottom:10px}.sl-barcode{max-width:110px}.sl-proj-g{height:170px}}

/* Quem usa (sections/Proof.js): only with real, authorized content */

@keyframes sl-rot{to{transform:rotate(360deg)}}
.sl-glow::after{content:"";position:absolute;inset:0;border-radius:inherit;padding:1.5px;pointer-events:none;background:conic-gradient(from var(--ang),transparent 0deg,var(--t) 60deg,var(--h-fef84c) 95deg,transparent 150deg,transparent 360deg);-webkit-mask:linear-gradient(var(--h-000) 0 0) content-box,linear-gradient(var(--h-000) 0 0);-webkit-mask-composite:xor;mask-composite:exclude;opacity:0;transition:opacity .4s}
.sl-card.sl-glow::before{content:"";position:absolute;inset:0;border-radius:inherit;padding:1.5px;pointer-events:none;background:conic-gradient(from var(--ang),transparent 0deg,var(--t) 60deg,var(--h-fef84c) 95deg,transparent 150deg,transparent 360deg);-webkit-mask:linear-gradient(var(--h-000) 0 0) content-box,linear-gradient(var(--h-000) 0 0);-webkit-mask-composite:xor;mask-composite:exclude;opacity:0;transition:opacity .4s;z-index:2}
.sl-card.sl-glow:hover::before,.sl-card.sl-glow:focus-within::before{opacity:1;animation:sl-spin 3.2s linear infinite}
.sl-glow:hover::after,.sl-glow:focus-within::after{opacity:1;animation:sl-spin 3.2s linear infinite}

/* channel and resource cards */
.sl-res{background:var(--bg-soft);padding:clamp(64px,7vw,96px) 0}
.sl-res-g{display:grid;grid-template-columns:repeat(5,1fr);gap:20px}
.sl-card{position:relative;background:var(--h-fff);border:1px solid var(--border);border-radius:var(--radius-lg);overflow:hidden;transition:transform .18s var(--ease),box-shadow .18s var(--ease),border-color .18s var(--ease)}
.sl-card:hover,.sl-card:focus-within{transform:translateY(-3px);border-color:var(--border-2);box-shadow:var(--shadow-lg)}
.sl-card::after{content:"";position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .25s;background:radial-gradient(240px circle at var(--mx,50%) var(--my,50%),rgba(11,66,121,.1),transparent 70%)}
.sl-card:hover::after{opacity:1}
.sl-card-pic{aspect-ratio:16/10;overflow:hidden;background:var(--bg-softer)}
.sl-card-pic img{width:100%;height:100%;object-fit:cover;object-position:top left}
.sl-card-body{position:relative;padding:22px 20px 24px}
.sl-card-ic{position:absolute;top:-22px;left:18px;display:grid;place-items:center;width:44px;height:44px;border-radius:12px;background:var(--h-fff);color:var(--brand);box-shadow:var(--shadow-card)}
.sl-card-ic.static{position:static;margin-bottom:14px}
.sl-card h3{font-family:var(--display);font-weight:700;font-size:18px;color:var(--ink);margin:20px 0 4px;transition:color .18s}
.sl-card-ic.static+h3{margin-top:0}
.sl-card:hover h3{color:var(--brand)}
.sl-card p{font-size:14px;line-height:1.45;color:var(--muted)}
.sl-art{position:relative;height:100%;display:grid;place-items:center;overflow:hidden;color:var(--h-fff);background:linear-gradient(135deg,var(--h-0b4279),var(--h-071f38))}
.sl-art.ig{background:linear-gradient(135deg,var(--h-f6f8fc),var(--h-dfe7f3))}.sl-art.ms{background:linear-gradient(135deg,var(--h-00b2ff),var(--h-006aff))}.sl-art.tg{background:linear-gradient(135deg,var(--h-2aabee),var(--h-1c7bb8))}.sl-art.wa{background:linear-gradient(135deg,var(--h-f6f8fc),var(--h-dfe7f3))}.sl-art.wa .sl-art-msgs i,.sl-art.ig .sl-art-msgs i{background:rgba(11,66,121,.1)}.sl-art.st{background:linear-gradient(135deg,var(--h-14283a),var(--h-3b6d8c))}.sl-art.tu{background:linear-gradient(135deg,var(--h-7c5cff),var(--h-3b3a8c))}
.sl-art-big{opacity:.95;filter:drop-shadow(0 10px 18px rgba(0,0,0,.25))}
.sl-art-big svg{fill:var(--h-fff)!important}
.sl-art-big svg path{fill:var(--h-fff)}
.sl-art-msgs i,.sl-art-dots i,.sl-art-bars i{position:absolute;background:rgba(255,255,255,.22);border-radius:99px}
.sl-art-msgs i:nth-child(1){left:12%;top:18%;width:34%;height:12px}.sl-art-msgs i:nth-child(2){right:12%;bottom:18%;width:28%;height:12px}
.sl-art-dots i{width:10px;height:10px;bottom:16%}.sl-art-dots i:nth-child(1){left:36%}.sl-art-dots i:nth-child(2){left:48%}.sl-art-dots i:nth-child(3){left:60%}
.sl-art-bars i{bottom:0;width:7%;border-radius:6px 6px 0 0}.sl-art-bars i:nth-child(1){left:14%;height:30%}.sl-art-bars i:nth-child(2){left:26%;height:46%}.sl-art-bars i:nth-child(3){left:38%;height:36%}.sl-art-bars i:nth-child(4){left:50%;height:60%}.sl-art-bars i:nth-child(5){left:62%;height:50%}
@media(max-width:1100px){.sl-res-g{grid-template-columns:repeat(3,1fr)}}
@media(max-width:860px){.sl-res-g{grid-template-columns:repeat(2,1fr)}}
@media(max-width:560px){.sl-res-g{grid-template-columns:1fr}}

/* the system from the inside */
.sl-gal-sec{padding:clamp(64px,7vw,96px) 0;background:var(--h-fff);overflow:hidden}
.sl-tabs{display:flex;gap:8px;justify-content:center;margin:0 auto;max-width:100%;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding:2px}
.sl-tabs::-webkit-scrollbar{display:none}
.sl-tab{all:unset;box-sizing:border-box;cursor:pointer;flex:none;scroll-snap-align:center;position:relative;padding:11px 18px 14px;border-radius:12px;font-size:15px;font-weight:600;color:var(--muted);transition:color .2s,background .2s}
.sl-tab:hover{color:var(--ink)}
.sl-tab:focus-visible{outline:2px solid var(--brand)}
.sl-tab.on{color:var(--ink);background:var(--bg-soft)}
.sl-tab-bar{position:absolute;left:14px;right:14px;bottom:5px;height:2px;border-radius:2px;background:var(--border);overflow:hidden}
.sl-tab-bar i{display:block;height:100%;width:0;background:var(--brand);animation:sl-fillx linear both}
.sl-gal{position:relative;max-width:1000px;margin:26px auto 0;perspective:1600px}
.sl-gal-frame{--rx:0deg;--ry:0deg;transform:rotateX(var(--rx)) rotateY(var(--ry));transition:transform .3s ease-out;border-radius:var(--radius-lg);overflow:hidden;background:var(--h-fff);border:1px solid var(--border);box-shadow:var(--shadow-lg)}
.sl-gal-bar{display:flex;align-items:center;gap:7px;padding:11px 14px;border-bottom:1px solid var(--border);background:var(--bg-softer);font-size:12.5px;color:var(--muted)}
.sl-gal-bar i{width:9px;height:9px;border-radius:50%;background:var(--border-2)}
.sl-gal-bar span{margin-left:8px}
.sl-gal-imgs{position:relative;aspect-ratio:16/10;background:var(--h-fff)}
.sl-gal-imgs img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:top left;opacity:0;transform:scale(1.03);transition:opacity .6s ease,transform 1.2s ease}
.sl-gal-imgs img.on{opacity:1;transform:none}
.sl-gal-cap{text-align:center;color:var(--text);font-size:16px;margin:20px auto 0;max-width:620px;min-height:3em}

/* who uses it (only with authorized content) */
.sl-proof{background:var(--bg-soft);padding:clamp(64px,7vw,96px) 0}
.sl-proof-logos{list-style:none;margin:0 auto;padding:0;display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:20px 44px;max-width:980px}
.sl-proof-logos img{display:block;height:44px;width:auto;max-width:180px;object-fit:contain;filter:grayscale(1);opacity:.75;transition:filter .3s,opacity .3s}
.sl-proof-logos li:hover img{filter:none;opacity:1}
.sl-proof-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:20px;margin-top:44px}
.sl-proof-card{margin:0;border-radius:16px;padding:28px;background:var(--h-fff);border:1px solid var(--border);display:flex;flex-direction:column;gap:20px}
.sl-proof-card blockquote{margin:0;font-size:16px;line-height:26px;color:var(--text)}
.sl-proof-card figcaption{display:flex;flex-direction:column;gap:2px;margin-top:auto;font-size:14px;color:var(--muted)}
.sl-proof-card figcaption b{color:var(--ink);font-size:16px;font-weight:500}

/* examples of the assistant: cards that pass across the screen */

/* how it works: four cards side by side, like the plans of a price table */
.sl-how{background:var(--bg-soft);padding:clamp(64px,7vw,96px) 0}
.sl-how-g{display:grid;grid-template-columns:repeat(4,1fr);gap:24px;align-items:stretch}
.sl-plan{all:unset;box-sizing:border-box;cursor:pointer;position:relative;display:flex;flex-direction:column;gap:6px;padding:32px 26px 36px;background:var(--h-fff);border:1px solid var(--border);border-radius:var(--radius-lg);box-shadow:var(--shadow-card);text-align:left;overflow:hidden;transition:transform .18s var(--ease),box-shadow .18s var(--ease),border-color .18s var(--ease)}
.sl-plan:hover{transform:translateY(-3px);border-color:var(--border-2)}
.sl-plan:focus-visible{outline:2px solid var(--brand);outline-offset:3px}
.sl-plan.on{border:2px solid var(--brand);padding:31px 25px 35px;box-shadow:0 12px 32px rgba(11,66,121,.18)}
.sl-plan-badge{align-self:flex-start;padding:4px 16px;border-radius:999px;background:var(--h-98a2b3);color:var(--h-fff);font-family:var(--display);font-weight:700;font-size:13px;transition:background .3s}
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
.sl-offer-in{display:grid;grid-template-columns:1.2fr .8fr;gap:32px;align-items:center;padding:clamp(24px,4vw,44px);border-radius:22px;background:var(--h-fff)}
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
.sl-demo{background:var(--h-fff);padding:clamp(64px,7vw,96px) 0}
.sl-demo-g{display:grid;grid-template-columns:1fr 1.1fr;gap:56px;align-items:start}
.sl-demo-g>*{min-width:0}
.sl-demo .sl-h2,.sl-demo .sl-sub{text-align:left;margin-left:0}
.sl-form{display:grid;grid-template-columns:1fr 1fr;gap:14px;background:var(--h-fff);border:1px solid var(--border);border-radius:var(--radius-lg);padding:26px;box-shadow:var(--shadow-card)}
.sl-form label{display:grid;gap:6px;font-size:14px;font-weight:600;color:var(--navy);min-width:0}
.sl-form .wide{grid-column:1/-1}
.sl-form input:not([type=checkbox]),.sl-form textarea,.sl-form select{width:100%;font:inherit;font-weight:400;font-size:15px;color:var(--ink);border:1px solid var(--border);border-radius:var(--radius);padding:12px 14px;background:var(--h-fff);transition:border-color .2s,box-shadow .2s}
.sl-form textarea{resize:vertical;min-height:84px}
.sl-form input:focus,.sl-form textarea:focus,.sl-form select:focus{outline:none;border-color:var(--brand-hi);box-shadow:0 0 0 3px rgba(11,66,121,.18)}
.sl-check{display:flex!important;align-items:flex-start;gap:10px!important;font-weight:400!important;color:var(--text)!important}
.sl-check input{width:18px;height:18px;margin:2px 0 0;accent-color:var(--brand);flex:none}
.sl-check a{color:var(--brand-2);text-decoration:underline}
.sl-hp{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}
.sl-form-err{margin:0;color:var(--h-b91c1c);font-size:14px}
.sl-form .st-btn{width:100%;padding:14px 20px}
.sl-form .st-btn:disabled{opacity:.7;cursor:wait}
.sl-demo-ok{background:var(--h-eef6ff);border:1px solid var(--h-bcdcfa);border-radius:var(--radius-lg);padding:30px;scroll-margin:96px}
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
.sl-band{position:relative;padding:clamp(88px,10vw,128px) 0 clamp(64px,8vw,96px);background:radial-gradient(80% 120% at 85% 10%,rgba(11,66,121,.3),transparent 55%),linear-gradient(135deg,var(--h-061a30) 0,var(--h-071f38) 100%);overflow:hidden}
.sl-ribbon{position:absolute;top:28px;left:-4%;right:-4%;transform:rotate(-1.6deg);background:var(--brand);color:var(--h-fff);padding:12px 0;overflow:hidden}
.sl-ribbon .sl-marq{-webkit-mask-image:none;mask-image:none}
.sl-ribbon .sl-track{gap:30px;animation-duration:38s;animation-direction:normal}
.sl-chip{display:inline-flex;align-items:center;gap:30px;font-family:var(--display);font-weight:600;font-size:17px;white-space:nowrap}
.sl-chip em{width:8px;height:8px;border-radius:50%;background:var(--h-fff);opacity:.7}
.sl-band-in{display:flex;align-items:center;justify-content:center;gap:48px;text-align:center}
.sl-band-copy{min-width:0}
.sl-band-copy h2{font-family:var(--display);font-weight:800;font-size:clamp(1.75rem,3.5vw,2.5rem);line-height:1.15;color:var(--h-fff);margin:0 auto 12px;max-width:560px}
.sl-band-copy p{color:rgba(255,255,255,.75);font-size:18px;margin-bottom:28px}
.sl-band-cta{display:flex;flex-wrap:wrap;justify-content:center;gap:12px}
.sl-band-art{flex:0 0 auto;width:120px;height:120px;display:grid;place-items:center;border-radius:34px;background:linear-gradient(145deg,var(--h-0693e3),var(--h-0b4279));box-shadow:0 20px 40px -16px rgba(6,147,227,.6);animation:sl-float 6s ease-in-out infinite}
@media(max-width:860px){.sl-band-in{flex-direction:column;gap:32px}.sl-band-art{width:96px;height:96px}}
@media(max-width:480px){.sl-band-cta .st-btn{width:100%}}

/* questions */
.sl-faq-sec{padding:clamp(64px,7vw,96px) 0}
.sl-faq{max-width:812px;margin:0 auto;display:grid;gap:14px}
.sl-q{background:var(--h-fff);border:1px solid var(--border);border-radius:var(--radius);transition:border-color .18s var(--ease),box-shadow .18s var(--ease)}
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
.sl-wa{position:fixed;right:20px;bottom:20px;width:58px;height:58px;border-radius:50%;background:var(--h-25d366);display:grid;place-items:center;box-shadow:0 14px 30px -10px rgba(37,211,102,.7);z-index:40;transition:transform .2s}
.sl-wa:hover{transform:scale(1.08)}
.sl-wa svg{filter:brightness(0) invert(1)}
@media(prefers-reduced-motion:reduce){.sl-card,.sl-plan,.sl-q{transition:none}.sl-card:hover,.sl-plan:hover{transform:none}}

/* scenes drawn with CSS */
.sl-av{width:26px;height:26px;border-radius:50%;flex:none;background:radial-gradient(circle at 50% 38%,var(--h-dbeeff) 0 28%,transparent 30%),radial-gradient(circle at 50% 110%,var(--h-dbeeff) 0 45%,transparent 47%),var(--h-0b4279)}
@keyframes sl-gone{0%,45%{opacity:1;transform:none}60%,85%{opacity:0;transform:translateX(30%)}100%{opacity:1;transform:none}}
@keyframes sl-typing-out{0%,82%{opacity:1;max-height:40px}100%{opacity:0;max-height:0;padding-top:0;padding-bottom:0;margin-bottom:-12px}}
.sl-pdf{flex:none;width:38px;height:44px;border-radius:8px;background:var(--h-e5484d);color:var(--h-fff);font-size:11px;font-weight:800;display:grid;place-items:center;letter-spacing:.04em}
.sl-doc{background:var(--h-fff);border-radius:16px;box-shadow:0 22px 46px -28px rgba(6,32,43,.5);padding:20px 22px 12px;max-width:380px}
.sl-doc-h{display:flex;align-items:center;gap:10px;padding-bottom:12px}
.sl-doc-h b{flex:1;font-size:16px}
.sl-doc-h small{background:var(--h-eef3f8);border-radius:99px;padding:2px 10px}
.sl-doc-logo{width:26px;height:26px;border-radius:8px;background:linear-gradient(135deg,var(--h-0b4279),var(--h-7cc4ff))}
.sl-doc-r{display:flex;justify-content:space-between;gap:14px;padding:10px 0;border-top:1px dashed var(--h-e1e8f0);font-size:14px}
.sl-doc-r span{color:var(--h-6b7b8f)}
.sl-doc-r b{text-align:right;animation:sl-docfill 10s var(--d) infinite both}
@keyframes sl-docfill{0%{opacity:0;transform:translateX(10px)}5%,82%{opacity:1;transform:none}90%,100%{opacity:0;transform:translateX(10px)}}
.sl-seen{position:relative;width:46px;height:18px;font-size:12px;font-weight:600;align-self:flex-end}
.sl-seen i{position:absolute;right:0;bottom:0;font-style:normal}
.sl-seen i.a{color:var(--h-6b7b8f);opacity:0;animation:sl-seena 10s infinite both}
.sl-seen i.b{color:var(--t2);animation:sl-seenb 10s infinite both}
@keyframes sl-seena{0%,58%{opacity:1}62%,100%{opacity:0}}
@keyframes sl-seenb{0%,60%{opacity:0}64%,100%{opacity:1}}
.sl-proj-h{display:flex;justify-content:space-between;align-items:center;gap:10px 16px;flex-wrap:wrap;font-size:14px}
.sl-proj-h span{display:inline-flex;align-items:center;gap:6px;color:var(--h-4a5b70);font-size:13px}
.sl-proj-h i{width:11px;height:11px;border-radius:3px;margin-left:6px}
.sl-proj-h i.mn,.sl-col-bar i.mn{background:linear-gradient(var(--h-7cc4ff),var(--h-0b4279))}
.sl-proj-h i.mx,.sl-col-bar i.mx{background:repeating-linear-gradient(135deg,var(--h-bccbdc) 0 5px,var(--h-d9e3ee) 5px 10px)}
.sl-proj-g{display:grid;grid-template-columns:repeat(8,1fr);gap:clamp(5px,1.2vw,12px);height:200px;margin-top:22px;border-bottom:1px solid var(--h-c9d6e3)}
.sl-col{display:flex;flex-direction:column;align-items:center;gap:6px;height:100%;min-width:0}
.sl-col small{font-weight:600;margin-bottom:-24px}
.sl-col-bar{position:relative;flex:1;width:100%}
.sl-col-bar i{position:absolute;bottom:0;left:0;right:0;border-radius:6px 6px 0 0;transform-origin:bottom;animation:sl-grow 10s infinite both}
.sl-col-bar i.mx{height:var(--b);animation-delay:calc(var(--d) + .25s)}
.sl-col-bar i.mn{height:var(--a);left:16%;right:16%;animation-delay:var(--d)}
@keyframes sl-grow{0%{transform:scaleY(0)}16%,84%{transform:scaleY(1)}94%,100%{transform:scaleY(0)}}
.sl-proj-f{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:4px 14px;margin-top:34px;padding:12px 16px;background:var(--h-fff);border-radius:12px;font-size:14px}
.sl-proj-f span{color:var(--h-6b7b8f)}
.sl-proj-f b{color:var(--h-0b4279)}
@keyframes sl-acc{0%,50%{width:0}62%,90%{width:var(--w)}97%,100%{width:0}}
.sl-gchips{display:flex;flex-wrap:wrap;gap:8px;animation:sl-g5 10s infinite both}
.sl-gchips i{font-style:normal;font-size:12.5px;font-weight:600;padding:6px 12px;border-radius:99px;background:var(--h-fff);border:1px solid var(--h-c4defa);color:var(--h-0b4279)}
@keyframes sl-g1{0%{opacity:0;transform:translateY(10px)}5%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
@keyframes sl-g2{0%,8%{opacity:0;max-height:0;padding-top:0;padding-bottom:0;margin-top:-10px}11%,26%{opacity:1;max-height:40px;padding-top:12px;padding-bottom:12px;margin-top:0}29%,100%{opacity:0;max-height:0;padding-top:0;padding-bottom:0;margin-top:-10px}}
@keyframes sl-g3{0%,28%{opacity:0;transform:translateY(10px)}33%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
@keyframes sl-g4{0%,42%{opacity:0;transform:translateY(10px)}47%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
@keyframes sl-g5{0%,56%{opacity:0;transform:translateY(10px)}62%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
.sl-about{background:var(--h-fff);padding:clamp(56px,6vw,88px) 0}
.sl-about-g{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}
.sl-about-b{background:var(--bg-soft);border:1px solid var(--border);border-radius:var(--radius-lg);padding:28px}
.sl-about-b h3{margin:0 0 10px;font-family:var(--display);font-size:20px;line-height:1.2;color:var(--ink)}
.sl-about-b p{margin:0;font-size:16px;line-height:1.55;color:var(--text)}
.sl-about-c{list-style:none;margin:20px 0 0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}
.sl-about-c li{display:flex;gap:12px;align-items:flex-start;padding:18px;border:1px solid var(--border);border-radius:var(--radius-lg);background:var(--h-fff)}
.sl-about-c li>span{flex:none;display:grid;place-items:center;width:38px;height:38px;border-radius:12px;background:var(--bg-soft);color:var(--brand)}
.sl-about-c b{display:block;font-family:var(--display);font-size:16px;color:var(--ink);margin-bottom:4px}
.sl-about-c p{margin:0;font-size:14px;line-height:1.5;color:var(--text)}
@media(max-width:1100px){.sl-about-c{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:860px){.sl-about-g{grid-template-columns:1fr}}
@media(max-width:560px){.sl-about-c{grid-template-columns:1fr}}

/* orbit: the channels turn around the logo over the faint symbol; two glass strips run below */
.sl-orbit{position:relative;overflow:hidden;background:radial-gradient(60% 60% at 50% 20%,rgba(6,147,227,.28),transparent 70%),var(--h-050d18);color:var(--h-fff);padding:clamp(36px,4.5vw,56px) 0 clamp(56px,6vw,80px)}
.sl-orbit .st-wrap{position:relative}
.sl-orbit-mini{display:flex;align-items:center;justify-content:center;gap:14px;margin:0 auto 18px}
.sl-orbit-mini>img{width:26px;height:26px;opacity:.95}
.sl-orbit-mini i{display:block;width:28px;height:1px;background:linear-gradient(90deg,rgba(124,196,255,.55),rgba(124,196,255,.1))}
.sl-orbit-chan{display:grid;place-items:center;width:32px;height:32px}
.sl-orbit-chan svg,.sl-orbit-chan img{max-width:28px;max-height:28px}
.sl-orbit-head{position:relative;text-align:center;max-width:820px;margin:0 auto 26px}
.sl-pill{display:inline-block;padding:7px 16px;border-radius:99px;border:1px solid rgba(124,196,255,.45);background:rgba(11,66,121,.45);font:600 12.5px var(--display);letter-spacing:.06em;text-transform:uppercase;color:var(--h-cfe6ff);margin-bottom:18px}
.sl-pill.dark{background:var(--h-fff);color:var(--brand);border-color:var(--border)}
.sl-orbit-head h2{font-family:var(--display);font-weight:700;font-size:clamp(1.9rem,4.4vw,3.2rem);line-height:1.08;letter-spacing:-.035em;margin-bottom:16px;color:var(--h-fff)}
.sl-orbit-head h2 em,.sl-orbit-head em{font-family:"Instrument Serif",Georgia,serif;font-style:italic;font-weight:400;letter-spacing:0;background:linear-gradient(90deg,var(--h-fff),var(--h-9cc7ff));-webkit-background-clip:text;background-clip:text;color:transparent}
.sl-orbit-head p{font-size:17px;line-height:1.5;color:var(--h-9fb3c8);margin-bottom:22px}
.sl-orbit .sl-marq{margin-top:12px}
.sl-glass-track{gap:14px;animation-duration:48s}.sl-glass-track.rev{animation-direction:normal;animation-duration:56s}
.sl-gtile{flex:none;display:inline-flex;align-items:center;gap:10px;padding:12px 20px;border-radius:99px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);color:var(--h-dbe9f8);font:500 15px var(--display);backdrop-filter:blur(4px);transition:background .2s,border-color .2s,transform .2s}
.sl-gtile:hover{background:rgba(124,196,255,.16);border-color:rgba(124,196,255,.5);transform:translateY(-2px)}
.sl-gtile svg{color:var(--h-7cc4ff)}

/* big cards of the channels and parts */
.sl-big-g{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}
.sl-big{position:relative;overflow:hidden;border-radius:24px;color:var(--h-fff);background:linear-gradient(160deg,var(--h-16418a) 0%,var(--h-0b2f6b) 45%,var(--h-071f44) 100%);border:1px solid rgba(124,196,255,.22);min-height:360px;display:flex;flex-direction:column;box-shadow:0 20px 40px -24px rgba(7,31,68,.6);transition:transform .25s var(--ease),box-shadow .25s var(--ease)}
.sl-big.wide{grid-column:span 2}
.sl-big:hover{transform:translateY(-4px);box-shadow:0 28px 50px -22px rgba(7,31,68,.75)}
.sl-big::after{content:"";position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .25s;background:radial-gradient(260px circle at var(--mx,50%) var(--my,50%),rgba(255,255,255,.16),transparent 70%)}
.sl-big:hover::after{opacity:1}
.sl-big::before{content:"";position:absolute;right:-20%;top:-30%;width:90%;height:90%;background:linear-gradient(115deg,transparent 40%,rgba(180,170,255,.35) 60%,transparent 75%);transform:rotate(12deg);pointer-events:none}
.sl-big-bg{position:absolute;right:-8%;bottom:-18%;width:70%;opacity:.07;pointer-events:none;user-select:none}
.sl-big-pic{position:relative;flex:1;min-height:200px;display:grid;place-items:center;padding:22px 22px 0;transform:perspective(900px) rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg));transition:transform .2s}
.sl-scn.shot{width:100%;max-width:420px;border-radius:14px;overflow:hidden;border:1px solid rgba(255,255,255,.2);box-shadow:0 24px 40px -16px rgba(0,0,0,.6);aspect-ratio:16/10;background:var(--h-fff)}
.sl-scn.shot img{width:100%;height:100%;object-fit:cover;object-position:top left}
.sl-scn.ch{position:relative;width:100%;height:220px}
.sl-scn.ch span{position:absolute;animation:sl-float 6s ease-in-out infinite;filter:drop-shadow(0 14px 22px rgba(0,0,0,.4))}
.sl-scn.ch .a{left:10%;top:18%}.sl-scn.ch .b{left:34%;top:42%;animation-delay:-1.5s}.sl-scn.ch .c{left:58%;top:14%;animation-delay:-3s}
.sl-scn.ch .d,.sl-scn.ch .e{display:grid;place-items:center;width:60px;height:60px;border-radius:18px;background:var(--h-fff);animation-delay:-4s}.sl-scn.ch .d{left:76%;top:52%}.sl-scn.ch .e{left:6%;top:62%;animation-delay:-2s}
.sl-scn.gl{position:relative;width:100%;height:200px;display:grid;place-items:center}
.sl-scn.gl>span{display:grid;place-items:center;width:120px;height:120px;border-radius:32px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.25);backdrop-filter:blur(6px);box-shadow:0 20px 40px -14px rgba(0,0,0,.5);animation:sl-float 6s ease-in-out infinite}
.sl-scn.gl b{position:absolute;left:12%;right:12%;bottom:0;height:60px;display:block}
.sl-scn.gl b i{position:absolute;bottom:0;width:9%;border-radius:8px 8px 0 0;background:rgba(124,196,255,.35)}
.sl-scn.gl b i:nth-child(1){left:6%;height:30%}.sl-scn.gl b i:nth-child(2){left:24%;height:55%}.sl-scn.gl b i:nth-child(3){left:42%;height:42%}.sl-scn.gl b i:nth-child(4){left:60%;height:78%}.sl-scn.gl b i:nth-child(5){left:78%;height:100%}
.sl-scn.gl b.dots i{bottom:8px;width:10px;height:10px;border-radius:50%;background:rgba(255,255,255,.5)}.sl-scn.gl b.dots i:nth-child(1){left:38%}.sl-scn.gl b.dots i:nth-child(2){left:48%}.sl-scn.gl b.dots i:nth-child(3){left:58%}
.sl-big-body{position:relative;padding:20px 24px 24px;padding-right:72px}
.sl-big-body h3{font-family:var(--display);font-weight:700;font-size:22px;letter-spacing:-.02em;margin-bottom:4px;color:var(--h-fff)}
.sl-big-body p{font-size:15px;line-height:1.45;color:var(--h-b9cde3)}
.sl-plus{position:absolute;right:20px;bottom:20px;z-index:3;display:grid;place-items:center;width:40px;height:40px;border-radius:50%;border:0;background:linear-gradient(135deg,var(--h-7c8cff),var(--h-5b5bf0));color:var(--h-fff);cursor:pointer;box-shadow:0 8px 20px -6px rgba(91,91,240,.8);transition:transform .25s var(--ease)}
.sl-plus:hover{transform:scale(1.1)}.sl-big.open .sl-plus{transform:rotate(45deg)}
.sl-plus:focus-visible{outline:2px solid var(--h-fff);outline-offset:3px}
.sl-big-more{position:absolute;inset:0;z-index:2;display:flex;flex-direction:column;justify-content:flex-end;gap:16px;padding:24px 24px 76px;background:linear-gradient(180deg,rgba(7,31,68,.72),rgba(7,31,68,.97) 55%);animation:sl-pop .25s var(--ease)}
.sl-big-more[hidden]{display:none}
.sl-big-more ul{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.sl-big-more li{position:relative;padding-left:22px;font-size:15px;color:var(--h-e5efff)}
.sl-big-more li::before{content:"";position:absolute;left:0;top:7px;width:8px;height:8px;border-radius:50%;background:var(--h-7cc4ff)}
.sl-big-more .st-btn{align-self:flex-start}
@media(max-width:1000px){.sl-big-g{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:640px){.sl-big-g{grid-template-columns:1fr}.sl-big.wide{grid-column:auto}.sl-scn.ch{height:200px}}
@media(prefers-reduced-motion:reduce){.sl-scn.ch span,.sl-scn.gl>span{animation:none}}

.sl-serif{font-family:"Instrument Serif",Georgia,serif;font-style:italic;font-weight:400;letter-spacing:0;color:var(--brand)}
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}

/* plans (sections/Pricing.js): four cards side by side, the popular one lifted with a light border that turns, the managed one dark */
.sl-prs{background:radial-gradient(70% 50% at 50% 0%,rgba(47,123,255,.1),transparent 70%),var(--h-f6f8fc);padding:clamp(72px,8vw,120px) 0}
.sl-pr-g{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;align-items:stretch}
.sl-pr,.sl-pr-full{position:relative;min-width:0;border-radius:24px}
.sl-pr{padding:1px;background:var(--h-dfe5ee)}
.sl-pr::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;opacity:0;transition:opacity .25s;background:radial-gradient(300px circle at var(--mx,50%) var(--my,50%),rgba(47,123,255,.1),transparent 70%)}
.sl-pr:hover::after{opacity:1}
.sl-pr-in{position:relative;height:100%;display:flex;flex-direction:column;gap:10px;padding:28px 24px;border-radius:23px;background:var(--h-fff)}
.sl-pr.hot{background:conic-gradient(from var(--ang),var(--h-2f7bff) 0,var(--h-9cc7ff) 18%,var(--h-0b4279) 42%,var(--h-2f7bff) 100%);animation:sl-spin 6s linear infinite}
.sl-pr.hot .sl-pr-in{background:linear-gradient(180deg,var(--h-eef4ff) 0,var(--h-fff) 46%)}
.sl-still .sl-pr.hot,.sl-loop:not(.on) .sl-pr.hot{animation-play-state:paused}
.sl-pr-badge{align-self:flex-start;margin:-6px 0 4px;display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:99px;background:var(--h-fff);border:1px solid var(--h-d6e2f5);color:var(--h-2f5fd0);font:700 11.5px var(--display);letter-spacing:.04em;text-transform:uppercase}
.sl-pr h3,.sl-pr-full h3{font:800 28px/1 var(--display);letter-spacing:-.045em;color:var(--ink);margin:0}
.sl-pr-for{font-size:14.5px;line-height:1.45;color:var(--text);margin:0;min-height:42px}
.sl-pr-price{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px;margin:14px 0 0;color:var(--ink)}
.sl-pr-price .from{width:100%;font-size:13px;color:var(--muted)}
.sl-pr-price small{font:800 20px var(--display);letter-spacing:-.03em}
.sl-pr-price b{font:800 clamp(2.4rem,1.7rem + 1.6vw,3.1rem)/1 var(--display);letter-spacing:-.055em}
.sl-pr-price span{font-size:15px;color:var(--muted)}
.sl-pr-setup{font-size:13px;line-height:1.45;color:var(--muted);margin:0 0 8px}
.sl-pr .st-btn,.sl-pr-full .st-btn{justify-content:center;width:100%}
.sl-pr-btn{background:var(--h-fff);color:var(--ink);border:1.5px solid var(--h-d2dae6)}
.sl-pr-btn:hover{border-color:var(--brand);color:var(--brand)}
.sl-pr-lim{list-style:none;margin:12px 0 4px;padding:0 0 14px;border-bottom:1px solid var(--h-e6ebf2);display:grid;gap:7px}
.sl-pr-lim li{font-size:14px;font-weight:600;color:var(--ink)}
.sl-pr-intro{font:800 15px var(--display);font-style:italic;color:var(--ink);margin-top:8px;letter-spacing:-.01em}
.sl-pr-ft{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.sl-pr-ft li{display:grid;grid-template-columns:18px minmax(0,1fr);gap:10px;align-items:start;font-size:14px;line-height:1.4;color:var(--text)}
.sl-pr-ft svg{margin-top:1px;width:18px;height:18px;padding:2px;border-radius:50%;border:1.5px solid var(--h-9db3d1);color:var(--h-2f5fd0)}
.sl-pr-full{padding:1px;background:linear-gradient(180deg,var(--h-26355a),var(--h-0c1426))}
.sl-pr-full .sl-pr-in{background:radial-gradient(90% 50% at 100% 0%,rgba(47,123,255,.35),transparent 65%),linear-gradient(170deg,var(--h-101a33),var(--h-060b16) 70%)}
.sl-pr-full h3,.sl-pr-full .sl-pr-price,.sl-pr-full .sl-pr-intro{color:var(--h-fff)}
.sl-pr-full .sl-pr-for,.sl-pr-full .sl-pr-setup,.sl-pr-full .sl-pr-price span{color:var(--h-a9b6cc)}
.sl-pr-full .sl-pr-ft li{color:var(--h-dfe7f3)}
.sl-pr-full .sl-pr-ft svg{border-color:var(--h-5d7bb0);color:var(--h-9cc7ff)}
.sl-pr-notes{list-style:none;margin:22px 0 0;padding:0;display:flex;flex-wrap:wrap;justify-content:center;gap:6px 22px;font-size:13px;color:var(--muted)}
.sl-pr-all{text-align:center;margin-top:30px}
@media(max-width:1180px){.sl-pr-g{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:680px){.sl-pr-g{grid-template-columns:minmax(0,1fr)}.sl-pr-for{min-height:0}.sl-pr-in{padding:24px 20px}}

/* the table of /site/planos: group bands, first column fixed, sideways on the phone */
.sl-cmp-wrap{overflow-x:auto;border-radius:24px;border:1px solid var(--h-dfe5ee);background:var(--h-fff)}
.sl-cmp{width:100%;min-width:760px;border-collapse:separate;border-spacing:0;font-size:14.5px}
.sl-cmp th,.sl-cmp td{padding:16px;border-bottom:1px solid var(--h-edf0f5);text-align:center;color:var(--navy)}
.sl-cmp thead th{position:sticky;top:0;z-index:1;background:var(--h-fff);font:800 18px var(--display);letter-spacing:-.03em;color:var(--ink);padding:22px 16px}
.sl-cmp thead th.hot{color:var(--h-2f5fd0)}
.sl-cmp tbody th{text-align:left;font-weight:600;color:var(--ink);width:32%}
.sl-cmp tr>:first-child{position:sticky;left:0;background:var(--h-fff);z-index:1;border-right:1px solid var(--h-edf0f5)}
.sl-cmp tr.grp th{text-align:left;background:var(--h-f3f5f9);font:700 12px var(--display);letter-spacing:.08em;text-transform:uppercase;color:var(--h-5b6b82);padding:13px 16px}
.sl-cmp td.hot{background:var(--h-f5f8ff)}
.sl-cmp .yes,.sl-cmp .no{display:inline-grid;place-items:center;width:26px;height:26px;border-radius:50%}
.sl-cmp .yes{background:var(--h-e8efff);color:var(--h-2f5fd0)}
.sl-cmp .no{color:var(--h-a4afbf)}
.sl-cmp tbody tr:last-child>*{border-bottom:0}
@media(max-width:760px){.sl-cmp tbody th{width:auto;min-width:180px}}

/* the link from a tab of the home page to the page of its subject */

/* the page of a subject (TopicPage.js): centered opening with the screen of the system below it, the parts listed beside a heading that
   stays in place, the steps, the questions, the closing band and the other subjects */
.sl-tp-hero{position:relative;overflow:hidden;margin-top:-80px;padding:calc(80px + clamp(56px,7vw,96px)) 0 0;background:radial-gradient(55% 45% at 50% 0%,rgba(47,123,255,.16),transparent 70%),radial-gradient(40% 40% at 90% 30%,rgba(6,147,227,.1),transparent 70%),var(--h-f6f8fc);text-align:center}
.sl-tp-hero-in{position:relative;display:flex;flex-direction:column;align-items:center}
.sl-tp-chip{display:inline-flex;align-items:center;gap:8px;padding:7px 14px;border-radius:99px;background:var(--h-fff);border:1px solid var(--h-d6e0ee);font:600 14px var(--display);color:var(--ink);box-shadow:0 4px 14px -8px rgba(6,26,48,.25);transition:border-color .2s}
.sl-tp-chip svg{color:var(--h-2f5fd0)}
.sl-tp-chip:hover{border-color:var(--h-2f7bff)}
.sl-tp-hero h1{margin:22px 0 0;font:800 clamp(2.5rem,1.2rem + 4.2vw,4.6rem)/1 var(--display);letter-spacing:-.055em;color:var(--ink);max-width:17ch;text-wrap:balance}
.sl-tp-hero p{margin:22px 0 0;font-size:clamp(1.05rem,.95rem + .35vw,1.25rem);line-height:1.55;color:var(--h-3d4b60);max-width:56ch}
.sl-tp-cta{display:flex;flex-wrap:wrap;justify-content:center;gap:12px;margin-top:32px}
.sl-tp-art{view-transition-name:topic-art;position:relative;width:min(1040px,100%);margin:clamp(44px,6vw,72px) 0 -1px;border-radius:22px 22px 0 0;overflow:hidden;background:var(--h-fff);border:1px solid var(--h-d6e0ee);border-bottom:0;box-shadow:0 -10px 60px -20px rgba(11,66,121,.35);text-align:left}
.sl-tp-bar{display:flex;align-items:center;gap:7px;height:40px;padding:0 16px;background:var(--h-f3f6fa);border-bottom:1px solid var(--h-e3e9f1)}
.sl-tp-bar i{width:11px;height:11px;border-radius:50%;background:var(--h-d4dbe5)}
.sl-tp-bar span{margin-left:10px;font-size:12.5px;font-weight:600;color:var(--h-6b7b90)}
.sl-tp-art img{display:block;width:100%;height:auto;aspect-ratio:16/8.6;object-fit:cover;object-position:left top}
.sl-tp-draw{display:grid;gap:10px;padding:28px}
.sl-tp-draw .row{display:grid;grid-template-columns:40px minmax(0,1fr) auto;gap:14px;align-items:center;padding:14px 16px;border:1px solid var(--h-e3e9f1);border-radius:14px;background:var(--h-fbfcfe)}
.sl-tp-draw .row span{display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:var(--h-e8efff);color:var(--h-2f5fd0)}
.sl-tp-draw .row b{font:700 16px var(--display);color:var(--ink)}
.sl-tp-draw .row em{font-style:normal;font-size:13px;padding:4px 10px;border-radius:99px;background:var(--h-eef8f1);color:var(--h-1d7a46)}
.sl-tp-draw small{font-size:12.5px;color:var(--muted)}
.sl-tp-sec{padding:clamp(72px,8vw,120px) 0;background:var(--h-fff)}
.sl-tp-sec.soft{background:var(--h-f6f8fc)}
.sl-tp-h2{font:800 clamp(2rem,1.3rem + 2.2vw,3.1rem)/1.04 var(--display);letter-spacing:-.05em;color:var(--ink);margin:0;text-wrap:balance}
.sl-tp-h2.c{text-align:center;margin:0 auto;max-width:20ch}
.sl-tp-lead{text-align:center;margin:14px auto 40px;font-size:17px;color:var(--text)}
.sl-tp-feat-in{display:grid;grid-template-columns:minmax(0,.85fr) minmax(0,1.15fr);gap:clamp(32px,6vw,96px);align-items:start}
.sl-tp-stick{position:sticky;top:120px}
.sl-tp-stick p{margin:18px 0 0;font-size:18px;line-height:1.55;color:var(--text);max-width:34ch}
.sl-tp-feat{display:grid}
.sl-tp-feat article{padding:30px 0;border-top:1px solid var(--h-e3e9f1)}
.sl-tp-feat article:first-child{border-top:0;padding-top:4px}
.sl-tp-feat h3{display:flex;align-items:center;gap:12px;font:800 clamp(1.35rem,1.1rem + .6vw,1.7rem)/1.15 var(--display);letter-spacing:-.035em;color:var(--ink);margin:0 0 10px}
.sl-tp-feat h3 svg{flex:none;color:var(--h-2f5fd0)}
.sl-tp-feat p{font-size:17px;line-height:1.6;color:var(--text);max-width:52ch}
.sl-tp-feat ul{list-style:none;padding:0;margin:16px 0 0;display:flex;flex-wrap:wrap;gap:8px 18px}
.sl-tp-feat li{position:relative;padding-left:22px;font-size:14.5px;font-weight:600;color:var(--navy)}
.sl-tp-feat li::before{content:"";position:absolute;left:0;top:3px;width:14px;height:14px;border-radius:50%;background:var(--h-e8efff);box-shadow:inset 0 0 0 4px var(--h-e8efff),inset 0 0 0 14px var(--h-2f5fd0)}
.sl-tp-steps{list-style:none;margin:48px 0 0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.sl-tp-steps li{padding:32px 28px;border-radius:24px;background:var(--h-fff);border:1px solid var(--h-dfe5ee)}
.sl-tp-steps .n{display:block;font:800 clamp(3.2rem,2.4rem + 2vw,4.4rem)/1 var(--display);letter-spacing:-.06em;background:linear-gradient(180deg,var(--h-0b4279),var(--h-2f7bff));-webkit-background-clip:text;background-clip:text;color:transparent;margin-bottom:22px}
.sl-tp-steps h3{font:800 21px/1.2 var(--display);letter-spacing:-.03em;color:var(--ink);margin-bottom:10px}
.sl-tp-steps p{font-size:16px;line-height:1.55;color:var(--text)}
.sl-tp-faq-in{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:clamp(28px,5vw,80px);align-items:start}
.sl-tp-faq-more{margin:16px 0 0;font-size:16px;color:var(--text)}.sl-tp-faq-more a{color:var(--brand);text-decoration:underline;text-underline-offset:3px}
.sl-tp-faq{display:grid;border-top:1px solid var(--h-e3e9f1)}
.sl-tp-faq details{border-bottom:1px solid var(--h-e3e9f1)}
.sl-tp-faq summary{list-style:none;display:flex;justify-content:space-between;align-items:center;gap:16px;padding:22px 0;cursor:pointer;font:700 18px/1.35 var(--display);letter-spacing:-.02em;color:var(--ink)}
.sl-tp-faq summary::-webkit-details-marker{display:none}
.sl-tp-faq summary .i{position:relative;flex:none;width:32px;height:32px;border-radius:50%;background:var(--h-f1f4f9)}
.sl-tp-faq summary .i::before,.sl-tp-faq summary .i::after{content:"";position:absolute;left:10px;top:15px;width:12px;height:2px;border-radius:2px;background:var(--ink);transition:transform .25s var(--ease)}
.sl-tp-faq summary .i::after{transform:rotate(90deg)}
.sl-tp-faq details[open] summary .i::after{transform:rotate(0)}
.sl-tp-faq details p{padding:0 48px 22px 0;font-size:16px;line-height:1.6;color:var(--text)}
.sl-tp-next{padding:44px 0 56px}
.sl-tp-more-h{font:800 22px var(--display);letter-spacing:-.03em;color:var(--ink);margin:0 0 16px}
.sl-tp-more{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:10px}
.sl-tp-more a{display:inline-flex;align-items:center;gap:9px;padding:12px 20px;border-radius:99px;border:1.5px solid var(--h-d6e0ee);background:var(--h-fff);font:600 15.5px var(--display);color:var(--ink);transition:border-color .2s,background .2s,color .2s}
.sl-tp-more a svg{color:var(--h-2f5fd0)}
.sl-tp-more a:hover{border-color:var(--ink);background:var(--ink);color:var(--h-fff)}
.sl-tp-more a:hover svg{color:var(--h-9cc7ff)}
.sl-tp-hero.plans{padding-bottom:clamp(40px,5vw,64px)}
.sl-tp-plans{padding-top:12px}
@media(max-width:900px){.sl-tp-feat-in,.sl-tp-faq-in{grid-template-columns:minmax(0,1fr)}.sl-tp-stick{position:static}.sl-tp-steps{grid-template-columns:minmax(0,1fr)}}
@media(max-width:560px){.sl-tp-cta .st-btn{width:100%}.sl-tp-cta{width:100%}.sl-tp-draw{padding:16px}.sl-tp-draw .row{grid-template-columns:36px minmax(0,1fr)}.sl-tp-draw .row em{display:none}.sl-tp-faq details p{padding-right:0}}
@media(prefers-reduced-motion:reduce){.sl-tp-more a,.sl-tp-faq summary .i::before,.sl-tp-faq summary .i::after{transition:none}}

/* night bands (.dk): the opening, the channels, the closing and the top of each subject page. Deep navy with lights in blue, cyan and
   violet that drift, beams from the top, a faint grid and a glow that follows the mouse (motion.js Sky). The other sections stay light,
   so the page alternates night and day. */
@keyframes sl-drift{0%{transform:translate(0,0) scale(1)}50%{transform:translate(5vw,3vw) scale(1.15)}100%{transform:translate(-4vw,6vw) scale(.92)}}
@keyframes sl-sway{0%{transform:rotate(var(--r0))}100%{transform:rotate(var(--r1))}}
@keyframes sl-hue{to{background-position:300% 0}}
@keyframes sl-shine{from{transform:translateX(-120%) skewX(-20deg)}to{transform:translateX(320%) skewX(-20deg)}}
/* the app's stylesheet hides the sideways overflow of every <main> (app.css), which also cuts what goes up under the header; clip cuts only sideways */
main.sl{overflow-x:clip!important;overflow-y:visible}
.dk{position:relative;isolation:isolate;background:var(--h-050a1c);color:var(--h-b8c5de)}
.sl-sky{position:absolute;inset:0;z-index:-1;overflow:hidden;pointer-events:none}
.sl-sky i{position:absolute;border-radius:50%;filter:blur(80px);opacity:.5;animation:sl-drift 20s ease-in-out infinite alternate;will-change:transform}
.sl-sky .b1{width:46vw;height:46vw;left:-12vw;top:-20vw;background:var(--h-2f6bff)}
.sl-sky .b2{width:36vw;height:36vw;right:-10vw;top:-4vw;background:var(--h-8b5cf6);animation-delay:-7s}
.sl-sky .b3{width:30vw;height:30vw;left:34vw;bottom:-18vw;background:var(--h-06b6d4);opacity:.32;animation-delay:-13s}
.sl-sky-beam{position:absolute;top:-20%;width:18%;height:120%;background:linear-gradient(180deg,rgba(160,185,255,.38),rgba(160,185,255,0) 72%);filter:blur(22px);transform-origin:50% 0;animation:sl-sway 10s ease-in-out infinite alternate}
.sl-sky-beam.l{left:16%;--r0:22deg;--r1:10deg}
.sl-sky-beam.r{right:16%;--r0:-10deg;--r1:-22deg;animation-delay:-5s}
.sl-sky-grid{position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.045) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.045) 1px,transparent 1px);background-size:56px 56px;-webkit-mask-image:radial-gradient(70% 60% at 50% 30%,var(--h-000),transparent 78%);mask-image:radial-gradient(70% 60% at 50% 30%,var(--h-000),transparent 78%)}
.sl-sky-glow{position:absolute;inset:0;background:radial-gradient(520px circle at var(--mx,50%) var(--my,25%),rgba(110,150,255,.16),transparent 62%)}
.sl-prog{position:fixed;left:0;right:0;top:0;height:3px;z-index:130;pointer-events:none}
.sl-prog i{display:block;height:100%;transform:scaleX(0);transform-origin:0 50%;background:var(--h-2f6bff)}
.sl .st-btn.p{position:relative;overflow:hidden}
.sl .st-btn.p::after{content:"";position:absolute;top:0;bottom:0;left:0;width:34%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.45),transparent);transform:translateX(-120%) skewX(-20deg);pointer-events:none}
.sl .st-btn.p:hover::after{animation:sl-shine .8s var(--ease)}

/* opening at night */
.sl-hero.dk{margin-top:-80px;padding:calc(80px + clamp(40px,6vw,76px)) 0 clamp(72px,9vw,120px);background:var(--h-050a1c)}
.sl-hero.dk .sl-h1{color:var(--h-fff);font-size:clamp(2.5rem,5.2vw,4.4rem)}
.sl-hero.dk .sl-rot-w{background:linear-gradient(90deg,var(--h-60a5fa),var(--h-22d3ee),var(--h-a78bfa),var(--h-60a5fa));background-size:300% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:sl-hue 6s linear infinite}
.sl-hero.dk .sl-lead{color:var(--h-aebbd6)}
.sl-hero.dk .sl-lead strong{color:var(--h-fff)}
.sl-hero.dk .sl-hpill{border-color:rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:var(--h-dbe6ff);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
.sl-hero.dk .sl-hpill:hover{border-color:var(--h-60a5fa);background:rgba(96,165,250,.12)}
.sl-hero.dk .sl-hpill-tag{background:linear-gradient(90deg,var(--h-2f6bff),var(--h-8b5cf6))}
.sl-hero.dk .sl-hpill svg{color:var(--h-93c5fd)}
.sl-hero.dk .sl-eb.left{color:var(--h-7dd3fc)}
.sl-hero.dk .sl-hero-note{color:var(--h-c9d4ea)}
.sl-hero.dk .sl-roles p{color:var(--h-aebbd6)}
.sl-hero.dk .sl-roles-stack span{border-color:var(--h-050a1c)}
.sl-hero.dk .sl-roles-stack span:nth-child(1){background:var(--h-2f6bff)}
.sl-hero.dk .sl-roles-stack span:nth-child(2){background:var(--h-06b6d4)}
.sl-hero.dk .sl-roles-stack span:nth-child(3){background:var(--h-8b5cf6)}
.sl-hero.dk .sl-roles-stack span:nth-child(4){background:var(--h-22c55e)}
.sl-hero.dk .sl-roles-stack span:nth-child(5){background:var(--h-ec4899)}
.sl-hero.dk .sl-meta-badge{color:var(--h-fff);padding:8px 16px;border-radius:99px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);font-size:15px}
.sl-hero.dk .sl-mach{background:linear-gradient(160deg,rgba(23,37,84,.92),rgba(8,14,36,.95));box-shadow:0 40px 90px -30px rgba(47,107,255,.65),0 0 0 1px rgba(255,255,255,.06)}
.sl-hero.dk .sl-mach::before{content:"";position:absolute;inset:-1.5px;border-radius:25.5px;padding:1.5px;background:conic-gradient(from var(--ang),var(--h-2f6bff),var(--h-22d3ee),var(--h-8b5cf6),var(--h-ec4899),var(--h-2f6bff));-webkit-mask:linear-gradient(var(--h-000) 0 0) content-box,linear-gradient(var(--h-000) 0 0);-webkit-mask-composite:xor;mask-composite:exclude;animation:sl-spin 6s linear infinite;pointer-events:none}
.sl-hero.dk .sl-float img{filter:drop-shadow(0 14px 26px rgba(47,107,255,.5))}

/* channels and parts at night: each card with its own light */
.sl-res.dk{background:var(--h-050a1c)}
.sl-res.dk .sl-h2{color:var(--h-fff)}
.sl-res.dk .sl-sub{color:var(--h-aebbd6)}
.sl-res.dk .sl-big{background:linear-gradient(165deg,rgba(255,255,255,.08),rgba(255,255,255,.02));border-color:rgba(255,255,255,.1);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);box-shadow:0 30px 60px -36px rgba(0,0,0,.8)}
.sl-res.dk .sl-big::before{right:auto;left:-20%;top:-40%;width:90%;height:80%;transform:none;border-radius:50%;filter:blur(50px);opacity:.55;background:var(--c,var(--h-2f6bff))}
.sl-res.dk .sl-big:nth-child(1){--c:var(--h-2f6bff)}
.sl-res.dk .sl-big:nth-child(2){--c:var(--h-06b6d4)}
.sl-res.dk .sl-big:nth-child(3){--c:var(--h-8b5cf6)}
.sl-res.dk .sl-big:nth-child(4){--c:var(--h-22c55e)}
.sl-res.dk .sl-big:nth-child(5){--c:var(--h-ec4899)}
.sl-res.dk .sl-big:hover{border-color:rgba(255,255,255,.24);box-shadow:0 34px 70px -34px var(--c,var(--h-2f6bff))}
.sl-res.dk .sl-big-body p{color:var(--h-aebbd6)}

/* plans: a soft colored sky behind the cards */
.sl-prs{background:radial-gradient(40% 50% at 10% 10%,rgba(47,107,255,.14),transparent 70%),radial-gradient(35% 45% at 90% 20%,rgba(139,92,246,.14),transparent 70%),radial-gradient(40% 40% at 50% 100%,rgba(6,182,212,.1),transparent 70%),var(--h-f6f8fc)}
.sl-pr.hot{background:conic-gradient(from var(--ang),var(--h-2f6bff),var(--h-22d3ee),var(--h-8b5cf6),var(--h-ec4899),var(--h-2f6bff));box-shadow:0 36px 70px -36px rgba(47,107,255,.7)}
.sl-pr{transition:transform .25s var(--ease)}
.sl-pr:hover,.sl-pr-full:hover{transform:translateY(-6px)}
.sl-pr-full{transition:transform .25s var(--ease)}

/* closing at night */
.sl-band{background:var(--h-050a1c);isolation:isolate}
.sl-band .sl-btn-line{color:var(--h-fff);border:1.5px solid rgba(255,255,255,.38);background:rgba(255,255,255,.04)}
.sl-band .sl-btn-line:hover{border-color:var(--h-fff);background:rgba(255,255,255,.1)}
.sl-band-art{background:linear-gradient(145deg,var(--h-2f6bff),var(--h-8b5cf6));box-shadow:0 24px 50px -16px rgba(139,92,246,.7)}

/* subject pages: the top at night, the window of the system lit from below */
.sl-tp-hero.dk{background:var(--h-050a1c)}
.sl-tp-hero.dk h1{color:var(--h-fff)}
.sl-tp-hero.dk p{color:var(--h-aebbd6)}
.sl-tp-hero.dk .sl-tp-chip{background:rgba(255,255,255,.07);border-color:rgba(255,255,255,.16);color:var(--h-fff);box-shadow:none}
.sl-tp-hero.dk .sl-tp-chip svg{color:var(--h-93c5fd)}
.sl-tp-hero.dk .st-btn.o{color:var(--h-fff);border-color:rgba(255,255,255,.3);background:transparent}
.sl-tp-hero.dk .st-btn.o:hover{border-color:var(--h-fff)}
.sl-tp-hero.dk .sl-tp-art{border-color:rgba(255,255,255,.14);box-shadow:0 -20px 90px -20px rgba(47,107,255,.6)}
@media(max-width:860px){.sl-sky i{filter:blur(56px)}.sl-sky-beam{display:none}}

/* the whole page at night, like the reference: the colors of the frame turn light-on-dark inside the page, every section sits on the same
   deep navy, and the cards become glass. The drawn scenes (the light panels of the differentials and analyses, the windows of the system)
   keep their light colors, so they stand out on the dark page. */
.dk,.sl-keep,.sl-night main.sl{--ink:var(--h-fff);--navy:var(--h-dbe6ff);--text:var(--h-aebbd6);--muted:var(--h-8d9ab6);--gray:var(--h-6f7d99);--border:rgba(255,255,255,.12);--border-2:rgba(255,255,255,.2);--bg-soft:rgba(255,255,255,.05);--bg-softer:rgba(255,255,255,.03);--brand:var(--h-3b82f6);--brand-soft:rgba(59,130,246,.16);color:var(--text)}
.sl-night{background:var(--h-050a1c)}
.sl-night main.sl{background:radial-gradient(60% 40% at 0% 20%,rgba(47,107,255,.12),transparent 70%),radial-gradient(50% 30% at 100% 45%,rgba(139,92,246,.12),transparent 70%),radial-gradient(60% 30% at 0% 75%,rgba(6,182,212,.08),transparent 70%),var(--h-050a1c)}
.sl-night main.sl>section,.sl-night main.sl>nav{background:transparent}
:is(.dk,.sl-keep,.sl-night main.sl) :is(.sl-dsc,.sl-tp-art,.sl-fun-shot,.sl-mm.l,.sl-ai-in,.sl-gal-frame,.sl-tc .sl-gm,.sl-ax-shot){--ink:var(--h-061a30);--navy:var(--h-14283a);--text:var(--h-475467);--muted:var(--h-667085);--gray:var(--h-98a2b3);--border:var(--h-cbd1da);--border-2:var(--h-b4bdcb);--bg-soft:var(--h-f1f3f7);--bg-softer:var(--h-f8f9fb);--brand:var(--h-0b4279)}
.sl-night main.sl .sl-dif-vis{filter:drop-shadow(0 30px 60px rgba(47,107,255,.25))}

/* retention, under the analyses */
.sl-keep{background-color:var(--h-0a1230);margin-top:clamp(56px,7vw,96px);padding:clamp(28px,4vw,48px);border-radius:28px;background:linear-gradient(160deg,rgba(47,107,255,.1),rgba(255,255,255,.02));border:1px solid rgba(255,255,255,.1);position:relative;overflow:hidden}
.sl-keep::before{content:"";position:absolute;width:420px;height:420px;right:-120px;top:-200px;border-radius:50%;background:var(--h-2f6bff);filter:blur(110px);opacity:.22;pointer-events:none}
.sl-keep-h{position:relative;max-width:640px;margin-bottom:28px}
.sl-keep-t{font:800 clamp(1.6rem,1.1rem + 1.6vw,2.4rem)/1.08 var(--display);letter-spacing:-.045em;color:var(--h-fff);margin-bottom:10px}
.sl-keep-h p{font-size:16px;line-height:1.55;color:var(--text)}
.sl-keep-g{position:relative;list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
.sl-keep-g li{display:flex;flex-direction:column;gap:8px;padding:20px;border-radius:18px;background:rgba(5,10,28,.55);border:1px solid rgba(255,255,255,.08);transition:transform .25s var(--ease),border-color .25s}
.sl-keep-g li:hover{transform:translateY(-3px);border-color:rgba(255,255,255,.2)}
.sl-keep-g .ic{width:44px;height:44px;border-radius:14px;display:grid;place-items:center;color:var(--h-fff);background:var(--h-16213a);border:1px solid rgba(255,255,255,.1);color:var(--h-8fb3ff);margin-bottom:6px}
.sl-keep-g strong{font:700 17px/1.25 var(--display);color:var(--h-fff);letter-spacing:-.01em}
.sl-keep-g li>span:last-child{font-size:14.5px;line-height:1.5;color:var(--text)}
@media(max-width:980px){.sl-keep-g{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:560px){.sl-keep-g{grid-template-columns:1fr}}

/* the polo on autopilot: filter chips and a grid of glass cards, each with its own light */
.sl-au{padding:clamp(72px,8vw,120px) 0}
.sl-au-tabs{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin:-12px 0 32px}
.sl-au-tabs button{font:600 14.5px var(--display);padding:10px 18px;border-radius:99px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);color:var(--h-c9d4ea);cursor:pointer;transition:background .2s,color .2s,border-color .2s,box-shadow .2s}
.sl-au-tabs button:hover{border-color:rgba(255,255,255,.3);color:var(--h-fff)}
.sl-au-tabs button.on{background:var(--h-fff);border-color:var(--h-fff);color:var(--h-0b1222)}
.sl-au-g{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-flow:dense;gap:14px}
.sl-au-c{position:relative;overflow:hidden;display:flex;flex-direction:column;border-radius:20px;background:var(--h-0b1222);border:1px solid rgba(255,255,255,.08);animation:sl-pop .45s var(--ease) both;transition:border-color .25s,transform .25s var(--ease)}
.sl-au-c.wide{grid-column:span 2}
.sl-au-c::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;opacity:0;transition:opacity .25s;background:radial-gradient(320px circle at var(--mx,50%) var(--my,50%),rgba(120,160,255,.08),transparent 70%)}
.sl-au-c:hover{border-color:rgba(255,255,255,.18);transform:translateY(-3px)}
.sl-au-c:hover::after{opacity:1}
.sl-au-vis{position:relative;height:200px;display:grid;place-items:center;padding:22px;border-bottom:1px solid rgba(255,255,255,.06);background-image:radial-gradient(rgba(255,255,255,.07) 1px,transparent 1px);background-size:16px 16px;-webkit-mask-image:linear-gradient(var(--h-000) 70%,rgba(0,0,0,.6));mask-image:linear-gradient(var(--h-000) 70%,rgba(0,0,0,.6))}
.sl-au-body{padding:18px 22px 22px}
.sl-au-c h3{display:flex;align-items:flex-start;gap:9px;font:600 16.5px/1.3 var(--display);letter-spacing:-.01em;color:var(--h-fff);margin-bottom:6px}
.sl-au-c h3 svg{flex:none;margin-top:1px;color:var(--h-8fb3ff)}
.sl-au-c p{font-size:14.5px;line-height:1.55;color:var(--h-93a0b8)}
.sl-au-cta{text-align:center;margin-top:36px}
.sl-au-scn{position:relative;width:100%;max-width:520px}
.sl-au-scn>small{position:absolute;right:0;bottom:-14px;font-size:11px;color:var(--h-5d6a85)}
.sl-au-scn.cap{display:grid;grid-template-columns:minmax(0,1fr) 44px minmax(0,1.2fr);align-items:center;gap:8px}
.sl-au-scn.cap>small{grid-column:1/-1}
.sl-au-scn .pg{display:flex;flex-direction:column;gap:7px;padding:14px;border-radius:14px;background:var(--h-fff);color:var(--h-0f1d33);font-size:12.5px}
.sl-au-scn .pg i{height:22px;border-radius:7px;background:var(--h-eef2f8);border:1px solid var(--h-dde4ee)}
.sl-au-scn .pg span{padding:7px;border-radius:8px;text-align:center;color:var(--h-fff);font-weight:700;background:var(--h-3b6cf6)}
.sl-au-scn .ar{position:relative;height:2px;background:rgba(255,255,255,.18)}
.sl-au-scn .ar i{position:absolute;top:-4px;left:0;width:10px;height:10px;border-radius:50%;background:var(--h-60a5fa);box-shadow:0 0 14px var(--h-60a5fa);animation:sl-run 1.8s ease-in-out infinite}
@keyframes sl-run{from{left:0;opacity:0}20%{opacity:1}80%{opacity:1}to{left:calc(100% - 10px);opacity:0}}
.sl-au-scn .crm{padding:12px;border-radius:14px;background:rgba(5,10,28,.6);border:1px solid rgba(255,255,255,.1);font-size:12.5px;color:var(--h-fff)}
.sl-au-scn .col{margin-top:8px;padding:8px;border-radius:10px;background:rgba(255,255,255,.05)}
.sl-au-scn .col em{display:block;font-style:normal;color:var(--h-93c5fd);font-size:11.5px;margin-bottom:6px}
.sl-au-scn .lead{display:flex;align-items:center;gap:8px;padding:9px;border-radius:9px;background:var(--h-fff);color:var(--h-0f1d33);font-size:12px;animation:sl-drop 3.6s var(--ease) infinite}
.sl-au-scn .lead i{width:18px;height:18px;border-radius:50%;flex:none;background:var(--h-3b6cf6)}
@keyframes sl-drop{0%,18%{opacity:0;transform:translateY(-12px)}30%,85%{opacity:1;transform:none}100%{opacity:0}}
.sl-au-scn.pay .bill{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;padding:14px;border-radius:14px;background:var(--h-fff);color:var(--h-0f1d33);font-size:13px}
.sl-au-scn.pay .bill span{color:var(--h-667085);font-size:12px}
.sl-au-scn.pay .bill em{margin-left:auto;font-style:normal;font-weight:800;font-size:12px;letter-spacing:.06em;color:var(--h-16a34a);border:2px solid var(--h-16a34a);border-radius:8px;padding:3px 9px;transform:rotate(-6deg);animation:sl-stamp 3.6s var(--ease) infinite}
@keyframes sl-stamp{0%,20%{opacity:0;transform:rotate(-6deg) scale(1.6)}30%,90%{opacity:1;transform:rotate(-6deg) scale(1)}100%{opacity:0}}
.sl-au-scn.pay .split{position:relative;height:26px;margin:0 22%;border:2px solid rgba(255,255,255,.18);border-top:0;border-radius:0 0 12px 12px}
.sl-au-scn.pay .split i{position:absolute;bottom:-5px;width:8px;height:8px;border-radius:50%;background:var(--h-22c55e);box-shadow:0 0 12px var(--h-22c55e);animation:sl-pulse 1.8s infinite}
.sl-au-scn.pay .split i:first-child{left:-5px}.sl-au-scn.pay .split i:last-child{right:-5px;animation-delay:.4s}
.sl-au-scn.pay .acc{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:6px}
.sl-au-scn.pay .acc span{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:12px;border-radius:12px;background:rgba(5,10,28,.6);border:1px solid rgba(34,197,94,.3);font-size:13px;font-weight:600;color:var(--h-fff)}
.sl-au-scn.pay .acc svg{color:var(--h-4ade80)}
.sl-au-scn.pay .acc small{width:100%;font-weight:400;color:var(--h-8d9ab6);font-size:12px}
.sl-au-scn.ring{display:grid;place-items:center;gap:8px;text-align:center}
.sl-au-scn.ring svg{width:112px;height:112px;transform:rotate(-90deg)}
.sl-au-scn.ring circle{fill:none;stroke-width:12;stroke-linecap:round}
.sl-au-scn.ring .bg{stroke:rgba(255,255,255,.08)}
.sl-au-scn.ring .fg{stroke:var(--h-5b8cff);stroke-dasharray:302;stroke-dashoffset:302;animation:sl-ring 4s var(--ease) infinite;}
@keyframes sl-ring{0%{stroke-dashoffset:302}60%,90%{stroke-dashoffset:84}100%{stroke-dashoffset:302}}
.sl-au-scn.ring b{color:var(--h-fff);font:600 13px var(--display)}
.sl-au-scn.bars{display:grid;gap:10px}
.sl-au-scn.bars div{display:grid;gap:5px;font-size:12.5px;color:var(--h-c9d4ea)}
.sl-au-scn.bars i{height:10px;border-radius:99px;background:var(--h-5b8cff);width:var(--w);transform-origin:0 50%;animation:sl-grow 3.6s var(--ease) infinite;animation-delay:var(--d)}
@keyframes sl-grow{0%{transform:scaleX(0)}40%,90%{transform:scaleX(1)}100%{transform:scaleX(0)}}
.sl-au-scn.orig{display:flex;flex-direction:column;gap:8px}
.sl-au-scn.orig span{display:flex;align-items:center;gap:8px;padding:9px 12px;border-radius:12px;background:rgba(5,10,28,.6);border:1px solid rgba(255,255,255,.1);font-size:13px;color:var(--h-fff);animation:sl-tick .5s var(--ease) both}
.sl-au-scn.orig .o2{margin-left:14%;animation-delay:.15s}.sl-au-scn.orig .o3{margin-left:28%;animation-delay:.3s}
.sl-au-scn.chat{display:flex;flex-direction:column;gap:7px}
.sl-au-scn.chat p{max-width:88%;padding:8px 11px;border-radius:13px;font-size:12.5px;line-height:1.4;animation:sl-pop .4s var(--ease) both}
.sl-au-scn.chat .r{align-self:flex-end;background:var(--h-2a3550);color:var(--h-fff);border-bottom-right-radius:4px}
.sl-au-scn.chat .l{align-self:flex-start;background:var(--h-fff);color:var(--h-0f1d33);border-bottom-left-radius:4px;animation-delay:.6s}
.sl-au-scn.chat .r:last-child{animation-delay:1.2s}
.sl-au-scn.plan{display:grid;gap:9px;padding:14px;border-radius:14px;background:var(--h-111a2e);border:1px solid rgba(255,255,255,.08)}
.sl-au-scn.plan b{display:flex;justify-content:space-between;font:600 13px var(--display);color:var(--h-fff);margin-bottom:2px}
.sl-au-scn.plan b em{font-style:normal;font-weight:500;color:var(--h-8d9ab6);font-size:12px}
.sl-au-scn.plan div,.sl-au-scn.polo div{display:grid;grid-template-columns:92px minmax(0,1fr);align-items:center;gap:10px;font-size:12px;color:var(--h-aebbd6)}
.sl-au-scn.plan i,.sl-au-scn.polo i{height:8px;border-radius:99px;background:var(--h-5b8cff);width:var(--w);transform-origin:0 50%;animation:sl-grow 4s var(--ease) infinite;animation-delay:var(--d)}
.sl-au-scn.polo{display:grid;gap:14px}
.sl-au-scn.polo i{background:linear-gradient(90deg,var(--h-5b8cff),var(--h-8fb3ff))}
.sl-au-scn.note{display:grid;gap:8px}
.sl-au-scn.note div{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:var(--h-111a2e);border:1px solid rgba(255,255,255,.08);animation:sl-tick .5s var(--ease) both;animation-delay:var(--d)}
.sl-au-scn.note div>i{width:8px;height:8px;border-radius:50%;background:var(--h-5b8cff);flex:none}
.sl-au-scn.note span{display:grid;min-width:0}
.sl-au-scn.note b{font-size:12.5px;color:var(--h-fff);font-weight:600}
.sl-au-scn.note small{font-size:11px;color:var(--h-8d9ab6)}
.sl-au-scn.note em{margin-left:auto;font-style:normal;font-size:11px;font-weight:600;color:var(--h-86efac)}
@media(max-width:1080px){.sl-au-g{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:620px){.sl-au-g{grid-template-columns:1fr}.sl-au-c.wide{grid-column:auto}.sl-au-scn.cap{grid-template-columns:1fr}.sl-au-scn .ar{height:22px;width:2px;margin:0 auto}.sl-au-scn .ar i{display:none}}

/* automatic posts: the networks' colors behind a phone post and the week passing */
.sl-so{position:relative;overflow:hidden;padding:clamp(72px,8vw,120px) 0}
.sl-so::before{content:"";position:absolute;width:640px;height:640px;right:-160px;top:10%;border-radius:50%;background:conic-gradient(from 200deg,var(--h-f58529),var(--h-dd2a7b),var(--h-8134af),var(--h-515bd4),var(--h-1877f2),var(--h-f58529));filter:blur(120px);opacity:.28;pointer-events:none}
.sl-so-in{position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(32px,5vw,72px);align-items:center}
.sl-so-txt .sl-h2,.sl-so-txt .sl-sub{text-align:left;margin-left:0}
.sl-so-nets{display:inline-flex;align-items:center;gap:8px;margin-bottom:18px;padding:6px 14px 6px 8px;border-radius:99px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);font:600 14px var(--display);color:var(--h-fff)}
.sl-so-nets img{width:30px;height:30px}
.sl-so-list{list-style:none;margin:28px 0 30px;padding:0;display:grid;gap:14px}
.sl-so-list li{display:grid;grid-template-columns:42px minmax(0,1fr);column-gap:14px;align-items:start}
.sl-so-list .ic{grid-row:span 2;width:42px;height:42px;border-radius:13px;display:grid;place-items:center;color:var(--h-fff);background:linear-gradient(145deg,var(--h-dd2a7b),var(--h-8134af) 50%,var(--h-1877f2))}
.sl-so-list strong{font:700 16.5px/1.3 var(--display);color:var(--h-fff)}
.sl-so-list li>span:last-child{font-size:14.5px;line-height:1.5;color:var(--text)}
.sl-so-vis{position:relative;display:grid;place-items:center;min-height:520px}
.sl-so-ring{position:absolute;border-radius:50%;border:1px dashed rgba(255,255,255,.16);animation:sl-orbit 40s linear infinite}
.sl-so-ring.r1{width:440px;height:440px}.sl-so-ring.r2{width:300px;height:300px;animation-direction:reverse;animation-duration:30s}
@keyframes sl-orbit{to{transform:rotate(360deg)}}
.sl-so-ic{position:absolute;z-index:3;animation:sl-float 6s ease-in-out infinite}
.sl-so-ic img{filter:drop-shadow(0 18px 30px rgba(221,42,123,.45))}
.sl-so-ic.ig{left:4%;top:12%}
.sl-so-ic.fb{right:6%;bottom:16%;animation-delay:-3s}
.sl-so-ic.fb img{filter:drop-shadow(0 18px 30px rgba(24,119,242,.55))}
.sl-so-cal{position:absolute;z-index:2;top:2%;left:50%;transform:translateX(-50%);display:flex;gap:6px;padding:8px;border-radius:16px;background:rgba(5,10,28,.75);border:1px solid rgba(255,255,255,.12);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
.sl-so-cal span{position:relative;display:grid;place-items:center;gap:4px;width:42px;padding:7px 0;border-radius:10px;font:600 12px var(--display);color:var(--h-8d9ab6);transition:background .3s,color .3s}
.sl-so-cal span i{width:6px;height:6px;border-radius:50%;background:rgba(255,255,255,.18)}
.sl-so-cal span.done i{background:var(--h-22c55e)}
.sl-so-cal span.on{background:linear-gradient(145deg,var(--h-dd2a7b),var(--h-8134af));color:var(--h-fff)}
.sl-so-cal span.on i{background:var(--h-fff)}
.sl-so-post{position:relative;z-index:1;width:min(300px,82%);margin-top:40px;padding:12px;border-radius:26px;background:var(--h-fff);color:var(--h-0f1d33);box-shadow:0 40px 80px -30px rgba(129,52,175,.7);animation:sl-pop .5s var(--ease) both}
.sl-so-post .top{display:flex;align-items:center;gap:8px;padding:4px 4px 10px;font-size:13px}
.sl-so-post .av{width:28px;height:28px;border-radius:50%;background:conic-gradient(var(--h-f58529),var(--h-dd2a7b),var(--h-8134af),var(--h-f58529));padding:2px}
.sl-so-post .st{margin-left:auto;display:inline-flex;align-items:center;gap:4px;font-style:normal;font-size:11.5px;font-weight:700;color:var(--h-16a34a);background:var(--h-dcfce7);padding:4px 8px;border-radius:99px;animation:sl-pop .4s .9s var(--ease) both}
.sl-so-post .art{display:flex;flex-direction:column;justify-content:flex-end;gap:4px;aspect-ratio:1;padding:18px;border-radius:16px;color:var(--h-fff);background:radial-gradient(80% 60% at 20% 10%,rgba(255,255,255,.35),transparent 60%),linear-gradient(145deg,var(--h-2f6bff),var(--h-8b5cf6) 55%,var(--h-ec4899))}
.sl-so-post .art b{font:800 24px/1.05 var(--display);letter-spacing:-.03em}
.sl-so-post .art span{font-size:13px;opacity:.9}
.sl-so-post .act{display:flex;gap:14px;padding:12px 4px 8px;color:var(--h-0f1d33)}
.sl-so-post>i{display:block;height:8px;margin:4px 4px 0;border-radius:99px;background:var(--h-eef2f8)}
.sl-so-post>i:last-child{width:60%;margin-bottom:6px}
.sl-so-note{position:absolute;bottom:0;left:50%;transform:translateX(-50%);font-size:11.5px;color:var(--h-6f7d99)}
@media(max-width:900px){.sl-so-in{grid-template-columns:1fr}.sl-so-vis{min-height:480px}.sl-so-ring.r1{width:340px;height:340px}.sl-so-ring.r2{width:240px;height:240px}}
@media(max-width:480px){.sl-so-cal span{width:34px;font-size:11px}.sl-so-ic.ig img{width:64px;height:64px}.sl-so-ic.fb img{width:56px;height:56px}.sl-so-ring.r1{width:300px;height:300px}}

/* the cards that were white become glass on the night page */
.sl-night main.sl :is(.sl-tc,.sl-plan,.sl-form,.sl-q,.sl-pr-in,.sl-pr-btn,.sl-proof-card,.sl-about-c li,.sl-offer-in),.sl-night main.sl .sl-card:not(.sl-dsc .sl-card){background:linear-gradient(165deg,rgba(255,255,255,.07),rgba(255,255,255,.025));border-color:rgba(255,255,255,.12);color:var(--text)}
.sl-night main.sl .sl-pr{background:rgba(255,255,255,.12)}
.sl-night main.sl .sl-pr.hot .sl-pr-in{background:radial-gradient(90% 50% at 50% 0%,rgba(47,107,255,.35),transparent 70%),linear-gradient(170deg,var(--h-0e1838),var(--h-070d22) 70%)}
.sl-night main.sl .sl-pr-in{background:linear-gradient(170deg,var(--h-0c1430),var(--h-070c1f) 75%)}
.sl-night main.sl .sl-pr-badge{background:rgba(47,107,255,.18);border-color:rgba(96,165,250,.4);color:var(--h-bfdbfe)}
.sl-night main.sl .sl-pr-lim{border-color:rgba(255,255,255,.1)}
.sl-night main.sl .sl-pr-ft svg{border-color:var(--h-5d7bb0);color:var(--h-93c5fd)}
.sl-night main.sl .sl-prs{background:transparent}
.sl-night main.sl .sl-cmp-wrap{background:var(--h-0a1128);border-color:rgba(255,255,255,.12)}
.sl-night main.sl .sl-cmp thead th,.sl-night main.sl .sl-cmp tr>:first-child{background:var(--h-0a1128)}
.sl-night main.sl .sl-cmp tr.grp th{background:var(--h-111a38);color:var(--h-fff)}
.sl-night main.sl .sl-cmp td.hot{background:rgba(47,107,255,.1)}
.sl-night main.sl .sl-cmp :is(td,th){border-color:rgba(255,255,255,.08)}
.sl-night main.sl .sl-form input:not([type=checkbox]),.sl-night main.sl .sl-form textarea,.sl-night main.sl .sl-form select{background:rgba(255,255,255,.05);border-color:rgba(255,255,255,.16);color:var(--h-fff)}
.sl-night main.sl .sl-form input::placeholder,.sl-night main.sl .sl-form textarea::placeholder{color:var(--h-7d8aa6)}
.sl-night main.sl .sl-dif-txt p{color:var(--h-aebbd6)}
.sl-night main.sl .sl-dif-n{color:var(--h-7dd3fc)}
.sl-night main.sl .st-btn.w{color:var(--h-061a30)}
.sl-night main.sl .st-btn.o{background:transparent;color:var(--h-fff);border-color:rgba(255,255,255,.3)}
.sl-night main.sl .st-btn.o:hover{border-color:var(--h-fff);color:var(--h-fff)}
.sl-night main.sl .sl-tp-sec.soft{background:rgba(255,255,255,.02)}
.sl-night main.sl .sl-tp-steps li{background:linear-gradient(165deg,rgba(255,255,255,.07),rgba(255,255,255,.025));border-color:rgba(255,255,255,.12)}
.sl-night main.sl .sl-tp-steps .n{background-image:linear-gradient(180deg,var(--h-fff),var(--h-93c5fd))}
.sl-night main.sl .sl-tp-more a{background:rgba(255,255,255,.05);border-color:rgba(255,255,255,.16);color:var(--h-fff)}
.sl-night main.sl .sl-tp-more a svg{color:var(--h-93c5fd)}
.sl-night main.sl .sl-tp-more a:hover{background:var(--h-fff);border-color:var(--h-fff);color:var(--h-061a30)}
.sl-night main.sl .sl-tp-more a:hover svg{color:var(--h-2f5fd0)}
.sl-night main.sl .sl-tp-faq summary .i{background:rgba(255,255,255,.08)}
.sl-night main.sl .sl-tp-feat li::before{background:rgba(147,197,253,.18);box-shadow:inset 0 0 0 4px rgba(147,197,253,.18),inset 0 0 0 14px var(--h-93c5fd)}
.sl-night main.sl .sl-tp-feat article{border-top-color:rgba(255,255,255,.1)}
.sl-night main.sl .sl-cmp thead th.hot{color:var(--h-93c5fd)}
.sl-night main.sl .sl-legal a{color:var(--h-93c5fd)}
.sl-night main.sl .lx-close :is(.sl-form,.sl-demo-ok){--ink:var(--h-fff);--navy:var(--h-dbe6ff);--text:var(--h-aebbd6);--muted:var(--h-8d9ab6);--border:rgba(255,255,255,.16);--border-2:rgba(255,255,255,.24);--brand-2:var(--h-93c5fd);background:rgba(255,255,255,.05);border-color:rgba(255,255,255,.12)}
.sl-night .st-foot{--ink:var(--h-fff);--ingressa-ink:var(--h-fff);--navy:var(--h-dbe6ff);--text:var(--h-aebbd6);--muted:var(--h-8d9ab6);--border:rgba(255,255,255,.1);--brand:var(--h-60a5fa);background:var(--h-03060f);border-top-color:rgba(255,255,255,.08)}

/* "Feita para quem mantém um polo": a switch of pills, a wide panel (the parts on the left, the real screen on the right with the chosen
   part on a glass card over it) in the color of the group, and the three lines of what it is under it */
.sl-about{--c:var(--h-2f6bff);padding:clamp(72px,8vw,120px) 0}
.sl-ax-tabs{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin:0 auto 28px}
.sl-ax-tabs button{--c:var(--h-2f6bff);display:inline-flex;align-items:center;gap:9px;padding:8px 18px 8px 8px;border-radius:99px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);font:600 15px var(--display);color:var(--h-c9d4ea);cursor:pointer;transition:background .25s,border-color .25s,color .25s,box-shadow .25s,transform .25s var(--ease)}
.sl-ax-tabs button .i{display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:rgba(255,255,255,.08);color:var(--c);transition:background .25s,color .25s}
.sl-ax-tabs button:hover{border-color:rgba(255,255,255,.3);color:var(--h-fff);transform:translateY(-2px)}
.sl-ax-tabs button.on{color:var(--h-fff);border-color:transparent;background:linear-gradient(90deg,color-mix(in srgb,var(--c) 85%,var(--h-000)),var(--c));box-shadow:0 14px 34px -14px var(--c)}
.sl-ax-tabs button.on .i{background:rgba(255,255,255,.2);color:var(--h-fff)}
.sl-ax{position:relative;overflow:hidden;display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:clamp(24px,3vw,48px);padding:clamp(22px,3vw,40px);border-radius:30px;border:1px solid rgba(255,255,255,.1);background:linear-gradient(160deg,rgba(255,255,255,.06),rgba(255,255,255,.015))}
.sl-ax::before{content:"";position:absolute;width:520px;height:520px;right:-120px;top:-220px;border-radius:50%;background:var(--c);filter:blur(120px);opacity:.35;pointer-events:none;transition:background .5s}
.sl-ax::after{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(420px circle at var(--mx,70%) var(--my,30%),rgba(255,255,255,.06),transparent 70%)}
.sl-ax-side{position:relative;z-index:1;display:flex;flex-direction:column;min-width:0}
.sl-ax-line{font:700 clamp(1.3rem,1rem + 1vw,1.75rem)/1.2 var(--display);letter-spacing:-.03em;color:var(--h-fff);margin-bottom:20px}
.sl-ax-list{display:grid;gap:8px}.sl-ax-list[hidden]{display:none}
.sl-ax-list button{display:grid;grid-template-columns:40px minmax(0,1fr);column-gap:14px;align-items:center;text-align:left;padding:12px 14px;border-radius:18px;border:1px solid transparent;background:transparent;font:inherit;color:var(--h-c9d4ea);cursor:pointer;transition:background .25s,border-color .25s}
.sl-ax-list button .i{grid-row:span 2;display:grid;place-items:center;width:40px;height:40px;border-radius:13px;background:rgba(255,255,255,.07);color:var(--c);transition:background .25s,color .25s}
.sl-ax-list button b{font:700 16px/1.3 var(--display);color:var(--h-fff)}
.sl-ax-list button small{display:block;max-height:0;overflow:hidden;opacity:0;font-size:14px;line-height:1.5;color:var(--text);transition:max-height .35s var(--ease),opacity .3s,margin .3s}
.sl-ax-list button:hover{background:rgba(255,255,255,.04)}
.sl-ax-list button.on{background:rgba(255,255,255,.07);border-color:rgba(255,255,255,.14)}
.sl-ax-list button.on .i{background:var(--c);color:var(--h-fff);box-shadow:0 10px 24px -10px var(--c)}
.sl-ax-list button.on small{max-height:80px;opacity:1;margin-top:4px}
.sl-ax-more{display:inline-flex;align-items:center;gap:6px;margin-top:auto;padding-top:22px;font:600 15px var(--display);color:var(--h-fff)}
.sl-ax-more span{transition:transform .2s var(--ease)}
.sl-ax-more:hover span{transform:translateX(4px)}
.sl-ax-more.sm{padding-top:12px;font-size:14px;color:var(--h-bfdbfe)}
.sl-ax-vis{position:relative;z-index:1;min-width:0;padding-bottom:120px;perspective:1200px}
.sl-ax-shot{--rx:0deg;--ry:0deg;border-radius:18px;overflow:hidden;background:var(--h-fff);border:1px solid rgba(255,255,255,.2);box-shadow:0 40px 80px -30px rgba(0,0,0,.7);transform:rotateX(var(--rx)) rotateY(var(--ry));transition:transform .3s ease-out}
.sl-ax-shot .bar{display:flex;align-items:center;gap:6px;padding:10px 14px;background:var(--h-f3f5f9);border-bottom:1px solid var(--h-e2e7ef);font-size:12px;color:var(--h-667085)}
.sl-ax-shot .bar i{width:9px;height:9px;border-radius:50%;background:var(--h-d0d6df)}
.sl-ax-shot .bar span{margin-left:8px}
.sl-ax-shot img{display:block;width:100%;aspect-ratio:16/10;object-fit:cover;object-position:left top}
.sl-ax-shot .draw{display:grid;gap:10px;padding:22px;aspect-ratio:16/10;align-content:start;background:linear-gradient(160deg,var(--h-f6f8fc),var(--h-eaf0f8))}
.sl-ax-shot .draw div{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:12px;background:var(--h-fff);border:1px solid var(--h-e2e7ef);font-size:14px;color:var(--h-0f1d33)}
.sl-ax-shot .draw span{display:grid;place-items:center;width:32px;height:32px;border-radius:10px;background:var(--h-eef3fb);color:var(--h-0b4279)}
.sl-ax-shot .draw em{margin-left:auto;font-style:normal;font-size:12px;color:var(--h-667085)}
.sl-ax-shot .draw small{font-size:11.5px;color:var(--h-8a97ab)}
.sl-ax-card{position:absolute;left:-28px;right:12%;bottom:0;padding:22px 24px;border-radius:22px;background:rgba(10,17,40,.82);-webkit-backdrop-filter:blur(16px) saturate(1.4);backdrop-filter:blur(16px) saturate(1.4);border:1px solid rgba(255,255,255,.16);box-shadow:0 30px 60px -20px rgba(0,0,0,.7),0 0 0 1px color-mix(in srgb,var(--c) 30%,transparent);animation:sl-pop .45s var(--ease) both}
.sl-ax-ic{float:left;display:grid;place-items:center;width:48px;height:48px;margin:0 14px 6px 0;border-radius:15px;background:var(--c);color:var(--h-fff);box-shadow:0 12px 28px -12px var(--c)}
.sl-ax-card h3{font:800 clamp(20px,1.6vw,24px)/1.15 var(--display);letter-spacing:-.03em;color:var(--h-fff);margin:2px 0 6px}
.sl-ax-card p{clear:none;font-size:15px;line-height:1.5;color:var(--h-c9d4ea);margin-bottom:12px}
.sl-ax-card ul{clear:both;list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:6px}
.sl-ax-card li{padding:5px 11px;border-radius:99px;font-size:12.5px;font-weight:600;color:var(--h-fff);background:color-mix(in srgb,var(--c) 28%,transparent);border:1px solid color-mix(in srgb,var(--c) 55%,transparent)}
.sl-about-strip{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin:28px 0 0}
.sl-about-strip>div{padding:22px 24px;border-radius:22px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.035)}
.sl-about-strip .i{display:grid;place-items:center;width:40px;height:40px;border-radius:12px;margin-bottom:12px;color:var(--h-fff);background:linear-gradient(145deg,var(--h-2f6bff),var(--h-8b5cf6))}
.sl-about-strip dt{font:700 17px var(--display);color:var(--h-fff);margin-bottom:6px}
.sl-about-strip dd{margin:0;font-size:14.5px;line-height:1.55;color:var(--text)}
@media(max-width:960px){.sl-ax{grid-template-columns:minmax(0,1fr)}.sl-ax-vis{padding-bottom:0}.sl-ax-card{position:relative;left:auto;right:auto;margin:-40px 12px 0}.sl-about-strip{grid-template-columns:1fr}}
@media(max-width:560px){.sl-ax-tabs{flex-wrap:nowrap;justify-content:flex-start;overflow-x:auto;margin:0 -16px 20px;padding:4px 16px 8px;scrollbar-width:none}.sl-ax-tabs button{flex:none}.sl-ax{padding:16px;border-radius:24px}.sl-ax-card{margin:-28px 0 0}}
@media(prefers-reduced-motion:reduce){.sl-ax-card{animation:none}.sl-ax-list button small{transition:none}}

/* Funil: dark band, real CRM window + four cards with a small drawn part of the screen (21st style: neutral surface, hairline, one accent) */
.sl-fun{position:relative;padding:clamp(72px,8vw,112px) 0;background:var(--h-060b18);color:var(--text);overflow:hidden}
.sl-fun::before{content:"";position:absolute;inset:0;background:radial-gradient(700px 360px at 18% 0%,rgba(91,140,255,.16),transparent 70%);pointer-events:none}
.sl-fun .st-wrap{position:relative}
.sl-fun-head{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;margin-bottom:36px}
.sl-fun-head .sl-h2,.sl-fun-head .sl-sub{text-align:left;margin-left:0}
.sl-fun-head .sl-sub{max-width:560px}
.sl-fun-head .st-btn{flex-shrink:0}
.sl-fun-grid{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:16px;align-items:stretch}
.sl-fun-win{position:relative;display:flex;flex-direction:column;border-radius:20px;background:var(--h-0b1222);border:1px solid rgba(255,255,255,.09);overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.35)}
.sl-fun-win::after,.sl-fun-list li::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;background:radial-gradient(380px circle at var(--mx,50%) var(--my,0%),rgba(91,140,255,.12),transparent 60%);opacity:0;transition:opacity .3s}
.sl-fun-win:hover::after,.sl-fun-list li:hover::after{opacity:1}
.sl-fun-bar{display:flex;align-items:center;gap:6px;padding:12px 16px;border-bottom:1px solid rgba(255,255,255,.07)}
.sl-fun-bar i{width:9px;height:9px;border-radius:50%;background:rgba(255,255,255,.16)}
.sl-fun-bar span{margin-left:10px;font-size:12px;color:var(--h-8d9ab6)}
.sl-fun-shot{flex:1;margin:14px 14px 0;border-radius:12px 12px 0 0;overflow:hidden;background:var(--h-fff)}
.sl-fun-shot img{display:block;width:100%;height:100%;object-fit:cover;object-position:left top}
.sl-fun-list{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.sl-fun-list li{position:relative;display:flex;flex-direction:column;gap:6px;padding:16px 16px 18px;border-radius:18px;background:var(--h-0b1222);border:1px solid rgba(255,255,255,.09);font-size:13.5px;line-height:1.5;color:var(--h-8d9ab6);transition:border-color .25s,transform .25s}
.sl-fun-list li:hover{border-color:rgba(91,140,255,.4);transform:translateY(-2px)}
.sl-fun-list li b{display:flex;align-items:center;gap:8px;margin-top:6px;color:var(--h-fff);font:600 15px var(--display)}
.sl-fun-list li b svg{color:var(--h-5b8cff);flex-shrink:0}
.sl-fun-vis{height:96px;border-radius:12px;background:rgba(255,255,255,.025);border:1px solid rgba(255,255,255,.06);padding:12px;display:flex;align-items:center;overflow:hidden}
.sl-fun-mini{width:100%;font-size:11px;color:var(--h-aebbd6)}
.sl-fun-mini.stages{display:flex;flex-direction:column;gap:5px}
.sl-fun-mini.stages span{display:grid;grid-template-columns:minmax(0,1fr) 78px;align-items:center;gap:10px;white-space:nowrap}
.sl-fun-mini.stages i{display:block;height:8px;border-radius:99px;background:linear-gradient(90deg,var(--h-5b8cff),var(--h-8fb0ff));flex:0 0 auto;transform-origin:left;animation:slFunGrow 3.6s ease-in-out infinite}
.sl-fun-mini.stages span:nth-child(1) i{width:100%}.sl-fun-mini.stages span:nth-child(2) i{width:74%;animation-delay:.15s}.sl-fun-mini.stages span:nth-child(3) i{width:48%;animation-delay:.3s}.sl-fun-mini.stages span:nth-child(4) i{width:26%;animation-delay:.45s}
@keyframes slFunGrow{0%,100%{transform:scaleX(1)}50%{transform:scaleX(.82)}}
.sl-fun-mini.chips{display:flex;flex-wrap:wrap;gap:6px}
.sl-fun-mini.chips span{padding:5px 10px;border-radius:99px;border:1px solid rgba(255,255,255,.12);animation:slFunChip 4.8s steps(1) infinite}
.sl-fun-mini.chips span:nth-child(2){animation-delay:1.2s}.sl-fun-mini.chips span:nth-child(3){animation-delay:2.4s}.sl-fun-mini.chips span:nth-child(4){animation-delay:3.6s}
@keyframes slFunChip{0%{background:rgba(91,140,255,.2);border-color:rgba(91,140,255,.6);color:var(--h-fff)}25%,100%{background:transparent;border-color:rgba(255,255,255,.12);color:var(--h-aebbd6)}}
.sl-fun-mini.reasons .bar{display:flex;gap:3px;height:10px;margin-bottom:10px}
.sl-fun-mini.reasons .bar i{border-radius:3px;background:var(--h-5b8cff)}
.sl-fun-mini.reasons .bar i:nth-child(1){flex:4}.sl-fun-mini.reasons .bar i:nth-child(2){flex:3;opacity:.6}.sl-fun-mini.reasons .bar i:nth-child(3){flex:2;opacity:.3}
.sl-fun-mini.reasons p{display:flex;flex-wrap:wrap;gap:4px 12px;margin:0}
.sl-fun-mini.reasons p span::before{content:"";display:inline-block;width:7px;height:7px;border-radius:2px;margin-right:5px;background:var(--h-5b8cff)}
.sl-fun-mini.reasons p span:nth-child(2)::before{opacity:.6}.sl-fun-mini.reasons p span:nth-child(3)::before{opacity:.3}
.sl-fun-mini.gauge{display:flex;flex-direction:column;align-items:center;gap:2px}
.sl-fun-mini.gauge svg{width:104px;height:56px;fill:none;stroke-width:9;stroke-linecap:round}
.sl-fun-mini.gauge .t{stroke:rgba(255,255,255,.08)}
.sl-fun-mini.gauge .v{stroke:var(--h-5b8cff);stroke-dasharray:158;stroke-dashoffset:48;animation:slFunGauge 4s ease-in-out infinite}
@keyframes slFunGauge{0%,100%{stroke-dashoffset:48}50%{stroke-dashoffset:30}}
.sl-fun-note{margin:16px 0 0;font-size:12px;color:var(--h-6f7d99)}
.sl-still .sl-fun *{animation:none!important}
@media(prefers-reduced-motion:reduce){.sl-fun *{animation:none!important}}
@media(max-width:960px){.sl-fun-grid{grid-template-columns:minmax(0,1fr)}.sl-fun-shot{max-height:340px}}
@media(max-width:640px){.sl-fun-head{flex-direction:column;align-items:flex-start}.sl-fun-list{grid-template-columns:minmax(0,1fr)}}

/* Na prática: a strip of small chat windows, each saying what the assistant did */
.sl-tst{background:var(--bg-soft);padding:clamp(72px,8vw,104px) 0;overflow-x:clip}
.sl-tst-head{display:flex;align-items:flex-end;justify-content:space-between;gap:28px;margin-bottom:36px}
.sl-tst-head .sl-h2,.sl-tst-head .sl-sub{text-align:left;margin-left:0}
.sl-tst-rules{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px;flex-shrink:0}
.sl-tst-rules li{display:flex;align-items:center;gap:8px;font-size:14px;color:var(--navy)}
.sl-tst-rules svg{color:var(--brand);flex-shrink:0}
.sl-tst-marq{width:100%;overflow:hidden;outline-offset:-2px;-webkit-mask-image:linear-gradient(90deg,transparent,var(--h-000) 5%,var(--h-000) 95%,transparent);mask-image:linear-gradient(90deg,transparent,var(--h-000) 5%,var(--h-000) 95%,transparent)}
.sl-tst-track{display:flex;gap:18px;width:max-content;padding:6px 0 10px;animation:sl-marq 90s linear infinite}
.sl-tst-copy{display:contents}
.sl-tst-marq:hover .sl-tst-track,.sl-tst-marq:focus-within .sl-tst-track{animation-play-state:paused}
.sl-tc{flex:0 0 340px;width:340px;display:flex;flex-direction:column;margin:0;background:var(--h-fff);border:1px solid var(--border);border-radius:20px;overflow:hidden;box-shadow:0 1px 2px rgba(15,29,51,.04),0 12px 32px -18px rgba(15,29,51,.25);transition:border-color .25s,transform .25s}
.sl-tc:hover{border-color:var(--border-2);transform:translateY(-3px)}
.sl-tc-h{display:flex;align-items:center;gap:12px;padding:14px 16px;border-bottom:1px solid var(--border)}
.sl-tc-av{position:relative;width:34px;height:34px;border-radius:50%;background:linear-gradient(135deg,var(--h-2f6bff),var(--h-22c55e));flex-shrink:0}
.sl-tc-av::after{content:"";position:absolute;right:-1px;bottom:-1px;width:10px;height:10px;border-radius:50%;background:var(--h-22c55e);border:2px solid var(--h-fff)}
.sl-tc-h b{display:block;font:600 14.5px var(--display);color:var(--ink)}
.sl-tc-h small{font-size:11.5px;color:var(--muted)}
.sl-tc-b{flex:1;display:flex;flex-direction:column;gap:8px;padding:16px;background:var(--bg-softer)}
.sl-tc-b p{margin:0;max-width:88%;padding:9px 12px;border-radius:14px;font-size:14px;line-height:1.5}
.sl-tc-b p.a{align-self:flex-end;background:var(--h-2f6bff);color:var(--h-fff);border-bottom-right-radius:4px}
.sl-tc-b p.z{align-self:flex-start;background:var(--h-fff);color:var(--navy);border:1px solid var(--border);border-bottom-left-radius:4px}
.sl-tc-f{display:flex;align-items:center;gap:8px;margin:0;padding:12px 16px;border-top:1px solid var(--border);font-size:13px;font-weight:500;color:var(--ink)}
.sl-tc-f svg{color:var(--h-22c55e);flex-shrink:0}
.sl-night main.sl .sl-tc-b p.z{background:rgba(255,255,255,.06)}
.sl-night main.sl .sl-tc-av::after{border-color:var(--h-0b1222)}
@media(max-width:760px){.sl-tst-head{flex-direction:column;align-items:flex-start}.sl-tc{flex-basis:290px;width:290px}}
/* the real logos of the platforms the system connects to (sections/Integrations.js): logo and name, in each brand's color */
.sl-brands{list-style:none;margin:0 0 24px;padding:0;display:flex;flex-wrap:wrap;gap:8px}
.sl-brand{display:inline-flex;align-items:center;gap:8px;min-height:34px;padding:0 12px 0 10px;border-radius:999px;border:1px solid var(--border);background:var(--bg-softer);font:600 13.5px/1 var(--body);color:var(--ink);white-space:nowrap}
.sl-brand svg{flex:none;display:block}
.sl-tp-hero .sl-brands{justify-content:center;margin:0 0 24px}
/* the other screens of a subject */
.sl-tp-shots{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:clamp(20px,3vw,36px);margin:40px auto 0}
.sl-tp-shots.n3{grid-template-columns:repeat(3,minmax(0,1fr))}
.sl-tp-shots.n1{grid-template-columns:minmax(0,1fr);max-width:1040px}
.sl-tp-shots figure{margin:0;min-width:0}
.sl-tp-win{border-radius:16px;overflow:hidden;background:var(--h-fff);border:1px solid var(--h-d6e0ee);box-shadow:0 30px 70px -36px rgba(6,26,48,.55)}
.sl-tp-win .sl-tp-bar{height:30px;padding:0 14px}
.sl-tp-win .sl-tp-bar i{width:9px;height:9px}
.sl-tp-win img{display:block;width:100%;height:auto;aspect-ratio:16/10;object-fit:cover;object-position:top left}
.sl-tp-shots figcaption{margin-top:14px;font:600 15.5px/1.4 var(--display);letter-spacing:-.01em;color:var(--ink);text-align:center}
.sl-night main.sl .sl-tp-win{border-color:rgba(255,255,255,.14);box-shadow:0 30px 70px -30px rgba(0,0,0,.7)}
@media(max-width:900px){.sl-tp-shots.n3{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:760px){.sl-tp-shots,.sl-tp-shots.n3{grid-template-columns:minmax(0,1fr)}}
/* what the setup covers (plans page) */
.sl-tp-setup{margin:0;padding:0 0 0 22px;display:grid;gap:12px;font-size:16px;line-height:1.55;color:var(--text)}
.sl-tp-setup li::marker{color:var(--brand);font-weight:700}
`;

export default css;
