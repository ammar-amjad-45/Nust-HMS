# Contract 01 — Vertical Slice #1: Authentication & Student Profile

- **Owner:** Person 2 (Backend)
- **Reviewers:** Person 1 (Frontend), Person 3 (Database)
- **Contract Status:** Approved for Implementation (Frontend + Backend); DB conventions aligned with `05_DATABASE_CONTRACT_STANDARD.md`
- **Base URL (local):** `http://localhost:3000/api/v1`
- **Swagger UI (local):** `http://localhost:3000/api/docs`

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

---

## 2. Authentication, Refresh & CSRF Behavior (For Angular Setup)

1. **Login (`POST /api/v1/auth/login`):**
   - Angular sends `{ identifier, password }` with `withCredentials: true`.
   - Backend validates credentials, returns short-lived `accessToken` (15 min) + `user` summary in JSON, and sets an `HttpOnly` cookie named `hms_refresh_token` (`HttpOnly`, `SameSite=Lax`, `Path=/api/v1/auth`, `Max-Age=604800`, `Secure=true` in production / `false` on `http://localhost`).
   - Angular stores `accessToken` **in memory only** (never in `localStorage` or `sessionStorage`).
2. **Authenticated Requests:**
   - Angular attaches `Authorization: Bearer <accessToken>` on all protected requests.
3. **Silent Refresh & Rotation (`POST /api/v1/auth/refresh`):**
   - On page reload or when a protected endpoint returns `401` (`TOKEN_EXPIRED` / `UNAUTHORIZED`), Angular calls `POST /api/v1/auth/refresh` with `withCredentials: true` and header `X-Requested-With: XMLHttpRequest` (empty body `{}`).
   - Backend verifies the `hms_refresh_token` cookie against the SHA-256 hash stored in `refresh_tokens`, **revokes the old token**, issues a **new** `accessToken` + rotated `hms_refresh_token` cookie (linked via `family_id`).
   - **Reuse Detection:** If a previously revoked refresh token is presented again, backend revokes the **entire token family** for that session and returns `401 REFRESH_TOKEN_REUSED` so the user must sign in again.
4. **Logout (`POST /api/v1/auth/logout`):**
   - Angular sends `withCredentials: true` and header `X-Requested-With: XMLHttpRequest`.
   - Backend revokes the current refresh token in DB, clears the `hms_refresh_token` cookie, and returns `200 OK`. Angular clears its in-memory `accessToken`.
5. **CSRF Protection:**
   - Protected routes use `Authorization: Bearer` headers (not cookies), so browsers cannot attach them in cross-site requests.
   - Cookie-reading routes (`/auth/refresh`, `/auth/logout`) enforce `SameSite=Lax`, strict CORS allowlist (`http://localhost:4200`), and require the custom header `X-Requested-With: XMLHttpRequest`.

---

## 3. Role-Based Authorization Matrix

| Endpoint | Unauthenticated | `STUDENT` | `HOSTEL_MANAGER` (Manager/Caretaker) | `SYSTEM_ADMIN` |
| --- | --- | --- | --- | --- |
| `POST /api/v1/auth/login` | Allowed | Allowed | Allowed | Allowed |
| `POST /api/v1/auth/refresh` | Cookie required | Cookie required | Cookie required | Cookie required |
| `POST /api/v1/auth/logout` | Cookie / Bearer | Allowed | Allowed | Allowed |
| `GET /api/v1/students/me` | `401` | Own profile (`200`) | `403 FORBIDDEN` | `403 FORBIDDEN` |
| `GET /api/v1/students/:id` | `401` | Own `:id` only (`200`); any other `:id` → **`403 FORBIDDEN`** | Students in **assigned hostel only** (`200`); other hostel → **`403 FORBIDDEN`** | Any student university-wide (`200`); missing → `404` |

> **Security rule:** `:id` is the `students.id` UUID. If a `STUDENT` passes any UUID other than their own `studentId`, backend immediately returns `403 FORBIDDEN` (never leaking whether another student UUID exists).

---

## 4. Endpoint Specifications & Examples

### 4.1 `POST /api/v1/auth/login`
- **Auth required:** No | **Headers:** `Content-Type: application/json`
- **Request Body:**
```json
{
  "identifier": "401234",
  "password": "StrongPassword123!"
}