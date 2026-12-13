# Contract 02 — Hostels, Rooms, Allocations & Append-Only Audit Logs

- **Owner:** Person 2 (Backend)
- **Reviewers:** Person 1 (Frontend), Person 3 (Database)
- **Contract Status:** Approved Baseline for Phase 3B (Backend Schema & Audit Implemented in 3B-1; Endpoints Implemented in 3B-2)
- **Base URL (local):** `http://localhost:3000/api/v1`
- **Swagger UI (local):** `http://localhost:3000/api/docs`

---

## 1. Canonical Enums

| Enum | Values | Notes |
| --- | --- | --- |
| `RoomType` | `SINGLE`, `DOUBLE`, `TRIPLE`, `QUAD` | Physical room classification |
| `RoomStatus` | `AVAILABLE`, `OCCUPIED`, `MAINTENANCE`, `INACTIVE` | Derived/operational status of room |
| `BedStatus` | `AVAILABLE`, `OCCUPIED`, `MAINTENANCE`, `INACTIVE` | Individual bed availability |
| `AuditResult` | `SUCCESS`, `FAILURE` | Outcome recorded on `audit_logs` |
| `AuditAction` | `HOSTEL_CREATED`, `HOSTEL_UPDATED`, `FLOOR_CREATED`, `FLOOR_UPDATED`, `ROOM_CREATED`, `ROOM_UPDATED`, `BED_CREATED`, `BED_UPDATED`, `STUDENT_HOSTEL_ASSIGNED`, `ROOM_BED_ALLOCATED`, `ROOM_BED_RELEASED` | Canonical audit event identifiers |

---

## 2. Role-Based Authorization Matrix

| Endpoint | `STUDENT` | `HOSTEL_MANAGER` (Manager/Caretaker) | `SYSTEM_ADMIN` |
| --- | --- | --- | --- |
| `GET /api/v1/hostels` | `403 FORBIDDEN` | Assigned hostel only (`200`) | All hostels (`200`) |
| `POST /api/v1/hostels` | `403 FORBIDDEN` | `403 FORBIDDEN` | Allowed (`201`) |
| `PATCH /api/v1/hostels/:hostelId` | `403 FORBIDDEN` | `403 FORBIDDEN` | Allowed (`200`) |
| `GET /api/v1/hostels/:hostelId/structure` | `403 FORBIDDEN` | Assigned hostel only (`200`) | Any hostel (`200`) |
| `POST /api/v1/hostels/:hostelId/assign-student` | `403 FORBIDDEN` | `403 FORBIDDEN` | Allowed (`200`) |
| `GET /api/v1/hostels/:hostelId/pending-allocations` | `403 FORBIDDEN` | Assigned hostel only (`200`) | Any hostel (`200`) |
| `POST /api/v1/hostels/:hostelId/floors` | `403 FORBIDDEN` | `403 FORBIDDEN` | Allowed (`201`) |
| `PATCH /api/v1/floors/:floorId` | `403 FORBIDDEN` | `403 FORBIDDEN` | Allowed (`200`) |
| `POST /api/v1/floors/:floorId/rooms` | `403 FORBIDDEN` | `403 FORBIDDEN` | Allowed (`201`) |
| `PATCH /api/v1/rooms/:roomId` | `403 FORBIDDEN` | `403 FORBIDDEN` | Allowed (`200`) |
| `POST /api/v1/rooms/:roomId/beds` | `403 FORBIDDEN` | `403 FORBIDDEN` | Allowed (`201`) |
| `PATCH /api/v1/beds/:bedId` | `403 FORBIDDEN` | `403 FORBIDDEN` | Allowed (`200`) |
| `GET /api/v1/allocations` | `403 FORBIDDEN` | Assigned hostel only (`200`) | All hostels (`200`) |
| `POST /api/v1/allocations` | `403 FORBIDDEN` | Assigned hostel students/beds only (`201`) | `403 FORBIDDEN` |
| `POST /api/v1/allocations/:id/release` | `403 FORBIDDEN` | Assigned hostel allocations only (`200`) | `403 FORBIDDEN` |
| `GET /api/v1/students/me/room` | Own active room + manager contacts (`200`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/audit-logs` | `403 FORBIDDEN` | `403 FORBIDDEN` | Paginated logs (`200`) |

> **Unauthenticated requests** to all endpoints above return `401 UNAUTHORIZED`.

---

## 3. API Envelopes & Error Codes

### 3.1 Standard Envelopes (`camelCase`)
- **Success Envelope:**
  ```json
  {
    "success": true,
    "message": "Request successful",
    "data": {}
  }
  ```
- **Paginated Envelope:**
  ```json
  {
    "success": true,
    "message": "Audit logs retrieved successfully",
    "data": [],
    "meta": {
      "page": 1,
      "limit": 20,
      "totalItems": 42,
      "totalPages": 3
    }
  }
  ```
- **Error Envelope:**
  ```json
  {
    "success": false,
    "message": "Human-readable explanation",
    "error": {
      "code": "ERROR_CODE",
      "details": []
    }
  }
  ```

### 3.2 Canonical Error Codes

| HTTP Status | Code | Trigger |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | DTO/UUID validation failure |
| `401` | `UNAUTHORIZED` | Missing, invalid, or expired Bearer token |
| `403` | `FORBIDDEN` | Role lacks permission or staff attempts cross-hostel action |
| `404` | `NOT_FOUND` / `ALLOCATION_NOT_FOUND` / `STUDENT_PROFILE_NOT_FOUND` | Missing hostel, floor, room, bed, student, or allocation |
| `409` | `HOSTEL_CODE_CONFLICT` | Duplicate hostel `code` or `name` |
| `409` | `FLOOR_NUMBER_CONFLICT` | Duplicate `(hostel_id, floor_number)` |
| `409` | `ROOM_NUMBER_CONFLICT` | Duplicate `(hostel_id, room_number)` |
| `409` | `BED_LABEL_CONFLICT` | Duplicate `(room_id, bed_label)` |
| `409` | `BED_NOT_AVAILABLE` | Target bed, room, or floor is `MAINTENANCE` or `INACTIVE` |
| `409` | `BED_ALREADY_OCCUPIED` | Active allocation already exists on target `bed_id`, or manual update attempted on occupied bed |
| `409` | `STUDENT_ALREADY_ALLOCATED` | Target student already holds an active allocation |
| `409` | `ROOM_AT_CAPACITY` | Room already has `>= capacity` beds |
| `409` | `ROOM_CAPACITY_CONFLICT` | Attempted to shrink room capacity below existing bed count |
| `409` | `ROOM_STATUS_CONFLICT` | Attempted to mark an occupied room as `MAINTENANCE` or `INACTIVE` |
| `409` | `ALLOCATION_ALREADY_RELEASED` | Attempted to release an allocation that is already inactive |

---

## 4. Endpoint Contracts

### 4.1 `GET /api/v1/audit-logs` (Implemented in Phase 3B-1)
- **Auth:** `Authorization: Bearer <accessToken>` (`SYSTEM_ADMIN` only)
- **Query Params:**
  - `page` (integer >= 1, default `1`)
  - `limit` (integer `1..100`, default `20`)
  - `actorUserId` (UUID v4, optional)
  - `actorRole` (`UserRole`, optional)
  - `hostelId` (UUID v4, optional)
  - `action` (string, max 100, optional)
  - `entityType` (string, max 60, optional)
  - `fromDate` (ISO 8601 date/datetime string, optional)
  - `toDate` (ISO 8601 date/datetime string, optional)
- **Response (`200 OK`):**
  ```json
  {
    "success": true,
    "message": "Audit logs retrieved successfully",
    "data": [
      {
        "id": "uuid",
        "actorUserId": "uuid",
        "actorName": "Zakariya Hostel Manager",
        "actorIdentifier": "mgr.zakariya",
        "actorRole": "HOSTEL_MANAGER",
        "action": "ROOM_BED_ALLOCATED",
        "entityType": "room_allocations",
        "entityId": "uuid",
        "hostelId": "uuid",
        "hostelName": "Zakariya Hostel",
        "previousValues": null,
        "newValues": {
          "studentId": "uuid",
          "roomId": "uuid",
          "bedId": "uuid"
        },
        "reason": "Initial semester room assignment",
        "result": "SUCCESS",
        "createdAt": "2026-12-13T13:00:00.000Z"
      }
    ],
    "meta": {
      "page": 1,
      "limit": 20,
      "totalItems": 1,
      "totalPages": 1
    }
  }
  ```

### 4.2 Hostels, Floors, Rooms, Beds, Allocations & `My Room` (Phase 3B-2)
- `POST /api/v1/hostels/:hostelId/assign-student`:
  - **Request:** `{ "studentId": "uuid", "joiningDate"?: "YYYY-MM-DD", "reason"?: "string" }`
- `POST /api/v1/allocations`:
  - **Request:** `{ "studentId": "uuid", "bedId": "uuid", "remarks"?: "string" }`
  - **Response (`201 Created`):** `{ "id", "studentId", "hostelId", "floorId", "roomId", "bedId", "allocatedByUserId", "allocatedAt", "isActive": true, "remarks" }`
- `POST /api/v1/allocations/:id/release`:
  - **Request:** `{ "releaseReason": "string", "remarks"?: "string" }`
  - **Response (`200 OK`):** `{ "id", "isActive": false, "releasedAt", "releasedByUserId", "releaseReason", "remarks" }`
- `GET /api/v1/students/me/room`:
  - **Response (`200 OK`):** returns `{ residencyStatus, hostel, currentAllocation, managerContacts, allocationHistory }` (`currentAllocation` is `null` when `PENDING_ALLOCATION`).

---

## 5. PostgreSQL Schema Specification (Migration #2)

### 5.1 Additive `users` Columns
- `phone varchar(30) NULL`
- `email varchar(150) NULL`

### 5.2 `audit_logs` (Strictly Append-Only)
| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `uuid` | PK, `DEFAULT gen_random_uuid()` |
| `actor_user_id` | `uuid` | `NULL`, FK -> `users(id) ON DELETE SET NULL` |
| `actor_role` | `varchar(30)` | `NULL` |
| `action` | `varchar(100)` | `NOT NULL` |
| `entity_type` | `varchar(60)` | `NOT NULL` |
| `entity_id` | `uuid` | `NULL` |
| `hostel_id` | `uuid` | `NULL`, FK -> `hostels(id) ON DELETE SET NULL` |
| `previous_values` | `jsonb` | `NULL` |
| `new_values` | `jsonb` | `NULL` |
| `reason` | `text` | `NULL` |
| `result` | `varchar(20)` | `NOT NULL DEFAULT 'SUCCESS'`, `CHECK (result IN ('SUCCESS', 'FAILURE'))` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

- **Indexes:** `(created_at DESC)`, `(actor_user_id)`, `(hostel_id)`, `(action)`, `(entity_type, entity_id)`.
- **Immutability Rule:** No `updated_at` or `deleted_at` columns; application layer never updates or deletes rows.

### 5.3 `floors`
| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `uuid` | PK, `DEFAULT gen_random_uuid()` |
| `hostel_id` | `uuid` | `NOT NULL`, FK -> `hostels(id) ON DELETE RESTRICT` |
| `floor_number` | `smallint` | `NOT NULL` |
| `label` | `varchar(60)` | `NOT NULL` |
| `is_active` | `boolean` | `NOT NULL DEFAULT true` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `deleted_at` | `timestamptz` | `NULL` |

- **Constraints & Indexes:** `UNIQUE (hostel_id, floor_number)`, index on `(hostel_id)`.

### 5.4 `rooms`
| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `uuid` | PK, `DEFAULT gen_random_uuid()` |
| `hostel_id` | `uuid` | `NOT NULL`, FK -> `hostels(id) ON DELETE RESTRICT` |
| `floor_id` | `uuid` | `NOT NULL`, FK -> `floors(id) ON DELETE RESTRICT` |
| `room_number` | `varchar(30)` | `NOT NULL` |
| `room_type` | `varchar(30)` | `NOT NULL`, `CHECK (room_type IN ('SINGLE', 'DOUBLE', 'TRIPLE', 'QUAD'))` |
| `capacity` | `smallint` | `NOT NULL`, `CHECK (capacity BETWEEN 1 AND 10)` |
| `status` | `varchar(20)` | `NOT NULL DEFAULT 'AVAILABLE'`, `CHECK (status IN ('AVAILABLE', 'OCCUPIED', 'MAINTENANCE', 'INACTIVE'))` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `deleted_at` | `timestamptz` | `NULL` |

- **Constraints & Indexes:** `UNIQUE (hostel_id, room_number)`, indexes on `(hostel_id)`, `(floor_id)`.

### 5.5 `beds`
| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `uuid` | PK, `DEFAULT gen_random_uuid()` |
| `room_id` | `uuid` | `NOT NULL`, FK -> `rooms(id) ON DELETE RESTRICT` |
| `hostel_id` | `uuid` | `NOT NULL`, FK -> `hostels(id) ON DELETE RESTRICT` |
| `bed_label` | `varchar(20)` | `NOT NULL` |
| `status` | `varchar(20)` | `NOT NULL DEFAULT 'AVAILABLE'`, `CHECK (status IN ('AVAILABLE', 'OCCUPIED', 'MAINTENANCE', 'INACTIVE'))` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `deleted_at` | `timestamptz` | `NULL` |

- **Constraints & Indexes:** `UNIQUE (room_id, bed_label)`, indexes on `(room_id)`, `(hostel_id)`.

### 5.6 `room_allocations`
| Column | Type | Constraints |
| --- | --- | --- |
| `id` | `uuid` | PK, `DEFAULT gen_random_uuid()` |
| `student_id` | `uuid` | `NOT NULL`, FK -> `students(id) ON DELETE RESTRICT` |
| `hostel_id` | `uuid` | `NOT NULL`, FK -> `hostels(id) ON DELETE RESTRICT` |
| `floor_id` | `uuid` | `NOT NULL`, FK -> `floors(id) ON DELETE RESTRICT` |
| `room_id` | `uuid` | `NOT NULL`, FK -> `rooms(id) ON DELETE RESTRICT` |
| `bed_id` | `uuid` | `NOT NULL`, FK -> `beds(id) ON DELETE RESTRICT` |
| `allocated_by_user_id` | `uuid` | `NOT NULL`, FK -> `users(id) ON DELETE RESTRICT` |
| `released_by_user_id` | `uuid` | `NULL`, FK -> `users(id) ON DELETE SET NULL` |
| `allocated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `released_at` | `timestamptz` | `NULL` |
| `is_active` | `boolean` | `NOT NULL DEFAULT true` |
| `release_reason` | `varchar(120)` | `NULL` |
| `remarks` | `text` | `NULL` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

- **Indexes & Partial Unique Guards:**
  - Indexes on `(student_id)`, `(hostel_id)`, `(room_id)`, `(bed_id)`.
  - `uq_room_allocations_active_bed`: `UNIQUE (bed_id) WHERE is_active = true`
  - `uq_room_allocations_active_student`: `UNIQUE (student_id) WHERE is_active = true`

---

## 6. Provisional Items for Team Review

1. **Hostel Transfer Semantics (`POST /api/v1/hostels/:hostelId/assign-student`):**
   When a `SYSTEM_ADMIN` reassigns a student from one hostel to another, any active `room_allocations` record in the prior hostel is automatically closed (`is_active = false`, `released_at = now()`, `release_reason = 'HOSTEL_TRANSFER'`), the vacated bed/room occupancy is recalculated, `users.assigned_hostel_id` and `students.hostel_id` are updated to the new hostel, and `students.residency_status` is set to `PENDING_ALLOCATION` until a Hostel Manager in the new hostel allocates a bed.
