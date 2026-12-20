# WARMGRID Testing & Verification Report

**Environment:** Windows 11 · Node.js `v22.12.0` · npm `10.9.0` · Vitest `2.1.9` · SAM CLI `1.167.0`  
**Verification Date:** December 20, 2026

---

## 1. Summary of Executed Checks

| Check | Command | Result | Details |
| :--- | :--- | :--- | :--- |
| **AWS SAM Lint** | `sam validate --template-file infrastructure/template.yaml --lint --region ap-south-1` | **PASS** | `template.yaml is a valid SAM Template` |
| **Server TypeScript** | `npm --workspace server run typecheck` | **PASS** | `tsc --noEmit -p tsconfig.json` (0 errors) |
| **Client TypeScript** | `npm --workspace client run typecheck` | **PASS** | `tsc --noEmit` (0 errors) |
| **Backend Tests** | `npm --workspace server run test` | **PASS** | **5 test files, 10 tests passed** (16.61s) |
| **Frontend Tests** | `npm --workspace client run test` | **PASS** | **1 test file, 4 tests passed** (14.94s) |
| **Production Build** | `npm run build` | **PASS** | Server `tsc` + Client `vite build` (2369 modules, 18.30s) |
| **Live API Smoke Probe** | `node server/dist/index.js` + `Invoke-RestMethod` | **PASS** | Health, JWT login, seeded KPIs (`shelters=4`, `avail=364`), AI forecast (`deterministic-fallback`, `risks=6`) |
| **Credential Scan** | `Select-String` regex scan on repo sources | **PASS** | 0 hardcoded AWS keys or secrets found |

---

## 2. Backend Test Suite Breakdown (`server/src/tests/`)

1. **`allocation.test.ts` (2/2 passed)**
   - Verifies Haversine distance calculations and priority tiering (`P1_IMMEDIATE`..`P4_DEFERRED`).
   - Verifies deterministic scoring order (critical nearby batches ranked first) and exact breakdown component summation (`urgencyPoints + proximityPoints + sufficiencyPoints + volunteerPoints === totalScore`).
2. **`concurrency.test.ts` (2/2 passed)**
   - **Concurrent Inventory Reservation Race:** Fires two simultaneous `POST /api/allocations/reserve` requests for 30 blankets each against a 50-unit batch with `expectedInventoryVersion`. Verifies one succeeds (`201 Created`) and the competing request fails (`409 Conflict`), preserving `availableQuantity = 20` and zero overselling.
   - **Duplicate Volunteer Claim Guard:** Fires two simultaneous `POST /api/volunteers/assignments/del-seed-02/claim` requests from two volunteer tokens. Verifies one succeeds (`200 OK`) and the competing request fails (`409 Conflict`).
3. **`workflow.integration.test.ts` (1/1 passed — Full 13-Step E2E Scenario)**
   - Registers a collection centre -> logs 50 blankets -> registers a shelter requesting 30 blankets -> computes deterministic allocation recommendation -> reserves 30 blankets (`available=20, reserved=30`) -> claims assignment as volunteer -> attempts competing 30-blanket reservation and verifies `409 CONFLICT_INSUFFICIENT_STOCK` -> confirms pickup -> requests upload target, uploads PNG bytes, records evidence metadata -> confirms delivery -> acknowledges receipt as shelter coordinator -> verifies final inventory (`available=20, reserved=0, distributed=30`) and requirement (`quantityFulfilled=30, status=FULFILLED`).
4. **`auth-rbac.test.ts` (3/3 passed)**
   - Verifies `401 UNAUTHORIZED` on unauthenticated calls (including `/api/shelters` and `/api/deliveries/:id/evidence-file`).
   - Verifies registration, login, `403 FORBIDDEN` when a volunteer attempts centre creation or shelter acknowledgement, and phone PII masking (`****4004`) for non-admin peers.
   - Verifies Zod `400 VALIDATION_ERROR` on invalid requirement payloads, `400 INVALID_FILE_TYPE` when requesting an upload URL for `.exe` payloads, and authenticated `GET /api/deliveries/:id/evidence-access`.
5. **`ai-fallback.test.ts` (2/2 passed)**
   - Executes all 5 AI capabilities (`SHELTER_SUMMARY`, `DEMAND_TRENDS`, `ALLOCATION_EXPLANATION`, `OPERATIONAL_BRIEFING`, `SHORTAGE_FORECAST`), verifying strict grounding (`totalShelters=4`, `SLEEPING_BAGS` net deficit `22`) via `deterministic-fallback`.
   - Executes `runShortageScan()` (EventBridge monitor logic) and confirms operational alert generation.

---

## 3. Frontend Test Suite Breakdown (`client/src/tests/app.test.tsx`)

1. Renders landing page with core headline, value propositions, and CTA link.
2. Renders `/auth` with clearly labeled `Simulated Demo Access` role buttons.
3. Redirects unauthenticated navigation on `/dashboard` back to `/auth`.
4. Renders authenticated `/dashboard` with `Simulated Winter-Relief Dataset Active` banner, KPI values, and cold-wave shortage alert banner (mocking `/auth/me` and `/dashboard/summary` responses via `vi.stubGlobal('fetch', ...)`).

---

## 4. Scope & Honest Limitations

- Backend integration tests execute against `LocalRepository` (whose optimistic locking and atomic rollback logic mirrors `DynamoRepository`'s `TransactWriteCommand` + `ConditionExpression`).
- Live AWS services (DynamoDB, S3, Cognito, SNS, Bedrock, CloudWatch) were **not** invoked over the network during testing because `aws sts get-caller-identity` indicated an expired `aws login` session (`Please reauthenticate using 'aws login'`).
- `@strands-agents/sdk` (`1.29.0`) was excluded after verifying peer dependency incompatibilities (`express ^5.1.0`, `zod ^4.5.4`) with Express 4 + `serverless-http` + Zod 3; `@aws-sdk/client-bedrock-runtime` provides direct Bedrock integration with deterministic fallback.
