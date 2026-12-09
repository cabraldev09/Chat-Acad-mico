import React from 'react';
import {AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

// Kit visual v3 dos Reels da Ingressa. Estilo: título gigante e apertado, palavra de destaque, fundos que alternam claro/escuro,
// janelas de app com barra de pergunta, cursor que clica, texto digitado e marca-texto que se desenha.
// Princípios inspirados em carrosséis de social media; nenhum texto, cor ou marca de terceiros.
export const C = {royal: '#2F5BFF', bright: '#6F92FF', deep: '#1838B8', navy: '#0F1B3D', paper: '#F3F5FA', ice: '#E6EEFF', mark: '#CFE0FF', amber: '#FFB547', line: '#DCE5F6', mute: '#5B6A8E', ok: '#17A673', red: '#E5484D'};
export const S = (s: number) => Math.round(s * 30);
export type Mode = 'dark' | 'paper';

export const FONT_CSS = `
@font-face{font-family:Sora;font-weight:700;src:url(${staticFile('sora-latin-700-normal.woff2')})}
@font-face{font-family:Inter;font-weight:500;src:url(${staticFile('inter-latin-500-normal.woff2')})}
@font-face{font-family:Inter;font-weight:600;src:url(${staticFile('inter-latin-600-normal.woff2')})}
@font-face{font-family:Inter;font-weight:700;src:url(${staticFile('inter-latin-700-normal.woff2')})}
@font-face{font-family:Inter;font-weight:800;src:url(${staticFile('inter-latin-800-normal.woff2')})}
@font-face{font-family:Inter;font-weight:900;src:url(${staticFile('inter-latin-900-normal.woff2')})}`;

export const useP = (delay = 0, damping = 18, stiffness = 120) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  return spring({frame: f - delay, fps, config: {damping, stiffness}});
};

// Fundo + cabeçalho + rodapé de cada cena. Áreas seguras do Instagram: conteúdo entre y=230 e y=1440, texto fora dos 230 px da direita.
export const Stage: React.FC<{mode: Mode; foot: [string, string]; children: React.ReactNode}> = ({mode, foot, children}) => {
  const f = useCurrentFrame();
  const dark = mode === 'dark';
  const wipe = interpolate(f, [0, 7], [100, 0], {extrapolateRight: 'clamp'});
  const ink = dark ? '#fff' : C.navy;
  return (
    <AbsoluteFill style={{clipPath: `inset(0 0 0 ${wipe}%)`, background: dark ? `radial-gradient(1000px 800px at 100% 0%, #2446C9 0%, transparent 65%), ${C.navy}` : C.paper, color: ink, fontFamily: 'Inter, sans-serif'}}>
      {!dark && (
        <svg width="1080" height="1920" style={{position: 'absolute', inset: 0, opacity: 0.35, mixBlendMode: 'multiply'}}>
          <filter id="n"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" /><feColorMatrix values="0 0 0 0 0.4  0 0 0 0 0.45  0 0 0 0 0.55  0 0 0 .22 0" /></filter>
          <rect width="1080" height="1920" filter="url(#n)" />
        </svg>
      )}
      <div style={{position: 'absolute', left: 60, width: 790, top: 238, display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 30, fontWeight: 600, opacity: 0.85}}>
        <span>@ingressa_site</span>
        <span style={{display: 'flex', alignItems: 'center', gap: 10}}>
          <Img src={staticFile(dark ? 'ingressa-symbol-white.svg' : 'ingressa-symbol.svg')} style={{width: 38, height: 38}} />
          <b style={{fontFamily: 'Sora', fontWeight: 700, fontSize: 36, letterSpacing: '-0.05em'}}>ingressa</b>
        </span>
      </div>
      {children}
      <div style={{position: 'absolute', left: 60, width: 790, bottom: 480, display: 'flex', justifyContent: 'space-between', fontSize: 26, fontWeight: 600, opacity: 0.7}}>
        <span>{foot[0]}</span><span>{foot[1]}</span>
      </div>
    </AbsoluteFill>
  );
};

export const Rise: React.FC<{d?: number; children: React.ReactNode; style?: React.CSSProperties}> = ({d = 0, children, style}) => {
  const p = useP(d);
  return <div style={{opacity: p, transform: `translateY(${(1 - p) * 70}px)`, ...style}}>{children}</div>;
};

// Título: Inter 800, tracking apertado, entra linha a linha.
export const Head: React.FC<{size?: number; top?: number; children: React.ReactNode; mode: Mode; d?: number}> = ({size = 120, top = 330, children, d = 0}) => (
  <Rise d={d} style={{position: 'absolute', left: 60, width: 800, top, fontFamily: 'Inter', fontWeight: 800, fontSize: size, letterSpacing: '-0.06em', lineHeight: 0.98}}>{children}</Rise>
);
export const Acc: React.FC<{mode: Mode; children: React.ReactNode}> = ({mode, children}) => <span style={{color: mode === 'dark' ? C.bright : C.royal}}>{children}</span>;
// Marca-texto que se desenha da esquerda para a direita.
export const Mark: React.FC<{mode: Mode; d?: number; children: React.ReactNode}> = ({mode, d = 12, children}) => {
  const f = useCurrentFrame();
  const w = interpolate(f, [d, d + 14], [0, 100], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const bg = mode === 'dark' ? C.royal : C.mark;
  return <span style={{backgroundImage: `linear-gradient(${bg}, ${bg})`, backgroundRepeat: 'no-repeat', backgroundSize: `${w}% 88%`, backgroundPosition: '0 70%', color: mode === 'dark' ? '#fff' : C.navy, padding: '0 .08em'}}>{children}</span>;
};

export const Win: React.FC<{top: number; h?: number; title?: string; mode: Mode; d?: number; children: React.ReactNode}> = ({top, h, title, mode, d = 6, children}) => {
  const p = useP(d, 20);
  return (
    <div style={{position: 'absolute', left: 60, width: 790, top: top + (1 - p) * 110, height: h, opacity: p, background: '#fff', color: C.navy, borderRadius: 28, overflow: 'hidden', border: mode === 'dark' ? '2px solid rgba(255,255,255,.25)' : `3px solid ${C.navy}`, boxShadow: mode === 'dark' ? '0 40px 90px -20px rgba(0,0,0,.6)' : `10px 10px 0 ${C.navy}`}}>
      <div style={{display: 'flex', alignItems: 'center', gap: 10, padding: '20px 26px', borderBottom: `3px solid ${C.line}`, background: '#FAFBFE', fontSize: 28, fontWeight: 700, color: C.mute}}>
        {['#FF5F57', '#FEBC2E', '#28C840'].map((c) => <i key={c} style={{width: 16, height: 16, borderRadius: '50%', background: c}} />)}
        <span style={{marginLeft: 12}}>{title}</span>
      </div>
      {children}
    </div>
  );
};
export const Row: React.FC<{d?: number; children: React.ReactNode; style?: React.CSSProperties}> = ({d = 0, children, style}) => {
  const p = useP(d, 20);
  return <div style={{display: 'flex', alignItems: 'center', gap: 18, padding: '22px 28px', borderBottom: `3px solid #EEF2FA`, fontSize: 34, fontWeight: 700, opacity: p, transform: `translateX(${(1 - p) * 50}px)`, ...style}}>{children}</div>;
};
export const Sm: React.FC<{children: React.ReactNode}> = ({children}) => <div style={{fontSize: 27, fontWeight: 500, color: C.mute, marginTop: 2}}>{children}</div>;
export const Av: React.FC<{t: string; bg?: string; fg?: string; s?: number}> = ({t, bg = C.ice, fg = C.deep, s = 62}) => (
  <div style={{width: s, height: s, borderRadius: '50%', background: bg, color: fg, display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: s * 0.37, flex: 'none'}}>{t}</div>
);
export const Chip: React.FC<{children: React.ReactNode; bg?: string; fg?: string}> = ({children, bg = C.ice, fg = C.deep}) => (
  <span style={{marginLeft: 'auto', fontSize: 26, fontWeight: 800, padding: '7px 16px', borderRadius: 99, background: bg, color: fg, whiteSpace: 'nowrap'}}>{children}</span>
);
export const Bubble: React.FC<{who: 'i' | 'o'; d: number; children: React.ReactNode}> = ({who, d, children}) => {
  const p = useP(d, 16);
  return <div style={{opacity: p, transform: `translateY(${(1 - p) * 30}px) scale(${0.96 + 0.04 * p})`, maxWidth: '84%', padding: '22px 28px', borderRadius: 28, fontSize: 36, lineHeight: 1.26, fontWeight: 600, margin: '12px 28px', background: who === 'i' ? '#EEF2FA' : C.royal, color: who === 'i' ? C.navy : '#fff', marginLeft: who === 'o' ? 'auto' : 28, borderBottomLeftRadius: who === 'i' ? 8 : 28, borderBottomRightRadius: who === 'o' ? 8 : 28}}>{children}</div>;
};
export const Toast: React.FC<{d: number; av: React.ReactNode; title: string; sub: string; style?: React.CSSProperties}> = ({d, av, title, sub, style}) => {
  const p = useP(d, 14);
  return (
    <div style={{position: 'absolute', display: 'flex', alignItems: 'center', gap: 20, background: '#fff', color: C.navy, borderRadius: 26, padding: '20px 28px 20px 20px', fontSize: 34, fontWeight: 800, boxShadow: '0 30px 70px -10px rgba(0,0,0,.45)', border: `3px solid ${C.navy}`, opacity: p, transform: `translateY(${(1 - p) * -70}px)`, ...style}}>
      {av}<div>{title}<div style={{fontSize: 26, fontWeight: 500, color: C.mute}}>{sub}</div></div>
    </div>
  );
};

// Barra de pergunta (estilo campo de prompt): texto digitado + botão de enviar.
export const Prompt: React.FC<{top: number; text: string; start: number; mode: Mode; placeholder?: string; send?: string}> = ({top, text, start, mode, placeholder = 'Escreva uma mensagem...', send}) => {
  const f = useCurrentFrame();
  const n = Math.max(0, Math.min(text.length, Math.floor((f - start) * 1.1)));
  const p = useP(Math.max(0, start - 14), 20);
  return (
    <div style={{position: 'absolute', left: 60, width: 790, top, height: 104, borderRadius: 52, background: '#fff', color: C.navy, display: 'flex', alignItems: 'center', padding: '0 14px 0 34px', fontSize: 34, fontWeight: 600, border: mode === 'dark' ? '2px solid rgba(255,255,255,.3)' : `3px solid ${C.navy}`, opacity: p, boxShadow: mode === 'dark' ? 'none' : `6px 6px 0 ${C.navy}`}}>
      <span style={{flex: 1, color: n ? C.navy : C.mute, whiteSpace: 'nowrap', overflow: 'hidden'}}>{n ? text.slice(0, n) : placeholder}{n > 0 && n < text.length && <span style={{opacity: f % 10 < 5 ? 1 : 0}}>|</span>}</span>
      <div style={{width: 76, height: 76, borderRadius: '50%', background: C.royal, color: '#fff', display: 'grid', placeItems: 'center', fontSize: 40, fontWeight: 900, flex: 'none', transform: `scale(${send ? 1 : 1})`}}>{'↑'}</div>
    </div>
  );
};

// Cursor: percorre pontos [frame, x, y] e "clica" (anel) nos frames indicados.
export const Cursor: React.FC<{path: Array<[number, number, number]>; clicks?: number[]; mode: Mode}> = ({path, clicks = [], mode}) => {
  const f = useCurrentFrame();
  const fr = path.map((p) => p[0]);
  const x = interpolate(f, fr, path.map((p) => p[1]), {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const y = interpolate(f, fr, path.map((p) => p[2]), {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const op = interpolate(f, [fr[0], fr[0] + 6], [0, 1], {extrapolateRight: 'clamp'});
  const ring = clicks.map((c) => interpolate(f, [c, c + 14], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})).filter((v) => v > 0 && v < 1)[0];
  return (
    <div style={{position: 'absolute', left: x, top: y, opacity: op, zIndex: 20, pointerEvents: 'none'}}>
      {ring !== undefined && <div style={{position: 'absolute', left: -30, top: -30, width: 60, height: 60, borderRadius: '50%', border: `5px solid ${C.royal}`, opacity: 1 - ring, transform: `scale(${0.4 + ring * 1.4})`}} />}
      <svg width="64" height="64" viewBox="0 0 24 24" style={{filter: 'drop-shadow(0 6px 8px rgba(0,0,0,.35))'}}><path d="M4 2l15 9-6.5 1.6L9.6 19z" fill={mode === 'dark' ? '#fff' : C.navy} stroke={mode === 'dark' ? C.navy : '#fff'} strokeWidth="1.4" strokeLinejoin="round" /></svg>
    </div>
  );
};

export const Step: React.FC<{n: number; d: number; title: string; sub?: string}> = ({n, d, title, sub}) => {
  const p = useP(d, 16);
  return (
    <div style={{display: 'flex', alignItems: 'center', gap: 26, background: '#fff', color: C.navy, borderRadius: 24, padding: '26px 30px', marginBottom: 22, border: `3px solid ${C.navy}`, boxShadow: `8px 8px 0 ${C.navy}`, opacity: p, transform: `translateX(${(1 - p) * 120}px)`, fontSize: 42, fontWeight: 800, letterSpacing: '-0.03em'}}>
      <div style={{width: 70, height: 70, borderRadius: 18, background: C.royal, color: '#fff', display: 'grid', placeItems: 'center', fontSize: 40, fontWeight: 900, flex: 'none'}}>{n}</div>
      <div>{title}{sub && <div style={{fontSize: 28, fontWeight: 500, color: C.mute, letterSpacing: 0}}>{sub}</div>}</div>
    </div>
  );
};
export const Toggle: React.FC<{on: boolean; d: number}> = ({on, d}) => {
  const p = useP(d, 18);
  const v = on ? p : 0;
  return <div style={{marginLeft: 'auto', width: 92, height: 52, borderRadius: 26, background: v > 0.5 ? C.royal : '#CBD5E8', position: 'relative', flex: 'none'}}><div style={{position: 'absolute', top: 6, left: 6 + v * 40, width: 40, height: 40, borderRadius: '50%', background: '#fff'}} /></div>;
};
export const KeyLine: React.FC<{mode: Mode; top: number; d?: number; children: React.ReactNode; size?: number}> = ({mode, top, d = 20, children, size = 54}) => (
  <Rise d={d} style={{position: 'absolute', left: 60, width: 790, top, fontSize: size, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.12}}><Mark mode={mode} d={d + 6}>{children}</Mark></Rise>
);
