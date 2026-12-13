# NUST Hostel Management System (HMS)

Monorepo for the NUST Hostel Management System:
- `backend/` — NestJS 11 + TypeORM 0.3.x + Swagger REST API (`/api/v1`, `/api/docs`)
- `database/` — PostgreSQL 17 + PostGIS 3.5 Docker init, ERD (`hms_erd.dbml`), Data Dictionary, verification tests, and backup docs
- `contracts/` — Approved kickoff baseline, API contracts (`01`–`08`), database contract (`05`), and canonical shared enums (`shared-enums.json`)
- `frontend/` — Angular 21 + PrimeNG 21 + Tailwind CSS (Person 1 integration)

---

## Quick Start (Backend + Database)

### Prerequisites
- **Node.js 24 LTS**
- **Docker Desktop** (or local PostgreSQL 18 + PostGIS with `nust_hms_dev` & `nust_hms_test` databases)

### 1. Configure Environment
```powershell
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
```
Ensure `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, and `DB_NAME` match between root `.env` and `backend/.env`.
*(If port `5432` is already occupied by a local PostgreSQL installation, set `DB_PORT=5433` in both `.env` and `backend/.env`.)*

### 2. Start PostgreSQL + PostGIS Container
```powershell
docker compose up -d db
```
This automatically provisions **both** `nust_hms_dev` and `nust_hms_test` with `pgcrypto` and `postgis` extensions.

### 3. Run TypeORM Migrations, Synthetic Seeds & Tests
```powershell
cd backend
npm ci
npm run migration:run
npm run seed:dev
npm test
npm run test:e2e
npm run start:dev
```
- Swagger UI: `http://localhost:3000/api/docs`
- Verify DB constraints & PostGIS queries from repo root:
  - Windows PowerShell: `.\database\scripts\db.ps1 verify`
  - macOS / Linux / Git Bash: `./database/scripts/db.sh verify`
