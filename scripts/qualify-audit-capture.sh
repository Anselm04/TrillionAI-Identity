#!/usr/bin/env bash
set -euo pipefail
# Called only by the disposable PostgreSQL qualification runner.
export PGOPTIONS='-c statement_timeout=8000 -c lock_timeout=2000'
psql_ci() { psql -XAtq -v ON_ERROR_STOP=1 "$@"; }
expect_state() {
  local state=$1 query=$2 error
  if error=$(psql_ci -v VERBOSITY=verbose -c "$query" 2>&1); then
    printf 'Expected SQLSTATE %s but statement succeeded.\n' "$state" >&2
    return 1
  fi
  [[ $error == *"ERROR:  $state:"* ]] || { printf '%s\n' "$error" >&2; return 1; }
}
for role in anon authenticated service_role supabase_auth_admin; do
  expect_state 42501 "set role $role; select public.identity_capture_audit_page(0, 1)"
done
expect_state 22023 'select public.identity_capture_audit_page(-1, 1)'
expect_state 22023 'select public.identity_capture_audit_page(0, 1001)'
expect_state 22023 'select public.identity_capture_audit_page(null, 1)'
expect_state 22023 'select public.identity_capture_audit_page(0, null)'
expect_state 25001 'begin isolation level repeatable read; select public.identity_capture_audit_page(0, 1)'
expect_state 25001 "begin; insert into public.identity_audit_log(action) values ('ci_not_committed'); select public.identity_capture_audit_page(0, 1)"

baseline=$(psql_ci -c 'select coalesce(max(id),0) from public.identity_audit_log')
coproc WRITER { psql_ci; }
pid=$WRITER_PID
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true' EXIT
exec {send}>&"${WRITER[1]}" {receive}<&"${WRITER[0]}"
printf '%s\n' "begin; set local role service_role; insert into public.identity_audit_log(action) values ('ci_audit_earlier') returning id;" >&"$send"
read -r -t 8 earlier <&"$receive"
later=$(psql_ci -c "set role service_role; insert into public.identity_audit_log(action) values ('ci_audit_later') returning id")
[[ $baseline =~ ^[0-9]+$ && $earlier =~ ^[0-9]+$ && $later =~ ^[0-9]+$ ]]
(( baseline < earlier && earlier < later ))
# A naive cursor can see and advance past later, while earlier is still invisible.
[[ $(psql_ci -c "select max(id) from public.identity_audit_log where id > $baseline") == "$later" ]]
expect_state 55P03 "select public.identity_capture_audit_page($baseline, 2)"
printf '%s\n' 'commit;' '\q' >&"$send"
wait "$pid"
trap - EXIT

page() {
  psql_ci -c "select id || ':' || action from public.identity_capture_audit_page($1, $2)"
}
[[ $(page "$baseline" 1) == "$earlier:ci_audit_earlier" ]]
[[ $(page "$earlier" 1) == "$later:ci_audit_later" ]]
[[ $(page "$baseline" 2) == "$earlier:ci_audit_earlier"$'\n'"$later:ci_audit_later" ]]
[[ -z $(page "$later" 1) ]]
psql_ci -c "begin; insert into public.identity_audit_log(action) values ('ci_audit_rolled_back'); rollback;"
after_gap=$(psql_ci -c "insert into public.identity_audit_log(action) values ('ci_audit_after_gap') returning id")
(( after_gap > later + 1 ))
[[ $(page "$later" 1) == "$after_gap:ci_audit_after_gap" ]]

psql_ci -c 'alter sequence public.identity_audit_log_id_seq cache 2'
expect_state 55000 'select public.identity_capture_audit_page(0, 1)'
psql_ci -c 'alter sequence public.identity_audit_log_id_seq cache 1'
# Beyond JavaScript's precise integer range: keep cursor IDs as decimal text.
psql_ci -c "select setval('public.identity_audit_log_id_seq', 9007199254740992)" >/dev/null
psql_ci -c "insert into public.identity_audit_log(user_id, subject_user_id, action)
  values ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','ci_audit_bigint')"
[[ $(psql_ci -c "select id || ':' || action from public.identity_capture_audit_page(9007199254740992, 1)
  where actor_id='00000000-0000-0000-0000-000000000001'
    and subject_id='00000000-0000-0000-0000-000000000002'
    and created_at is not null") == '9007199254740993:ci_audit_bigint' ]]
echo 'Audit capture: role boundaries, concurrent writers, paging, rollback, sequence constraints and lossless IDs passed.'
