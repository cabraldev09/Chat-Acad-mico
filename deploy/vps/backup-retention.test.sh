#!/usr/bin/env bash
# Testa a retenção da cópia externa (Segurança B-1, LGPD) com "docker", "rclone" e "curl" falsos no PATH (nada real é tocado):
#   1. rclone: depois da cópia de hoje, apaga no destino só dados-*/banco-* com mais de KEEP_DAYS dias (14 por padrão)
#   2. KEEP_DAYS=30 -> --min-age 30d
#   3. a cópia falhou -> nada é apagado no destino
#   4. a limpeza no destino falhou -> o monitor recebe /fail (o backup local vale; sai 0)
#   5. restic: depois do backup, forget --keep-within 14d --prune (antes do check); a falha do forget falha o backup externo
#   6. KEEP_DAYS inválido no offsite.sh -> sai 2 sem chamar o restic
#   7. a cópia local continua podada em KEEP_DAYS dias
# Uso: bash deploy/vps/backup-retention.test.sh
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/bin" "$T/deploy" "$T/backups"
cp "$HERE/backup.sh" "$HERE/offsite.sh" "$T/deploy/"
CALLS="$T/calls.log"

cat > "$T/bin/docker" <<'STUB'
#!/usr/bin/env bash
# docker falso: a versão e a URL do banco, um "dump" e um "tar" de mentira; o restic só registra a chamada
echo "docker $*" >> "$CALLS"
case "$*" in
  *server_version_num*) printf 16; exit 0;;
  *DATABASE_URL*) echo "postgres://exemplo"; exit 0;;
  *pg_dump*) cat >/dev/null; echo "dump de exemplo"; exit 0;;
  *alpine\ tar*) echo "arquivos de exemplo"; exit 0;;
  *restic*forget*) exit "${FAKE_FORGET_RC:-0}";;
  *restic*) exit 0;;
esac
exit 0
STUB
cat > "$T/bin/rclone" <<'STUB'
#!/usr/bin/env bash
echo "rclone $*" >> "$CALLS"
case "$1" in
  copy) exit "${FAKE_COPY_RC:-0}";;
  delete) exit "${FAKE_DELETE_RC:-0}";;
esac
exit 0
STUB
cat > "$T/bin/curl" <<'STUB'
#!/usr/bin/env bash
echo "curl $*" >> "$CALLS"
exit 0
STUB
chmod +x "$T/bin/docker" "$T/bin/rclone" "$T/bin/curl"

fails=0
ok() { echo "ok   - $1"; }
bad() { echo "FALHA - $1"; fails=$((fails+1)); }
envfile() { printf 'BACKUP_PASSPHRASE=frase-de-teste\nHEALTHCHECK_URL=https://monitor.exemplo/abc\n%s\n' "${1:-}" > "$T/deploy/.env"; }
run() { : > "$CALLS"; OUT=$(env -u KEEP_DAYS -u BACKUP_ONLY PATH="$T/bin:$PATH" CALLS="$CALLS" DEPLOY_DIR="$T/deploy" BACKUP_DIR="$T/backups" "$@" bash "$T/deploy/backup.sh" 2>&1); RC=$?; }
has() { grep -qF -- "$1" "$CALLS"; }
line_of() { grep -nF -- "$1" "$CALLS" | head -1 | cut -d: -f1; }
rm -f "$T/deploy/.backup.env"

# 1
envfile "BACKUP_RCLONE_REMOTE=r2:balde/chat"
run
if [ "$RC" = 0 ] && has "rclone delete r2:balde/chat --min-age 14d --include dados-* --include banco-* --quiet" && [ "$(line_of 'rclone copy')" -lt "$(line_of 'rclone delete')" ]; then ok "rclone: apaga no destino o que passou de 14 dias, depois da cópia"; else bad "rclone 14 dias (rc=$RC): $(cat "$CALLS") $OUT"; fi
# 2
run KEEP_DAYS=30
if has "--min-age 30d"; then ok "KEEP_DAYS=30 vale no destino"; else bad "KEEP_DAYS=30: $(cat "$CALLS")"; fi
# 3
run FAKE_COPY_RC=1
if ! has "rclone delete"; then ok "cópia falhou: nada apagado no destino"; else bad "apagou depois de uma cópia que falhou"; fi
# 4
run FAKE_DELETE_RC=1
if [ "$RC" = 0 ] && has "https://monitor.exemplo/abc/fail" && echo "$OUT" | grep -q "a limpeza das cópias antigas"; then ok "limpeza falhou: monitor avisado"; else bad "limpeza falhou (rc=$RC): $(cat "$CALLS") $OUT"; fi
# 5
envfile ""
printf 'RESTIC_REPOSITORY=s3:exemplo/balde\n' > "$T/deploy/.backup.env"
run
if [ "$RC" = 0 ] && has "forget --tag chat-academico --keep-within 14d --prune" && [ "$(line_of ' backup /backups')" -lt "$(line_of 'forget')" ] && [ "$(line_of 'forget')" -lt "$(line_of ' check')" ]; then ok "restic: forget --keep-within 14d --prune entre o backup e o check"; else bad "restic (rc=$RC): $(cat "$CALLS") $OUT"; fi
run FAKE_FORGET_RC=1
if [ "$RC" = 1 ] && has "https://monitor.exemplo/abc/fail"; then ok "forget falhou: backup externo falha e o monitor sabe"; else bad "forget falhou (rc=$RC): $(cat "$CALLS")"; fi
# 6
: > "$CALLS"
OUT=$(PATH="$T/bin:$PATH" CALLS="$CALLS" DEPLOY_DIR="$T/deploy" BACKUP_DIR="$T/backups" KEEP_DAYS=abc bash "$T/deploy/offsite.sh" backup 2>&1); RC=$?
if [ "$RC" = 2 ] && ! has "restic"; then ok "KEEP_DAYS inválido: offsite.sh recusa"; else bad "KEEP_DAYS inválido (rc=$RC): $OUT"; fi
# 7
rm -f "$T/deploy/.backup.env"; envfile "BACKUP_RCLONE_REMOTE=r2:balde/chat"
old=$(date -d '-20 days' +%Y%m%d%H%M 2>/dev/null || date -v-20d +%Y%m%d%H%M)
touch -t "$old" "$T/backups/banco-antigo.dump.enc" "$T/backups/dados-antigo.tar.gz.enc"
run
if [ ! -e "$T/backups/banco-antigo.dump.enc" ] && [ ! -e "$T/backups/dados-antigo.tar.gz.enc" ] && ls "$T/backups" | grep -q '^banco-.*\.dump\.enc$'; then ok "a cópia local continua podada em 14 dias"; else bad "poda local: $(ls "$T/backups")"; fi

[ "$fails" = 0 ] && echo "todos os testes passaram" || { echo "$fails falha(s)"; exit 1; }
