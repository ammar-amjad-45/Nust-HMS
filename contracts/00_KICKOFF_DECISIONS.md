# NUST HMS — Kickoff Technical Contract (Approved Baseline — v1.0)

Status: **Approved by Frontend (Person 1), Backend (Person 2) & Database (Person 3)**

## 1. Pinned Software Versions (Resolves O-01)
- Node.js: 24 LTS (v24.24.0 verified on Backend; accepted by Frontend subject to dependency compatibility)
- Frontend: Angular 21 + PrimeNG 21 + Tailwind CSS
- Backend: NestJS 11 + TypeORM 0.3.x
- Database: Docker `postgis/postgis:17-3.5` (PostgreSQL 17 + PostGIS 3.5 via root `docker-compose.yml` for cross-team parity; local PostgreSQL 18 + PostGIS also compatible)

## 2. Backend <-> Frontend API Rules (Locks 04_API_CONTRACT_STANDARD)
- Base Prefix: `/api/v1`
- Swagger Docs URL (local): `/api/docs`
- JSON Field Naming: `camelCase` (Database uses `snake_case`)
- Success Envelope: `{ "success": true, "message": "...", "data": ..., "meta"?: { ... } }`
- Paginated Envelope: `{ "success": true, "message": "...", "data": [...], "meta": { "page", "limit", "totalItems", "totalPages" } }`
- Error Envelope: `{ "success": false, "message": "...", "error": { "code": "...", "details": [...] } }`
- Validation Failure HTTP Status: `400 Bad Request` (`error.code = "VALIDATION_ERROR"`)
- Timestamps & Timezone: Stored in UTC (`timestamptz`), sent as ISO 8601 UTC; nightly attendance window (`10:30 PM–11:30 PM`) evaluated in `Asia/Karachi`; date-only fields use `YYYY-MM-DD`
- Money Format in JSON: Fixed 2-decimal string in PKR (e.g., `"20700.00"`) matching PostgreSQL `numeric(12,2)`

## 3. Backend <-> Database Rules (Locks `DATABASE_CONTRACT_STANDARD.md`)
- Single Migration Authority: TypeORM migrations in `backend/src/database/migrations/` (`synchronize: false` permanently; Person 3 reviews schema/constraints and maintains ERD/data dictionary in `database/`)
- Schema Name: `public`
- Primary Keys: `UUID` (`gen_random_uuid()`)
- Table & Column Names: plural `snake_case` tables (e.g., `users`, `refresh_tokens`, `hostels`, `students`), `snake_case` columns
- Soft Delete Policy: nullable `deleted_at timestamptz` on operational tables; `audit_logs` is strictly append-only (never updated or deleted)
- Geospatial Standard (Phase 3): PostGIS `geometry(Polygon, 4326)`, `ST_Covers` for boundary-inclusive checks; API sends `{ latitude, longitude }`, SQL uses `ST_MakePoint(longitude, latitude)`

## 4. Authentication, Roles & Portal Rules (Resolves O-02, O-04)
- Login Identifier: Single generic API field `identifier` (UI label: `"Username or CMS ID"`)
  - Students authenticate with CMS ID
  - Manager/Caretaker & System Admin authenticate with assigned staff username
  - Backend determines role and returns `portal` destination; no role selector on login page
- Password Hashing: `bcrypt` (cost factor 12)
- JWT Access Token: 15 minutes, kept in memory by Angular, sent in `Authorization: Bearer <token>` header
- Refresh Token: 7 days, stored in `HttpOnly; SameSite=Lax; Path=/api/v1/auth` cookie (`Secure` in HTTPS/prod), hashed (`SHA-256`) in PostgreSQL `refresh_tokens`, rotated on every refresh with reuse detection and revocation on logout
- CSRF Strategy: Protected endpoints use `Authorization: Bearer` (immune to CSRF); cookie-based auth endpoints (`/auth/refresh`, `/auth/logout`) enforce strict CORS (`credentials: true`), `SameSite=Lax`, and required `X-Requested-With: XMLHttpRequest` header
- Password Recovery (O-03): Deferred to later Auth enhancement; Admin-initiated reset supported in MVP

## 5. Confirmed Scope Updates vs. Initial Master Specification
- Girls' Leave / Out-Pass: Parent/guardian consent removed; boys and girls follow identical Hostel Manager approval workflow
- Room Changes / Swaps: Student room-change/swap requests excluded from MVP
- Alternate-Hostel Attendance: Excluded from MVP; GPS attendance checks assigned hostel geofence only (50m accuracy threshold, max 3 attempts, 10:30–11:30 PM PKT)
- Three Login Portals Retained for MVP: `STUDENT`, `HOSTEL_MANAGER` (covers Manager & Caretaker via `staff_title` on individual accounts; supports multiple staff per hostel), `SYSTEM_ADMIN`
- External Department Decisions (Accounts, Mess, DD Hostels): Recorded in MVP by authorized System Admin personnel with explicit `responsible_department`, `decision`, `authorized_by_name`, `recorded_by_user_id`, `decided_at`, and audit trail—never misrepresenting System Admin as the external department; Managers cannot verify payments or approve DD Hostels decisions; architecture kept extensible for dedicated departmental roles later

## 6. First Vertical Slice (Approved)
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/refresh`
- `POST /api/v1/auth/logout`
- `GET /api/v1/students/me`
- `GET /api/v1/students/:id`
