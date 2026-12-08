# Ingressa Vendas: prospecção de mantenedores (B2B)

A Ingressa vende o sistema para mantenedores de polos de ensino. Para isso ela usa **um ambiente próprio do sistema**, o "Ingressa
Vendas": mesmo código, banco e número próprios, separado da operação e dos clientes (`docs/AMBIENTES-POR-CLIENTE.md`).

O caminho de um mantenedor:

1. Recebe um **modelo aprovado** do WhatsApp oficial (campanha), com o nome dele e o da instituição.
2. Se responde, conversa com o agente de IA **Prospecção B2B**, que:
   - confere se fala com quem decide (se não, pede o nome e o contato de quem decide, anota no lead e encerra agradecendo);
   - entende o cenário, uma pergunta por vez (quantos polos, como capta e atende hoje, o que mais pesa);
   - apresenta o sistema ligando o que a pessoa contou aos recursos, só com o que está na base de conhecimento;
   - propõe uma **demonstração**, marca o dia e o horário (tarefa no CRM) e passa a conversa para o vendedor, com o resumo.
3. "Não tenho interesse", "número errado" ou "SAIR" (a mensagem inteira) registram o pedido para sair: a pessoa recebe a confirmação e não
   entra mais em campanhas (`SafetyServices/SendGuard.ts`, `OPT_OUT`). Frases mais longas ficam com o agente, que agradece e encerra.

O agente nunca usa emoji, faz uma pergunta por vez, não inventa preço, prazo, número ou resultado e, se perguntarem, diz que é o
assistente virtual da empresa.

## A área "Prospecção" (a tela do dono)

Na instalação Ingressa Vendas (`INSTALL_KIND=ingressa_vendas` no `.env` dela; com `deploy/tenants/novo-cliente.sh <cliente> --tipo
ingressa_vendas` já nasce assim) o menu da gestão ganha **CRM › Prospecção** (`/prospeccao`). Em qualquer outra instalação a área não
existe (a API responde 404 e o item some do menu). A tela junta o que está espalhado:

- **Para começar:** o que falta, com o link da tela onde se resolve: preparar o ambiente (botão **Preparar**, só a administração: roda o
  mesmo seed de `scripts/seed-ingressa-vendas.js`, sem enviar nada), chave de IA, número oficial, agente ligado, envio de modelos e de
  marketing liberados (em Configurações, só a administração: têm custo na Meta) e mantenedores com base legal.
- **Resultados:** mantenedores no funil, com base legal, mensagens enviadas pelas campanhas do agente, quantos responderam e demonstrações
  marcadas; e quantos há em cada etapa.
- **Primeiro contato:** importar a planilha (CRM), **Criar a lista da campanha** (uma lista com os mantenedores do funil em etapas abertas;
  nada é enviado) e ir para Campanhas para criar a campanha com o modelo aprovado e o agente em "Quem atende as respostas".
- **Mantenedores:** os 50 mais recentes do funil, por etapa, com instituição, cargo, cidade, polos, último contato, quem respondeu e a
  próxima demonstração.

Rotas: `GET /prospeccao`, `GET /prospeccao/mantenedores` (gestão) e `POST /prospeccao/preparar` (administração). A lista de campanha
aceita `pipelineId` (`POST /contact-lists/from-leads`).

## O que é código

| Parte | Onde |
|---|---|
| Modelo de agente genérico "Prospecção B2B" (galeria de modelos; fora do pacote automático de toda instalação) | `backend/src/services/FlowServices/AgentTemplates.ts` (`B2B_TEMPLATE_KEY`) |
| Agendamento do tipo `demonstracao`, ao lado de `ligacao` e `visita` (tarefa "Demonstração marcada pelo agente de IA") | `backend/src/services/AiServices/Booking.ts` |
| Agente sem lista de cursos (`persona.catalog = false`): o catálogo e a correção de curso inventado ficam de fora | `backend/src/services/AiServices/RunAiAgent.ts` |
| O que o agente descobre (instituição, cargo, quantidade de polos...) vai para os campos próprios do lead com o mesmo código, só os vazios | `backend/src/services/AiServices/Tools.ts` (`applyToLead`) |
| Importação com campos próprios, funil e base legal | `backend/src/controllers/LeadController.ts` (`importLeads`), `backend/src/services/CrmServices/LeadImport.ts` |
| Variáveis de modelo `instituicao` e `cargo` | `backend/src/services/CampaignServices/Templates.ts` |
| Seed do ambiente (funil, campos, agente e base de conhecimento) | `backend/scripts/seed-ingressa-vendas.js` e `backend/src/services/SystemServices/IngressaVendas.ts` |

## O que o seed cria

`node scripts/seed-ingressa-vendas.js` (pasta `backend`, depois do `npm run build`; no contêiner, em `/app/backend`). Roda **só no
ambiente da Ingressa Vendas**, à mão. Pode rodar de novo: cria só o que falta e não mexe no que a equipe mudou. Não envia mensagem, não
fala com a Meta e não tem segredo.

- Funil **Mantenedores**: Novo, Contato feito, Falou com o decisor, Demonstração marcada, Proposta, Fechado (ganho) e Perdido. Não vira o
  funil padrão: na importação, escolha "Mantenedores".
- Campos próprios (CRM › Configurações › Campos e listas): `instituicao`, `cargo`, `cidade` e `quantidade_polos` (número).
- Agente **Prospecção B2B – Ingressa**, desligado e sem número, com marcar horário, adicionar nota e encerrar sozinho ligados (nada de
  curso, polo ou mover etapa), e a base de conhecimento: o que o sistema faz, para quem, dores que resolve, planos e valores (os mesmos de
  `docs/PLANOS.md`; um teste compara), implantação, dados e LGPD, e perguntas frequentes (teste grátis, fidelidade: "combinado com um
  especialista").
- Sem empresa configurada (Configurações › Empresa e marca) o seed para com aviso e não cria nada.

Se os valores de `docs/PLANOS.md` mudarem, atualize o texto "Planos e valores" no agente (Base de conhecimento) e em
`IngressaVendas.ts`; o seed não troca um texto que já existe.

## Modelo da Meta sugerido

Enviado para aprovação **à mão**, pela equipe da Ingressa, em Configurações › Modelos da Meta (ou no gerenciador da Meta).

- Nome: `ingressa_apresentacao_mantenedor`
- Categoria: **Marketing** (é uma apresentação comercial; a Meta recusaria como Utilidade)
- Idioma: português (Brasil), `pt_BR`
- Corpo:

> Olá, {{1}}. Aqui é da Ingressa, sistema de atendimento e captação para polos de ensino. Ajudamos quem mantém polos, como {{2}}, a responder todos os interessados no WhatsApp e acompanhar cada matrícula em um só lugar. Posso te mostrar em poucos minutos como funciona?

- Exemplos das variáveis: {{1}} = "Ana", {{2}} = "Rede Saber"
- Botões de resposta rápida: **Quero conhecer** e **Não tenho interesse**

Na campanha, {{1}} = `primeiro_nome` e {{2}} = `instituicao`. Sem a instituição no lead, {{2}} vira "sua instituição" (o envio nunca
quebra por variável vazia; `cargo` vazio vira "responsável").

## Passo a passo

1. **Criar o ambiente.** Pelo procedimento de `docs/AMBIENTES-POR-CLIENTE.md` (feito pelo dono, no servidor). Ex.:
   `deploy/tenants/novo-cliente.sh <cliente> --email <admin> --plano completo` (o nome do cliente segue as regras do script).
2. **Empresa.** Configurações › Empresa e marca: nome "Ingressa", logo, fuso. O agente se apresenta com esse nome.
3. **Número oficial.** Conexões › WhatsApp oficial (`docs/WHATSAPP-NUMEROS.md`). Use um número só para a prospecção.
4. **Chave de IA.** Agentes de IA › Chave de IA. Defina o teto de gasto em Configurações › Limites e orçamento.
5. **Preparar.** Em CRM › Prospecção, botão **Preparar** (ou `node scripts/seed-ingressa-vendas.js` no ambiente da Ingressa Vendas). Confira o funil, os campos e o agente.
6. **Revisar o agente.** Em Agentes de IA › Prospecção B2B – Ingressa: leia as instruções e a base de conhecimento; em Interações, confira
   o horário de atendimento (as demonstrações só são marcadas dentro dele) e quem recebe a tarefa (o dono do lead).
7. **Importar a base.** CRM › Importar leads, com cabeçalho: `nome;telefone;email;instituicao;cargo;cidade;quantidade_polos`. Escolha o
   funil **Mantenedores** e a **base legal**:
   - *Contato profissional com legítimo interesse*: contato profissional da pessoa no papel de gestora (dado público ou fornecido por
     ela nesse papel), para oferecer algo ligado à atividade dela. Guarde de onde veio a base.
   - *Consentimento*: a pessoa autorizou receber mensagens (formulário, evento, cadastro).
   - Sem base legal, o lead entra no CRM mas **não recebe campanha** (a campanha confere `Contacts.consentAt`).
   - Quem já pediu para sair continua de fora: a importação nunca desfaz o pedido. Só a gestão (admin e coordenação) marca a base legal.
8. **Aprovar o modelo.** Envie o modelo acima para aprovação e espere o "Aprovado".
9. **Ligar o agente.** Em Agentes de IA › Prospecção B2B – Ingressa, deixe a chave em **Ligado** (a campanha só oferece agentes ligados).
   Não precisa marcar o número da prospecção em "Conexões em que atende": a campanha entrega a ele as conversas de quem respondeu.
   Atenção: ligado e **sem nenhuma conexão marcada**, ele também atende as conexões que não têm outro agente. Se o número recebe outras
   conversas que não devem ir para ele, marque nele uma conexão que não recebe conversas, ou ligue outro agente no número.
10. **Criar a campanha.** Campanhas › Nova campanha: público a partir dos leads do funil Mantenedores, mensagem = o modelo aprovado
    ({{1}} `primeiro_nome`, {{2}} `instituicao`), envio pelo número oficial. Em **Quem atende as respostas**, escolha **Um agente de IA** e
    o agente **Prospecção B2B – Ingressa**. Em "O que ele deve fazer", escreva o que vale só para esta campanha (opcional). Quem responder
    nos 7 dias seguintes ao envio conversa com o próprio agente, com todas as ferramentas dele (marcar demonstração, anotar, encerrar), a
    base de conhecimento e os limites, e com o objetivo e as instruções da campanha somados às instruções dele
    (`CampaignServices/ReplyAgent.ts`). A conversa fica com ele por 7 dias depois da resposta; depois, ou quando ele passa para a equipe,
    segue o atendimento de sempre do número.
11. **Testar antes de disparar.** Primeiro pelo botão **Testar** do agente (nada é gravado). Depois uma campanha para uma lista só com o seu
    número (`docs/IMPLANTACAO.md`, item 6): responda "Quero conhecer", siga até marcar a demonstração e confira a tarefa no CRM; repita
    respondendo "Não tenho interesse" e confira que o contato ficou marcado como "não receber".

## Testes

- `backend/tests/channels/b2b-prospect.test.ts`: modelo do agente, tipo demonstração, palavras de saída, variáveis `instituicao` e `cargo`.
- `backend/tests/channels/lead-import-b2b.test.ts`: permissão (403), base legal, opt-out preservado, campos próprios.
- `backend/tests/channels/ingressa-seed.test.ts`: o seed roda duas vezes sem duplicar, os planos batem com `docs/PLANOS.md` e o modelo da
  Meta está neste arquivo.
- `backend/scripts/ai-agent.test.js`: agente com `catalog = false` sem lista de cursos.
- `backend/scripts/channels-e2e.js` (importação ponta a ponta: 403 do consultor, base legal no contato, opt-out e campos próprios; campanha
  com o agente de prospecção: só ele responde quem respondeu à campanha, sem estar ligado no número, grava a nota e marca a demonstração,
  não responde fora da janela nem depois de "Não tenho interesse").
- `backend/scripts/ai-agent.test.js` (casos "campaign: ..."): o agente da campanha atende com o prompt e o objetivo da campanha, sem chave
  passa para a equipe, "não tenho interesse" encerra sem chamar o modelo.
