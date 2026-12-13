# NUST HMS Database Workspace (Person 3)

Maintained by **Person 3 (Database Developer)** in alignment with **Person 2 (Backend)**.

## Migration Authority (Approved Baseline)
- **Authoritative Migrations:** `backend/src/database/migrations/` (TypeORM migrations `1765584000000`–`1766188800000`, `synchronize: false` permanently).
- **Database Engine:** `postgis/postgis:17-3.5` (PostgreSQL 17 + PostGIS 3.5) via root `docker-compose.yml` (local PostgreSQL 18 + PostGIS is also compatible).
- **Databases:** `nust_hms_dev` (development) and `nust_hms_test` (E2E & SQL constraint tests).

## Workspace Files
```text
database/
├── docker/init/        # Creates nust_hms_dev and nust_hms_test + enables pgcrypto & postgis
├── erd/                # hms_erd.dbml (30 tables synced 1:1 with TypeORM migrations) + exports/
├── dictionary/         # Complete 30-table Data Dictionary (data-dictionary.md)
├── tests/              # Transactional SQL constraint & PostGIS ST_Covers verification suite
├── scripts/            # Cross-platform Docker/TypeORM runners (db.ps1 / db.sh)
└── backups/            # pg_dump / pg_restore instructions (dumps ignored by .gitignore)
```

## Setup & Verification Commands (Windows PowerShell)
```powershell
# 1. Copy environment templates at repo root and in backend/
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
# Note: if local PostgreSQL occupies port 5432, set DB_PORT=5433 in both .env files.

# 2. Start PostgreSQL + PostGIS container
.\database\scripts\db.ps1 up

# 3. Run Person 2's TypeORM migrations & synthetic seeds
.\database\scripts\db.ps1 migrate
.\database\scripts\db.ps1 seed

# 4. Run Backend E2E suites (against nust_hms_test) and Person 3 SQL constraint/PostGIS checks
.\database\scripts\db.ps1 e2e
.\database\scripts\db.ps1 verify
```
On macOS / Linux / Git Bash, run `./database/scripts/db.sh {up|migrate|seed|e2e|verify|reset|backup}`.

> **Docker vs. Local `psql` Fallback:** `db.ps1` and `db.sh` expect the Docker `db` container from root `docker-compose.yml` (`docker compose up -d --wait db`). If you run local PostgreSQL 18 + PostGIS directly without Docker, run migrations/seeds with `npm run migration:run` and `npm run seed:dev` inside `backend/`, and run the SQL verification suite directly with local `psql`:
> ```powershell
> psql -v ON_ERROR_STOP=1 -U postgres -d nust_hms_test -f database\tests\001_schema_and_constraint_verification.sql
> ```
