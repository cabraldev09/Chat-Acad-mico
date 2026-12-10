# Publicações (posts agendados nas redes)

Tela **Publicações** no menu lateral (`/publicacoes`), logo abaixo de Campanhas. Serve para preparar, agendar e acompanhar os posts
do Instagram, da Página do Facebook e do TikTok (cada rede é um valor de `network` na mesma tabela). Uma publicação pode sair em **várias
redes ao mesmo tempo**: no editor, a pessoa marca as contas (uma ou mais contas do Instagram, Páginas do Facebook e contas do TikTok).

## Uma publicação, várias redes
- **Como fica no banco:** cada conta escolhida vira um post próprio em `SocialPosts`, todos com o mesmo `groupId` (migração
  `20270323000001-social-post-groups.ts`). A fila, a reserva (`claimedAt`), as tentativas e a situação continuam de cada post: o Instagram
  falhar não segura nem muda a Página da mesma publicação. Os posts de antes dos grupos ficam sem `groupId` e a tela trata cada um como uma
  publicação de uma rede só.
- **Criar:** `POST /posts` com `destinations: [{ network, whatsappId | accountId, kind, caption?, options? }]` e os campos comuns (arquivos,
  legenda, primeiro comentário, dia e hora, polo, automação). Todos os destinos são conferidos antes e gravados juntos (transação): um
  destino com problema impede todos. No máximo 10 destinos, sem repetir a conta (`ERR_POST_DESTINATIONS`). Sem `destinations`, a rota cria
  um post só, como antes.
- **O que é de cada rede:** o tipo sai dos arquivos (Instagram: 1 imagem, 1 vídeo vira Reels, 2 a 10 viram carrossel, ou Story marcado;
  Página: texto, fotos ou vídeo; TikTok: um vídeo); a legenda pode ser própria ("Personalizar para o Facebook"); o link da Página; as opções
  do TikTok de cada conta. O primeiro comentário e a automação de comentários vão só para Instagram e Página (não para Story nem vídeo da
  Página); o TikTok não recebe nenhum dos dois.
- **Legenda:** 2.200 caracteres no Instagram e no TikTok, 63.206 na Página. O contador da legenda comum mostra o limite da rede mais rígida
  entre as escolhidas que usam a legenda comum; a legenda própria tem o contador dela.
- **Editar:** `PUT /posts/groups/:key` (`key` é o `groupId`, ou o id de um post de antes dos grupos) com os mesmos campos. Destino com o `id`
  de um post muda aquele post; sem `id` é uma rede nova; um post deixado de fora é apagado. O que está saindo, reservado pela fila ou já
  saiu não entra na edição (mandado nela: 409 `ERR_POST_GROUP_LOCKED`) e fica como está. As gravações são condicionais (`claimedAt` vazio e
  situação fora de publicando ou publicado) e numa transação: se a fila reservar uma rede no meio, nada muda (409).
- **Apagar:** `DELETE /posts/groups/:key` tira a publicação inteira da lista (o que saiu continua na rede). Com uma rede saindo agora, 409 e
  nada é apagado. **Tentar de novo** é de cada rede (`POST /posts/:id/retry`); `PUT` e `DELETE /posts/:id` continuam valendo para uma rede.
- **Resumo:** `GET /posts/summary?from&to` conta por publicação, no alcance da pessoa: agendadas (e saindo), com falha, rascunhos e
  publicadas entre `from` e `to` (a semana da tela).

## A tela
- **Alto:** os quatro números do resumo (cada um filtra a semana pela situação), as ações Semana/Lista, **Contas** e **Nova publicação**.
- **Aviso único:** quando a publicação está desligada em alguma rede, ou uma conta não deu a permissão de publicar, ou o endereço público não
  é https, uma faixa só diz isso; **Ver o que falta** lista rede por rede, com **Ligar** (administração) e os caminhos para Conexões e
  Contas. Fechado, o aviso só volta quando o que falta muda (guardado no navegador).
- **Semana e lista:** um cartão por publicação, com o símbolo de cada rede e o ponto da situação dela; a situação do cartão é a pior das
  redes (a que falhou chama atenção). Filtros por rede e por situação. Os detalhes mostram cada rede com a conta, a situação, o erro,
  **Tentar de novo** e o link do post.
- **Contas:** Instagram e Páginas do Facebook (as conexões, com o estado: pode publicar, sem permissão, desconectada) e o TikTok (as contas
  e, para a administração, o cadastro do app). A chave de cada rede (ligar e desligar a publicação) fica aqui, só para a administração.
- **API desatualizada:** se a API no ar ainda não tem as rotas de Publicações (404 sem código de erro, a página padrão do Express), a tela
  diz que a parte ainda não chegou ao servidor, em vez de pedir para conferir a conexão. Foi o que aconteceu em dezembro de 2026: as telas
  (Vercel) publicam a cada commit da `main`, a API só com a trava de publicação; a API no ar estava antes do PR #435.

## Quem usa
- **Administração:** vê e muda todos os posts e escolhe qualquer conta do Instagram.
- **Coordenação:** vê e muda os posts dos polos em que está e os que ela mesma criou. Só escolhe as contas que ela alcança em
  Conexões (a mesma regra de `helpers/PoloAccess.ts`). Uma conta da instituição, sem responsável, é da administração.
- Os outros perfis não veem a tela (rotas com `isManager`; a tela é `managerOnly`).

## Como funciona
- **Rascunho:** pode ficar incompleto (sem conta, sem arquivo, sem data). Fica só no sistema.
- **Agendar:** exige a conta, o dia e a hora no futuro e os arquivos certos para o tipo:
  - imagem: 1 imagem (JPG, PNG ou WEBP);
  - carrossel: de 2 a 10 imagens ou vídeos, na ordem escolhida;
  - reels: 1 vídeo MP4 ou MOV;
  - story: 1 imagem ou 1 vídeo (sem legenda nem comentário).
  - Legenda e primeiro comentário: até 2.200 caracteres; no máximo 30 hashtags.
- **Conferência antes de agendar:** a proporção (largura / altura), a duração do vídeo e o tamanho de cada arquivo, por rede e tipo, numa
  tabela só (`services/PostServices/MediaRules.ts`; a tela usa a mesma em `pages/Posts/mediaRules.js` e um teste confere que são iguais):
  - Instagram, imagem e carrossel: proporção de 4:5 a 1,91:1, imagem até 8 MB; vídeo do carrossel de 3 a 60 s;
  - Reels: de 3 s a 15 min, até 300 MB; Story: vídeo de 3 a 60 s (até 100 MB), imagem até 8 MB;
  - Página: foto até 10 MB, vídeo até 4 h; TikTok: vídeo de pelo menos 3 s (o máximo vem da conta, `creator_info`).
  A tela mede o arquivo ao escolher (`measure.js`) e manda as medidas com ele (`width`, `height`, `durationSec`, `size`, guardadas em
  `media`); o servidor confere de novo ao agendar (o tamanho, pelo arquivo no disco) e recusa com `ERR_POST_MEDIA_RATIO`,
  `ERR_POST_MEDIA_DURATION` ou `ERR_POST_MEDIA_SIZE`. Uma medida que a tela não leu (post antigo) não é conferida. Fotos e vídeo juntos
  com a Página escolhida: a tela diz que a Página não aceita os dois juntos.
- **Arquivos:** vão pelo envio comum do sistema (`POST /uploads`): até 30 MB por arquivo e 30 envios por hora por pessoa. Ficam na
  pasta pública com nome aleatório e só abrem com link assinado (`helpers/SignedFile.ts`).
- **Post incerto:** quando a rede não respondeu ao pedido de publicação, o post fica "Falhou" com a marca `uncertain` (em `progress`):
  ele pode ter saído. Editar (`PUT /posts/:id`, `PUT /posts/groups/:key` com essa rede) ou **Tentar de novo** pede `confirm: true` no
  corpo; sem ele, 409 `ERR_POST_UNCERTAIN`. A tela pergunta antes ("Conferiu na rede?"). Confirmado, a tentativa esquece a marca e o
  `publishStartedAt` e o publicador ainda pergunta à rede pelo que já criou (contêiner, vídeo).
- **Publicado sem id:** se a rede não devolve o id do post, ele fica publicado com a marca `missingId`, o motivo (sem link, sem primeiro
  comentário, sem automação) e um aviso no sino (`post_no_id`) para quem criou e a gestão do polo.
- **Situações:** rascunho, agendado, publicando, publicado, falhou (com o motivo). Um post publicando ou publicado não é mais editado.
  Apagar um publicado tira só da lista: o post continua na rede.
- **Calendário:** semana de segunda a domingo, **mês** (semanas inteiras de segunda a domingo; no celular, só os dias com publicação, um
  embaixo do outro) e a visão em lista, com os rascunhos sem data à parte. Filtros por rede, situação, **busca** (legenda e nome da conta,
  sem diferença de acento) e **polo** (quando a pessoa tem mais de um). Arrastar para reagendar ficou de fora: mudar o dia é pelo editor.
- **Duplicar:** nos detalhes de uma publicação, **Duplicar** abre o editor com o mesmo conteúdo e as mesmas contas, como publicação nova e
  sem data (nada fica preso ao que já saiu).
- **Lista paginada:** `GET /posts?from&to&page&pageSize` devolve `{ posts, page, pageSize, hasMore }` (até 500 por página, 200 por padrão)
  e a tela lê todas as páginas do período. Sem `page`, a rota devolve a lista como antes (para a tela de antes desta API). O resumo
  (`/posts/summary`) conta tudo o que não saiu e o que saiu no período, sem limite de linhas.

## Publicar no Instagram (desligado por padrão)
- **Chave:** `posts_instagram_enabled` (padrão `false`). Só a administração liga ou desliga, no aviso do topo da tela ou em Contas
  (`PUT /posts/settings`, `isSystemAdmin`). A rota genérica de configurações recusa as chaves `posts_`.
- **Desligada:** agendar funciona e o post fica "Agendado", mas nada é enviado. A tela diz isso no topo e no editor.
- **Ligada:** o login do Instagram passa a pedir também `instagram_business_content_publish` (com a chave desligada o login fica como
  antes, porque pedir uma permissão ainda não aprovada faria o login falhar). Cada conta precisa usar **Entrar de novo** em Conexões;
  a tela avisa a conta que ainda não deu a permissão.
- **Como sai (API de publicação de conteúdo):** `workers/PostPublisher.ts` roda no processo líder (lista `bootTasks.ts`) a cada 30 s e
  marca sinal de vida `publicacoes` (`WorkerBeat`). Para cada post vencido, `services/PostServices/PublishQueue.ts`:
  1. reserva o post (`claimedAt`), para nenhuma outra volta pegar o mesmo;
  2. confere o limite de 24 h da conta (`GET /{ig-user-id}/content_publishing_limit`); no limite, adia 1 hora sem contar tentativa;
  3. cria o contêiner (`POST /{ig-user-id}/media`) com o endereço público assinado do arquivo (`PUBLIC_URL`, precisa ser https).
     Carrossel: um contêiner por item (`is_carousel_item`) e, quando todos ficam prontos, o do carrossel (`media_type=CAROUSEL`,
     `children`). Reels: `media_type=REELS`. Story: `media_type=STORIES`. Imagem PNG ou WEBP vira uma cópia JPEG antes (`Jpeg.ts`);
  4. consulta `status_code` até `FINISHED` (imagem: algumas vezes na hora; vídeo: volta a cada 30 s, até 15 min);
  5. publica (`POST /{ig-user-id}/media_publish`) e depois escreve o primeiro comentário (`POST /{media-id}/comments`, permissão de
     comentários que já existe). Se o comentário falhar, o post continua publicado e a tela mostra o aviso.
- **Opções do Instagram:** Reels com **Mostrar também no feed** (`share_to_feed`, ligado por padrão) e **capa** opcional (uma imagem,
  `cover_url`, `options.coverFile`); imagem com **texto alternativo** (`alt_text`, até 1.000 caracteres, `options.altText`; a API aceita só
  em post de uma imagem, não em carrossel, Reels nem Story).
- **Novas tentativas:** até 4, esperando 2, 8 e 32 minutos. Erro de permissão, acesso vencido ou arquivo recusado não tenta de novo. Na
  última falha, o sino avisa quem criou e a gestão do polo (`post_failed`), com o motivo. O botão **Tentar de novo** devolve à fila.
- **Nunca publica duas vezes:** a reserva, a trava da volta e o `progress` do post. Antes de publicar de novo, o sistema pergunta ao
  Instagram como está o contêiner: se já está `PUBLISHED`, só marca como publicado. Se o Instagram não responde ao pedido de
  publicação, o post fica "Falhou" pedindo para conferir no Instagram, sem tentar sozinho.
- **Atrasado:** um post que passou mais de 24 h do horário sem sair (chave desligada, servidor parado) não sai sozinho: fica "Falhou"
  pedindo para reagendar.

## Automação de comentários ligada ao post
- No editor, **Responder os comentários deste post** (imagem, carrossel e reels; story não recebe comentários): palavras, resposta
  pública (uma variação por linha), mensagem privada e o fluxo que começa quando a pessoa responde. São os mesmos campos do gatilho
  "Comentário em post" (`InstagramComments.ts`, docs `IA-E-CONVERSAS.md`).
- Quando o post sai, `services/PostServices/PostAutomation.ts` cria esse gatilho, já ativo, com o id novo do post (`mediaId`) e guarda
  o id em `triggerId` (uma vez por post). Daí em diante é um gatilho comum: aparece em Chatbot e fluxos, na aba Gatilhos, onde pode ser
  mudado ou desligado. Apagar a publicação da lista não apaga o gatilho.
- Se o Instagram não devolver o id do post, o gatilho não é criado e a publicação mostra o aviso para criar à mão.
- Migração `20270306000002-social-post-automation.ts` (colunas `automation` e `triggerId`).

## Entrar com o Facebook (Páginas) (desligado por padrão)
- **Para quê:** conectar Páginas do Facebook sem colar token. Cada Página escolhida vira (ou atualiza) uma conexão do **Messenger**, com o
  token da própria Página guardado lacrado (`sealConfig`, igual aos outros canais). O token de Página tirado de um acesso longo do usuário
  não vence; para só se a pessoa trocar a senha ou tirar o app. O Messenger por **token colado** (Conexões > Outros canais) continua igual.
- **Chave:** `facebook_login_enabled` (padrão `false`). Só a administração liga, em Conexões > **Conectar Página do Facebook**
  (`PUT /channels/facebook/app`, `isSystemAdmin`). A rota genérica de configurações recusa as chaves `facebook_` e `tiktok_`.
- **App:** é o app principal da Meta (ID do app e Chave secreta em Configurações do app > Básico), **não** o "app do Instagram" do login do
  Instagram. Guardado em `facebook_app_id` e `facebook_app_secret` (lacrada, `SEALED_SETTINGS`). Endereço de volta:
  `PUBLIC_URL/oauth/facebook/callback`. Webhook: o mesmo do app (`PUBLIC_URL/webhooks/meta`, mesmo token de verificação), objeto **Page**;
  a assinatura vale com a chave do app do Instagram ou a do Facebook (`helpers/MetaSignature.ts`) e cada entrada vai para a conexão pelo id
  da Página (`connectionForEntry` em `MetaWebhookQueue.ts`).
- **Como funciona** (`services/ChannelServices/FacebookPages.ts`): diálogo `https://www.facebook.com/dialog/oauth` com estado assinado →
  `GET /oauth/access_token` (código) → `GET /oauth/access_token?grant_type=fb_exchange_token` (acesso longo) → `GET /me/permissions` (o que
  a pessoa deixou) → `GET /me/accounts` (Páginas e tokens) → `POST /{page-id}/subscribed_apps` (campos `messages, messaging_postbacks,
  message_reactions, message_reads` e, com os comentários ligados, `feed`). Volta para Conexões dizendo quantas Páginas entraram e qual
  permissão faltou. **Entrar de novo** numa conexão por token colado passa a Página dela para o login (se só uma Página foi escolhida).
- **Permissões que o login pede:** sempre `pages_show_list`, `pages_messaging` e `pages_manage_metadata` (esta é a que deixa inscrever a
  Página no webhook; a Meta exige). Com a publicação na Página ligada, também `pages_manage_posts` e `pages_read_engagement`. Com os
  comentários da Página ligados, também `pages_read_engagement` e `pages_manage_engagement`. Uma permissão só é pedida com a sua chave
  ligada, porque pedir uma ainda não aprovada faz o login falhar.
- **Quem usa:** o app e a chave, só a administração; conectar Páginas, a gestão (`isManager`), como no Instagram. Conectada pela
  coordenação, a conexão fica com ela como responsável (`ownerId` é ela; a administração conecta sem dono). A coordenação só conecta,
  reconecta ou troca Página e conta dentro dos seus polos (`coordinationReachesConnection`); a de outro polo recebe 403. O `state` do
  login leva a finalidade (`facebook`, `instagram`, `tiktok`): o de um login não vale no callback de outro.

## Publicar na Página do Facebook (desligado por padrão)
- **Chave:** `posts_facebook_enabled` (padrão `false`), no aviso do topo da tela (`PUT /posts/settings` com `{ facebook: true }`, só a
  administração). Desligada: agenda, mas nada sai. Ligada: o login do Facebook passa a pedir também `pages_manage_posts` e
  `pages_read_engagement`; cada Página usa **Entrar de novo** e a tela avisa a Página que ainda não deu a permissão.
- **Conta:** a conexão do Messenger da Página (pelo login ou por token colado; a colada publica em `me/feed` com o token da Página).
- **Tipos** (`services/PostServices/Facebook.ts`, Graph API com o token da Página):
  - texto, com link opcional (http ou https): `POST /{page-id}/feed` com `message` e `link`;
  - fotos, de 1 a 10: uma foto vai em `POST /{page-id}/photos` (`url` público assinado e `message`); várias vão cada uma com
    `published=false` e depois um post em `/feed` com `attached_media` na ordem escolhida;
  - vídeo (MP4 ou MOV): `POST /{page-id}/videos` com `file_url` e `description`; o sistema consulta `status.video_status` a cada 30 s
    até `ready` (no máximo 30 minutos).
- **Agendamento:** o nosso (a fila), não o nativo da Página (`scheduled_publish_time`): o nativo exigiria outro caminho para editar e
  cancelar, e a fila já tem as tentativas, o aviso e a trava.
- **Primeiro comentário:** `POST /{post-id}/comments` pela Página (precisa de `pages_manage_engagement`). O overview diz `canComment` de
  cada Página (`ok`, `missing`, `unknown` para a conectada por token colado). Com `missing`, a tela esconde o campo para a Página (manda
  `firstComment: ""` naquele destino) e o servidor recusa o comentário nela (`ERR_POST_FIRST_COMMENT_PERMISSION`).
- **Novas tentativas e nunca duas vezes:** as mesmas da fila do Instagram. O pedido que cria o post é marcado **antes**
  (`publishStartedAt`); se o Facebook recusa com resposta, pode tentar de novo; se não responde (ou a volta caiu no meio), o post fica
  "Falhou" pedindo para conferir na Página, sem tentar sozinho. Vídeo com erro de processamento no Facebook é enviado de novo (o que deu
  erro não aparece). Erros: acesso vencido (190) e permissão (10, 200, 3) não tentam de novo; limite de chamadas (4, 17, 32, 613) adia
  1 hora sem contar tentativa; bloqueio (368) não tenta de novo.
- **A automação de comentários** do editor vale para texto e fotos da Página (cria o gatilho "Comentário na Página" com o id do post);
  não vale para o vídeo da Página (`ERR_POST_AUTOMATION_FB_VIDEO`), porque o Facebook devolve o id do vídeo, não o do post que os
  comentários trazem.

## Comentário na Página vira conversa no Messenger (desligado por padrão)
- **Chave:** `facebook_comments_enabled` (padrão `false`), em Conexões > Conectar Página do Facebook (só a administração). Ligada, o login
  pede também `pages_read_engagement` e `pages_manage_engagement` e inscreve a Página no campo **feed** do webhook; cada Página usa
  **Entrar de novo**. Desligada, os comentários que chegarem são ignorados.
- **Gatilho:** "Comentário na Página" (evento `facebook.comment`, em Chatbot e fluxos > Gatilhos), com o mesmo modelo do Instagram:
  Página, id do post (opcional), palavras (inteiras, sem diferença de acento e maiúscula), resposta pública com até 10 variações (uma é
  sorteada), mensagem privada e o fluxo que começa quando a pessoa responde. Vence o mais específico (post, depois palavras, depois o mais
  antigo).
- **Como funciona** (`services/ChannelServices/FacebookComments.ts`): o webhook `feed` da Página (`item=comment`, `verb=add`) chega em
  `channels/meta.ts`; comentário da própria Página, edição, remoção e reação são ignorados. Resposta pública:
  `POST /{comment-id}/comments`. Resposta privada: Send API `POST /me/messages` com `recipient.comment_id` (o Facebook aceita **uma** por
  comentário, em até 7 dias). A resposta da Meta traz o id da pessoa no Messenger (`recipient_id`): quando ela responde, o fluxo do gatilho
  começa naquela conversa, uma vez (`runCommentFlow`).
- **Uma resposta só por comentário:** a linha em `InstagramCommentActions` (a mesma tabela do Instagram, `commentId` único) é a trava; o
  mesmo comentário entregue duas vezes não é respondido de novo. As execuções aparecem no botão **Execuções** do gatilho.
- **Caixa de comentários:** esta versão não tem a caixa de comentários na tela de atendimento (nem para o Instagram). Os comentários da
  Página ficam só no gatilho e nas execuções.

## Publicar no TikTok (desligado por padrão)
- **Chaves:** `posts_tiktok_enabled` (padrão `false`, no aviso do topo de Publicações, `PUT /posts/settings` com `{ tiktok: true }`);
  `tiktok_audited` (padrão `false`, em Publicações > Contas, só a administração); `tiktok_upload_mode` (`file`, o padrão, ou `url`).
- **App:** a administração cadastra em Publicações > **Contas** (parte do TikTok) a `client key` (`tiktok_client_key`) e o `client secret`
  (`tiktok_client_secret`, guardado lacrado). Rotas: `GET|PUT /posts/tiktok/app` (só a administração).
- **Contas:** a tabela `SocialAccounts` (o TikTok não é um canal de conversa). A gestão conecta pelo **Login Kit** (OAuth v2,
  `GET /posts/tiktok/authorize`, volta em `/oauth/tiktok/callback` com o estado assinado) com os escopos `user.info.basic`,
  `video.publish`. O código vira o acesso (24 h) e o refresh token (365 dias) em `POST /v2/oauth/token/`; os dois ficam
  lacrados em `config`. O acesso é renovado sozinho 5 minutos antes de vencer (e uma vez se o TikTok recusar com `access_token_invalid`);
  refresh recusado deixa a conta **Desconectada** e pede para conectar de novo. Remover a conta revoga o acesso no TikTok e volta os
  agendados dela para rascunho. A coordenação vê as contas que ela mesma conectou (a mesma regra das conexões).
- **Tela do post** (exigida pelo TikTok na auditoria; `TiktokOptions.js`, regras em `tiktok.js` e de novo no servidor em
  `TiktokRules.ts`): a tela consulta `creator_info` ao abrir e mostra **Publicando como {apelido}**; a privacidade vem das opções da conta,
  **sem nenhuma marcada de antemão**; comentários, dueto e costura começam desligados e os que a conta desligou no TikTok ficam bloqueados;
  **Divulgar conteúdo comercial** com "Sua marca" (rótulo Conteúdo promocional) e/ou "Conteúdo de marca" (rótulo Parceria paga; não pode
  ser privado), e o texto de consentimento com a Declaração de Uso de Música (e a Política de Conteúdo de Marca com conteúdo de marca); a
  duração do vídeo, lida do arquivo, é conferida com `max_video_post_duration_sec`. Sem auditoria, a tela só libera **Só eu** e explica.
  Só vídeo, sem primeiro comentário e sem automação de comentários.
- **Publicação** (`services/PostServices/Tiktok.ts`, Content Posting API, Direct Post): `POST /v2/post/publish/creator_info/query/`
  (confere de novo privacidade, duração e interações) → `POST /v2/post/publish/video/init/` com `post_info` (título = legenda,
  `privacy_level`, `disable_comment`, `disable_duet`, `disable_stitch`, `brand_content_toggle`, `brand_organic_toggle`) e `source_info`
  (`FILE_UPLOAD`: o sistema envia o arquivo por `PUT` no `upload_url`, em uma parte até 64 MB e em partes de 10 MB acima disso;
  `PULL_FROM_URL`: o TikTok baixa pelo endereço público assinado, o que exige o domínio verificado no painel do TikTok) →
  `POST /v2/post/publish/status/fetch/` a cada 30 s até `PUBLISH_COMPLETE` (no máximo 30 minutos).
- **Novas tentativas e nunca duas vezes:** as da fila. O `init` é marcado **antes** (`publishStartedAt`); recusa com resposta pode tentar
  de novo, sem resposta vira "Falhou" pedindo para conferir no TikTok. Com o `publish_id` guardado, a volta seguinte só consulta a
  situação. `FAILED` no TikTok envia de novo (o que falhou não aparece). Erros: sem `video.publish`, privacidade fora das opções,
  vídeo longo demais, `unaudited_client_can_only_post_to_private_accounts`, `url_ownership_unverified` e `privacy_level_option_mismatch`
  não tentam de novo; `spam_risk_too_many_posts`, `rate_limit_exceeded` e `reached_active_user_cap` adiam 1 hora sem contar tentativa;
  erro 5xx tenta de novo.
- **Antes da auditoria** (o padrão): o TikTok só aceita posts privados (`SELF_ONLY`), de contas **privadas**, e poucas contas por dia
  podem usar o app. Depois do e-mail de aprovação, a administração marca **O TikTok já auditou o app**.
- **Atenção na auditoria:** o TikTok pede que o post saia com a pessoa vendo a tela. O nosso agendamento publica depois, pelo servidor;
  na revisão, explique que a pessoa vê e confirma tudo (privacidade, interações, conteúdo comercial e consentimento) ao agendar e que o
  sistema consulta `creator_info` de novo na hora de publicar. Se o TikTok recusar o agendamento, a saída é publicar na hora.

## O que o dono precisa pedir à Meta
1. No painel do app da Meta (login do Instagram): `instagram_business_content_publish`, com acesso avançado para contas que não são
   da própria empresa. As que já existem: `instagram_business_basic` e `instagram_business_manage_comments` (primeiro comentário).
2. Depois da aprovação: ligar a publicação na tela e usar **Entrar de novo** em cada conta do Instagram.
3. O servidor precisa ter `PUBLIC_URL` em https (a Meta baixa os arquivos por esse endereço).
4. **Páginas do Facebook** (login): no mesmo app da Meta, adicionar o produto **Login do Facebook para Empresas**, cadastrar o endereço de
   volta, assinar o webhook do objeto Page e pedir na **Revisão do app** (acesso avançado) `pages_show_list`, `pages_messaging` e
   `pages_manage_metadata`. A Meta pede vídeo do fluxo e verificação da empresa. Depois: ligar o login em Conexões > Conectar Página do
   Facebook e entrar com cada Página.
5. **Publicar na Página:** pedir também `pages_manage_posts` e `pages_read_engagement` (e `pages_manage_engagement` para o primeiro
   comentário). Quem entra precisa ter a tarefa **Criar conteúdo** (CREATE_CONTENT) na Página. A doc antiga cita `publish_video` para
   vídeo: hoje a Meta cobre vídeo da Página com `pages_manage_posts`; **conferir** na revisão do app se ela pedir.
6. **Comentários da Página:** pedir `pages_read_engagement` e `pages_manage_engagement` (além de `pages_messaging` do login), assinar o
   campo **feed** do objeto Page no webhook do app e, depois da aprovação, ligar os comentários e usar Entrar de novo em cada Página.

7. **TikTok** (developers.tiktok.com, não é a Meta): criar o app da empresa, adicionar **Login Kit** e **Content Posting API** com o
   **Direct Post** ligado, cadastrar o endereço de volta (`{PUBLIC_URL}/oauth/tiktok/callback`, mostrado em Publicações > Contas), pedir os
   escopos `user.info.basic` e `video.publish`, copiar a client key e o client secret para Publicações > Contas e ligar a
   publicação. Para o modo "pelo endereço", verificar o domínio do `PUBLIC_URL` no painel. Depois, enviar o app para a **auditoria**
   (vídeo do fluxo da tela); até lá, só posts privados de contas privadas.

## Banco
Tabela `SocialAccounts` (migração `20270307000001-social-accounts.ts`): as contas das redes que são só de publicação (TikTok):
`network`, `externalId` (o `open_id`, único por rede), `name`, `avatarUrl`, `config` (tokens lacrados, escopos, validades), `status`
(`CONNECTED` ou `DISCONNECTED`) e `ownerId` (quem conectou; vazio = a gestão). `SocialPosts.accountId` aponta para ela (vazio ao apagar).

Tabela `SocialPosts` (migração `20270306000001-social-posts.ts`; `groupId` em `20270323000001-social-post-groups.ts`): `network` (`instagram`, `facebook` ou `tiktok`), `whatsappId` (a conexão), `accountId` (a conta do TikTok), `kind`,
`caption`, `firstComment`, `media` (JSON com os arquivos), `options` (JSON com o que só uma rede usa), `status`, `scheduledAt`,
`publishedAt`, `externalId`, `permalink`, `error`, `poloId`, `createdBy` e as colunas da fila (`attempts`, `nextAttemptAt`,
`claimedAt`, `progress`) e `groupId` (as redes da mesma publicação).

## Horário, privacidade e fila
- **Horário:** o dia e a hora do agendamento valem no fuso da empresa (Configurações > Empresa), não no do navegador. O aviso do sino e o
  nome do gatilho da automação também usam o fuso da empresa (`getAppTz`), não o do servidor.
- **Tempo real:** o aviso `socialPost` (a tela lê a semana de novo) leva o polo e quem criou e só chega à administração, a quem criou e à
  coordenação do polo do post (`libs/socket.ts`). Pode ser qualquer
  hora e minuto; a semana do calendário e o "hoje" seguem o mesmo fuso.
- **Comentários do Instagram:** `InstagramCommentActions` entra no expurgo por retenção (180 dias) e no apagamento do titular
  (`CommentPrivacy.ts`, o texto do comentário vira "apagado").
- **Fila:** editar, apagar e tentar de novo usam gravação condicional (`claimedAt` e `status`); se o publicador reservou o post no
  mesmo instante, a resposta é 409 (`ERR_POST_LOCKED`, `ERR_POST_GROUP_LOCKED` ou `ERR_POST_NOT_FAILED`) e nada é publicado duas vezes.
