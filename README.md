# WARMGRID — AI-Powered Winter Relief Intelligence & Distribution Network

> **Tagline:** *Every blanket should reach someone who needs it.*  
> **Event:** WeMakeDevs Winter Hacks 2026 (Bharat Builds Tour #03 · in collaboration with AWS Builder Center)

WARMGRID transforms fragmented winter donation drives into a coordinated, race-safe, and verifiable distribution workflow connecting donation collection centres, winter shelters, last-mile volunteers, and administrators.

---

## 1. Problem Statement

During severe winter cold waves, humanitarian charities and municipal shelters face four recurring operational failures:

1. **Fragmented Supply Visibility:** Blankets and winter gear sit idle at one collection hub while nearby shelters face overnight cold-wave shortages.
2. **Concurrent Over-Allocation & Duplicate Claims:** Without atomic stock locking, two coordinators or volunteers claim the same supplies simultaneously, causing wasted dispatch trips and unfilled demand.
3. **Unverified Last-Mile Delivery:** Paper or messaging-group handovers leave no structured pickup timestamps, visual evidence, or shelter receipt confirmation.
4. **Ungrounded AI Summaries:** Generic AI assistants hallucinate stock counts or attempt unsafe inventory edits.

WARMGRID solves all four problems with a dual-runtime serverless AWS architecture, atomic conditional transactions, transparent deterministic allocation scoring, and database-grounded intelligence.

---

## 2. Product Overview & Key Features

- **Module A — Authentication & Role-Based Access Control (RBAC):** Supports `ADMIN`, `SHELTER_COORDINATOR`, `COLLECTION_MANAGER`, and `VOLUNTEER`. Uses Amazon Cognito JWT verification in AWS mode and signed JWT + `crypto.scryptSync` credentials in zero-config Local Demo Mode, with automatic phone PII masking for non-admin peers.
- **Module B — Shelter Management:** Register verified shelters with geo-coordinates and occupancy, submit/update supply requirements (`category`, `quantityRequested`, `urgency`, `notes`, `status`), inspect incoming deliveries, and acknowledge final receipt.
- **Module C — Donation Inventory Management:** Register collection centres, log donation batches with condition grades (`NEW`, `EXCELLENT`, `GOOD`, `FAIR`), adjust stock with optimistic version locking (`v1`, `v2`, ...), and track active reservations vs. completed distributions.
- **Module D — Volunteer Dispatch:** Browse available delivery runs, claim assignments atomically (`409 Conflict` duplicate-claim protection), and manage pickup/in-transit/delivery steps.
- **Module E — Deterministic Resource Allocation Engine:** Ranks `(requirement, inventoryBatch)` pairs out of 100 points (`Urgency 40 + Haversine Proximity 25 + Supply Fit & Condition 20 + Local Volunteer Readiness 15`), assigns priority (`P1_IMMEDIATE` to `P4_DEFERRED`), explains the score, and executes atomic inventory reservation.
- **Module F — AI Winter Relief Intelligence Centre:** Integrates Amazon Bedrock (`ConverseCommand`) with a strict read-only database snapshot and a deterministic grounded fallback covering Shelter Summaries, Demand Trends, Allocation Explanations, Operational Briefings, and Shortage Forecasts.
- **Module G — Delivery Verification & Custody Chain:** Enforced 5-step pipeline (`ASSIGNED -> PICKED_UP -> IN_TRANSIT -> DELIVERED -> ACKNOWLEDGED`) with backend-issued presigned Amazon S3 upload URLs (or local signed verification storage in demo mode), MIME/size validation (`PNG`, `JPEG`, `WEBP`, `PDF` <= 5 MB), and atomic shelter acknowledgement.

---

## 3. Architecture & AWS Services

See [SYSTEM_ARCHITECTURE.md](./SYSTEM_ARCHITECTURE.md) for the full Mermaid architecture diagram and DynamoDB single-table key schema (`PK`, `SK`, `GSI1`, `GSI2`).

| AWS Service | Role in WARMGRID | Local Reproducible Counterpart |
| :--- | :--- | :--- |
| **Amazon API Gateway (HTTP API)** | Public REST ingress (`/api/{proxy+}`) | Express HTTP server (`localhost:4000`) |
| **AWS Lambda** | `WarmGridApiFunction` (`serverless-http`) + `ShortageMonitorFunction` | Local Node/Express process + `/api/ai/shortage-scan` trigger |
| **Amazon DynamoDB** | Single-table storage + `TransactWriteCommand` / `ConditionExpression` | `LocalRepository` with mutex-serialized atomic transactions & optimistic locks |
| **Amazon S3** | Private `EvidenceBucket` + presigned `PUT`/`GET` delivery proof URLs | Verified local upload endpoint (`/api/deliveries/:id/evidence-upload`) |
| **Amazon Cognito** | User Pool authentication & role verification (`aws-jwt-verify`) | Scrypt password hashing + HS256 signed JWT |
| **Amazon SNS** | Critical shelter demand & shortage alerts (`PublishCommand`) | Persisted in-app notification center |
| **Amazon EventBridge** | 15-minute scheduled rule triggering `ShortageMonitorFunction` | On-demand shortage scan trigger & shared scan module |
| **Amazon CloudWatch** | Structured JSON logs, custom `WARMGRID/Operations` metrics, error alarm | Structured JSON logs & `/api/audit` diagnostics |
| **Amazon Bedrock** | Grounded intelligence synthesis (`@aws-sdk/client-bedrock-runtime`) | Deterministic DB-grounded intelligence fallback |

> **Architectural Note on Strands Agents SDK:** We evaluated `@strands-agents/sdk` (`1.29.0`) during Phase 1/2 and confirmed its peer dependencies pin `express ^5.1.0`, `zod ^4.5.4`, and heavy multi-provider WASM bundles (`cedar-wasm`, `dogwood-wasm`) that conflict with Express 4 + `serverless-http` + Zod 3 in AWS Lambda. To prioritize stability, bundle efficiency, and genuine Bedrock tool-free grounded synthesis, WARMGRID uses `@aws-sdk/client-bedrock-runtime` (`ConverseCommand`) directly alongside a deterministic fallback.

---

## 4. Project Structure

```text
WARMGRID/
├── client/                  # React 18 + Vite + TypeScript + Tailwind + Framer Motion + Recharts
├── server/                  # Node 22 + Express + TypeScript + AWS SDK v3 + Lambda handlers
├── infrastructure/          # AWS SAM template (template.yaml) & samconfig.toml
├── docs/                    # PRD.md & IMPLEMENTATION_PLAN.md
├── SYSTEM_ARCHITECTURE.md   # Architecture diagram, DynamoDB schema & security design
├── API_DOCUMENTATION.md     # Complete REST API reference
├── AWS_DEPLOYMENT.md        # Step-by-step SAM deployment & verification guide
├── TESTING_REPORT.md        # Verified unit, concurrency, integration, and build results
└── DEMO_SCRIPT.md           # 3-minute demonstration script
```

---

## 5. Quick Start (Local Zero-Config Demo Mode)

No AWS account or manual cloud configuration is required to run and evaluate the complete application.

### Prerequisites
- **Node.js** `20+` or `22+` (verified on `v22.12.0`)
- **npm** `10+`

### Installation & Startup
```bash
git clone <your-public-repo-url>
cd WARMGRID
npm install
cp .env.example .env
npm run dev
```
- **Frontend UI:** `http://localhost:5173`
- **Backend API:** `http://localhost:4000/api/health`

On first launch (`AUTO_SEED_DEMO=true`), WARMGRID seeds a realistic simulated North-India winter cold-wave scenario clearly badged **`SIMULATED DEMO DATA`** across all views. Quick sign-in demo cards are available directly on `/auth`:
- **Admin:** `admin@warmgrid.org` / `Admin@2026`
- **Shelter Coordinator:** `shelter@warmgrid.org` / `Shelter@2026`
- **Collection Manager:** `centre@warmgrid.org` / `Centre@2026`
- **Volunteer:** `volunteer@warmgrid.org` / `Volunteer@2026`

---

## 6. Environment Variables

All variables are documented in [`.env.example`](./.env.example):

| Variable | Default (`local`) | Description |
| :--- | :--- | :--- |
| `WARMGRID_MODE` | `local` | `local` (zero-config transactional store) or `aws` (DynamoDB/S3/Cognito/SNS) |
| `PORT` | `4000` | Express server port |
| `JWT_SECRET` | dev fallback | Signing secret for local JWTs (set 32+ chars in non-dev) |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed frontend origin |
| `AUTO_SEED_DEMO` | `true` | Seeds simulated cold-wave dataset when database is empty |
| `AWS_REGION` | `ap-south-1` | Target AWS region |
| `DYNAMODB_TABLE_NAME` | `WarmGridTable` | DynamoDB single-table name |
| `S3_EVIDENCE_BUCKET` | `""` | S3 bucket for presigned evidence uploads |
| `COGNITO_USER_POOL_ID` | `""` | Cognito User Pool ID |
| `COGNITO_CLIENT_ID` | `""` | Cognito App Client ID |
| `SNS_ALERTS_TOPIC_ARN` | `""` | SNS Topic ARN for critical operational alerts |
| `ENABLE_BEDROCK_AI` | `false` | Enables Amazon Bedrock Converse calls when `true` |
| `BEDROCK_MODEL_ID` | `apac.anthropic.claude-3-5-sonnet-20241022-v2:0` | Bedrock model/inference profile ID |
| `VITE_API_BASE_URL` | `http://localhost:4000/api` | API URL consumed by Vite frontend |

---

## 7. Deployment Instructions

See [AWS_DEPLOYMENT.md](./AWS_DEPLOYMENT.md) for the complete AWS SAM build, deployment, Bedrock model-access, and Cognito setup steps.

---

## 8. Testing

Run the full automated test suite and production builds:
```bash
npm run typecheck
npm test
npm run build
```
See [TESTING_REPORT.md](./TESTING_REPORT.md) for detailed test cases, concurrency race proofs, and exact observed pass results.

---

## 9. Security Considerations

- Zero AWS access keys or secret keys exist in source code or frontend bundles.
- All endpoints validate and sanitize inputs with Zod (`server/src/middleware/validate.ts`).
- File upload targets enforce strict MIME allowlists (`image/png`, `image/jpeg`, `image/webp`, `application/pdf`), filename sanitization, and a 5 MB size cap.
- Volunteer/user listings strip password hashes and mask phone numbers for non-admin peers.
- AWS SAM IAM policies follow least privilege scoped to specific table/index ARNs, `evidence/*` S3 prefixes, SNS topic ARN, and `WARMGRID/Operations` CloudWatch namespace.

---

## 10. Current Limitations & Future Scope

- **Live AWS Verification Status:** During build on this machine, `aws sts get-caller-identity` reported an expired `aws login` session (`Your session has expired. Please reauthenticate using 'aws login'`). Therefore, live AWS cloud deployment was not executed against an active AWS account during this build; `infrastructure/template.yaml` and all AWS SDK v3 integrations are validated and ready for `sam deploy` once authenticated.
- **Future Scope:** Offline-first volunteer PWA mode for low-connectivity winter zones, live GPS route telemetry, multi-region DynamoDB Global Tables, and automated SMS volunteer alerts via Amazon SNS / Pinpoint.

---

## 11. Credits & AI Coding Tools Used

- **AI Coding Tools:** Built with Google DeepMind Antigravity AI coding assistant (architecture planning, TypeScript full-stack generation, SAM IaC authoring, and automated test verification).
- **Third-Party Libraries:** React, Vite, TypeScript, Tailwind CSS, Framer Motion, Recharts, React Router, Lucide Icons, Express, Zod, Helmet, CORS, jsonwebtoken, serverless-http, aws-jwt-verify, AWS SDK for JavaScript v3 (`client-dynamodb`, `lib-dynamodb`, `client-s3`, `s3-request-presigner`, `client-cognito-identity-provider`, `client-sns`, `client-eventbridge`, `client-cloudwatch`, `client-bedrock-runtime`), Vitest, Supertest, React Testing Library.
