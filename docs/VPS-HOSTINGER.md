# Servidor da API na Hostinger (no lugar da Contabo)

O site continua na Vercel e o banco no Supabase. A VPS só roda a API: webhooks da Meta e do Resend, tempo real e rotinas.

A Vercel publica só o `main` (`frontend/vercel.json`, `git.deploymentEnabled`). Branches de PR não geram prévia, porque o plano gratuito aceita 100 publicações por dia e as prévias esgotavam o limite, travando a publicação do `main`. A tela de cada PR é conferida pelo teste `telas` do CI.
Trocar de servidor não apaga conversas nem leads, porque eles ficam no banco. Ficam para trás, se não forem copiados, os arquivos
do volume `/data` (fotos e documentos das conversas, PDFs das grades, prints dos cursos, documentos das fichas, certificado da Efí) e
as sessões de WhatsApp por QR. O passo a passo completo, com o que levar e em que ordem, está em `docs/MIGRACAO.md`.

## 1. Comprar
- Na Hostinger, escolha VPS **KVM 1** ou **KVM 2**. Prefira o período de 12 ou 24 meses: no plano mensal a renovação dobra de preço.
- **Localização: Brasil (São Paulo).**
- **Sistema: Ubuntu 24.04**, sem painel.
- **Backups automáticos:** necessários. O banco fica no Supabase, mas os arquivos do volume `/data` (anexos das conversas, grades,
  fichas, certificado da Efí, sessões do WhatsApp) e o `.env` com o `JWT_SECRET` ficam só no servidor. Ative o backup da Hostinger ou,
  no mínimo, o `deploy/vps/backup.sh` com cópia externa (`.backup.env`). Veja `docs/MIGRACAO.md`.
- Anote o **IP** e a **senha de root**.

## 2. Antes de instalar
1. **Supabase:** abra o projeto do banco do Chat. Se estiver *Paused*, clique em **Restore**. Depois copie **Connect → Session pooler** (a `DATABASE_URL`).
2. **GitHub:** crie um token **fine-grained**, só deste repositório, com **Contents: Read**, em Settings → Developer settings → Personal access tokens. Ele serve só para o primeiro clone e não fica no servidor.
3. **GitHub Actions:** rode **"Mostrar a chave pública de deploy"** e copie a linha `ssh-ed25519 …` (a `DEPLOY_PUBKEY`).

## 3. Instalar
No terminal do navegador da Hostinger (ou `ssh root@IP`):

```bash
curl -fsSL -H "Authorization: Bearer SEU_TOKEN" \
  https://raw.githubusercontent.com/cabraldev09/Chat-Acad-mico/main/deploy/vps/install.sh -o install.sh
GH_TOKEN=SEU_TOKEN DEPLOY_PUBKEY="ssh-ed25519 AAAA... deploy-chat-academico" bash install.sh
```

O instalador pede:
- **Endereço da API:** aceite o sugerido, `IP-com-traços.sslip.io`.
- **Endereço do site.**
- **`DATABASE_URL`.**
- **E-mail e senha do administrador.**

No fim ele mostra a linha para `deploy/vps/known_hosts`.

## 4. Ligar o resto
1. **`deploy/vps/known_hosts`:** troque a linha pela nova. É o único lugar com o endereço do servidor; os workflows leem dali.
2. **Vercel:** em `VITE_BACKEND_URL`, coloque `https://NOVO-ENDERECO/` (com a barra) e faça **Redeploy**.
3. **Meta** (developers.facebook.com → WhatsApp → Configuração): na URL de retorno, use `https://NOVO-ENDERECO/webhooks/meta/<id da conexão>`.
4. **Resend → Webhooks:** o endpoint passa a ser `https://NOVO-ENDERECO/webhooks/resend`.
5. **Se o `JWT_SECRET` mudou (e não havia `SEAL_KEY`), digite de novo no Chat as chaves salvas.** Elas são cifradas com o `JWT_SECRET` do
   servidor, então com outro valor as do servidor antigo não abrem (os documentos das fichas também não). Usar o mesmo `JWT_SECRET` (e a
   mesma `SEAL_KEY`, se houver) evita este passo:
   - token, App Secret e Verify Token da conexão API Oficial;
   - chave e segredo do webhook do Resend;
   - chaves de IA;
   - senha de e-mail.
6. **Contabo:** cancele a VPS antiga e o saldo em aberto.

## Chave de proteção (`SEAL_KEY`)

O que o sistema guarda cifrado no banco (chaves de IA, senha de e-mail, chaves da Efí e da Meta, credenciais das conexões, CPF de leads e
propostas, dados da ficha de matrícula) e os documentos das fichas (pasta `fichas/` do volume) são protegidos com uma chave. Sem
`SEAL_KEY`, essa chave sai do `JWT_SECRET`: trocar o `JWT_SECRET` (por exemplo, para derrubar todos os logins) faria tudo isso se perder.
A `SEAL_KEY` separa as duas coisas.

- **Gerar:** no seu computador, `openssl rand -hex 32` (64 caracteres). Nunca escreva a chave no chat, em issue ou em arquivo do GitHub.
- **Onde pôr:** uma linha `SEAL_KEY=...` no `.env` do servidor (`/opt/chat-academico/deploy/vps/.env`) e a mesma chave num cofre de senhas,
  fora do servidor, junto do `JWT_SECRET`. Depois rode "Reiniciar a API".
- **O que muda sozinho:** com a `SEAL_KEY`, tudo que for gravado dali em diante usa a chave nova. O que já estava gravado continua abrindo
  (o servidor tenta a `SEAL_KEY` e, se não abrir, a chave do `JWT_SECRET`) e a busca por CPF acha os dois tipos de registro. Nada quebra.
- **Mover o que já existe para a chave nova (rotação):** passo a passo em `docs/MIGRACAO.md`, "Trocar a chave de proteção". Enquanto isso não
  é feito, o `JWT_SECRET` ainda protege os dados antigos, e a Prontidão mostra "Chave de proteção própria" como recomendação.
- **Se perder a chave:** os dados selados com ela **não abrem mais e não há como recuperar** (cifra AES-256-GCM). Valores que ainda estão na
  chave antiga (`JWT_SECRET`) continuam abrindo. Para o resto: digite de novo as chaves de IA, e-mail, Efí e Meta e as conexões; o CPF dos
  leads e propostas e os documentos das fichas precisam vir de um backup do banco e do volume que ainda tenham a chave. Por isso a cópia da
  chave no cofre é obrigatória.
- **Conferência:** ao subir, a API confere por amostra se todo segredo selado abre com alguma chave e, se algum não abrir, escreve um aviso
  no registro (só contagens, nenhum valor) e mostra o item "Segredos protegidos abrem" na Prontidão.
## Imagem montada no GitHub (atualização rápida)

**Como funciona.** A cada commit da `main`, o workflow **"Montar a imagem da API"** (`build-image.yml`) monta a imagem da API com o mesmo `Dockerfile` e
o mesmo contexto que o servidor usa e a guarda no GitHub em `ghcr.io/<dono>/<repositório>-api:<commit completo>` (e `:main`). Ele **não publica nada**:
a publicação continua só pela trava do rótulo `publicar` ("Atualizar a VPS"). Na hora de atualizar, o `update.sh` chama `deploy/vps/pull-image.sh`, que
tenta baixar a imagem daquele commit, confere o commit (rótulo da imagem) e a arquitetura, e só então usa a imagem (`docker compose up -d --no-build`).
O "Atualizar a VPS" espera até 10 minutos pela imagem do commit; se ela falhou, não existe ou demorou, segue sem ela.

**Volta segura.** Se baixar a imagem falhar por qualquer motivo (pacote privado sem token, sem rede, imagem ainda não montada, mais de 5 minutos, commit
ou arquitetura diferentes, ou a imagem baixada não subir), o servidor monta a imagem aqui, exatamente como antes. Nada é derrubado: a etiqueta da
versão no ar só muda depois que a imagem foi conferida, e a imagem anterior (`chat-academico-api:prev`) continua guardada para o retorno automático.

**Como saber o que foi usado.** No log da atualização (`/var/log/chat-academico-update.log`, ou a saída do "Atualizar a VPS"):
- `imagem pronta: usando a imagem baixada do GitHub (abc1234)` e `no ar com a imagem baixada do GitHub`: usou a imagem pronta.
- `imagem pronta: não usada (motivo); montando no servidor`: voltou para o build local; o motivo vem escrito.

**Como desligar.** Ponha `IMAGE_PULL=off` em `/opt/chat-academico/deploy/vps/.imagem.env` (ou na variável de ambiente do `update.sh`). Para voltar, apague a linha.

**O que o dono precisa fazer (um passo, escolha uma opção).** Sem nenhuma das duas, tudo continua funcionando, só que montando no servidor.
1. **Pacote público (mais simples):** depois do primeiro "Montar a imagem da API" que terminar, abra GitHub › o perfil ou a organização › **Packages** ›
   o pacote `<repositório>-api` › **Package settings** › **Change visibility** › Public. A imagem tem só o código do sistema, sem senhas (as chaves
   ficam no `.env` do servidor), mas tornar público também expõe o código-fonte do backend: se o repositório precisa continuar privado, use a opção 2.
2. **Pacote privado com token de leitura:** crie um token **classic** só com a permissão `read:packages` (Settings › Developer settings › Personal access
   tokens › Tokens (classic)). No servidor, crie `/opt/chat-academico/deploy/vps/.imagem.env` (`chmod 600`) com as linhas `GHCR_TOKEN=...` e, se o
   usuário do token não for o dono do repositório, `GHCR_USER=...`. Escreva o token direto no servidor (terminal da Hostinger), **nunca** no chat, em
   código, em issue ou em log. Este arquivo não é o `.env` da API (esse entra no contêiner exposto à internet) e não vai para o Git. O token entra
   por entrada padrão no `docker login --password-stdin`, nunca como argumento, e o servidor sai do login logo depois de baixar.
   Se o pacote foi criado por um workflow, confira em **Package settings › Manage Actions access** que o repositório tem acesso de leitura.

**Primeira vez.** A primeira atualização depois de esta mudança entrar ainda roda o `update.sh` antigo (monta no servidor); a imagem pronta passa a ser usada
da seguinte em diante, e só se o "Montar a imagem da API" já tiver terminado para o commit.

## Trava de publicação (rótulo `publicar`)

O workflow "Atualizar a VPS" só publica o commit da `main` que veio de um PR **mesclado com o rótulo `publicar`** (`deploy/vps/check-label.js`; `check-ci.js` repete a conferência).

- **Quem aplica:** só a coordenação (Maestro), depois da auditoria e da aprovação do dono. Nenhuma outra frente aplica o rótulo.
- **Publicar leva a `main` inteira, então a trava confere todos os commits:** desde a última versão publicada até a ponta da `main`, **cada
  commit** precisa vir de um PR mesclado com o rótulo. Se um PR anterior ficou sem rótulo, a publicação do seguinte também espera, e o aviso
  lista os commits sem autorização (PR e motivo). A versão publicada é a que está no ar (`GIT_SHA` do servidor; no GitHub, a última execução de
  "Atualizar a VPS" cuja etapa "Atualiza a VPS" terminou com sucesso). Mais de 100 commits desde a última publicação, ou uma versão publicada
  que não está na história da `main`, falham fechado: publique por partes e confira antes.
- **O rótulo vale só se foi aplicado depois do último commit do PR:** empurrar um commit novo no PR depois do rótulo (inclusive "atualizar
  com o main") deixa o rótulo desatualizado; a coordenação aplica de novo (remove e põe) depois da última conferência. A comparação usa
  **só o relógio do GitHub**: o último evento `labeled` (lidos todos os eventos do PR, página por página) contra o início da primeira
  verificação (check run) do último commit do PR; a data escrita dentro do commit não conta, porque quem commita a controla. PR sem
  verificações não tem horário e o rótulo não vale.
- **Parada cedo e cota da API:** a conferência para no primeiro commit sem autorização (o aviso cita esse e diz que outros podem faltar);
  o cron do servidor repete a cada 5 minutos, então isso evita centenas de consultas por hora.
- **Servidor (`update.sh`):** a versão no ar vem do `GIT_SHA` do contêiner da API. Se a API estiver doente e a conferência rodar num contêiner
  novo (`docker run`), o `update.sh` passa a versão do checkout como `PUBLISHED_SHA` (o checkout volta à versão no ar quando uma atualização
  falha). Mesmo assim, o `GH_TOKEN` usado no servidor precisa de leitura de **Pull requests**, **Contents/Checks** e, para achar a última
  publicação pelo histórico do GitHub (quando não há `GIT_SHA` nem `PUBLISHED_SHA`), **Actions: read**; sem isso a conferência falha fechada e
  a atualização não acontece. Não verifiquei o token do servidor.
- **Mesclar sem o rótulo:** o código fica na `main`, o workflow termina em sucesso com o aviso "Publicação aguardando o rótulo publicar" e o `/health` continua na versão anterior.
- **Rótulo aplicado depois do merge:** rode "Atualizar a VPS" (`workflow_dispatch`) na `main`. A regra é a mesma: só publica a ponta da `main`, e só se o PR dela tiver o rótulo. (Escolhido no lugar de disparar por evento de rótulo: é mais simples e deixa a hora da publicação sob controle da coordenação.)
- **Commit sem PR** (push direto): não publica.
- **Se a API do GitHub não responder:** o job falha (vermelho) e nada é publicado; reexecute depois.
- **Limite conhecido:** o rótulo é só um filtro do workflow; quem tem escrita no repositório pode aplicá-lo ou criar outro workflow. A proteção real de branch não existe no plano atual para repositório privado.
- **Reverter:** reverta o commit da trava; o deploy volta a publicar todo merge.

## Monitor e alertas

O que avisa quando algo dá errado, e onde o aviso chega.

| O quê | Como avisa | O que configurar |
|---|---|---|
| **API fora do ar** (servidor parado, sem internet, travado) | O workflow **"Monitor da API"** abre `/health` a cada 10 minutos, de fora do servidor. Com duas falhas seguidas, abre o aviso "API fora do ar" (issue com o rótulo `monitor`) e o GitHub manda e-mail a quem acompanha o repositório. Fecha sozinho quando a API volta. | Nada, se a API for `https://187-53-126-152.sslip.io` (o endereço que o site usa hoje). Outro endereço, como um domínio próprio: GitHub › Settings › Secrets and variables › Actions › **Variables** › `API_URL`. Para receber o e-mail: no repositório, **Watch** › All Activity (ou Custom › Issues). |
| **Erros do servidor** (falha não tratada, erro de uma tarefa de fundo) | E-mail do **Sentry** para cada erro novo. | Crie uma conta em sentry.io (o plano gratuito basta), um projeto **Node.js**, copie o **DSN** e ponha `SENTRY_DSN=...` no `.env` do servidor (`/opt/chat-academico/deploy/vps/.env`). Depois rode "Reiniciar a API". |
| **Envios sem confirmação** do WhatsApp e **mensagens da Meta** que falharam de vez | Aviso no **sino** da gestão, uma vez por dia para cada tipo, com a quantidade e o link para Configurações › Entregas e arquivos. | Nada: já vem ligado. |
| **Backup** da noite, de hora em hora e o teste de restauração | Cada um avisa o **próprio** monitor de "ping" (início, sucesso e falha). Antes, o de hora em hora usava o mesmo da noite e escondia a falha dela. | Crie 3 checks no healthchecks.io (gratuito), com e-mail ou WhatsApp, e ponha no `.env`: `HEALTHCHECK_URL` (noite, diário), `HEALTHCHECK_URL_DB` (a cada hora) e `HEALTHCHECK_URL_RESTORE` (semanal). |
| **Número QR que cai logo depois de o servidor subir** (uma atualização do WhatsApp Web pode quebrar a página que os números abrem) | Aviso no sino da gestão, uma vez por dia por número, sugerindo conferir a versão (`WWEBJS_WEB_VERSION`, `docs/WHATSAPP-NUMEROS.md`). | Nada: já vem ligado. |
| **Número do WhatsApp fora do ar**, token vencendo, orçamento a 80% e 100%, envios pausados pela proteção | Aviso no sino da gestão (e e-mail para número fora do ar). | Nada: já vem ligado. Para o orçamento, defina os tetos em Configurações › Limites e orçamento. |

A **Prontidão do sistema** (Configurações) mostra se o teto de gasto da IA e o aviso de erros (Sentry) estão ligados, se a chave de proteção própria
(`SEAL_KEY`) está em uso, a memória do servidor e quantos números QR ela comporta (`WHATSAPP_MAX_QR`).

Observação: o GitHub desliga workflows agendados de repositórios sem nenhuma atividade por 60 dias. Se isso acontecer, ele avisa por
e-mail; reative em Actions › "Monitor da API" › Enable workflow.

## Custos de referência (nov/2026)
| Opção | Preço |
|---|---|
| Contabo antiga | US$ 9 + US$ 2 da região EUA (≈ R$ 113 com impostos) |
| Hostinger KVM 1 | R$ 30–40/mês nos planos longos |
| Hostinger KVM 2 | R$ 57/mês nos planos longos; no mensal renova por R$ 109 |
