# Contract 05 — Mess Billing, Menu & Meal Feedback

- **Owner:** Person 2 (Backend)
- **Reviewers:** Person 1 (Frontend), Person 3 (Database)
- **Contract Status:** Phase 4B-1 Approved & Implemented (`mess` config, menu & feedback); Phase 4B-2 Planned (`invoices`, `adjustments`, `payment verification`, `challan-pdf`)
- **Base URL (local):** `http://localhost:3000/api/v1`
- **Swagger UI (local):** `http://localhost:3000/api/docs`

---

## 1. Canonical Enums & Monetary Format

- **Monetary Standard:** Every monetary field in JSON is formatted as a fixed 2-decimal PKR string (e.g., `"20700.00"`) backed by PostgreSQL `numeric(12,2)`.

| Enum | Values | Notes |
| --- | --- | --- |
| `InvoiceStatus` | `UNPAID`, `PENDING_VERIFICATION`, `PAID` | Monthly mess invoice payment status |
| `LateFineMode` | `REPLACEMENT`, `CUMULATIVE` | Whether higher late-fine stages replace or add to prior stages |
| `PaymentChannel` | `ASKARI_BANK`, `ONE_BILL`, `OTHER_BANK` | Verified payment channel |
| `ResponsibleDepartment` | `ACCOUNTS_DEPARTMENT`, `MESS_DEPARTMENT`, `DD_HOSTELS` | Explicit external department accountability per Kickoff Decisions |
| `DayOfWeek` | `MONDAY`, `TUESDAY`, `WEDNESDAY`, `THURSDAY`, `FRIDAY`, `SATURDAY`, `SUNDAY` | Weekly mess menu day key |
| `MealType` | `BREAKFAST`, `LUNCH`, `DINNER` | Ordered meal slots per day |
| `MessFeedbackCategory` | `FOOD_QUALITY`, `QUANTITY`, `HYGIENE`, `MENU_VARIETY` | Student meal feedback classification |
| `MessFeedbackStatus` | `SUBMITTED`, `REVIEWED`, `ADDRESSED` | Staff feedback triage workflow |
| `AuditAction` (Phase 4B additions) | `MESS_BILLING_CONFIG_UPDATED`, `MESS_INVOICE_GENERATED`, `MESS_INVOICE_ADJUSTED`, `MESS_PAYMENT_VERIFIED`, `MESS_MENU_UPDATED`, `MESS_FEEDBACK_UPDATED` | Appended to existing `AuditAction` enum |

---

## 2. Role-Based Authorization Matrix

### 2.1 Phase 4B-1 Endpoints (Implemented Now)

| Endpoint | `STUDENT` | `HOSTEL_MANAGER` | `SYSTEM_ADMIN` |
| --- | --- | --- | --- |
| `GET /api/v1/mess/config` | Allowed (`200`) | Allowed (`200`) | Allowed (`200`) |
| `PATCH /api/v1/mess/config` | `403 FORBIDDEN` | `403 FORBIDDEN` | Allowed (`200`) |
| `GET /api/v1/mess/menu` | Own assigned hostel only (`200`); else `403` | Assigned hostel only (`200`); else `403` | Specific `hostelId` (`200`) |
| `PUT /api/v1/mess/menu/:hostelId/:dayOfWeek/:mealType` | `403 FORBIDDEN` | Assigned hostel only (`200`); else `403` | Any hostel (`200`) |
| `POST /api/v1/mess/feedback` | Submit own meal feedback (`201`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/mess/feedback/me` | Own feedback paginated (`200`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/mess/feedback` | `403 FORBIDDEN` | Assigned hostel only (`200`); else `403` | All hostels (`200`) |
| `PATCH /api/v1/mess/feedback/:id/status` | `403 FORBIDDEN` | Assigned hostel only (`200`); else `403` | Any hostel (`200`) |

### 2.2 Phase 4B-2 Endpoints (Planned Next)

| Endpoint | `STUDENT` | `HOSTEL_MANAGER` | `SYSTEM_ADMIN` |
| --- | --- | --- | --- |
| `POST /api/v1/mess/invoices/generate` | `403 FORBIDDEN` | `403 FORBIDDEN` | Generate monthly invoices (`201`/`200`) |
| `GET /api/v1/mess/invoices/me` | Own overview + history (`200`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/mess/invoices` | `403 FORBIDDEN` | Assigned hostel read-only (`200`) | All hostels (`200`) |
| `GET /api/v1/mess/invoices/:id` | Own only (`200`); other -> immediate `403` | Assigned hostel only (`200`) | Any invoice (`200`) |
| `GET /api/v1/mess/invoices/:id/challan-pdf` | Own only (`200` PDF) | Assigned hostel only (`200` PDF) | Any invoice (`200` PDF) |
| `POST /api/v1/mess/invoices/:id/adjustments` | `403 FORBIDDEN` | `403 FORBIDDEN` | Auditable adjustment (`201`) |
| `POST /api/v1/mess/invoices/:id/mark-pending-verification` | Own unpaid invoice (`200`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `POST /api/v1/mess/invoices/:id/verify-payment` | `403 FORBIDDEN` | `403 FORBIDDEN` | Full payment verification (`200`) |

> Unauthenticated requests return `401 UNAUTHORIZED`.

---

## 3. Canonical Error Codes

| HTTP Status | Code | Trigger |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | DTO, enum, date, time range, or UUID validation failure |
| `400` | `INVALID_MESS_BILLING_CONFIG` | Non-ascending `lateFineStages` or invalid rate/stage rules |
| `403` | `FORBIDDEN` | Insufficient role or cross-hostel access attempt |
| `404` | `NOT_FOUND` | Missing hostel or feedback UUID |
| `404` | `MESS_INVOICE_NOT_FOUND` | Missing invoice UUID (or unowned/cross-hostel returns `403 FORBIDDEN`) |
| `409` | `STUDENT_HOSTEL_UNASSIGNED` | Student has no assigned hostel when accessing menu or submitting feedback |
| `409` | `INVOICE_ALREADY_PAID` | Attempted adjustment, pending submission, or re-verification on a `PAID` invoice |
| `409` | `INVALID_INVOICE_ADJUSTMENT` | Zero delta or adjustment would reduce invoice balance below `0.00` |
| `409` | `PARTIAL_OR_MISMATCHED_PAYMENT` | Payment verification amount does not match exact full payable total as of `paidAt` |

---

## 4. Endpoint Specifications & Sample Envelopes

### 4.1 `GET /api/v1/mess/config` & `PATCH /api/v1/mess/config`
- **`GET /api/v1/mess/config` Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Mess billing configuration retrieved successfully",
  "data": {
    "monthlyRatePkr": "20700.00",
    "referenceDaysPerMonth": 31,
    "maxMessOffDaysPerMonth": 12,
    "defaultDueDayOfMonth": 10,
    "lateFineMode": "REPLACEMENT",
    "lateFineStages": [
      { "stage": 1, "daysAfterDueDate": 1, "percentage": 5 },
      { "stage": 2, "daysAfterDueDate": 10, "percentage": 10 },
      { "stage": 3, "daysAfterDueDate": 20, "percentage": 15 }
    ],
    "effectiveFrom": "2026-12-01T00:00:00.000Z",
    "updatedAt": "2026-12-13T16:00:00.000Z"
  }
}
```
- **`PATCH /api/v1/mess/config` (`SYSTEM_ADMIN` only):**
  - Partial update body (`monthlyRatePkr`, `referenceDaysPerMonth`, `maxMessOffDaysPerMonth`, `defaultDueDayOfMonth`, `lateFineMode`, `lateFineStages`, `effectiveFrom`, `reason`).
  - Records `AuditAction.MESS_BILLING_CONFIG_UPDATED` with `previousValues`, `newValues`, and `reason`; never mutates already-issued invoices.

### 4.2 `GET /api/v1/mess/menu` & `PUT /api/v1/mess/menu/:hostelId/:dayOfWeek/:mealType`
- **`GET /api/v1/mess/menu` Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Mess menu retrieved successfully",
  "data": {
    "hostel": {
      "id": "uuid",
      "name": "Zakariya Hostel",
      "code": "ZAK"
    },
    "todayDayOfWeek": "SUNDAY",
    "todayMenu": [
      {
        "id": "uuid",
        "dayOfWeek": "SUNDAY",
        "mealType": "BREAKFAST",
        "startTime": "07:30",
        "endTime": "09:30",
        "items": ["Halwa Puri", "Chana Masala", "Tea"],
        "notes": null,
        "updatedAt": "2026-12-13T16:00:00.000Z"
      }
    ],
    "weeklyMenu": {
      "MONDAY": [],
      "TUESDAY": [],
      "WEDNESDAY": [],
      "THURSDAY": [],
      "FRIDAY": [],
      "SATURDAY": [],
      "SUNDAY": []
    }
  }
}
```
- **`PUT /api/v1/mess/menu/:hostelId/:dayOfWeek/:mealType` Request Body:**
  `{ "startTime": "07:30", "endTime": "09:30", "items": ["Paratha", "Omelette", "Tea"], "notes": "Optional note" }` -> upserts menu row and logs `MESS_MENU_UPDATED`.

### 4.3 Mess Feedback Endpoints
- **`POST /api/v1/mess/feedback` (`STUDENT` only):**
  `{ "mealDate": "2026-12-13", "mealType": "DINNER", "category": "FOOD_QUALITY", "rating": 4, "comment": "Fresh and warm rotis" }`
- **`GET /api/v1/mess/feedback/me` (`STUDENT` only):** Paginated `{ success, message, data, meta }` filtered optionally by `status`.
- **`GET /api/v1/mess/feedback` (`SYSTEM_ADMIN` / `HOSTEL_MANAGER`):** Paginated filters: `hostelId`, `mealType`, `category`, `status`, `fromDate`, `toDate`, `minRating`, `maxRating`.
- **`PATCH /api/v1/mess/feedback/:id/status` (`SYSTEM_ADMIN` / `HOSTEL_MANAGER`):** `{ "status": "REVIEWED" | "ADDRESSED", "staffRemarks": "..." }` -> updates status and logs `MESS_FEEDBACK_UPDATED`.

### 4.4 Invoice & Payment Endpoints (Phase 4B-2)
- **`POST /api/v1/mess/invoices/generate`** (`SYSTEM_ADMIN` only):
  - Request: `{ "billingMonth": "2026-12", "hostelId"?: "uuid", "issueDate"?: "YYYY-MM-DD", "dueDate"?: "YYYY-MM-DD", "refundableSecurity"?: "0.00" }`.
  - Idempotent per `(studentId, billingMonth)`, links `APPROVED` leaves (`getEligibleMessOffDates`) capped at `maxMessOffDaysPerMonth`, computes non-punitive `discrepancyCount`, freezes `lateFineScheduleSnapshot`, and returns `{ billingMonth, hostelId, generatedCount, skippedCount, invoices }`.
- **`GET /api/v1/mess/invoices/me`** (`STUDENT` only):
  - Returns `{ success: true, message, data: { overview: { totalInvoices, unpaidCount, pendingVerificationCount, paidCount, outstandingTotalPkr, nextDueDate }, invoices }, meta }`.
- **`GET /api/v1/mess/invoices`** (`SYSTEM_ADMIN` all hostels; `HOSTEL_MANAGER` assigned hostel only) & **`GET /api/v1/mess/invoices/:id`** (`STUDENT` own only; `HOSTEL_MANAGER` assigned hostel only; `SYSTEM_ADMIN` any).
- **`GET /api/v1/mess/invoices/:id/challan-pdf`**: Streams landscape A4 3-copy PDF (`BANK COPY`, `OFFICE COPY`, `STUDENT COPY`) with `Content-Type: application/pdf`.
- **`POST /api/v1/mess/invoices/:id/adjustments`** (`SYSTEM_ADMIN` only): `{ "amountDelta": "-1500.00", "reason": "..." }` -> append-only `mess_invoice_adjustments` + audit log `MESS_INVOICE_ADJUSTED`.
- **`POST /api/v1/mess/invoices/:id/mark-pending-verification`** (`STUDENT` own unpaid invoice): `{ "paymentChannel"?: "ONE_BILL", "submittedReference"?: "...", "paidAt"?: "ISO", "remarks"?: "..." }`.
- **`POST /api/v1/mess/invoices/:id/verify-payment`** (`SYSTEM_ADMIN` recording `ACCOUNTS_DEPARTMENT` verification; `HOSTEL_MANAGER` -> `403`): `{ "authorizedByName": "...", "paymentChannel": "ASKARI_BANK", "bankTransactionRef": "...", "amountVerified": "17940.00", "paidAt": "ISO", "remarks"?: "..." }`.

---

## 5. PostgreSQL Schema Specification (Migration #5)

- **`system_settings` seed:** `key = 'mess_billing_policy'`.
- **`mess_invoices`:** `UNIQUE (student_id, billing_month)`, `UNIQUE (challan_number)`, `UNIQUE (one_bill_reference)`, snapshots of rate, mess-off deduction, late-fine schedule, discrepancy flags, and `numeric(12,2)` money columns.
- **`mess_invoice_adjustments`:** Append-only ledger (`amount_delta`, `previous_total_payable`, `new_total_payable`, `reason`).
- **`mess_payment_verifications`:** Append-only verification record (`UNIQUE (invoice_id)`, `responsible_department`, `authorized_by_name`, `recorded_by_user_id`, `payment_channel`, `bank_transaction_ref`, `amount_verified`).
- **`mess_menus`:** `UNIQUE (hostel_id, day_of_week, meal_type)`, `items jsonb`.
- **`mess_feedback`:** `CHECK (rating BETWEEN 1 AND 5)`, indexes `(hostel_id, meal_date)`, `(student_id, created_at)`.

---

## 6. Provisional Items for Team Review

1. **Late-Fine Calculation & Daily Rate Rounding (`O-10`):** Default policy uses `monthlyRatePkr = "20700.00"`, `referenceDaysPerMonth = 31`, `lateFineMode = "REPLACEMENT"` with stages `+1d -> 5%`, `+10d -> 10%`, `+20d -> 15%` (`CUMULATIVE` mode also configurable by Admin); daily rate rounding (`round(monthlyRate / daysInMonth, 2)` vs `referenceDaysPerMonth`) is locked into `daily_rate_snapshot` at invoice issuance.
2. **Admin-Only Invoice Adjustments (`O-11`):** Only `SYSTEM_ADMIN` can issue auditable `mess_invoice_adjustments` in MVP; Hostel Managers have read-only visibility over their hostel's invoices and cannot modify balances or verify payments.
3. **Menu Maintenance Permissions:** Both `HOSTEL_MANAGER` (assigned hostel only) and `SYSTEM_ADMIN` (any hostel) may update `mess_menus`, with all edits audited (`MESS_MENU_UPDATED`).
