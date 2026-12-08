# Agente comercial de graduação ("Comercial") e agente de atendimento

Modelo de agente de IA desenhado em blocos (o mesmo quadro do chatbot) que atende leads de graduação, consulta dados acadêmicos reais,
mantém o CRM sozinho e entrega o lead ao consultor com um resumo. Chave do modelo: `graduacao_comercial_cruzeiro`.

## Um só agente
- **Comercial** (`graduacao_comercial_cruzeiro`): faz toda a qualificação, tira as dúvidas do curso e, na hora da proposta, passa ao consultor do polo, que gera a proposta comercial. **Também é a porta de entrada de quem já é aluno**: quando a pessoa precisa da **tutoria** (acesso, plataforma, atividades, provas, prazos) ou da **secretaria** (declarações, histórico, certificado, diploma, rematrícula, trancamento), o agente não vende nada: pergunta a cidade (uma vez, se o polo não é conhecido) e chama a fila de tutoria ou de secretaria **do polo** (`Router.routeToCommercial`, motivo `tutoring`/`secretary`). O reconhecimento é do sistema (`Rules.supportIntent`, sem modelo) e do modelo (intents `support_tutoring`/`support_secretary`). O modelo "Atendimento" deixou de existir; um agente que já tenha sido criado a partir dele continua funcionando e pode ser apagado na lista de agentes.
Mensagens saem **em blocos curtos** (`CommercialServices/Blocks.ts`: até 5 balões, ~300 caracteres, a pergunta sozinha no final), em tom humano e profissional, para não aparecer "Ler mais" no WhatsApp.

## Central do agente
Agentes de IA → **Abrir central** (`/ai-agents/:id/central?secao=…`; `/melhorar` redireciona). Cinco seções: **Início** (o que fazer agora, saúde do agente, 4 números de 7 dias, perguntas sem resposta), **Ensinar** (perguntas sem resposta, o que o agente sabe e "Adicionar conhecimento": PDF, texto, página da web, resposta pronta), **Testar**, **Resultados** (funil, entregas por motivo, custos recolhidos) e **Ajustes** (editar o agente, que abre a tela `/ai-agents/:id/editar` descrita em `IA-E-CONVERSAS.md`; o que descobrir do cliente, ações automáticas, quem assume, cidades dos polos, etapas do CRM, regras do MEC, chave de IA). Dados: `GET /ai-agents/:id/central` (o `/improve` continua).

## Como criar e publicar
1. Agentes de IA → **Novo agente** → **Modelo por segmento** → Comercial. Deixe marcado "Preparar o funil do CRM": o sistema
   reconhece as colunas que já existem e cria só as que faltam (nada é renomeado, movido ou apagado).
2. O agente nasce **desligado** e o desenho como **rascunho**. Abra os blocos, clique em **Testar** (o simulador mostra o que a IA fez
   em cada turno), **Publique** e, por fim, ligue o agente.
3. Pontos que a equipe precisa preencher (sem isso o agente diz que vai confirmar, nunca inventa):
   - Agentes de IA → **Regras do MEC**: por curso (e por período de ingresso) se é impactado, aulas ao vivo, práticas presenciais,
     cronograma e o texto aprovado.
   - Base de conhecimento do agente: docentes, reconhecimento e matrícula (só há textos prontos para tutoria, plataforma, estágio
     remunerado, mudança do MEC e análise curricular).
   - Preço do modelo (aba Consumo) para ver o custo em dólares.
   - Agentes de IA → **Funil do CRM**: conferir qual coluna cada passo usa.

## O que é código e o que é IA
A IA só entende a mensagem (intenção, dados) e escreve a resposta. Quem decide é o sistema, sempre igual:
- **Respostas sem IA**: a abertura (com o próximo dado que falta), o pedido de uma pessoa e a pergunta de valor/bolsa/matrícula/proposta.
- **Pediu valor, bolsa ou matrícula**: o agente não passa direto ao consultor. Diz que quem simula a bolsa é o consultor do polo e, antes,
  trabalha o lead: apresenta o curso (duração e formato, dos dados do sistema) ou pergunta o que falta para isso, e pede nome completo e CPF
  para a simulação. O consultor é chamado quando isso está feito, quando a pessoa insiste no valor ou, no máximo, depois de 2 respostas
  (`Rules.holdsProposal`, `VALUE_HOLD`). O lead já vai para "Pronto para proposta" e a tarefa do consultor é criada na hora da pergunta.
- **Funil**: o lead só anda para frente (Contato iniciado → Em atendimento → Qualificado → Aguardando histórico/Análise curricular →
  Análise concluída → Pronto para proposta). Atendimento humano, Follow-up e Sem interesse podem ser entrados de qualquer coluna antes
  da proposta. Uma coluna que a equipe escolheu à mão é respeitada.
- **Matriculado**: só a matrícula confirmada pelo sistema preenche. O agente não tem como mover para lá (nem por bloco, nem por regra).
- **Temperatura, pontuação, próxima ação, tarefas (sem repetir), nota e resumo para o consultor**: regras puras (`CommercialServices/Rules.ts`).
- **Valores, bolsas, cronogramas e percentuais do MEC nunca saem do agente**: ferramentas devolvem só o que está cadastrado, e uma
  resposta com valor em reais é trocada pelo encaminhamento ao consultor.

## Gasto de IA
Uma chamada principal por turno (a segunda só quando uma consulta precisa de resposta), identidade curta, 4–8 mensagens relidas, resumo
persistido, trechos da base só do assunto da pergunta e cache das consultas de cursos/grades/regras (invalida sozinho ao editar os dados).
O painel **Funil comercial** mostra chamadas, ferramentas, cache, respostas sem IA, tokens por conversa/lead qualificado/lead pronto e custo.

## Onde cada coisa aparece
- Cartão do CRM e ficha do lead: temperatura, pontuação, próxima ação e o resumo para o consultor.
- Painel da conversa: o mesmo cartão "Atendimento com IA".
- Agentes de IA → agente → **Funil comercial**: funil por passo e uso da IA.
- Marcos fora da conversa: proposta enviada, cobrança da matrícula, matrícula confirmada e análise curricular concluída pela equipe
  (nesse caso o lead recebe um aviso e a resposta dele abre a explicação).

## Quem assume a conversa (transferência para o comercial do polo)
Toda passagem do agente para uma pessoa (pedido de atendente, hora da proposta, pergunta sem resposta, reclamação, erro da IA, limites)
passa por um único serviço, `CommercialServices/Router.ts`:
1. **Polo**: o do lead. Uma regra só decide e grava (`PoloServices/LeadPolo.ts`, coluna `Leads.poloSource`):
   - **cidade ou estado informados** (`city`): o polo que atende a cidade (sem acento, com frase e erro de digitação), ajustado pelo curso
     (semipresencial matricula no polo liberado). Cidade que nenhum polo atende, ou que serve a mais de um, deixa o lead **sem polo**:
     o agente pergunta e a fila central recebe. A carteira nunca é usada para adivinhar o polo de uma cidade;
   - **sem cidade e sem estado** (`wallet`): o polo comercial do consultor responsável pelo lead (a carteira), quando ele é de um único polo;
   - a cidade informada depois **substitui** o polo da carteira. Vale na conversa com a IA, ao criar o lead (CRM, formulário) e ao editar
     cidade, estado, curso ou responsável no CRM;
   - polo escolhido pela pessoa num fluxo (`flow`) e polo de quem já se matriculou (`enrollment`) não são alterados.
2. **Fila**: a fila comercial do polo; sem equipe, a **fila central** (Agentes de IA → *Quem assume*; padrão: a primeira fila comercial com consultores);
   sem nenhuma, a conversa fica pendente na fila do polo e a gestão é avisada. Nunca fica sem destino. **Polo sem consultor**: a conversa **continua na fila do polo**
   (não vai para outro polo) e só a gestão é avisada; a fila central vale apenas quando o polo é desconhecido ou não tem fila comercial.
3. **Consultor**: o dono do lead, se for do polo; senão o rodízio da fila.
4. **Aviso na hora** (toast + som para o consultor, a fila ou a gestão) e tarefa "Atender lead encaminhado pelo agente de IA"
   (15 min no expediente; no primeiro quarto de hora do próximo expediente quando fora dele). Fora do horário o lead recebe quando a equipe retorna.
5. **Registro**: evento "Agente de IA → Comercial do polo X (consultor)" com o motivo, colunas `Tickets.handoffAt/handoffReason`, métrica `handoff_<motivo>`.
6. **Se ninguém atender** (padrão 15 min úteis): aviso ao consultor/fila/gestão; no segundo prazo a conversa passa ao próximo consultor da fila
   (`workers/HandoffSla.ts`). Conversas paradas do agente por 7 dias viram "Sem resposta" com tarefa (`workers/StaleRuns.ts`).

Motivos: `human_request`, `proposal`, `unknown`, `limit_turns`, `limit_tokens`, `error`, `complaint`, `media`, `loop`, `other`.

## O que o agente nunca diz (e como falha com segurança)
- `Guards.ts` barra, em toda resposta, valores em qualquer forma, "% de bolsa/desconto", gratuidade, promessa de aproveitamento e qualquer
  número, porcentagem, data ou horário que não esteja no resultado das ferramentas, na base aprovada ou na mensagem da pessoa
  (valor/bolsa → encaminha para a proposta; o resto → "vou confirmar" e a pergunta vai para a equipe). Cada bloqueio vira a métrica `agent_guard`.
- Erro do provedor (sem chave, 401, 429, queda): uma nova tentativa; falhando, o lead é avisado, a conversa vai ao comercial do polo com o motivo
  `error`, o responsável pela IA recebe um WhatsApp e a falha entra nas métricas (`agent_error`).
- Reclamação, pagamento/boleto/estorno, termos jurídicos, número errado, mesmo pedido pela terceira vez e três perguntas seguidas sem resposta
  vão direto para uma pessoa, sem chamar o modelo.
- Mensagem do lead durante uma resposta em andamento é respondida em seguida (marca de "última mensagem respondida" na execução).
- Áudios: com a opção ligada e a chave da OpenAI, são transcritos; senão o agente pede que a pessoa escreva e, no segundo áudio, chama um consultor.
  Histórico em PDF é reconhecido pelo tipo do arquivo (nome com espaço ou legenda funcionam); imagem pede o PDF.
- Chaves das ferramentas externas (cabeçalhos) nunca voltam inteiras ao navegador, não vão em cópias do fluxo e não acompanham a ferramenta
  para outro endereço.

## Funcionamento seguro (vários servidores, chaves e conexão)
- **Vários servidores**: a execução do agente é reivindicada no banco (`Tickets.aiClaimAt`, `FlowServices/Claim.ts`, validade de 120 s); duas instâncias nunca respondem a mesma mensagem.
- **Chaves de API cifradas** (`helpers/SecretSettings.ts`, AES-256-GCM, prefixo `enc:v1:`): a chave do agente e as chaves em Configurações são gravadas cifradas; as antigas são cifradas na subida (`sealStoredKeys`). Exige `SECRET_KEY` estável.
- **Conexão do WhatsApp**: `workers/WhatsappWatchdog.ts` e o monitoramento em `wwebjs.ts` reabrem sozinhos uma sessão que fica "abrindo" por mais de 4 min ou que para de responder (pulso de 90 s), com tentativas e aviso quando desiste.
- **Escopo por conexão** (`helpers/ConnectionScope.ts`): grupos e comunidades só aparecem para quem é dono da conexão; conversas privadas de número pessoal de outra pessoa não aparecem (lista, abrir pelo id, Comunidades e Contatos). Administração e coordenação veem tudo.

## Regras do MEC (padrão pela Portaria 378/2025) e grades
- **Padrão por área** (`CommercialServices/MecDefaults.ts`, tela Agentes de IA → Regras do MEC → *Padrão por área*): só presencial (Direito, Enfermagem, Medicina, Odontologia, Psicologia, art. 5º); semipresencial com 40% presencial (Saúde e Bem-Estar, Engenharias, Agricultura/Veterinária, art. 8º); com 30% (licenciaturas, Ciências Naturais, Matemática e Estatística, art. 7º); os demais cursos não mudam (art. 10). O curso é classificado pelo nome e pelo grau da grade (`MecAreas.ts`); a equipe ajusta a área uma vez e aplica a todos os cursos (`/mec-defaults`). No primeiro start os cursos sem regra recebem o padrão e os agentes comerciais ganham o texto da Portaria na base (`MecDoc.ts`).
- **Grades**: o texto enviado ao aluno (`analysis/services/commercial-grades/reader.ts`) lista só os estágios reais (componentes "Estágio …"; o tipo "Estágio" do SIAA também marca Ambientação Digital, Plano de Carreira, Seminários etc.), com o total dessas horas, carga horária, TCC e extensão. Cada matriz é lida de novo do próprio PDF uma vez por versão do leitor (`refreshGradesOnce`) ou por `POST /grades/refresh`.

## Normas do MEC, formatos de ensino e turmas (Decreto 12.456/2025 e Portarias 378, 381 e 506)
- **Três tipos de informação, sempre separados** (`CommercialServices/MecKnowledge.ts`): *regra nacional* (o que a lei exige, com artigo), *regra da instituição* (só o que a equipe confirmou para o curso e a turma) e *ainda não confirmado* (o agente diz que não foi divulgado e que o consultor confirma). A ferramenta `buscar_regra_modalidade` devolve as três em `explicacao` (`nacional`, `institucional.confirmado`, `naoConfirmado`) e `comoExplicar`; `buscar_curso` manda chamá-la quando perguntam se o curso é online.
- **Formatos**: presencial (mínimo 70% presencial), semipresencial (30% presencial + 20% presencial ou síncrono mediado; 40% nos bacharelados de Saúde, Engenharias e Agricultura) e a distância (10% + 10%). São mínimos da carga horária total: o agente nunca os converte em aulas por semana e nunca diz que um curso novo é 100% on-line. Licenciaturas (Pedagogia) e saúde não podem ser EaD.
- **Transição**: o prazo geral é 19/05/2027 (Decreto art. 41; Portaria 381 art. 2º) e é o limite das instituições, não a data em que as práticas começam; cada turma tem o seu cronograma.
- **Base dos agentes**: o bloco curto `MEC_CORE_BLOCK` vai no prompt em cache; os resumos das normas (tabela `RegulatoryNorms`, tela *Regras do MEC → Normas do MEC*) e o guia de como explicar (formatos, licenciaturas, transição) são escritos na base de cada agente comercial por `syncMecKnowledge` (versão `mec-2025-v5`), e reescritos quando mudam.
- **Normas**: cada norma guarda número, data, link da fonte oficial, situação (vigente, alterada, revogada), alterações posteriores e a data da última conferência. Norma alterada chega ao agente com a situação; conferência com mais de 90 dias aparece como pendência na Central. Os textos foram lidos nas publicações oficiais (Decreto e Portarias de 2025); alterações posteriores precisam ser registradas pela equipe, porque os portais oficiais bloqueiam a leitura automática.
- **Turmas** (`CourseCohorts`, tela *Regras do MEC → Turmas*): modalidade contratada, ingresso, regime de transição, calendário previsto, início das atividades presenciais, regras das aulas síncronas, cronograma das práticas, situação das avaliações e local das atividades. Só a turma *publicada* chega ao lead; o que ficar vazio continua "não confirmado". Uma turma de um polo nunca é dita a lead de outro.
- **WhatsApp**: `helpers/ChannelText.ts` (`toWhatsapp`) tira o Markdown de toda resposta (`**negrito**`, títulos, links, tabelas, crases) e `Blocks.ts` junta frases curtas para não fragmentar a resposta.

## Área do tutor (Ambientação)
O tutor que inicia ou conclui um aluno sem tutor o assume (a conversa fica aberta no nome dele); filtros, "aluno respondeu", checklist (primeiro acesso, AVA, contatos do polo, documentos), boas-vindas pelo card, lembrete ao tutor antes das 24 h, aviso e tarefa aos administradores após 24 h e painel de gestão (`GET /onboarding/stats`).

## Atender todos os leads e entregar ao polo certo
- **Qualquer hora**: com um agente de IA ativo no número, ele atende também fora do expediente (o texto de "fora do horário" fica só para números sem agente); a entrega informa quando a equipe responde e cria a tarefa do próximo expediente (`Router.ts`).
- **Cidades de cada polo** (Polos → editar → "Cidades atendidas"; tabela `PoloCoverages`): `PoloServices/ResolvePolo.ts` é o único lugar que decide o polo (cobertura, cidade do polo, só estado, erro de digitação). Cidade em mais de um polo → o agente pergunta qual é o mais perto; cidade que nenhum polo atende → pergunta o estado; sem polo no estado (ou só EAD) → **fila central** (*Quem assume*).
- **Cursos que o polo pode oferecer** (marco do EAD; Polos e equipes → "Cursos"; tabela `PoloCourseOffers`, detalhes em `docs/POLOS.md`): quando o polo da pessoa tem cursos marcados e o curso escolhido (ou o formato dele) não está entre eles, o sistema responde sem o modelo "O curso X não é oferecido no polo Y. Vou encaminhar o seu atendimento para o consultor..." e passa a conversa ao consultor com o motivo `polo_offer`. Confere no começo da vez (curso e polo já conhecidos) e depois da resposta do modelo (curso ou polo descobertos nela). Polo sem nada marcado: nada muda. Uma só função decide: `PoloServices/Offers.ts` (`checkPoloOffer`).
- **Roteamento cedo**: assim que o polo é descoberto a conversa já fica na fila comercial do polo e o dono do lead vira um consultor dele (`Router.assignToPolo`); o agente continua conversando.
- **Pronto para o consultor**: lead qualificado (curso, cidade/polo, ingresso, curso apresentado; transferência espera a análise ser explicada) é entregue depois de `ai_qualified_replies` respostas (padrão 2; 0 desliga), com a mensagem "já tenho o que preciso" e o motivo `qualified`.

## Conversão: o que o agente descobre, como trata dúvidas e como retoma quem sumiu
- **Qualificação leve** (`registrar_turno`): prazo para decidir, turno, motivação, melhor horário, se trabalha e como pretende pagar — gravados nos campos do lead e na pontuação (quem decide agora/esta semana fica quente).
- **Objeções**: tipo (preço, tempo, confiança, outra instituição, família, distância, dúvida sobre EAD) e contagem; o guia "Como tratar objeções" vem da base; após 3 objeções a conversa vai ao consultor (`objection`). "É golpe?" é dúvida (vai ao agente); ter sido enganado é reclamação (vai a uma pessoa).
- **Agendar retorno** (`agendar_contato`): o agente combina dia e horário e cria a tarefa "Retornar ao lead no horário combinado" para o consultor do polo.
- **Resumo ao consultor**: origem/campanha, o que o lead contou, tipos de objeção, últimas falas e o próximo passo sugerido; no CRM, selo e filtro "Prontos para o consultor" (`LeadCommercials.readyForConsultant`).
- **Retomar quem sumiu** (`workers/AiReactivation.ts`): até 2 lembretes (3 h e 9 h depois), só com a janela de 24 h aberta, em horário comercial, sem opt-out, e só se uma pessoa não assumiu; `ai_reactivation=0` desliga. Áudio é transcrito por padrão quando há chave da OpenAI.

## Medir (aba Resultados da Central)
Além do funil: quantos leads **entraram** no sistema (evento `lead_created`, por qualquer porta) contra os atendidos pelo agente; funil **por polo** e **por origem** (pelo lead, cada lead uma vez por etapa); **motivo de perda** estruturado na coluna "Sem interesse" (preço, outra instituição, horário, desistência) a partir da objeção que apareceu (`Ports.lostReasonOf`); tempo e pendências de resposta da equipe só das conversas **deste** agente; e "conversas atendidas" por agente.

## Atendimento consultivo: o curso é o que a pessoa pediu (o que o sistema garante)

- **Um só jeito de reconhecer o curso** (`CommercialServices/CourseMatch.ts`), usado pelo turno (`Detect.detectFromText`), pela busca do modelo (`Academic.findCourse`) e pela checagem de "não ofertado":
  - pelo nome, por apelido ou sigla (RH, ADS, adm, ed. física, contábeis, gestão de pessoas), por parte do nome ("recursos humanos" para "Cst Em Gestão De Recursos Humanos") e com erro de digitação;
  - sem exigir "curso de" e em áudio longo transcrito;
  - cursos repetidos no cadastro ("Educação Física" e "… (Área Básica De Ingresso)", "Cst Em Criminologia" e "Criminologia") contam como um curso só; vale o de nome simples;
  - os cursos "2.0" ("Educação Física 2.0", "Administração 2.0") são outros cursos: só são escolhidos quando a pessoa diz "2.0", e pedir um deles com o outro anotado é troca de curso;
- **Graduação 2.0** (`CommercialServices/Graduacao2.ts`): segunda graduação com percurso mais curto, só para quem já tem uma formação específica (tabela institucional; o consultor confirma pelo diploma). Vale para os cursos "2.0" do cadastro:

  | Curso 2.0 | Quem pode | Semestres |
  |---|---|---|
  | Administração | Ciências Contábeis, Gestão da TI ou tecnólogo da área de negócios | 4 |
  | Ciências Contábeis | Administração, Administração Pública, Ciências Econômicas ou Atuariais | 2 |
  | Ciências Econômicas | Administração ou Administração Pública | 4 |
  | Educação Física (bacharelado) | Licenciatura em Educação Física | 4 |
  | Engenharia Ambiental | Engenharia Civil (5); Elétrica, Produção, Mecânica ou Gestão Ambiental (6) | 5 ou 6 |
  | Engenharia de Produção | Engenharia Civil, Elétrica ou Mecânica (5); Ambiental ou Gestão da Produção Industrial (6) | 5 ou 6 |

  - pedido um curso 2.0 sem a formação conhecida: a IA diz para quem é e pergunta "Você já tem essa formação?"; "não" leva ao curso regular;
  - formação que não dá acesso: a IA diz isso e indica a segunda graduação regular, com análise do histórico;
  - quem tem a formação e pede o curso regular ouve, uma vez, que pode fazer pela Graduação 2.0; "sim" troca o curso para o 2.0;
  - as licenciaturas 2.0 e o percurso de Engenharia Civil para bombeiros não estão no cadastro de cursos e não são oferecidos; a tabela é atualizada aqui quando a instituição mudar.
  - uma palavra que serve para muitos cursos ("gestão", "segurança") não decide nada; uma parte que serve para até quatro ("letras") vira uma escolha para a pessoa.
- **Outros nomes e siglas do curso:** em Cursos e materiais, dentro do curso, a gestão escreve como as pessoas chamam o curso (`Courses.aliases`). A IA passa a reconhecê-lo por esses nomes.
- **Um só curso do lead:** o nome e o código do curso andam juntos. O nome reconhecido na conversa é o mais novo e decide; o código antigo do cadastro não é posto ao lado dele (`Slots.hydrate`), e uma busca com código e nome de cursos diferentes fica com o nome (`Academic.findCourse`).
- **Outro curso pedido:** a IA troca na hora, responde só sobre o curso novo e não cita o anterior. Vale também quando a pessoa conta o que já estudou e diz o que quer agora ("já fiz biomedicina, quero saber de educação física").
- **Curso não ofertado:** avisa, cita até três da mesma área e pergunta qual interessa. O curso anterior não é empurrado de volta. Se o modelo negar um curso que o cadastro tem, a resposta é trocada.
- **Pergunta no meio do roteiro:** a mensagem é só a resposta, em até dois balões, com uma única pergunta no fim (`Rules.oneQuestion`, `Blocks.splitIntoBlocks(texto, 3)`). O que o roteiro ainda deve (aproveitamento de estudos, formato, grade, tutoria) fica para a mensagem seguinte, um passo por vez.
- **Quem volta depois de um tempo e só cumprimenta:** a IA lembra o curso da última conversa e pergunta "Você continua com interesse nesse curso ou quer ver outro?". O roteiro só continua depois da resposta.

## Ordem do processo (o que o sistema garante, sem depender do modelo)

1. Curso, depois primeira graduação ou não, depois cidade. Nunca pergunta de novo o que já foi dito; cidade sem polo é aceita.
2. Transferência e segunda graduação ouvem uma vez que as disciplinas podem ser aproveitadas pela análise curricular (`Rules.REUSE_TEXT`),
   sem promessa. O curso que a pessoa já tem ou faz nunca vira o curso de interesse (`Rules.priorStudy`).
3. Formato e mudanças do MEC, com o nome do curso (`Turn.explainModality`). Outro curso no meio da conversa recomeça este passo; entre dois
   cursos com a mesma explicação, ela é dita em uma linha.
4. Grade (quando cadastrada), tutoria e a pergunta das dúvidas.
5. Só então nome completo e CPF, "para o consultor do seu polo simular as bolsas" (`Rules.needsBolsaData`). Nunca enquanto a pessoa escolhe o
   curso (`courseChoosing`), em cima de uma dúvida, de "vou pensar" ou de "não tenho interesse". Quem manda só o nome ouve o pedido do CPF.
6. Com os dados, o consultor do polo. Toda passagem à equipe é avisada ao lead, inclusive a do limite de respostas da etapa.

**Via comercial** (`Turn.laneStep`, `Rules.lanePending`): quem pergunta valor ou bolsa, ou diz que quer se matricular ("quero me matricular
hoje", "quero garantir minha vaga", "como faço para me inscrever?"), não passa pela apresentação acadêmica. O agente responde na hora que
valores e bolsas são do consultor do polo (nunca um valor, nem estimativa), confirma só o que o consultor precisa e ainda não se sabe
(curso, primeira graduação ou não, cidade), pede o nome completo e o CPF uma vez e encaminha. O CPF nunca bloqueia o encaminhamento.
A segunda pergunta de preço chama o consultor na hora, com o que já se sabe. "Quero me matricular" não conta como insistir no preço, e fica
marcado no resumo do consultor como intenção de matrícula (prioridade).

"Vou pensar": uma pergunta gentil sobre o que ainda pode estar em dúvida; dito de novo, a decisão é respeitada com uma despedida curta.

Curso não ofertado: poucas alternativas da mesma área, com a lista completa a uma pergunta de distância; a lista inteira vem quando a
pessoa pede a área. Quem não sabe o curso é perguntado pela área e pelo objetivo de carreira.

O nome do contato só é usado quando parece o nome de uma pessoa (`Rules.personName`).

Os 4 cenários e os 16 testes da auditoria de 23/11 rodam em conversas inteiras com `node scripts/lead-sim/scenarios.js` (falha se houver
valor informado, pergunta repetida em seguida ou passagem sem aviso).

Cursos: a lista vem só do catálogo (cursos ofertados). Erro de digitação e apelido são reconhecidos (`Detect.ts`); dois cursos na mesma
mensagem viram uma pergunta de qual começar; quem não sabe o curso recebe as áreas; área não é curso; com um curso já escolhido, perguntar
por um não ofertado não reabre a escolha.

## Campanha de recuperação com oferta (removida em 01/12)
Saiu junto com a tela Recuperação: o passo **Oferta** da campanha, as variáveis `oferta_*` dos modelos, a resposta automática com a oferta
e a proposta gerada pela campanha. Campanhas antigas guardam a oferta no banco, mas nada a usa. Para retomar leads, use uma campanha comum
com um agente de IA ou com a equipe atendendo (seção abaixo). As travas (`Guards.unsafeAnswer`) bloqueiam qualquer valor na resposta da IA,
sem exceção.

## Campanha: quem atende as respostas e em que número (`CampaignServices/ReplyAgent.ts`, `ReplyNumber.ts`)
No passo **Envio** da campanha (API oficial ou QR Code), "Quem atende as respostas" tem três opções:
- **Ninguém (a equipe responde):** a resposta segue o atendimento de sempre do número.
- **Um bot (fluxo):** um fluxo publicado de Chatbot e fluxos (`flowId`).
- **Um agente de IA:** um agente ativo da mesma universidade da conexão de envio (`aiAgentId`) e "O que ele deve fazer" (`aiInstructions`,
  até 600 caracteres). Quem responde é **o próprio agente**, pelo mesmo caminho do atendimento normal (`AiServices/RunAiAgent.ts`): com as
  ferramentas, opções, base de conhecimento, roteiro, limites e custos dele. O objetivo da campanha e as instruções entram no prompt dele, só
  nessas conversas. Ele não precisa estar ligado no número: vale só para as conversas da campanha. Agente inativo, em "só acompanha" ou de
  outra universidade: `ERR_CAMPAIGN_AI_AGENT`. A lista de agentes vem de `GET /campaigns/ai-agents`.

Bot e agente valem para quem responder nos 7 dias seguintes ao envio (`FlowServices/CampaignFlow.ts`). Só uma mensagem escrita por uma
pessoa da equipe depois do envio deixa os dois de fora; avisos do sistema não contam. O bot roda uma vez por envio.

**Como o agente da campanha atende:** a primeira resposta dentro da janela marca a conversa com a campanha (`Tickets.campaignId` e
`Tickets.campaignUntil`, 7 dias depois da resposta). Enquanto a marca vale, o agente da campanha é o agente daquela conversa
(`findAgentForTicket`), na frente do agente do número, dos fluxos que começam em qualquer mensagem e do menu antigo, a qualquer hora; só um
fluxo por palavra-chave ou o roteiro dele em andamento vêm antes. Valem as regras de sempre do agente: chave de IA (sem chave, a pessoa
é avisada e a equipe assume), teto de tokens e de gasto, limite de respostas, passar para a equipe, encerrar sozinho e o horário de
atendimento dos agendamentos. Quem pediu para sair (SAIR, "não tenho interesse") recebe só a confirmação e a conversa não é marcada.
Depois que o agente passa a conversa para a equipe, ou quando a marca vence, a conversa segue o atendimento de sempre do número. Desligar o
agente ou tirá-lo da campanha também para as respostas dele. O agente nunca matricula nem exclui nada.
Campanhas salvas antes desta versão guardavam um fluxo interno com uma Etapa com IA (`ChatFlows.kind = 'campaign'`), sem as ferramentas do
agente: nenhuma conversa nova entra nele, e ele é despublicado quando o agente da campanha é editado ou tirado.

**Atender as respostas em outro número (opcional, `replyWhatsappId`):** só número por QR Code, da mesma universidade e que a pessoa pode
usar. Número oficial é recusado (`ERR_CAMPAIGN_REPLY_OFFICIAL`), porque ele só escreve primeiro com um modelo aprovado. O mesmo número do
envio também é recusado (`ERR_CAMPAIGN_REPLY_SAME`). Quando alguém responde no número de envio, nos 7 dias seguintes:
1. recebe ali "Vamos continuar a conversa pelo nosso outro número. Já te chamamos por lá.";
2. a conversa passa para o outro número, com o histórico (`TicketServices/TutorNumber.moveConversation`, o mesmo da tutoria);
3. o outro número escreve "Oi, {primeiro nome}! Continuando por aqui.". É resposta a quem acabou de escrever, então não é barrada como
   contato frio, mas passa pelo envio normal (descadastro e ritmo do número valem);
4. o bot ou agente da campanha, se houver, conversa no número novo (o agente responde a mensagem que a pessoa mandou antes da troca).

Isso acontece uma vez por envio. Quem pediu SAIR não é movido. A troca fica registrada na conversa ("envio nº ...").

## Simulador de leads (`backend/scripts/lead-sim`)

Para testar o processo com conversas inteiras, sem WhatsApp e sem gastar com o provedor de IA:

    npm run build && bash scripts/lead-sim/start.sh        # sobe um modelo substituto, um banco novo, a API em 8080 e um catálogo de exemplo
    node scripts/lead-sim/chat.js ana "quanto custa fisioterapia?"
    node scripts/lead-sim/chat.js ana "primeira graduação"   # a conversa de cada persona continua entre os comandos (--reset recomeça)

Usa o simulador do roteiro (`POST /flows/:id/simulate`): nada é enviado nem gravado. O modelo substituto só responde "Entendi." e registra o
tipo de ingresso e a intenção; a ordem das perguntas, a apresentação do curso, as listas, o pedido de dados e a passagem ao consultor são
as regras reais. Serve para pessoas e para agentes fazerem o papel de leads e apontarem onde o processo falha.

