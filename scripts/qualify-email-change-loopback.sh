#!/usr/bin/env bash
# Disposable only. The caller supplies the reviewed local binaries.
set -euo pipefail
umask 077
unset HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy NODE_USE_ENV_PROXY
root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
otp_mode=false
totp_mode=false
recovery_mode=false
domain_mode=false
scope_mode=false
for option in "$@"; do
  case "$option" in
    --include-email-otp) otp_mode=true ;;
    --include-backup-totp) totp_mode=true ;;
    --include-password-recovery) recovery_mode=true ;;
    --include-signup-domains) domain_mode=true ;;
    --include-session-scopes) scope_mode=true ;;
    *) exit 2 ;;
  esac
done
if "$otp_mode" && [[ ! -f "$root/backend/dist/server.js" ]]; then
  echo 'Build the local Identity backend before OTP qualification.' >&2
  exit 2
fi
: "${PG_BIN:?set PG_BIN to the disposable PostgreSQL bin directory}"
: "${AUTH_BIN:?set AUTH_BIN to the pinned GoTrue executable}"
: "${MAILPIT_BIN:?set MAILPIT_BIN to the pinned Mailpit executable}"
[[ "$PG_BIN" = /* && "$AUTH_BIN" = /* && "$MAILPIT_BIN" = /* ]] || exit 2
for executable in "$PG_BIN/initdb" "$PG_BIN/postgres" "$PG_BIN/pg_ctl" "$AUTH_BIN" "$MAILPIT_BIN"; do
  [[ -x "$executable" ]] || { echo 'A required local binary is unavailable.' >&2; exit 2; }
done
# Refuse to start if a test port already belongs to another process.
LOCAL_EMAIL_OTP="$otp_mode" node --input-type=module <<'JS'
import { createServer } from 'node:net';
const ports = [38432, 38025, 38026, 38881, 38444];
if (process.env.LOCAL_EMAIL_OTP === 'true') ports.push(38020);
for (const port of ports) {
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
  [[ -z "${template_pid:-}" ]] || { kill "$template_pid" 2>/dev/null || :; wait "$template_pid" 2>/dev/null || :; }
  if "$pg_started"; then "$PG_BIN/pg_ctl" -D "$run/pg" -m fast -w stop >/dev/null 2>&1 || :; fi
  cd -- "$root"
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
domain_config=()
if "$domain_mode"; then
  {
    printf 'BEGIN; CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE ROLE supabase_auth_admin;\n'
    cat "$root/supabase/migrations/20261130000005_identity_signup_domain_policy.sql"
    printf "INSERT INTO public.identity_signup_domains (domain, policy) VALUES ('identity.invalid', 'allow'), ('denied.identity.invalid', 'deny'); COMMIT;\n\n"
  } | "$PG_BIN/postgres" --single -j -D "$run/pg" postgres >"$run/domains.log" 2>&1
  if grep -Eq 'ERROR:|FATAL:' "$run/domains.log"; then
    echo 'Disposable signup-domain policy did not install.' >&2
    exit 1
  fi
  domain_config=(GOTRUE_HOOK_BEFORE_USER_CREATED_ENABLED=true GOTRUE_HOOK_BEFORE_USER_CREATED_URI=pg-functions://postgres/public/identity_before_user_created)
fi
"$PG_BIN/pg_ctl" -D "$run/pg" -l "$run/postgres.log" -o "-p 38432 -h 127.0.0.1 -c unix_socket_directories=''" -w start >/dev/null
pg_started=true
"$MAILPIT_BIN" --listen 127.0.0.1:38025 --smtp 127.0.0.1:38026 --smtp-disable-rdns \
  --smtp-allowed-recipients '^[a-zA-Z0-9-]+@identity\.invalid$' --database "$run/mail.db" >"$run/mail.log" 2>&1 &
mail_pid=$!
template_config=()
if "$otp_mode"; then
  node --input-type=module >"$run/template.log" 2>&1 <<'JS' &
import { createServer } from 'node:http';
createServer((req, res) => {
  if (req.method !== 'GET' || req.url !== '/numeric-email-otp') {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end('<p>Local fixture sign-in code: <strong>{{ .Token }}</strong></p>');
}).listen(38020, '127.0.0.1');
JS
  template_pid=$!
  template_config=(GOTRUE_MAILER_TEMPLATES_MAGIC_LINK=http://127.0.0.1:38020/numeric-email-otp)
fi
env -i PATH="$PATH" HOME="$run" GOTRUE_API_HOST=127.0.0.1 PORT=38881 DB_NAMESPACE=auth GOTRUE_DB_DRIVER=postgres \
  DATABASE_URL="postgres://postgres:$(cat "$run/pg-password")@127.0.0.1:38432/postgres?sslmode=disable&search_path=auth%2Cpublic" \
  API_EXTERNAL_URL=https://127.0.0.1:38444/auth/v1 GOTRUE_SITE_URL=https://127.0.0.1:38444 \
  GOTRUE_URI_ALLOW_LIST=https://127.0.0.1:38444/verified,https://127.0.0.1:38444/reset GOTRUE_JWT_SECRET="$(openssl rand -hex 32)" \
  GOTRUE_JWT_AUD=authenticated GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_DISABLE_SIGNUP=false \
  GOTRUE_MAILER_AUTOCONFIRM=false GOTRUE_MAILER_SECURE_EMAIL_CHANGE_ENABLED=true \
  GOTRUE_MAILER_URLPATHS_CONFIRMATION=/auth/v1/verify GOTRUE_MAILER_URLPATHS_EMAIL_CHANGE=/auth/v1/verify GOTRUE_MAILER_URLPATHS_RECOVERY=/auth/v1/verify \
  GOTRUE_SMTP_HOST=127.0.0.1 GOTRUE_SMTP_PORT=38026 GOTRUE_SMTP_ADMIN_EMAIL=local@identity.invalid \
  GOTRUE_SMTP_SENDER_NAME='Identity qualification' GOTRUE_SMTP_MAX_FREQUENCY=0s GOTRUE_RATE_LIMIT_EMAIL_SENT=1000 \
  "${template_config[@]}" "${domain_config[@]}" "$AUTH_BIN" >"$run/auth.log" 2>&1 &
auth_pid=$!
ready=false
for ((i=0; i<120; i++)); do
  if ! kill -0 "$auth_pid" "$mail_pid" 2>/dev/null; then break; fi
  if curl -fsS --max-time 1 http://127.0.0.1:38881/health -o /dev/null 2>/dev/null &&
     curl -fsS --max-time 1 http://127.0.0.1:38025/api/v1/messages -o /dev/null 2>/dev/null; then ready=true; break; fi
  sleep 0.15
done
"$ready" || { echo 'Disposable Auth or Mailpit did not start. Check local binary compatibility and loopback ports.' >&2; exit 1; }
cd -- "$run"
env -i PATH="$PATH" HOME="$run" LOCAL_EMAIL_OTP="$otp_mode" LOCAL_BACKUP_TOTP="$totp_mode" LOCAL_PASSWORD_RECOVERY="$recovery_mode" LOCAL_SIGNUP_DOMAINS="$domain_mode" LOCAL_SESSION_SCOPES="$scope_mode" NODE_EXTRA_CA_CERTS="$run/cert.pem" LOCAL_CERT="$run/cert.pem" LOCAL_KEY="$run/key.pem" \
  timeout 90s node "$root/web/scripts/qualify-email-change-loopback.mjs"
