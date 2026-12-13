# Database Audit & Cross-Team Setup Report (Person 3 -> Person 2 & Person 1)

**Audited Branch:** `feature/backend-clearance-reports` (`fbe74a0`)  
**Audited Migrations:** `backend/src/database/migrations/1765584000000` through `1766188800000` (8 migrations)  
**Audited Entities:** 30 TypeORM entities in `backend/src/**/entities/*.entity.ts`

---

## 1. Audit Summary (Passed)
- **1:1 Table-to-Entity Parity:** All 30 tables created across Migrations #1–#8 match all 30 TypeORM `@Entity()` classes 1:1.
- **Authoritative Migration Safety:** `synchronize: false` is enforced in both `backend/src/app.module.ts` and `backend/src/database/data-source.ts`.
- **Primary Keys, Timestamps & Money:** Consistent `uuid` PKs (`gen_random_uuid()`), `timestamptz` instants, `date` calendar fields, and `numeric(12,2)` money columns across `mess_invoices`, `mess_invoice_adjustments`, `mess_payment_verifications`, and `clearance_requests`.
- **Geospatial Compliance:** `hostel_geofences.boundary` uses `geometry(Polygon, 4326)` with `idx_hostel_geofences_boundary_gist` and `ST_Covers(..., ST_SetSRID(ST_MakePoint(lon, lat), 4326))`. No continuous tracking table exists.
- **Partial Unique Guards Present:**
  - `uq_room_allocations_active_bed` (`WHERE is_active = true`)
  - `uq_room_allocations_active_student` (`WHERE is_active = true`)
  - `uq_leave_extensions_one_pending_per_leave` (`WHERE status = 'PENDING'`)
  - `uq_vehicle_registrations_active_reg` (`WHERE status IN ('PENDING', 'APPROVED') AND deleted_at IS NULL`)
  - `uq_semester_freeze_one_open_per_student`
  - `uq_clearance_one_open_per_student`
- **Confidentiality & Append-Only Design:** `complaints` enforces `chk_complaints_confidential_grievance` (`category <> 'ADMIN_GRIEVANCE' OR is_confidential_against_manager = true`); `audit_logs`, `attendance_corrections`, `mess_invoice_adjustments`, and `maintenance_status_history` omit `updated_at` and `deleted_at`.

---

## 2. Optional Future Hardening Recommendations (For Next Migration #9 Review)
Person 2's 8 migrations were left untouched so all 12 E2E suites continue working without changes. When ready for a final hardening Migration #9 (coordinated across the team), consider adding:
1. **Database-Level Append-Only Triggers:** `BEFORE UPDATE OR DELETE` row-level triggers (`prevent_append_only_mutation()`) on `audit_logs`, `attendance_corrections`, `mess_invoice_adjustments`, and `maintenance_status_history` (row-level triggers still allow `TRUNCATE ... CASCADE` in E2E tests!).
2. **PostGIS Geometry Validity Check:** `ALTER TABLE hostel_geofences ADD CONSTRAINT chk_hostel_geofences_valid CHECK (ST_IsValid(boundary) AND ST_SRID(boundary) = 4326)`.
3. **Non-Negative Money Checks:** `CHECK (total_payable >= 0)` on `mess_invoices` and `CHECK (damage_charges_pkr >= 0 AND unpaid_mess_dues_snapshot >= 0 AND security_refund_amount_pkr >= 0)` on `clearance_requests`.
4. **Cross-Hostel Composite FKs (Optional):** Ensuring `rooms.(floor_id, hostel_id)` and `beds.(room_id, hostel_id)` match at the FK level in addition to service validation.

---

## 3. How Person 2 Runs Everything on His Laptop (Zero Manual Postgres Setup)
1. Copy `.env.example` to `.env` at repo root (or pass `--env-file backend/.env` to Docker Compose) and copy `backend/.env.example` to `backend/.env` (`DB_USERNAME=postgres`, `DB_NAME=nust_hms_dev`, `DB_PORT=5432` — or `5433` if port 5432 is already taken by local Postgres).
2. Start PostgreSQL 17 + PostGIS 3.5 container (auto-creates **both** `nust_hms_dev` and `nust_hms_test` with PostGIS):
   ```bash
   docker compose up -d db
   ```
3. Run TypeORM migrations, synthetic dev seeds, unit tests, and all 12 E2E suites:
   ```bash
   cd backend
   npm ci
   npm run migration:run
   npm run seed:dev
   npm test
   npm run test:e2e
   ```
