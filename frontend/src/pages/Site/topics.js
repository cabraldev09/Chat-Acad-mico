import React from "react";
import {
  BadgeCheck, Bell, BellRing, Bot, CalendarClock, CalendarDays, CircleDollarSign, Coins, FileText, Flame, GraduationCap, HeartHandshake, Inbox,
  Landmark, LayoutDashboard, Layers, ListChecks, ListTodo, Magnet, Megaphone, MessagesSquare, QrCode, Receipt, RefreshCw, Route, Eye,
  Building2, Share2, Smile, Target, Users,
} from "lucide-react";

import { WhatsAppBrand } from "../../icons/brands";
import agent from "../../assets/site/agent.webp";
import inbox from "../../assets/site/inbox.webp";
import connections from "../../assets/site/connections.webp";
import crm from "../../assets/site/crm.webp";
import flows from "../../assets/site/flows.webp";
import proposal from "../../assets/site/proposal.webp";
import stats from "../../assets/site/stats.webp";
import billets from "../../assets/site/billets.webp";
import tutoring from "../../assets/site/tutoring.webp";
import campaigns from "../../assets/site/campaigns.webp";
import posts from "../../assets/site/posts.webp";

// The six subjects of the site. They feed the tabs of the home page (Features), the "Recursos" panel of the header and one page each
// (/site/<slug>, TopicPage). Only what the system does today (docs: AGENTE-COMERCIAL, WHATSAPP-NUMEROS, BOLETOS, ANALYTICS, PUBLICACOES,
// TAREFAS-E-AVISOS, UNIVERSIDADES): no price, deadline, scholarship or result is promised here.
// Icon: the mark of the subject (tabs, menu, page); items: [Icon, title, text, three short tags] (the home page shows the first four);
// shot: a screen of the system with example data; more: other screens of the subject, [image, caption]; brands: the platforms the subject
// connects to, by the keys of sections/Integrations.js (shown with their real logos).

// the WhatsApp mark in the color of the text, so it sits in the tabs and the menu like the other icons
const WhatsAppGlyph = ({ size = 18, ...rest }) => <WhatsAppBrand size={size} style={{ fill: "currentColor" }} {...rest} />;

export const TOPICS = [
  {
    slug: "captacao",
    title: "Captação e comercial",
    line: "IA que qualifica, proposta de bolsa e campanhas.",
    Icon: Magnet,
    shot: agent,
    more: [[crm, "Funil de matrículas com o próximo passo de cada lead"], [proposal, "Proposta de bolsa montada na conversa"], [campaigns, "Campanhas só para quem aceitou receber"]],
    h1: "Do primeiro contato à proposta de bolsa, sem lead esquecido",
    sub: "A assistente atende a qualquer hora, o consultor recebe o lead com o resumo da conversa e envia a grade e a proposta sem sair do atendimento.",
    items: [
      [Bot, "IA que qualifica o lead", "Atende a qualquer hora e passa para o consultor com o resumo do que já foi dito.", ["Atende 24 h", "Resumo para o consultor", "Passa na hora certa"]],
      [Route, "Processo comercial guiado", "O consultor vê o próximo passo e a IA sugere a resposta, no jeito dele.", ["Próximo passo", "Resposta sugerida", "Jeito do consultor"]],
      [FileText, "Grades e proposta", "A grade do curso vai na conversa e o consultor gera a proposta de bolsa em poucos cliques.", ["Grade na conversa", "Proposta de bolsa", "Poucos cliques"]],
      [Megaphone, "Campanhas e acompanhamento", "Disparo em massa só para quem aceitou, com retomada de quem parou de responder.", ["Só quem aceitou", "Retomada", "Em massa"]],
      [ListTodo, "Tarefas e lead parado", "Cada lead tem a próxima tarefa com prazo; quem para de responder recebe as retomadas automáticas.", ["Tarefa com prazo", "Retomada automática", "Nada esquecido"]],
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
    line: "Número oficial da Meta, WhatsApp por QR Code e os outros canais.",
    Icon: WhatsAppGlyph,
    shot: connections,
    more: [[inbox, "Uma caixa de entrada para os dois números"], [flows, "Fluxo de atendimento montado em blocos"]],
    brands: ["whatsapp", "instagram", "messenger", "telegram"],
    h1: "O número oficial e o QR Code trabalhando juntos",
    sub: "Dispare pelo número oficial da Meta e continue a conversa no WhatsApp do polo, com o histórico inteiro, na mesma caixa de entrada.",
    items: [
      [BadgeCheck, "Número oficial da Meta", "Dispare pelo número oficial e deixe a resposta cair em outro número do polo.", ["Disparo oficial", "Resposta em outro número", "Por polo"]],
      [QrCode, "Do oficial para o QR Code", "A conversa passa do número oficial para o WhatsApp por QR Code, com o histórico.", ["Mesma conversa", "Com histórico", "Sem perder o lead"]],
      [Flame, "Aquecimento e limites", "O número por QR Code ganha ritmo aos poucos, com limite de envios automáticos por dia e aviso à gestão perto do limite.", ["Aquecimento", "Limite por dia", "Aviso perto do limite"]],
      [Inbox, "Os outros canais juntos", "As mensagens do Instagram, do Messenger e do Telegram caem na mesma caixa de entrada.", ["Instagram", "Messenger", "Telegram"]],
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
    line: "Os boletos das mensalidades, tirados do SIAA e enviados ao aluno pelo WhatsApp, e a taxa de matrícula com Pix.",
    Icon: Receipt,
    shot: billets,
    more: [[proposal, "A taxa sai da proposta, dentro da conversa"]],
    brands: ["pix"],
    h1: "As mensalidades do SIAA chegam ao aluno pelo WhatsApp",
    sub: "O sistema lê os boletos das mensalidades que a instituição emite no SIAA, confere cada um com o aluno e envia pelo WhatsApp. A taxa de matrícula sai com Pix dentro da própria conversa.",
    items: [
      [FileText, "Boletos das mensalidades, do SIAA ao aluno", "O sistema lê a relação e os PDFs dos boletos das mensalidades emitidos no SIAA, liga cada boleto ao aluno certo e envia pelo WhatsApp do tutor, depois da sua aprovação.", ["Mensalidades do SIAA", "Conferência aluno a aluno", "Envio pelo WhatsApp"]],
      [QrCode, "Taxa de matrícula com Pix", "O consultor gera o boleto com Pix; se o polo repassar um valor, ele cai na hora na conta do consultor.", ["Boleto com Pix", "Divisão automática", "O polo decide o repasse"]],
      [CircleDollarSign, "Taxa acompanhada até o pagamento", "A tarefa de cobrança fica aberta até a taxa ser paga e fecha sozinha quando o pagamento cai.", ["Tarefa de cobrança", "Fecha sozinha", "Sem planilha"]],
    ],
    steps: [
      ["Os boletos saem do SIAA", "A relação e os PDFs das mensalidades de cada polo entram no sistema, que liga cada boleto ao aluno."],
      ["Você confere e aprova", "A lista do mês aparece por polo, com o que falta ajustar. Nada é enviado sem a sua aprovação."],
      ["O aluno recebe pelo WhatsApp", "Cada boleto sai pelo WhatsApp do tutor do aluno, numa fila espaçada."],
    ],
    faq: [
      ["De onde vêm os boletos das mensalidades?", "Do SIAA. A instituição emite os boletos lá, e o sistema lê a relação e os PDFs de cada polo para enviar ao aluno."],
      ["Algum boleto sai sem conferência?", "Não. Os boletos do mês só saem depois que o lote de cada polo é aprovado."],
      ["Taxa que o aluno não pagou gera cobrança da plataforma?", "Não. A plataforma só cobra sobre a taxa de matrícula paga."],
      ["O consultor precisa sair da conversa para cobrar a taxa?", "Não. A cobrança é gerada e enviada no próprio atendimento."],
    ],
  },
  {
    slug: "alunos",
    title: "Alunos e tutoria",
    line: "Ambientação, risco de evasão, rematrícula, NPS e avisos.",
    Icon: GraduationCap,
    shot: tutoring,
    h1: "Cada aluno acompanhado pelo tutor certo",
    sub: "Quem está entrando passa pela ambientação em etapas, quem some recebe atenção, e os avisos de atividade e prova saem pelo número da tutoria.",
    items: [
      [ListChecks, "Ambientação acompanhada", "Quem está entrando é acompanhado em etapas, com prazo para o tutor.", ["Etapas", "Prazo para o tutor", "Quem está entrando"]],
      [HeartHandshake, "Risco de evasão", "Cada aluno recebe uma nota de risco, e quem ficou um tempo sem falar aparece para o tutor com a mensagem pronta.", ["Nota de risco", "Aviso ao tutor", "Mensagem pronta"]],
      [RefreshCw, "Rematrícula", "Campanha para quem precisa renovar, dentro do prazo.", ["Campanha", "Dentro do prazo", "Quem precisa renovar"]],
      [Bell, "Atividades e provas", "Aviso de atividade e lembrete de prova no número da tutoria.", ["Aviso de atividade", "Lembrete de prova", "Número da tutoria"]],
      [Smile, "Satisfação (NPS)", "Nota baixa na pesquisa vira tarefa para o tutor e aviso para a gestão.", ["Pesquisa", "Tarefa ao tutor", "Aviso à gestão"]],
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
    line: "Metas, equipe, funil, custo por matrícula e a IA que observa o time.",
    Icon: LayoutDashboard,
    shot: stats,
    more: [[crm, "O funil de matrículas de cada polo"]],
    brands: ["openai", "gemini", "claude"],
    h1: "O polo inteiro num painel, sem planilha",
    sub: "A meta do semestre e o ritmo de cada polo, a fila e o desempenho de cada consultor e a leitura das conversas pela IA, no mesmo lugar.",
    items: [
      [Eye, "IA que observa o time", "Mostra onde converte, onde para e por que se perde matrícula, e sugere o treinamento de cada pessoa.", ["Onde converte", "Onde para", "Treinamento sugerido"]],
      [Target, "Metas e ritmo", "A meta do semestre de cada polo, o ritmo esperado e a previsão.", ["Meta do semestre", "Ritmo esperado", "Previsão"]],
      [Users, "Equipe do polo", "Consultores e tutores, cada um com a sua fila e o seu desempenho.", ["Consultores", "Tutores", "Fila de cada um"]],
      [Coins, "Custo por matrícula", "O gasto com anúncios, com a Meta e com a IA dividido pelas matrículas confirmadas no período.", ["Anúncios", "Meta e IA", "Por matrícula"]],
      [Landmark, "Mais de uma universidade", "O mesmo sistema atende as universidades do grupo, cada uma com a sua marca.", ["Marca de cada uma", "Mesmo sistema", "Grupo"]],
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
  {
    slug: "redes",
    title: "Redes sociais",
    line: "Postagens agendadas no Instagram, na Página do Facebook e no TikTok.",
    Icon: CalendarClock,
    shot: posts,
    brands: ["instagram", "facebook", "tiktok"],
    h1: "As postagens do polo agendadas, num calendário só",
    sub: "Monte a publicação uma vez, escolha as redes e o horário, e o sistema publica no Instagram, na Página do Facebook e no TikTok. Quem comenta pode virar conversa.",
    items: [
      [CalendarDays, "Calendário da semana", "As agendadas, os rascunhos e as que falharam, na semana ou em lista, com filtro por rede.", ["Semana ou lista", "Rascunhos à parte", "Filtro por rede"]],
      [Share2, "Uma publicação, várias redes", "Marque as contas do Instagram, as Páginas e o TikTok; cada rede pode ter a sua legenda e a sua prévia.", ["Várias contas", "Legenda por rede", "Prévia de cada rede"]],
      [Layers, "Feed, carrossel, Reels e Stories", "O tipo sai dos arquivos: uma imagem, um vídeo vira Reels, de 2 a 10 viram carrossel, ou Story. O primeiro comentário sai junto.", ["Carrossel", "Reels e Stories", "Primeiro comentário"]],
      [MessagesSquare, "Comentário vira conversa", "Quem comenta a palavra combinada no post recebe a resposta pública e a mensagem privada, e o fluxo começa quando responde.", ["Palavra-chave", "Resposta pública", "Mensagem privada"]],
      [BellRing, "Novas tentativas e aviso de falha", "Se a rede recusar, o sistema tenta de novo e avisa quem criou e a gestão do polo, com o motivo.", ["Novas tentativas", "Aviso no sino", "Nunca publica duas vezes"]],
      [Building2, "Cada polo com as suas contas", "A coordenação vê e agenda só as publicações e as contas dos seus polos.", ["Por polo", "Coordenação", "Administração"]],
    ],
    steps: [
      ["Conecte as contas", "O Instagram e as Páginas entram pelo login da Meta e o TikTok pelo login do TikTok, em Publicações."],
      ["Monte a publicação", "Escolha as redes, os arquivos, a legenda de cada uma, o primeiro comentário e o dia e a hora."],
      ["O sistema publica", "No horário, o post sai em cada rede; o que falhar aparece com o motivo e o botão para tentar de novo."],
    ],
    faq: [
      ["Quem pode agendar as postagens?", "A administração e a coordenação. A coordenação vê e muda só as publicações e as contas dos seus polos."],
      ["A tela mostra curtidas e alcance?", "Não. Ela prepara, agenda e acompanha a saída de cada post; os números de alcance continuam nas próprias redes."],
    ],
  },
];

export const topicOf = (slug) => TOPICS.find((t) => t.slug === slug) || null;
