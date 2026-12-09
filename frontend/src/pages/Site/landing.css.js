// The look of the sales page (Landing.js), on top of site.css.js. Calm and direct: one main thing per section, the brand blue only where
// the eye should go, no glow and no rainbow. Sizes come from one scale (4, 8, 12, 16, 24, 32, 48, 72, 96); titles are tight (-0.025em,
// line-height 1.05) and the text loose (1.55). Every button answers the touch at once (scale .97 in 100 ms). The tabs and the questions
// can be changed in the middle of their motion. Reduced motion: nothing moves. The colors are the variables of the site (siteColors), so
// the night mode (.sl-night) changes them in one place.
export default `
.lx{--lx-blue:var(--h-2f5bff);--lx-fill:var(--h-2f5bff);--lx-blue-hi:var(--h-2548d6);--lx-card:var(--h-fff);--lx-line:var(--border);--lx-spring:cubic-bezier(.22,1,.36,1)}
.sl-night .lx{--lx-card:rgba(255,255,255,.04);--lx-line:rgba(255,255,255,.12);--lx-blue:var(--h-3b82f6)}
.lx-sec{padding:96px 0;scroll-margin-top:80px}
.lx-soft{background:var(--bg-softer)}
@media(max-width:720px){.lx-sec{padding:72px 0}}
.lx-head{max-width:760px;margin:0 auto 48px;text-align:center}
.lx-eyebrow{margin:0 0 12px;font:600 14px/1.3 var(--body);letter-spacing:0;color:var(--lx-blue)}
.dk .lx-eyebrow{color:var(--h-9cc7ff)}
.lx-h1{margin:0 0 24px;font:700 clamp(2.5rem,1.6rem + 3.2vw,4.25rem)/1.03 var(--display);letter-spacing:-.03em;color:var(--ink);text-wrap:balance}
.lx-h2{margin:0;font:700 clamp(2rem,1.4rem + 2vw,3rem)/1.05 var(--display);letter-spacing:-.025em;color:var(--ink);text-wrap:balance}
.lx-sub{margin:16px auto 0;max-width:640px;font-size:17px;line-height:1.55;color:var(--text)}
.lx-lead{margin:0 0 32px;max-width:560px;font-size:clamp(1.0625rem,1rem + .3vw,1.1875rem);line-height:1.55;color:var(--text)}

/* buttons: flat, the same height side by side, instant answer to the touch */
.lx-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:0 24px;border-radius:999px;border:1px solid transparent;font:600 16px/1 var(--body);white-space:nowrap;cursor:pointer;transition:transform .1s ease-out,background-color .2s,border-color .2s,color .2s;-webkit-tap-highlight-color:transparent}
.lx-btn:active{transform:scale(.97)}
.lx-btn.primary{background:var(--lx-fill);color:var(--h-fff)!important}
.lx-btn.primary:hover{background:var(--lx-blue-hi)}
.lx-btn.ghost{border-color:var(--border-2);color:var(--ink)}
.lx-btn.ghost:hover{border-color:var(--ink)}
.lx-btn:disabled{opacity:.6;cursor:wait;transform:none}
.lx-btn svg.arr{transition:transform .2s var(--lx-spring)}
.lx-btn:hover svg.arr{transform:translateX(2px)}
.lx-link{display:inline-flex;align-items:center;gap:8px;font-weight:600;color:var(--lx-blue)!important}
.lx-link:hover svg.arr{transform:translateX(2px)}
.lx-link svg.arr{transition:transform .2s var(--lx-spring)}
.st-btn:active{transform:scale(.97)!important;transition-duration:.1s}

/* opening: the promise on the left, the service running on the right */
.lx-hero{position:relative;margin-top:-80px;padding:calc(80px + 72px) 0 96px;background:radial-gradient(60% 70% at 85% 10%,rgba(47,91,255,.22),transparent 70%),var(--h-061a30);overflow:hidden}
.lx-hero-in{display:grid;grid-template-columns:minmax(0,1.08fr) minmax(0,.92fr);gap:48px;align-items:center}
.lx-hero .sl-hv{padding:0}
.lx-hero .sl-mach{box-shadow:0 1px 0 rgba(255,255,255,.08) inset,0 32px 64px -32px rgba(0,0,0,.6);border:1px solid rgba(255,255,255,.08)}
.lx-cta{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:48px}
.lx-hero .lx-btn.ghost{border-color:rgba(255,255,255,.28);color:var(--h-fff)}
.lx-hero .lx-btn.ghost:hover{border-color:var(--h-fff)}
.lx-hero-foot{display:flex;flex-wrap:wrap;align-items:center;gap:16px 24px;padding-top:24px;border-top:1px solid rgba(255,255,255,.1)}
.lx-chan{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:8px}
.lx-chan li{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);font-size:13.5px;color:var(--h-dbe6ff)}
.lx-meta{display:inline-flex;align-items:center;gap:6px;margin:0;font-size:13.5px;color:var(--h-aebbd6)}
.lx-meta img,.lx-meta svg:last-child{margin-left:2px}
@media(max-width:960px){.lx-hero-in{grid-template-columns:minmax(0,1fr)}.lx-hero{padding:calc(80px + 48px) 0 72px}}
@media(max-width:480px){.lx-cta .lx-btn{width:100%}.lx-cta{margin-bottom:32px}}

/* cards and icons */
.lx-card{background:var(--lx-card);border:1px solid var(--lx-line);border-radius:16px;padding:24px}
.lx-ic{display:inline-grid;place-items:center;width:40px;height:40px;border-radius:12px;background:var(--brand-soft);color:var(--lx-blue);flex:none}
.lx-ic.sm{width:32px;height:32px;border-radius:10px}

/* what makes a polo lose enrolments */
.lx-pains{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.lx-pains h3{margin:16px 0 8px;font:700 19px/1.3 var(--display);letter-spacing:-.015em;color:var(--ink)}
.lx-pains p{margin:0;font-size:15.5px;line-height:1.55;color:var(--text)}
@media(max-width:900px){.lx-pains{grid-template-columns:minmax(0,1fr)}}

/* how it works: four steps on a line */
.lx-steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:32px}
.lx-steps li{padding-top:24px;border-top:2px solid var(--lx-line);min-width:0}
.lx-steps li:first-child{border-top-color:var(--lx-blue)}
.lx-step-n{display:block;margin-bottom:12px;font:700 14px/1 var(--display);color:var(--lx-blue);font-variant-numeric:tabular-nums}
.lx-steps h3{margin:0 0 8px;font:700 19px/1.3 var(--display);letter-spacing:-.015em;color:var(--ink)}
.lx-steps p{margin:0;font-size:15.5px;line-height:1.55;color:var(--text)}
@media(max-width:1000px){.lx-steps{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:560px){.lx-steps{grid-template-columns:minmax(0,1fr);gap:24px}}

/* the areas of the system: tabs that slide on the phone, and the panel of the chosen one */
.lx-tabs{display:flex;justify-content:center;gap:8px;margin:0 auto 24px;padding:4px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.lx-tabs::-webkit-scrollbar{display:none}
.lx-tab{flex:none;scroll-snap-align:start;display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border-radius:999px;border:1px solid var(--lx-line);background:var(--lx-card);font:600 15px/1 var(--body);color:var(--text);cursor:pointer;transition:transform .1s ease-out,background-color .2s,color .2s,border-color .2s}
.lx-tab:hover{color:var(--ink);border-color:var(--border-2)}
.lx-tab:active{transform:scale(.97)}
.lx-tab[aria-selected="true"]{background:var(--lx-fill);border-color:var(--lx-fill);color:var(--h-fff)}
@media(max-width:900px){.lx-tabs{justify-content:flex-start;margin-left:-16px;margin-right:-16px;padding:4px 16px}}
.lx-panel{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:48px;align-items:center;padding:32px;border-radius:24px;background:var(--lx-card);border:1px solid var(--lx-line);animation:lx-in .45s var(--lx-spring) both}
@keyframes lx-in{from{opacity:0;transform:translateY(8px)}}
.lx-panel h3{margin:0 0 12px;font:700 clamp(1.5rem,1.2rem + .9vw,2rem)/1.1 var(--display);letter-spacing:-.02em;color:var(--ink);text-wrap:balance}
.lx-panel-copy>p{margin:0 0 24px;font-size:16px;line-height:1.55;color:var(--text)}
.lx-points{list-style:none;margin:0 0 24px;padding:0;display:grid;gap:16px}
.lx-points li{display:grid;grid-template-columns:32px minmax(0,1fr);gap:12px;align-items:start}
.lx-points b{display:block;font:600 15.5px/1.35 var(--body);color:var(--ink)}
.lx-points span:not(.lx-ic){display:block;font-size:14.5px;line-height:1.5;color:var(--text)}
.lx-shot{border-radius:16px;overflow:hidden;border:1px solid var(--lx-line);background:var(--bg-soft);aspect-ratio:16/10;display:grid;place-items:center}
.lx-shot img{width:100%;height:100%;object-fit:cover;object-position:top left;display:block}
.lx-shot-ic{color:var(--lx-blue);opacity:.5}
@media(max-width:900px){.lx-panel{grid-template-columns:minmax(0,1fr);gap:24px;padding:24px 20px}.lx-shot{order:-1}}

/* plans: the recommended one with a plain blue border, no rainbow */
.lx .sl-prs{background:var(--bg-softer)}
.lx .sl-pr.hot{background:var(--lx-fill);animation:none;box-shadow:none}
.lx .sl-pr:hover,.lx .sl-pr-full:hover{transform:none}
.lx .sl-pr::after{display:none}
.lx .sl-pr-intro{font-style:normal}
.lx .sl-pr h3{display:flex;align-items:center;justify-content:space-between;gap:8px}
.lx-badge{display:inline-flex;align-items:center;padding:4px 10px;border-radius:999px;background:var(--lx-fill);color:var(--h-fff);font:600 12px/1.2 var(--body);letter-spacing:0}
.lx .sl-pr .st-btn.p,.lx .sl-pr-full .st-btn.p{background:var(--lx-fill);box-shadow:none}
.lx .sl-pr .st-btn.p:hover,.lx .sl-pr-full .st-btn.p:hover{background:var(--lx-blue-hi);filter:none;transform:none}

/* security and questions */
.lx .sl-sec-sec{padding:96px 0}
.lx .sl-card:hover,.lx .sl-card:focus-within{transform:none}
.lx .sl-card::after{display:none}
.lx .sl-faq{max-width:820px;margin:0 auto}
@media(max-width:720px){.lx .sl-sec-sec{padding:72px 0}}

/* the last section: the demonstration on the dark band */
.lx-close{padding:96px 0;background:radial-gradient(50% 80% at 0% 100%,rgba(47,91,255,.2),transparent 70%),var(--h-061a30)}
.lx-close .lx-h2{color:var(--h-fff)}
.lx-close .lx-sub{margin:16px 0 32px;color:var(--h-aebbd6)}
.lx-close-copy{text-align:left}
.lx-close .sl-form,.lx-close .sl-demo-ok{--ink:var(--h-061a30);--navy:var(--h-14283a);--text:var(--h-475467);--muted:var(--h-667085);--border:var(--h-cbd1da);--border-2:var(--h-b4bdcb);background:var(--h-fff);color:var(--text);box-shadow:none;border-color:transparent}
.lx-close .sl-form .lx-btn{width:100%}
@media(max-width:720px){.lx-close{padding:72px 0}}

/* the icon of a point sits on the first line of its title */
.lx-points li{align-items:start}
.lx-points .lx-ic.sm{margin-top:-5px}

/* "Integra com": the platforms grouped by what the polo does with each one */
.lx-int{padding:40px 0 48px;border-bottom:1px solid var(--lx-line)}
.lx-int-h{margin:0 0 24px;text-align:center;font:600 15px/1.4 var(--body);color:var(--muted)}
.lx-int-g{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:24px 32px}
.lx-int-col h3{margin:0 0 12px;font:700 15px/1.3 var(--display);color:var(--ink)}
.lx-int-col .sl-brands{margin:0 0 10px}
.lx-int-col p{margin:0;font-size:13.5px;line-height:1.45;color:var(--muted)}
@media(max-width:1000px){.lx-int-g{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:560px){.lx-int-g{grid-template-columns:minmax(0,1fr)}}

/* where the polo loses money: pain, what the system does, effect on the revenue */
.lx-leak-head,.lx-leak{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr) minmax(0,.9fr);gap:24px;align-items:start}
.lx-leak-head{padding:0 24px 12px;font:600 13px/1.3 var(--body);color:var(--muted)}
.lx-leaks{list-style:none;margin:0;padding:0;border-top:1px solid var(--lx-line)}
.lx-leak{padding:20px 24px;border-bottom:1px solid var(--lx-line)}
.lx-leak-pain{display:grid;grid-template-columns:32px minmax(0,1fr);gap:12px;align-items:start}
.lx-leak-pain .lx-ic.sm{margin-top:-4px}
.lx-leak h3{margin:0;font:700 16.5px/1.35 var(--display);letter-spacing:-.01em;color:var(--ink)}
.lx-leak p{margin:0;font-size:15px;line-height:1.5;color:var(--text)}
.lx-leak-eff{font-weight:600;color:var(--ink)!important;padding-left:12px;border-left:2px solid var(--lx-blue)}
.lx-leak-k{display:none}
@media(max-width:860px){
  .lx-leak-head{display:none}
  .lx-leak{grid-template-columns:minmax(0,1fr);gap:10px;padding:20px 0}
  .lx-leak-fix,.lx-leak-eff{margin-left:44px!important}
  .lx-leak-k{display:inline;font-weight:600;color:var(--ink)}
}
.lx-levers{margin-top:56px;padding:32px;border-radius:24px;background:var(--lx-card);border:1px solid var(--lx-line)}
.lx-levers-h{margin:0 0 24px;font:700 clamp(1.375rem,1.1rem + .8vw,1.75rem)/1.15 var(--display);letter-spacing:-.02em;color:var(--ink)}
.lx-levers ul{list-style:none;margin:0 0 28px;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px}
.lx-levers li{display:grid;grid-template-columns:44px minmax(0,1fr);gap:2px 14px;align-items:start}
.lx-lever-ic{grid-row:span 2;position:relative;display:grid;place-items:center;width:44px;height:44px;border-radius:12px;background:var(--brand-soft);color:var(--lx-blue)}
.lx-lever-ic .dir{position:absolute;right:-6px;bottom:-6px;padding:2px;width:20px;height:20px;border-radius:50%;background:var(--lx-fill);color:var(--h-fff)}
.lx-levers b{font:700 16px/1.3 var(--display);color:var(--ink)}
.lx-levers li>span:last-child{font-size:14.5px;line-height:1.5;color:var(--text)}
.lx-levers-cta{display:flex;flex-wrap:wrap;gap:12px}
@media(max-width:900px){.lx-levers ul{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:560px){.lx-levers{padding:24px 20px}.lx-levers ul{grid-template-columns:minmax(0,1fr)}.lx-levers-cta .lx-btn{width:100%;white-space:normal;text-align:center;line-height:1.2}}

/* the simulator: the visitor's own numbers, plain arithmetic */
.lx-sim{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:48px;align-items:start}
.lx-sim .lx-sub{margin-left:0}
.lx-sim-box{padding:28px;border-radius:24px;background:var(--lx-card);border:1px solid var(--lx-line)}
.lx-sim-in{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 16px;margin-bottom:20px}
.lx-sim-in label{display:grid;gap:6px;font-size:13.5px;font-weight:600;color:var(--ink);align-content:end}
.lx-sim-in label:last-child{grid-column:1/-1}
.lx-sim-in input{width:100%;min-height:46px;padding:0 14px;font:500 16px var(--body);color:var(--ink);background:var(--bg-softer);border:1px solid var(--lx-line);border-radius:12px;font-variant-numeric:tabular-nums}
.lx-sim-in input:focus{outline:none;border-color:var(--lx-blue);box-shadow:0 0 0 3px var(--brand-soft)}
.lx-sim-out{margin:0 0 16px;padding:16px 0 0;border-top:1px solid var(--lx-line);display:grid;gap:10px}
.lx-sim-out p{margin:0;display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 16px;font-size:14.5px;color:var(--text)}
.lx-sim-out b{color:var(--ink);font-variant-numeric:tabular-nums}
.lx-sim-out p.big{padding-top:12px;border-top:1px dashed var(--lx-line);align-items:baseline}
.lx-sim-out p.big b{font:700 clamp(1.5rem,1.2rem + 1vw,2rem)/1.1 var(--display);color:var(--lx-blue)}
.lx-sim-note{margin:0 0 20px;font-size:13px;line-height:1.5;color:var(--muted)}
@media(max-width:900px){.lx-sim{grid-template-columns:minmax(0,1fr);gap:24px}}
@media(max-width:480px){.lx-sim-box{padding:20px 16px}.lx-sim-in{grid-template-columns:minmax(0,1fr)}.lx-sim-box .lx-btn{width:100%;white-space:normal;text-align:center;line-height:1.2;padding:12px 20px}}

/* who it is for */
.lx-aud{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}
.lx-aud h3{margin:16px 0 8px;font:700 18px/1.3 var(--display);letter-spacing:-.015em;color:var(--ink)}
.lx-aud p{margin:0;font-size:15px;line-height:1.55;color:var(--text)}
@media(max-width:1000px){.lx-aud{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:560px){.lx-aud{grid-template-columns:minmax(0,1fr)}}

/* the scheduled posts */
.lx-posts{display:grid;grid-template-columns:minmax(0,.95fr) minmax(0,1.05fr);gap:48px;align-items:start}
.lx-posts .lx-sub{margin:16px 0 24px}
.lx-posts-shot{margin:0}
@media(max-width:900px){.lx-posts{grid-template-columns:minmax(0,1fr);gap:24px}.lx-posts-shot{order:-1}}

/* the comparison with the usual way */
.lx-cmp-wrap{max-width:980px;margin:0 auto;border:1px solid var(--lx-line);border-radius:20px;overflow:hidden;background:var(--lx-card)}
.lx-cmp{width:100%;border-collapse:collapse;font-size:15px}
.lx-cmp th,.lx-cmp td{padding:14px 18px;text-align:left;border-bottom:1px solid var(--lx-line);vertical-align:middle}
.lx-cmp tr:last-child>*{border-bottom:0}
.lx-cmp thead th{font:600 14px/1.3 var(--body);color:var(--muted);background:var(--bg-softer)}
.lx-cmp thead th.us{color:var(--lx-blue)}
.lx-cmp tbody th{font-weight:600;color:var(--ink)}
.lx-cmp td.us{background:var(--brand-soft)}
.lx-cmp-m{display:inline-flex;align-items:center;gap:8px;color:var(--text);font-size:14px}
.lx-cmp-m.yes{color:var(--ink);font-weight:600}
.lx-cmp-m.yes svg{color:var(--lx-blue)}
.lx-cmp-m.no svg{color:var(--gray)}
.lx-cmp-m i{width:10px;height:10px;border-radius:50%;border:2px solid var(--gray);display:inline-block}
@media(max-width:720px){
  .lx-cmp thead{display:none}
  .lx-cmp,.lx-cmp tbody,.lx-cmp tr,.lx-cmp th,.lx-cmp td{display:block;width:100%}
  .lx-cmp tbody tr{padding:14px 16px;border-bottom:1px solid var(--lx-line)}
  .lx-cmp tbody tr:last-child{border-bottom:0}
  .lx-cmp tbody th,.lx-cmp td{padding:4px 0;border:0}
  .lx-cmp tbody th{margin-bottom:6px}
  .lx-cmp td{display:flex;justify-content:space-between;gap:12px}
  .lx-cmp td::before{content:attr(data-col);font-size:13.5px;color:var(--muted)}
  .lx-cmp td.us{background:none}
  .lx-cmp td.us::before{color:var(--lx-blue);font-weight:600}
}

/* the AI assistant over MCP */
.lx-mcp{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:48px;align-items:center}
.lx-mcp .lx-sub{margin-left:0}
.lx-inline-brand{display:inline-flex;align-items:center;gap:4px;font-weight:600;color:var(--ink);white-space:nowrap}
.lx-inline-brand svg{position:relative;top:1px}
.lx-mcp-safe{display:flex;align-items:center;gap:8px;margin:20px 0 0;font-size:14.5px;font-weight:600;color:var(--ink)}
.lx-mcp-safe svg{color:var(--lx-blue);flex:none}
.lx-mcp-asks{list-style:none;margin:0;padding:24px;display:grid;gap:12px;border-radius:24px;background:var(--bg-softer);border:1px solid var(--lx-line)}
.lx-mcp-asks li{justify-self:end;max-width:92%;padding:12px 16px;border-radius:16px 16px 4px 16px;background:var(--lx-fill);color:var(--h-fff);font-size:15px;line-height:1.45}
@media(max-width:900px){.lx-mcp{grid-template-columns:minmax(0,1fr);gap:24px}}

@media(prefers-reduced-motion:reduce){.lx-panel{animation:none}.lx-btn,.lx-tab,.st-btn{transition:none}.lx-btn:active,.lx-tab:active,.st-btn:active{transform:none!important}}
`;
