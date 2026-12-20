# WARMGRID REST API Documentation

Base URL (Local): `http://localhost:4000/api`  
Base URL (AWS API Gateway): `https://<api-id>.execute-api.<region>.amazonaws.com/api`

All protected routes require `Authorization: Bearer <token>`.

---

## 1. Health & Diagnostics

### `GET /api/health`
Public endpoint reporting runtime mode and configured AWS integrations (exposes zero secrets).
- **Response `200`:** `{ status: "ok", service: "warmgrid-api", mode: "local" | "aws", awsServicesConfigured: { dynamodb, s3, cognito, sns, bedrock }, timestamp }`

---

## 2. Authentication & Profile (Module A)

| Method | Path | Auth / Role | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register `SHELTER_COORDINATOR`, `COLLECTION_MANAGER`, or `VOLUNTEER` |
| `POST` | `/api/auth/login` | Public | Authenticate via Cognito (AWS) or local scrypt+JWT |
| `GET` | `/api/auth/me` | Authenticated | Fetch authenticated user profile & runtime mode |
| `PATCH` | `/api/auth/me` | Authenticated | Update name, city, phone, vehicleType, active status |
| `POST` | `/api/auth/reset-demo` | `ADMIN` (local only) | Restore simulated winter-relief demonstration dataset |

---

## 3. Dashboard & Analytics

| Method | Path | Auth / Role | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/dashboard/summary` | Authenticated | Live KPIs, supply vs. demand chart series, top recommendations, alerts, audit trail |
| `GET` | `/api/reports/overview` | Authenticated | Shelter fulfillment breakdown, collection centre utilization, urgency counts |
| `GET` | `/api/audit` | Authenticated | Audit events, operational notifications, telemetry logs, non-secret runtime flags |

---

## 4. Shelters & Requirements (Module B)

| Method | Path | Auth / Role | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/shelters` | Authenticated | List registered shelters |
| `POST` | `/api/shelters` | `ADMIN`, `SHELTER_COORDINATOR` | Register shelter (`name`, `city`, `address`, `latitude`, `longitude`, `capacity`, `currentOccupancy`, `contactName`) |
| `GET` | `/api/shelters/requirements` | Authenticated | Filterable list (`shelterId`, `status`, `urgency`, `category`) |
| `POST` | `/api/shelters/requirements` | `ADMIN`, `SHELTER_COORDINATOR` | Submit supply request; triggers SNS/alert on `CRITICAL` urgency |
| `PATCH` | `/api/shelters/requirements/:id` | `ADMIN`, `SHELTER_COORDINATOR` | Update requested quantity, urgency, notes, or cancel |

---

## 5. Donation Inventory & Centres (Module C)

| Method | Path | Auth / Role | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/inventory/centres` | Authenticated | List collection centres |
| `POST` | `/api/inventory/centres` | `ADMIN`, `COLLECTION_MANAGER` | Register collection centre |
| `GET` | `/api/inventory` | Authenticated | List inventory batches (`centreId`, `category`, `condition`) |
| `POST` | `/api/inventory` | `ADMIN`, `COLLECTION_MANAGER` | Add donation batch |
| `PATCH` | `/api/inventory/:id` | `ADMIN`, `COLLECTION_MANAGER` | Adjust available stock (`deltaAvailable`, `condition`, `expectedVersion`) |
| `GET` | `/api/inventory/reservations` | Authenticated | List inventory reservations (`RESERVED`, `CONSUMED`) |

---

## 6. Intelligent Resource Allocation (Module E)

### `GET /api/allocations/recommendations`
- **Auth:** Authenticated (`?category=...&requirementId=...`)
- **Behavior:** Runs deterministic 100-point scoring (`Urgency 40 + Proximity 25 + Sufficiency/Condition 20 + Volunteers 15`) and returns ranked recommendations with `breakdown`, `priority`, `explanation`, `inventoryVersion`, and `requirementVersion`.

### `POST /api/allocations/reserve`
- **Auth:** `ADMIN`, `COLLECTION_MANAGER`, `SHELTER_COORDINATOR`
- **Body:** `{ inventoryId, requirementId, quantity, expectedInventoryVersion?, expectedRequirementVersion?, assignVolunteerId? }`
- **Behavior:** Atomically executes conditional multi-record reservation (`availableQuantity >= quantity`, optimistic version lock). Creates `Reservation`, `DeliveryAssignment`, and `AuditEvent`.
- **Errors:** `409 Conflict` (`CONFLICT_INSUFFICIENT_STOCK` / `CONFLICT_OPTIMISTIC_LOCK` / `CONFLICT_EXCEEDS_DEMAND`) when concurrent callers race for limited stock.

---

## 7. Volunteers & Delivery Verification (Modules D & G)

| Method | Path | Auth / Role | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/volunteers` | Authenticated | List active volunteers (phone numbers masked for non-admin peers) |
| `POST` | `/api/volunteers/register` | Public | Register a new volunteer courier |
| `GET` | `/api/volunteers/assignments` | Authenticated | List delivery assignments (`?status=...&mine=true`) |
| `POST` | `/api/volunteers/assignments/:id/claim` | `VOLUNTEER`, `ADMIN` | Atomically claim open assignment (`409 CONFLICT_ALREADY_CLAIMED` on race) |
| `GET` | `/api/deliveries` | Authenticated | List all deliveries |
| `POST` | `/api/deliveries/:id/pickup` | Assigned `VOLUNTEER`, `ADMIN` | Confirm pickup (`ASSIGNED -> PICKED_UP`) |
| `POST` | `/api/deliveries/:id/in-transit` | Assigned `VOLUNTEER`, `ADMIN` | Mark in transit (`PICKED_UP -> IN_TRANSIT`) |
| `POST` | `/api/deliveries/:id/evidence-url` | Assigned `VOLUNTEER`, `ADMIN` | Validate MIME/size and return S3 presigned PUT URL (or local upload URL) |
| `PUT` | `/api/deliveries/:id/evidence-upload` | Assigned `VOLUNTEER`, `ADMIN` | Local demo binary evidence upload target |
| `GET` | `/api/deliveries/:id/evidence-access` | Authenticated | Return fresh 5-minute S3 presigned GET URL (`aws`) or authenticated local proof URL |
| `GET` | `/api/deliveries/:id/evidence-file` | Authenticated | Serve locally stored evidence file (`local` mode) |
| `POST` | `/api/deliveries/:id/evidence` | Assigned `VOLUNTEER`, `ADMIN` | Record uploaded evidence metadata on delivery |
| `POST` | `/api/deliveries/:id/deliver` | Assigned `VOLUNTEER`, `ADMIN` | Confirm delivery (requires attached evidence) |
| `POST` | `/api/deliveries/:id/acknowledge` | `SHELTER_COORDINATOR`, `ADMIN` | Final shelter receipt confirmation; moves stock `reserved -> distributed` and requirement `reserved -> fulfilled` |

---

## 8. AI Intelligence & Shortage Scan (Module F)

| Method | Path | Auth / Role | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/ai/insights` | Authenticated | Generate `SHELTER_SUMMARY`, `DEMAND_TRENDS`, `ALLOCATION_EXPLANATION`, `OPERATIONAL_BRIEFING`, or `SHORTAGE_FORECAST` via Bedrock or deterministic fallback |
| `POST` | `/api/ai/shortage-scan` | `ADMIN`, `COLLECTION_MANAGER`, `SHELTER_COORDINATOR` | Trigger EventBridge shortage check logic on demand |
