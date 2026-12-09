import React from 'react';
import {AbsoluteFill, Audio, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

// Reel qua 09/12 - 38 s, 1080x1920. Área segura: nada acima de y=230 nem abaixo de y=1440; texto fora dos 230 px da direita.
const C = {royal: '#2F5BFF', deep: '#1838B8', navy: '#0F1B3D', off: '#F5F7FC', ice: '#E6EEFF', amber: '#FFB547', line: '#DCE5F6', mute: '#5B6A8E', ok: '#17A673'};
const S = (s: number) => Math.round(s * 30);
// Cenas: [arquivo de voz, duração da cena em segundos]. A fala começa 0,3 s depois do início da cena.
const SCENES: Array<[string, number]> = [['01-gancho', 4.4], ['02-pergunta', 4.0], ['03-conversa', 6.0], ['04-proposta', 4.5], ['05-pre', 7.2], ['06-funil', 5.0], ['07-cta', 4.0]];
const STARTS = SCENES.reduce<number[]>((a, [, d], i) => [...a, (a[i] ?? 0) + S(d)], [0]);
export const TOTAL = STARTS[SCENES.length];

const FONT_CSS = `
@font-face{font-family:Sora;font-weight:700;src:url(${staticFile('sora-latin-700-normal.woff2')})}
@font-face{font-family:Sora;font-weight:800;src:url(${staticFile('sora-latin-800-normal.woff2')})}
@font-face{font-family:Inter;font-weight:500;src:url(${staticFile('inter-latin-500-normal.woff2')})}
@font-face{font-family:Inter;font-weight:600;src:url(${staticFile('inter-latin-600-normal.woff2')})}
@font-face{font-family:Inter;font-weight:700;src:url(${staticFile('inter-latin-700-normal.woff2')})}`;
const sora: React.CSSProperties = {fontFamily: 'Sora, sans-serif', fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.04};

const useIn = (delay = 0, damping = 18) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  return spring({frame: f - delay, fps, config: {damping, stiffness: 120}});
};
const Rise: React.FC<{d?: number; children: React.ReactNode; style?: React.CSSProperties}> = ({d = 0, children, style}) => {
  const p = useIn(d);
  return <div style={{opacity: p, transform: `translateY(${(1 - p) * 60}px)`, ...style}}>{children}</div>;
};
const Hl: React.FC<{children: React.ReactNode; light?: boolean}> = ({children, light}) => (
  <span style={{background: light ? C.royal : '#fff', color: light ? '#fff' : C.royal, padding: '0 .16em', borderRadius: '.14em', boxDecoration: 'clone'} as React.CSSProperties}>{children}</span>
);
const Av: React.FC<{t: string; bg?: string; fg?: string; s?: number}> = ({t, bg = C.ice, fg = C.deep, s = 64}) => (
  <div style={{width: s, height: s, borderRadius: '50%', background: bg, color: fg, display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: s * 0.38, flex: 'none'}}>{t}</div>
);
const Card: React.FC<{children: React.ReactNode; style?: React.CSSProperties}> = ({children, style}) => (
  <div style={{background: '#fff', color: C.navy, borderRadius: 32, boxShadow: '0 40px 90px -20px rgba(0,0,0,.55)', overflow: 'hidden', ...style}}>{children}</div>
);
const Bubble: React.FC<{who: 'i' | 'o'; d: number; children: React.ReactNode}> = ({who, d, children}) => {
  const p = useIn(d, 16);
  return (
    <div style={{opacity: p, transform: `translateY(${(1 - p) * 30}px) scale(${0.96 + 0.04 * p})`, maxWidth: '84%', padding: '24px 30px', borderRadius: 30, fontSize: 38, lineHeight: 1.28, fontWeight: 500, margin: '14px 30px', background: who === 'i' ? '#EEF2FA' : C.royal, color: who === 'i' ? C.navy : '#fff', marginLeft: who === 'o' ? 'auto' : 30, borderBottomLeftRadius: who === 'i' ? 8 : 30, borderBottomRightRadius: who === 'o' ? 8 : 30}}>{children}</div>
  );
};
const Toast: React.FC<{d: number; av: React.ReactNode; title: string; sub: string; style?: React.CSSProperties}> = ({d, av, title, sub, style}) => {
  const p = useIn(d, 14);
  return (
    <div style={{position: 'absolute', display: 'flex', alignItems: 'center', gap: 20, background: '#fff', color: C.navy, borderRadius: 28, padding: '22px 30px 22px 22px', fontSize: 34, fontWeight: 700, boxShadow: '0 30px 70px -10px rgba(0,0,0,.5)', opacity: p, transform: `translateY(${(1 - p) * -70}px)`, ...style}}>
      {av}
      <div>{title}<div style={{fontSize: 27, fontWeight: 500, color: C.mute}}>{sub}</div></div>
    </div>
  );
};
const Chip: React.FC<{children: React.ReactNode; bg?: string; fg?: string}> = ({children, bg = C.ice, fg = C.deep}) => (
  <span style={{marginLeft: 'auto', fontSize: 28, fontWeight: 700, padding: '8px 18px', borderRadius: 99, background: bg, color: fg, whiteSpace: 'nowrap'}}>{children}</span>
);
const Head: React.FC<{children: React.ReactNode; size?: number; style?: React.CSSProperties}> = ({children, size = 84, style}) => (
  <div style={{position: 'absolute', left: 60, width: 790, top: 270, fontSize: size, ...sora, color: '#fff', ...style}}>{children}</div>
);
const Panel: React.FC<{top: number; h?: number; children: React.ReactNode; d?: number}> = ({top, h, children, d = 6}) => {
  const p = useIn(d, 20);
  return <Card style={{position: 'absolute', left: 60, width: 810, top: top + (1 - p) * 120, height: h, opacity: p}}>{children}</Card>;
};
const PH: React.FC<{children: React.ReactNode}> = ({children}) => (
  <div style={{display: 'flex', alignItems: 'center', gap: 16, padding: '26px 30px', borderBottom: `3px solid ${C.line}`, fontWeight: 700, fontSize: 36}}>{children}</div>
);
const LI: React.FC<{children: React.ReactNode; d?: number}> = ({children, d = 0}) => {
  const p = useIn(d, 20);
  return <div style={{display: 'flex', alignItems: 'center', gap: 20, padding: '24px 30px', borderBottom: '3px solid #EEF2FA', fontSize: 36, fontWeight: 600, opacity: p, transform: `translateX(${(1 - p) * 40}px)`}}>{children}</div>;
};
const Sm: React.FC<{children: React.ReactNode}> = ({children}) => <div style={{fontSize: 28, fontWeight: 500, color: C.mute, marginTop: 2}}>{children}</div>;

const Scene: React.FC<{children: React.ReactNode}> = ({children}) => {
  const f = useCurrentFrame();
  const out = interpolate(f, [0, 6], [0, 1], {extrapolateRight: 'clamp'});
  return <AbsoluteFill style={{opacity: out}}>{children}</AbsoluteFill>;
};

const Hook = () => {
  const f = useCurrentFrame();
  const pulse = 1 + 0.03 * Math.sin(f / 5);
  return (
    <Scene>
      <Toast d={2} av={<Av t="IG" bg={C.royal} fg="#fff" />} title="Novo contato · Instagram" sub="21:47" style={{left: 60, top: 270, width: 700}} />
      <Head size={104} style={{top: 520}}>
        Um interessado chamou seu polo às <Hl>21h47</Hl>.
      </Head>
      <div style={{position: 'absolute', left: 60, top: 1200, fontSize: 34, fontWeight: 600, color: '#C9D6F8', transform: `scale(${pulse})`, transformOrigin: 'left'}}>E agora?</div>
    </Scene>
  );
};
const Stake = () => (
  <Scene>
    <Head size={96} style={{top: 420}}>
      <Rise d={0}>Quem vê?</Rise>
      <Rise d={20} style={{marginTop: 24}}>Quem responde?</Rise>
      <Rise d={42} style={{marginTop: 24}}>Quem lembra <Hl>amanhã</Hl>?</Rise>
    </Head>
  </Scene>
);
const Inbox = () => (
  <Scene>
    <Head size={78}>A conversa chega <Hl>organizada</Hl>.</Head>
    <Panel top={560} h={760}>
      <PH><Av t="MS" />Marina S.<Chip bg="#DDF6EA" fg="#0E7A53">Novo</Chip></PH>
      <Bubble who="i" d={14}>Quero saber sobre Administração EAD.</Bubble>
      <Bubble who="o" d={40}>Oi, Marina! Qual polo fica melhor para você?</Bubble>
      <Bubble who="i" d={70}>O do Centro.</Bubble>
      <LI d={100}><Av t="CA" bg={C.navy} fg="#fff" s={56} /><div>Responsável: Carla<Sm>Resumo entregue pelo assistente</Sm></div></LI>
    </Panel>
    <Toast d={96} av={<Av t="16h" bg={C.amber} fg={C.navy} />} title="Próximo passo" sub="Enviar proposta, hoje" style={{left: 200, top: 1290}} />
  </Scene>
);
const Proposta = () => (
  <Scene>
    <Head size={78}>A proposta de bolsa vai na <Hl>própria conversa</Hl>.</Head>
    <Panel top={620} h={700}>
      <PH><Av t="MS" />Marina S.<Chip>WhatsApp</Chip></PH>
      <Bubble who="i" d={10}>Quero ver as condições.</Bubble>
      <Bubble who="o" d={40}>
        <b style={{fontFamily: 'Sora', fontSize: 36}}>Proposta de bolsa</b>
        <div style={{marginTop: 12, fontSize: 33, lineHeight: 1.5}}>Curso: Administração<br />Modalidade: EAD<br />Polo: Centro</div>
      </Bubble>
      <Bubble who="i" d={90}>Perfeito, vou confirmar.</Bubble>
    </Panel>
  </Scene>
);
const Pre = () => (
  <Scene>
    <Head size={78}>Pré-análise curricular, <Hl>sem planilha</Hl>.</Head>
    <Panel top={620} h={720}>
      <PH>Pré-análise curricular<Chip bg="#FFEFD2" fg="#8A5200">previsão</Chip></PH>
      <LI d={10}><div>Introdução à Administração<Sm>Disciplina de outro curso</Sm></div><Chip bg="#DDF6EA" fg="#0E7A53">prevista</Chip></LI>
      <LI d={30}><div>Matemática Aplicada<Sm>Disciplina de outro curso</Sm></div><Chip bg="#DDF6EA" fg="#0E7A53">prevista</Chip></LI>
      <LI d={50}><div>Gestão de Pessoas<Sm>Sem equivalência</Sm></div><Chip>cursar</Chip></LI>
      <div style={{padding: '26px 30px', fontSize: 30, lineHeight: 1.35, color: C.mute, fontWeight: 500}}>Previsão de dispensas. A validação final é da instituição ou da certificadora.</div>
    </Panel>
  </Scene>
);
const Funil = () => {
  const f = useCurrentFrame();
  const x = interpolate(f, [30, 70, 100, 130], [0, 0, 1, 1], {extrapolateRight: 'clamp'});
  const stages = ['Novo', 'Proposta', 'Matrícula'];
  const idx = f < 50 ? 0 : f < 100 ? 1 : 2;
  return (
    <Scene>
      <Head size={78}>Cada lead com <Hl>dono, prazo</Hl> e próximo passo.</Head>
      <Panel top={640} h={640}>
        <PH>Funil · Polo Centro</PH>
        <div style={{display: 'flex', gap: 10, padding: '28px 30px 8px'}}>
          {stages.map((s, i) => (
            <div key={s} style={{flex: 1}}>
              <div style={{height: 14, borderRadius: 99, background: i <= idx ? C.royal : C.line}} />
              <div style={{fontSize: 28, fontWeight: 700, marginTop: 12, color: i === idx ? C.navy : C.mute}}>{s}</div>
            </div>
          ))}
        </div>
        <div style={{margin: '24px 30px', padding: 28, borderRadius: 24, border: `3px solid ${C.line}`, fontSize: 38, fontWeight: 700, transform: `translateY(${-x * 0}px)`}}>
          Marina S.
          <Sm>Administração · EAD · Polo Centro</Sm>
          <div style={{display: 'flex', alignItems: 'center', gap: 14, marginTop: 20, fontSize: 30}}><Av t="CA" bg={C.royal} fg="#fff" s={52} />Carla<Chip bg="#FFEFD2" fg="#8A5200">prazo: hoje</Chip></div>
        </div>
      </Panel>
    </Scene>
  );
};
const Cta = () => {
  const p = useIn(0, 14);
  return (
    <Scene>
      <div style={{position: 'absolute', left: 60, top: 520, display: 'flex', alignItems: 'center', gap: 22, transform: `scale(${0.9 + 0.1 * p})`, transformOrigin: 'left', opacity: p}}>
        <Img src={staticFile('ingressa-symbol-white.svg')} style={{width: 120, height: 120}} />
        <div style={{...sora, fontSize: 104, fontWeight: 700, color: '#fff', letterSpacing: '-0.05em'}}>ingressa</div>
      </div>
      <Head size={92} style={{top: 740}}><Rise d={8}>Veja funcionando.</Rise></Head>
      <Rise d={22} style={{position: 'absolute', left: 60, top: 1020}}>
        <div style={{background: '#fff', color: C.navy, borderRadius: 28, padding: '30px 44px', ...sora, fontSize: 64}}>Link na bio<span style={{color: C.amber}}>.</span></div>
      </Rise>
    </Scene>
  );
};

export const Reel: React.FC = () => (
  <AbsoluteFill style={{background: `radial-gradient(1100px 900px at 85% 80%, #2446C9 0%, transparent 70%), ${C.navy}`, fontFamily: 'Inter, sans-serif'}}>
    <style>{FONT_CSS}</style>
    {[Hook, Stake, Inbox, Proposta, Pre, Funil, Cta].map((Comp, i) => (
      <Sequence key={SCENES[i][0]} from={STARTS[i]} durationInFrames={S(SCENES[i][1])}>
        <Comp />
        <Sequence from={S(0.3)}><Audio src={staticFile(`voz/${SCENES[i][0]}.mp3`)} /></Sequence>
      </Sequence>
    ))}
    <div style={{position: 'absolute', left: 60, bottom: 500, fontSize: 26, fontWeight: 600, color: '#C9D6F8', opacity: 0.85}}>Tela ilustrativa · dados fictícios</div>
  </AbsoluteFill>
);
