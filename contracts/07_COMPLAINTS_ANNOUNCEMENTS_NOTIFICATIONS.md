# Contract 07 — Complaints, Announcements & Notifications

- **Owner:** Person 2 (Backend)
- **Reviewers:** Person 1 (Frontend), Person 3 (Database)
- **Contract Status:** Phase 6A Approved & Implemented (`complaints`, `announcements`, `notifications`)
- **Base URL (local):** `http://localhost:3000/api/v1`
- **Swagger UI (local):** `http://localhost:3000/api/docs`

---

## 1. Canonical Enums

| Enum | Values | Notes |
| --- | --- | --- |
| `ComplaintCategory` | `MESS_SERVICE`, `CLEANLINESS`, `AMENITIES`, `STAFF_BEHAVIOUR`, `ADMIN_GRIEVANCE`, `OTHER` | `ADMIN_GRIEVANCE` automatically triggers `isConfidentialAgainstManager = true` |
| `ComplaintStatus` | `SUBMITTED`, `UNDER_REVIEW`, `RESOLVED`, `DISMISSED` | Complaint handling workflow |
| `AnnouncementScope` | `UNIVERSITY_WIDE`, `HOSTEL_SPECIFIC` | Notice visibility scope |
| `AnnouncementPriority` | `NORMAL`, `IMPORTANT`, `URGENT` | Notice priority |
| `NotificationType` | `ATTENDANCE`, `LEAVE`, `MESS_BILLING`, `MAINTENANCE`, `VISITOR`, `VEHICLE`, `COMPLAINT`, `ANNOUNCEMENT`, `CLEARANCE`, `SYSTEM` | In-app notification category |
| `AuditAction` (Phase 6A additions) | `COMPLAINT_UPDATED`, `ANNOUNCEMENT_PUBLISHED`, `ANNOUNCEMENT_UPDATED`, `ANNOUNCEMENT_ARCHIVED` | Appended to existing `AuditAction` enum |

---

## 2. Role-Based Authorization Matrix & Confidentiality Rules

### 2.1 Confidential Grievance Isolation (`ADMIN_GRIEVANCE` / `isConfidentialAgainstManager = true`)
- Submitting a complaint with `category: "ADMIN_GRIEVANCE"` automatically enforces `isConfidentialAgainstManager = true` (stored and guarded by DB check constraint).
- **`HOSTEL_MANAGER` (Managers & Caretakers):**
  - MUST NEVER see confidential complaints in `GET /api/v1/complaints` lists or pagination counts (`is_confidential_against_manager = false` always enforced).
  - Querying `confidentialOnly=true` or `category=ADMIN_GRIEVANCE` as `HOSTEL_MANAGER` immediately returns `403 FORBIDDEN`.
  - Calling `GET /api/v1/complaints/:id` or `PATCH /api/v1/complaints/:id/status` on a confidential complaint returns `403 FORBIDDEN` without leaking details.
- **`SYSTEM_ADMIN` & Submitting `STUDENT`:** Only the submitting student (own record) and `SYSTEM_ADMIN` can view confidential complaints; only `SYSTEM_ADMIN` can handle/resolve them.

### 2.2 Complaints Matrix

| Endpoint | `STUDENT` | `HOSTEL_MANAGER` | `SYSTEM_ADMIN` |
| --- | --- | --- | --- |
| `POST /api/v1/complaints` | Submit own complaint (`201`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/complaints/me` | Own complaints paginated (`200`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/complaints` | `403 FORBIDDEN` | Assigned hostel, non-confidential only (`200`) | All hostels including confidential (`200`) |
| `GET /api/v1/complaints/:id` | Own only (`200`); else immediate `403` | Non-confidential in assigned hostel only (`200`); confidential/other -> `403` | Any complaint (`200`) |
| `PATCH /api/v1/complaints/:id/status` | `403 FORBIDDEN` | Non-confidential in assigned hostel only (`200`); confidential/other -> `403` | Any complaint (`200`) |

### 2.3 Announcements Matrix

| Endpoint | `STUDENT` | `HOSTEL_MANAGER` | `SYSTEM_ADMIN` |
| --- | --- | --- | --- |
| `POST /api/v1/announcements` | `403 FORBIDDEN` | `HOSTEL_SPECIFIC` for assigned hostel only (`201`); else `403` | `UNIVERSITY_WIDE` or `HOSTEL_SPECIFIC` (`201`) |
| `GET /api/v1/announcements` | Active, non-expired (`UNIVERSITY_WIDE` or own hostel) (`200`) | `UNIVERSITY_WIDE` + assigned hostel (`200`) | All scopes/hostels (`200`) |
| `PATCH /api/v1/announcements/:id` | `403 FORBIDDEN` | Assigned hostel `HOSTEL_SPECIFIC` only (`200`) | Any announcement (`200`) |

### 2.4 Notifications Matrix (All Authenticated Roles)

| Endpoint | Access |
| --- | --- |
| `GET /api/v1/notifications/me` | Own notifications paginated (`200`), optional `unreadOnly` |
| `GET /api/v1/notifications/me/unread-count` | Own `{ unreadCount }` (`200`) |
| `PATCH /api/v1/notifications/:id/read` | Own notification -> `200`; another user's notification -> `403 FORBIDDEN` |
| `PATCH /api/v1/notifications/read-all` | Marks all own unread notifications as read (`200`) |

> Unauthenticated requests return `401 UNAUTHORIZED`.

---

## 3. Canonical Error Codes

| HTTP Status | Code | Trigger |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | DTO, enum, timestamp, or UUID v4 validation failure |
| `400` | `INVALID_ANNOUNCEMENT_SCOPE` | `hostelId` supplied with `UNIVERSITY_WIDE`, or missing `hostelId` on Admin `HOSTEL_SPECIFIC` |
| `403` | `FORBIDDEN` | Role not permitted, cross-hostel access, cross-user access, or `HOSTEL_MANAGER` confidential complaint access |
| `404` | `COMPLAINT_NOT_FOUND` | Complaint UUID not found (`HOSTEL_MANAGER` / `SYSTEM_ADMIN`) |
| `404` | `ANNOUNCEMENT_NOT_FOUND` | Announcement UUID not found (`HOSTEL_MANAGER` / `SYSTEM_ADMIN`) |
| `404` | `NOTIFICATION_NOT_FOUND` | Notification UUID does not exist |
| `404` | `NOT_FOUND` | Referenced `hostelId` does not exist when publishing/updating announcement |
| `409` | `STUDENT_HOSTEL_UNASSIGNED` | Student has no assigned hostel when submitting a complaint |

---

## 4. Endpoint Specifications & Sample Envelopes

### 4.1 Complaints
- **`POST /api/v1/complaints`**:
  - Body: `{ "category": "ADMIN_GRIEVANCE", "subject": "...", "description": "...", "attachmentUrls"?: ["https://..."] }`.
  - Sets `isConfidentialAgainstManager = (category === "ADMIN_GRIEVANCE")` and generates `CM-<YYYY>-<XXXX>`.
- **`PATCH /api/v1/complaints/:id/status`**:
  - Body: `{ "status": "UNDER_REVIEW" | "RESOLVED" | "DISMISSED", "resolutionRemarks": "..." }`.
  - Updates `status`, `handledByUserId`, `handledAt`, `resolutionRemarks`, records `AuditAction.COMPLAINT_UPDATED`, and emits an in-app `COMPLAINT` notification to `complaint.student.userId` in the same transaction.

#### Sample Confidential Complaint Response (`201 Created`)
```json
{
  "success": true,
  "message": "Complaint submitted successfully",
  "data": {
    "id": "uuid",
    "referenceCode": "CM-2026-0002",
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
    "category": "ADMIN_GRIEVANCE",
    "isConfidentialAgainstManager": true,
    "subject": "Escalated Hostel Administration Matter",
    "description": "Confidential escalation for System Admin review only.",
    "attachmentUrls": [],
    "status": "SUBMITTED",
    "handledBy": null,
    "handledAt": null,
    "resolutionRemarks": null,
    "createdAt": "2026-12-13T17:15:00.000Z",
    "updatedAt": "2026-12-13T17:15:00.000Z"
  }
}
```

### 4.2 Announcements
- **`POST /api/v1/announcements`**:
  - Body: `{ "title": "...", "body": "...", "scope": "UNIVERSITY_WIDE" | "HOSTEL_SPECIFIC", "hostelId"?: "uuid", "priority"?: "NORMAL" | "IMPORTANT" | "URGENT", "expiresAt"?: "ISO" }`.
  - `HOSTEL_MANAGER` requires `scope = "HOSTEL_SPECIFIC"` and auto-uses `assignedHostelId` if `hostelId` matches or is omitted (`403 FORBIDDEN` for `UNIVERSITY_WIDE` or another `hostelId`).
- **`GET /api/v1/announcements`**:
  - Returns paginated `{ success, message, data, meta }`. For `STUDENT`, filters `is_active = true AND (expires_at IS NULL OR expires_at > now())` and `(scope = 'UNIVERSITY_WIDE' OR hostel_id = student.hostelId)`.
- **`PATCH /api/v1/announcements/:id`**:
  - Partial update (`title`, `body`, `priority`, `isActive`, `expiresAt`). Audits `ANNOUNCEMENT_ARCHIVED` when `isActive` transitions to `false`, otherwise `ANNOUNCEMENT_UPDATED`.

### 4.3 Notifications
- **`GET /api/v1/notifications/me`**: Returns `{ success, message, data: { unreadCount, notifications }, meta }` ordered `createdAt DESC`.
- **`GET /api/v1/notifications/me/unread-count`**: Returns `{ success, message, data: { unreadCount } }`.
- **`PATCH /api/v1/notifications/:id/read`**: Marks single owned notification as read (`isRead: true`, `readAt`).
- **`PATCH /api/v1/notifications/read-all`**: Marks all unread owned notifications as read (`{ updatedCount }`).

---

## 5. PostgreSQL Schema Specification (Migration #7)

- **`complaints`:** UUID PK, `UNIQUE (reference_code)`, FKs to `students` (`RESTRICT`), `hostels` (`RESTRICT`), `users` (`SET NULL`), CHECK constraints on `category`, `status`, and confidentiality rule (`category != 'ADMIN_GRIEVANCE' OR is_confidential_against_manager = true`), indexes `(hostel_id, is_confidential_against_manager, status)` and `(student_id, created_at)`.
- **`announcements`:** UUID PK, nullable FK `hostel_id` -> `hostels` (`RESTRICT`), FK `published_by_user_id` -> `users` (`RESTRICT`), CHECK constraints on `scope`, `priority`, and scope-hostel invariant (`(scope = 'UNIVERSITY_WIDE' AND hostel_id IS NULL) OR (scope = 'HOSTEL_SPECIFIC' AND hostel_id IS NOT NULL)`), index `(scope, hostel_id, is_active, published_at DESC)`.
- **`notifications`:** UUID PK, FK `user_id` -> `users` (`RESTRICT`), CHECK on `type`, index `(user_id, is_read, created_at DESC)`.

---

## 6. Provisional Items for Team Review

1. **Confidential Grievance Routing (`O-15`):** `ADMIN_GRIEVANCE` complaints are strictly isolated from `HOSTEL_MANAGER` (Managers & Caretakers) at service, query, and DB-check levels and handled exclusively by `SYSTEM_ADMIN`.
2. **In-App Notification Delivery (`O-16`):** Notifications are persisted in PostgreSQL (`notifications`) for polling/read-state tracking in MVP without external email/SMS/push gateways.
