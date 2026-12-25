<div align="center">

<img src="frontend/public/images/nust-logo.png" alt="NUST Logo" width="88" />

# NUST Hostel Management System (NUST HMS)

*A full-stack, three-tier, contract-first platform unifying student residency, hostel operations, geospatial attendance, and tamper-evident governance at NUST H-12 Campus.*

<!-- Tech Stack Badges -->
[![Angular](https://img.shields.io/badge/Angular-22.3-0B557A?style=for-the-badge&logo=angular&logoColor=white)](frontend/package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7%20%2F%206.0-1E3A68?style=for-the-badge&logo=typescript&logoColor=white)](backend/package.json)
[![PrimeNG](https://img.shields.io/badge/PrimeNG-22.1-0B557A?style=for-the-badge&logo=primeng&logoColor=white)](frontend/package.json)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.1-0F766E?style=for-the-badge&logo=tailwindcss&logoColor=white)](frontend/package.json)
[![Leaflet](https://img.shields.io/badge/Leaflet-1.9.4-0F766E?style=for-the-badge&logo=leaflet&logoColor=white)](frontend/package.json)
<br />
[![NestJS](https://img.shields.io/badge/NestJS-11.0-1E3A68?style=for-the-badge&logo=nestjs&logoColor=white)](backend/package.json)
[![TypeORM](https://img.shields.io/badge/TypeORM-0.3.31-0B557A?style=for-the-badge&logo=typeorm&logoColor=white)](backend/package.json)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-1E3A68?style=for-the-badge&logo=postgresql&logoColor=white)](docker-compose.yml)
[![PostGIS](https://img.shields.io/badge/PostGIS-3.5-0F766E?style=for-the-badge&logo=postgis&logoColor=white)](docker-compose.yml)
[![Swagger](https://img.shields.io/badge/Swagger%2FOpenAPI-11.4-0F766E?style=for-the-badge&logo=swagger&logoColor=white)](backend/src/main.ts)
[![Automated Tests](https://img.shields.io/badge/Tests-30%20Backend%20%7C%2014%20E2E%20%7C%2014%20UI-0B557A?style=for-the-badge&logo=jest&logoColor=white)](#testing)

<br />

[Overview](#overview) •
[Impact & SDGs](#impact-and-sdgs) •
[Architecture](#architecture) •
[Portals](#portals) •
[Database & PostGIS](#database-and-postgis) •
[Folder Structure](#folder-structure) •
[Quick Start](#quick-start) •
[Testing](#testing) •
[Team](#team)

</div>

---

<a id="overview"></a>
## 📌 Problem Statement & Why NUST HMS Matters

University hostel management runs across two tightly coupled realities:

1. **Administrative Fragmentation:** Room allocations, nightly roll-calls, out-passes, mess-off deductions, challan verification, visitor logs, and semester clearance often live across disconnected paper registers, spreadsheets, and ad-hoc messaging groups—making cross-checking slow, error-prone, and impossible to audit reliably.
2. **Physical Scale vs. Lean Staffing:** Each hostel block spans four storeys with hundreds of rooms, shared washrooms, water lines, and electrical fittings—monitored by a small team of managers and caretakers who cannot physically inspect every wing continuously.

**NUST HMS** solves both problems by connecting every resident on every floor—turning students into the *"eyes of the hostel"*—to a single, normalized, spatially aware PostgreSQL + PostGIS database governed by strict TypeScript API contracts (`contracts/00`–`09` and `shared-enums.json`).

---

<a id="impact-and-sdgs"></a>
## 🌍 Real-World Impact & UN SDGs

### Real-World Campus Impact

- **💧 Saving Water:** Islamabad faces roughly **120 MGD** in urban water demand against at most **~80 MGD** of supply *(Dawn, 2025)*. In a four-storey hostel, a leaking washroom valve or running cistern can waste thousands of liters before staff notice. NUST HMS enables students to raise `URGENT` `PLUMBING` tickets immediately from their floor, tracked end-to-end via an append-only `maintenance_status_history` log with resident resolution confirmation and reopen tracking.
- **🍽️ Less Food Waste & Fair Mess Billing:** Approved leaves and out-passes automatically compute eligible mess-off deductions (capped at **12 cumulative days per month**) using exact `NUMERIC(12,2)` PKR arithmetic and generate a **zero-dependency 3-copy PDF challan** (Bank, Accounts, Student) with 1Bill reference support.
- **📍 Student Safety Without Surveillance:** Nightly attendance operates strictly **on demand** inside the active window (`22:30–23:30 PKT`), enforcing `<= 50 m` GPS accuracy and a maximum of `3` attempts with **zero background location tracking**. Coordinates are verified server-side against surveyed PostGIS building polygons, while GPS edge cases route to audited manual verification.
- **🛡️ Accountable & Private Governance:** Managers and caretakers operate strictly within their `assigned_hostel_id` boundary, confidential `ADMIN_GRIEVANCE` complaints are isolated from hostel staff (`403 Forbidden`) and restricted to authorized System Admins, and all sensitive mutations are recorded in a database-enforced immutable `audit_logs` ledger.

### UN Sustainable Development Goals (SDGs) Mapping

| Priority | UN SDG | Target Focus | Linked NUST HMS Modules |
| :--- | :--- | :--- | :--- |
| **Primary** | **SDG 6** — *Clean Water & Sanitation* | Rapid leak reporting & repair accountability | Maintenance (`PLUMBING` tickets, `maintenance_status_history`, confirm/reopen loop) |
| **Primary** | **SDG 12** — *Responsible Consumption & Production* | Curbing mess food waste & fair meal accounting | Leave/Out-pass integration, 12-day monthly mess-off cap, Mess Menu & Feedback |
| **Primary** | **SDG 16** — *Peace, Justice & Strong Institutions* | Transparent, privacy-preserving campus governance | RBAC Guards, Confidential `ADMIN_GRIEVANCE` isolation, immutable `audit_logs` trigger |
| **Supporting** | **SDG 3** — *Good Health & Well-being* | Safe residency, hygiene tracking & food quality | Nightly attendance safety net, Mess Feedback (`HYGIENE`, `QUALITY`), `CLEANING` maintenance |
| **Supporting** | **SDG 4** — *Quality Education* | Frictionless administrative workflows for residents | Unified self-service Student Portal, semester freeze & multi-stage clearance tracking |
| **Supporting** | **SDG 7** — *Affordable & Clean Energy* | Fast fault triage for electrical & lighting waste | Maintenance (`ELECTRICAL` priority ticketing & resolution evidence) |
| **Supporting** | **SDG 11** — *Sustainable Cities & Communities* | Geospatial campus operations & vehicle governance | PostGIS `hostel_geofences`, Leaflet polygon map, Campus Visitor & Vehicle Registration |

---

<a id="architecture"></a>
## 🏗️ Three-Tier System Architecture

```mermaid
flowchart TB
    subgraph T1["Tier 1 — Presentation Layer (Angular 22 + TypeScript @ :4200)"]
        direction LR
        UI_S["Student Portal<br/>(/student)"]
        UI_M["Manager / Caretaker Portal<br/>(/manager)"]
        UI_A["System Admin Portal<br/>(/admin)"]
        UI_CORE["Angular Signals · PrimeNG 22 · Tailwind CSS v4<br/>Leaflet Geofence Map · Auth & API Interceptors"]
        UI_S & UI_M & UI_A --> UI_CORE
    end

    subgraph T2["Tier 2 — Application & Business Logic Layer (NestJS 11 + TypeORM @ :3000/api/v1)"]
        direction LR
        AUTH["JWT Access (In-Memory) +<br/>Rotating HttpOnly Refresh Cookies"]
        GUARDS["RBAC @Roles Guard +<br/>assigned_hostel_id & Grievance Scoping"]
        PIPE["Global ValidationPipe (DTOs) +<br/>Swagger OpenAPI (/api/docs)"]
        BIZ["ACID DataSource Transactions ·<br/>pessimistic_write Locks ·<br/>Zero-Dependency 3-Copy PDF Challan Generator"]
        AUTH --> GUARDS --> PIPE --> BIZ
    end

    subgraph T3["Tier 3 — Data & Spatial Storage Layer (PostgreSQL 17 + PostGIS 3.5 @ :5432)"]
        direction LR
        SCHEMA["31 Application Tables (3NF) + migrations<br/>9 Forward-Only Migrations (synchronize: false)"]
        INDEXES["6 Partial Unique Indexes ·<br/>CHECK Constraints · NUMERIC(12,2) PKR"]
        SPATIAL["PostGIS geometry(Polygon, 4326) ·<br/>GiST Spatial Index · ST_Covers Verification"]
        AUDIT["4 Append-Only History Tables +<br/>trg_audit_logs_immutable (SQLSTATE 55000)"]
    end

    UI_CORE -->|"HTTPS / REST JSON + Credentials<br/>(X-Requested-With CSRF Header)"| AUTH
    BIZ -->|"Parameterized TypeORM & PostGIS SQL"| SCHEMA
```

> **Strict Architectural Rule:** The browser **never** connects directly to PostgreSQL. NestJS is the single authority for authentication, role and hostel authorization, input validation, business rules, and database transactions.

---

<a id="portals"></a>
## 🖥️ Three Role-Based Portals & Feature Matrix

| Portal & Route | Target Users & Scope | Core Capabilities |
| :--- | :--- | :--- |
| **Student Portal**<br>`/student` | Hostel residents (**own records only**, strictly scoped by `student_id`) | • Read-only profile + correction requests (`cms_id` permanently immutable)<br>• **My Room** view (floor, room, bed allocation & roommates)<br>• **On-demand GPS Nightly Attendance** with interactive Leaflet hostel polygon map<br>• **Leave & Out-pass** requests, extensions, early returns, 2-tier cancellation & live mess-off preview<br>• **Mess & Billing**: monthly challans, 3-copy PDF download, payment status, weekly menu & meal feedback<br>• **Maintenance** tickets (photo attachments, resident resolution confirm / reopen loop)<br>• Campus-only **Visitor Requests** & **Vehicle Registrations**<br>• Routine complaints & confidential `ADMIN_GRIEVANCE` submissions (hidden from hostel staff)<br>• **Semester Freeze** & multi-stage **Final Clearance** requests |
| **Hostel Manager / Caretaker Portal**<br>`/manager` | Individual staff accounts (`staff_title`: `MANAGER` / `CARETAKER`), strictly scoped to `assigned_hostel_id` | • Operational-only student roster view & ordinary profile correction reviews<br>• **Room & Bed Allocation / Release** with transactional double-booking prevention<br>• **Flagged GPS Exception Review**, manual attendance marking & audited attendance corrections<br>• **Leave, Visitor & Vehicle** approvals/rejections + leave-vs-attendance discrepancy review<br>• **Maintenance** assignment, progress tracking & completion evidence<br>• Routine complaints & hostel-scoped announcements<br>• **Hostel-stage Clearance** verification & **Semester Freeze** forwarding (confidential grievances blocked with `403 Forbidden`) |
| **System Administrator Portal**<br>`/admin` | University-wide governance (`SYSTEM_ADMIN`) | • Full Hostel, Floor, Room & Bed CRUD + **PostGIS Geofence** coordinate management<br>• Student & Staff CRUD + **atomic bulk CSV student import**<br>• **System Configuration**: attendance windows/thresholds, mess rates, multi-stage late fines, academic session & notification policies<br>• **Accounts-verified Mess Payment Recording** & invoice adjustments<br>• **DD Hostels Final Freeze Decisions** & Fee/Accounts clearance completion<br>• University-wide **Reports & Analytics** across **8 tabs** (with CSV copy export)<br>• Gated **Confidential Grievances** (`confidential_complaints_authorized = true`) & sensitive profile corrections<br>• Read-only **Audit Logs** inspector |

---

<a id="database-and-postgis"></a>
## 🗄️ Database & Geospatial Engineering Highlights

| Engineering Pillar | Implementation Details |
| :--- | :--- |
| **Schema & Migrations** | **31 application tables** (+ TypeORM `migrations` table) managed via **9 forward-only transactional TypeORM migrations** (`1765584000000`–`1766275200000`). `synchronize: false` is permanently enforced in [`data-source.ts`](backend/src/database/data-source.ts). Isolated `nust_hms_dev` and `nust_hms_test` databases run in `public` schema with UTC timestamps. |
| **Normalization & Snapshots** | Clean **3NF relational schema** with intentional billing snapshots (`monthly_rate_snapshot`, `daily_rate_snapshot`, `unpaid_mess_dues_snapshot`) in `mess_invoices` and `clearance_requests` so future rate updates never mutate historical challans. |
| **Integrity & Concurrency** | UUID surrogate PKs (`gen_random_uuid()`), natural & composite unique keys, deliberate `ON DELETE` rules (`RESTRICT`, `CASCADE`, `SET NULL`), database-level `CHECK` constraints, and `DataSource.transaction` + `pessimistic_write` row locks for race-free allocations and billing. |
| **6 Partial Unique Indexes** | • `uq_room_allocations_active_bed` (`WHERE is_active = true`)<br>• `uq_room_allocations_active_student` (`WHERE is_active = true`)<br>• `uq_leave_extensions_one_pending_per_leave` (`WHERE status = 'PENDING'`)<br>• `uq_vehicle_registrations_active_reg` (`UPPER(registration_number)` where `PENDING` or `APPROVED`)<br>• `uq_semester_freeze_one_open_per_student` (`WHERE status IN ('PENDING_MANAGER_REVIEW', 'FORWARDED_TO_DD_HOSTELS')`)<br>• `uq_clearance_one_open_per_student` (`WHERE status IN ('CHECKOUT_REQUESTED', 'HOSTEL_CLEARANCE_PENDING', 'MESS_CLEARANCE_PENDING', 'FEE_CLEARANCE_PENDING')`) |
| **PostGIS Spatial Verification** | Real **QGIS-surveyed polygons** for Zakariya Hostel (`ZAK`) and Hajveri Hostel (`HAJ`) loaded from [`hostel-geofences.geojson`](backend/src/database/seeds/hostel-geofences.geojson), stored as `geometry(Polygon, 4326)`, indexed with GiST (`idx_hostel_geofences_boundary_gist`), and evaluated server-side via `ST_Covers`. |
| **Financial & Audit Integrity** | Exact `NUMERIC(12,2)` PKR currency arithmetic (never `FLOAT`), **4 append-only history tables** (`audit_logs`, `attendance_attempts`, `attendance_corrections`, `maintenance_status_history`), and Migration #9's trigger `trg_audit_logs_immutable` (`BEFORE UPDATE OR DELETE ON audit_logs`, raising `SQLSTATE 55000`). |

<details>
<summary><strong>📊 View Entity-Relationship Diagram (ERD) — <code>database/erd/exports/hms_erd.png</code></strong></summary>

<br />

<div align="center">
  <img src="database/erd/exports/hms_erd.png" alt="NUST HMS Entity-Relationship Diagram" width="100%" />
</div>

> Source DBML & full column-level documentation: [`database/erd/hms_erd.dbml`](database/erd/hms_erd.dbml) and [`database/dictionary/data-dictionary.md`](database/dictionary/data-dictionary.md).

</details>

---

## 🛠️ Technology Stack

| Layer | Technology | Verified Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Frontend Framework** | Angular (`@angular/core`, `@angular/cli`) | `^22.3.0` / `^22.3.1` | Standalone components, Signals, Reactive Forms, lazy-loaded role portals |
| **UI & Styling** | PrimeNG + `@primeuix/themes` + PrimeIcons | `^22.1.6` / `^3.1.1` / `^8.1.0` | Accessible enterprise tables, dialogs, tabs & form controls |
| **CSS Utility Engine** | Tailwind CSS + PostCSS | `^4.1.12` | Responsive grid layouts & NUST HMS design tokens |
| **Interactive Maps** | Leaflet (`leaflet`) | `^1.9.4` | Hostel polygon geofence visualization & GPS coordinate preview |
| **Frontend Testing** | Vitest + `jsdom` | `^5.0.0` / `^31.0.0` | Fast component, mapper, service & guard unit tests (`14` specs) |
| **Backend Framework** | NestJS (`@nestjs/core`, `@nestjs/common`) | `^11.0.1` | Modular REST API (`/api/v1`), Guards, Interceptors & DTO `ValidationPipe` |
| **ORM & Migrations** | TypeORM (`typeorm`, `@nestjs/typeorm`) | `^0.3.31` / `^11.0.3` | Entity mapping, pessimistic transactions & 9 forward-only migrations |
| **API Documentation** | Swagger / OpenAPI (`@nestjs/swagger`) | `^11.4.8` | Interactive API explorer at `/api/docs` with Bearer auth |
| **Auth & Security** | `@nestjs/jwt`, `bcryptjs`, `cookie-parser` | `^11.0.2` / `^3.0.3` / `^1.4.7` | 15m JWT access tokens + 7d rotating SHA-256 HttpOnly refresh cookies |
| **Database & Spatial** | PostgreSQL + PostGIS (`postgis/postgis`) | `17-3.5` (Docker) | Relational 3NF storage, `NUMERIC(12,2)`, triggers & `ST_Covers` spatial checks |
| **Backend Testing** | Jest + Supertest | `^30.0.0` / `^7.0.0` | `30` unit specs & `14` full E2E integration suites against `nust_hms_test` |

---

<a id="folder-structure"></a>
## 📂 Complete Repository Folder Structure

```text
Nust-HMS/
├── .env.example                            # Root Docker Compose / DB environment template
├── docker-compose.yml                      # PostgreSQL 17 + PostGIS 3.5 & optional pgAdmin services
├── README.md                               # Project overview & setup documentation
│
├── contracts/                              # Contract-first API & database specifications
│   ├── 00_KICKOFF_DECISIONS.md             # Approved baseline decisions & RBAC scoping rules
│   ├── 01_VERTICAL_SLICE_AUTH_PROFILE.md   # Auth, JWT/refresh rotation & student profile contract
│   ├── 02_HOSTELS_ROOMS_ALLOCATIONS_AUDIT.md
│   ├── 03_SYSTEM_CONFIG_AND_ATTENDANCE.md
│   ├── 04_LEAVE_AND_OUTPASS.md
│   ├── 05_MESS_AND_BILLING.md
│   ├── 06_MAINTENANCE_VISITORS_VEHICLES.md
│   ├── 07_COMPLAINTS_ANNOUNCEMENTS_NOTIFICATIONS.md
│   ├── 08_FREEZE_CLEARANCE_AND_REPORTS.md
│   ├── 09_ADMIN_USERS_CORRECTIONS_AND_ANALYTICS.md
│   ├── DATABASE_AUDIT_AND_SETUP.md
│   ├── DATABASE_CONTRACT_STANDARD.md
│   └── shared-enums.json                   # Canonical enums shared across backend & frontend
│
├── database/                               # Database engineering, ERD, scripts & SQL tests
│   ├── dictionary/data-dictionary.md       # Complete table & column reference
│   ├── docker/init/01_create_databases.sh  # Provisions nust_hms_dev & nust_hms_test + PostGIS
│   ├── erd/
│   │   ├── hms_erd.dbml                    # DBML schema source
│   │   └── exports/hms_erd.png             # Exported ERD diagram
│   ├── scripts/                            # Cross-platform runners (db.ps1 / db.sh)
│   ├── tests/001_schema_and_constraint_verification.sql
│   └── backups/README.md                   # pg_dump / pg_restore guidelines
│
├── backend/                                # NestJS 11 REST API & TypeORM persistence
│   ├── .env.example                        # Backend environment template (never commit .env)
│   ├── package.json                        # Scripts: migration:run, seed:dev, seed:demo, test, test:e2e
│   ├── test/                               # 14 Supertest E2E suites (phases 1–7)
│   └── src/
│       ├── common/                         # Enums, @Roles, JwtAuthGuard, RolesGuard, filters, pipes
│       ├── database/
│       │   ├── data-source.ts              # TypeORM DataSource (synchronize: false)
│       │   ├── migrations/                 # 9 forward-only transactional migrations
│       │   └── seeds/                      # dev.seed.ts, demo.seed.ts & hostel-geofences.geojson
│       └── [domain modules]/               # auth, users, students, hostels, rooms, attendance,
│                                           # leaves, mess, maintenance, visitors, vehicles,
│                                           # complaints, announcements, notifications,
│                                           # clearance, reports, system-config, audit
│
└── frontend/                               # Angular 22 standalone SPA
    ├── package.json                        # Scripts: start, start:licensed, build, test
    ├── public/images/nust-logo.png         # NUST emblem asset
    └── src/app/
        ├── core/                           # auth, guards, interceptors, mappers, models, services, theme
        ├── layouts/                        # portal-shell, shell-header, shell-sidebar, role layouts
        ├── shared/                         # Reusable UI components, directives, pipes, utilities
        └── features/
            ├── auth/                       # Login experience
            ├── student/                    # Student Portal (/student/*)
            ├── manager/                    # Manager / Caretaker Portal (/manager/*)
            ├── admin/                      # System Administrator Portal (/admin/*)
            ├── design-system/              # Internal component & token showcase (/design-system)
            └── errors/                     # 403 Forbidden & 404 Not Found views
```

---

<a id="quick-start"></a>
## 🚀 Getting Started (Local Setup)

### 1. Prerequisites

- **Node.js 24 LTS** (with `npm`)
- **Docker Desktop** *(recommended)* **or** a local **PostgreSQL 17/18 + PostGIS 3.5** installation

### 2. Clone the Repository

```bash
git clone https://github.com/ammar-amjad-45/Nust-HMS.git
cd Nust-HMS
```

### 3. Start PostgreSQL + PostGIS (`nust_hms_dev` & `nust_hms_test`)

**Option A — Docker Compose (Recommended):**

```powershell
# Copy root environment template (never commit .env)
Copy-Item .env.example .env

# Start PostgreSQL 17 + PostGIS 3.5 container (auto-creates nust_hms_dev & nust_hms_test)
docker compose up -d --wait db
```

*(On Windows or Linux/macOS you can also use the helper scripts `.\database\scripts\db.ps1 up` or `./database/scripts/db.sh up`.)*

**Option B — Local PostgreSQL + PostGIS (Without Docker):**

Create `nust_hms_dev` and `nust_hms_test` locally and enable extensions on both:

```sql
CREATE DATABASE nust_hms_dev;
CREATE DATABASE nust_hms_test;
\c nust_hms_dev
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS postgis;
\c nust_hms_test
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS postgis;
```

### 4. Configure `backend/.env`

```powershell
Copy-Item backend\.env.example backend\.env
```

Update `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME`, and `JWT_ACCESS_SECRET` in `backend/.env` so they match your PostgreSQL instance *(for example, set `DB_PORT=5433` if a local PostgreSQL already uses `5432`)*.

> **⚠️ Never commit `.env` files, database dumps, or `frontend/src/environments/primeui.local.ts` to Git.**

### 5. Install Dependencies, Run Migrations & Seed Synthetic Data

```bash
cd backend
npm ci
npm run migration:run
```

Choose one of the two idempotent seeders:

- **Minimal Dev Seed** (`npm run seed:dev`): seeds 2 hostels (`ZAK`, `HAJ`), core staff accounts, and 2 baseline students (`401001`, `401002`).
- **Full Showcase Demo Seed** (`npm run seed:demo`): seeds **2 hostels** (`ZAK` & `HAJ` with surveyed PostGIS polygons), **240 rooms**, **528 beds**, **88 synthetic students**, attendance records/GPS exceptions, leaves, mess challans, maintenance tickets, complaints, freeze/clearance requests, notifications, and audit logs.

### 6. Start Backend & Frontend Servers

**Terminal 1 — Backend API (`http://localhost:3000`):**

```bash
cd backend
npm run start:dev
```

- Base API URL: `http://localhost:3000/api/v1`
- Swagger UI: `http://localhost:3000/api/docs`

**Terminal 2 — Frontend App (`http://localhost:4200`):**

```bash
cd frontend
npm ci
npm start
```

- Application URL: `http://localhost:4200`
- *(Optional)* If you configured a local PrimeUI Community License in `frontend/src/environments/primeui.local.ts`, run `npm run start:licensed`.

### 🔑 Synthetic Demo Accounts (`Password123!` for all accounts)

> All records, CMS IDs, phone numbers, and emails below are **100% synthetic** demo fixtures.

| Role / Title | Identifier | Scope / Hostel | Notes |
| :--- | :--- | :--- | :--- |
| **System Admin** | `admin.hms` | University-wide | Full access including confidential `ADMIN_GRIEVANCE` complaints |
| **Operations Admin** *(Demo Seed)* | `admin.ops` | University-wide | Restricted admin (`confidentialComplaintsAuthorized = false`) |
| **Hostel Manager** | `mgr.zakariya` | Zakariya Hostel (`ZAK`) | Scoped strictly to Zakariya Hostel operations |
| **Hostel Manager** | `mgr.hajveri` | Hajveri Hostel (`HAJ`) | Scoped strictly to Hajveri Hostel operations |
| **Hostel Caretaker** *(Demo Seed)* | `ct.zakariya` | Zakariya Hostel (`ZAK`) | Operational caretaker role scoped to Zakariya Hostel |
| **Hostel Caretaker** *(Demo Seed)* | `ct.hajveri` | Hajveri Hostel (`HAJ`) | Operational caretaker role scoped to Hajveri Hostel |
| **Resident Student** | `401001` | Zakariya Hostel (`ZAK`) | Active resident allocated to Room `101` / Bed `A` |
| **Resident Student** | `401002` | Hajveri Hostel (`HAJ`) | Active resident (`PENDING_ALLOCATION` in `seed:dev`, `101/A` in `seed:demo`) |

---

<a id="testing"></a>
## ✅ Testing & Verification

| Suite | Command | What It Verifies |
| :--- | :--- | :--- |
| **Frontend Unit Tests** | `cd frontend && npm test` | **14** Vitest specs covering auth, geolocation, mappers, portal services & shared components |
| **Backend Unit Tests** | `cd backend && npm test` | **30** Jest unit specs covering guards, PDF challans, money math, mess-off caps & domain services |
| **Backend E2E Integration** | `cd backend && npm run test:e2e` | **14** Supertest E2E suites (Phases 1–7) executed against `nust_hms_test` |
| **PostgreSQL & PostGIS Suite** | `.\database\scripts\db.ps1 verify` *(or `psql -v ON_ERROR_STOP=1 -U postgres -d nust_hms_test -f database\tests\001_schema_and_constraint_verification.sql`)* | Transactional `BEGIN ... ROLLBACK` check of PostGIS `ST_Covers` inside/edge/outside points, partial unique indexes, `CHECK` constraints & exact `NUMERIC(12,2)` arithmetic |

---

## 🔐 Security, Privacy Hygiene & Future Roadmap

### Security & Privacy Practices

- **Short-Lived In-Memory JWTs:** 15-minute access tokens live only in Angular memory (never `localStorage` or `sessionStorage`).
- **Rotating Refresh Tokens:** 7-day refresh tokens are hashed with **SHA-256** (`crypto.createHash('sha256')`) in `refresh_tokens`, delivered as `HttpOnly` cookies, and guarded by `X-Requested-With: XMLHttpRequest`.
- **Zero Background GPS Tracking:** Location is captured strictly on explicit user tap inside the nightly attendance window and never polled in the background.
- **Authoritative Backend RBAC:** Every endpoint enforces `@Roles`, `assigned_hostel_id`, and `confidential_complaints_authorized` checks on the server.
- **Clean Git Hygiene:** `.env*`, database dumps (`*.dump`, `*.sql.gz`), and `*.local.ts` license files are excluded via `.gitignore`.

### Future Roadmap

- Interactive polygon drawing/editing directly on the Admin Leaflet map for new hostel geofences.
- Online bank / 1Bill payment gateway webhook integration for automated challan reconciliation.
- Outbound email and SMS delivery providers wired into `notification_channels_policy`.

---

<a id="team"></a>
## 🎓 Project Team & Academic Context

**Institution:** Institute of Geographical Information Systems (**IGIS**), School of Civil & Environmental Engineering (**SCEE**), **National University of Sciences & Technology (NUST)**, H-12 Campus, Islamabad, Pakistan.

**Team Members:**
- **Muhammad Haseef**
- **Muhammad Ammar**
- **Haris Ali**
- **Muhammad Shoaib**
