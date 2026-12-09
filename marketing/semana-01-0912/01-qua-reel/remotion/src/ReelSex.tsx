import React from 'react';
import {Acc, Av, Bubble, C, Chip, Cursor, Head, KeyLine, Mark, Prompt, Rise, Row, Sm, Stage, Toast, Win} from './kit';
import {SceneDef, makeReel, startsOf} from './compose';
import {interpolate, useCurrentFrame} from 'remotion';

const FOOT: [string, string] = ['Gestão de polo', 'atendimento'];

const Hook = () => (
  <Stage mode="dark" foot={FOOT}>
    <Head mode="dark" size={132}>Segunda, 8h. <Acc mode="dark">Dezenas</Acc> de conversas.</Head>
    <Win mode="dark" top={800} h={560} title="Caixa de entrada · ilustrativo">
      {[['MS', 'Marina S.', 'Quero saber sobre o curso'], ['RT', 'Rafael T.', 'Ainda tem vaga no polo Norte?'], ['LP', 'Lívia P.', 'Posso mandar os documentos?'], ['AC', 'Ana C.', 'Alguém me responde?']].map(([a, n, m], i) => (
        <Row key={n} d={10 + i * 8}><Av t={a} /><div>{n}<Sm>{m}</Sm></div><Chip bg="#FFE3E4" fg="#B3262B">nova</Chip></Row>
      ))}
    </Win>
  </Stage>
);
const Quem = () => (
  <Stage mode="paper" foot={FOOT}>
    <Head mode="paper" size={152}>Quem respondeu o <Mark mode="paper" d={14}>quê</Mark>?</Head>
    <Win mode="paper" top={960} h={400} title="Respondido por">
      <Row d={16}><span>Marina S.</span><Chip bg="#FFEFD2" fg="#8A5200">quem?</Chip></Row>
      <Row d={26}><span>Rafael T.</span><Chip bg="#FFEFD2" fg="#8A5200">quem?</Chip></Row>
      <Row d={36} style={{borderBottom: 0}}><span>Lívia P.</span><Chip bg="#FFEFD2" fg="#8A5200">quem?</Chip></Row>
    </Win>
  </Stage>
);
const Solto = () => (
  <Stage mode="dark" foot={FOOT}>
    <Head mode="dark" size={116}>WhatsApp solto: <Acc mode="dark">ninguém sabe</Acc>.</Head>
    <Win mode="dark" top={740} h={450} title="Equipe">
      <Bubble who="i" d={14}>Alguém respondeu o Rafael?</Bubble>
      <Bubble who="i" d={44}>Achei que era você.</Bubble>
      <Bubble who="i" d={74}>Eu estava na matrícula.</Bubble>
    </Win>
  </Stage>
);
const Dono = () => {
  const f = useCurrentFrame();
  const dim = interpolate(f, [74, 90], [1, 0.14], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const rows: Array<[string, string, string, boolean]> = [['MS', 'Marina S.', 'Carla', true], ['RT', 'Rafael T.', 'Bruno', false], ['LP', 'Lívia P.', 'Carla', true], ['AC', 'Ana C.', 'Diego', false]];
  return (
    <Stage mode="paper" foot={FOOT}>
      <Head mode="paper" size={108}>Na Ingressa, cada conversa tem <Acc mode="paper">dono</Acc>.</Head>
      <Win mode="paper" top={760} h={590} title="Caixa de entrada · ilustrativo">
        <Row d={8} style={{gap: 12}}>
          <span style={{padding: '8px 22px', borderRadius: 99, background: f < 78 ? C.navy : '#fff', color: f < 78 ? '#fff' : C.navy, border: `3px solid ${C.navy}`, fontSize: 28}}>Todas</span>
          <span style={{padding: '8px 22px', borderRadius: 99, background: f >= 78 ? C.royal : '#fff', color: f >= 78 ? '#fff' : C.navy, border: `3px solid ${f >= 78 ? C.royal : C.navy}`, fontSize: 28}}>Minhas conversas</span>
        </Row>
        {rows.map(([a, n, o, mine], i) => (
          <Row key={n} d={16 + i * 6} style={{opacity: mine ? 1 : dim}}><Av t={a} /><span>{n}</span><Chip bg={o === 'Carla' ? C.royal : C.ice} fg={o === 'Carla' ? '#fff' : C.deep}>{o}</Chip></Row>
        ))}
      </Win>
      <Cursor mode="paper" clicks={[72]} path={[[20, 640, 1500], [66, 390, 882], [80, 390, 882]]} />
    </Stage>
  );
};
const Status = () => (
  <Stage mode="dark" foot={FOOT}>
    <Head mode="dark" size={100}>Quem respondeu. O que ficou combinado. O que está <Acc mode="dark">atrasado</Acc>.</Head>
    <Win mode="dark" top={880} h={470} title="Painel · ilustrativo">
      <Row d={16}><div>Marina S.<Sm>Carla · respondeu hoje</Sm></div><Chip bg="#DDF6EA" fg="#0E7A53">respondido</Chip></Row>
      <Row d={30}><div>Rafael T.<Sm>Bruno · retorno combinado</Sm></div><Chip>aguardando</Chip></Row>
      <Row d={44} style={{borderBottom: 0}}><div>Lívia P.<Sm>Diego · prazo venceu</Sm></div><Chip bg="#FFE3E4" fg="#B3262B">atrasado</Chip></Row>
    </Win>
  </Stage>
);
const Cta = () => (
  <Stage mode="paper" foot={FOOT}>
    <Head mode="paper" size={156}>Comente <Acc mode="paper">DEMO</Acc>.</Head>
    <Prompt mode="paper" top={640} start={20} text="DEMO" placeholder="Adicione um comentário..." />
    <Cursor mode="paper" clicks={[62]} path={[[8, 560, 1000], [54, 800, 700], [66, 800, 700]]} />
    <Win mode="paper" top={900} h={260} title="Comentários · ilustrativo" d={66}>
      <Row d={72} style={{borderBottom: 0}}><Av t="VC" bg={C.royal} fg="#fff" /><div>DEMO<Sm>agora</Sm></div></Row>
    </Win>
    <KeyLine mode="paper" top={1220} size={64} d={84}>Veja no seu polo.</KeyLine>
  </Stage>
);

export const SCENES_SEX: SceneDef[] = [
  {voice: 's1-gancho', secs: 4.8, Comp: Hook}, {voice: 's2-quem', secs: 3.2, Comp: Quem}, {voice: 's3-solto', secs: 4.8, Comp: Solto},
  {voice: 's4-dono', secs: 6.0, Comp: Dono}, {voice: 's5-status', secs: 5.4, Comp: Status}, {voice: 's6-cta', secs: 4.0, Comp: Cta},
];
export const TOTAL_SEX = startsOf(SCENES_SEX)[SCENES_SEX.length];
export const ReelSex = makeReel(SCENES_SEX, 'voz');
