# NUST HMS — Approved Database Data Dictionary

**Schema:** `public` | **PostgreSQL/PostGIS:** `postgis/postgis:17-3.5` (PostgreSQL 17 + PostGIS 3.5; local PG 18 + PostGIS also compatible)  
**Authoritative Migrations:** `backend/src/database/migrations/` (8 TypeORM migrations: `1765584000000`–`1766188800000`)  
**Total Domain Tables:** 30 (+ TypeORM `migrations` table + PostGIS `spatial_ref_sys`).  
**Canonical Enums:** [contracts/shared-enums.json](../../contracts/shared-enums.json) (`backend/src/common/constants/enums.ts`).

---

## 1. Auth, Hostels & Students (Migration #1 + #2 User Extensions)

### `hostels`
- **Purpose:** Master hostel catalog.
- **Keys & Indexes:** PK `id`; Unique `name`, `code`; Check `gender_type IN ('MALE', 'FEMALE')`.
- **Write Owner / Permissions:** `SYSTEM_ADMIN` writes; Managers read assigned hostel only.

| Column | Type | Nullable | Default | Key/constraint | Meaning | Sensitive? |
|---|---|---|---|---|---|---|
| `id` | `uuid` | No | `gen_random_uuid()` | PK | Unique hostel identifier | No |
| `name` | `varchar(120)` | No | — | Unique | Hostel display name (e.g., `Zakariya Hostel`) | No |
| `code` | `varchar(20)` | No | — | Unique | Short code (e.g., `ZAK`) | No |
| `gender_type` | `varchar(10)` | No | — | `CHECK` (`Gender`) | `MALE` or `FEMALE` | No |
| `is_active` | `boolean` | No | `true` | — | Active status flag | No |
| `created_at` / `updated_at` / `deleted_at` | `timestamptz` | No/No/Yes | `now()`/`now()`/`NULL` | — | UTC audit & soft-delete timestamps | No |

### `users`
- **Purpose:** Login accounts for `STUDENT` (CMS ID identifier), `HOSTEL_MANAGER` (staff username, `MANAGER`/`CARETAKER`), and `SYSTEM_ADMIN`.
- **Keys & Indexes:** PK `id`; Unique `identifier`; FK `assigned_hostel_id -> hostels(id)`; Index `idx_users_assigned_hostel_id`.
- **Write Owner / Permissions:** Managed by `SYSTEM_ADMIN`; `password_hash` NEVER exposed by API.

| Column | Type | Nullable | Default | Key/constraint | Meaning | Sensitive? |
|---|---|---|---|---|---|---|
| `id` | `uuid` | No | `gen_random_uuid()` | PK | User ID | No |
| `identifier` | `varchar(100)` | No | — | Unique | CMS ID (student) or staff username | No |
| `full_name` | `varchar(150)` | No | — | — | Full name | No |
| `phone` | `varchar(30)` | Yes | `NULL` | Added in Mig #2 | Contact phone as text | Yes (PII) |
| `email` | `varchar(150)` | Yes | `NULL` | Added in Mig #2 | Email address | Yes (PII) |
| `password_hash` | `text` | No | — | — | `bcrypt` cost-12 hash | **Yes (Secret)** |
| `role` | `varchar(30)` | No | — | `CHECK` (`UserRole`) | `STUDENT`, `HOSTEL_MANAGER`, `SYSTEM_ADMIN` | No |
| `staff_title` | `varchar(30)` | Yes | `NULL` | `CHECK` (`StaffTitle`) | `MANAGER`, `CARETAKER`, `ADMIN`, or `NULL` | No |
| `assigned_hostel_id` | `uuid` | Yes | `NULL` | FK `hostels(id)` `SET NULL` | Hostel scope for Manager/Student | No |
| `status` | `varchar(20)` | No | `'ACTIVE'` | `CHECK` (`AccountStatus`) | `ACTIVE`, `INACTIVE`, `SUSPENDED` | No |
| `last_login_at` | `timestamptz` | Yes | `NULL` | — | Last login instant | No |
| `created_at` / `updated_at` / `deleted_at` | `timestamptz` | No/No/Yes | `now()`/`now()`/`NULL` | — | Timestamps & soft delete | No |

### `refresh_tokens`
- **Purpose:** SHA-256 hashed 7-day JWT refresh tokens with rotation family tracking & reuse detection.
- **Write Owner / Permissions:** Auth module only; never exposed via API.

| Column | Type | Nullable | Default | Key/constraint | Meaning | Sensitive? |
|---|---|---|---|---|---|---|
| `id` | `uuid` | No | `gen_random_uuid()` | PK | Token ID | No |
| `user_id` | `uuid` | No | — | FK `users(id)` `CASCADE`, Index | Owner user | No |
| `family_id` | `uuid` | No | — | Index | Rotation family identifier | No |
| `token_hash` | `varchar(64)` | No | — | Unique | SHA-256 hash of refresh cookie | **Yes (Secret)** |
| `expires_at` | `timestamptz` | No | — | — | Token expiry | No |
| `revoked_at` | `timestamptz` | Yes | `NULL` | — | Revocation instant | No |
| `replaced_by_token_id` | `uuid` | Yes | `NULL` | — | Rotated successor token ID | No |
| `created_at` | `timestamptz` | No | `now()` | — | Creation timestamp | No |

### `students`
- **Purpose:** Student profile, academic, contact, guardian, and hostel residency record.
- **API Scope Rules (`Contract 01`):** `STUDENT` (own) and `SYSTEM_ADMIN` receive `FULL`; `HOSTEL_MANAGER` (assigned hostel) receives `OPERATIONAL` (omitting `date_of_birth`, `permanent_address`, `present_address`).

| Column | Type | Nullable | Default | Key/constraint | Meaning | Sensitive? |
|---|---|---|---|---|---|---|
| `id` | `uuid` | No | `gen_random_uuid()` | PK | Student ID | No |
| `user_id` | `uuid` | No | — | FK `users(id)` `RESTRICT`, Unique | Login account | No |
| `hostel_id` | `uuid` | Yes | `NULL` | FK `hostels(id)` `SET NULL`, Index | Assigned hostel | No |
| `cms_id` | `varchar(50)` | No | — | Unique | NUST CMS ID as text | No |
| `photo_url` | `text` | Yes | `NULL` | — | Profile image URL | No |
| `date_of_birth` | `date` | Yes | `NULL` | — | Birth date (omitted in `OPERATIONAL`) | Yes (PII) |
| `gender` | `varchar(10)` | No | — | `CHECK` (`Gender`) | `MALE` or `FEMALE` | No |
| `school` / `department` / `degree` | `varchar(100/120/120)` | No | — | — | Academic info | No |
| `semester` | `smallint` | No | — | `CHECK (1..12)` | Current semester | No |
| `phone` / `email` | `varchar(30/150)` | No | — | — | Contact info | Yes (PII) |
| `permanent_address` / `present_address` | `text` | No | — | — | Addresses (omitted in `OPERATIONAL`) | Yes (Restricted) |
| `guardian_name` / `guardian_contact` / `guardian_relationship` | `varchar(150/30/50)` | No | — | — | Guardian / emergency contact | Yes (PII) |
| `residency_status` | `varchar(30)` | No | `'PENDING_ALLOCATION'` | `CHECK` (`ResidencyStatus`) | `PENDING_ALLOCATION`, `ACTIVE`, `FROZEN`, `CLEARED` | No |
| `joining_date` | `date` | Yes | `NULL` | — | Hostel joining date | No |
| `created_at` / `updated_at` / `deleted_at` | `timestamptz` | No/No/Yes | `now()`/`now()`/`NULL` | — | Timestamps & soft delete | No |

---

## 2. Hostel Structure, Allocations & Audit Logs (Migration #2)

- **`audit_logs`** *(Append-only — no `updated_at`/`deleted_at`; `SYSTEM_ADMIN` read-only)*:
  `id` (`uuid` PK), `actor_user_id` (`uuid` FK `users` `SET NULL`), `actor_role` (`varchar(30)`), `action` (`varchar(100)`), `entity_type` (`varchar(60)`), `entity_id` (`uuid`), `hostel_id` (`uuid` FK `hostels` `SET NULL`), `previous_values` (`jsonb`), `new_values` (`jsonb`), `reason` (`text`), `result` (`varchar(20)` `CHECK ('SUCCESS','FAILURE')`), `created_at` (`timestamptz`).
- **`floors`**: `id`, `hostel_id` (FK `hostels`), `floor_number` (`smallint`), `label` (`varchar(60)`), `is_active`, `created_at`, `updated_at`, `deleted_at`. Unique `(hostel_id, floor_number)`.
- **`rooms`**: `id`, `hostel_id` (FK `hostels`), `floor_id` (FK `floors`), `room_number` (`varchar(30)`), `room_type` (`SINGLE|DOUBLE|TRIPLE|QUAD`), `capacity` (`smallint 1..10`), `status` (`AVAILABLE|OCCUPIED|MAINTENANCE|INACTIVE`), `created_at`, `updated_at`, `deleted_at`. Unique `(hostel_id, room_number)`.
- **`beds`**: `id`, `room_id` (FK `rooms`), `hostel_id` (FK `hostels`), `bed_label` (`varchar(20)`), `status` (`AVAILABLE|OCCUPIED|MAINTENANCE|INACTIVE`), `created_at`, `updated_at`, `deleted_at`. Unique `(room_id, bed_label)`.
- **`room_allocations`**: `id`, `student_id` (FK `students`), `hostel_id` (FK `hostels`), `floor_id` (FK `floors`), `room_id` (FK `rooms`), `bed_id` (FK `beds`), `allocated_by_user_id` (FK `users`), `released_by_user_id` (FK `users`), `allocated_at`, `released_at`, `is_active` (`boolean`), `release_reason` (`varchar(120)`), `remarks`, `created_at`, `updated_at`.
  - Partial unique guards: `uq_room_allocations_active_bed` (`bed_id WHERE is_active = true`), `uq_room_allocations_active_student` (`student_id WHERE is_active = true`).

---

## 3. System Config, PostGIS Geofences & Attendance (Migration #3)

- **`system_settings`**: `id`, `key` (`varchar(100)` Unique — seeds `'attendance_policy'` & `'mess_billing_policy'`), `value` (`jsonb`), `description`, `updated_by_user_id`, `effective_from`, `created_at`, `updated_at`. Written only by `SYSTEM_ADMIN`.
- **`hostel_geofences`**: `id`, `hostel_id` (Unique FK `hostels`), `boundary` (`geometry(Polygon, 4326)` NOT NULL, GiST index `idx_hostel_geofences_boundary_gist`), `is_active`, `updated_by_user_id`, `created_at`, `updated_at`. Written only by `SYSTEM_ADMIN`.
- **`attendance_records`**: `id`, `student_id` (FK `students`), `hostel_id` (FK `hostels`), `attendance_date` (`date`), `status` (`PRESENT_GPS|PRESENT_MANUAL|ABSENT|ON_LEAVE`), `verification_method` (`GPS|MANUAL|SYSTEM`), `submitted_at`, `latitude` (`double precision`), `longitude` (`double precision`), `accuracy_meters` (`double precision`), `verified_by_user_id` (FK `users`), `manual_reason`, `created_at`, `updated_at`. Unique `(student_id, attendance_date)`.
- **`attendance_attempts`**: `id`, `student_id` (FK `students`), `hostel_id` (FK `hostels`), `attendance_date` (`date`), `attempt_number` (`smallint >= 1`), `latitude`, `longitude`, `accuracy_meters`, `outcome` (`PASSED|FAILED_ACCURACY|FAILED_OUTSIDE_GEOFENCE|FAILED_WINDOW_CLOSED|FAILED_NO_GEOFENCE`), `failure_message`, `attempted_at`. Unique `(student_id, attendance_date, attempt_number)`.
- **`attendance_corrections`** *(Append-only)*: `id`, `attendance_record_id` (FK `attendance_records`), `corrected_by_user_id` (FK `users`), `previous_status`, `new_status`, `previous_verification_method`, `new_verification_method`, `reason`, `created_at`.

---

## 4. Leave Management & Extensions (Migration #4)

- **`leave_requests`**: `id`, `reference_code` (Unique), `student_id` (FK `students`), `hostel_id` (FK `hostels`), `departure_at`, `expected_return_at` (`> departure_at`), `actual_return_at` (`>= departure_at`), `destination`, `reason`, `supporting_document_url`, `status` (`PENDING|APPROVED|REJECTED|CANCELLED`), `return_status` (`NOT_APPLICABLE|AWAITING_RETURN|RETURNED`), `decided_by_user_id`, `decided_at`, `manager_remarks`, `cancellation_status` (`NONE|PENDING|APPROVED|REJECTED`), `cancellation_reason`, `cancellation_requested_at`, `cancellation_decided_by_user_id`, `cancellation_decided_at`, `cancellation_decision_remarks`, `return_recorded_by_user_id`, `return_recorded_at`, `return_remarks`, `created_at`, `updated_at`, `deleted_at`.
- **`leave_extensions`**: `id`, `leave_request_id` (FK `leave_requests`), `previous_expected_return_at`, `requested_return_at` (`> previous_expected_return_at`), `reason`, `status` (`PENDING|APPROVED|REJECTED`), `decided_by_user_id`, `decided_at`, `manager_remarks`, `created_at`, `updated_at`. Partial unique guard `uq_leave_extensions_one_pending_per_leave` (`leave_request_id WHERE status = 'PENDING'`).

---

## 5. Mess Billing, Menus & Feedback (Migration #5)

- **`mess_invoices`**: `id`, `challan_number` (Unique), `one_bill_reference` (Unique), `student_id` (FK `students`), `hostel_id` (FK `hostels`), `billing_month` (`varchar(7)` `YYYY-MM`, Unique `(student_id, billing_month)`), `issue_date` (`date`), `due_date` (`date`), `days_in_month` (`28..31`), `monthly_rate_snapshot` (`numeric(12,2)`), `daily_rate_snapshot` (`numeric(12,2)`), `eligible_mess_off_days` (`0..31`), `mess_off_deduction` (`numeric(12,2)`), `refundable_security` (`numeric(12,2)`), `base_mess_amount` (`numeric(12,2)`), `adjustments_total` (`numeric(12,2)`), `late_fine_schedule_snapshot` (`jsonb`), `late_fine_applied` (`numeric(12,2)`), `total_payable` (`numeric(12,2)`), `status` (`UNPAID|PENDING_VERIFICATION|PAID`), `room_number_snapshot`, `has_attendance_discrepancy`, `discrepancy_count`, `generated_by_user_id`, `created_at`, `updated_at`.
- **`mess_invoice_adjustments`** *(Append-only)*: `id`, `invoice_id` (FK `mess_invoices`), `adjusted_by_user_id` (FK `users`), `amount_delta` (`numeric(12,2)`), `previous_total_payable` (`numeric(12,2)`), `new_total_payable` (`numeric(12,2)`), `reason`, `created_at`.
- **`mess_payment_verifications`**: `id`, `invoice_id` (Unique FK `mess_invoices`), `responsible_department` (`ACCOUNTS_DEPARTMENT|MESS_DEPARTMENT|DD_HOSTELS`), `authorized_by_name`, `recorded_by_user_id` (FK `users`), `payment_channel` (`ASKARI_BANK|ONE_BILL|OTHER_BANK`), `bank_transaction_ref`, `amount_verified` (`numeric(12,2)`), `paid_at`, `verified_at`, `remarks`, `created_at`.
- **`mess_menus`**: `id`, `hostel_id` (FK `hostels`), `day_of_week` (`MONDAY..SUNDAY`), `meal_type` (`BREAKFAST|LUNCH|DINNER`), `start_time` (`HH:mm`), `end_time` (`HH:mm`), `items` (`jsonb`), `notes`, `updated_by_user_id`, `created_at`, `updated_at`. Unique `(hostel_id, day_of_week, meal_type)`.
- **`mess_feedback`**: `id`, `student_id` (FK `students`), `hostel_id` (FK `hostels`), `meal_date` (`date`), `meal_type`, `category` (`FOOD_QUALITY|QUANTITY|HYGIENE|MENU_VARIETY`), `rating` (`1..5`), `comment`, `status` (`SUBMITTED|REVIEWED|ADDRESSED`), `reviewed_by_user_id`, `reviewed_at`, `staff_remarks`, `created_at`, `updated_at`.

---

## 6. Maintenance, Visitors & Vehicles (Migration #6)

- **`maintenance_requests`**: `id`, `reference_code` (Unique), `student_id` (FK `students`), `hostel_id` (FK `hostels`), `room_id` (FK `rooms` `SET NULL`), `category` (`ELECTRICAL|PLUMBING|FURNITURE|CLEANING|OTHER`), `priority` (`LOW|MEDIUM|HIGH|URGENT`), `location_description`, `description`, `photo_urls` (`jsonb`), `status` (`PENDING|ASSIGNED|IN_PROGRESS|COMPLETED`), `assigned_to_name`, `assigned_to_contact`, `assigned_by_user_id`, `assigned_at`, `completed_by_user_id`, `completed_at`, `completion_remarks`, `completion_evidence_url`, `student_resolution_confirmed`, `student_confirmed_at`, `student_confirmation_remarks`, `reopen_count` (`>= 0`), `created_at`, `updated_at`, `deleted_at`.
- **`maintenance_status_history`** *(Append-only)*: `id`, `maintenance_request_id` (FK `maintenance_requests`), `changed_by_user_id` (FK `users`), `previous_status`, `new_status`, `remarks`, `created_at`.
- **`visitor_requests`**: `id`, `reference_code` (Unique), `student_id` (FK `students`), `hostel_id` (FK `hostels`), `visitor_name`, `visitor_cnic` *(Sensitive)*, `visitor_phone` *(Sensitive)*, `relationship`, `visit_date` (`date`), `expected_arrival_time` (`HH:mm`), `purpose`, `status` (`PENDING|APPROVED|REJECTED`), `decided_by_user_id`, `decided_at`, `manager_remarks`, `created_at`, `updated_at`, `deleted_at`.
- **`vehicle_registrations`**: `id`, `reference_code` (Unique), `student_id` (FK `students`), `hostel_id` (FK `hostels`), `registration_number`, `vehicle_type` (`CAR|MOTORCYCLE|BICYCLE|OTHER`), `make_model`, `colour`, `ownership_info`, `engine_number`, `chassis_number`, `driving_licence_number`, `parking_reason`, `document_urls` (`jsonb`), `status` (`PENDING|APPROVED|REJECTED`), `decided_by_user_id`, `decided_at`, `manager_remarks`, `created_at`, `updated_at`, `deleted_at`.
  - Partial unique guard: `uq_vehicle_registrations_active_reg` on `UPPER(registration_number) WHERE status IN ('PENDING', 'APPROVED') AND deleted_at IS NULL`.

---

## 7. Complaints, Announcements & Notifications (Migration #7)

- **`complaints`**: `id`, `reference_code` (Unique), `student_id` (FK `students`), `hostel_id` (FK `hostels`), `category` (`MESS_SERVICE|CLEANLINESS|AMENITIES|STAFF_BEHAVIOUR|ADMIN_GRIEVANCE|OTHER`), `is_confidential_against_manager` (`boolean`), `subject`, `description`, `attachment_urls` (`jsonb`), `status` (`SUBMITTED|UNDER_REVIEW|RESOLVED|DISMISSED`), `handled_by_user_id`, `handled_at`, `resolution_remarks`, `created_at`, `updated_at`, `deleted_at`.
  - Confidentiality DB constraint: `chk_complaints_confidential_grievance` (`category <> 'ADMIN_GRIEVANCE' OR is_confidential_against_manager = true`).
- **`announcements`**: `id`, `title`, `body`, `scope` (`UNIVERSITY_WIDE|HOSTEL_SPECIFIC`), `hostel_id` (FK `hostels`), `priority` (`NORMAL|IMPORTANT|URGENT`), `is_active`, `published_at`, `expires_at`, `published_by_user_id` (FK `users`), `created_at`, `updated_at`, `deleted_at`.
  - Scope invariant: `chk_announcements_scope_hostel` (`(scope = 'UNIVERSITY_WIDE' AND hostel_id IS NULL) OR (scope = 'HOSTEL_SPECIFIC' AND hostel_id IS NOT NULL)`).
- **`notifications`**: `id`, `user_id` (FK `users`), `type` (`NotificationType`), `title`, `message`, `reference_type`, `reference_id`, `is_read`, `read_at`, `created_at`.

---

## 8. Semester Freeze & Multi-Stage Final Clearance (Migration #8)

- **`semester_freeze_requests`**: `id`, `reference_code` (Unique), `student_id` (FK `students`), `hostel_id` (FK `hostels`), `leaving_date` (`date`), `expected_rejoin_date` (`date > leaving_date`), `reason`, `supporting_document_url`, `status` (`PENDING_MANAGER_REVIEW|FORWARDED_TO_DD_HOSTELS|APPROVED|REJECTED`), `manager_reviewed_by_user_id`, `manager_reviewed_at`, `manager_remarks`, `final_decided_by_user_id`, `final_decided_at`, `final_authorized_by_name`, `final_remarks`, `created_at`, `updated_at`, `deleted_at`.
  - Partial unique guard: `uq_semester_freeze_one_open_per_student`.
- **`clearance_requests`**: `id`, `reference_code` (Unique), `student_id` (FK `students`), `hostel_id` (FK `hostels`), `planned_checkout_date` (`date`), `reason`, `status` (`CHECKOUT_REQUESTED|HOSTEL_CLEARANCE_PENDING|MESS_CLEARANCE_PENDING|FEE_CLEARANCE_PENDING|FULLY_CLEARED|REJECTED`), `hostel_stage_status`, `room_condition_ok`, `inventory_checked_ok`, `keys_and_card_returned`, `damage_charges_pkr` (`numeric(12,2)`), `hostel_verified_by_user_id`, `hostel_verified_at`, `hostel_remarks`, `mess_stage_status`, `unpaid_mess_dues_snapshot` (`numeric(12,2)`), `mess_authorized_by_name`, `mess_verified_by_user_id`, `mess_verified_at`, `mess_remarks`, `fee_stage_status`, `security_refund_amount_pkr` (`numeric(12,2)`), `fee_authorized_by_name`, `fee_verified_by_user_id`, `fee_verified_at`, `fee_remarks`, `completed_at`, `created_at`, `updated_at`, `deleted_at`.
  - Partial unique guard: `uq_clearance_one_open_per_student`.
