# WARMGRID Implementation Plan

## Execution Phases

### Phase 1: Environment Inspection, Research & Architecture (Current)
- Inspect workspace, Node.js, Git, AWS CLI, SAM CLI, and Docker availability.
- Verify AWS session status honestly (`aws sts get-caller-identity`).
- Author `docs/PRD.md`, `SYSTEM_ARCHITECTURE.md`, and `docs/IMPLEMENTATION_PLAN.md`.
- Initialize Git repository (`main` branch).

### Phase 2: Project Structure & Core Backend
- Configure root npm workspaces (`server`, `client`) and TypeScript tooling.
- Implement environment configuration (`server/src/config/env.ts`), shared domain types (`server/src/types/domain.ts`), validation/sanitization helpers, RBAC auth middleware, rate/security headers, and error handler.
- Implement deterministic allocation engine (`allocationEngine.ts`), notification service (`notificationService.ts`), and telemetry service (`telemetryService.ts`).

### Phase 3: Database Models, Repositories & APIs
- Implement `IRepository` contract, `LocalRepository` (persistent file-backed store with mutex-serialized atomic `TransactWrite` & `ConditionExpression` semantics), and `DynamoRepository` (AWS SDK v3 `DynamoDBDocumentClient` + `TransactWriteCommand`).
- Seed realistic simulated North India winter cold-wave demonstration data (`seed.ts`).
- Build all REST API route modules: `health`, `auth`, `dashboard`, `shelters`, `inventory`, `volunteers`, `allocations`, `deliveries`, `ai`, `reports`, `audit`.

### Phase 4: Frontend Application & All 11 User Workflows
- Scaffold React + Vite + TypeScript + Tailwind CSS + Framer Motion + Recharts + React Router in `client/`.
- Design refined humanitarian SaaS visual system (deep slate navy, crisp frost surfaces, warm amber/crimson urgency indicators, clean tabular typography, accessible contrast).
- Build all 11 functional pages:
  1. Landing Page
  2. Login & Registration (with clearly labeled simulated demo quick-sign-in cards)
  3. Main Dashboard (real metrics, Recharts visualizations, shortage banner, live feed)
  4. Shelter Management (org registration, requirement submission/editing, delivery confirmation, history)
  5. Donation Inventory (centre registration, donation batch intake, condition grades, stock adjustments, reservations, history)
  6. Volunteer Management (volunteer roster/registration, open assignments, atomic claim, live race-condition simulator)
  7. Resource Allocation (deterministic scoring workbench, score breakdown modal, atomic reservation action)
  8. Delivery Tracking (5-stage verification stepper, pickup confirmation, presigned/local evidence upload, shelter acknowledgement)
  9. AI Intelligence Centre (grounded shelter summaries, demand trends, allocation explainer, shortage risk alerts, live Bedrock vs. Deterministic Fallback badge)
  10. Reports & Analytics (Recharts category/urgency/fulfillment charts, audit trail table, CSV/JSON export)
  11. Profile & Settings (account details, role capabilities matrix, AWS runtime diagnostics, notification preferences)

### Phase 5: AWS Services & Infrastructure Integration
- Author `infrastructure/template.yaml` (AWS SAM) defining API Gateway HTTP API, Lambda handlers (`WarmGridApiFunction`, `ShortageMonitorFunction`), DynamoDB `WarmGridTable` with `GSI1`/`GSI2`, S3 `EvidenceBucket` with CORS and encryption, Cognito User Pool & Client, SNS Alert Topic, EventBridge 15-minute shortage monitor schedule, and CloudWatch alarms/log groups.
- Validate SAM template (`sam validate`).
- Verify AWS SDK v3 integrations (`DynamoDB`, `S3 Presigner`, `Cognito`, `SNS`, `CloudWatch`, `Bedrock Runtime`) and confirm local/cloud parity.

### Phase 6: AI Capabilities (Bedrock + Strands Agents SDK + Fallback)
- Integrate `@aws-sdk/client-bedrock-runtime` and `@strands-agents/sdk` (grounded tool-assisted agent with read-only DB state access).
- Implement deterministic grounded intelligence fallback ensuring zero hallucinations and full functionality offline.

### Phase 7: Comprehensive Testing & Debugging
- Backend Vitest unit & API integration tests:
  - Deterministic allocation scoring & priority classification
  - Concurrent inventory reservation race test (proving no overselling)
  - Concurrent volunteer duplicate claim test (proving `409 Conflict`)
  - Complete 13-step end-to-end relief workflow test
  - Auth, RBAC permissions, input validation, upload MIME/size rejection, AI fallback
- Frontend React Testing Library tests for critical UI workflows and simulated-data labeling.
- Live browser/API smoke testing on running server.

### Phase 8: Deployment Verification & Complete Documentation
- Attempt/report AWS credential readiness accurately (`aws login` status).
- Author `README.md`, `API_DOCUMENTATION.md`, `AWS_DEPLOYMENT.md`, `TESTING_REPORT.md`.

### Phase 9: Demo Preparation & Final Checklist
- Author `DEMO_SCRIPT.md` calibrated strictly to <= 3:00 with real working steps.
- Run final full test suite, TypeScript typechecks, Vite production build, and verify every checklist item.
