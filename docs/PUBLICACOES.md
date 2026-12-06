# Publicações (posts agendados nas redes)

Tela **Publicações** no menu lateral (`/publicacoes`), logo abaixo de Campanhas. Serve para preparar, agendar e acompanhar os posts
do Instagram. Facebook (Página) e TikTok entram depois como outras "redes" na mesma tabela, sem mudar o banco.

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

## Banco
Tabela `SocialPosts` (migração `20270306000001-social-posts.ts`): `network` (hoje `instagram`), `whatsappId` (a conexão), `kind`,
`caption`, `firstComment`, `media` (JSON com os arquivos), `options` (JSON com o que só uma rede usa), `status`, `scheduledAt`,
`publishedAt`, `externalId`, `permalink`, `error`, `poloId`, `createdBy` e as colunas da fila (`attempts`, `nextAttemptAt`,
`claimedAt`, `progress`).
