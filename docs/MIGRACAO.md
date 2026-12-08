# Trocar de servidor ou de banco de dados

Este guia diz o que levar ao mudar a API de servidor (outra hospedagem) ou o banco de dados (outro Postgres), e em que ordem.
Siga na ordem. Não apague nada do servidor antigo antes de conferir a lista do fim.

## O que precisa ir junto

| Peça | Onde está hoje | Por que importa |
|---|---|---|
| Banco inteiro | Postgres (Supabase ou o banco do servidor) | conversas, leads, cursos, usuários, tudo |
| Volume `/data` | disco do servidor (volume `chat-academico-data`) | arquivos que **não** estão no banco |
| `.env` do servidor | `deploy/vps/.env` | endereços, `DATABASE_URL` e, principalmente, o `JWT_SECRET` e a `SEAL_KEY` (se houver) |
| `.backup.env` e senhas do backup | `deploy/vps/.backup.env` e com o dono | abrir as cópias de segurança |
| Configurações de fora | Meta, Resend, Vercel, GitHub | apontam para o endereço da API |

### O volume `/data`

| Pasta | O que tem |
|---|---|
| `public/` | fotos, áudios e documentos das conversas, PDFs das grades (`public/grades`), prints dos cursos (`public/course-materials`), logos, propostas |
| `fichas/` | documentos enviados pela ficha de matrícula, **cifrados** com o `JWT_SECRET` |
| `affiliate-files/` | arquivos dos afiliados |
| `secrets/efi.p12` | certificado da conta Efí (pagamentos) |
| `wwebjs/` e `zapo/` | sessões dos números de WhatsApp por QR Code |

Sem o volume, o banco aponta para arquivos que não existem: as grades, os prints e os anexos das conversas somem das telas.

### O `JWT_SECRET` e a `SEAL_KEY`

Use **o mesmo `JWT_SECRET`** e, se o servidor antigo tinha, **a mesma `SEAL_KEY`** no servidor novo. A `SEAL_KEY` (chave de proteção própria, veja
"Trocar a chave de proteção" abaixo) é a chave que abre o que foi gravado depois dela; o `JWT_SECRET` abre o que foi gravado antes. Elas abrem:

- as chaves salvas no sistema (IA, e-mail, Resend, Efí, Meta, conexões da API Oficial), guardadas cifradas no banco;
- o CPF dos leads e das propostas e os dados da ficha de matrícula, cifrados no banco;
- os documentos das fichas de matrícula (`fichas/`).

Com outro `JWT_SECRET` ou sem a `SEAL_KEY`, o banco e os arquivos chegam, mas essas chaves e esses documentos **não abrem mais**: as chaves precisam ser
digitadas de novo e os documentos das fichas ficam perdidos. Guarde o `.env` antigo num cofre de senhas, nunca no GitHub nem no chat.

## Passo a passo

1. **Avise a equipe** e escolha um horário de pouco movimento. Durante a troca, mensagens que chegarem podem se perder.
2. **Backup completo do servidor antigo** (no servidor, pasta `/opt/chat-academico/deploy/vps`):
   - só o banco, rápido: `BACKUP_ONLY=db bash backup.sh`;
   - banco e volume: `bash backup.sh`.
   Os arquivos ficam em `/opt/backups` (`banco-*.dump` e `dados-*.tar.gz`; com `BACKUP_PASSPHRASE`, terminam em `.enc`).
   Confira que a cópia abre com `bash restore-check.sh` antes de seguir.
3. **Exporte o catálogo** (segurança a mais): Configurações > Sistema > Backup do catálogo > Exportar catálogo. Veja abaixo.
4. **Pare a API antiga** (`docker compose stop api`) para nada mudar depois do backup, e faça mais um `BACKUP_ONLY=db bash backup.sh`.
5. **Copie para fora do servidor**: o dump mais novo, o `dados-*.tar.gz`, o `.env` e o `.backup.env`. Se os arquivos são `.enc`, a
   `BACKUP_PASSPHRASE` precisa estar com o dono (fora do servidor): sem ela as cópias não abrem.
6. **Banco novo**:
   - descriptografe, se for `.enc`: `openssl enc -d -aes-256-cbc -pbkdf2 -in banco-AAAA.dump.enc -out banco.dump`;
   - crie um banco vazio e restaure: `pg_restore --no-owner --no-acl -d "URL_DO_BANCO_NOVO" banco.dump`;
   - use um `pg_restore` da mesma versão do Postgres novo ou mais nova.
   Não rode `npm run db:migrate` antes do restore: o banco precisa estar vazio. Depois do restore, a API roda as migrações pendentes sozinha.
7. **Servidor novo**: instale como em `docs/VPS-HOSTINGER.md` e, antes de ligar a API:
   - coloque no `.env` novo o **mesmo `JWT_SECRET`** (e o mesmo `JWT_REFRESH_SECRET`), a mesma `SEAL_KEY` (se houver) e a `DATABASE_URL` do banco novo;
   - restaure o volume: `docker run --rm -v chat-academico-data:/data -v "$PWD":/b alpine tar xzf /b/dados-AAAA.tar.gz -C /data`
     (descriptografe antes, se for `.enc`);
   - copie o `.backup.env` para `deploy/vps/` com `chmod 600`.
8. **Ligue a API** e confira `/health`.
9. **Configurações de fora** (cada uma aponta para o endereço novo):
   - `deploy/vps/known_hosts`: a linha do servidor novo (o instalador mostra);
   - Vercel: `VITE_BACKEND_URL=https://ENDERECO-NOVO/` (com a barra) e Redeploy;
   - `frontend/vercel.json`: o endereço da API na Content-Security-Policy e nas três regras de prévia de link (`/p`, `/l`, `/curso`,
     veja `docs/POLOS.md`), num PR;
   - Meta (WhatsApp > Configuração): `https://ENDERECO-NOVO/webhooks/meta/<id da conexão>`;
   - Resend > Webhooks: `https://ENDERECO-NOVO/webhooks/resend`;
   - Efí: o webhook de pagamentos, se estiver configurado no painel.
10. **WhatsApp por QR Code**: com o volume `wwebjs/`/`zapo/` restaurado, os números costumam voltar sem novo QR. Se algum pedir QR,
    leia de novo com o celular do número. Não deixe os dois servidores ligados ao mesmo tempo: o WhatsApp derruba a sessão.

## Backup do catálogo (segurança a mais)

Em **Configurações > Sistema > Backup do catálogo** (só o administrador):

- **Exportar catálogo** baixa um `.zip` com `catalog.json` e os arquivos do catálogo: universidades (e logos), polos e cidades, filas,
  etiquetas, respostas rápidas da equipe, etapas do funil, cursos, turmas, regras dos cursos, prints dos cursos, grades (com os PDFs),
  normas, agentes de IA e suas regras, base de conhecimento, fluxos (com as versões publicadas), modelos de proposta e configurações.
- **Nunca vão no arquivo**: usuários e senhas, leads, contatos, conversas, mensagens, fichas, pagamentos, chaves de IA, senha de e-mail,
  dados da Efí, tokens da Meta, nada cifrado com o `JWT_SECRET`, nem o número de revisão dos agentes.
- **Importar catálogo** recebe esse `.zip` (até 100 MB), mostra antes o que seria criado e só grava depois da confirmação.
  Cria só o que falta (reconhece curso por nome e universidade, grade pelo arquivo, polo pelo código ou nome, fila, etiqueta, agente, fluxo e
  modelo pelo nome) e **nunca altera** o que já existe. Agentes de IA chegam **desligados** e fluxos como **rascunho**: as conexões
  de WhatsApp não vão no arquivo, então confira e publique de novo.
- Arquivo listado em `missing` no `catalog.json` não estava no disco na exportação.

Ele não substitui o backup completo: serve para recriar cursos, grades e cadastros num banco novo e vazio, caso o dump não possa ser usado.
Se as grades passarem de 100 MB, copie a pasta `public/grades` do volume à parte.

## Conferir depois de migrar

- [ ] `/health` responde e mostra a versão certa.
- [ ] Login do administrador e de um consultor.
- [ ] Conversas antigas abrem com fotos e áudios (volume `public/` restaurado).
- [ ] Uma grade abre o PDF e um print de curso aparece.
- [ ] Uma ficha de matrícula antiga mostra os documentos (prova de que o `JWT_SECRET` e a `SEAL_KEY` são os mesmos).
- [ ] Configurações > Prontidão: "Segredos protegidos abrem" está em ordem (nenhum segredo que não abre).
- [ ] Configurações > E-mail e chaves de IA aparecem como "já salvas" e um teste de envio funciona.
- [ ] Cada número de WhatsApp está conectado; a API Oficial recebe uma mensagem de teste (webhook da Meta).
- [ ] Pagamentos: a Efí gera uma cobrança de teste (certificado `secrets/efi.p12`).
- [ ] O site na Vercel fala com a API nova (`VITE_BACKEND_URL`).
- [ ] O backup noturno roda no servidor novo e a cópia externa (`.backup.env`) funciona: `bash backup.sh` e `bash verify-backup.sh --offsite`.
- [ ] Só depois de tudo conferido: desligue o servidor antigo e guarde o último backup dele.

## Trocar a chave de proteção (`SEAL_KEY`)

A `SEAL_KEY` é a chave própria que sela as chaves salvas, o CPF e as fichas (`docs/VPS-HOSTINGER.md`, "Chave de proteção"). Ao criá-la no `.env`,
o que for gravado dali em diante já usa a nova; o que estava gravado continua abrindo pela chave antiga (`JWT_SECRET`). O script
`backend/scripts/rotate-seal-key.js` move **tudo** que já está selado para a chave nova e recalcula o hash de busca do CPF. Serve para a
primeira vez (do `JWT_SECRET` para a `SEAL_KEY`) e para trocar uma `SEAL_KEY` por outra.

**O que o script troca:** chaves e senhas de Configurações (IA, e-mail, Efí, Meta), chaves dos agentes de IA, credenciais das conexões,
CPF de leads e propostas (e os hashes de busca), dados das fichas de matrícula e as fotos das fichas (volume). **Não troca:** sessões de
WhatsApp por QR Code, certificado da Efí e senhas de usuários (não são seladas com esta chave).

**Como a busca por CPF se comporta:** o hash de busca (`cpfHash`, `recipientCpfHash`) passa a ser calculado com a `SEAL_KEY`. Durante a
transição a busca aceita o hash novo **e** o antigo (derivado do `JWT_SECRET`), então um lead gravado antes continua sendo achado e a
checagem de CPF repetido continua funcionando. O script grava o hash novo em todos os registros; depois disso só o hash novo existe nas
tabelas, e a busca por ambos continua inofensiva.

Passo a passo (no servidor, pasta `/opt/chat-academico/deploy/vps`):

1. Faça um backup (`BACKUP_ONLY=db bash backup.sh`) e confira que ele abre. O script é de ida: sem o backup não há como desfazer.
2. Gere a chave nova **no seu computador** (`openssl rand -hex 32`) e guarde num cofre de senhas. Não a cole no chat.
3. Pare a API: `docker compose stop api`. Com a API ligada, ela continuaria gravando com a chave antiga e guardando valores em memória.
4. Conferência, que só conta e não grava nada. A chave nova vai **só por variável de ambiente** (o script recusa a chave como argumento e nunca a imprime):

       read -rs SEAL_KEY_NEW && export SEAL_KEY_NEW
       docker compose run --rm -e SEAL_KEY_NEW api node scripts/rotate-seal-key.js --dry-run

   A saída lista, por tipo de dado, quantos valores estão selados, quantos seriam trocados e quantos nenhuma chave abre. Nenhum valor aparece.
5. Troca de verdade: o mesmo comando sem `--dry-run`. O banco é trocado numa transação só (tudo ou nada); as fotos das fichas vêm depois, uma a uma.
   Pode rodar de novo quantas vezes precisar: o que já está na chave nova não é tocado. Saída 0 = tudo certo; 2 = terminou, mas há valores
   que nenhuma chave abre (ficam como estão: a chave que os selou se perdeu); 1 = erro, o banco não foi alterado.
6. Ponha `SEAL_KEY=<a chave nova>` no `.env` e suba a API (`docker compose up -d api`). Ao subir, a API confere por amostra os segredos
   selados e a Prontidão mostra "Chave de proteção própria" e "Segredos protegidos abrem" em ordem.
7. Para trocar uma `SEAL_KEY` que já existe por outra: o mesmo passo a passo, com a `SEAL_KEY` atual ainda no `.env` (o script a usa para abrir) e a chave
   nova em `SEAL_KEY_NEW`. Só depois do script troque o valor no `.env`. Mantenha o `JWT_SECRET` como está: ele continua sendo a segunda chave.

**Se a chave se perder:** o que está selado com ela não abre mais e não há como recuperar. Valores que ainda estavam na chave antiga seguem
abrindo (enquanto o `JWT_SECRET` existir). Digite de novo as chaves de IA, e-mail, Efí e Meta; CPF e fichas só voltam de um backup (banco e volume)
junto da chave. Guardar a chave num cofre de senhas fora do servidor não é opcional.
