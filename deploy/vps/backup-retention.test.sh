#!/usr/bin/env bash
# Testa a retenção da cópia externa (Segurança B-1, LGPD) com "docker", "rclone" e "curl" falsos no PATH (nada real é tocado):
#   1. rclone: depois da cópia de hoje, apaga no destino só dados-*/banco-* com mais de KEEP_DAYS dias (14 por padrão)
#   2. KEEP_DAYS=30 -> --min-age 30d
#   3. a cópia falhou -> nada é apagado no destino
#   4. a limpeza no destino falhou -> o monitor recebe /fail (o backup local vale; sai 0)
#   5. restic: depois do backup, forget --keep-within 14d --prune (antes do check); a falha do forget falha o backup externo
#   6. KEEP_DAYS inválido no offsite.sh: "forget" sai 2 sem chamar o restic; "backup" faz a cópia e o check, não esquece nada e sai 3
#   7. a cópia local continua podada em KEEP_DAYS dias
#   8. KEEP_DAYS 0, vazio, "abc" ou 3 no backup.sh -> /fail, sai 1 e nada é apagado (local, rclone, restic); a cópia do dia é feita
#   9. com o rclone de verdade (se instalado; no CI é), num destino local: apaga só dados-AAAA-*/banco-AAAA-* velhos da raiz; ficam
#      os de hoje (mesmo com data de arquivo velha), os de subpasta, os de nome fora do padrão e os recentes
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
TODAY=$(date +%F)
if [ "$RC" = 0 ] && has "rclone delete r2:balde/chat --max-depth 1 --min-age 14d --filter - /dados-$TODAY-* --filter - /banco-$TODAY-*" && has "--filter + /dados-[0-9][0-9][0-9][0-9]-* --filter + /banco-[0-9][0-9][0-9][0-9]-* --filter - ** --quiet" && [ "$(line_of 'rclone copy')" -lt "$(line_of 'rclone delete')" ]; then ok "rclone: apaga no destino o que passou de 14 dias, depois da cópia"; else bad "rclone 14 dias (rc=$RC): $(cat "$CALLS") $OUT"; fi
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
if [ "$RC" = 0 ] && has "forget --tag chat-academico --group-by tags --keep-within 14d --prune" && [ "$(line_of ' backup /backups')" -lt "$(line_of 'forget')" ] && [ "$(line_of 'forget')" -lt "$(line_of ' check')" ]; then ok "restic: forget --keep-within 14d --prune entre o backup e o check"; else bad "restic (rc=$RC): $(cat "$CALLS") $OUT"; fi
run FAKE_FORGET_RC=1
if [ "$RC" = 1 ] && has "https://monitor.exemplo/abc/fail"; then ok "forget falhou: backup externo falha e o monitor sabe"; else bad "forget falhou (rc=$RC): $(cat "$CALLS")"; fi
# 6
: > "$CALLS"
OUT=$(PATH="$T/bin:$PATH" CALLS="$CALLS" DEPLOY_DIR="$T/deploy" BACKUP_DIR="$T/backups" KEEP_DAYS=abc bash "$T/deploy/offsite.sh" forget 2>&1); RC=$?
if [ "$RC" = 2 ] && ! has "restic"; then ok "KEEP_DAYS inválido: offsite.sh forget recusa"; else bad "KEEP_DAYS inválido no forget (rc=$RC): $OUT"; fi
for k in 0 "" 3; do
  : > "$CALLS"
  OUT=$(PATH="$T/bin:$PATH" CALLS="$CALLS" DEPLOY_DIR="$T/deploy" BACKUP_DIR="$T/backups" KEEP_DAYS="$k" bash "$T/deploy/offsite.sh" backup 2>&1); RC=$?
  if [ "$RC" = 3 ] && has " backup /backups" && has " check" && ! has "forget"; then ok "offsite.sh backup com KEEP_DAYS=\"$k\": copia, não esquece nada e falha"; else bad "offsite.sh KEEP_DAYS=\"$k\" (rc=$RC): $(cat "$CALLS") $OUT"; fi
done
# 7
rm -f "$T/deploy/.backup.env"; envfile "BACKUP_RCLONE_REMOTE=r2:balde/chat"
old=$(date -d '-20 days' +%Y%m%d%H%M 2>/dev/null || date -v-20d +%Y%m%d%H%M)
touch -t "$old" "$T/backups/banco-antigo.dump.enc" "$T/backups/dados-antigo.tar.gz.enc"
run
if [ ! -e "$T/backups/banco-antigo.dump.enc" ] && [ ! -e "$T/backups/dados-antigo.tar.gz.enc" ] && ls "$T/backups" | grep -q '^banco-.*\.dump\.enc$'; then ok "a cópia local continua podada em 14 dias"; else bad "poda local: $(ls "$T/backups")"; fi

# 8
printf 'RESTIC_REPOSITORY=s3:exemplo/balde\n' > "$T/deploy/.backup.env"; envfile "BACKUP_RCLONE_REMOTE=r2:balde/chat"
for k in 0 "" abc 3; do
  touch -t "$old" "$T/backups/banco-velho-2026.dump.enc"
  run KEEP_DAYS="$k"
  if [ "$RC" = 1 ] && has "https://monitor.exemplo/abc/fail" && ! has "rclone delete" && ! has "forget" && has "rclone copy" && [ -e "$T/backups/banco-velho-2026.dump.enc" ] && echo "$OUT" | grep -q "KEEP_DAYS inválido"; then ok "KEEP_DAYS=\"$k\": /fail, nada apagado, a cópia do dia feita"; else bad "KEEP_DAYS=\"$k\" (rc=$RC): $(cat "$CALLS") $OUT"; fi
done
rm -f "$T/deploy/.backup.env" "$T/backups/banco-velho-2026.dump.enc"

# 9
if REAL=$(PATH="${PATH#"$T/bin:"}" command -v rclone); then
  mkdir -p "$T/bin2" "$T/remote/sub"
  cp "$T/bin/docker" "$T/bin/curl" "$T/bin2/"
  R="$T/remote"
  for f in "dados-2026-01-10-030000.tar.gz.enc" "banco-2026-01-10-030000.dump.enc" "sub/dados-2026-01-10-030000.tar.gz.enc" "sub/banco-2026-01-10-030000.dump.enc" \
           "banco-copia-manual.dump" "dados-antigos.txt" "outro-sistema-2026-01-10.zip" "dados-$TODAY-000001.tar.gz.enc" "banco-$TODAY-000001.dump.enc"; do
    echo x > "$R/$f"; touch -t "$old" "$R/$f"
  done
  echo x > "$R/banco-2099-01-01-000000.dump.enc"   # recent (its date of file is now)
  envfile "BACKUP_RCLONE_REMOTE=$R"
  : > "$CALLS"
  OUT=$(env -u KEEP_DAYS -u BACKUP_ONLY PATH="$T/bin2:$(dirname "$REAL"):$PATH" CALLS="$CALLS" DEPLOY_DIR="$T/deploy" BACKUP_DIR="$T/backups" bash "$T/deploy/backup.sh" 2>&1); RC=$?
  gone() { [ ! -e "$R/$1" ]; }
  kept() { [ -e "$R/$1" ]; }
  if [ "$RC" = 0 ] && gone "dados-2026-01-10-030000.tar.gz.enc" && gone "banco-2026-01-10-030000.dump.enc" \
     && kept "sub/dados-2026-01-10-030000.tar.gz.enc" && kept "sub/banco-2026-01-10-030000.dump.enc" \
     && kept "banco-copia-manual.dump" && kept "dados-antigos.txt" && kept "outro-sistema-2026-01-10.zip" \
     && kept "dados-$TODAY-000001.tar.gz.enc" && kept "banco-$TODAY-000001.dump.enc" && kept "banco-2099-01-01-000000.dump.enc" \
     && ls "$R" | grep -q "^banco-$TODAY-.*\.dump\.enc$"; then
    ok "rclone real: só dados-/banco-AAAA velhos da raiz saem; subpasta, outros nomes, os de hoje e os recentes ficam"
  else bad "rclone real (rc=$RC): $(cd "$R" && find . -type f | sort | tr '\n' ' ') $OUT"; fi
  # a bad KEEP_DAYS with the real rclone: nothing leaves the destination
  touch -t "$old" "$R/banco-copia-manual.dump"
  for f in "dados-2026-01-11-030000.tar.gz.enc"; do echo x > "$R/$f"; touch -t "$old" "$R/$f"; done
  OUT=$(env -u BACKUP_ONLY PATH="$T/bin2:$(dirname "$REAL"):$PATH" CALLS="$CALLS" DEPLOY_DIR="$T/deploy" BACKUP_DIR="$T/backups" KEEP_DAYS=0 bash "$T/deploy/backup.sh" 2>&1); RC=$?
  if [ "$RC" = 1 ] && kept "dados-2026-01-11-030000.tar.gz.enc"; then ok "rclone real com KEEP_DAYS=0: nada apagado no destino"; else bad "rclone real KEEP_DAYS=0 (rc=$RC): $OUT"; fi
else
  echo "pulado - rclone de verdade não instalado (o CI instala)"
fi

[ "$fails" = 0 ] && echo "todos os testes passaram" || { echo "$fails falha(s)"; exit 1; }
