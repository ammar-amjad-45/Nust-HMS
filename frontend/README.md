# NUST Hostel Management System (HMS) — Angular Frontend

Angular 22 standalone frontend implementing all three NUST HMS role portals (**Student**, **Manager/Caretaker**, and **System Admin**) integrated with Backend Contracts `00`–`08`.

## Tech Stack
- Angular 22 (Standalone Components, Signals, Reactive Forms, Lazy-Loaded Portals)
- PrimeNG 22 + PrimeIcons 8 + Tailwind CSS v4
- TypeScript + Vitest (`ng test`)

## Quick Start

```bash
cd frontend
npm ci
npm start
```

Development API base URL defaults to `http://localhost:3000/api/v1` (`src/environments/environment.development.ts`).

## Local-Only PrimeUI Community License Setup

Fresh clones build and run out of the box using `src/environments/primeui.config.ts` (`license: ''`), which contains no secrets. Without a local key configured, PrimeNG 22 displays its runtime `Invalid PrimeUI License` notice.

To configure your free PrimeUI Community License locally (without ever committing it):

1. Copy `src/environments/primeui.local.example.ts` to `src/environments/primeui.local.ts` (gitignored by `src/environments/*.local.ts`).
2. Paste your local PrimeUI Community License key into `PRIMEUI_CONFIG.license`.
3. Run:
   - Dev server: `npm run start:licensed`
   - Production build: `npx ng build --configuration=production,local-license`

## Build & Unit Tests

```bash
npx ng build --configuration production
npx ng test --watch=false
```
