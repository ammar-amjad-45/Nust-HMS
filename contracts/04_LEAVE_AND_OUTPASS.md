# Contract 04 — Student Leave, Out-Pass, Extensions & Mess-Off Integration

- **Owner:** Person 2 (Backend)
- **Reviewers:** Person 1 (Frontend), Person 3 (Database)
- **Contract Status:** Phase 4A-1 & Phase 4A-2 Approved & Implemented (`leaves`)
- **Base URL (local):** `http://localhost:3000/api/v1`
- **Swagger UI (local):** `http://localhost:3000/api/docs`

---

## 1. Canonical Enums

| Enum | Values | Notes |
| --- | --- | --- |
| `LeaveStatus` | `PENDING`, `APPROVED`, `REJECTED`, `CANCELLED` | Overall lifecycle state of a leave request |
| `LeaveReturnStatus` | `NOT_APPLICABLE`, `AWAITING_RETURN`, `RETURNED` | Return tracking applies only to `APPROVED` leaves |
| `LeaveCancellationStatus` | `NONE`, `PENDING`, `APPROVED`, `REJECTED` | Two-tier cancellation workflow for pre-departure approved leaves |
| `LeaveExtensionStatus` | `PENDING`, `APPROVED`, `REJECTED` | Lifecycle of an extension request on an active leave |
| `AuditAction` (Phase 4A additions) | `LEAVE_APPROVED`, `LEAVE_REJECTED`, `LEAVE_CANCELLED`, `LEAVE_CANCELLATION_DECIDED`, `LEAVE_EXTENSION_DECIDED`, `LEAVE_RETURN_RECORDED` | Appended to existing `AuditAction` enum |

---

## 2. Confirmed Business Rules

1. **Unified Approval Workflow:**
   - Boys' and girls' hostels follow the identical Hostel Manager approval workflow (no parent/guardian consent step is required).
2. **Overlap Prevention:**
   - Overlapping `PENDING` or `APPROVED` (non-cancelled, non-rejected) leaves for the same student are rejected with `409 LEAVE_DATE_OVERLAP`.
3. **Two-Tier Cancellation:**
   - **`PENDING` leave:** Student cancels immediately (`status: CANCELLED`, `cancellationStatus: NONE`, `returnStatus: NOT_APPLICABLE`).
   - **`APPROVED` leave before `departureAt`:** Student submits a cancellation request (`cancellationStatus: PENDING`, `cancellationReason`). Hostel Manager either approves (`status: CANCELLED`, `cancellationStatus: APPROVED`, `returnStatus: NOT_APPLICABLE`) or rejects (`cancellationStatus: REJECTED`, leave remains `APPROVED`).
   - **`APPROVED` leave at or after `departureAt` (or already `RETURNED`):** Cannot be cancelled (`409 LEAVE_ALREADY_DEPARTED`); student must use Manager-recorded early return (`POST /leaves/:id/return`).
4. **Leave Extensions:**
   - Student may request an extension on an `APPROVED`, `AWAITING_RETURN` leave when `requestedReturnAt > expectedReturnAt` and no other `PENDING` extension exists (`uq_leave_extensions_one_pending_per_leave`).
   - Hostel Manager approves (updates `leave_requests.expected_return_at = requestedReturnAt` and recalculates eligible mess-off days) or rejects (preserves original `expectedReturnAt`).
5. **Official Actual / Early Return & Overdue Detection:**
   - Only `HOSTEL_MANAGER` (in the student's assigned hostel) records `actualReturnAt` (`>= departureAt`), setting `returnStatus: RETURNED` and recalculating eligible mess-off days using `actualReturnAt`.
   - Overdue flag is derived dynamically: `isOverdue = (status === 'APPROVED' && returnStatus === 'AWAITING_RETURN' && now > expectedReturnAt)`.
6. **Automatic Mess-Off Day Calculation (Shared with Phase 4B Mess & Billing):**
   - Evaluates timestamps in `Asia/Karachi` calendar dates (`YYYY-MM-DD`).
   - Counts **only complete calendar days strictly between `departureDate` and `effectiveReturnDate`** (`actualReturnAt ?? expectedReturnAt`), excluding both departure and return dates.
     - Example: `2026-12-15` -> `2026-12-20` yields `['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']` (4 days).
     - Same-day or next-day return (`2026-12-15` -> `2026-12-16`) yields `[]` (0 days).
   - Splits eligible dates across calendar months (`YYYY-MM`) and applies the **12-day cumulative monthly mess-off cap**.
7. **Attendance Discrepancy Review:**
   - If an `APPROVED` leave has `PRESENT_GPS` or `PRESENT_MANUAL` attendance records on any eligible mess-off date, responses surface `attendanceDiscrepancyDates` and `hasAttendanceDiscrepancy: true` for Manager review—automatic financial/disciplinary penalties are NEVER applied.

---

## 3. Role-Based Authorization Matrix (Phase 4A-2 Endpoints)

| Endpoint | `STUDENT` | `HOSTEL_MANAGER` (Assigned Hostel Only) | `SYSTEM_ADMIN` |
| --- | --- | --- | --- |
| `POST /api/v1/leaves` | Submit own leave (`201`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/leaves/me` | Own leaves paginated (`200`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/leaves` | `403 FORBIDDEN` | Assigned hostel leaves (`200`); other hostel -> `403` | All hostels read-only (`200`) |
| `GET /api/v1/leaves/:id` | Own leave only (`200`); any other `:id` -> immediate `403` | Assigned hostel leaves only (`200`); other -> `403` | Any leave (`200`) |
| `POST /api/v1/leaves/:id/cancel` | Own leave cancel / request (`200`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `POST /api/v1/leaves/:id/extensions` | Own active leave extension (`201`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `PATCH /api/v1/leaves/:id/decision` | `403 FORBIDDEN` | Approve/reject `PENDING` leave (`200`) | `403 FORBIDDEN` |
| `PATCH /api/v1/leaves/:id/cancellation-decision` | `403 FORBIDDEN` | Approve/reject `PENDING` cancellation (`200`) | `403 FORBIDDEN` |
| `PATCH /api/v1/leaves/:id/extensions/:extensionId/decision` | `403 FORBIDDEN` | Approve/reject `PENDING` extension (`200`) | `403 FORBIDDEN` |
| `POST /api/v1/leaves/:id/return` | `403 FORBIDDEN` | Record actual/early return (`200`) | `403 FORBIDDEN` |

> Unauthenticated requests to all endpoints above return `401 UNAUTHORIZED`.

---

## 4. Canonical Error Codes

| HTTP Status | Code | Trigger |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | DTO or UUID validation failure |
| `400` | `LEAVE_DATE_INVALID` | `expectedReturnAt <= departureAt` |
| `400` | `LEAVE_EXTENSION_DATE_INVALID` | `requestedReturnAt <= expectedReturnAt` |
| `400` | `LEAVE_RETURN_DATE_INVALID` | `actualReturnAt < departureAt` |
| `403` | `FORBIDDEN` | Insufficient role, non-owner student access, or cross-hostel manager access |
| `404` | `LEAVE_NOT_FOUND` | Leave UUID not found |
| `404` | `LEAVE_EXTENSION_NOT_FOUND` | Extension UUID not found on target leave |
| `409` | `STUDENT_HOSTEL_UNASSIGNED` | Student has no assigned hostel when submitting a leave |
| `409` | `LEAVE_DATE_OVERLAP` | Requested range overlaps an active `PENDING` or `APPROVED` leave |
| `409` | `LEAVE_NOT_PENDING` | Manager attempts decision on non-`PENDING` leave |
| `409` | `LEAVE_NOT_APPROVED` | Action requires `status === APPROVED` |
| `409` | `LEAVE_ALREADY_DEPARTED` | Student attempts cancellation at/after `departureAt` |
| `409` | `LEAVE_ALREADY_RETURNED` | Leave already marked `RETURNED` |
| `409` | `LEAVE_CANCELLATION_NOT_PENDING` | Manager attempts cancellation decision when none is pending |
| `409` | `LEAVE_CANCELLATION_ALREADY_PENDING` | Student already submitted a cancellation request |
| `409` | `LEAVE_EXTENSION_ALREADY_PENDING` | Leave already has a `PENDING` extension request |
| `409` | `LEAVE_EXTENSION_NOT_PENDING` | Extension already decided |

---

## 5. Endpoint Specifications & Sample Envelopes

### 5.1 `POST /api/v1/leaves` (`STUDENT` only)
- **Request Body:**
```json
{
  "departureAt": "2026-12-15T10:00:00+05:00",
  "expectedReturnAt": "2026-12-20T18:00:00+05:00",
  "destination": "Lahore",
  "reason": "Family wedding ceremony",
  "supportingDocumentUrl": null
}
```
- **Response (`201 Created`):**
```json
{
  "success": true,
  "message": "Leave request submitted successfully",
  "data": {
    "id": "uuid",
    "referenceCode": "LV-2026-0001",
    "student": {
      "id": "uuid",
      "cmsId": "401001",
      "fullName": "Ahmed Raza"
    },
    "hostel": {
      "id": "uuid",
      "name": "Zakariya Hostel",
      "code": "ZAK"
    },
    "departureAt": "2026-12-15T05:00:00.000Z",
    "expectedReturnAt": "2026-12-20T13:00:00.000Z",
    "actualReturnAt": null,
    "destination": "Lahore",
    "reason": "Family wedding ceremony",
    "supportingDocumentUrl": null,
    "status": "PENDING",
    "returnStatus": "NOT_APPLICABLE",
    "cancellationStatus": "NONE",
    "isOverdue": false,
    "decidedBy": null,
    "decidedAt": null,
    "managerRemarks": null,
    "cancellationStatus": "NONE",
    "cancellationReason": null,
    "cancellationRequestedAt": null,
    "cancellationDecidedBy": null,
    "cancellationDecidedAt": null,
    "cancellationDecisionRemarks": null,
    "returnRecordedBy": null,
    "returnRecordedAt": null,
    "returnRemarks": null,
    "messOffSummary": {
      "eligibleDates": [
        "2026-12-16",
        "2026-12-17",
        "2026-12-18",
        "2026-12-19"
      ],
      "rawDays": 4,
      "monthlyBreakdown": [
        {
          "month": "2026-12",
          "rawDays": 4,
          "previouslyUsedDays": 0,
          "cappedEligibleDays": 4,
          "remainingMonthlyAllowance": 8
        }
      ],
      "totalCappedEligibleDays": 4
    },
    "hasAttendanceDiscrepancy": false,
    "attendanceDiscrepancyDates": [],
    "extensions": [],
    "createdAt": "2026-12-13T16:00:00.000Z",
    "updatedAt": "2026-12-13T16:00:00.000Z"
  }
}
```

### 5.2 List & Filter Query Contracts
- **`GET /api/v1/leaves/me`:** `?page=1&limit=20&status=APPROVED` -> paginated envelope `{ success: true, message, data, meta }`.
- **`GET /api/v1/leaves`:** `?page=1&limit=20&hostelId=uuid&studentId=uuid&status=APPROVED&returnStatus=AWAITING_RETURN&overdueOnly=true&hasDiscrepancyOnly=true&fromDate=2026-12-01&toDate=2026-12-31&search=401001`.

### 5.3 Action Endpoints
- `POST /api/v1/leaves/:id/cancel`: `{ "reason": "Travel plans cancelled" }`
- `POST /api/v1/leaves/:id/extensions`: `{ "requestedReturnAt": "2026-12-22T18:00:00+05:00", "reason": "Train delayed" }`
- `PATCH /api/v1/leaves/:id/decision`: `{ "decision": "APPROVED", "remarks": "Approved for 4 mess-off days" }` (`APPROVED` | `REJECTED`)
- `PATCH /api/v1/leaves/:id/cancellation-decision`: `{ "decision": "APPROVED", "remarks": "Approved" }` (`APPROVED` | `REJECTED`)
- `PATCH /api/v1/leaves/:id/extensions/:extensionId/decision`: `{ "decision": "APPROVED", "remarks": "Extended by 2 days" }` (`APPROVED` | `REJECTED`)
- `POST /api/v1/leaves/:id/return`: `{ "actualReturnAt": "2026-12-18T14:00:00+05:00", "remarks": "Returned early in person" }`

### 5.4 Error Envelope Example (`409 Conflict`)
```json
{
  "success": false,
  "message": "Leave dates overlap with an existing pending or approved leave request",
  "error": {
    "code": "LEAVE_DATE_OVERLAP",
    "details": []
  }
}
```

---

## 6. PostgreSQL Schema Specification (Migration #4)

### 6.1 `leave_requests`
- **Columns:** `id` (`uuid` PK), `reference_code` (`varchar(30)` UNIQUE), `student_id` (`uuid` FK `students` `RESTRICT`), `hostel_id` (`uuid` FK `hostels` `RESTRICT`), `departure_at` (`timestamptz`), `expected_return_at` (`timestamptz`), `actual_return_at` (`timestamptz` NULL), `destination` (`varchar(200)`), `reason` (`text`), `supporting_document_url` (`text` NULL), `status` (`varchar(20)`), `return_status` (`varchar(20)`), `decided_by_user_id` (`uuid` NULL FK `users` `SET NULL`), `decided_at` (`timestamptz` NULL), `manager_remarks` (`text` NULL), `cancellation_status` (`varchar(20)`), `cancellation_reason` (`text` NULL), `cancellation_requested_at` (`timestamptz` NULL), `cancellation_decided_by_user_id` (`uuid` NULL FK `users` `SET NULL`), `cancellation_decided_at` (`timestamptz` NULL), `cancellation_decision_remarks` (`text` NULL), `return_recorded_by_user_id` (`uuid` NULL FK `users` `SET NULL`), `return_recorded_at` (`timestamptz` NULL), `return_remarks` (`text` NULL), `created_at`, `updated_at`, `deleted_at`.
- **Constraints & Indexes:**
  - `CHECK (expected_return_at > departure_at)`
  - `CHECK (actual_return_at IS NULL OR actual_return_at >= departure_at)`
  - Enum CHECKs for `status`, `return_status`, `cancellation_status`
  - Indexes: `(student_id, status)`, `(hostel_id, status, return_status)`, `(hostel_id, expected_return_at)`.

### 6.2 `leave_extensions`
- **Columns:** `id` (`uuid` PK), `leave_request_id` (`uuid` FK `leave_requests` `RESTRICT`), `previous_expected_return_at` (`timestamptz`), `requested_return_at` (`timestamptz`), `reason` (`text`), `status` (`varchar(20)`), `decided_by_user_id` (`uuid` NULL FK `users` `SET NULL`), `decided_at` (`timestamptz` NULL), `manager_remarks` (`text` NULL), `created_at`, `updated_at`.
- **Constraints & Indexes:**
  - `CHECK (requested_return_at > previous_expected_return_at)`
  - `CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED'))`
  - Index `(leave_request_id, status)`
  - Partial unique index `uq_leave_extensions_one_pending_per_leave` on `(leave_request_id) WHERE status = 'PENDING'`.

---

## 7. Provisional Items for Team Review

1. **Supporting Document File Storage (`O-18`):** `supporting_document_url` accepts an optional URL/reference string in Phase 4A; binary file upload/multipart storage will be added in the shared media-storage milestone.
2. **Phase 4B Mess Billing Linkage:** Monthly billing calculations in Phase 4B will invoke the shared `mess-off-calculator.util` over `APPROVED` leaves (using `actualReturnAt ?? expectedReturnAt`) and enforce the 12-day cumulative monthly rebate cap.
