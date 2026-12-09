import React from 'react';
import {Img, staticFile} from 'remotion';
import {Acc, Av, Bubble, C, Chip, Cursor, Head, KeyLine, Mark, Prompt, Rise, Row, Sm, Stage, Step, Toast, Toggle, Win, useP} from './kit';
import {SceneDef, makeReel, startsOf} from './compose';

const FOOT: [string, string] = ['Gestão de polo', 'captação e matrícula'];

const Hook = () => (
  <Stage mode="dark" foot={FOOT}>
    <Head mode="dark" size={134}>Um interessado chamou seu polo às <Acc mode="dark">21h47</Acc>.</Head>
    <Toast d={14} av={<Av t="IG" bg={C.royal} fg="#fff" />} title="Novo contato · Instagram" sub="21:47" style={{left: 60, top: 1150, width: 640}} />
  </Stage>
);
const Stake = () => (
  <Stage mode="paper" foot={FOOT}>
    <Head mode="paper" size={128}>
      <Rise d={0}>Quem viu?</Rise>
      <Rise d={16}>Quem respondeu?</Rise>
      <Rise d={34}>Quem lembra <Mark mode="paper" d={50}>amanhã</Mark>?</Rise>
    </Head>
    <Win mode="paper" top={1010} h={330} title="Conversas abertas · ilustrativo" d={50}>
      <Row d={56}><Av t="MS" /><span>Marina S.</span><Chip bg="#FFEFD2" fg="#8A5200">sem dono</Chip></Row>
      <Row d={66}><Av t="RT" /><span>Rafael T.</span><Chip bg="#FFEFD2" fg="#8A5200">sem dono</Chip></Row>
      <Row d={76} style={{borderBottom: 0}}><Av t="LP" /><span>Lívia P.</span><Chip bg="#FFEFD2" fg="#8A5200">sem dono</Chip></Row>
    </Win>
  </Stage>
);
const Inbox = () => (
  <Stage mode="dark" foot={FOOT}>
    <Head mode="dark" size={108}>A conversa chega <Acc mode="dark">organizada</Acc>.</Head>
    <Win mode="dark" top={700} h={680} title="Caixa de entrada · Marina S.">
      <Bubble who="i" d={14}>Quero saber sobre Administração EAD.</Bubble>
      <Bubble who="o" d={42}>Oi, Marina! Qual polo fica melhor para você?</Bubble>
      <Bubble who="i" d={72}>O do Centro.</Bubble>
      <Row d={104}><Av t="CA" bg={C.navy} fg="#fff" s={56} /><div>Responsável: Carla<Sm>Resumo entregue pelo assistente</Sm></div></Row>
    </Win>
    <Toast d={100} av={<Av t="16h" bg={C.amber} fg={C.navy} />} title="Próximo passo" sub="Enviar proposta, hoje" style={{left: 220, top: 1290}} />
  </Stage>
);
const Proposta = () => (
  <Stage mode="paper" foot={FOOT}>
    <Head mode="paper" size={94}>A proposta de bolsa vai na <Acc mode="paper">própria conversa</Acc>.</Head>
    <Win mode="paper" top={660} h={520} title="WhatsApp · Marina S.">
      <Bubble who="i" d={8}>Quero ver as condições.</Bubble>
      <Bubble who="o" d={92}>
        <b style={{fontSize: 36, fontWeight: 800}}>Proposta de bolsa</b>
        <div style={{marginTop: 10, fontSize: 32, lineHeight: 1.45, fontWeight: 500}}>Curso: Administração<br />Modalidade: EAD<br />Polo: Centro</div>
      </Bubble>
    </Win>
    <Prompt mode="paper" top={1230} start={18} text="Proposta de bolsa: Administração" placeholder="Escreva uma mensagem..." />
    <Cursor mode="paper" clicks={[84]} path={[[10, 520, 1100], [60, 700, 1200], [80, 792, 1272], [90, 792, 1272]]} />
  </Stage>
);
const Pre = () => (
  <Stage mode="dark" foot={FOOT}>
    <Head mode="dark" size={96}>Pré-análise curricular: <Acc mode="dark">previsão</Acc>, não promessa.</Head>
    <Win mode="dark" top={800} h={440} title="Pré-análise · Marina S.">
      <Row d={10}><div>Introdução à Administração<Sm>Disciplina de outro curso</Sm></div><Toggle on d={24} /></Row>
      <Row d={26}><div>Matemática Aplicada<Sm>Disciplina de outro curso</Sm></div><Toggle on d={40} /></Row>
      <Row d={42} style={{borderBottom: 0}}><div>Gestão de Pessoas<Sm>Sem equivalência</Sm></div><Toggle on={false} d={56} /></Row>
    </Win>
    <KeyLine mode="dark" top={1270} size={46} d={70}>A validação final é da instituição.</KeyLine>
  </Stage>
);
const Funil = () => (
  <Stage mode="paper" foot={FOOT}>
    <Head mode="paper" size={104}>Cada lead com <Mark mode="paper" d={10}>dono, prazo</Mark> e próximo passo.</Head>
    <div style={{position: 'absolute', left: 60, width: 790, top: 800}}>
      <Step n={1} d={20} title="Dono" sub="Carla, consultora" />
      <Step n={2} d={40} title="Prazo" sub="Hoje, 16h" />
      <Step n={3} d={60} title="Próximo passo" sub="Enviar proposta de bolsa" />
    </div>
    <KeyLine mode="paper" top={1330} size={50} d={85}>Nenhum lead sem dono.</KeyLine>
  </Stage>
);
const Cta = () => {
  const p = useP(0, 16);
  return (
    <Stage mode="dark" foot={FOOT}>
      <div style={{position: 'absolute', left: 60, top: 420, display: 'flex', alignItems: 'center', gap: 22, opacity: p, transform: `scale(${0.9 + 0.1 * p})`, transformOrigin: 'left'}}>
        <Img src={staticFile('ingressa-symbol-white.svg')} style={{width: 120, height: 120}} />
        <div style={{fontFamily: 'Sora', fontWeight: 700, fontSize: 104, color: '#fff', letterSpacing: '-0.05em'}}>ingressa</div>
      </div>
      <Head mode="dark" size={140} top={640} d={8}>Veja <Acc mode="dark">funcionando</Acc>.</Head>
      <Rise d={24} style={{position: 'absolute', left: 60, top: 1040}}>
        <div style={{background: '#fff', color: C.navy, borderRadius: 60, padding: '30px 54px', fontFamily: 'Inter', fontWeight: 800, fontSize: 64, letterSpacing: '-0.04em'}}>Link na bio<span style={{color: C.amber}}>.</span></div>
      </Rise>
      <Cursor mode="dark" clicks={[70]} path={[[30, 640, 1260], [64, 330, 1100], [76, 330, 1100]]} />
    </Stage>
  );
};

export const SCENES_QUA: SceneDef[] = [
  {voice: '01-gancho', secs: 4.4, Comp: Hook}, {voice: '02-pergunta', secs: 4.0, Comp: Stake}, {voice: '03-conversa', secs: 6.0, Comp: Inbox},
  {voice: '04-proposta', secs: 4.5, Comp: Proposta}, {voice: '05-pre', secs: 7.2, Comp: Pre}, {voice: '06-funil', secs: 5.0, Comp: Funil}, {voice: '07-cta', secs: 4.0, Comp: Cta},
];
export const TOTAL_QUA = startsOf(SCENES_QUA)[SCENES_QUA.length];
export const ReelQua = makeReel(SCENES_QUA, 'voz');
