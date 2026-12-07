import { Banknote, Bell, BookOpen, Bot, Building2, FileText, GraduationCap, LineChart, ListChecks, Megaphone, Phone, RefreshCw, Route, Shuffle, Target, Users, Wallet, MessageCircle } from "lucide-react";

import agent from "../../assets/site/agent.webp";
import inbox from "../../assets/site/inbox.webp";
import crm from "../../assets/site/crm.webp";
import proposal from "../../assets/site/proposal.webp";

// The five subjects of the site. They feed the tabs of the home page (About), the "Recursos" panel of the header and one page each
// (/site/<slug>, TopicPage). Only what the system does today (docs: AGENTE-COMERCIAL, WHATSAPP-NUMEROS, BOLETOS, ANALYTICS,
// UNIVERSIDADES): no price, deadline, scholarship or result is promised here.
// items: [Icon, title, text, three short tags]; shot: a real screen of the system with example data (none: the page draws the icon).

export const TOPICS = [
  {
    slug: "captacao",
    title: "Captação e comercial",
    line: "IA que qualifica, proposta de bolsa e campanhas.",
    Icon: Bot,
    shot: agent,
    h1: "Do primeiro contato à proposta de bolsa, sem lead esquecido",
    sub: "A assistente atende a qualquer hora, o consultor recebe o lead com o resumo da conversa e envia a grade e a proposta sem sair do atendimento.",
    items: [
      [Bot, "IA que qualifica o lead", "Atende a qualquer hora e passa para o consultor com o resumo do que já foi dito.", ["Atende 24 h", "Resumo para o consultor", "Passa na hora certa"]],
      [Route, "Processo comercial guiado", "O consultor vê o próximo passo e a IA sugere a resposta, no jeito dele.", ["Próximo passo", "Resposta sugerida", "Jeito do consultor"]],
      [BookOpen, "Grades e proposta", "A grade do curso vai na conversa e o consultor gera a proposta de bolsa em poucos cliques.", ["Grade na conversa", "Proposta de bolsa", "Poucos cliques"]],
      [Megaphone, "Campanhas e acompanhamento", "Disparo em massa só para quem aceitou, com retomada de quem parou de responder.", ["Só quem aceitou", "Retomada", "Em massa"]],
    ],
    steps: [
      ["O lead chega por qualquer canal", "A assistente responde só com os cursos cadastrados e registra o interesse no CRM."],
      ["O consultor assume a conversa", "Ele vê o resumo, o próximo passo e uma resposta sugerida, e decide o que enviar."],
      ["A proposta vai na conversa", "A grade do curso e a proposta de bolsa saem pelo próprio atendimento."],
    ],
    faq: [
      ["A assistente fala de valores e bolsas?", "Ela fala só do que está cadastrado. Quando o assunto é valor, bolsa ou prazo, passa a conversa para o consultor."],
      ["Quem recebe as campanhas em massa?", "Só os contatos que aceitaram receber mensagens. Quem parou de responder pode ser retomado depois."],
    ],
  },
  {
    slug: "whatsapp",
    title: "Números de WhatsApp",
    line: "Número oficial da Meta e WhatsApp por QR Code.",
    Icon: MessageCircle,
    shot: inbox,
    h1: "O número oficial e o QR Code trabalhando juntos",
    sub: "Dispare pelo número oficial da Meta e continue a conversa no WhatsApp do polo, com o histórico inteiro, na mesma caixa de entrada.",
    items: [
      [Phone, "Número oficial da Meta", "Dispare pelo número oficial e deixe a resposta cair em outro número do polo.", ["Disparo oficial", "Resposta em outro número", "Por polo"]],
      [Shuffle, "Do oficial para o QR Code", "A conversa passa do número oficial para o WhatsApp por QR Code, com o histórico.", ["Mesma conversa", "Com histórico", "Sem perder o lead"]],
    ],
    steps: [
      ["Conecte os números", "O número oficial entra pelo login da Meta e os outros por QR Code, na tela de Conexões."],
      ["Comece pelo oficial", "Modelos aprovados pela Meta abrem a conversa com quem aceitou receber."],
      ["Atenda onde for melhor", "A resposta pode cair em outro número do polo, e a conversa segue com o histórico."],
    ],
    faq: [
      ["Quem paga a taxa da Meta?", "A taxa por conversa da API oficial é cobrada pela Meta e repassada à parte, fora do valor do plano."],
      ["Vários atendentes podem usar o mesmo número?", "Sim. Vários números ficam na mesma caixa de entrada, e um número pode ter vários atendentes."],
    ],
  },
  {
    slug: "cobranca",
    title: "Cobrança",
    line: "Taxa de matrícula com Pix e boletos dos alunos.",
    Icon: Wallet,
    shot: proposal,
    h1: "A taxa de matrícula cobrada dentro da conversa",
    sub: "O consultor gera a cobrança com Pix pela plataforma, o polo decide o repasse e os boletos dos alunos saem por WhatsApp, conferidos antes do envio.",
    items: [
      [Banknote, "Taxa de matrícula automática", "O consultor gera o boleto com Pix; se o polo repassar um valor, ele cai na hora na conta do consultor.", ["Boleto com Pix", "Divisão automática", "O polo decide o repasse"]],
      [FileText, "Boletos dos alunos", "Envio dos boletos de cada polo, por WhatsApp, com conferência antes de sair.", ["Por polo", "Por WhatsApp", "Conferência antes de sair"]],
    ],
    steps: [
      ["O consultor gera a cobrança", "A taxa da proposta vira um boleto com Pix, pronto para enviar ao aluno."],
      ["O polo decide o repasse", "Se houver repasse ao consultor, o valor cai na conta dele quando o aluno paga."],
      ["Os boletos dos alunos saem por polo", "A equipe confere a lista e envia por WhatsApp."],
    ],
    faq: [
      ["Taxa que o aluno não pagou gera cobrança da plataforma?", "Não. A plataforma só cobra sobre a taxa de matrícula paga."],
      ["O consultor precisa sair da conversa para cobrar?", "Não. A cobrança é gerada e enviada no próprio atendimento."],
    ],
  },
  {
    slug: "alunos",
    title: "Alunos e tutoria",
    line: "Ambientação, retenção, rematrícula e avisos.",
    Icon: GraduationCap,
    h1: "Cada aluno acompanhado pelo tutor certo",
    sub: "Quem está entrando passa pela ambientação em etapas, quem some recebe atenção, e os avisos de atividade e prova saem pelo número da tutoria.",
    items: [
      [ListChecks, "Ambientação acompanhada", "Quem está entrando é acompanhado em etapas, com prazo para o tutor.", ["Etapas", "Prazo para o tutor", "Quem está entrando"]],
      [Users, "Retenção", "Aviso ao tutor e mensagem para o aluno que ficou um tempo sem falar.", ["Aviso ao tutor", "Mensagem ao aluno", "Tempo sem falar"]],
      [RefreshCw, "Rematrícula", "Campanha para quem precisa renovar, dentro do prazo.", ["Campanha", "Dentro do prazo", "Quem precisa renovar"]],
      [Bell, "Atividades e provas", "Aviso de atividade e lembrete de prova no número da tutoria.", ["Aviso de atividade", "Lembrete de prova", "Número da tutoria"]],
    ],
    steps: [
      ["O aluno é matriculado", "Ele passa para a tutoria ligado ao tutor certo, com as etapas da ambientação."],
      ["O tutor acompanha", "Quem fica um tempo sem falar aparece para o tutor, com a mensagem pronta."],
      ["A rematrícula não fica para depois", "Quem precisa renovar recebe a campanha dentro do prazo."],
    ],
    faq: [
      ["Os avisos saem de qual número?", "Do número da tutoria, separado do número do comercial."],
      ["O tutor sabe quem está se afastando?", "Sim. Ele recebe um aviso quando o aluno fica um tempo sem falar."],
    ],
  },
  {
    slug: "gestao",
    title: "Gestão do polo",
    line: "Metas, equipe, funil e a IA que observa o time.",
    Icon: LineChart,
    shot: crm,
    h1: "O polo inteiro num painel, sem planilha",
    sub: "A meta do semestre e o ritmo de cada polo, a fila e o desempenho de cada consultor e a leitura das conversas pela IA, no mesmo lugar.",
    items: [
      [LineChart, "IA que observa o time", "Mostra onde converte, onde para e por que se perde matrícula.", ["Onde converte", "Onde para", "Por que perde"]],
      [Target, "Metas e ritmo", "A meta do semestre de cada polo, o ritmo esperado e a previsão.", ["Meta do semestre", "Ritmo esperado", "Previsão"]],
      [Users, "Equipe do polo", "Consultores e tutores, cada um com a sua fila e o seu desempenho.", ["Consultores", "Tutores", "Fila de cada um"]],
      [Building2, "Mais de uma universidade", "O mesmo sistema atende as universidades do grupo, cada uma com a sua marca.", ["Marca de cada uma", "Mesmo sistema", "Grupo"]],
    ],
    steps: [
      ["Defina a meta de cada polo", "A meta do semestre vira o ritmo esperado de cada semana."],
      ["Acompanhe o funil", "Veja em que etapa cada lead está e onde a matrícula para."],
      ["Saiba o que treinar", "A IA lê as conversas e mostra onde o time converte e onde perde."],
    ],
    faq: [
      ["Cada consultor vê os números dos outros?", "Não. Cada perfil vê o que precisa: a coordenação vê os seus polos e o consultor vê o próprio desempenho."],
      ["Atende mais de uma universidade?", "Sim. O mesmo sistema atende as universidades do grupo, cada uma com a sua marca."],
    ],
  },
];

export const topicOf = (slug) => TOPICS.find((t) => t.slug === slug) || null;
