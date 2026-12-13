# Contract 08 — Semester Freeze, Final Clearance & Reports

- **Owner:** Person 2 (Backend)
- **Reviewers:** Person 1 (Frontend), Person 3 (Database)
- **Contract Status:** Phase 6B-1 & 6B-2 Approved & Implemented (`semester-freezes`, `clearance`, `dashboard`, `reports`)
- **Base URL (local):** `http://localhost:3000/api/v1`
- **Swagger UI (local):** `http://localhost:3000/api/docs`

---

## 1. Canonical Enums

| Enum | Values | Notes |
| --- | --- | --- |
| `SemesterFreezeStatus` | `PENDING_MANAGER_REVIEW`, `FORWARDED_TO_DD_HOSTELS`, `APPROVED`, `REJECTED` | 2-step Manager review -> DD Hostels final decision |
| `ClearanceStatus` | `CHECKOUT_REQUESTED`, `HOSTEL_CLEARANCE_PENDING`, `MESS_CLEARANCE_PENDING`, `FEE_CLEARANCE_PENDING`, `FULLY_CLEARED`, `REJECTED` | Multi-stage final checkout workflow |
| `ClearanceStageStatus` | `PENDING`, `CLEARED`, `HOLD` | Per-stage verification state |
| `ResidencyStatus` (Contract 01 sync) | `PENDING_ALLOCATION`, `ACTIVE`, `FROZEN`, `CLEARED` | `APPROVED` semester freeze -> `FROZEN`; `FULLY_CLEARED` -> `CLEARED` |
| `AuditAction` (Phase 6B-1 additions) | `SEMESTER_FREEZE_REVIEWED`, `SEMESTER_FREEZE_DECIDED`, `CLEARANCE_HOSTEL_VERIFIED`, `CLEARANCE_MESS_VERIFIED`, `CLEARANCE_FEE_VERIFIED`, `CLEARANCE_COMPLETED` | Appended to existing `AuditAction` enum |

---

## 2. Role-Based Authorization Matrix

### 2.1 Phase 6B-1 Endpoints (Implemented Now)

#### Semester Freeze (`/api/v1/semester-freezes`)
| Endpoint | `STUDENT` | `HOSTEL_MANAGER` | `SYSTEM_ADMIN` |
| --- | --- | --- | --- |
| `POST /api/v1/semester-freezes` | Submit own freeze request (`201`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/semester-freezes/me` | Own requests paginated (`200`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/semester-freezes` | `403 FORBIDDEN` | Assigned hostel only (`200`) | All hostels (`200`) |
| `GET /api/v1/semester-freezes/:id` | Own only (`200`); else immediate `403` | Assigned hostel only (`200`) | Any request (`200`) |
| `PATCH /api/v1/semester-freezes/:id/manager-review` | `403 FORBIDDEN` | Assigned hostel only (`200`) | `403 FORBIDDEN` |
| `PATCH /api/v1/semester-freezes/:id/final-decision` | `403 FORBIDDEN` | `403 FORBIDDEN` | DD Hostels final decision (`200`) |

#### Multi-Stage Final Clearance (`/api/v1/clearance`)
| Endpoint | `STUDENT` | `HOSTEL_MANAGER` | `SYSTEM_ADMIN` |
| --- | --- | --- | --- |
| `POST /api/v1/clearance` | Submit own clearance (`201`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/clearance/me` | Own requests + live unpaid mess summary (`200`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/clearance` | `403 FORBIDDEN` | Assigned hostel only (`200`) | All hostels (`200`) |
| `GET /api/v1/clearance/:id` | Own only (`200`); else immediate `403` | Assigned hostel only (`200`) | Any request (`200`) |
| `PATCH /api/v1/clearance/:id/hostel-stage` | `403 FORBIDDEN` | Assigned hostel Stage 1 verification (`200`) | `403 FORBIDDEN` |
| `PATCH /api/v1/clearance/:id/mess-stage` | `403 FORBIDDEN` | `403 FORBIDDEN` | Mess Dept Stage 2 verification (`200`) |
| `PATCH /api/v1/clearance/:id/fee-stage` | `403 FORBIDDEN` | `403 FORBIDDEN` | Accounts/Fee Stage 3 verification (`200`) |

### 2.2 Phase 6B-2 Dashboard & Reporting Endpoints (Implemented)
| Endpoint | `STUDENT` | `HOSTEL_MANAGER` | `SYSTEM_ADMIN` |
| --- | --- | --- | --- |
| `GET /api/v1/dashboard/student` | Consolidated student overview (`200`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/dashboard/manager` | `403 FORBIDDEN` | Assigned hostel overview excluding confidential complaints (`200`) | `403 FORBIDDEN` |
| `GET /api/v1/dashboard/admin` | `403 FORBIDDEN` | `403 FORBIDDEN` | University-wide overview + confidential queue (`200`) |
| `GET /api/v1/reports/occupancy` | `403 FORBIDDEN` | Assigned hostel only (`200`); other `?hostelId=` -> `403` | All or filtered hostel (`200`) |
| `GET /api/v1/reports/attendance` | `403 FORBIDDEN` | Assigned hostel only (`200`); other `?hostelId=` -> `403` | All or filtered hostel (`200`) |
| `GET /api/v1/reports/mess-billing` | `403 FORBIDDEN` | Assigned hostel only (`200`); other `?hostelId=` -> `403` | All or filtered hostel (`200`) |
| `GET /api/v1/reports/maintenance` | `403 FORBIDDEN` | Assigned hostel only (`200`); other `?hostelId=` -> `403` | All or filtered hostel (`200`) |

> Unauthenticated requests return `401 UNAUTHORIZED`.

---

## 3. Canonical Error Codes

| HTTP Status | Code | Trigger |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | DTO, enum, date, currency, or UUID v4 validation failure (or `hostel-stage` `CLEARED` without all 3 physical checks `true`) |
| `400` | `FREEZE_DATE_INVALID` | Invalid calendar date or `expectedRejoinDate <= leavingDate` |
| `403` | `FORBIDDEN` | Insufficient role, cross-hostel access, or unowned student access |
| `404` | `FREEZE_NOT_FOUND` | Semester freeze UUID not found (`HOSTEL_MANAGER` / `SYSTEM_ADMIN`) |
| `404` | `CLEARANCE_NOT_FOUND` | Clearance request UUID not found (`HOSTEL_MANAGER` / `SYSTEM_ADMIN`) |
| `409` | `STUDENT_HOSTEL_UNASSIGNED` | Student has no assigned hostel when submitting freeze/clearance |
| `409` | `FREEZE_ALREADY_ACTIVE` | Student already has an open `PENDING_MANAGER_REVIEW` or `FORWARDED_TO_DD_HOSTELS` freeze request |
| `409` | `FREEZE_INVALID_STATE` | Manager review / final decision invoked on incompatible freeze status |
| `409` | `CLEARANCE_ALREADY_ACTIVE` | Student already has an open clearance request |
| `409` | `CLEARANCE_INVALID_STAGE` | Stage endpoint invoked when clearance is not in that stage |
| `409` | `CLEARANCE_UNPAID_MESS_DUES` | Attempting to clear Mess Stage while unpaid/pending `mess_invoices` exist |

---

## 4. Endpoint Specifications & Sample Envelopes

### 4.1 Semester Freeze Workflow
1. `POST /api/v1/semester-freezes`: `{ "leavingDate": "YYYY-MM-DD", "expectedRejoinDate": "YYYY-MM-DD", "reason": "...", "supportingDocumentUrl"?: "..." }` -> `PENDING_MANAGER_REVIEW`, generates `SF-<YYYY>-<XXXX>`.
2. `PATCH /api/v1/semester-freezes/:id/manager-review` (`HOSTEL_MANAGER`): `{ "action": "FORWARD_TO_DD_HOSTELS" | "REJECT", "remarks": "..." }` -> updates status, logs `SEMESTER_FREEZE_REVIEWED`, emits `CLEARANCE` notification.
3. `PATCH /api/v1/semester-freezes/:id/final-decision` (`SYSTEM_ADMIN`): `{ "decision": "APPROVED" | "REJECTED", "authorizedByName": "DD Hostels Signatory", "remarks"?: "..." }` -> if `APPROVED`, updates `student.residencyStatus = "FROZEN"`, logs `SEMESTER_FREEZE_DECIDED` with `responsibleDepartment: "DD_HOSTELS"`, emits `CLEARANCE` notification.

### 4.2 Multi-Stage Clearance Workflow
1. `POST /api/v1/clearance`: `{ "plannedCheckoutDate": "YYYY-MM-DD", "reason": "..." }` -> creates `CL-<YYYY>-<XXXX>` at `HOSTEL_CLEARANCE_PENDING`.
2. `PATCH /api/v1/clearance/:id/hostel-stage` (`HOSTEL_MANAGER`): `{ "decision": "CLEARED" | "HOLD", "roomConditionOk": true, "inventoryCheckedOk": true, "keysAndCardReturned": true, "damageChargesPkr"?: "0.00", "remarks": "..." }` -> `CLEARED` advances to `MESS_CLEARANCE_PENDING`; `HOLD` holds Stage 1.
3. `PATCH /api/v1/clearance/:id/mess-stage` (`SYSTEM_ADMIN`): `{ "decision": "CLEARED" | "HOLD", "authorizedByName": "Mess Accountant", "remarks"?: "..." }` -> computes live unpaid `mess_invoices` snapshot; `CLEARED` blocked with `409 CLEARANCE_UNPAID_MESS_DUES` if any unpaid invoice exists, otherwise advances to `FEE_CLEARANCE_PENDING`.
4. `PATCH /api/v1/clearance/:id/fee-stage` (`SYSTEM_ADMIN`): `{ "decision": "CLEARED" | "HOLD", "authorizedByName": "Fee Section Officer", "securityRefundAmountPkr"?: "10000.00", "remarks"?: "..." }` -> `CLEARED` completes clearance (`FULLY_CLEARED`), releases any active `room_allocations` (`FINAL_CLEARANCE`), sets bed `AVAILABLE` & room `AVAILABLE`, updates `student.residencyStatus = "CLEARED"`, audits `CLEARANCE_FEE_VERIFIED` + `CLEARANCE_COMPLETED`, and emits `CLEARANCE` notification.

---

## 5. PostgreSQL Schema Specification (Migration #8)

- **`semester_freeze_requests`:** UUID PK, `UNIQUE (reference_code)`, `CHECK (expected_rejoin_date > leaving_date)`, partial unique index `uq_semester_freeze_one_open_per_student` on `(student_id) WHERE status IN ('PENDING_MANAGER_REVIEW', 'FORWARDED_TO_DD_HOSTELS') AND deleted_at IS NULL`.
- **`clearance_requests`:** UUID PK, `UNIQUE (reference_code)`, stage status checks (`PENDING`, `CLEARED`, `HOLD`), `numeric(12,2)` snapshots (`damage_charges_pkr`, `unpaid_mess_dues_snapshot`, `security_refund_amount_pkr`), partial unique index `uq_clearance_one_open_per_student` on `(student_id) WHERE status IN ('CHECKOUT_REQUESTED', 'HOSTEL_CLEARANCE_PENDING', 'MESS_CLEARANCE_PENDING', 'FEE_CLEARANCE_PENDING') AND deleted_at IS NULL`.

---

## 6. Provisional Items for Team Review

1. **DD Hostels & External Signatories (`O-17`):** `DD_HOSTELS`, `MESS_DEPARTMENT`, and `ACCOUNTS_DEPARTMENT` approvals are recorded via `SYSTEM_ADMIN` using `authorizedByName` and audit metadata in MVP; upon final `FULLY_CLEARED`, student `residencyStatus` transitions to `ResidencyStatus.CLEARED` (per Contract 01 schema constraint `chk_students_residency_status`).
