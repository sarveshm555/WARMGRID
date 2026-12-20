# WARMGRID 3-Minute Demo Video Script

**Target Duration:** 2 minutes 50 seconds (strictly under 3:00)  
**Setup Before Recording:** Run `npm run dev` (`http://localhost:5173`), start logged out on `/` (Landing Page), and have a second browser tab or DevTools ready if showing API responses. Ensure the demo database is freshly seeded (`Profile & AWS -> Reset Simulated Demo Dataset` if needed).

---

### 0:00 – 0:25 | The Real-World Winter Relief Problem
- **Screen:** Landing Page (`http://localhost:5173/`)
- **Narration:**
  > "During North India winter cold waves, charities collect thousands of blankets and jackets—yet shelters still freeze overnight because donations sit idle at one hub while volunteers double-claim runs and deliveries go unverified. Meet **WARMGRID**: an AI-powered winter relief logistics platform built on serverless AWS so *every blanket reaches someone who needs it*."
- **Action:** Click **Sign In / Try Guided Demo**, click **Admin (Ops Director)** under *Simulated Demo Access* to sign in immediately.

---

### 0:25 – 0:50 | Command Dashboard & Live Shortage Alert
- **Screen:** Main Dashboard (`/dashboard`)
- **Narration:**
  > "Everything visible here is clearly badged as simulated winter-relief data. At a glance, coordinators see active cold-wave shelter requests, available vs. reserved stock, the Recharts supply-vs-demand breakdown, and an automated cold-wave deficit alert flagging severe shortages in sleeping bags and jackets."

---

### 0:50 – 1:20 | Shelter Demand & Donation Inventory
- **Screen:** Click **Shelter Needs** (`/shelters`) -> briefly show Rain Basera Yamuna Pushta Shelter's critical blanket request -> click **Donation Stock** (`/inventory`)
- **Narration:**
  > "Shelter coordinators submit structured needs with urgency and geo-coordinates, while collection hubs track verified donation batches by condition grade and optimistic lock version (`v3`). Notice every batch strictly tracks available, reserved, and distributed counts."
- **Action:** Optional quick `+5` stock adjustment on a batch to show optimistic lock incrementing cleanly (`v1 -> v2`).

---

### 1:20 – 1:50 | Intelligent Deterministic Resource Allocation
- **Screen:** Click **Allocation Engine** (`/allocations`)
- **Narration:**
  > "Rather than letting an AI hallucinate quantities, WARMGRID uses a transparent 100-point deterministic engine—weighting urgency, Haversine distance, stock fit, and local volunteer readiness. Every recommendation shows its exact score breakdown before any unit is touched."
- **Action:** Click **Reserve Atomically** on a top recommendation (e.g., reserving blankets for a shelter). Show the green confirmation banner with the created reservation and delivery assignment IDs.

---

### 1:50 – 2:15 | Concurrent Reservation Protection (Live Race Test)
- **Screen:** Stay on **Allocation Engine** (`/allocations`)
- **Narration:**
  > "What happens if two coordinators or volunteers try to claim the same stock simultaneously? Let's fire two concurrent reservation requests targeting the exact same inventory version."
- **Action:** Click **Test Concurrent Race (2x Reserve)**. Point directly to the green verification banner:
  > "Request A succeeds with `HTTP 201`, while competing Request B is atomically rejected with `HTTP 409 Conflict`—proving zero overselling under DynamoDB-style conditional transactions."

---

### 2:15 – 2:35 | Volunteer Delivery, Evidence & Shelter Receipt
- **Screen:** Click **Volunteers** (`/volunteers`) -> claim an open run (or show **Test Duplicate Claim Lock**) -> click **Delivery Tracking** (`/deliveries`)
- **Narration:**
  > "Volunteers claim runs atomically, confirm pickup, attach handover proof via presigned S3 upload URLs—or local verified storage in demo mode—and mark delivered. Once the shelter coordinator clicks **Acknowledge Receipt**, inventory shifts from reserved to distributed and shelter demand is marked fulfilled."
- **Action:** Click **Confirm Pickup** -> **Generate & Attach Demo Proof PNG** -> **Confirm Delivery** -> **Acknowledge Receipt**.

---

### 2:35 – 2:50 | Grounded AI Intelligence & Serverless AWS Architecture
- **Screen:** Click **AI Intelligence** (`/ai`) -> click **Shortage Forecast** -> briefly show **Profile & AWS** (`/settings`)
- **Narration:**
  > "In the AI Intelligence Centre, Amazon Bedrock summarizes shelter demand and forecasts deficits strictly from live database snapshots—with an automatic deterministic fallback offline. Behind the scenes, our AWS SAM template packages API Gateway, Lambda, DynamoDB single-table transactions, S3, Cognito, EventBridge shortage scans, SNS alerts, and CloudWatch."

---

### 2:50 – 3:00 | Closing Impact
- **Screen:** Back to **Dashboard** (`/dashboard`) or **Reports & Audit** (`/reports`)
- **Narration:**
  > "Every decision leaves an immutable audit trail. WARMGRID turns winter goodwill into verified warmth—fast, race-safe, and ready to scale on AWS. Thank you!"
