// The look of /site. Brand colours of the product (teal on deep blue-green), the Geist type of the site shell, and the motion of the page:
// words that rise, endless strips, a glow that runs around borders, bars that fill, small scenes in a loop. `.sl-still` (reduced motion) and
// `.sl-loop:not(.on)` (off screen) stop every animation.

const css = `
@property --ang{syntax:"<angle>";inherits:false;initial-value:0deg}
:root{--t:#14b8a6;--t2:#0f9d92;--t3:#5eead4;--ink:#06202b;--ink2:#0b3340;--deep:#04141b}
.sl{overflow-x:clip}
.sl h1,.sl h2,.sl h3{font-family:"Geist","Raleway",system-ui,sans-serif}
.sl-rv{opacity:0;transform:translateY(28px);transition:opacity .7s cubic-bezier(.2,.7,.2,1),transform .7s cubic-bezier(.2,.7,.2,1)}
.sl-rv.in{opacity:1;transform:none}
.sl-loop:not(.on) *,.sl-loop:not(.on) *::before,.sl-loop:not(.on) *::after{animation-play-state:paused!important}
.sl-still *,.sl-still *::before,.sl-still *::after{animation:none!important;transition:none!important}
.sl-still .sl-rv,.sl-still .sl-word{opacity:1;transform:none}
@media(prefers-reduced-motion:reduce){.sl-rv,.sl-word{opacity:1;transform:none;transition:none}.sl *{animation:none!important}}
@keyframes sl-rise{from{opacity:0;transform:translateY(.55em)}to{opacity:1;transform:none}}
@keyframes sl-pop{from{opacity:0;transform:translateY(10px) scale(.97)}to{opacity:1;transform:none}}
@keyframes sl-spin{to{--ang:360deg}}
@keyframes sl-shine{0%,58%{transform:translateX(-160%) skewX(-18deg)}100%{transform:translateX(420%) skewX(-18deg)}}
@keyframes sl-fillx{from{width:0}to{width:100%}}
@keyframes sl-blink{0%,80%,100%{opacity:.25;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}
@keyframes sl-pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.4;transform:scale(.8)}}
@keyframes sl-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-12px)}}
@keyframes sl-marq{to{transform:translateX(-50%)}}
@keyframes sl-drift{from{transform:translate3d(-2%,0,0) rotate(-1.2deg)}to{transform:translate3d(3%,-2%,0) rotate(1.4deg)}}
.sl-word{display:inline-block;opacity:0;animation:sl-rise .7s cubic-bezier(.2,.7,.2,1) both}
.sl-word.hl{color:#6ee7d3}

/* buttons */
.sl-shine{position:relative;overflow:hidden;isolation:isolate}
.sl-shine::after{content:"";position:absolute;top:-10%;bottom:-10%;left:0;width:34%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.5),transparent);transform:translateX(-160%) skewX(-18deg);animation:sl-shine 4.2s ease-in-out infinite;pointer-events:none;z-index:-1}
.sl-cta{display:flex;gap:14px;flex-wrap:wrap;margin-top:34px}
.sl-cta .st-btn{padding:16px 30px;font-size:17px;border-radius:14px}
.sl-ghost{background:rgba(255,255,255,.06);border:1.5px solid rgba(255,255,255,.8);color:#fff!important;transition:background .2s,transform .2s}
.sl-ghost:hover{background:rgba(255,255,255,.14);transform:translateY(-2px)}

/* hero */
.sl-hero{position:relative;overflow:hidden;background:var(--deep);color:#fff;padding:150px 24px 110px}
.sl-hero::before{content:"";position:absolute;inset:0;background:radial-gradient(55% 55% at 80% 45%,rgba(20,184,166,.42),transparent 70%),radial-gradient(45% 45% at 12% 6%,rgba(15,157,146,.22),transparent 70%),linear-gradient(90deg,rgba(4,20,27,.94),rgba(4,20,27,.55) 50%,rgba(4,20,27,.2))}
.sl-fibres{position:absolute;inset:-10% -10% 0 -10%;opacity:.8;animation:sl-drift 26s ease-in-out infinite alternate;pointer-events:none}
.sl-hero-in{position:relative;z-index:2;max-width:1180px;margin:0 auto;display:grid;grid-template-columns:1.08fr .92fr;gap:56px;align-items:center}
.sl-pill{display:inline-flex;align-items:center;gap:9px;padding:7px 14px;border-radius:99px;border:1px solid rgba(94,234,212,.35);background:rgba(20,184,166,.1);font-size:13.5px;font-weight:600;color:#b9f5ea}
.sl-pill i{width:8px;height:8px;border-radius:50%;background:var(--t3);animation:sl-pulse 1.8s ease-in-out infinite}
.sl-h1{font-size:clamp(36px,5vw,64px);line-height:1.04;letter-spacing:-.038em;font-weight:700;margin:20px 0 0}
.sl-lead{font-size:clamp(17px,1.6vw,19px);line-height:1.6;color:rgba(255,255,255,.8);max-width:600px;margin:22px 0 0}
.sl-trust{display:flex;gap:10px 22px;flex-wrap:wrap;margin-top:22px;font-size:14px;color:rgba(255,255,255,.7)}
.sl-trust span::before{content:"✓";margin-right:7px;color:var(--t3);font-weight:700}
.sl-mach-wrap{perspective:1200px;animation:sl-float 7s ease-in-out infinite}
.sl-mach{--rx:0deg;--ry:0deg;transform:rotateX(var(--rx)) rotateY(var(--ry));transition:transform .25s ease-out;transform-style:preserve-3d;border-radius:26px;padding:18px;background:linear-gradient(160deg,rgba(255,255,255,.12),rgba(255,255,255,.04));border:1px solid rgba(255,255,255,.18);box-shadow:0 40px 90px -40px rgba(0,0,0,.8),0 0 0 1px rgba(94,234,212,.08),0 0 80px -30px rgba(20,184,166,.6);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}
.sl-mach-top{display:flex;align-items:center;gap:10px;font-size:14px;padding:2px 4px 14px}
.sl-mach-top .sl-live{margin-left:auto;font-size:12px}
.sl-mach-dots{display:flex;gap:6px}.sl-mach-dots i{width:10px;height:10px;border-radius:50%;background:rgba(255,255,255,.22)}
.sl-mach-steps{list-style:none;margin:0 0 14px;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.sl-mach-steps li{display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:600;color:rgba(255,255,255,.55);padding:9px 10px;border-radius:12px;border:1px solid rgba(255,255,255,.1);transition:color .3s,background .3s,border-color .3s;min-width:0}
.sl-mach-steps em{width:22px;height:22px;border-radius:7px;display:grid;place-items:center;font-style:normal;font-size:11.5px;background:rgba(255,255,255,.1);flex:none;transition:background .3s,color .3s}
.sl-mach-steps li.on{color:#fff;background:rgba(20,184,166,.18);border-color:rgba(94,234,212,.55)}
.sl-mach-steps li.on em,.sl-mach-steps li.done em{background:var(--t);color:#04201c}
.sl-mach-steps li.done{color:rgba(255,255,255,.8)}
.sl-mach-chat{display:flex;flex-direction:column;gap:9px;min-height:280px;padding:16px;border-radius:18px;background:rgba(4,20,27,.55);border:1px solid rgba(255,255,255,.08)}
.sl-mm{max-width:84%;padding:10px 13px;border-radius:15px;font-size:14px;line-height:1.42;animation:sl-pop .38s cubic-bezier(.2,.7,.2,1) both}
.sl-mm.r{align-self:flex-end;background:var(--t);color:#04201c;border-bottom-right-radius:4px}
.sl-mm.l{align-self:flex-start;background:#fff;color:#0f1d33;border-bottom-left-radius:4px}
.sl-mm.hand{align-self:stretch;max-width:none;display:flex;align-items:center;gap:10px;background:rgba(94,234,212,.12);border:1px dashed rgba(94,234,212,.6);color:#d7fbf4;font-weight:600}
.typing{display:inline-flex;gap:5px;align-items:center}
.typing i{width:7px;height:7px;border-radius:50%;background:#7c8ca0;animation:sl-blink 1s ease-in-out infinite}
.typing i:nth-child(2){animation-delay:.15s}.typing i:nth-child(3){animation-delay:.3s}
.sl-av{width:26px;height:26px;border-radius:50%;flex:none;background:radial-gradient(circle at 50% 38%,#d7fbf4 0 28%,transparent 30%),radial-gradient(circle at 50% 110%,#d7fbf4 0 45%,transparent 47%),#0f9d92}
.sl-marq{position:relative;z-index:2;overflow:hidden;-webkit-mask-image:linear-gradient(90deg,transparent,#000 10%,#000 90%,transparent);mask-image:linear-gradient(90deg,transparent,#000 10%,#000 90%,transparent)}
.sl-track{display:flex;align-items:center;gap:56px;width:max-content;animation:sl-marq 34s linear infinite}
.sl-chip{display:inline-flex;align-items:center;gap:10px;font-size:19px;font-weight:600;white-space:nowrap}
.sl-marq-hero{max-width:1180px;margin:72px auto 0;color:rgba(255,255,255,.9)}
.sl-marq-hero .sl-chip svg{filter:brightness(0) invert(1);opacity:.9}
@media(max-width:980px){.sl-hero{padding:128px 20px 96px}.sl-hero-in{grid-template-columns:1fr;gap:44px}.sl-mach-wrap{max-width:560px;width:100%;margin:0 auto}}
@media(max-width:520px){.sl-mach-steps{grid-template-columns:1fr}.sl-mach-steps li{padding:7px 10px}.sl-mach-chat{min-height:300px}.sl-cta .st-btn{width:100%}}

/* sections */
.sl-sec{padding:104px 24px;position:relative}
.sl-cut{margin-top:-44px;border-radius:44px 44px 0 0;background:#fff;z-index:3}
.sl-wrap{max-width:1180px;margin:0 auto;position:relative}
.sl-eb{font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--t2)}
.sl-h2{font-size:clamp(30px,4.2vw,52px);line-height:1.06;letter-spacing:-.03em;font-weight:700;margin:12px 0 0;max-width:820px}
.sl-sub{font-size:18px;color:#4a5b70;line-height:1.6;margin:16px 0 0;max-width:660px}
.sl-center{text-align:center}.sl-center .sl-h2,.sl-center .sl-sub{margin-left:auto;margin-right:auto}
@media(max-width:640px){.sl-sec{padding:76px 20px}.sl-cut{margin-top:-32px;border-radius:30px 30px 0 0}}

/* for who: scenes in a loop */
.sl-for{display:grid;grid-template-columns:repeat(3,1fr);gap:22px;margin-top:52px}
@media(max-width:940px){.sl-for{grid-template-columns:1fr;max-width:560px;margin-left:auto;margin-right:auto}}
.sl-for-c{border:1px solid #e4e9f0;border-radius:24px;padding:22px;background:#fff;transition:transform .3s,box-shadow .3s}
.sl-for-c:hover{transform:translateY(-4px);box-shadow:0 26px 50px -32px rgba(6,32,43,.45)}
.sl-for-c h3{font-size:21px;line-height:1.25;margin:20px 0 0;letter-spacing:-.01em}
.sl-for-c p{font-size:15.5px;line-height:1.6;color:#4a5b70;margin:10px 0 0}
.sl-scene{position:relative;height:200px;border-radius:18px;overflow:hidden;background:linear-gradient(160deg,#06202b,#0b3340);padding:18px;display:flex;flex-direction:column;gap:10px;justify-content:flex-end}
.sl-wait{position:absolute;top:14px;right:14px;font-size:12px;font-weight:700;letter-spacing:.03em;padding:5px 10px;border-radius:99px;background:rgba(248,113,113,.16);color:#fca5a5;border:1px solid rgba(248,113,113,.4);animation:sl-pulse 2s ease-in-out infinite}
.sl-clock{position:absolute;top:14px;left:16px;width:34px;height:34px;border-radius:50%;border:2px solid rgba(255,255,255,.35)}
.sl-clock::before,.sl-clock i{content:"";position:absolute;left:50%;bottom:50%;width:2px;background:#d7fbf4;transform-origin:bottom center;border-radius:2px}
.sl-clock::before{height:9px;transform:translateX(-50%) rotate(40deg)}
.sl-clock i{height:13px;animation:sl-hand 4s linear infinite}
@keyframes sl-hand{from{transform:translateX(-50%) rotate(0)}to{transform:translateX(-50%) rotate(360deg)}}
.sl-nb{align-self:flex-start;max-width:86%;background:#fff;color:#0f1d33;font-size:13px;line-height:1.4;padding:9px 12px;border-radius:14px;border-bottom-left-radius:4px;animation:sl-nb 7s ease-in-out infinite both}
.sl-nb small{display:block;margin-top:3px;font-size:11px;color:#7c8ca0}
.sl-nb2{animation-delay:1.4s}
@keyframes sl-nb{0%,6%{opacity:0;transform:translateY(12px)}14%,86%{opacity:1;transform:none}96%,100%{opacity:0}}
.sl-sheet{justify-content:center;gap:9px}
.sl-row{display:flex;align-items:center;gap:10px;padding:7px 10px;border-radius:9px;background:rgba(255,255,255,.06)}
.sl-row i{width:16px;height:16px;border-radius:5px;background:rgba(255,255,255,.18);flex:none}
.sl-row b{display:block;height:8px;border-radius:99px;background:rgba(255,255,255,.28)}
.sl-row.r1,.sl-row.r3{animation:sl-dup 5s ease-in-out infinite}
.sl-row.r3{animation-delay:.2s}
.sl-row.r4{animation:sl-gone 5s ease-in-out infinite}
@keyframes sl-dup{0%,30%,100%{background:rgba(255,255,255,.06)}40%,80%{background:rgba(251,191,36,.22)}}
@keyframes sl-gone{0%,45%{opacity:1;transform:none}60%,85%{opacity:0;transform:translateX(30%)}100%{opacity:1;transform:none}}
.sl-tag-dup,.sl-tag-lost{position:absolute;font-size:11.5px;font-weight:700;padding:4px 9px;border-radius:99px;opacity:0}
.sl-tag-dup{top:12px;right:12px;background:rgba(251,191,36,.18);color:#fcd34d;animation:sl-tagin 5s ease-in-out infinite}
.sl-tag-lost{bottom:12px;right:12px;background:rgba(248,113,113,.16);color:#fca5a5;animation:sl-tagin 5s ease-in-out .9s infinite}
@keyframes sl-tagin{0%,35%,100%{opacity:0}45%,80%{opacity:1}}
.sl-queue{justify-content:flex-start;padding-top:52px;gap:8px}
.sl-qi{display:flex;align-items:center;gap:9px;font-size:13px;color:#d7fbf4;padding:8px 11px;border-radius:12px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.1);animation:sl-qin 6s ease-in-out infinite both}
.sl-qi .sl-av{width:20px;height:20px}
.sl-qi.q1{animation-delay:.6s}.sl-qi.q2{animation-delay:1.2s}.sl-qi.q3{animation-delay:1.8s}
@keyframes sl-qin{0%,4%{opacity:0;transform:translateY(-14px)}12%,88%{opacity:1;transform:none}96%,100%{opacity:0}}

/* modules: glow around the border */
.sl-mods-sec{background:linear-gradient(180deg,#fff,#f3faf9)}
.sl-mods{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin-top:52px}
.sl-mods-3{margin-top:40px}
@media(max-width:940px){.sl-mods{grid-template-columns:repeat(2,1fr)}}
@media(max-width:600px){.sl-mods{grid-template-columns:1fr}}
.sl-mod{position:relative;border-radius:22px;padding:28px;background:#fff;border:1px solid #e4e9f0;overflow:hidden;transition:transform .34s cubic-bezier(.2,.7,.2,1),box-shadow .34s}
.sl-mod:hover{transform:translateY(-5px);box-shadow:0 28px 56px -34px rgba(6,32,43,.5)}
.sl-mod::before{content:"";position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .3s;background:radial-gradient(380px circle at var(--mx,50%) var(--my,0%),rgba(20,184,166,.12),transparent 60%)}
.sl-mod:hover::before{opacity:1}
.sl-glow::after{content:"";position:absolute;inset:0;border-radius:inherit;padding:1.5px;pointer-events:none;background:conic-gradient(from var(--ang),transparent 0deg,var(--t) 60deg,#a7f0e2 95deg,transparent 150deg,transparent 360deg);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;opacity:0;transition:opacity .4s}
.sl-glow:hover::after,.sl-glow:focus-within::after{opacity:1;animation:sl-spin 3.2s linear infinite}
.sl-mod-n{position:absolute;top:22px;right:24px;font:700 13px "Geist",sans-serif;color:#b6c4cf;letter-spacing:.06em}
.sl-mod-i{width:52px;height:52px;border-radius:15px;display:grid;place-items:center;background:linear-gradient(140deg,#e6f7f5,#c9efe9);color:#0b6f67;transition:transform .34s}
.sl-mod:hover .sl-mod-i{transform:rotate(-6deg) scale(1.06)}
.sl-mod h3{font-size:21px;margin:20px 0 0;letter-spacing:-.01em}
.sl-mod p{font-size:15.5px;line-height:1.6;color:#4a5b70;margin:9px 0 0}
.sl-legal{margin-top:24px;font-size:15px}
.sl-legal a{color:#0b6f67;font-weight:600}

/* how: steps with a bar */
.sl-how{display:grid;grid-template-columns:1fr 1fr;gap:48px;align-items:center;margin-top:48px}
@media(max-width:900px){.sl-how{grid-template-columns:1fr}.sl-how-l{order:-1}}
.sl-steps{display:flex;flex-direction:column;gap:10px}
.sl-step{all:unset;box-sizing:border-box;cursor:pointer;display:grid;gap:4px;padding:18px 20px 16px;border-radius:18px;border:1px solid transparent;transition:background .3s,border-color .3s,box-shadow .3s}
.sl-step:focus-visible{outline:2px solid var(--t2);outline-offset:2px}
.sl-step-k{font-size:12.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#8aa0ae;transition:color .3s}
.sl-step-t{font:700 22px/1.2 "Geist",sans-serif;letter-spacing:-.01em;color:#5d6f80;transition:color .3s}
.sl-step-d{font-size:15.5px;line-height:1.6;color:#4a5b70;max-height:0;opacity:0;overflow:hidden;transition:max-height .45s ease,opacity .45s ease}
.sl-step-bar{display:block;height:3px;border-radius:3px;background:#e2ecea;margin-top:8px;overflow:hidden}
.sl-step-bar i{display:block;height:100%;width:0;border-radius:3px;background:linear-gradient(90deg,var(--t2),var(--t3))}
.sl-step.on{background:#fff;border-color:#d4ece8;box-shadow:0 22px 46px -34px rgba(6,32,43,.5)}
.sl-step.on .sl-step-k{color:var(--t2)}
.sl-step.on .sl-step-t{color:#0f1d33}
.sl-step.on .sl-step-d{max-height:140px;opacity:1}
.sl-step.on .sl-step-bar i{animation:sl-fillx linear both}
.sl-step.done .sl-step-bar i{width:100%}
.sl-still .sl-step.on .sl-step-bar i{width:100%}
.sl-vis{position:relative;height:420px;border-radius:24px;background:linear-gradient(160deg,#eefaf8,#fff);border:1px solid #dcefec;overflow:hidden}
.sl-v{position:absolute;inset:0;padding:30px;opacity:0;transform:translateY(12px);transition:opacity .5s,transform .5s;display:flex;flex-direction:column;gap:12px}
.sl-v.on{opacity:1;transform:none}
.sl-big{font-family:"Geist",sans-serif;font-size:48px;font-weight:700;line-height:1;color:var(--t2)}
.sl-conn{display:grid;grid-template-columns:repeat(2,1fr);gap:12px;margin-top:6px}
@media(max-width:480px){.sl-conn{grid-template-columns:1fr}.sl-vis{height:440px}.sl-v{padding:22px}}
.sl-cn{display:flex;align-items:center;gap:10px;background:#fff;border:1px solid #e1ece9;border-radius:14px;padding:12px 14px;font-weight:600;font-size:14px;min-width:0}
.sl-cn small{margin-left:auto;font-weight:600;color:#15935f;font-size:12px;animation:sl-pulse 2.4s ease-in-out infinite}
@keyframes sl-in{0%{opacity:0;transform:translateY(14px)}12%,100%{opacity:1;transform:none}}
@keyframes sl-fill{0%{width:8%}55%,100%{width:var(--w,70%)}}
.sl-msgs{display:flex;flex-direction:column;gap:9px;padding:14px}
.sl-m{max-width:84%;padding:9px 12px;border-radius:14px;font-size:13.5px;line-height:1.4;animation:sl-in 9s ease-in-out infinite}
.sl-m.l{background:#fff;color:#0f1d33;border-bottom-left-radius:4px;align-self:flex-start}
.sl-m.r{background:var(--t);color:#04201c;border-bottom-right-radius:4px;align-self:flex-end}
.sl-bars{display:flex;flex-direction:column;gap:12px;padding:6px 2px}
.sl-bar{display:grid;grid-template-columns:minmax(0,118px) 1fr 38px;align-items:center;gap:10px;font-size:13px;color:#33465b}
.sl-bar i{display:block;height:10px;border-radius:99px;background:#e7f4f2;overflow:hidden}
.sl-bar i b{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--t2),var(--t3));animation:sl-fill 5s ease-in-out infinite;width:var(--w)}
.sl-bar span:last-child{text-align:right;font-weight:700;color:var(--ink);font-variant-numeric:tabular-nums}
.sl-live{display:inline-flex;align-items:center;gap:8px;color:var(--t3);font-size:13px;font-weight:600}
.sl-live i{width:9px;height:9px;border-radius:50%;background:var(--t3);animation:sl-pulse 1.8s ease-in-out infinite}
.sl-v .sl-live{color:var(--t2)}.sl-v .sl-live i{background:var(--t2)}

/* gallery */
.sl-gal-sec{background:var(--deep);color:#fff;overflow:hidden}
.sl-gal-sec::before{content:"";position:absolute;inset:0;background:radial-gradient(50% 50% at 50% 70%,rgba(20,184,166,.28),transparent 70%);pointer-events:none}
.sl-gal-sec .sl-eb{color:var(--t3)}
.sl-tabs{display:flex;gap:8px;justify-content:center;margin:36px auto 0;max-width:100%;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding:2px}
.sl-tabs::-webkit-scrollbar{display:none}
.sl-tab{all:unset;box-sizing:border-box;cursor:pointer;flex:none;scroll-snap-align:center;position:relative;padding:11px 18px 13px;border-radius:12px;font-size:15px;font-weight:600;color:rgba(255,255,255,.62);transition:color .25s,background .25s}
.sl-tab:hover{color:#fff}
.sl-tab:focus-visible{outline:2px solid var(--t3)}
.sl-tab.on{color:#fff;background:rgba(255,255,255,.08)}
.sl-tab-bar{position:absolute;left:14px;right:14px;bottom:5px;height:2px;border-radius:2px;background:rgba(255,255,255,.1);overflow:hidden}
.sl-tab-bar i{display:block;height:100%;width:0;background:var(--t3);animation:sl-fillx linear both}
.sl-gal{position:relative;max-width:1000px;margin:26px auto 0;perspective:1600px}
.sl-gal-frame{--rx:0deg;--ry:0deg;transform:rotateX(var(--rx)) rotateY(var(--ry));transition:transform .3s ease-out;border-radius:20px;overflow:hidden;background:#0b2530;border:1px solid rgba(255,255,255,.14);box-shadow:0 50px 100px -50px rgba(0,0,0,.9),0 0 90px -40px rgba(20,184,166,.7)}
.sl-gal-bar{display:flex;align-items:center;gap:7px;padding:11px 14px;border-bottom:1px solid rgba(255,255,255,.08);font-size:12.5px;color:rgba(255,255,255,.6)}
.sl-gal-bar i{width:9px;height:9px;border-radius:50%;background:rgba(255,255,255,.2)}
.sl-gal-bar span{margin-left:8px}
.sl-gal-imgs{position:relative;aspect-ratio:16/10;background:#fff}
.sl-gal-imgs img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:top left;opacity:0;transform:scale(1.03);transition:opacity .6s ease,transform 1.2s ease}
.sl-gal-imgs img.on{opacity:1;transform:none}
.sl-gal-cap{text-align:center;color:rgba(255,255,255,.75);font-size:16px;margin:20px auto 0;max-width:620px;min-height:3em}
@media(max-width:700px){.sl-tabs{justify-content:flex-start}.sl-gal-imgs{aspect-ratio:4/3}}

/* stats */
.sl-stats{background:var(--ink);color:#fff;padding:84px 24px}
.sl-stats-g{max-width:1100px;margin:0 auto;display:grid;grid-template-columns:repeat(4,1fr);gap:32px;text-align:center}
@media(max-width:760px){.sl-stats-g{grid-template-columns:repeat(2,1fr)}}
.sl-num{font-family:"Geist",sans-serif;font-size:clamp(38px,5vw,56px);font-weight:700;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.sl-nl{font-size:15px;color:#9fb7c2;margin-top:6px}

/* practice: carousel */
.sl-car{background:linear-gradient(135deg,#e6f7f5,#d3f0ed 50%,#c3ebe7);padding:104px 24px;position:relative;overflow:hidden}
.sl-ctr{display:flex;gap:18px;overflow-x:auto;scroll-snap-type:x mandatory;scroll-behavior:smooth;padding:26px 4px 30px;scrollbar-width:none}
.sl-ctr::-webkit-scrollbar{display:none}
.sl-cc{flex:0 0 min(420px,86vw);scroll-snap-align:center;background:#fff;border-radius:24px;padding:28px;box-shadow:0 22px 44px -30px rgba(6,32,43,.45);display:flex;flex-direction:column;gap:12px;transition:transform .3s}
.sl-cc:hover{transform:translateY(-4px)}
.sl-cc .tag{font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--t2)}
.sl-cc .b{font-size:14.5px;line-height:1.45;padding:10px 13px;border-radius:14px;max-width:88%}
.sl-cc .a{background:#f1f5f9;color:#0f1d33;align-self:flex-start;border-bottom-left-radius:4px}
.sl-cc .z{background:var(--t);color:#04201c;align-self:flex-end;border-bottom-right-radius:4px}
.sl-cc .typing{display:none}
.sl-cc.on .typing{display:inline-flex;animation:sl-typing-out 1.2s ease both}
.sl-cc.on .typing i{background:#04201c}
.sl-cc.on .z:not(.typing){animation:sl-pop .4s 1.2s cubic-bezier(.2,.7,.2,1) both}
@keyframes sl-typing-out{0%,82%{opacity:1;max-height:40px}100%{opacity:0;max-height:0;padding-top:0;padding-bottom:0;margin-bottom:-12px}}
.sl-ar{position:absolute;top:52%;width:48px;height:48px;border-radius:50%;background:#fff;border:0;box-shadow:0 10px 26px rgba(6,32,43,.2);cursor:pointer;font-size:22px;color:var(--ink);display:grid;place-items:center;z-index:3;transition:transform .2s}
.sl-ar:hover{transform:scale(1.08)}
@media(max-width:640px){.sl-ar{display:none}}
.sl-dotsr{display:flex;justify-content:center;gap:8px;margin-top:4px}
.sl-dt{width:9px;height:9px;border-radius:99px;border:0;background:#a9d6d1;cursor:pointer;padding:0;transition:width .2s,background .2s}
.sl-dt.on{width:24px;background:var(--t2)}

/* hiring: light running around the border */
.sl-price{background:linear-gradient(160deg,var(--ink),var(--ink2));color:#fff;border-radius:28px;padding:56px 40px;display:grid;grid-template-columns:1.1fr .9fr;gap:40px;align-items:center;position:relative;overflow:hidden;isolation:isolate}
@media(max-width:860px){.sl-price{grid-template-columns:1fr;padding:40px 24px}}
.sl-price::before{content:"";position:absolute;width:420px;height:420px;right:-120px;top:-160px;border-radius:50%;background:radial-gradient(circle,rgba(20,184,166,.5),transparent 70%);z-index:-1}
.sl-run::after{content:"";position:absolute;inset:0;border-radius:inherit;padding:2px;pointer-events:none;background:conic-gradient(from var(--ang),transparent 0deg,transparent 250deg,#5eead4 320deg,#fff 340deg,transparent 360deg);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude;animation:sl-spin 4.5s linear infinite;animation-play-state:paused}
.sl-run.on::after{animation-play-state:running}
.sl-price ul{list-style:none;margin:20px 0 0;padding:0;display:grid;gap:10px;position:relative}
.sl-price li{display:flex;gap:10px;font-size:16px;color:#d4ebe8}
.sl-price li::before{content:"✓";color:var(--t3);font-weight:700}
.sl-pbox{position:relative;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.18);border-radius:22px;padding:30px;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
.sl-pbox-t{font:700 20px "Geist",sans-serif}
.sl-pbox p{color:#b9d6d2;font-size:15.5px;line-height:1.6;margin:10px 0 22px}

/* faq */
.sl-faq{max-width:760px;margin:44px auto 0;display:flex;flex-direction:column;gap:12px}
.sl-q{background:#fff;border:1px solid #e4e9f0;border-radius:16px;overflow:hidden;transition:border-color .2s,box-shadow .2s}
.sl-q.open{border-color:#a8dcd6;box-shadow:0 14px 30px -24px rgba(15,157,146,.6)}
.sl-q button{all:unset;box-sizing:border-box;width:100%;display:flex;justify-content:space-between;align-items:center;gap:16px;padding:20px 24px;cursor:pointer;font-weight:600;font-size:18px;font-family:"Geist",sans-serif}
.sl-q button:focus-visible{outline:2px solid var(--t2);outline-offset:-2px;border-radius:16px}
.sl-q .i{font-size:24px;color:var(--t2);font-weight:400;transition:transform .3s;line-height:1}
.sl-q.open .i{transform:rotate(45deg)}
.sl-qa{max-height:0;opacity:0;overflow:hidden;transition:max-height .4s ease,opacity .4s ease}
.sl-q.open .sl-qa{opacity:1}
.sl-qa p{margin:0;padding:0 24px 22px;font-size:16px;color:#4a5b70;line-height:1.65}

/* close */
.sl-close{padding-bottom:0;padding-left:0;padding-right:0}
.sl-close>.sl-wrap{padding:0 24px}
.sl-close-big{font:700 clamp(34px,5.6vw,76px)/1.02 "Geist",sans-serif;letter-spacing:-.04em;margin:0;max-width:980px;color:var(--ink)}
.sl-close-big span{color:var(--t2)}
.sl-marq-words{margin:56px 0;padding:18px 0;border-top:1px solid #e4e9f0;border-bottom:1px solid #e4e9f0;color:#5d6f80}
.sl-marq-words .sl-track{gap:34px;animation-duration:28s}
.sl-marq-words .sl-chip{font:600 clamp(20px,2.4vw,28px) "Geist",sans-serif;letter-spacing:-.01em;gap:34px}
.sl-marq-words em{width:9px;height:9px;border-radius:50%;background:var(--t)}
.sl-end{background:linear-gradient(135deg,#0f9d92,#5eead4);border-radius:28px;padding:56px 40px;text-align:center;box-shadow:0 30px 70px -30px rgba(15,157,146,.7);position:relative;z-index:2;margin-bottom:-90px}
.sl-end h2{margin:0;font-size:clamp(28px,4vw,42px);letter-spacing:-.025em;color:#fff}
.sl-end p{margin:14px auto 28px;max-width:560px;color:#e6fffb;font-size:18px}
.sl-end-cta{display:flex;gap:12px;justify-content:center;flex-wrap:wrap}
.sl-end .st-btn{padding:16px 30px;border-radius:14px;font-size:16px}
.sl-end .st-btn.sl-shine{background:#fff;color:#0b6f67!important}
.sl-end .st-btn.sl-shine:hover{background:#effffd}
.sl-end .sl-shine::after{background:linear-gradient(100deg,transparent,rgba(20,184,166,.35),transparent)}
@media(max-width:640px){.sl-end{padding:40px 22px}.sl-end .st-btn{width:100%}}
.sl-foot-gap{height:130px;background:#fff}
.sl-wa{position:fixed;right:20px;bottom:20px;width:58px;height:58px;border-radius:50%;background:#25d366;display:grid;place-items:center;box-shadow:0 14px 30px -10px rgba(37,211,102,.7);z-index:40;transition:transform .2s}
.sl-wa:hover{transform:scale(1.08)}
.sl-wa svg{filter:brightness(0) invert(1)}
/* Diferenciais: two strips crossing the edge of the opening, a seal that turns, the word struck out, then four rows in zigzag, each with a
   scene in a loop. The base style of each scene is its last frame (what reduced motion shows); the loops run on a 10 s cycle. */
@keyframes sl-rot{to{transform:rotate(360deg)}}
.sl-dif{padding-top:0}
.sl-ribbons{position:relative;height:150px;margin:-78px 0 40px;pointer-events:none;z-index:4}
.sl-ribbon{position:absolute;left:-8vw;right:-8vw;top:50%;padding:15px 0}
.sl-ribbon .sl-marq{-webkit-mask-image:none;mask-image:none}
.sl-ribbon .sl-track{gap:30px;animation-duration:32s}
.sl-ribbon .sl-chip{font:700 clamp(15px,1.7vw,21px) "Geist",sans-serif;text-transform:uppercase;letter-spacing:.05em;gap:30px}
.sl-ribbon em{display:inline-block;width:9px;height:9px;transform:rotate(45deg);background:currentColor;opacity:.75}
.sl-ribbon.front{transform:translateY(-50%) rotate(-3deg);background:linear-gradient(90deg,#0f9d92,#5eead4 55%,#14b8a6);color:#04141b;box-shadow:0 18px 40px -18px rgba(6,32,43,.55)}
.sl-ribbon.back{transform:translateY(-50%) rotate(3.4deg);background:#0b3340;color:#7ee8d8;filter:blur(1.2px);opacity:.92}
.sl-ribbon.back .sl-track{animation-direction:reverse;animation-duration:40s}
.sl-dif-head{display:grid;grid-template-columns:1fr auto;gap:40px;align-items:center}
.sl-strike{position:relative;color:#8a99ab;white-space:nowrap}
.sl-strike svg{position:absolute;left:-3%;width:106%;top:50%;height:.42em;transform:translateY(-35%);overflow:visible}
.sl-strike path{fill:none;stroke:#0f9d92;stroke-width:4;stroke-linecap:round;stroke-dasharray:230;stroke-dashoffset:230;transition:stroke-dashoffset 1s .55s cubic-bezier(.6,0,.2,1)}
.sl-dif-head.in .sl-strike path,.sl-still .sl-strike path{stroke-dashoffset:0}
.sl-seal{position:relative;width:168px;height:168px;flex:none}
.sl-seal>svg{width:100%;height:100%;animation:sl-rot 24s linear infinite}
.sl-seal text{font:700 11px "Geist",sans-serif;letter-spacing:.12em;fill:#0f9d92}
.sl-seal-in{position:absolute;inset:25%;border-radius:50%;background:var(--deep);color:#5eead4;display:grid;place-items:center;box-shadow:0 16px 34px -16px rgba(4,20,27,.8)}
.sl-dif-row{display:grid;grid-template-columns:1fr 1.06fr;gap:64px;align-items:center;margin-top:96px}
.sl-dif-row.rev .sl-dif-txt{order:2}
.sl-dif-n{display:inline-flex;align-items:center;gap:12px;font-size:14px;font-weight:700;letter-spacing:.1em;color:var(--t2)}
.sl-dif-n::after{content:"";width:40px;height:2px;background:currentColor;opacity:.5}
.sl-dif-txt h3{font-size:clamp(24px,2.6vw,34px);line-height:1.12;letter-spacing:-.025em;margin:14px 0 0}
.sl-dif-txt p{font-size:17px;line-height:1.65;color:#4a5b70;margin:14px 0 0}
.sl-dif-txt ul{list-style:none;padding:0;margin:22px 0 0;display:grid;gap:11px}
.sl-dif-txt li{position:relative;padding-left:32px;font-weight:500;line-height:1.45}
.sl-dif-txt li::before{content:"";position:absolute;left:0;top:0;width:21px;height:21px;border-radius:50%;background:#dcf7f3}
.sl-dif-txt li::after{content:"";position:absolute;left:8px;top:4px;width:5px;height:10px;border:solid var(--t2);border-width:0 2px 2px 0;transform:rotate(45deg)}
.sl-dsc{position:relative;border-radius:26px;background:linear-gradient(160deg,#effbf9,#eaf0f7);border:1px solid #e1e9f1;padding:32px;min-height:340px;overflow:hidden;isolation:isolate}
.sl-dsc::before{content:"";position:absolute;width:260px;height:260px;right:-80px;top:-90px;border-radius:50%;background:radial-gradient(circle,rgba(94,234,212,.45),transparent 70%);z-index:-1}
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
.sl-doc-logo{width:26px;height:26px;border-radius:8px;background:linear-gradient(135deg,#0f9d92,#5eead4)}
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
.sl-proj-h i.mn,.sl-col-bar i.mn{background:linear-gradient(#5eead4,#0f9d92)}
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
.sl-proj-f b{color:#0b6f67}
/* taxa */
.sl-bolix{position:relative;display:grid;grid-template-columns:auto 1fr;gap:16px;align-items:center;background:#fff;border-radius:16px;padding:16px 18px;box-shadow:0 22px 46px -28px rgba(6,32,43,.5)}
.sl-bolix b{font-size:16px}
.sl-qr{display:grid;grid-template-columns:repeat(5,1fr);gap:2px;width:64px;height:64px;padding:5px;border:1px solid #e1e8f0;border-radius:10px}
.sl-qr i.on{background:#06202b;border-radius:1px}
.sl-barcode{display:block;height:20px;margin-top:9px;max-width:150px;background:repeating-linear-gradient(90deg,#06202b 0 2px,transparent 2px 4px,#06202b 4px 5px,transparent 5px 8px,#06202b 8px 11px,transparent 11px 13px)}
.sl-paid{position:absolute;right:16px;bottom:14px;border:2px solid #16a34a;color:#16a34a;background:#fff;font-size:12px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;padding:3px 10px;border-radius:8px;transform:rotate(-8deg);animation:sl-stamp 10s infinite both}
@keyframes sl-stamp{0%,20%{opacity:0;transform:rotate(-8deg) scale(1.9)}26%,90%{opacity:1;transform:rotate(-8deg) scale(1)}96%,100%{opacity:0;transform:rotate(-8deg) scale(1)}}
.sl-split{position:relative;height:44px;margin:24px 25% 0;border:2px solid #c3d2e1;border-bottom:0;border-radius:14px 14px 0 0}
.sl-split::before{content:"";position:absolute;left:50%;top:-26px;width:2px;height:24px;margin-left:-1px;background:#c3d2e1}
.sl-flow{position:absolute;inset:-2px -2px 0}
.sl-flow i{position:absolute;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:var(--t);box-shadow:0 0 0 4px rgba(20,184,166,.2);opacity:0;animation:sl-flowa 10s infinite both}
.sl-flow.b i{background:#0b3340;box-shadow:0 0 0 4px rgba(11,51,64,.15);animation-name:sl-flowb}
@keyframes sl-flowa{0%,28%{left:50%;top:-24px;opacity:0}31%{left:50%;top:-24px;opacity:1}36%{left:50%;top:1px}44%{left:1px;top:1px}52%{left:1px;top:100%;opacity:1}56%,100%{left:1px;top:100%;opacity:0}}
@keyframes sl-flowb{0%,28%{left:50%;top:-24px;opacity:0}31%{left:50%;top:-24px;opacity:1}36%{left:50%;top:1px}44%{left:calc(100% - 1px);top:1px}52%{left:calc(100% - 1px);top:100%;opacity:1}56%,100%{left:calc(100% - 1px);top:100%;opacity:0}}
.sl-accts{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.sl-acct{background:#fff;border-radius:14px;padding:14px;font-size:13.5px;box-shadow:0 16px 34px -24px rgba(6,32,43,.5);min-width:0}
.sl-acct span{font-weight:700}
.sl-acct b{height:8px;border-radius:99px;background:#e6edf4;margin:10px 0 8px;overflow:hidden}
.sl-acct b i{display:block;height:100%;width:var(--w);border-radius:inherit;background:linear-gradient(90deg,#0f9d92,#5eead4);animation:sl-acc 10s infinite both}
.sl-acct.b b i{background:#0b3340}
@keyframes sl-acc{0%,50%{width:0}62%,90%{width:var(--w)}97%,100%{width:0}}
/* grade */
.sl-grade{display:flex;flex-direction:column;gap:10px;background:linear-gradient(160deg,#eef6f1,#e8f0f6)}
.sl-gm{max-width:84%;padding:10px 14px;border-radius:16px;font-size:14.5px;line-height:1.45;background:#fff;box-shadow:0 12px 26px -20px rgba(6,32,43,.5);overflow:hidden}
.sl-gm.r{align-self:flex-end;background:#d9f7e6;border-bottom-right-radius:4px;animation:sl-g1 10s infinite both}
.sl-gm.l{align-self:flex-start;border-bottom-left-radius:4px}
.sl-gm.typing{display:flex;gap:5px;max-height:0;padding-top:0;padding-bottom:0;margin-top:-10px;opacity:0;animation:sl-g2 10s infinite both}
.sl-gm.typing i{width:7px;height:7px;border-radius:50%;background:#8a99ab;animation:sl-blink 1.2s infinite}
.sl-gm.typing i:nth-child(2){animation-delay:.15s}.sl-gm.typing i:nth-child(3){animation-delay:.3s}
.sl-gm.file{display:flex;align-items:center;gap:12px;animation:sl-g3 10s infinite both}
.sl-gm.l:not(.typing):not(.file){animation:sl-g4 10s infinite both}
.sl-gchips{display:flex;flex-wrap:wrap;gap:8px;animation:sl-g5 10s infinite both}
.sl-gchips i{font-style:normal;font-size:12.5px;font-weight:600;padding:6px 12px;border-radius:99px;background:#fff;border:1px solid #c8ede6;color:#0b6f67}
@keyframes sl-g1{0%{opacity:0;transform:translateY(10px)}5%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
@keyframes sl-g2{0%,8%{opacity:0;max-height:0;padding-top:0;padding-bottom:0;margin-top:-10px}11%,26%{opacity:1;max-height:40px;padding-top:12px;padding-bottom:12px;margin-top:0}29%,100%{opacity:0;max-height:0;padding-top:0;padding-bottom:0;margin-top:-10px}}
@keyframes sl-g3{0%,28%{opacity:0;transform:translateY(10px)}33%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
@keyframes sl-g4{0%,42%{opacity:0;transform:translateY(10px)}47%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
@keyframes sl-g5{0%,56%{opacity:0;transform:translateY(10px)}62%,88%{opacity:1;transform:none}95%,100%{opacity:0}}
@media(max-width:860px){.sl-dif-head{grid-template-columns:1fr;gap:28px}.sl-seal{width:124px;height:124px}.sl-dif-row{grid-template-columns:1fr;gap:30px;margin-top:72px}.sl-dif-row.rev .sl-dif-txt{order:0}}
@media(max-width:640px){.sl-ribbons{height:112px;margin:-60px 0 24px}.sl-ribbon{padding:12px 0}.sl-dsc{padding:20px;min-height:0;border-radius:22px}.sl-split{margin-left:22%;margin-right:22%}.sl-acct{padding:12px;font-size:12.5px}.sl-paid{right:12px;bottom:10px}.sl-barcode{max-width:110px}.sl-proj-g{height:170px}}

/* Quem usa (sections/Proof.js): only with real, authorized content */
.sl-proof-logos{list-style:none;margin:40px auto 0;padding:0;display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:20px 44px;max-width:980px}
.sl-proof-logos img{display:block;height:44px;width:auto;max-width:180px;object-fit:contain;filter:grayscale(1);opacity:.75;transition:filter .3s,opacity .3s}
.sl-proof-logos li:hover img{filter:none;opacity:1}
.sl-proof-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:20px;margin-top:44px}
.sl-proof-card{margin:0;border-radius:22px;padding:28px;background:#fff;border:1px solid #e4e9f0;display:flex;flex-direction:column;gap:20px}
.sl-proof-card blockquote{margin:0;font-size:17px;line-height:1.6;color:#1b2a3d}
.sl-proof-card figcaption{display:flex;flex-direction:column;gap:2px;margin-top:auto;font-size:14px;color:#4a5b70}
.sl-proof-card figcaption b{color:#0b1b2e;font-size:15px}

/* demonstration form */
.sl-demo{background:linear-gradient(180deg,#fff,#f3f8fb)}
.sl-demo-g{display:grid;grid-template-columns:1fr 1.1fr;gap:56px;align-items:start}
.sl-form{display:grid;grid-template-columns:1fr 1fr;gap:14px;background:#fff;border:1px solid #e1e9f1;border-radius:22px;padding:26px;box-shadow:0 30px 60px -40px rgba(6,32,43,.45)}
.sl-form label{display:grid;gap:6px;font-size:14px;font-weight:600;color:#26384d;min-width:0}
.sl-form .wide{grid-column:1/-1}
.sl-form input:not([type=checkbox]),.sl-form textarea{width:100%;font:inherit;font-weight:400;font-size:15px;color:#0f1d33;border:1px solid #cfd8e4;border-radius:12px;padding:12px 14px;background:#fff;transition:border-color .2s,box-shadow .2s}
.sl-form textarea{resize:vertical;min-height:84px}
.sl-form input:focus,.sl-form textarea:focus{outline:none;border-color:#14b8a6;box-shadow:0 0 0 3px rgba(20,184,166,.18)}
.sl-check{display:flex!important;grid-template-columns:none;align-items:flex-start;gap:10px!important;font-weight:400!important;color:#4a5b70!important}
.sl-check input{width:18px;height:18px;margin:2px 0 0;accent-color:#0f9d92;flex:none}
.sl-check a{color:#0b6f67}
.sl-hp{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}
.sl-form-err{margin:0;color:#b91c1c;font-size:14px}
.sl-form .st-btn{width:100%;padding:15px 20px}
.sl-form .st-btn:disabled{opacity:.7;cursor:wait}
.sl-demo-ok{background:#ecfdf8;border:1px solid #b7efe4;border-radius:22px;padding:30px;scroll-margin:96px}
.sl-demo-ok:focus{outline:none}
.sl-demo-ok b{display:block;font-size:20px;color:#0b6f67}
.sl-demo-ok p{margin:8px 0 0;color:#4a5b70}
@media(max-width:860px){.sl-demo-g{grid-template-columns:1fr;gap:28px}}
@media(max-width:520px){.sl-form{grid-template-columns:1fr;padding:20px}}
`;

export default css;
