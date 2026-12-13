# Contract 06 — Maintenance, Visitors & Vehicle Registrations

- **Owner:** Person 2 (Backend)
- **Reviewers:** Person 1 (Frontend), Person 3 (Database)
- **Contract Status:** Phase 5A & 5B Approved & Implemented (`maintenance`, `visitors`, `vehicles`)
- **Base URL (local):** `http://localhost:3000/api/v1`
- **Swagger UI (local):** `http://localhost:3000/api/docs`

---

## 1. Canonical Enums

| Enum | Values | Notes |
| --- | --- | --- |
| `MaintenanceCategory` | `ELECTRICAL`, `PLUMBING`, `FURNITURE`, `CLEANING`, `OTHER` | Maintenance request classification |
| `MaintenancePriority` | `LOW`, `MEDIUM`, `HIGH`, `URGENT` | Operational urgency level (default `MEDIUM`) |
| `MaintenanceStatus` | `PENDING`, `ASSIGNED`, `IN_PROGRESS`, `COMPLETED` | Staff workflow state (`reopen` returns `COMPLETED` -> `IN_PROGRESS`) |
| `VisitorRequestStatus` | `PENDING`, `APPROVED`, `REJECTED` | Campus-entry pass approval status |
| `VehicleType` | `CAR`, `MOTORCYCLE`, `BICYCLE`, `OTHER` | Vehicle type |
| `VehicleStatus` | `PENDING`, `APPROVED`, `REJECTED` | Vehicle registration status |
| `AuditAction` (Phase 5 additions) | `MAINTENANCE_ASSIGNED`, `MAINTENANCE_STATUS_UPDATED`, `MAINTENANCE_RESOLUTION_CONFIRMED`, `MAINTENANCE_REOPENED`, `VISITOR_DECIDED`, `VEHICLE_DECIDED` | Appended to existing `AuditAction` enum |

---

## 2. Role-Based Authorization Matrix

### 2.1 Phase 5A — Maintenance Endpoints (Implemented Now)

| Endpoint | `STUDENT` | `HOSTEL_MANAGER` | `SYSTEM_ADMIN` |
| --- | --- | --- | --- |
| `POST /api/v1/maintenance` | Submit own hostel ticket (`201`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/maintenance/me` | Own tickets paginated (`200`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/maintenance` | `403 FORBIDDEN` | Assigned hostel only (`200`); else `403` | All hostels read-only (`200`) |
| `GET /api/v1/maintenance/:id` | Own only (`200`); non-owner/missing -> immediate `403` | Assigned hostel only (`200`); else `403` | Any ticket (`200`) |
| `PATCH /api/v1/maintenance/:id/assign` | `403 FORBIDDEN` | Assigned hostel only (`200`) | `403 FORBIDDEN` |
| `PATCH /api/v1/maintenance/:id/status` | `403 FORBIDDEN` | Assigned hostel only (`200`) | `403 FORBIDDEN` |
| `POST /api/v1/maintenance/:id/confirm-resolution` | Own `COMPLETED` ticket (`200`); else `403`/`409` | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `POST /api/v1/maintenance/:id/reopen` | Own unconfirmed `COMPLETED` ticket (`200`); else `403`/`409` | `403 FORBIDDEN` | `403 FORBIDDEN` |

### 2.2 Phase 5B — Visitors & Vehicle Registrations (Implemented)

| Endpoint | `STUDENT` | `HOSTEL_MANAGER` | `SYSTEM_ADMIN` |
| --- | --- | --- | --- |
| `POST /api/v1/visitors` | Submit campus visitor request (`201`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/visitors/me` | Own requests paginated (`200`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/visitors` | `403 FORBIDDEN` | Assigned hostel only (`200`) | All hostels read-only (`200`) |
| `GET /api/v1/visitors/:id` | Own only (`200`); else `403` | Assigned hostel only (`200`) | Any request (`200`) |
| `PATCH /api/v1/visitors/:id/decision` | `403 FORBIDDEN` | Assigned hostel only (`200`) | `403 FORBIDDEN` |
| `POST /api/v1/vehicles` | Submit vehicle registration (`201`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/vehicles/me` | Own registrations paginated (`200`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/vehicles` | `403 FORBIDDEN` | Assigned hostel only (`200`) | All hostels read-only (`200`) |
| `GET /api/v1/vehicles/:id` | Own only (`200`); else `403` | Assigned hostel only (`200`) | Any registration (`200`) |
| `PATCH /api/v1/vehicles/:id/decision` | `403 FORBIDDEN` | Assigned hostel only (`200`) | `403 FORBIDDEN` |

> Unauthenticated requests return `401 UNAUTHORIZED`.
> **Visitor Scope Rule:** Approved visitor requests strictly confer `entryScope: "NUST_CAMPUS_ONLY"` (university campus entry only, NOT hostel premises).

---

## 3. Canonical Error Codes

| HTTP Status | Code | Trigger |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | DTO, enum, date/time, or UUID v4 validation failure |
| `403` | `FORBIDDEN` | Role not permitted, cross-hostel access, cross-student access, or `roomId` outside student's hostel |
| `404` | `MAINTENANCE_NOT_FOUND` | Maintenance request UUID not found (`HOSTEL_MANAGER` / `SYSTEM_ADMIN`) |
| `404` | `ROOM_NOT_FOUND` | Supplied `roomId` does not exist |
| `404` | `VISITOR_REQUEST_NOT_FOUND` | Visitor request UUID not found (Phase 5B) |
| `404` | `VEHICLE_NOT_FOUND` | Vehicle registration UUID not found (Phase 5B) |
| `409` | `STUDENT_HOSTEL_UNASSIGNED` | Student has no assigned hostel when submitting request |
| `409` | `INVALID_MAINTENANCE_TRANSITION` | Disallowed status transition (e.g., assigning/updating an already `COMPLETED` ticket) |
| `409` | `MAINTENANCE_NOT_COMPLETED` | Student tries to confirm resolution or reopen a non-`COMPLETED` ticket |
| `409` | `MAINTENANCE_ALREADY_CONFIRMED` | Student tries to confirm or reopen an already-confirmed ticket |
| `409` | `VISITOR_REQUEST_NOT_PENDING` | Visitor decision on non-`PENDING` request (Phase 5B) |
| `400` | `VISITOR_DATE_INVALID` | Visit date invalid or in the past in `Asia/Karachi` |
| `409` | `VEHICLE_NOT_PENDING` | Vehicle decision on non-`PENDING` registration |
| `409` | `VEHICLE_REG_NUMBER_CONFLICT` | Active `PENDING`/`APPROVED` registration already exists for same normalized plate |

---

## 4. Endpoint Specifications & Sample Envelopes

### 4.1 Phase 5A — Maintenance Requests

- **`POST /api/v1/maintenance`** (`STUDENT` only):
  - Body: `{ "category": "ELECTRICAL", "priority"?: "HIGH", "roomId"?: "uuid", "locationDescription": "Room 101, Ceiling Fan", "description": "Ceiling fan regulator sparking and noisy", "photoUrls"?: ["https://..."] }`.
  - Auto-fills `roomId` from student's active `room_allocations` if omitted; rejects `roomId` belonging to a different hostel with `403 FORBIDDEN`.
  - Generates unique `MT-<YYYY>-<XXXX>` reference code and writes initial `maintenance_status_history` row (`previousStatus: null`, `newStatus: "PENDING"`).
- **`GET /api/v1/maintenance/me`** (`STUDENT` only): Paginated `{ success, message, data, meta }` filtered optionally by `status`, `category`.
- **`GET /api/v1/maintenance`** (`SYSTEM_ADMIN` / `HOSTEL_MANAGER`): Paginated filters `hostelId`, `status`, `category`, `priority`, `roomId`, `studentId`, `search` (`referenceCode`, `cmsId`, `fullName`, `locationDescription`).
- **`GET /api/v1/maintenance/:id`**: Detailed DTO including chronological `history` array (`MaintenanceStatusHistory`).
- **`PATCH /api/v1/maintenance/:id/assign`** (`HOSTEL_MANAGER` assigned hostel only):
  - Body: `{ "assignedToName": "Ustad Bashir (Electrician)", "assignedToContact"?: "+923001234567", "priority"?: "URGENT", "remarks"?: "..." }`.
  - Transitions `PENDING` -> `ASSIGNED` (or re-assigns while `ASSIGNED`/`IN_PROGRESS`; rejects `COMPLETED` with `409 INVALID_MAINTENANCE_TRANSITION`).
  - Records `maintenance_status_history` + `AuditAction.MAINTENANCE_ASSIGNED`.
- **`PATCH /api/v1/maintenance/:id/status`** (`HOSTEL_MANAGER` assigned hostel only):
  - Body: `{ "status": "IN_PROGRESS" | "COMPLETED", "completionRemarks"?: "...", "completionEvidenceUrl"?: "https://..." }`.
  - Valid transitions: `PENDING`/`ASSIGNED` -> `IN_PROGRESS` or `COMPLETED`; `IN_PROGRESS` -> `COMPLETED` (`COMPLETED` -> any rejected with `409 INVALID_MAINTENANCE_TRANSITION`).
  - Records `maintenance_status_history` + `AuditAction.MAINTENANCE_STATUS_UPDATED`.
- **`POST /api/v1/maintenance/:id/confirm-resolution`** (`STUDENT` own `COMPLETED` unconfirmed ticket only):
  - Body: `{ "remarks"?: "Fan works properly now" }` -> sets `studentResolutionConfirmed = true`, `studentConfirmedAt = now`, records history & `AuditAction.MAINTENANCE_RESOLUTION_CONFIRMED`.
- **`POST /api/v1/maintenance/:id/reopen`** (`STUDENT` own `COMPLETED` unconfirmed ticket only):
  - Body: `{ "reason": "Regulator still sparking after repair" }` (min 3 chars) -> transitions `COMPLETED` -> `IN_PROGRESS`, increments `reopenCount`, clears `completedAt` & `completedByUserId`, records history & `AuditAction.MAINTENANCE_REOPENED`.

#### Sample Maintenance Response (`200 OK` / `201 Created`)
```json
{
  "success": true,
  "message": "Maintenance request retrieved successfully",
  "data": {
    "id": "uuid",
    "referenceCode": "MT-2026-0001",
    "student": {
      "id": "uuid",
      "cmsId": "401001",
      "fullName": "Ali Hamza"
    },
    "hostel": {
      "id": "uuid",
      "name": "Zakariya Hostel",
      "code": "ZAK"
    },
    "room": {
      "id": "uuid",
      "roomNumber": "101"
    },
    "category": "ELECTRICAL",
    "priority": "MEDIUM",
    "locationDescription": "Room 101 - Study Desk Socket",
    "description": "Power socket next to study desk is loose and sparking.",
    "photoUrls": [],
    "status": "PENDING",
    "assignedToName": null,
    "assignedToContact": null,
    "assignedBy": null,
    "assignedAt": null,
    "completedBy": null,
    "completedAt": null,
    "completionRemarks": null,
    "completionEvidenceUrl": null,
    "studentResolutionConfirmed": false,
    "studentConfirmedAt": null,
    "studentConfirmationRemarks": null,
    "reopenCount": 0,
    "history": [
      {
        "id": "uuid",
        "previousStatus": null,
        "newStatus": "PENDING",
        "remarks": "Maintenance request submitted by student",
        "changedBy": {
          "id": "uuid",
          "fullName": "Ali Hamza",
          "identifier": "401001"
        },
        "createdAt": "2026-12-13T16:50:00.000Z"
      }
    ],
    "createdAt": "2026-12-13T16:50:00.000Z",
    "updatedAt": "2026-12-13T16:50:00.000Z"
  }
}
```

#### Sample Error Response (`409 INVALID_MAINTENANCE_TRANSITION`)
```json
{
  "success": false,
  "message": "Cannot modify status of an already completed ticket; student may reopen if unresolved",
  "error": {
    "code": "INVALID_MAINTENANCE_TRANSITION",
    "details": []
  }
}
```

### 4.2 Phase 5B — Visitors & Vehicles (Implemented)
- **Visitors (`NUST_CAMPUS_ONLY`):**
  - `POST /api/v1/visitors` (`STUDENT` only): `{ "visitorName", "visitorCnic", "visitorPhone", "relationship", "visitDate": "YYYY-MM-DD", "expectedArrivalTime": "HH:mm", "purpose" }`. Rejects past `visitDate` in `Asia/Karachi` with `400 VISITOR_DATE_INVALID`. Generates `VS-<YYYY>-<XXXX>`.
  - `GET /api/v1/visitors/me` (`STUDENT` only), `GET /api/v1/visitors` (`SYSTEM_ADMIN`, `HOSTEL_MANAGER`), `GET /api/v1/visitors/:id` (non-owner/missing returns immediate `403 FORBIDDEN` for `STUDENT`).
  - `PATCH /api/v1/visitors/:id/decision` (`HOSTEL_MANAGER` assigned hostel only): `{ "decision": "APPROVED" | "REJECTED", "remarks"?: "..." }` -> records `AuditAction.VISITOR_DECIDED`.
  - Every visitor response explicitly includes `"entryScope": "NUST_CAMPUS_ONLY"`.
- **Vehicles:**
  - `POST /api/v1/vehicles` (`STUDENT` only): `{ "registrationNumber", "vehicleType", "makeModel", "colour", "ownershipInfo", "engineNumber"?, "chassisNumber"?, "drivingLicenceNumber"?, "parkingReason"?, "documentUrls"?: [] }`. Normalizes `registrationNumber` uppercase and enforces global uniqueness across active `PENDING`/`APPROVED` rows (`409 VEHICLE_REG_NUMBER_CONFLICT`). Generates `VH-<YYYY>-<XXXX>`.
  - `GET /api/v1/vehicles/me` (`STUDENT` only), `GET /api/v1/vehicles` (`SYSTEM_ADMIN`, `HOSTEL_MANAGER`), `GET /api/v1/vehicles/:id` (includes `student.roomNumber` from active allocation; immediate `403 FORBIDDEN` for non-owner `STUDENT`).
  - `PATCH /api/v1/vehicles/:id/decision` (`HOSTEL_MANAGER` assigned hostel only): `{ "decision": "APPROVED" | "REJECTED", "remarks"?: "..." }` -> records `AuditAction.VEHICLE_DECIDED`.

---

## 5. PostgreSQL Schema Specification (Migration #6)

- **`maintenance_requests`:** UUID PK, `UNIQUE (reference_code)`, FKs to `students` (`RESTRICT`), `hostels` (`RESTRICT`), `rooms` (`SET NULL`), `users` (`SET NULL`), CHECK constraints on `category`, `priority`, `status`, and `reopen_count >= 0`, indexes `(hostel_id, status)` and `(student_id, created_at)`.
- **`maintenance_status_history`:** Append-only history table (NO `updated_at` / `deleted_at`), UUID PK, FK `maintenance_request_id` (`RESTRICT`), `previous_status`, `new_status`, index `(maintenance_request_id)`.
- **`visitor_requests`:** UUID PK, `UNIQUE (reference_code)`, `visit_date date`, `expected_arrival_time varchar(5)`, CHECK on `status`, indexes `(hostel_id, visit_date)`, `(hostel_id, status)`, `(student_id, created_at)`.
- **`vehicle_registrations`:** UUID PK, `UNIQUE (reference_code)`, CHECK on `vehicle_type` and `status`, partial unique index `uq_vehicle_registrations_active_reg` on `(UPPER(registration_number)) WHERE status IN ('PENDING', 'APPROVED') AND deleted_at IS NULL`, indexes `(hostel_id, status)`, `(student_id, created_at)`.

---

## 6. Provisional Items for Team Review

1. **Maintenance Technician Assignment (`O-12`):** Technicians are recorded by name and contact string (`assignedToName`, `assignedToContact`) on tickets without separate login accounts in MVP.
2. **Campus-Only Visitor Pass Policy (`O-13`):** Approved visitor passes authorize `NUST_CAMPUS_ONLY` entry only; hostel room/block entry remains prohibited.
3. **Hostel Vehicle Registration Policy (`O-14`):** All vehicles remain free-text + optional metadata (`engineNumber`, `chassisNumber`, `drivingLicenceNumber`) reviewed by the assigned `HOSTEL_MANAGER`.
4. **Evidence & Document URLs (`O-18`):** `photoUrls`, `completionEvidenceUrl`, and `documentUrls` accept validated URL/path strings pending dedicated object-storage upload endpoints.
