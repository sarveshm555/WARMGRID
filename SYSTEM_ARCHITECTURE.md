# WARMGRID System Architecture

## 1. High-Level Serverless Architecture

WARMGRID uses a **dual-runtime serverless-first architecture**: the exact same TypeScript domain services, validation rules, RBAC middleware, and Express API routes run inside **AWS Lambda behind Amazon API Gateway** in cloud deployments, and inside a lightweight local Node/Express runtime for zero-configuration hackathon evaluation and automated integration testing.

```mermaid
flowchart TB
    User["Coordinators, Managers & Volunteers\n(React + Vite + Tailwind + Recharts)"]

    subgraph AWS_Cloud["AWS Serverless Production Architecture"]
        APIGW["Amazon API Gateway (HTTP API)"]
        Cognito["Amazon Cognito User Pool\n(JWT + Role Claims)"]
        LambdaAPI["AWS Lambda: WarmGridApiFunction\n(Express + AWS SDK v3)"]
        LambdaCron["AWS Lambda: ShortageMonitorFunction\n(Scheduled Check)"]
        EventBridge["Amazon EventBridge\n(rate 15 minutes)"]
        DDB[("Amazon DynamoDB\nWarmGridTable (Single-Table + GSI1/GSI2)\nTransactWrite & ConditionExpressions")]
        S3[("Amazon S3\nDelivery Evidence Bucket\nPresigned PUT/GET URLs")]
        Bedrock["Amazon Bedrock\n(Converse API / Strands Agents SDK)"]
        SNS["Amazon SNS\nOperational & Shortage Alerts"]
        CW["Amazon CloudWatch\nLogs, Metrics & Alarms"]
    end

    User -->|"HTTPS + Bearer JWT"| APIGW
    User -.->|"Sign-in / Token Issue"| Cognito
    User -->|"Direct Presigned Upload"| S3
    APIGW --> LambdaAPI
    LambdaAPI -->|"Verify JWKS / RBAC"| Cognito
    LambdaAPI -->|"Atomic TransactWrite"| DDB
    LambdaAPI -->|"Generate Presigned URL"| S3
    LambdaAPI -->|"Grounded Snapshot Synthesis"| Bedrock
    LambdaAPI -->|"Publish Critical Alerts"| SNS
    LambdaAPI -->|"Structured JSON Logs & Metrics"| CW
    EventBridge -->|"Scheduled Trigger"| LambdaCron
    LambdaCron -->|"Scan Open Deficits"| DDB
    LambdaCron -->|"Alert Low Stock"| SNS
    LambdaCron --> CW
```

---

## 2. Single-Table DynamoDB Design (`WarmGridTable`)

WARMGRID stores all operational entities in one DynamoDB table using composite primary keys (`PK`, `SK`) and two Global Secondary Indexes (`GSI1`, `GSI2`):

| Entity | `PK` | `SK` | `GSI1PK` / `GSI1SK` | `GSI2PK` / `GSI2SK` | Concurrency / Integrity Controls |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **User** | `USER#<id>` | `PROFILE` | `USERS` / `ROLE#<role>#<id>` | `EMAIL#<email>` / `USER` | `attribute_not_exists(PK)` on creation |
| **Shelter** | `SHELTER#<id>` | `METADATA` | `SHELTERS` / `<city>#<id>` | — | `attribute_not_exists(PK)` |
| **Requirement** | `SHELTER#<shelterId>` | `REQ#<reqId>` | `REQUIREMENTS#<status>` / `<urgency>#<ts>#<id>` | `REQ#<reqId>` / `METADATA` | Optimistic `version` + remaining demand guard |
| **Collection Centre** | `CENTRE#<id>` | `METADATA` | `CENTRES` / `<city>#<id>` | — | `attribute_not_exists(PK)` |
| **Inventory Batch** | `CENTRE#<centreId>` | `INV#<invId>` | `INVENTORY#<category>` / `<centreId>#<invId>` | `INV#<invId>` / `METADATA` | `availableQuantity >= :qty AND version = :v` |
| **Reservation** | `RES#<resId>` | `METADATA` | `RESERVATIONS#<status>` / `<ts>#<resId>` | `CENTRE#<centreId>` / `RES#<resId>` | Created inside atomic `TransactWrite` |
| **Delivery / Assignment** | `DELIVERY#<delId>` | `METADATA` | `DELIVERIES#<status>` / `<ts>#<delId>` | `VOLUNTEER#<volId>` / `DELIVERY#<delId>` | `attribute_not_exists(volunteerId) AND status = AVAILABLE` |
| **Audit Event** | `AUDIT#<ts>#<id>` | `EVENT` | `AUDIT` / `<ts>#<id>` | — | Append-only event record |
| **Notification** | `NOTIF#<ts>#<id>` | `ALERT` | `NOTIFICATIONS` / `<ts>#<id>` | — | SNS + UI alert feed |

---

## 3. Atomic Concurrency & Double-Claim Prevention

### 3.1 Inventory Reservation (`POST /api/allocations/reserve`)
When reserving `qty` units from `inventoryId` for `requirementId`, the repository executes a single atomic transaction:
1. **Inventory Condition:** `availableQuantity >= :qty AND version = :invVersion` -> decrements `availableQuantity`, increments `reservedQuantity`, increments `version`.
2. **Requirement Condition:** `(quantityRequested - quantityFulfilled - quantityReserved) >= :qty AND version = :reqVersion` -> increments `quantityReserved`, updates `status` (`PARTIALLY_ALLOCATED` or `ALLOCATED`), increments `version`.
3. **Reservation Put:** `attribute_not_exists(PK)` creating `RES#<id>` in `RESERVED` state.
4. **Delivery Assignment Put:** `attribute_not_exists(PK)` creating `DELIVERY#<id>` in `AVAILABLE` state (or `ASSIGNED` if a volunteer ID was supplied atomically).
5. **Audit Put:** Appends an immutable audit entry.

If two concurrent requests attempt to reserve overlapping units from the same batch, the second transaction fails atomically with `409 Conflict` (`CONFLICT_INSUFFICIENT_STOCK` or `CONFLICT_OPTIMISTIC_LOCK`), guaranteeing zero overselling.

### 3.2 Volunteer Assignment Claim (`POST /api/volunteers/assignments/:id/claim`)
When a volunteer claims `deliveryId`, the repository executes a conditional update:
- Condition: `volunteerId == null AND status == 'AVAILABLE' AND version == :expectedVersion`
- Mutation: sets `volunteerId`, `volunteerName`, `status = 'ASSIGNED'`, `version += 1`, and writes an audit record.
- Any competing volunteer request receives `409 Conflict` (`CONFLICT_ALREADY_CLAIMED`).

---

## 4. Deterministic Allocation vs. Grounded AI Intelligence

WARMGRID enforces a strict **Control vs. Synthesis** boundary:

| Concern | Component | Determinism & Guardrails |
| :--- | :--- | :--- |
| **Resource Scoring & Matching** | `AllocationEngine` (pure TypeScript) | Calculates 0–100 priority score: Urgency (40) + Proximity via Haversine (25) + Stock Sufficiency & Condition (20) + Volunteer Availability (15). Produces `P1_IMMEDIATE`..`P4_DEFERRED`. |
| **Stock Reservations & State Transitions** | `Repository` (`DynamoRepository` / `LocalRepository`) | Conditional atomic transactions only. AI cannot write to DB. |
| **Executive Summaries, Trends, Explanations & Shortage Forecasts** | `AiService` (Amazon Bedrock `ConverseCommand` + deterministic fallback) | Receives read-only serialized snapshot of real database records (`shelters`, `requirements`, `inventory`, `allocations`, `deliveries`). Every number in output is grounded in DB metrics; fallback executes identically offline. |

---

## 5. Delivery Verification & S3 Evidence Workflow

1. Volunteer confirms pickup (`POST /api/deliveries/:id/pickup`) -> `ASSIGNED -> PICKED_UP` (or transitions to `IN_TRANSIT`).
2. Volunteer requests upload target (`POST /api/deliveries/:id/evidence-url`) with `fileName`, `contentType`, and `sizeBytes`.
   - Backend validates MIME (`image/jpeg`, `image/png`, `image/webp`, `application/pdf`) and size (`<= 5 MB`), checks volunteer ownership, and returns:
     - **AWS Mode:** Presigned S3 `PutObjectCommand` URL (TTL 300s) targeting `evidence/<deliveryId>/<uuid>-<sanitizedFileName>`.
     - **Local Demo Mode:** Authenticated local upload endpoint `PUT /api/deliveries/:id/evidence-upload` writing into a sandboxed local upload directory.
   - Evidence viewing (`GET /api/deliveries/:id/evidence-access`, authenticated) issues a fresh 300s S3 presigned `GetObjectCommand` URL in AWS mode or an authenticated local retrieval path in demo mode.
3. Volunteer confirms delivery (`POST /api/deliveries/:id/deliver`) -> requires uploaded evidence metadata -> `DELIVERED`.
4. Shelter coordinator (or Admin) acknowledges receipt (`POST /api/deliveries/:id/acknowledge`) -> atomically transitions delivery to `ACKNOWLEDGED`, reservation to `CONSUMED`, moves inventory `reservedQuantity -> distributedQuantity`, and updates requirement `quantityReserved -> quantityFulfilled` (`FULFILLED` if complete).

---

## 6. Security Architecture

- **Authentication:** Amazon Cognito JWT validation (signature via JWKS in AWS mode; `SignUp` + `AdminConfirmSignUp` + `InitiateAuth`; self-asserted `custom:role=ADMIN` blocked unless member of Cognito `ADMIN` group) or HMAC-SHA256 signed JWT with scrypt password hashing and auth rate limiting in local mode.
- **Authorization:** Endpoint-level `requireRole(...)` middleware plus resource-ownership checks (e.g., assigned volunteer for pickup/delivery, shelter coordinator for acknowledgement).
- **Input Validation & Sanitization:** Zod schemas on all request bodies/params/queries; HTML/control-character sanitization on user strings; strict filename sanitization preventing path traversal; strict CORS origin filtering in production/AWS mode.
- **Least-Privilege IAM (SAM Template):**
  - `WarmGridApiFunction`: scoped DynamoDB actions on `WarmGridTable` + GSIs, `s3:PutObject`/`s3:GetObject` on `EvidenceBucket/evidence/*`, `cognito-idp:AdminConfirmSignUp` on `WarmGridUserPool`, `bedrock:InvokeModel` on Bedrock models/profiles, `sns:Publish` on `WarmGridAlertsTopic`, `cloudwatch:PutMetricData` scoped to `WARMGRID/Operations`.
  - `ShortageMonitorFunction`: DynamoDB query/scan + `PutItem` (for saving notifications) on `WarmGridTable`, `sns:Publish` on `WarmGridAlertsTopic`, `cloudwatch:PutMetricData` scoped to `WARMGRID/Operations`.
- **Privacy:** Sensitive fields like `passwordHash` and raw private contact metadata are stripped from public/cross-role DTOs; evidence retrieval endpoints require authentication.
