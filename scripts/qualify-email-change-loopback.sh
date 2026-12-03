#!/usr/bin/env bash
# Disposable only. The caller supplies the reviewed local binaries.
set -euo pipefail
umask 077
unset HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy NODE_USE_ENV_PROXY
root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
: "${PG_BIN:?set PG_BIN to the disposable PostgreSQL bin directory}"
: "${AUTH_BIN:?set AUTH_BIN to the pinned GoTrue executable}"
: "${MAILPIT_BIN:?set MAILPIT_BIN to the pinned Mailpit executable}"
[[ "$PG_BIN" = /* && "$AUTH_BIN" = /* && "$MAILPIT_BIN" = /* ]] || exit 2
for executable in "$PG_BIN/initdb" "$PG_BIN/postgres" "$PG_BIN/pg_ctl" "$AUTH_BIN" "$MAILPIT_BIN"; do
  [[ -x "$executable" ]] || { echo 'A required local binary is unavailable.' >&2; exit 2; }
done
# Refuse to start if a test port already belongs to another process.
node --input-type=module <<'JS'
import { createServer } from 'node:net';
for (const port of [38432, 38025, 38026, 38881, 38444]) {
  const server = createServer();
  try {
    await new Promise((resolve, reject) =>
      server.once('error', reject).listen(port, '127.0.0.1', resolve));
    await new Promise(resolve => server.close(resolve));
  } catch {
    console.error('A required disposable loopback port is not available.');
    process.exit(2);
  }
}
JS
run="$(mktemp -d)"
pg_started=false
cleanup() {
  [[ -z "${auth_pid:-}" ]] || { kill "$auth_pid" 2>/dev/null || :; wait "$auth_pid" 2>/dev/null || :; }
  [[ -z "${mail_pid:-}" ]] || { kill "$mail_pid" 2>/dev/null || :; wait "$mail_pid" 2>/dev/null || :; }
  if "$pg_started"; then "$PG_BIN/pg_ctl" -D "$run/pg" -m fast -w stop >/dev/null 2>&1 || :; fi
  rm -rf -- "$run"
}
trap cleanup EXIT
export PGHOST=127.0.0.1 PGPORT=38432 PGUSER=postgres
openssl req -x509 -newkey rsa:2048 -noenc -days 1 -subj /CN=localhost \
  -addext subjectAltName=IP:127.0.0.1 -out "$run/cert.pem" -keyout "$run/key.pem" >/dev/null 2>&1
openssl rand -hex 32 >"$run/pg-password"
"$PG_BIN/initdb" --auth-local=trust --auth-host=scram-sha-256 --pwfile="$run/pg-password" \
  --username=postgres --locale=C -D "$run/pg" >"$run/init.log"
printf 'CREATE SCHEMA auth;\n' | "$PG_BIN/postgres" --single -D "$run/pg" postgres >"$run/bootstrap.log" 2>&1
"$PG_BIN/pg_ctl" -D "$run/pg" -l "$run/postgres.log" -o "-p 38432 -h 127.0.0.1 -c unix_socket_directories=''" -w start >/dev/null
pg_started=true
"$MAILPIT_BIN" --listen 127.0.0.1:38025 --smtp 127.0.0.1:38026 --smtp-disable-rdns \
  --smtp-allowed-recipients '^[a-zA-Z0-9-]+@identity\.invalid$' --database "$run/mail.db" >"$run/mail.log" 2>&1 &
mail_pid=$!
env -i PATH="$PATH" HOME="$run" GOTRUE_API_HOST=127.0.0.1 PORT=38881 DB_NAMESPACE=auth GOTRUE_DB_DRIVER=postgres \
  DATABASE_URL="postgres://postgres:$(cat "$run/pg-password")@127.0.0.1:38432/postgres?sslmode=disable&search_path=auth%2Cpublic" \
  API_EXTERNAL_URL=https://127.0.0.1:38444/auth/v1 GOTRUE_SITE_URL=https://127.0.0.1:38444 \
  GOTRUE_URI_ALLOW_LIST=https://127.0.0.1:38444/verified GOTRUE_JWT_SECRET="$(openssl rand -hex 32)" \
  GOTRUE_JWT_AUD=authenticated GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_DISABLE_SIGNUP=false \
  GOTRUE_MAILER_AUTOCONFIRM=false GOTRUE_MAILER_SECURE_EMAIL_CHANGE_ENABLED=true \
  GOTRUE_MAILER_URLPATHS_CONFIRMATION=/auth/v1/verify GOTRUE_MAILER_URLPATHS_EMAIL_CHANGE=/auth/v1/verify \
  GOTRUE_SMTP_HOST=127.0.0.1 GOTRUE_SMTP_PORT=38026 GOTRUE_SMTP_ADMIN_EMAIL=local@identity.invalid \
  GOTRUE_SMTP_SENDER_NAME='Identity qualification' GOTRUE_SMTP_MAX_FREQUENCY=0s GOTRUE_RATE_LIMIT_EMAIL_SENT=1000 \
  "$AUTH_BIN" >"$run/auth.log" 2>&1 &
auth_pid=$!
ready=false
for ((i=0; i<120; i++)); do
  if ! kill -0 "$auth_pid" "$mail_pid" 2>/dev/null; then break; fi
  if curl -fsS --max-time 1 http://127.0.0.1:38881/health -o /dev/null 2>/dev/null &&
     curl -fsS --max-time 1 http://127.0.0.1:38025/api/v1/messages -o /dev/null 2>/dev/null; then ready=true; break; fi
  sleep 0.15
done
"$ready" || { echo 'Disposable Auth or Mailpit did not start. Check local binary compatibility and loopback ports.' >&2; exit 1; }
NODE_EXTRA_CA_CERTS="$run/cert.pem" LOCAL_CERT="$run/cert.pem" LOCAL_KEY="$run/key.pem" \
  timeout 60s node "$root/web/scripts/qualify-email-change-loopback.mjs"
