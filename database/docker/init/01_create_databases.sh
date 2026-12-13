#!/bin/bash
set -euo pipefail

# Automatically prepares both nust_hms_dev and nust_hms_test with pgcrypto and PostGIS
# so TypeORM migrations, dev.seed.ts, and Jest E2E suites run out-of-the-box.
TEST_DB="${POSTGRES_TEST_DB:-nust_hms_test}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
  CREATE EXTENSION IF NOT EXISTS pgcrypto;
  CREATE EXTENSION IF NOT EXISTS postgis;
EOSQL

if ! psql -tAc "SELECT 1 FROM pg_database WHERE datname = '${TEST_DB}'" --username "$POSTGRES_USER" --dbname "postgres" | grep -q 1; then
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "postgres" -c "CREATE DATABASE \"${TEST_DB}\" OWNER \"${POSTGRES_USER}\";"
fi

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$TEST_DB" <<-EOSQL
  CREATE EXTENSION IF NOT EXISTS pgcrypto;
  CREATE EXTENSION IF NOT EXISTS postgis;
EOSQL
