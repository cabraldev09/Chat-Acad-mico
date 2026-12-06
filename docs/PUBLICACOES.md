# Publicações (posts agendados nas redes)

Tela **Publicações** no menu lateral (`/publicacoes`), logo abaixo de Campanhas. Serve para preparar, agendar e acompanhar os posts
do Instagram e da Página do Facebook (cada rede é um valor de `network` na mesma tabela). No editor, a pessoa escolhe a rede, o tipo e
a conta daquela rede.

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
- **Arquivos:** vão pelo envio comum do sistema (`POST /uploads`): até 30 MB por arquivo e 30 envios por hora por pessoa. Ficam na
  pasta pública com nome aleatório e só abrem com link assinado (`helpers/SignedFile.ts`).
- **Situações:** rascunho, agendado, publicando, publicado, falhou (com o motivo). Um post publicando ou publicado não é mais editado.
  Apagar um publicado tira só da lista: o post continua na rede.
- **Calendário:** semana de segunda a domingo, com os rascunhos sem data à parte, e a visão em lista. No celular os dias ficam um
  embaixo do outro.

## Publicar no Instagram (desligado por padrão)
- **Chave:** `posts_instagram_enabled` (padrão `false`). Só a administração liga ou desliga, no aviso do topo da tela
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
  coordenação, a conexão fica com ela como responsável.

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
- **Primeiro comentário:** `POST /{post-id}/comments` pela Página (precisa de `pages_manage_engagement`; sem ela o post fica publicado
  com o aviso).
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

## Banco
Tabela `SocialPosts` (migração `20270306000001-social-posts.ts`): `network` (`instagram` ou `facebook`), `whatsappId` (a conexão), `kind`,
`caption`, `firstComment`, `media` (JSON com os arquivos), `options` (JSON com o que só uma rede usa), `status`, `scheduledAt`,
`publishedAt`, `externalId`, `permalink`, `error`, `poloId`, `createdBy` e as colunas da fila (`attempts`, `nextAttemptAt`,
`claimedAt`, `progress`).
