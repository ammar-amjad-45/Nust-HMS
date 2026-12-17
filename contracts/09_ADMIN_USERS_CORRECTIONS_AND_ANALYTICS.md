# Contract 09 — Admin Users, Student CRUD & Bulk Import, Profile Corrections, Password Changes & Extended Analytics

- **Owner:** Person 2 (Backend)
- **Reviewers:** Person 1 (Frontend), Person 3 (Database)
- **Contract Status:** Approved & Implemented (Phase 7 / Contract 09)
- **Base URL (local):** `http://localhost:3000/api/v1`
- **Swagger UI (local):** `http://localhost:3000/api/docs`

---

## 1. Canonical Enums

| Enum | Values | Notes |
| --- | --- | --- |
| `ProfileCorrectionCategory` | `ORDINARY`, `SENSITIVE` | Authoritatively derived by backend from `fieldKey` |
| `ProfileCorrectionStatus` | `PENDING`, `APPROVED`, `REJECTED` | Lifecycle for `profile_correction_requests` |
| `AuditAction` (Contract 09 additions) | `PASSWORD_CHANGED`, `STAFF_CREATED`, `STAFF_UPDATED`, `STAFF_STATUS_UPDATED`, `STAFF_PASSWORD_RESET`, `CONFIDENTIAL_ACCESS_UPDATED`, `STUDENT_CREATED`, `STUDENT_UPDATED`, `STUDENT_STATUS_UPDATED`, `STUDENT_BULK_IMPORTED`, `PROFILE_CORRECTION_DECIDED`, `ACADEMIC_SESSION_CONFIG_UPDATED`, `NOTIFICATION_CHANNELS_CONFIG_UPDATED` | Appended to existing `AuditAction` enum |

> **Shared Enums Synchronization Note for Person 3:** Please append `ProfileCorrectionCategory`, `ProfileCorrectionStatus`, and the 13 `AuditAction` values above into `contracts/shared-enums.json` and update `database/erd/` + `database/dictionary/data-dictionary.md` from TypeORM Migration #9.

---

## 2. Profile Correction Field Classification (Backend-Authoritative)

- **`ORDINARY` (`HOSTEL_MANAGER` reviews for assigned hostel; `SYSTEM_ADMIN` fallback if unassigned):**
  - `phone`, `email`, `presentAddress` (alias `homeAddress` accepted & normalized to `presentAddress`), `permanentAddress`, `guardianName`, `guardianContact` (alias `guardianPhone`), `guardianRelationship` (alias `guardianRelation`)
- **`SENSITIVE` (`SYSTEM_ADMIN` only; `HOSTEL_MANAGER` strictly blocked with `403 FORBIDDEN`):**
  - `fullName` (updates `users.full_name`), `dateOfBirth`, `school`, `department`, `degree` (alias `program`), `semester`
- **Immutable (`400 VALIDATION_ERROR` whenever submitted):**
  - `cmsId` — CMS ID cannot be edited via profile correction requests.

---

## 3. Role-Based Authorization Matrix

### 3.1 Auth & Account Settings (`/api/v1/auth`)
| Endpoint | `STUDENT` | `HOSTEL_MANAGER` | `SYSTEM_ADMIN` |
| --- | --- | --- | --- |
| `POST /api/v1/auth/change-password` | Change own password + revoke all refresh tokens (`200`) | Change own password + revoke all refresh tokens (`200`) | Change own password + revoke all refresh tokens (`200`) |

> **Login / Refresh JWT & Session Payload Addition:** `user` object and JWT payload now always include `confidentialComplaintsAuthorized: boolean` (`false` for non-admins and unauthorized admins; `true` for authorized `SYSTEM_ADMIN`).

### 3.2 Confidential Complaint Access Enforcement (`Contract 07` & `08` Alignment)
- `SYSTEM_ADMIN` users with `confidentialComplaintsAuthorized !== true` receive `403 FORBIDDEN` when requesting `confidentialOnly=true`, `category=ADMIN_GRIEVANCE`, any confidential complaint by `:id`, or updating status of a confidential complaint.
- Ordinary list/dashboard/audit/report queries for unauthorized `SYSTEM_ADMIN` and `HOSTEL_MANAGER` automatically exclude confidential grievances and confidential grievance audit events (`confidentialGrievancesOpen = 0` on Admin Dashboard).

### 3.3 Admin Staff & User Management (`/api/v1/users/staff`)
| Endpoint | `STUDENT` | `HOSTEL_MANAGER` | `SYSTEM_ADMIN` |
| --- | --- | --- | --- |
| `GET /api/v1/users/staff` | `403` | `403` | List/search/filter staff accounts (`200`) |
| `POST /api/v1/users/staff` | `403` | `403` | Create staff account + one-time temporary password (`201`) |
| `PATCH /api/v1/users/staff/:id` | `403` | `403` | Update staff name/title/hostel/contact (`200`) |
| `PATCH /api/v1/users/staff/:id/status` | `403` | `403` | Set `ACTIVE`/`INACTIVE`/`SUSPENDED`; revokes tokens if not `ACTIVE`; self blocked `403` (`200`) |
| `PATCH /api/v1/users/staff/:id/confidential-access` | `403` | `403` | Toggle `confidentialComplaintsAuthorized` on another `SYSTEM_ADMIN`; requires caller `confidentialComplaintsAuthorized === true`; self blocked `403` (`200`) |
| `POST /api/v1/users/staff/:id/reset-password` | `403` | `403` | Reset staff password + revoke tokens + audit log; self blocked `403` (`200`) |

### 3.4 Admin Student CRUD, Bulk CSV Import & Manager Student Directory (`/api/v1/students`)
| Endpoint | `STUDENT` | `HOSTEL_MANAGER` | `SYSTEM_ADMIN` |
| --- | --- | --- | --- |
| `GET /api/v1/students` | `403` | Assigned hostel only (`OPERATIONAL` projection; `403` on other `?hostelId=`) (`200`) | All students paginated/filtered (`FULL` projection) (`200`) |
| `POST /api/v1/students` | `403` | `403` | Create `users` + `students` atomically with hostel gender validation (`201`) |
| `PATCH /api/v1/students/:id` | `403` | `403` | Update non-CMS student profile fields (`200`) |
| `PATCH /api/v1/students/:id/status` | `403` | `403` | Update student login account status + revoke tokens if inactive/suspended (`200`) |
| `POST /api/v1/students/bulk-import` | `403` | `403` | Validate & transactionally import structured rows or CSV (`201`) |

### 3.5 Student Profile Correction Requests (`/api/v1/profile-corrections`)
| Endpoint | `STUDENT` | `HOSTEL_MANAGER` | `SYSTEM_ADMIN` |
| --- | --- | --- | --- |
| `POST /api/v1/profile-corrections` | Submit correction (`201`); `cmsId` -> `400 VALIDATION_ERROR` | `403` | `403` |
| `GET /api/v1/profile-corrections/me` | Paginated own correction history (`200`) | `403` | `403` |
| `GET /api/v1/profile-corrections` | `403` | `ORDINARY` requests for assigned hostel only; `fieldCategory=SENSITIVE` or other `hostelId` -> `403` (`200`) | All/filtered requests (`200`) |
| `PATCH /api/v1/profile-corrections/:id/decision` | `403` | `ORDINARY` requests in assigned hostel only (`SENSITIVE` or other hostel -> `403`) (`200`) | `SENSITIVE` requests (plus `ORDINARY` fallback for unassigned students) (`200`) |

### 3.6 Hostel Activity Feed, Extended System Config & Extended Reports
| Endpoint | `STUDENT` | `HOSTEL_MANAGER` | `SYSTEM_ADMIN` |
| --- | --- | --- | --- |
| `GET /api/v1/audit-logs/hostel` | `403` | Assigned hostel audit feed excluding confidential grievances (`200`) | `403` (Admin uses `/audit-logs`) |
| `GET /api/v1/system-config/academic-session` | Read-only (`200`) | Read-only (`200`) | Read-only (`200`) |
| `PATCH /api/v1/system-config/academic-session` | `403` | `403` | Update academic session & delayed clearance days + audit (`200`) |
| `GET /api/v1/system-config/notifications` | `403` | `403` | Read notification channel toggles (`200`) |
| `PATCH /api/v1/system-config/notifications` | `403` | `403` | Update notification channel toggles + audit (`200`) |
| `GET /api/v1/reports/students` | `403` | Assigned hostel only (`200`) | All or `?hostelId=` (`200`) |
| `GET /api/v1/reports/leave` | `403` | Assigned hostel only (`200`) | All or `?hostelId=` (`200`) |
| `GET /api/v1/reports/complaints` | `403` | Assigned hostel non-confidential only (`200`) | All or `?hostelId=` (confidential excluded unless authorized) (`200`) |
| `GET /api/v1/reports/clearance` | `403` | Assigned hostel only (`200`) | All or `?hostelId=` (`200`) |

> Unauthenticated requests return `401 UNAUTHORIZED`.

### 3.7 Alignment Notes on Contract 08 Workflows
- **Semester Freeze (`PATCH /api/v1/semester-freezes/:id/manager-review`):** Hostel Managers can ONLY forward (`action: 'FORWARD_TO_DD_HOSTELS'`). Rejection authority rests exclusively with DD Hostels via `/final-decision` (`REJECT` on manager-review returns `400 VALIDATION_ERROR`).
- **Final Clearance (`PATCH /api/v1/clearance/:id/fee-stage`):** Stage 3 clearance (`decision: 'CLEARED'`) automatically releases any active bed allocation (`FINAL_CLEARANCE`), sets room/bed `AVAILABLE`, updates `student.residencyStatus = 'CLEARED'`, and sets `clearance.status = 'FULLY_CLEARED'`. No separate Manager post-fee finalization call is required.

---

## 4. Canonical Error Codes

| HTTP Status | Code | Trigger |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | DTO/CSV validation failure, immutable `cmsId` edit attempt, invalid `fieldKey` or `fieldValue`, `endDate <= startDate`, invalid `manager-review` action |
| `400` | `SAME_PASSWORD_NOT_ALLOWED` | New password matches current password during `/auth/change-password` |
| `401` | `INVALID_CURRENT_PASSWORD` | Incorrect current password provided to `/auth/change-password` |
| `403` | `FORBIDDEN` | Role mismatch, unassigned hostel, cross-hostel query, unauthorized confidential grievance access, or Manager attempting `SENSITIVE` profile correction |
| `403` | `SELF_MODIFICATION_FORBIDDEN` | Admin attempting to change own status, confidential access flag, or reset own password via `/users/staff/:id/*` |
| `404` | `STAFF_USER_NOT_FOUND` | Staff UUID not found or belongs to a Student account |
| `404` | `STUDENT_PROFILE_NOT_FOUND` | Student UUID not found |
| `404` | `PROFILE_CORRECTION_NOT_FOUND` | Profile correction UUID not found |
| `409` | `STAFF_IDENTIFIER_CONFLICT` | Staff username/identifier already exists |
| `409` | `STUDENT_CMS_CONFLICT` | Student CMS ID already exists |
| `409` | `HOSTEL_GENDER_MISMATCH` | Student gender does not match target hostel `genderType` |
| `409` | `INVALID_ROLE_FOR_CONFIDENTIAL_ACCESS` | Attempting to toggle `confidentialComplaintsAuthorized` on a non-`SYSTEM_ADMIN` account |
| `409` | `PROFILE_CORRECTION_ALREADY_PENDING` | Student already has a `PENDING` correction for the same `fieldKey` |
| `409` | `PROFILE_CORRECTION_NOT_PENDING` | Attempting to decide an already decided correction request |

---

## 5. PostgreSQL Schema Specification (Migration #9)

1. **`users.confidential_complaints_authorized`:**
   - `boolean NOT NULL DEFAULT false`
   - Backfilled to `true` for existing `SYSTEM_ADMIN` rows (`role = 'SYSTEM_ADMIN' AND deleted_at IS NULL`).
2. **`profile_correction_requests`:**
   - UUID PK (`gen_random_uuid()`), `reference_code` (`varchar(30) UNIQUE`), `student_id` (FK `students` `RESTRICT`), `hostel_id` (FK `hostels` `SET NULL`, nullable), `field_key` (`varchar(60)`), `field_label` (`varchar(120)`), `field_category` (`varchar(20)` `CHECK ('ORDINARY', 'SENSITIVE')`), `current_value` (`text`), `requested_value` (`text`), `requested_changes` (`jsonb NOT NULL DEFAULT '{}'`), `reason` (`text`), `attachment_urls` (`jsonb NOT NULL DEFAULT '[]'`), `status` (`varchar(20) NOT NULL DEFAULT 'PENDING'` `CHECK ('PENDING', 'APPROVED', 'REJECTED')`), `reviewed_by_user_id` (FK `users` `SET NULL`), `review_remarks` (`text`), `reviewed_at` (`timestamptz`), `created_at`, `updated_at`, `deleted_at`.
   - Indexes: `(student_id, created_at)`, `(hostel_id, field_category, status)`.
3. **`system_settings` Seeded Policy Keys:**
   - `academic_session_policy`: `{ sessionName, startDate, endDate, delayedClearanceDays }`
   - `notification_channels_policy`: `{ inAppEnabled, emailEnabled, smsEnabled }`
4. **Append-Only Database Hardening on `audit_logs`:**
   - Function `prevent_append_only_mutation()` + `BEFORE UPDATE OR DELETE ON "audit_logs" FOR EACH ROW` trigger blocking row-level updates/deletes (`SQLSTATE 55000`) while preserving `TRUNCATE ... CASCADE` compatibility for automated test cleanups.
