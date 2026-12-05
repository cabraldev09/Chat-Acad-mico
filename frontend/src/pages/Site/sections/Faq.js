import React, { useRef, useState } from "react";

const FAQ = [
  ["Como funciona a automação de comentários no Instagram?", "Você define a palavra-chave. Quem comenta recebe o Direct na hora, com botões de link, e pode ser exigido que a pessoa siga o perfil antes de receber. Dá para responder o comentário automaticamente e variar o texto para não parecer robô. Quem responde vira lead no CRM, e o agente de IA continua a conversa."],
  ["Dá para agendar posts no Instagram e no Facebook?", "Dá. Reels, carrosséis, imagens e stories ficam agendados no calendário e são publicados na hora marcada, sem abrir o app. Você pode ligar uma automação de comentário ao post antes de ele ir ao ar."],
  ["Para quem é a Plataforma Ingressa?", "Para mantenedores de polo de faculdade EAD e semipresencial e para as suas equipes de captação, tutoria e coordenação: do primeiro contato do futuro aluno até a matrícula e o acompanhamento do estudante."],
  ["Consigo acompanhar as metas do meu polo?", "Sim. A gestão vê a meta do semestre de cada polo, o ritmo esperado e a previsão, e cada consultor vê o próprio desempenho. Cada consultor atende a fila do polo a que pertence."],
  ["Dá para atender mais de uma universidade no mesmo sistema?", "Dá. Um sistema só atende as universidades do grupo, cada uma com a sua marca, o seu nome nas mensagens e as suas páginas públicas."],
  ["Funciona com a API oficial do WhatsApp?", "Sim. Você conecta o número do WhatsApp Business pela API oficial (Cloud API) da Meta. As conversas de Instagram e Messenger entram pelas integrações oficiais da Meta, e o Telegram pelo bot que você cria."],
  ["A assistente virtual inventa informação?", "Não. Ela só fala dos cursos que estão cadastrados no seu sistema e responde dados da instituição com o que a sua equipe aprovou. Quando não sabe, diz que vai confirmar, registra a dúvida para a equipe e passa a conversa para uma pessoa. Valores, bolsas e prazos não são prometidos pela assistente."],
  ["A proposta mostra quanto o aluno vai pagar até o fim do curso?", "Mostra. Além da mensalidade com a bolsa, a proposta traz a previsão semestre a semestre até a formatura, com o reajuste mínimo e o máximo das regras da instituição. Nos cursos parcelados, mostra o valor total, a taxa de certificação e as formas de pagamento."],
  ["O sistema prevê quando o aluno se forma?", "Prevê. Depois da análise acadêmica, o sistema mostra a previsão de conclusão em uma faixa, do mínimo ao máximo de semestres, e o prazo de término do curso. Se o calendário oficial ainda não estiver cadastrado, as datas aparecem como projetadas, e o aviso diz que são estimadas. O aluno vê a situação no Portal do Aluno, e a coordenação pode revisar à mão."],
  ["Como funciona a cobrança da taxa de matrícula?", "A taxa da proposta vira um boleto com Pix pela Efí. O consultor gera a cobrança pela Plataforma Ingressa e o polo decide se repassa um valor a ele. Quando o aluno paga, esse valor cai na hora, direto na conta Efí do consultor, e o polo fica com o restante. O pagamento é confirmado sozinho e o consultor recebe o aviso. Para gerar a cobrança, o lead precisa ter CPF."],
  ["Quanto a plataforma cobra na taxa de matrícula?", "A Plataforma Ingressa cobra 7,82% por taxa de matrícula paga. Taxa que o aluno não pagou não gera cobrança."],
  ["Preciso de uma chave de inteligência artificial?", "A assistente usa um provedor de IA de sua escolha. A chave pode ser sua (guardada com criptografia) ou a do ambiente, e o consumo aparece em um painel com limite diário."],
  ["A equipe consegue assumir uma conversa?", "A qualquer momento. A assistente passa para o consultor do polo certo, com o resumo do que já foi conversado, e a conversa segue no mesmo lugar. Fora do horário, o lead entra na fila com prioridade."],
  ["Dá para testar antes de ligar para os alunos?", "Dá. Existe um modo de teste em que você conversa como se fosse um lead, vê o que a assistente decidiu em cada mensagem e corrige as respostas. Nada é enviado a ninguém e nenhum lead é criado."],
  ["Como ficam os dados das pessoas?", "Os dados ficam em ambiente protegido, com perfis de acesso por função e histórico de alterações. Você pode pedir a exclusão dos dados a qualquer momento. Veja a Política de Privacidade e a página de exclusão de dados."],
  ["Quanto custa?", "Os planos vão de R$ 497 a R$ 1.897 por mês, mais a implantação, e o Gestão Completa é sob consulta. O que muda é o número de usuários, polos, números de WhatsApp e os módulos. A taxa da Meta por conversa da API oficial é repassada à parte."],
];

const Faq = () => {
  const [open, setOpen] = useState(0);
  const heights = useRef({});
  return (
    <section id="perguntas" className="sl-faq-sec">
      <div className="st-wrap">
        <div className="sl-head sl-rv"><span className="sl-eb">Perguntas</span><h2 className="sl-h2">Dúvidas frequentes</h2><p className="sl-sub">Respostas rápidas sobre os canais, a assistente, a proposta e a contratação.</p></div>
        <div className="sl-faq">
          {FAQ.map(([q, a], i) => (
            <div key={q} className={`sl-q ${open === i ? "open" : ""}`}>
              <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}><span>{q}</span><span className="i" aria-hidden="true" /></button>
              <div className="sl-qa" style={{ maxHeight: open === i ? (heights.current[i] || 400) : 0 }} ref={(el) => { if (el) heights.current[i] = el.scrollHeight; }}><p>{a}</p></div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default Faq;
