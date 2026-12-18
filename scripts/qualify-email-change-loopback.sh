#!/usr/bin/env bash
# Disposable only. The caller supplies the reviewed local binaries.
set -euo pipefail
umask 077
unset HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy NODE_USE_ENV_PROXY
root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
# The outer namespace configures loopback. The inner user namespace gives
# PostgreSQL a non-root effective UID without inheriting the host network.
if [[ "${1:-}" = --isolated-network ]]; then
  shift
  exec unshare --user --map-root-user --net bash -c '
    ip link set lo up || exit
    exec unshare --user bash "$@"
  ' identity-loopback "$root/scripts/qualify-email-change-loopback.sh" "$@"
fi
# Apply only to the disposable GoTrue connection, with the same assertions.
auth_db_settings=""
if [[ "${1:-}" = --auth-repeatable-read ]]; then
  auth_db_settings='&default_transaction_isolation=repeatable%20read'
  shift
fi
otp_mode=false
numeric_lifecycle_mode=false
provider_captcha_mode=false
api_denial_signal_mode=false
api_guest_boundary_mode=false
email_templates_mode=false
totp_mode=false
recovery_mode=false
recovery_audit_mode=false
email_link_ttl=0
signup_link_mode=false
domain_mode=false
admission_mode=false
scope_mode=false
api_logout_scopes_mode=false
api_session_mode=false
api_session_metadata_mode=false
api_access_windows_mode=false
user_database_restore_mode=false
api_password_mode=false
api_export_mode=false
policy_receipt_mode=false
api_owner_mode=false
api_owner_replacement_mode=false
api_privileged_network_mode=false
api_owner_revoke_mode=false
api_owner_lookup_mode=false
api_support_view_mode=false
api_owner_suspension_mode=false
api_owner_waitlist_mode=false
api_assisted_mode=false
session_expiry_mode=none
api_tenant_mode=false
api_domain_join_mode=false
api_readiness_mode=false
api_readiness_events_mode=false
api_account_state_mode=false
api_social_unlink_mode=false
managed_oauth_mode=false
oauth_consent_mode=false
oidc_claims_mode=false
api_deletion_mode=false
passwordless_deletion_readiness_mode=false
testlab_mode=false
signup_resend_mode=false
registration_neutral_mode=false
registration_password_policy_mode=false
service_credentials_mode=false
password_storage_mode=false
browser_passkey_mode=false
browser_passkey_transport=internal
magic_link_mode=false
mounted_magic_link_mode=false
mounted_owner_stepup_mode=false
security_notification_mode=false
recovery_notice_mode=false
assisted_notice_mode=false
for option in "$@"; do
  case "$option" in
    --include-email-templates) email_templates_mode=true; otp_mode=true; recovery_mode=true ;;
    --include-security-notifications) security_notification_mode=true; api_session_mode=true; api_password_mode=true; totp_mode=true ;;
    --include-mounted-magic-link) mounted_magic_link_mode=true; magic_link_mode=true; api_session_mode=true ;;
    --include-mounted-owner-stepup) mounted_owner_stepup_mode=true; mounted_magic_link_mode=true; magic_link_mode=true; api_session_mode=true ;;
    --include-magic-link) magic_link_mode=true; api_session_mode=true ;;
    --include-magic-link-lifecycle) magic_link_mode=true; api_session_mode=true; email_link_ttl=15 ;;
    --qualify-api-guest-boundary) api_session_mode=true; api_guest_boundary_mode=true ;;
    --qualify-api-password-denial-signal) api_session_mode=true; api_denial_signal_mode=true ;;
    --qualify-provider-captcha-required) provider_captcha_mode=true ;;
    --include-email-otp) otp_mode=true; numeric_lifecycle_mode=true ;;
    --include-browser-passkey) browser_passkey_mode=true; api_session_mode=true ;;
    --include-browser-security-key) browser_passkey_mode=true; browser_passkey_transport=usb; api_session_mode=true ;;
    --include-backup-totp) totp_mode=true ;;
    --include-password-recovery) recovery_mode=true ;;
    --include-recovery-audit) recovery_mode=true; recovery_audit_mode=true ;;
    --include-recovery-link-lifecycle) recovery_mode=true; email_link_ttl=10 ;;
    --include-recovery-notice) recovery_mode=true; email_link_ttl=10; security_notification_mode=true; recovery_notice_mode=true ;;
    --include-signup-link-lifecycle) signup_link_mode=true; email_link_ttl=15 ;;
    --include-signup-domains) domain_mode=true ;;
    --include-signup-admission) domain_mode=true; admission_mode=true ;;
    --qualify-api-logout-scopes) scope_mode=true; api_session_mode=true; api_logout_scopes_mode=true ;;
    --include-session-scopes) scope_mode=true ;;
    --include-api-sessions) api_session_mode=true ;;
    --qualify-api-session-metadata) api_session_mode=true; api_session_metadata_mode=true ;;
    --qualify-identity-access-windows) api_session_mode=true; api_access_windows_mode=true ;;
    --include-api-password-change) api_session_mode=true; api_password_mode=true ;;
    --include-policy-receipts) policy_receipt_mode=true; api_session_mode=true ;;
    --include-api-export) api_session_mode=true; api_export_mode=true ;;
    --qualify-api-privileged-networks) api_session_mode=true; api_owner_mode=true; api_privileged_network_mode=true ;;
    --qualify-owner-factor-replacement)
      [[ "$#" = 1 ]] || { echo 'Run disposable owner factor replacement separately.' >&2; exit 2; }
      api_session_mode=true; api_owner_mode=true; api_owner_replacement_mode=true ;;
    --include-api-owner-stepup) api_session_mode=true; api_owner_mode=true ;;
    --include-api-owner-suspension) api_session_mode=true; api_owner_mode=true; api_owner_suspension_mode=true ;;
    --include-api-owner-lookup) api_session_mode=true; api_owner_mode=true; api_owner_lookup_mode=true ;;
    --qualify-api-support-view) api_session_mode=true; api_owner_mode=true; api_support_view_mode=true ;;
    --include-api-owner-waitlist) domain_mode=true; api_session_mode=true; api_owner_mode=true; api_owner_waitlist_mode=true ;;
    --include-api-owner-revoke) api_session_mode=true; api_owner_mode=true; api_owner_revoke_mode=true ;;
    --qualify-api-social-unlink) api_session_mode=true; api_social_unlink_mode=true ;;
    --qualify-api-account-state) api_session_mode=true; api_account_state_mode=true ;;
    --qualify-api-readiness) api_session_mode=true; api_readiness_mode=true ;;
    --qualify-api-readiness-events) api_session_mode=true; api_readiness_mode=true; api_readiness_events_mode=true ;;
    --include-api-tenant) api_session_mode=true; api_tenant_mode=true ;;
    --qualify-api-domain-join) api_session_mode=true; api_tenant_mode=true; api_domain_join_mode=true ;;
    --include-api-assisted-email) api_session_mode=true; api_owner_mode=true; api_assisted_mode=true ;;
    --include-assisted-recovery-notice) api_session_mode=true; api_owner_mode=true; api_assisted_mode=true; security_notification_mode=true; assisted_notice_mode=true ;;
    --qualify-session-timebox) [[ "$session_expiry_mode" = none ]] || exit 2; session_expiry_mode=timebox ;;
    --qualify-session-idle) [[ "$session_expiry_mode" = none ]] || exit 2; session_expiry_mode=idle ;;
    --qualify-session-single) [[ "$session_expiry_mode" = none ]] || exit 2; session_expiry_mode=single; api_session_mode=true ;;
    --qualify-session-multiple) [[ "$session_expiry_mode" = none ]] || exit 2; session_expiry_mode=multiple; api_session_mode=true ;;
    --qualify-api-access-token) [[ "$session_expiry_mode" = none ]] || exit 2; session_expiry_mode=access; api_session_mode=true ;;
    --qualify-api-access-token-modern) [[ "$session_expiry_mode" = none ]] || exit 2; session_expiry_mode=access-modern; api_session_mode=true ;;
    --include-managed-oauth) api_session_mode=true; managed_oauth_mode=true ;;
    --include-oauth-consent) api_session_mode=true; managed_oauth_mode=true; oauth_consent_mode=true ;;
    --include-oidc-claims) api_session_mode=true; managed_oauth_mode=true; oauth_consent_mode=true; oidc_claims_mode=true ;;
    --qualify-user-database-restore) api_session_mode=true; user_database_restore_mode=true ;;
    --include-api-deletion) api_session_mode=true; api_deletion_mode=true ;;
    --include-passwordless-deletion-readiness)
      otp_mode=true; numeric_lifecycle_mode=true; api_session_mode=true; passwordless_deletion_readiness_mode=true ;;
    --include-testlab-boundary) testlab_mode=true ;;
    --include-password-storage) password_storage_mode=true ;;
    --include-service-credentials) api_session_mode=true; service_credentials_mode=true ;;
    --include-registration-neutral-error) api_session_mode=true; signup_resend_mode=true; registration_neutral_mode=true ;;
    --include-api-signup-resend) api_session_mode=true; signup_resend_mode=true ;;
    --include-registration-password-policy) api_session_mode=true; signup_resend_mode=true; registration_password_policy_mode=true ;;
    *) exit 2 ;;
  esac
done
if { "$recovery_notice_mode" || "$assisted_notice_mode"; } && [[ "$#" != 1 ]]; then
  echo 'Run disposable recovery-notice qualification separately.' >&2
  exit 2
fi
if "$admission_mode" && [[ "$#" != 1 ]]; then
  echo 'Run disposable invite-only signup qualification separately.' >&2
  exit 2
fi
if "$magic_link_mode" && [[ "$#" != 1 ]]; then
  echo 'Run disposable magic-link qualification separately.' >&2
  exit 2
fi
if "$mounted_magic_link_mode"; then
  : "${PLAYWRIGHT_CORE_DIR:?set PLAYWRIGHT_CORE_DIR to the reviewed Playwright package directory}"
  : "${CHROME_BIN:?set CHROME_BIN to the reviewed Chrome executable}"
  command -v certutil >/dev/null
fi
browser_passkey_config=()
if "$browser_passkey_mode"; then
  [[ "$#" = 1 ]] || { echo 'Run disposable browser passkey qualification separately.' >&2; exit 2; }
  : "${PLAYWRIGHT_CORE_DIR:?set PLAYWRIGHT_CORE_DIR to the reviewed Playwright package directory}"
  : "${CHROME_BIN:?set CHROME_BIN to the reviewed Chrome executable}"
  [[ "$PLAYWRIGHT_CORE_DIR" = /* && -f "$PLAYWRIGHT_CORE_DIR/package.json" && "$CHROME_BIN" = /* && -x "$CHROME_BIN" ]] || exit 2
  browser_passkey_config=(
    GOTRUE_PASSKEY_ENABLED=true GOTRUE_WEBAUTHN_RP_ID=localhost
    'GOTRUE_WEBAUTHN_RP_DISPLAY_NAME=Disposable Identity'
    GOTRUE_WEBAUTHN_RP_ORIGINS=http://localhost:38445
  )
fi
if "$signup_link_mode" && [[ "$#" != 1 ]]; then
  echo 'Run disposable signup link lifetime qualification separately.' >&2
  exit 2
fi
if { "$api_account_state_mode" || "$api_social_unlink_mode"; } && [[ "$#" != 1 ]]; then
  echo 'Run disposable account-state or social-unlink qualification by itself.' >&2
  exit 2
fi
if "$api_privileged_network_mode" && [[ "$#" != 1 ]]; then
  echo 'Run disposable privileged networks by itself.' >&2
  exit 2
fi
if "$api_logout_scopes_mode" && [[ "$#" != 1 ]]; then
  echo 'Run disposable API logout scopes by itself.' >&2
  exit 2
fi
if "$api_guest_boundary_mode" && [[ "$#" != 1 ]]; then
  echo 'Run the disposable guest boundary fixture separately.' >&2
  exit 2
fi
if "$api_denial_signal_mode" && [[ "$#" != 1 ]]; then
  echo 'Run the disposable password-denial signal fixture separately.' >&2
  exit 2
fi
if "$provider_captcha_mode" && [[ "$#" != 1 ]]; then
  echo 'Run the disposable CAPTCHA-required fixture separately.' >&2
  exit 2
fi
if "$api_readiness_mode" && [[ "$#" != 1 ]]; then
  echo 'Run disposable readiness separately from other qualification modes.' >&2
  exit 2
fi
if "$email_templates_mode" && [[ "$#" != 1 ]]; then
  echo 'Run tracked email templates separately from other qualification modes.' >&2
  exit 2
fi
if [[ "$session_expiry_mode" != none && "$#" != 1 ]]; then
  echo 'Run a disposable session policy on its own.' >&2
  exit 2
fi
if { "$otp_mode" || "$api_session_mode"; } && [[ ! -f "$root/backend/dist/server.js" ]]; then
  echo 'Build the local Identity backend before API qualification.' >&2
  exit 2
fi
if "$password_storage_mode" && [[ "$#" != 1 ]]; then
  echo 'Run the disposable password storage fixture separately.' >&2
  exit 2
fi
if "$service_credentials_mode" && [[ "$#" != 1 ]]; then
  echo 'Run the disposable service credential fixture separately.' >&2
  exit 2
fi
testlab_checkout=''
if "$testlab_mode"; then
  if [[ "$#" != 1 ]]; then
    echo 'Run the read-only TestLab boundary fixture separately.' >&2
    exit 2
  fi
  : "${TESTLAB_FIXTURE_ROOT:?set TESTLAB_FIXTURE_ROOT to the read-only TestLab checkout}"
  testlab_checkout="$(cd -- "$TESTLAB_FIXTURE_ROOT" && pwd)"
  testlab_revision=9ebf3f01949926a23ebe6a69f3129ff8324349cb
  if [[ "$(git -C "$testlab_checkout" rev-parse HEAD)" != "$testlab_revision" ]] ||
     ! git -C "$testlab_checkout" diff --quiet "$testlab_revision" -- backend/src/api-access.js; then
    echo 'The TestLab authorization module must match the verified source revision.' >&2
    exit 2
  fi
fi
: "${PG_BIN:?set PG_BIN to the disposable PostgreSQL bin directory}"
: "${AUTH_BIN:?set AUTH_BIN to the pinned GoTrue executable}"
: "${MAILPIT_BIN:?set MAILPIT_BIN to the pinned Mailpit executable}"
[[ "$PG_BIN" = /* && "$AUTH_BIN" = /* && "$MAILPIT_BIN" = /* ]] || exit 2
for executable in "$PG_BIN/initdb" "$PG_BIN/postgres" "$PG_BIN/pg_ctl" "$AUTH_BIN" "$MAILPIT_BIN"; do
  [[ -x "$executable" ]] || { echo 'A required local binary is unavailable.' >&2; exit 2; }
done
recovery_audit_env=()
if "$recovery_audit_mode"; then
  [[ "$#" = 1 ]] || { echo 'Run disposable recovery audit qualification separately.' >&2; exit 2; }
  : "${PSQL_BIN:?set PSQL_BIN to the PostgreSQL client executable}"
  [[ "$PSQL_BIN" = /* && -x "$PSQL_BIN" ]] || exit 2
  # Paths only; neither the database password nor raw audit rows leave the fixture.
  recovery_audit_env=(LOCAL_RECOVERY_AUDIT_PSQL="$PSQL_BIN")
fi
if "$password_storage_mode"; then
  : "${PSQL_BIN:?set PSQL_BIN to the PostgreSQL client executable}"
  [[ "$PSQL_BIN" = /* && -x "$PSQL_BIN" ]] || exit 2
fi
if { "$api_owner_lookup_mode" || "$api_owner_suspension_mode"; } && [[ "$#" != 1 ]]; then
  echo 'Run disposable owner lookup or suspension qualification separately.' >&2
  exit 2
fi
if "$api_owner_waitlist_mode" && [[ "$#" != 1 ]]; then
  echo 'Run disposable owner waitlist qualification separately.' >&2
  exit 2
fi
if "$api_session_mode"; then
  : "${POSTGREST_BIN:?set POSTGREST_BIN to the pinned PostgREST executable}"
  : "${PSQL_BIN:?set PSQL_BIN to the PostgreSQL client executable}"
  [[ "$POSTGREST_BIN" = /* && -x "$POSTGREST_BIN" && "$PSQL_BIN" = /* && -x "$PSQL_BIN" ]] || exit 2
fi
if "$user_database_restore_mode"; then
  [[ "$#" = 1 ]] || { echo 'Run the disposable user database restore check separately.' >&2; exit 2; }
  : "${PG_DUMP_BIN:?set PG_DUMP_BIN to the pinned PostgreSQL dump executable}"
  : "${PG_RESTORE_BIN:?set PG_RESTORE_BIN to the pinned PostgreSQL restore executable}"
  [[ "$PG_DUMP_BIN" = /* && -x "$PG_DUMP_BIN" && "$PG_RESTORE_BIN" = /* && -x "$PG_RESTORE_BIN" ]] || exit 2
  postgres_major() {
    "$1" --version | sed -nE 's/^[^ ]+ \(PostgreSQL\) ([0-9]+)\..*$/\1/p'
  }
  restore_major="$(postgres_major "$PG_BIN/postgres")"
  [[ -n "$restore_major" && "$(postgres_major "$PG_DUMP_BIN")" = "$restore_major" &&
    "$(postgres_major "$PG_RESTORE_BIN")" = "$restore_major" ]] || {
    echo 'Use dump and restore tools with the disposable PostgreSQL server major version.' >&2
    exit 2
  }
fi
# Refuse to start if a test port already belongs to another process.
LOCAL_API_SESSIONS="$api_session_mode" LOCAL_EMAIL_OTP="$otp_mode" LOCAL_API_ASSISTED="$api_assisted_mode" LOCAL_BROWSER_PASSKEY="$browser_passkey_mode" LOCAL_MAGIC_LINK="$magic_link_mode" LOCAL_SECURITY_NOTIFICATIONS="$security_notification_mode" node --input-type=module <<'JS'
import { createServer } from 'node:net';
const ports = [38432, 38025, 38026, 38881, 38444];
if (process.env.LOCAL_EMAIL_OTP === 'true' || process.env.LOCAL_API_ASSISTED === 'true' || process.env.LOCAL_MAGIC_LINK === 'true' || process.env.LOCAL_SECURITY_NOTIFICATIONS === 'true') ports.push(38020);
if (process.env.LOCAL_API_SESSIONS === 'true') ports.push(38023);
if (process.env.LOCAL_BROWSER_PASSKEY === 'true') ports.push(38445);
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
  [[ -z "${pgrst_pid:-}" ]] || { kill "$pgrst_pid" 2>/dev/null || :; wait "$pgrst_pid" 2>/dev/null || :; }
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
if "$domain_mode" || "$api_session_mode"; then
  {
    printf 'BEGIN; CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role NOLOGIN BYPASSRLS; CREATE ROLE supabase_auth_admin;\n'
    if "$domain_mode"; then
      cat "$root/supabase/migrations/20261130000005_identity_signup_domain_policy.sql"
      printf "INSERT INTO public.identity_signup_domains (domain, policy) VALUES ('identity.invalid', 'allow'), ('denied.identity.invalid', 'deny');\n"
    fi
    printf 'COMMIT;\n\n'
    if "$admission_mode"; then
      # Single-user -j treats an empty line as a statement delimiter, even
      # inside a quoted function body. Keep this migration one input batch.
      sed '/^[[:space:]]*$/d' "$root/supabase/migrations/20261206120002_identity_signup_admission.sql"
      printf '\n'
      cat <<'SQL'

insert into public.identity_signup_admission_policy(required) values (true);
insert into public.identity_signup_admissions(email_sha256,starts_at,expires_at)
  select encode(sha256(convert_to(email,'UTF8')),'hex'), now()-interval '2 hours', now()+offset_hours
  from (values ('approved@identity.invalid',interval '1 hour'),
    ('approved@denied.identity.invalid',interval '1 hour'),
    ('expired@identity.invalid',interval '-1 hour')) fixture(email,offset_hours);

SQL
    fi
  } | "$PG_BIN/postgres" --single -j -D "$run/pg" postgres >"$run/domains.log" 2>&1
  if grep -Eq 'ERROR:|FATAL:' "$run/domains.log"; then
    echo 'Disposable database roles or signup policy did not install.' >&2
    exit 1
  fi
  if "$domain_mode"; then
    domain_config=(GOTRUE_HOOK_BEFORE_USER_CREATED_ENABLED=true GOTRUE_HOOK_BEFORE_USER_CREATED_URI=pg-functions://postgres/public/identity_before_user_created)
  fi
fi
"$PG_BIN/pg_ctl" -D "$run/pg" -l "$run/postgres.log" -o "-p 38432 -h 127.0.0.1 -c unix_socket_directories=''" -w start >/dev/null
pg_started=true
"$MAILPIT_BIN" --listen 127.0.0.1:38025 --smtp 127.0.0.1:38026 --smtp-disable-rdns \
  --smtp-allowed-recipients '^[a-zA-Z0-9-]+@identity\.invalid$' --database "$run/mail.db" >"$run/mail.log" 2>&1 &
mail_pid=$!
template_config=()
if "$otp_mode" || "$api_assisted_mode" || "$magic_link_mode" || "$security_notification_mode"; then
  IDENTITY_TEMPLATE_DIRECTORY="$root/supabase/templates" node --input-type=module >"$run/template.log" 2>&1 <<'JS' &
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const tracked = new Map([
  ['/numeric-email-otp', 'numeric-email-sign-in.html'],
  ['/email-sign-in-link', 'email-sign-in-link.html'],
  ['/confirmation', 'signup-confirmation.html'],
  ['/recovery', 'standard-password-recovery.html'],
  ['/email-change', 'email-address-change.html'],
  ['/password-changed', 'password-changed-notification.html'],
  ['/authenticator-added', 'authenticator-added-notification.html'],
  ['/authenticator-removed', 'authenticator-removed-notification.html'],
].map(([path, file]) => [path, readFileSync(join(process.env.IDENTITY_TEMPLATE_DIRECTORY, file), 'utf8')]));
createServer((req, res) => {
  if (req.method !== 'GET' || !(tracked.has(req.url) || req.url === '/owner-assisted' || req.url === '/passwordless-routing')) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  if (req.url === '/passwordless-routing') {
    // Only the reviewed exact loopback callback selects the link. Other
    // delivery requests keep the existing numeric-code mail.
    res.end('{{ if eq .RedirectTo "https://127.0.0.1:38444/sign-in/link" }}' +
      tracked.get('/email-sign-in-link') + '{{ else }}' +
      tracked.get('/numeric-email-otp') + '{{ end }}');
  } else if (req.url === '/owner-assisted') {
    res.end('{{ if eq .RedirectTo "https://127.0.0.1:38444/reset/assisted" }}<a href="{{ .RedirectTo }}#token_hash={{ .TokenHash }}">Reset password</a>{{ else }}<a href="{{ .ConfirmationURL }}">Reset password</a>{{ end }}');
  } else {
    res.end(tracked.get(req.url));
  }
}).listen(38020, '127.0.0.1');
JS
  template_pid=$!
  if "$otp_mode"; then
    template_config+=(GOTRUE_MAILER_TEMPLATES_MAGIC_LINK=http://127.0.0.1:38020/numeric-email-otp
      GOTRUE_MAILER_TEMPLATES_CONFIRMATION=http://127.0.0.1:38020/confirmation)
  fi
  if "$magic_link_mode"; then template_config+=(GOTRUE_MAILER_TEMPLATES_MAGIC_LINK=http://127.0.0.1:38020/passwordless-routing); fi
  if "$email_templates_mode" || "$numeric_lifecycle_mode"; then
    template_config+=(GOTRUE_MAILER_TEMPLATES_RECOVERY=http://127.0.0.1:38020/recovery)
  fi
  if "$email_templates_mode"; then
    template_config+=(GOTRUE_MAILER_TEMPLATES_EMAIL_CHANGE=http://127.0.0.1:38020/email-change)
  fi
  if "$api_assisted_mode"; then template_config+=(GOTRUE_MAILER_TEMPLATES_RECOVERY=http://127.0.0.1:38020/owner-assisted); fi
  if "$security_notification_mode"; then
    template_config+=(GOTRUE_MAILER_NOTIFICATIONS_PASSWORD_CHANGED_ENABLED=true
      GOTRUE_MAILER_NOTIFICATIONS_MFA_FACTOR_ENROLLED_ENABLED=true
      GOTRUE_MAILER_NOTIFICATIONS_MFA_FACTOR_UNENROLLED_ENABLED=true
      GOTRUE_SECURITY_UPDATE_PASSWORD_REQUIRE_CURRENT_PASSWORD=true
      GOTRUE_SECURITY_UPDATE_PASSWORD_REQUIRE_REAUTHENTICATION=true
      GOTRUE_MAILER_TEMPLATES_PASSWORD_CHANGED_NOTIFICATION=http://127.0.0.1:38020/password-changed
      GOTRUE_MAILER_TEMPLATES_MFA_FACTOR_ENROLLED_NOTIFICATION=http://127.0.0.1:38020/authenticator-added
      GOTRUE_MAILER_TEMPLATES_MFA_FACTOR_UNENROLLED_NOTIFICATION=http://127.0.0.1:38020/authenticator-removed)
  fi
fi
allow_redirects=https://127.0.0.1:38444/verified,https://127.0.0.1:38444/reset
if "$api_assisted_mode"; then allow_redirects+=,https://127.0.0.1:38444/reset/assisted; fi
if "$magic_link_mode"; then allow_redirects+=,https://127.0.0.1:38444/sign-in/link; fi
session_policy=()
if [[ "$session_expiry_mode" = timebox ]]; then session_policy=(GOTRUE_SESSIONS_TIMEBOX=10s); fi
if [[ "$session_expiry_mode" = idle ]]; then session_policy=(GOTRUE_SESSIONS_INACTIVITY_TIMEOUT=10s); fi
if [[ "$session_expiry_mode" = single ]]; then session_policy=(GOTRUE_SESSIONS_SINGLE_PER_USER=true); fi
if [[ "$session_expiry_mode" = access ]]; then session_policy=(GOTRUE_JWT_EXP=12 GOTRUE_SECURITY_REFRESH_TOKEN_ALGORITHM_VERSION=1); fi
if [[ "$session_expiry_mode" = access-modern ]]; then session_policy=(GOTRUE_JWT_EXP=12 GOTRUE_SECURITY_REFRESH_TOKEN_ALGORITHM_VERSION=2); fi
oauth_config=()
if "$managed_oauth_mode"; then oauth_config=(GOTRUE_OAUTH_SERVER_ENABLED=true GOTRUE_OAUTH_SERVER_AUTHORIZATION_PATH=/oauth/consent); fi
registration_policy=()
if "$registration_neutral_mode"; then
  [[ "$#" = 1 ]] || { echo 'Run the disposable registration privacy check separately.' >&2; exit 2; }
  # Exercise the upstream duplicate error branch. No SMS provider is enabled.
  registration_policy=(GOTRUE_SMS_AUTOCONFIRM=true)
fi
if "$registration_password_policy_mode"; then
  [[ "$#" = 1 ]] || { echo 'Run the disposable registration-password policy check separately.' >&2; exit 2; }
  # Exercise a provider-only rejection above Identity's local 12-point minimum,
  # without using an external breach service or changing hosted settings.
  registration_policy=(GOTRUE_PASSWORD_MIN_LENGTH=18)
fi
smtp_frequency=0s
if "$signup_resend_mode"; then smtp_frequency=4s; fi
if "$numeric_lifecycle_mode"; then
  smtp_frequency=4s
  if [[ "$email_link_ttl" = 0 ]]; then email_link_ttl=12; fi
fi
auth_secret="$(openssl rand -hex 32)"
jwt_fixture=()
if "$testlab_mode"; then jwt_fixture=(GOTRUE_JWT_ISSUER=https://127.0.0.1:38444/auth/v1 GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated); fi
if "$oidc_claims_mode"; then
  # New loopback-only key for this process; keep all private material in memory
  # and never print or export it as test evidence.
  fixture_jwks="$(FIXTURE_AUTH_SECRET="$auth_secret" node --input-type=module <<'JS'
import { generateKeyPairSync } from 'node:crypto';
const {privateKey}=generateKeyPairSync('ec',{namedCurve:'P-256'});
const signed={...privateKey.export({format:'jwk'}),kid:'fixture-oidc-p256',alg:'ES256',use:'sig',key_ops:['sign']};
const legacy={kty:'oct',kid:'fixture-loopback-admin',alg:'HS256',use:'sig',key_ops:['verify'],
  k:Buffer.from(process.env.FIXTURE_AUTH_SECRET).toString('base64url')};
process.stdout.write(JSON.stringify([signed,legacy]));
JS
)"
  jwt_fixture=(GOTRUE_JWT_ISSUER=https://127.0.0.1:38444/auth/v1 GOTRUE_JWT_KEYS="$fixture_jwks")
  unset fixture_jwks
fi
captcha_config=()
if "$provider_captcha_mode"; then
  # The fixture sends no proof. Auth refuses before consulting a verifier.
  captcha_config=(GOTRUE_SECURITY_CAPTCHA_ENABLED=true GOTRUE_SECURITY_CAPTCHA_PROVIDER=turnstile
    GOTRUE_SECURITY_CAPTCHA_SECRET=only-a-disposable-placeholder)
fi
env -i PATH="$PATH" HOME="$run" "${captcha_config[@]}" GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED="$api_guest_boundary_mode" GOTRUE_SECURITY_MANUAL_LINKING_ENABLED="$api_social_unlink_mode" GOTRUE_API_HOST=127.0.0.1 PORT=38881 DB_NAMESPACE=auth GOTRUE_DB_DRIVER=postgres \
  DATABASE_URL="postgres://postgres:$(cat "$run/pg-password")@127.0.0.1:38432/postgres?sslmode=disable&search_path=auth%2Cpublic${auth_db_settings}" \
  API_EXTERNAL_URL=https://127.0.0.1:38444/auth/v1 GOTRUE_SITE_URL=https://127.0.0.1:38444 \
  GOTRUE_URI_ALLOW_LIST="$allow_redirects" GOTRUE_JWT_SECRET="$auth_secret" GOTRUE_JWT_ADMIN_ROLES=service_role \
  GOTRUE_JWT_AUD=authenticated GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_DISABLE_SIGNUP=false \
  GOTRUE_MAILER_AUTOCONFIRM=false GOTRUE_MAILER_SECURE_EMAIL_CHANGE_ENABLED=true GOTRUE_MAILER_OTP_EXP="$email_link_ttl" \
  GOTRUE_MAILER_URLPATHS_CONFIRMATION=/auth/v1/verify GOTRUE_MAILER_URLPATHS_EMAIL_CHANGE=/auth/v1/verify GOTRUE_MAILER_URLPATHS_RECOVERY=/auth/v1/verify \
  GOTRUE_SMTP_HOST=127.0.0.1 GOTRUE_SMTP_PORT=38026 GOTRUE_SMTP_ADMIN_EMAIL=local@identity.invalid \
  GOTRUE_SMTP_SENDER_NAME='Identity qualification' GOTRUE_SMTP_MAX_FREQUENCY="$smtp_frequency" GOTRUE_RATE_LIMIT_EMAIL_SENT=1000 \
  "${registration_policy[@]}" "${browser_passkey_config[@]}" "${template_config[@]}" "${domain_config[@]}" "${session_policy[@]}" "${oauth_config[@]}" "${jwt_fixture[@]}" "$AUTH_BIN" >"$run/auth.log" 2>&1 &
auth_pid=$!
unset jwt_fixture
ready=false
for ((i=0; i<120; i++)); do
  if ! kill -0 "$auth_pid" "$mail_pid" 2>/dev/null; then break; fi
  if curl -fsS --max-time 1 http://127.0.0.1:38881/health -o /dev/null 2>/dev/null &&
     curl -fsS --max-time 1 http://127.0.0.1:38025/api/v1/messages -o /dev/null 2>/dev/null; then ready=true; break; fi
  sleep 0.15
done
"$ready" || { echo 'Disposable Auth or Mailpit did not start. Check local binary compatibility and loopback ports.' >&2; exit 1; }
pgrst_service_key=''
if "$api_session_mode"; then
  # These credentials and roles are created only in this temporary database.
  rest_password="$(openssl rand -hex 32)"
  rest_secret="$(openssl rand -hex 32)"
  if "$api_password_mode" || "$managed_oauth_mode" || "$api_deletion_mode" || "$passwordless_deletion_readiness_mode" || "$api_account_state_mode"; then rest_secret="$auth_secret"; fi
  {
    printf "CREATE ROLE fixture_authenticator LOGIN NOINHERIT PASSWORD '%s';\n" "$rest_password"
    printf '%s\n' 'GRANT anon, service_role TO fixture_authenticator;'
    cat "$root/supabase/migrations/20261113000000_identity_core.sql" \
        "$root/supabase/migrations/20261120000002_identity_session_inventory.sql" \
        "$root/supabase/migrations/20261123000005_identity_session_inventory_hardening.sql" \
        "$root/supabase/migrations/20261123000006_identity_session_revoke_atomic_audit.sql" \
        "$root/supabase/migrations/20261203000003_identity_confirm_session_revocation.sql" \
        "$root/supabase/migrations/20261204000004_identity_recorded_password_signins.sql" \
        "$root/supabase/migrations/20261205000001_identity_communication_preferences.sql"
    if "$api_session_metadata_mode"; then
      cat "$root/supabase/migrations/20261206120016_identity_session_inventory_metadata.sql"
    fi
    if "$api_access_windows_mode"; then
      cat "$root/supabase/migrations/20261206120014_identity_access_session_windows.sql" \
          "$root/supabase/migrations/20261206120015_identity_access_session_capacity.sql"
    fi
    if "$policy_receipt_mode" || "$api_export_mode"; then
      cat "$root/supabase/migrations/20261205000002_identity_policy_receipts.sql" \
          "$root/supabase/migrations/20261205000003_identity_policy_receipt_status.sql" \
          "$root/supabase/migrations/20261205000004_identity_policy_receipt_export.sql"
    fi
    if "$policy_receipt_mode"; then
      cat <<'SQL'
insert into public.identity_policy_documents(kind,version,document_sha256,is_current) values
 ('terms','fixture-v1',repeat('a',64),false),
 ('terms','fixture-v2',repeat('b',64),true),
 ('privacy_notice','fixture-v1',repeat('c',64),true);
SQL
    fi
    if "$api_owner_replacement_mode"; then
      cat "$root/supabase/migrations/20261203000001_identity_owner_recovery_ceremony.sql" \
          "$root/supabase/migrations/20261205120000_identity_owner_recovery_lifecycle.sql" \
          "$root/supabase/migrations/20261206120000_identity_owner_factor_replacement.sql" \
          "$root/supabase/migrations/20261206120006_identity_owner_replacement_status.sql"
    fi
    if "$api_owner_lookup_mode"; then
      cat "$root/supabase/migrations/20261206120001_identity_owner_customer_lookup.sql"
    fi
    if "$api_owner_waitlist_mode" || "$api_denial_signal_mode"; then
      cat "$root/supabase/migrations/20261128000003_identity_rate_windows.sql" \
          "$root/supabase/migrations/20261128000004_identity_rate_rolling.sql"
    fi
    if "$api_owner_waitlist_mode"; then
      cat "$root/supabase/migrations/20261206120002_identity_signup_admission.sql" \
          "$root/supabase/migrations/20261206120003_identity_signup_waitlist.sql" \
          "$root/supabase/migrations/20261206120004_identity_signup_waitlist_owner_page.sql" \
          "$root/supabase/migrations/20261206120005_identity_waitlist_decisions.sql"
    fi
    if "$api_owner_revoke_mode" || "$api_assisted_mode" || "$api_owner_lookup_mode" || "$api_support_view_mode"; then
      cat "$root/supabase/migrations/20261202000001_identity_owner_customer_session_revocation.sql"
    fi
    if "$api_support_view_mode"; then
      cat "$root/supabase/migrations/20261206120017_identity_customer_support_view.sql" \
          "$root/supabase/migrations/20261206120018_identity_support_view_retention.sql"
    fi
    if "$api_owner_suspension_mode"; then
      cat "$root/supabase/migrations/20261113000001_identity_organisations.sql" \
          "$root/supabase/migrations/20261202000001_identity_owner_customer_session_revocation.sql" \
          "$root/supabase/migrations/20261206120007_identity_owner_customer_suspension.sql"
    fi
    if "$api_assisted_mode"; then cat "$root/supabase/migrations/20261202000002_identity_owner_password_recovery.sql"; fi
    if "$api_password_mode"; then cat "$root/scripts/test-confirm-session-revocation.sql"; fi
    if "$security_notification_mode"; then cat "$root/scripts/test-password-reauth-session-fixture.sql"; fi
    if "$policy_receipt_mode" || "$api_export_mode" || "$api_tenant_mode" || "$managed_oauth_mode" || "$api_deletion_mode" || "$passwordless_deletion_readiness_mode" || "$service_credentials_mode"; then
      cat "$root/supabase/migrations/20261113000001_identity_organisations.sql"
    fi
    if "$service_credentials_mode"; then
      cat "$root/supabase/migrations/20261120000003_identity_developer_client_registry.sql" \
          "$root/supabase/migrations/20261120000004_identity_service_credentials.sql"
    fi
    if "$managed_oauth_mode"; then
      cat "$root/supabase/migrations/20261120000003_identity_developer_client_registry.sql" \
          "$root/supabase/migrations/20261130000001_identity_managed_oauth.sql"
    fi
    if "$api_tenant_mode" || "$api_deletion_mode" || "$passwordless_deletion_readiness_mode" || "$service_credentials_mode"; then
      cat "$root/supabase/migrations/20261120000001_identity_tenant_billing_lifecycle.sql" \
          "$root/supabase/migrations/20261128000001_identity_invitation_audit.sql"
    fi
    if "$api_tenant_mode"; then
      cat "$root/supabase/migrations/20261206120019_identity_scoped_organisation_detail.sql" \
          "$root/supabase/migrations/20261206120020_identity_private_organisation_page.sql"
    fi
    if "$api_domain_join_mode"; then
      cat "$root/supabase/migrations/20261206120011_identity_domain_join_requests.sql" \
          "$root/supabase/migrations/20261206120012_identity_domain_join_owner_review.sql" \
          "$root/supabase/migrations/20261206120013_identity_domain_join_request_lifetime.sql"
    fi
    if "$api_deletion_mode" || "$passwordless_deletion_readiness_mode"; then
      cat "$root/supabase/migrations/20261130000002_identity_product_erasure_barrier.sql" \
          "$root/supabase/migrations/20261130000004_identity_product_account_mapping.sql" \
          "$root/supabase/migrations/20261206120008_identity_erasure_operator_boundary.sql" \
          "$root/supabase/migrations/20261206120009_identity_product_mapping_operator_boundary.sql"
    fi
  } | env -i PATH="$PATH" HOME="$run" PGPASSWORD="$(cat "$run/pg-password")" \
    "$PSQL_BIN" -h 127.0.0.1 -p 38432 -U postgres -d postgres -X -v ON_ERROR_STOP=1 >"$run/install-sessions.log" 2>&1 || {
    echo 'Could not install Identity session migrations in the disposable database.' >&2
    exit 1
  }
  pgrst_service_key="$(FIXTURE_PGRST_SECRET="$rest_secret" node --input-type=module <<'JS'
import { createHmac } from 'node:crypto';
const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
const body = encode({ alg: 'HS256', typ: 'JWT' }) + '.' +
  encode({ role: 'service_role', exp: Math.floor(Date.now()/1000) + 180 });
process.stdout.write(body + '.' + createHmac('sha256', process.env.FIXTURE_PGRST_SECRET).update(body).digest('base64url'));
JS
)"
  env -i PATH="$PATH" HOME="$run" \
    PGRST_DB_URI="postgres://fixture_authenticator:$rest_password@127.0.0.1:38432/postgres?sslmode=disable" \
    PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET="$rest_secret" \
    PGRST_SERVER_HOST=127.0.0.1 PGRST_SERVER_PORT=38023 PGRST_LOG_LEVEL=error \
    "$POSTGREST_BIN" >"$run/postgrest.log" 2>&1 &
  pgrst_pid=$!
  rest_ready=false
  for ((i=0; i<60; i++)); do
    if ! kill -0 "$pgrst_pid" 2>/dev/null; then break; fi
    if curl -fsS --max-time 1 -H "Authorization: Bearer $pgrst_service_key" \
        'http://127.0.0.1:38023/identity_global_roles?select=role&limit=1' -o /dev/null 2>/dev/null; then rest_ready=true; break; fi
    sleep 0.15
  done
  "$rest_ready" || { echo 'Disposable PostgREST did not start.' >&2; exit 1; }
fi
cd -- "$run"
restore_account_env=()
if "$user_database_restore_mode"; then
  restore_fixture_password="$(openssl rand -hex 32)"
  restore_account_env=(LOCAL_RESTORE_ACCOUNT_FILE="$run/restore-account.json"
    LOCAL_RESTORE_FIXTURE_PASSWORD="$restore_fixture_password")
fi
env -i PATH="$PATH" HOME="$run" "${restore_account_env[@]}" LOCAL_EMAIL_OTP="$otp_mode" LOCAL_NUMERIC_OTP_LIFECYCLE="$numeric_lifecycle_mode" LOCAL_NUMERIC_OTP_TTL="$email_link_ttl" LOCAL_TRACKED_EMAIL_TEMPLATES="$email_templates_mode" LOCAL_BACKUP_TOTP="$totp_mode" LOCAL_PASSWORD_RECOVERY="$recovery_mode" LOCAL_EMAIL_LINK_TTL="$email_link_ttl" LOCAL_SIGNUP_LINK_LIFECYCLE="$signup_link_mode" LOCAL_SIGNUP_DOMAINS="$domain_mode" LOCAL_SIGNUP_ADMISSION="$admission_mode" LOCAL_SESSION_SCOPES="$scope_mode" LOCAL_API_LOGOUT_SCOPES="$api_logout_scopes_mode" LOCAL_API_SESSIONS="$api_session_mode" LOCAL_API_SESSION_METADATA="$api_session_metadata_mode" LOCAL_API_ACCESS_WINDOWS="$api_access_windows_mode" LOCAL_API_PASSWORD_CHANGE="$api_password_mode" LOCAL_API_EXPORT="$api_export_mode" LOCAL_POLICY_RECEIPTS="$policy_receipt_mode" LOCAL_API_OWNER_STEPUP="$api_owner_mode" LOCAL_API_PRIVILEGED_NETWORKS="$api_privileged_network_mode" LOCAL_API_OWNER_REVOKE="$api_owner_revoke_mode" LOCAL_API_OWNER_LOOKUP="$api_owner_lookup_mode" LOCAL_API_SUPPORT_VIEW="$api_support_view_mode" LOCAL_API_ASSISTED="$api_assisted_mode" LOCAL_SESSION_EXPIRY="$session_expiry_mode" LOCAL_API_TENANT="$api_tenant_mode" LOCAL_API_DOMAIN_JOIN="$api_domain_join_mode" LOCAL_API_READINESS="$api_readiness_mode" LOCAL_API_READINESS_EVENTS="$api_readiness_events_mode" LOCAL_API_ACCOUNT_STATE="$api_account_state_mode" LOCAL_API_SOCIAL_UNLINK="$api_social_unlink_mode" LOCAL_PROVIDER_CAPTCHA_REQUIRED="$provider_captcha_mode" LOCAL_API_DENIAL_SIGNAL="$api_denial_signal_mode" LOCAL_API_GUEST_BOUNDARY="$api_guest_boundary_mode" LOCAL_MANAGED_OAUTH="$managed_oauth_mode" LOCAL_OAUTH_CONSENT="$oauth_consent_mode" LOCAL_OIDC_CLAIMS="$oidc_claims_mode" LOCAL_API_DELETION="$api_deletion_mode" LOCAL_PASSWORDLESS_DELETION_READINESS="$passwordless_deletion_readiness_mode" LOCAL_TESTLAB_CHECKOUT="$testlab_checkout" LOCAL_API_SIGNUP_RESEND="$signup_resend_mode" LOCAL_SERVICE_CREDENTIALS="$service_credentials_mode" LOCAL_PASSWORD_STORAGE="$password_storage_mode" LOCAL_PGRST_SERVICE_KEY="$pgrst_service_key" NODE_EXTRA_CA_CERTS="$run/cert.pem" LOCAL_CERT="$run/cert.pem" LOCAL_KEY="$run/key.pem" \
  LOCAL_SECURITY_NOTIFICATIONS="$security_notification_mode" LOCAL_REGISTRATION_NEUTRAL_ERROR="$registration_neutral_mode" LOCAL_REGISTRATION_PASSWORD_POLICY="$registration_password_policy_mode" LOCAL_MOUNTED_EMAIL_LINK="$mounted_magic_link_mode" LOCAL_MOUNTED_OWNER_STEPUP="$mounted_owner_stepup_mode" LOCAL_MAGIC_LINK="$magic_link_mode" LOCAL_BROWSER_PASSKEY="$browser_passkey_mode" LOCAL_BROWSER_PASSKEY_TRANSPORT="$browser_passkey_transport" PLAYWRIGHT_CORE_DIR="${PLAYWRIGHT_CORE_DIR:-}" CHROME_BIN="${CHROME_BIN:-}" \
  LOCAL_API_OWNER_REPLACEMENT="$api_owner_replacement_mode" LOCAL_API_OWNER_SUSPENSION="$api_owner_suspension_mode" LOCAL_API_OWNER_WAITLIST="$api_owner_waitlist_mode" LOCAL_WAITLIST_PSQL="${PSQL_BIN:-}" LOCAL_EVIDENCE_PSQL="${PSQL_BIN:-}" \
  "${recovery_audit_env[@]}" timeout 90s node "$root/web/scripts/qualify-email-change-loopback.mjs"

if "$password_storage_mode"; then
  # Only a boolean may leave the fixture database. Never print stored verifiers.
  password_check="$(
    env -i PATH="$PATH" HOME="$run" PGPASSWORD="$(cat "$run/pg-password")" \
      "$PSQL_BIN" -h 127.0.0.1 -p 38432 -U postgres -d postgres -X -v ON_ERROR_STOP=1 -At \
      -f "$root/scripts/test-password-storage.sql" 2>"$run/check-password-storage.log"
  )" || { echo 'Disposable password storage check did not execute.' >&2; exit 1; }
  [[ "$password_check" = t ]] || { echo 'Disposable password verifiers did not meet the expected storage boundary.' >&2; exit 1; }
  echo 'PASS disposable Auth stores independently salted one-way password verifiers'
fi

if "$user_database_restore_mode"; then
  # Only connect to this run's PostgreSQL. The archive contains synthetic
  # provider state and is private to the directory removed by the EXIT trap.
  fixture_pg() {
    local executable="$1"
    shift
    env -i PATH="$PATH" HOME="$run" PGPASSWORD="$(cat "$run/pg-password")" \
      PGOPTIONS='-c statement_timeout=18000 -c lock_timeout=3000' \
      timeout 30s "$executable" -h 127.0.0.1 -p 38432 -U postgres "$@"
  }
  restore_step() {
    local description="$1"
    shift
    if ! fixture_pg "$@" >>"$run/check-user-restore.log" 2>&1; then
      printf 'Disposable Identity database %s failed.\n' "$description" >&2
      return 1
    fi
  }
  restore_step 'fixture seeding' "$PSQL_BIN" -d postgres -X -v ON_ERROR_STOP=1 \
    -f "$root/scripts/test-user-database-restore-seed.sql"
  restore_step 'archive' "$PG_DUMP_BIN" -d postgres --format=custom --file="$run/users.dump"
  restore_step 'target creation' "$PSQL_BIN" -d postgres -X -v ON_ERROR_STOP=1 \
    -c 'CREATE DATABASE identity_restore_fixture TEMPLATE template0'
  restore_step 'restore' "$PG_RESTORE_BIN" -d identity_restore_fixture --exit-on-error --single-transaction "$run/users.dump"
  restore_step 'verification' "$PSQL_BIN" -d identity_restore_fixture -X -v ON_ERROR_STOP=1 \
    -f "$root/scripts/test-user-database-restore-check.sql"
  echo 'PASS disposable user database restore preserves provider accounts, profile and role links, and access boundaries'

  # Reattach a fresh process to the restored database, not the original.
  # This test creates a new password session; it makes no claims about
  # restoring, revoking, or reusing any pre-restore access or refresh token.
  kill "$auth_pid"
  wait "$auth_pid" 2>/dev/null || :
  auth_pid=''
  env -i PATH="$PATH" HOME="$run" GOTRUE_API_HOST=127.0.0.1 PORT=38881 DB_NAMESPACE=auth GOTRUE_DB_DRIVER=postgres \
    DATABASE_URL="postgres://postgres:$(cat "$run/pg-password")@127.0.0.1:38432/identity_restore_fixture?sslmode=disable&search_path=auth%2Cpublic${auth_db_settings}" \
    API_EXTERNAL_URL=http://127.0.0.1:38881 GOTRUE_SITE_URL=http://127.0.0.1:38881 \
    GOTRUE_JWT_SECRET="$(openssl rand -hex 32)" GOTRUE_JWT_AUD=authenticated \
    GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_DISABLE_SIGNUP=true \
    "$AUTH_BIN" >"$run/restored-auth.log" 2>&1 &
  auth_pid=$!
  ready=false
  for ((i=0; i<120; i++)); do
    if ! kill -0 "$auth_pid" 2>/dev/null; then break; fi
    if curl -fsS --max-time 1 http://127.0.0.1:38881/health -o /dev/null 2>/dev/null; then ready=true; break; fi
    sleep 0.15
  done
  "$ready" || { echo 'Restored disposable Auth did not start.' >&2; exit 1; }
  env -i PATH="$PATH" HOME="$run" "${restore_account_env[@]}" timeout 20s \
    node "$root/web/scripts/qualify-restored-auth.mjs"
fi
