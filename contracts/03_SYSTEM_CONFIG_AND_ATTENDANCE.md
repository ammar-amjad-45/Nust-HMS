# Contract 03 — System Configuration, Hostel Geofences & Nightly Attendance

- **Owner:** Person 2 (Backend)
- **Reviewers:** Person 1 (Frontend), Person 3 (Database)
- **Contract Status:** Phase 3A-1 & Phase 3A-2 Approved & Implemented (`system-config`, geofences, and `attendance`)
- **Base URL (local):** `http://localhost:3000/api/v1`
- **Swagger UI (local):** `http://localhost:3000/api/docs`

---

## 1. Canonical Enums

| Enum | Values | Notes |
| --- | --- | --- |
| `AttendanceStatus` | `PRESENT_GPS`, `PRESENT_MANUAL`, `ABSENT`, `ON_LEAVE` | Final daily attendance state per student per night |
| `AttendanceVerificationMethod` | `GPS`, `MANUAL`, `SYSTEM` | How the attendance record was established |
| `AttendanceAttemptOutcome` | `PASSED`, `FAILED_ACCURACY`, `FAILED_OUTSIDE_GEOFENCE`, `FAILED_WINDOW_CLOSED`, `FAILED_NO_GEOFENCE` | Outcome of each explicit student GPS submission attempt |
| `AuditAction` (Phase 3A additions) | `SYSTEM_CONFIG_UPDATED`, `HOSTEL_GEOFENCE_UPDATED`, `ATTENDANCE_MANUAL_VERIFIED`, `ATTENDANCE_CORRECTED` | Appended to existing `AuditAction` enum |

---

## 2. Geospatial & Privacy Standard

- **Coordinate Reference System:** PostGIS `geometry(Polygon, 4326)` (WGS 84) with a GiST spatial index (`idx_hostel_geofences_boundary_gist`).
- **API vs. SQL Axis Order:**
  - Client/API payloads for point submissions send `{ latitude, longitude }`.
  - GeoJSON `Polygon` payloads use standard RFC 7946 `[longitude, latitude]` coordinate pairs in closed rings (`first === last`, minimum 4 vertices).
  - SQL point-in-polygon checks construct points via `ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)` and evaluate **boundary-inclusive** containment using `ST_Covers(boundary, point)`.
- **Privacy & MVP Scope Boundaries:**
  - No continuous background location tracking table exists; `attendance_attempts` stores **explicit student submission attempts only**.
  - Alternate-hostel attendance is excluded from MVP: students may only view and verify against their own assigned hostel's active geofence.

---

## 3. Role-Based Authorization Matrix

### 3.1 Phase 3A-1 Endpoints (Implemented Now)

| Endpoint | `STUDENT` | `HOSTEL_MANAGER` | `SYSTEM_ADMIN` |
| --- | --- | --- | --- |
| `GET /api/v1/system-config/attendance` | Allowed (`200`) | Allowed (`200`) | Allowed (`200`) |
| `PATCH /api/v1/system-config/attendance` | `403 FORBIDDEN` | `403 FORBIDDEN` | Allowed (`200`) |
| `GET /api/v1/hostels/:hostelId/geofence` | Own assigned hostel only (`200`); else `403` | Assigned hostel only (`200`); else `403` | Any hostel (`200`) |
| `PUT /api/v1/hostels/:hostelId/geofence` | `403 FORBIDDEN` | `403 FORBIDDEN` | Allowed (`200`) |

### 3.2 Phase 3A-2 Endpoints (Implemented)

| Endpoint | `STUDENT` | `HOSTEL_MANAGER` | `SYSTEM_ADMIN` |
| --- | --- | --- | --- |
| `POST /api/v1/attendance/gps` | Own GPS check-in (`201`/`200`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/attendance/me/today` | Own today status & attempts (`200`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/attendance/me/history` | Own month/year calendar & stats (`200`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/attendance` | `403 FORBIDDEN` | Assigned hostel only (`200`) | All hostels read-only (`200`) |
| `GET /api/v1/attendance/exceptions` | `403 FORBIDDEN` | Assigned hostel only (`200`) | All hostels (`200`) |
| `POST /api/v1/attendance/manual` | `403 FORBIDDEN` | Assigned hostel only (`201`/`200`) | `403 FORBIDDEN` |
| `PATCH /api/v1/attendance/:id/correct` | `403 FORBIDDEN` | Assigned hostel only (`200`) | `403 FORBIDDEN` |

> Unauthenticated requests to all endpoints above return `401 UNAUTHORIZED`.

---

## 4. Canonical Error Codes

| HTTP Status | Code | Trigger |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | DTO, date, or UUID validation failure |
| `400` | `INVALID_GEOFENCE_POLYGON` | GeoJSON Polygon malformed, unclosed, out-of-bounds, or fails `ST_IsValid` |
| `400` | `INVALID_ATTENDANCE_WINDOW` | Invalid IANA timezone or `windowStartTime === windowEndTime` |
| `403` | `FORBIDDEN` | Insufficient role or cross-hostel access attempt |
| `404` | `GEOFENCE_NOT_FOUND` | No geofence configured for `:hostelId` |
| `404` | `STUDENT_PROFILE_NOT_FOUND` | Target student profile not found |
| `404` | `ATTENDANCE_RECORD_NOT_FOUND` | Target attendance record UUID not found |
| `409` | `STUDENT_HOSTEL_UNASSIGNED` | Student has no assigned hostel when attempting attendance |
| `409` | `ATTENDANCE_WINDOW_CLOSED` | GPS submission outside configured nightly attendance window (does not consume an attempt) |
| `409` | `GPS_ACCURACY_TOO_LOW` | Reported `accuracyMeters` exceeds `gpsAccuracyThresholdMeters` (attempt committed) |
| `409` | `GPS_OUTSIDE_GEOFENCE` | `ST_Covers(boundary, point)` evaluates to `false` (attempt committed) |
| `409` | `ATTENDANCE_ALREADY_MARKED` | Student already has a finalized record for `attendanceDate` |
| `409` | `GPS_ATTEMPTS_EXHAUSTED` | Student reached `maxGpsAttempts` for `attendanceDate` |
| `409` | `HOSTEL_GEOFENCE_NOT_CONFIGURED` | Assigned hostel has no active geofence during GPS check-in (does not consume an attempt) |

---

## 5. Endpoint Specifications & Sample Envelopes

### 5.1 `GET /api/v1/system-config/attendance`
- **Auth:** Bearer (`SYSTEM_ADMIN`, `HOSTEL_MANAGER`, `STUDENT`)
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Attendance configuration retrieved successfully",
  "data": {
    "windowStartTime": "22:30",
    "windowEndTime": "23:30",
    "timezone": "Asia/Karachi",
    "gpsAccuracyThresholdMeters": 50,
    "maxGpsAttempts": 3,
    "updatedAt": "2026-12-13T14:00:00.000Z"
  }
}
```

### 5.2 `PATCH /api/v1/system-config/attendance`
- **Auth:** Bearer (`SYSTEM_ADMIN` only)
- **Request Body:**
```json
{
  "windowStartTime": "22:30",
  "windowEndTime": "23:30",
  "timezone": "Asia/Karachi",
  "gpsAccuracyThresholdMeters": 45,
  "maxGpsAttempts": 3,
  "reason": "Tighten GPS accuracy threshold for winter check-ins"
}
```
- **Behavior:** Merges partial updates inside a DB transaction, updates `system_settings` (`key = 'attendance_policy'`), and records `AuditAction.SYSTEM_CONFIG_UPDATED` with `previousValues`, `newValues`, and `reason`.
- **Error Example (`400 Bad Request`):**
```json
{
  "success": false,
  "message": "Attendance window start and end times cannot be identical",
  "error": {
    "code": "INVALID_ATTENDANCE_WINDOW",
    "details": []
  }
}
```

### 5.3 `GET /api/v1/hostels/:hostelId/geofence`
- **Auth:** Bearer (`SYSTEM_ADMIN`, `HOSTEL_MANAGER` own hostel, `STUDENT` own verified hostel)
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Hostel geofence retrieved successfully",
  "data": {
    "id": "uuid",
    "hostelId": "uuid",
    "hostelName": "Zakariya Hostel",
    "hostelCode": "ZAK",
    "boundary": {
      "type": "Polygon",
      "coordinates": [
        [
          [72.989, 33.6415],
          [72.991, 33.6415],
          [72.991, 33.643],
          [72.989, 33.643],
          [72.989, 33.6415]
        ]
      ]
    },
    "isActive": true,
    "updatedByUserId": "uuid",
    "createdAt": "2026-12-13T14:00:00.000Z",
    "updatedAt": "2026-12-13T14:00:00.000Z"
  }
}
```

### 5.4 `PUT /api/v1/hostels/:hostelId/geofence`
- **Auth:** Bearer (`SYSTEM_ADMIN` only)
- **Request Body:**
```json
{
  "boundary": {
    "type": "Polygon",
    "coordinates": [
      [
        [72.989, 33.6415],
        [72.991, 33.6415],
        [72.991, 33.643],
        [72.989, 33.643],
        [72.989, 33.6415]
      ]
    ]
  },
  "isActive": true,
  "reason": "Calibrated Zakariya perimeter"
}
```
- **Error Example (`400 Bad Request`):**
```json
{
  "success": false,
  "message": "Invalid GeoJSON Polygon geometry",
  "error": {
    "code": "INVALID_GEOFENCE_POLYGON",
    "details": []
  }
}
```

### 5.5 Phase 3A-2 Attendance Endpoints
- `POST /api/v1/attendance/gps`: `{ "latitude": 33.6422, "longitude": 72.9901, "accuracyMeters": 18.5 }` -> evaluates window in `config.timezone`, active geofence, remaining attempts, accuracy threshold, and boundary-inclusive `ST_Covers`; commits every valid GPS attempt in `attendance_attempts` before throwing `409` on failure (`GPS_ACCURACY_TOO_LOW`, `GPS_OUTSIDE_GEOFENCE`, `GPS_ATTEMPTS_EXHAUSTED`) and creates `attendance_records` (`PRESENT_GPS`) on `PASSED`.
- `GET /api/v1/attendance/me/today`: returns `{ attendanceDate, window: { windowStartTime, windowEndTime, timezone, isWindowOpen, gpsAccuracyThresholdMeters, maxGpsAttempts }, attemptsUsed, attemptsRemaining, manualVerificationRecommended, record, attempts }`.
- `GET /api/v1/attendance/me/history?month=12&year=2026`: returns `{ month, year, timezone, summary: { totalPresentGps, totalPresentManual, totalAbsent, derivedUnrecordedPastDays, totalOnLeave, attendancePercentage }, records }`. `totalAbsent` equals recorded `ABSENT` rows plus `derivedUnrecordedPastDays` (past days in the month after `student.joiningDate` up to yesterday in `config.timezone` with no record); `attendancePercentage = round((presentGps + presentManual) / (presentGps + presentManual + totalAbsent) * 100, 2)` (`0` when denominator is `0`).
- `GET /api/v1/attendance`: paginated monitoring list (`page`, `limit`, `hostelId`, `date`, `fromDate`, `toDate`, `studentId`, `status`, `verificationMethod`, `search`) scoped to manager's `assignedHostelId` or university-wide read-only for `SYSTEM_ADMIN`.
- `GET /api/v1/attendance/exceptions`: paginated failed GPS attempts (`outcome != 'PASSED'`) for `date` (defaults to today) with `{ isResolvedManually, currentAttendanceStatus }` per student/date.
- `POST /api/v1/attendance/manual`: `{ "studentId": "uuid", "attendanceDate"?: "YYYY-MM-DD", "status"?: "PRESENT_MANUAL" | "ABSENT", "reason": "..." }` (`HOSTEL_MANAGER` assigned hostel only) + `ATTENDANCE_MANUAL_VERIFIED` audit log.
- `PATCH /api/v1/attendance/:id/correct`: `{ "status": "PRESENT_MANUAL" | "ABSENT" | "ON_LEAVE", "reason": "..." }` (`HOSTEL_MANAGER` assigned hostel only) -> appends immutable row in `attendance_corrections`, updates `attendance_records`, and logs `ATTENDANCE_CORRECTED`.

---

## 6. PostgreSQL Schema Specification (Migration #3)

- **PostGIS Extension:** `CREATE EXTENSION IF NOT EXISTS "postgis";`
- **`system_settings`:** `id`, `key` (unique), `value` (`jsonb`), `description`, `updated_by_user_id`, `effective_from`, `created_at`, `updated_at`.
- **`hostel_geofences`:** `id`, `hostel_id` (unique FK `hostels` `RESTRICT`), `boundary` (`geometry(Polygon, 4326)`), `is_active`, `updated_by_user_id`, `created_at`, `updated_at`, GiST index on `boundary`.
- **`attendance_records`:** `id`, `student_id`, `hostel_id`, `attendance_date`, `status`, `verification_method`, `submitted_at`, `latitude`, `longitude`, `accuracy_meters`, `verified_by_user_id`, `manual_reason`, `created_at`, `updated_at`, `UNIQUE (student_id, attendance_date)`.
- **`attendance_attempts`:** `id`, `student_id`, `hostel_id`, `attendance_date`, `attempt_number`, `latitude`, `longitude`, `accuracy_meters`, `outcome`, `failure_message`, `attempted_at`, `UNIQUE (student_id, attendance_date, attempt_number)`.
- **`attendance_corrections`:** `id`, `attendance_record_id`, `corrected_by_user_id`, `previous_status`, `new_status`, `previous_verification_method`, `new_verification_method`, `reason`, `created_at` (append-only).

---

## 7. Provisional Items for Team Review

1. **Derived `ABSENT` State for Past Unrecorded Dates:** For dates prior to `today` (in `Asia/Karachi`) where an active student has no row in `attendance_records` (and no approved leave), history/summary endpoints will derive `ABSENT` rather than requiring a nightly cron backfill job in MVP.
2. **Future `ON_LEAVE` Linkage (Phase 4A):** Once the Leave/Out-Pass module ships in Phase 4A, approved leave spans covering an `attendance_date` will automatically populate or derive `ON_LEAVE` without breaking `attendance_records` constraints.
