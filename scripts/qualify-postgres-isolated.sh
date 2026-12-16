#!/usr/bin/env bash
# Run the existing destructive SQL qualification only in a fresh isolated container.
# Reference pattern: Supabase-Source-Code-Reference/packages/pg-meta/test/db/docker-compose.yml
# blob f8ca41d81ad49de49559f0336b0ed1a24710336e; container-scoped SQL pattern:
# docker/tests/test-pg17-upgrade.sh blob 16aeb1f8f1aa5f3cca73a40c47cced89e296053e.
# Apache-2.0 reference; original implementation, no copied source.
set -euo pipefail
root="$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)"
revision="$(git -C "$root" rev-parse --verify "${1:-HEAD}^{commit}")"
image='public.ecr.aws/docker/library/postgres:16-alpine@sha256:f2f98726820d0342055351c6e9d36e705f5bfffb3dd53ff556325114b08afb6d'
command -v docker >/dev/null
# Refuse remote Docker endpoints, including contexts selected through the environment.
endpoint="$(docker context inspect --format '{{.Endpoints.docker.Host}}' "$(docker context show)")"
case "$endpoint" in unix://*) ;; *) echo 'Local Unix Docker endpoint required' >&2; exit 2;; esac
case "${DOCKER_HOST:-$endpoint}" in unix://*) ;; *) echo 'Remote Docker host refused' >&2; exit 2;; esac
# Do not pull images implicitly or expose database ports.
docker image inspect "$image" >/dev/null
tmp="$(mktemp -d)"
cid=''
cleanup() {
  local status=$?
  trap - EXIT
  if [[ -n "$cid" ]]; then docker rm -f "$cid" >/dev/null || status=1; fi
  rm -rf -- "$tmp" || status=1
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
# Export only versioned files used by the SQL suite, never the working tree.
git -C "$root" archive "$revision" scripts supabase | tar -xf - -C "$tmp"
cid="$(docker run --pull=never --detach --network none --env POSTGRES_PASSWORD=offline_ci_only --env POSTGRES_DB=postgres --tmpfs /var/lib/postgresql/data:rw,nosuid,nodev --mount "type=bind,src=$tmp,dst=/qualification,readonly" "$image")"
# Wait for the TCP listener, not the temporary initialization socket.
for ((i=0;i<60;i++)); do
  if docker exec "$cid" pg_isready -h 127.0.0.1 -U postgres -d postgres >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec "$cid" pg_isready -h 127.0.0.1 -U postgres -d postgres
echo "Qualifying committed Identity revision $revision in disposable PostgreSQL"
docker exec -w /qualification -e PGPASSWORD=offline_ci_only "$cid" bash scripts/qualify-recovery-postgres.sh
