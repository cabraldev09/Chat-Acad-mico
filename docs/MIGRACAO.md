# Trocar de servidor ou de banco de dados

Este guia diz o que levar ao mudar a API de servidor (outra hospedagem) ou o banco de dados (outro Postgres), e em que ordem.
Siga na ordem. Não apague nada do servidor antigo antes de conferir a lista do fim.

## O que precisa ir junto

| Peça | Onde está hoje | Por que importa |
|---|---|---|
| Banco inteiro | Postgres (Supabase ou o banco do servidor) | conversas, leads, cursos, usuários, tudo |
| Volume `/data` | disco do servidor (volume `chat-academico-data`) | arquivos que **não** estão no banco |
| `.env` do servidor | `deploy/vps/.env` | endereços, `DATABASE_URL` e, principalmente, o `JWT_SECRET` |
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

### O `JWT_SECRET`

Use **o mesmo `JWT_SECRET`** no servidor novo. Ele é a chave que abre:

- as chaves salvas no sistema (IA, e-mail, Resend, Meta, conexões da API Oficial), guardadas cifradas no banco;
- os documentos das fichas de matrícula (`fichas/`).

Com outro `JWT_SECRET`, o banco e os arquivos chegam, mas essas chaves e esses documentos **não abrem mais**: as chaves precisam ser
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
   - coloque no `.env` novo o **mesmo `JWT_SECRET`** (e o mesmo `JWT_REFRESH_SECRET`) e a `DATABASE_URL` do banco novo;
   - restaure o volume: `docker run --rm -v chat-academico-data:/data -v "$PWD":/b alpine tar xzf /b/dados-AAAA.tar.gz -C /data`
     (descriptografe antes, se for `.enc`);
   - copie o `.backup.env` para `deploy/vps/` com `chmod 600`.
8. **Ligue a API** e confira `/health`.
9. **Configurações de fora** (cada uma aponta para o endereço novo):
   - `deploy/vps/known_hosts`: a linha do servidor novo (o instalador mostra);
   - Vercel: `VITE_BACKEND_URL=https://ENDERECO-NOVO/` (com a barra) e Redeploy;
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
- [ ] Uma ficha de matrícula antiga mostra os documentos (prova de que o `JWT_SECRET` é o mesmo).
- [ ] Configurações > E-mail e chaves de IA aparecem como "já salvas" e um teste de envio funciona.
- [ ] Cada número de WhatsApp está conectado; a API Oficial recebe uma mensagem de teste (webhook da Meta).
- [ ] Pagamentos: a Efí gera uma cobrança de teste (certificado `secrets/efi.p12`).
- [ ] O site na Vercel fala com a API nova (`VITE_BACKEND_URL`).
- [ ] O backup noturno roda no servidor novo e a cópia externa (`.backup.env`) funciona: `bash backup.sh` e `bash verify-backup.sh --offsite`.
- [ ] Só depois de tudo conferido: desligue o servidor antigo e guarde o último backup dele.
