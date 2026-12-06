# Servidor perdido: cópias fora do servidor e como voltar (ESP-019, parte C)

O que existe para não perder dados quando o único servidor some (disco queimado, conta encerrada, servidor apagado por engano), e os passos
para subir de novo a operação e cada cliente numa VPS nova.

## O que sai do servidor, e quando

| O quê | Quando | Script | Para onde (`BACKUP_RCLONE_REMOTE`) | Senha |
|---|---|---|---|---|
| Banco da operação | toda hora e toda noite | `deploy/vps/backup.sh` | raiz do destino | `BACKUP_PASSPHRASE` |
| Arquivos da operação (tar do `/data`) | toda noite | `deploy/vps/backup.sh` | raiz do destino | `BACKUP_PASSPHRASE` |
| **Anexos** da operação (`/data/public`) | **toda hora** (min. 41) | `deploy/vps/copia-horaria.sh` | `operacao/anexos` | `BACKUP_PASSPHRASE` |
| **Sessão de cada número QR** | **até 5 min depois** de o número ficar pronto (QR lido) | `copia-horaria.sh --sessoes` | `operacao/sessoes` | `BACKUP_PASSPHRASE` |
| Banco e arquivos de cada cliente | toda noite (e só o banco, toda hora) | `deploy/tenants/backup-cliente.sh` | `clientes/<cliente>/backups` | **a do cliente** |
| Anexos e sessões de cada cliente | como os da operação | `copia-horaria.sh` | `clientes/<cliente>/anexos` e `sessoes` | **a do cliente** |
| Senha de backup de cada cliente | uma vez (e quando mudar) | os dois acima | `clientes/<cliente>/chave-de-backup.rsa` | **chave de recuperação do dono** |

- A cópia de hora em hora usa `rclone copy`, **nunca** `sync`: um arquivo apagado no servidor continua no destino.
- Anexos e sessões saem cifrados pelo próprio rclone (remoto `crypt` criado só no ambiente do script). Os nomes também são cifrados, inclusive
  o número da sessão. Caches do navegador não saem.
- A senha de cada cliente fica em `/opt/chat-academico-clientes/<cliente>/backup.env` (600, do root), fora do `.env` do contêiner dele. A
  senha da operação não abre as cópias de um cliente, e a de um cliente não abre as de outro.
- **Chave de recuperação:** a senha de cada cliente também sai do servidor, cifrada com a **chave pública** de recuperação do dono
  (`BACKUP_RECOVERY_PUBKEY`). A chave **privada** nunca vai ao servidor. Sem ela, perder o servidor perderia as senhas e, com elas, as cópias dos
  clientes. Por isso, com clientes e sem essa chave, a cópia falha e avisa o monitor.
- Perda máxima esperada: 1 h de anexos, 1 h de banco; sessões, o que mudou nos minutos depois da última cópia. **Não medido** num servidor de
  verdade: são os intervalos do cron.

## Ligar (uma vez, pelo dono)

Nada disso roda enquanto `HEALTHCHECK_URL_FILES` estiver vazio: a operação de hoje não muda.

1. No seu computador (não no servidor), crie a chave de recuperação e guarde a **privada** no seu gerenciador de senhas ou num pendrive:
   ```bash
   openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:4096 -out recuperacao-clientes.key
   openssl pkey -in recuperacao-clientes.key -pubout -out recuperacao-clientes.pub
   ```
2. Copie **só** o `recuperacao-clientes.pub` para `/opt/chat-academico/deploy/vps/` no servidor.
3. No `/opt/chat-academico/deploy/vps/.env`:
   - `BACKUP_RCLONE_REMOTE` e `BACKUP_PASSPHRASE` (já usados pelo backup da noite);
   - `BACKUP_RECOVERY_PUBKEY=/opt/chat-academico/deploy/vps/recuperacao-clientes.pub`;
   - `HEALTHCHECK_URL_FILES=` um check novo no healthchecks.io, com período de 1 hora. **Este é o interruptor.**
4. Guarde também, fora do servidor, o `.env` da operação. Sem a `BACKUP_PASSPHRASE` dele, nada da operação abre.
5. Confira em até 1 hora: o check fica verde e `/var/log/chat-academico-copia.log` mostra "anexos copiados".

O teste semanal (`verify-backup.sh`, domingo às 5 h) passa a baixar também uma amostra de anexos e de uma sessão, de um ambiente por semana, em
rodízio, e a comparar o hash com o original. Um arquivo que não volta ou não confere dá `/fail` em `HEALTHCHECK_URL_RESTORE`.

Para desligar: apague `HEALTHCHECK_URL_FILES` do `.env`. Nada é apagado no destino.

## Voltar numa VPS nova

Tempo: **não medido**. A meta proposta na ESP-019 (decisão D3 do dono) é 4 horas. Meça no primeiro ensaio e anote aqui.

### Operação
1. Instale a VPS nova como em `docs/VPS-HOSTINGER.md` ("Instalar"), com o `.env` guardado (passo 4 acima) e o rclone configurado para o
   mesmo destino.
2. Banco: baixe o `banco-*.dump.enc` mais recente do destino e restaure como em `docs/BANCO-DE-DADOS.md` ("Restaurar").
3. Arquivos: abra o `dados-*.tar.gz.enc` da última noite no volume `chat-academico-data` e, por cima, traga anexos e sessões mais novos:
   ```bash
   cd /opt/chat-academico/deploy/vps
   D=$(docker volume inspect -f '{{.Mountpoint}}' chat-academico-data)
   R=$(grep -E '^BACKUP_RCLONE_REMOTE=' .env | cut -d= -f2-)
   export RCLONE_CONFIG_CIFRA_TYPE=crypt RCLONE_CONFIG_CIFRA_REMOTE="$R/operacao/anexos"
   export RCLONE_CONFIG_CIFRA_PASSWORD=$(grep -E '^BACKUP_PASSPHRASE=' .env | cut -d= -f2- | rclone obscure -)
   rclone copy CIFRA: "$D/public"
   export RCLONE_CONFIG_CIFRA_REMOTE="$R/operacao/sessoes"
   rclone copy CIFRA: "$D/wwebjs"
   chown -R 1000:1000 "$D"
   ```
4. Suba a API. Os números QR com sessão copiada voltam sem ler o QR de novo; os outros pedem o QR.

### Cada cliente
1. Abra a senha dele, no seu computador, com a chave privada:
   ```bash
   rclone copyto "<destino>/clientes/escola-a/chave-de-backup.rsa" chave.rsa
   openssl pkeyutl -decrypt -inkey recuperacao-clientes.key -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256 -in chave.rsa
   ```
2. No servidor novo, recrie o cliente com `deploy/tenants/novo-cliente.sh escola-a ...` e, **antes do primeiro backup**, ponha essa senha em
   `/opt/chat-academico-clientes/escola-a/backup.env` (`BACKUP_PASSPHRASE=...`, permissão 600).
3. Banco: o `banco-*.dump.enc` mais novo de `clientes/escola-a/backups`, aberto com essa senha e restaurado como em
   `docs/AMBIENTES-POR-CLIENTE.md` ("Se a migração de um cliente falhar").
4. Anexos e sessões: como na operação, com o volume `cliente-escola-a-data`, `clientes/escola-a/anexos` e `clientes/escola-a/sessoes`, e a
   senha do cliente.

## Fora desta parte
- Mover anexos para armazenamento de objetos (S3/R2) e sessões para `RemoteAuth`: só se o ensaio mostrar um tempo de volta acima da meta.
- Partes A (monitor por ambiente) e B (página de status e SLA) da ESP-019: esperam as decisões D1 a D3 do dono.
