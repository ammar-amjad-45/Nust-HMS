#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
DB_DIR="${ROOT_DIR}/database"
BACKEND_DIR="${ROOT_DIR}/backend"

for envfile in "${BACKEND_DIR}/.env" "${ROOT_DIR}/.env"; do
  if [[ -f "${envfile}" ]]; then
    set -a
    # shellcheck disable=SC1090
    source "${envfile}"
    set +a
  fi
done

PG_USER="${DB_USERNAME:-postgres}"
DEV_DB="${DB_NAME:-nust_hms_dev}"
TEST_DB="${DB_TEST_NAME:-nust_hms_test}"

run_psql() {
  local target_db="$1"
  shift
  docker compose -f "${ROOT_DIR}/docker-compose.yml" exec -T db \
    psql -v ON_ERROR_STOP=1 -U "${PG_USER}" -d "${target_db}" "$@"
}

case "${1:-verify}" in
  up)
    docker compose -f "${ROOT_DIR}/docker-compose.yml" up -d --wait db
    ;;
  migrate)
    (cd "${BACKEND_DIR}" && npm run migration:run)
    ;;
  seed)
    (cd "${BACKEND_DIR}" && npm run seed:dev)
    ;;
  verify)
    echo "==> Running Person 3 SQL schema, PostGIS, and constraint verification on ${TEST_DB}"
    run_psql "${TEST_DB}" < "${DB_DIR}/tests/001_schema_and_constraint_verification.sql"
    echo "==> All SQL database verification checks passed!"
    ;;
  e2e)
    (cd "${BACKEND_DIR}" && npm run test:e2e)
    ;;
  reset)
    run_psql "postgres" -c "DROP DATABASE IF EXISTS \"${DEV_DB}\" WITH (FORCE);"
    run_psql "postgres" -c "DROP DATABASE IF EXISTS \"${TEST_DB}\" WITH (FORCE);"
    run_psql "postgres" -c "CREATE DATABASE \"${DEV_DB}\" OWNER \"${PG_USER}\";"
    run_psql "postgres" -c "CREATE DATABASE \"${TEST_DB}\" OWNER \"${PG_USER}\";"
    run_psql "${DEV_DB}" -c "CREATE EXTENSION IF NOT EXISTS pgcrypto; CREATE EXTENSION IF NOT EXISTS postgis;"
    run_psql "${TEST_DB}" -c "CREATE EXTENSION IF NOT EXISTS pgcrypto; CREATE EXTENSION IF NOT EXISTS postgis;"
    (cd "${BACKEND_DIR}" && npm run migration:run && npm run seed:dev)
    ;;
  backup)
    mkdir -p "${DB_DIR}/backups"
    ts="$(date -u +%Y%m%d_%H%M%S)"
    out="${DB_DIR}/backups/${DEV_DB}_${ts}.dump"
    docker compose -f "${ROOT_DIR}/docker-compose.yml" exec -T db \
      pg_dump -U "${PG_USER}" -d "${DEV_DB}" -Fc > "${out}"
    echo "==> Backup created: ${out}"
    ;;
  *)
    echo "Usage: $0 {up|migrate|seed|verify|e2e|reset|backup}"
    exit 1
    ;;
esac
