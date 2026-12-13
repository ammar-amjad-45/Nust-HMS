# Contract 01 — Vertical Slice #1: Authentication & Student Profile

- **Owner:** Person 2 (Backend)
- **Reviewers:** Person 1 (Frontend), Person 3 (Database)
- **Contract Status:** Finalized & Approved for Independent Frontend Integration
- **Base URL (local):** `http://localhost:3000/api/v1`
- **Swagger UI (local):** `http://localhost:3000/api/docs`

> **Integration Note:** Frontend builds independently against this finalized contract and local Swagger before joint live integration testing.

---

## 1. Canonical Enums

| Enum | Values | Notes |
| --- | --- | --- |
| `UserRole` | `STUDENT`, `HOSTEL_MANAGER`, `SYSTEM_ADMIN` | Returned by backend; frontend never sends or overrides role |
| `PortalRoute` | `STUDENT`, `MANAGER`, `ADMIN` | Convenience destination hint returned on login/refresh |
| `StaffTitle` | `MANAGER`, `CARETAKER`, `ADMIN`, `null` | Distinguishes individual Manager vs. Caretaker accounts |
| `AccountStatus` | `ACTIVE`, `INACTIVE`, `SUSPENDED` | Only `ACTIVE` accounts may authenticate |
| `Gender` | `MALE`, `FEMALE` | Student personal info |
| `ResidencyStatus` | `PENDING_ALLOCATION`, `ACTIVE`, `FROZEN`, `CLEARED` | `PENDING_ALLOCATION` means hostel assigned, room/bed not yet assigned |
| `ProfileScope` | `FULL`, `OPERATIONAL` | Role-scoped projection returned on student profile responses |

---

## 2. Authentication, Refresh, Cookie Policy & CSRF Behavior

1. **Login (`POST /api/v1/auth/login`):**
   - Angular sends `{ identifier, password }` with `withCredentials: true`.
   - Backend validates credentials, returns short-lived `accessToken` (15 min) + `user` summary in JSON, and sets an `HttpOnly` cookie named `hms_refresh_token` (`HttpOnly`, `Path=/api/v1/auth`, `Max-Age=604800`).
   - **Cookie `SameSite` & `Secure` Policy (`COOKIE_SAME_SITE`):**
     - `COOKIE_SAME_SITE` defaults to `lax` (valid values: `lax`, `strict`, `none`).
     - In local/same-site environments (`http://localhost:4200` -> `http://localhost:3000`), use `COOKIE_SAME_SITE=lax` and `COOKIE_SECURE=false`.
     - In cross-site HTTPS production deployments, set `COOKIE_SAME_SITE=none`; backend **always forces `Secure=true`** whenever `SameSite=None` (regardless of `COOKIE_SECURE`) because browsers reject `SameSite=None` without `Secure`.
   - **Credentialed CORS Requirements:**
     - Backend configures exact `CORS_ORIGIN` (no wildcard `*`), `credentials: true`, and `allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']`.
     - Angular must attach `withCredentials: true` on `/auth/login`, `/auth/refresh`, and `/auth/logout`.
   - Angular stores `accessToken` **in memory only** (never in `localStorage` or `sessionStorage`).
2. **Authenticated Requests:**
   - Angular attaches `Authorization: Bearer <accessToken>` on all protected requests.
3. **Silent Refresh, Rotation & Angular Single-Flight Behavior (`POST /api/v1/auth/refresh`):**
   - **Session Restore on Page Reload:** On app bootstrap, Angular calls `POST /api/v1/auth/refresh` (`withCredentials: true`, header `X-Requested-With: XMLHttpRequest`, body `{}`) to restore an in-memory `accessToken` if a valid cookie exists.
   - **Single-Flight Refresh on Concurrent `401`s:** If multiple parallel API requests fail with `401 UNAUTHORIZED`, Angular's HTTP interceptor must execute **at most one in-flight** `POST /auth/refresh` call (`shareReplay` / queue), then replay queued requests with the newly issued `accessToken`.
   - Backend verifies the `hms_refresh_token` cookie against its SHA-256 hash in `refresh_tokens`, **revokes the old token**, and issues a **new** `accessToken` + rotated `hms_refresh_token` cookie (linked via `family_id`).
   - **Reuse Detection & Failed Refresh Handling:** If a previously revoked refresh token is presented again, backend revokes the **entire token family** and returns `401 REFRESH_TOKEN_REUSED` (and clears the cookie). Whenever `/auth/refresh` fails (including `REFRESH_TOKEN_REUSED`, `REFRESH_TOKEN_EXPIRED`, or `REFRESH_TOKEN_MISSING`), Angular must immediately clear in-memory auth/user state and redirect to login.
4. **Logout (`POST /api/v1/auth/logout`):**
   - Angular sends `withCredentials: true` and header `X-Requested-With: XMLHttpRequest`.
   - Backend revokes the current refresh token in DB, clears the `hms_refresh_token` cookie, and returns `200 OK`.
   - **Local Logout Cleanup:** Angular must clear its in-memory `accessToken` and user session state inside a `finalize` block even if the backend call fails or the session is already expired.
5. **CSRF Protection:**
   - Protected routes use `Authorization: Bearer` headers (not cookies), so browsers cannot attach them in cross-site requests.
   - Cookie-reading routes (`/auth/refresh`, `/auth/logout`) enforce `SameSite`, strict credentialed CORS, and require `X-Requested-With: XMLHttpRequest` (missing/invalid header returns `403 CSRF_HEADER_MISSING`).

---

## 3. Role-Based Authorization Matrix

| Endpoint | Unauthenticated | `STUDENT` | `HOSTEL_MANAGER` (Manager/Caretaker) | `SYSTEM_ADMIN` |
| --- | --- | --- | --- | --- |
| `POST /api/v1/auth/login` | Allowed | Allowed | Allowed | Allowed |
| `POST /api/v1/auth/refresh` | Cookie required | Cookie required | Cookie required | Cookie required |
| `POST /api/v1/auth/logout` | Cookie / Bearer | Allowed | Allowed | Allowed |
| `GET /api/v1/students/me` | `401` | Own profile (`200`, `profileScope: FULL`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/students/:id` | `401` | Own `:id` only (`200`, `profileScope: FULL`); any other `:id` → **`403 FORBIDDEN`** | Students in **assigned hostel only** (`200`, `profileScope: OPERATIONAL`); other hostel → **`403 FORBIDDEN`** | Any student university-wide (`200`, `profileScope: FULL`); missing → `404` |

> **Security rule:** `:id` is the `students.id` UUID. If a `STUDENT` passes any UUID other than their own `studentId`, backend immediately returns `403 FORBIDDEN` without querying the database (never leaking whether another student UUID exists).

---

## 4. Endpoint Specifications & Examples

### 4.1 `POST /api/v1/auth/login`
- **Auth required:** No | **Headers:** `Content-Type: application/json`
- **Request Body:**
```json
{
  "identifier": "401001",
  "password": "Password123!"
}
```
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "tokenType": "Bearer",
    "expiresInSeconds": 900,
    "user": {
      "id": "uuid",
      "identifier": "401001",
      "fullName": "Ahmed Raza",
      "role": "STUDENT",
      "portal": "STUDENT",
      "staffTitle": null,
      "assignedHostelId": "uuid",
      "studentId": "uuid"
    }
  }
}
```

### 4.2 `POST /api/v1/auth/refresh`
- **Auth required:** `hms_refresh_token` cookie + `X-Requested-With: XMLHttpRequest`
- **Response (`200 OK`):** Same `data` shape as login (`message: "Session refreshed successfully"`), plus rotated `Set-Cookie: hms_refresh_token=...`.

### 4.3 `POST /api/v1/auth/logout`
- **Auth required:** `X-Requested-With: XMLHttpRequest` (with `hms_refresh_token` cookie)
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Logged out successfully",
  "data": null
}
```

### 4.4 `GET /api/v1/students/me` (`profileScope: FULL`)
- **Auth required:** `Authorization: Bearer <token>` (`STUDENT` only)
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Student profile retrieved successfully",
  "data": {
    "profileScope": "FULL",
    "id": "uuid",
    "userId": "uuid",
    "residencyStatus": "ACTIVE",
    "personal": {
      "fullName": "Ahmed Raza",
      "cmsId": "401001",
      "photoUrl": null,
      "dateOfBirth": "2004-05-14",
      "gender": "MALE"
    },
    "academic": {
      "school": "SEECS",
      "department": "Computer Science",
      "degree": "BS Computer Science",
      "semester": 6
    },
    "contact": {
      "phone": "+92-300-0000001",
      "email": "ahmed.raza.synthetic@example.edu.pk",
      "permanentAddress": "House 12, Synthetic Street 4, Lahore",
      "presentAddress": "Zakariya Hostel, NUST H-12, Islamabad"
    },
    "guardian": {
      "name": "Tariq Raza",
      "contactNumber": "+92-300-0000002",
      "relationship": "Father"
    },
    "hostel": {
      "hostelId": "uuid",
      "hostelName": "Zakariya Hostel",
      "hostelCode": "ZAK",
      "joiningDate": "2024-09-01",
      "roomAllocation": {
        "allocationId": "uuid",
        "floorNumber": 1,
        "floorLabel": "First Floor",
        "roomNumber": "101",
        "roomType": "DOUBLE",
        "bedLabel": "A",
        "allocatedAt": "2026-12-13T10:00:00.000Z"
      }
    },
    "createdAt": "2026-12-13T09:00:00.000Z",
    "updatedAt": "2026-12-13T09:00:00.000Z"
  }
}
```

### 4.5 `GET /api/v1/students/:id` (`FULL` vs. `OPERATIONAL`)
- **Auth required:** `Authorization: Bearer <token>` (`STUDENT` self, `HOSTEL_MANAGER` assigned hostel, `SYSTEM_ADMIN` any)
- **`STUDENT` (own `:id`) and `SYSTEM_ADMIN`:** Returns the **`FULL`** payload shown in Section 4.4 (`profileScope: "FULL"`).
- **`HOSTEL_MANAGER` (assigned hostel student):** Returns the **`OPERATIONAL`** projection (`profileScope: "OPERATIONAL"`). The following personal/address fields are **omitted completely** from the JSON response:
  - Omitted from `personal`: `dateOfBirth`
  - Omitted from `contact`: `permanentAddress`, `presentAddress`
  - Retained: `academic`, `guardian`, `hostel` (including `roomAllocation`), `personal.{fullName, cmsId, photoUrl, gender}`, and `contact.{phone, email}`.
- **Response (`200 OK`, `HOSTEL_MANAGER` — `OPERATIONAL`):**
```json
{
  "success": true,
  "message": "Student profile retrieved successfully",
  "data": {
    "profileScope": "OPERATIONAL",
    "id": "uuid",
    "userId": "uuid",
    "residencyStatus": "ACTIVE",
    "personal": {
      "fullName": "Ahmed Raza",
      "cmsId": "401001",
      "photoUrl": null,
      "gender": "MALE"
    },
    "academic": {
      "school": "SEECS",
      "department": "Computer Science",
      "degree": "BS Computer Science",
      "semester": 6
    },
    "contact": {
      "phone": "+92-300-0000001",
      "email": "ahmed.raza.synthetic@example.edu.pk"
    },
    "guardian": {
      "name": "Tariq Raza",
      "contactNumber": "+92-300-0000002",
      "relationship": "Father"
    },
    "hostel": {
      "hostelId": "uuid",
      "hostelName": "Zakariya Hostel",
      "hostelCode": "ZAK",
      "joiningDate": "2024-09-01",
      "roomAllocation": null
    },
    "createdAt": "2026-12-13T09:00:00.000Z",
    "updatedAt": "2026-12-13T09:00:00.000Z"
  }
}
```

---

## 5. Standard Response & Error Envelope Examples

- **Pagination `meta` Rule:** `meta` is **optional** on success envelopes — it is **omitted** on single-object responses and **required** on paginated list responses with `{ "page", "limit", "totalItems", "totalPages" }`.

- **`400 Bad Request` (`VALIDATION_ERROR`):**
```json
{
  "success": false,
  "message": "The submitted data is invalid",
  "error": {
    "code": "VALIDATION_ERROR",
    "details": [
      {
        "field": "identifier",
        "message": "Identifier is required"
      }
    ]
  }
}
```

- **`401 Unauthorized` (`INVALID_CREDENTIALS`):**
```json
{
  "success": false,
  "message": "Invalid username/CMS ID or password",
  "error": {
    "code": "INVALID_CREDENTIALS",
    "details": []
  }
}
```

- **`403 Forbidden` (`FORBIDDEN`):**
```json
{
  "success": false,
  "message": "You do not have permission to access this student record",
  "error": {
    "code": "FORBIDDEN",
    "details": []
  }
}
```

```
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "tokenType": "Bearer",
    "expiresInSeconds": 900,
    "user": {
      "id": "uuid",
      "identifier": "401001",
      "fullName": "Ahmed Raza",
      "role": "STUDENT",
      "portal": "STUDENT",
      "staffTitle": null,
      "assignedHostelId": "uuid",
      "studentId": "uuid"
    }
  }
}
```

### 4.2 `POST /api/v1/auth/refresh`
- **Auth required:** `hms_refresh_token` cookie + `X-Requested-With: XMLHttpRequest`
- **Response (`200 OK`):** Same `data` shape as login (`message: "Session refreshed successfully"`), plus rotated `Set-Cookie: hms_refresh_token=...`.

### 4.3 `POST /api/v1/auth/logout`
- **Auth required:** `X-Requested-With: XMLHttpRequest` (with `hms_refresh_token` cookie)
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Logged out successfully",
  "data": null
}
```

### 4.4 `GET /api/v1/students/me` (`profileScope: FULL`)
- **Auth required:** `Authorization: Bearer <token>` (`STUDENT` only)
- **Response (`200 OK`):**
```json
{
  "success": true,
  "message": "Student profile retrieved successfully",
  "data": {
    "profileScope": "FULL",
    "id": "uuid",
    "userId": "uuid",
    "residencyStatus": "ACTIVE",
    "personal": {
      "fullName": "Ahmed Raza",
      "cmsId": "401001",
      "photoUrl": null,
      "dateOfBirth": "2004-05-14",
      "gender": "MALE"
    },
    "academic": {
      "school": "SEECS",
      "department": "Computer Science",
      "degree": "BS Computer Science",
      "semester": 6
    },
    "contact": {
      "phone": "+92-300-0000001",
      "email": "ahmed.raza.synthetic@example.edu.pk",
      "permanentAddress": "House 12, Synthetic Street 4, Lahore",
      "presentAddress": "Zakariya Hostel, NUST H-12, Islamabad"
    },
    "guardian": {
      "name": "Tariq Raza",
      "contactNumber": "+92-300-0000002",
      "relationship": "Father"
    },
    "hostel": {
      "hostelId": "uuid",
      "hostelName": "Zakariya Hostel",
      "hostelCode": "ZAK",
      "joiningDate": "2024-09-01",
      "roomAllocation": {
        "allocationId": "uuid",
        "floorNumber": 1,
        "floorLabel": "First Floor",
        "roomNumber": "101",
        "roomType": "DOUBLE",
        "bedLabel": "A",
        "allocatedAt": "2026-12-13T10:00:00.000Z"
      }
    },
    "createdAt": "2026-12-13T09:00:00.000Z",
    "updatedAt": "2026-12-13T09:00:00.000Z"
  }
}
```

### 4.5 `GET /api/v1/students/:id` (`FULL` vs. `OPERATIONAL`)
- **Auth required:** `Authorization: Bearer <token>` (`STUDENT` self, `HOSTEL_MANAGER` assigned hostel, `SYSTEM_ADMIN` any)
- **`STUDENT` (own `:id`) and `SYSTEM_ADMIN`:** Returns the **`FULL`** payload shown in Section 4.4 (`profileScope: "FULL"`).
- **`HOSTEL_MANAGER` (assigned hostel student):** Returns the **`OPERATIONAL`** projection (`profileScope: "OPERATIONAL"`). The following personal/address fields are **omitted completely** from the JSON response:
  - Omitted from `personal`: `dateOfBirth`
  - Omitted from `contact`: `permanentAddress`, `presentAddress`
  - Retained: `academic`, `guardian`, `hostel` (including `roomAllocation`), `personal.{fullName, cmsId, photoUrl, gender}`, and `contact.{phone, email}`.
- **Response (`200 OK`, `HOSTEL_MANAGER` — `OPERATIONAL`):**
```json
{
  "success": true,
  "message": "Student profile retrieved successfully",
  "data": {
    "profileScope": "OPERATIONAL",
    "id": "uuid",
    "userId": "uuid",
    "residencyStatus": "ACTIVE",
    "personal": {
      "fullName": "Ahmed Raza",
      "cmsId": "401001",
      "photoUrl": null,
      "gender": "MALE"
    },
    "academic": {
      "school": "SEECS",
      "department": "Computer Science",
      "degree": "BS Computer Science",
      "semester": 6
    },
    "contact": {
      "phone": "+92-300-0000001",
      "email": "ahmed.raza.synthetic@example.edu.pk"
    },
    "guardian": {
      "name": "Tariq Raza",
      "contactNumber": "+92-300-0000002",
      "relationship": "Father"
    },
    "hostel": {
      "hostelId": "uuid",
      "hostelName": "Zakariya Hostel",
      "hostelCode": "ZAK",
      "joiningDate": "2024-09-01",
      "roomAllocation": null
    },
    "createdAt": "2026-12-13T09:00:00.000Z",
    "updatedAt": "2026-12-13T09:00:00.000Z"
  }
}
```

---

## 5. Standard Response & Error Envelope Examples

- **Pagination `meta` Rule:** `meta` is **optional** on success envelopes — it is **omitted** on single-object responses and **required** on paginated list responses with `{ "page", "limit", "totalItems", "totalPages" }`.

- **`400 Bad Request` (`VALIDATION_ERROR`):**
```json
{
  "success": false,
  "message": "The submitted data is invalid",
  "error": {
    "code": "VALIDATION_ERROR",
    "details": [
      {
        "field": "identifier",
        "message": "Identifier is required"
      }
    ]
  }
}
```

- **`401 Unauthorized` (`INVALID_CREDENTIALS`):**
```json
{
  "success": false,
  "message": "Invalid username/CMS ID or password",
  "error": {
    "code": "INVALID_CREDENTIALS",
    "details": []
  }
}
```

- **`403 Forbidden` (`FORBIDDEN`):**
```json
{
  "success": false,
  "message": "You do not have permission to access this student record",
  "error": {
    "code": "FORBIDDEN",
    "details": []
  }
}
```