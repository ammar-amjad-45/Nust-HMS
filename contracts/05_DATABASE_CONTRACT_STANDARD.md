# 05. Database Contract Standard (Approved Baseline v1.0)

**Owner:** Person 3 (Database) | **Reviewers:** Person 2 (Backend), Person 1 (Frontend)  
**Authoritative Migrations:** TypeORM migrations in `backend/src/database/migrations/` (`synchronize: false` permanently).

---

## 1. Infrastructure & Schema Standards
- **Docker Image:** `postgis/postgis:17-3.5` (PostgreSQL 17 + PostGIS 3.5) defined in root `docker-compose.yml`. Local PostgreSQL 18 with PostGIS extension is also supported.
- **Databases:** `nust_hms_dev` (development) and `nust_hms_test` (automated E2E & DB tests), auto-created by `database/docker/init/01_create_databases.sh`.
- **Schema Name:** `public`
- **Primary Key Strategy:** `UUID` (`gen_random_uuid()`), column name `id`.
- **Naming Conventions:**
  - Tables: plural `snake_case` (30 domain tables + TypeORM `migrations` + PostGIS `spatial_ref_sys`).
  - Columns: `snake_case` (mapped to `camelCase` DTOs in NestJS).
  - Constraints: `pk_<table>`, `fk_<table>_<col>`, `uq_<table>_<cols>`, `chk_<table>_<rule>`.
  - Indexes: `idx_<table>_<cols>`.
- **Single Migration Authority:**
  - Executable migrations live exclusively in `backend/src/database/migrations/` (`1765584000000`–`1766188800000`).
  - `synchronize` MUST remain `false` in `backend/src/app.module.ts` and `backend/src/database/data-source.ts`.
  - Never edit an already-committed migration; add a new migration for any change.
- **Controlled Values / Enums:**
  - Enforced in PostgreSQL as `varchar(...)` columns + explicit `CHECK (col IN (...))` constraints matching [shared-enums.json](shared-enums.json) and `backend/src/common/constants/enums.ts` 1:1.
- **Timestamps & Timezone:**
  - Instant columns use `timestamptz` stored in UTC; calendar dates (`date_of_birth`, `joining_date`, `attendance_date`, `meal_date`, `visit_date`, `leaving_date`, `planned_checkout_date`, etc.) use `date` (`YYYY-MM-DD`); attendance window & mess-off dates evaluate in `Asia/Karachi`.
- **Soft-Delete & Immutability Policy:**
  - Operational/master tables include nullable `deleted_at timestamptz`.
  - Append-only audit/ledger tables (`audit_logs`, `attendance_corrections`, `mess_invoice_adjustments`, `maintenance_status_history`) have **no** `updated_at` and **no** `deleted_at` columns and are never mutated by application code.
- **Monetary Arithmetic:**
  - Stored as `numeric(12,2)` (exact PKR arithmetic); serialized as fixed 2-decimal strings in JSON.
- **Geospatial Standard (PostGIS):**
  - `hostel_geofences.boundary` uses `geometry(Polygon, 4326)` with GiST index `idx_hostel_geofences_boundary_gist`.
  - Boundary checks use boundary-inclusive `ST_Covers(boundary, ST_SetSRID(ST_MakePoint(longitude, latitude), 4326))`.
  - Continuous background GPS tracking is prohibited; `attendance_attempts` captures explicit submission coordinates only.

---

## 2. Approved 30-Table Domain Inventory
1. **Auth & Identity:** `hostels`, `users`, `refresh_tokens`, `students`
2. **Structure & Allocations:** `audit_logs`, `floors`, `rooms`, `beds`, `room_allocations`
3. **Config, Geofences & Attendance:** `system_settings`, `hostel_geofences`, `attendance_records`, `attendance_attempts`, `attendance_corrections`
4. **Leaves:** `leave_requests`, `leave_extensions`
5. **Mess & Billing:** `mess_invoices`, `mess_invoice_adjustments`, `mess_payment_verifications`, `mess_menus`, `mess_feedback`
6. **Maintenance, Visitors & Vehicles:** `maintenance_requests`, `maintenance_status_history`, `visitor_requests`, `vehicle_registrations`
7. **Complaints & Comms:** `complaints`, `announcements`, `notifications`
8. **Freeze & Clearance:** `semester_freeze_requests`, `clearance_requests`

---

## 3. Database Deliverables
- Visual ERD source: [database/erd/hms_erd.dbml](../database/erd/hms_erd.dbml)
- Complete Data Dictionary: [database/dictionary/data-dictionary.md](../database/dictionary/data-dictionary.md)
- Schema Audit & Setup Report: [contracts/DATABASE_AUDIT_AND_SETUP.md](DATABASE_AUDIT_AND_SETUP.md)
- SQL Verification Suite: [database/tests/001_schema_and_constraint_verification.sql](../database/tests/001_schema_and_constraint_verification.sql)
- Backup/Restore Guide: [database/backups/README.md](../database/backups/README.md)
