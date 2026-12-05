<div align="center">

# 🩸 RaktSetu

### *Connecting Blood Banks. Saving Every Unit.*

**An intelligent blood & platelet inventory, expiry-prediction and redistribution network that connects blood banks, hospitals and authorized transfer agents on one platform.**

![Status](https://img.shields.io/badge/status-hackathon%20prototype-D91E3F)
![Frontend](https://img.shields.io/badge/frontend-Next.js%2014-black)
![Backend](https://img.shields.io/badge/backend-FastAPI-009688)
![Database](https://img.shields.io/badge/database-SQLite-003B57)
![Language](https://img.shields.io/badge/UI%20language-JavaScript-F7DF1E)
![Python](https://img.shields.io/badge/python-3.11%2B-3776AB)
![AI](https://img.shields.io/badge/AI-Groq%20%7C%20offline%20mock-orange)
![Data](https://img.shields.io/badge/data-100%25%20synthetic-lightgrey)

</div>

> ⚠️ **Prototype notice:** RaktSetu is a 24-hour prototype built on **synthetic data**. TTI screening results, temperature readings, OTPs, SBTC notifications and payments are all **simulated and visibly labelled as such**. It is **not** a live clinical or regulatory service. Blood compatibility, screening, storage, transport, licensing and inter-bank transfer rules must be validated against current applicable standards and authorized procedures before any real-world use.

---

## 📑 Table of Contents

1. [Overview](#-overview)
2. [Problem Statement](#-problem-statement)
3. [National Healthcare Context](#-national-healthcare-context)
4. [Our Solution](#-our-solution)
5. [Key Features](#-key-features)
6. [User Roles & Workflows](#-user-roles--workflows)
7. [System Architecture](#-system-architecture)
8. [Tech Stack](#-tech-stack)
9. [Project Structure](#-project-structure)
10. [Core Algorithms & Business Logic](#-core-algorithms--business-logic)
11. [Data Model](#-data-model)
12. [Backend (FastAPI)](#-backend-fastapi)
13. [Frontend (Next.js)](#-frontend-nextjs)
14. [AI Layer](#-ai-layer)
15. [Getting Started](#-getting-started)
16. [Environment Variables](#-environment-variables)
17. [Running Tests](#-running-tests)
18. [Demo Script](#-demo-script-45-minutes)
19. [Synthetic Seed Data](#-synthetic-seed-data)
20. [Safety, Compliance & Ethics](#-safety-compliance--ethics)
21. [Business Model](#-business-model-illustrative)
22. [Implementation Roadmap & Status](#-implementation-roadmap--status)
23. [Assumptions & Known Limitations](#-assumptions--known-limitations)
24. [Future Scope](#-future-scope)
25. [Troubleshooting](#-troubleshooting)
26. [Contributing](#-contributing)
27. [License](#-license)
28. [References](#-references)
29. [Acknowledgements](#-acknowledgements)

---

## 🌟 Overview

**RaktSetu** (Sanskrit/Hindi: *rakt* = blood, *setu* = bridge) is an **intelligence layer that sits above licensed blood banks**. It does not replace existing systems such as e-RaktKosh or a bank's BBMS. Instead, it adds the capabilities those systems do not focus on:

- 🔮 **Predicts** demand and identifies which units will **expire unused**
- 🔁 **Recommends** Swap / Give / Take-Back / Do-Nothing so surplus stock reaches the place that can use it
- 📒 Maintains a **fair, unit-based digital ledger** between banks (credits are in units, never money)
- 🏥 Lets **hospitals** search, rank and request blood from nearby banks
- 🚚 Dispatches **authorized human transfer agents** with QR pickup, temperature verification and OTP-confirmed delivery
- 📄 Generates a **Transfer Compliance Manifest** and a full **audit trail** for every movement
- 🤖 Offers a **tool-grounded AI assistant** (chat, voice, multilingual) that explains decisions but **never** executes a transfer

**Guiding principles**

| Principle | What it means in RaktSetu |
|---|---|
| 👤 **Human in the loop** | AI proposes, solvers validate, **a human approves every transfer**. Nothing executes automatically. |
| 🔢 **Tool-grounded AI** | Every number the AI states comes from a tool/database result. It never invents stock, expiry or distance. |
| 🚫 **Blood is never sold** | The platform charges for software and delivery only, never for blood. |
| 🧪 **Honest simulation** | Prototype-only interactions are clearly labelled simulated. |
| 🛡️ **Safety first** | Compatibility, shelf-life-on-arrival, temperature and TTI checks gate every recommendation. |

---

## ❗ Problem Statement

Blood is one of the most critical resources in healthcare, yet ensuring the **right blood component** is available at the **right place** and at the **right time** remains a major challenge.

### 1. Wastage of short-shelf-life components
Blood banks must keep enough stock for emergencies and unpredictable demand. Components such as **platelets (≈ 5-day shelf life)** are particularly vulnerable: demand fluctuates, so it is hard to decide how much stock each bank really needs.

### 2. Surplus here, shortage there
Because banks usually manage inventory **independently**, surplus at one location is not easily visible to others. Usable units **expire in one place while patients face shortages elsewhere**.

### 3. Poor visibility
There is limited visibility into inventory levels, expiry dates and changing demand across banks. Without forecasting and coordination, banks struggle to know:
- which units are **at risk of expiry**,
- **when** to replenish,
- **where** surplus could be put to better use.

### 4. Hospital-side friction
When a hospital needs blood from an external bank, staff must manually identify sources, phone individual banks, verify stock, submit requisitions, coordinate approvals and arrange transport. Even after a source is found, **safe transfer and tracking** needs coordination between multiple parties.

> **Central problem:** *The inefficient management and distribution of available blood inventory, which causes avoidable wastage at some locations and shortages at others.*

### What needs to be addressed

- ✅ Improve visibility of available components and expiry dates across connected banks
- ✅ Predict future demand and flag shortages before they occur
- ✅ Identify surplus and at-risk-of-expiry units so they can be used or redistributed in time
- ✅ Coordinate redistribution between banks via suitable exchanges and transfers
- ✅ Help hospitals discover nearby banks and submit requests efficiently
- ✅ Let banks review, approve or reject requests and coordinate authorized transport
- ✅ Maintain documentation and track transfers from origin to final receipt
- ✅ Provide inventory insights and alerts for better decisions

---

## 🇮🇳 National Healthcare Context

In **April 2026**, the Union Health Ministry and the **National AIDS Control Organisation (NACO)** conducted a nationwide review of blood transfusion services and emphasized **universal access to safe blood by December 2026**. The roadmap highlighted:

- **100% onboarding** of blood centres onto **e-RaktKosh** and **Blood Bank Management Systems (BBMS)**
- **Real-time inventory updates**
- **Improved traceability**

**How RaktSetu complements this:** national digital infrastructure gives *inventory visibility*. RaktSetu builds on it by focusing on what comes next: **predicting expiry risk, identifying surplus and facilitating timely, safe redistribution between connected banks.**

---

## 💡 Our Solution

RaktSetu unifies **real-time inventory visibility, expiry monitoring, demand forecasting and coordinated blood transfers** in one network:

```
 DETECT  ──►  MATCH  ──►  APPROVE  ──►  MOVE  ──►  DELIVER  ──►  SETTLE
 forecast     solver       human         agent       QR + temp     ledger
 + FEFO sim   proposes     approves      assigned    + OTP         credits
              swap/give    every move
```

1. **Detect** – Forecast + FEFO simulation finds units that would expire unused.
2. **Match** – A solver proposes swap/give moves; hospital search ranks banks.
3. **Approve** – A human approves. AI never executes on its own.
4. **Move** – A human agent (or partner-courier, or phone fallback) is assigned.
5. **Deliver** – QR scan at pickup, temperature verification, OTP at handover.
6. **Settle** – The ledger credits the giver; the receiver owes units back.

**Demo headline result:** in the seeded scenario, **Bank A** holds 4 platelet units with ~2 days left against ~1 unit/day demand. With the optimizer **OFF** → **2 units wasted**. With the optimizer **ON** → **0 wasted**, ledger shows **+2 credit** for Bank A.

---

## ✨ Key Features

### 🏦 Blood-Bank Features
| Feature | Description |
|---|---|
| Inventory management | View/update units by blood group, component, expiry, daily consumption and minimum safety stock |
| Unit traceability | Unique unit ID, `origin_site_id`, current site, component, ABO/Rh, expiry, TTI status, lifecycle status |
| Expiry tracking | Remaining shelf life, colour-coded warnings, at-risk-of-expiry identification |
| Stock freshness monitoring | `last_updated` per site; stock not refreshed in **12 h** is visibly flagged |
| Smart recommendations | Swap / Give / Take-Back / Do-Nothing with a plain-language explanation and waste before→after |
| Human approval | Approve, decline or partially approve; **dual-bank approval for swaps** |
| Incoming requests | Accept, partially accept or decline hospital requests |

### 🧠 Intelligence & Optimization
| Feature | Description |
|---|---|
| Demand forecasting | 1–7 day per-site forecast using a pandas moving average with weekday pattern |
| Shortage detection | Compares available stock with forecast demand and minimum safety stock |
| Wastage prediction | Day-by-day FEFO consumption simulation estimates units that will expire before use |
| Stale-data guardrail | 12-hour configurable rule; stale sites are flagged (“Stock update required to unlock swaps”) |
| Compatibility validation | ABO/Rh donor→recipient matrix, component match, arrival shelf-life floor, travel time, safety stock |
| FEFO | First-Expiry-First-Out; freshest-first when a request is flagged *fresh-only* |
| Scarcity allocation | Greedy max-coverage: **emergency → neonatal/fresh-only → routine**, then earliest needed-by |

### 📒 Ledger & Transfers
- Digital ledger: creditor/debtor, component-wise credits, **30-day** repayment deadline, overdue detection
- Claim / repay / settle workflows
- Transfer requests with source, destination, units, type, requester, approver and status
- Fee: **₹400 per transfer** (software + delivery) – never for blood

### 🏥 Hospital Features
| Feature | Description |
|---|---|
| Dashboard | Nearby banks, components, groups, quantities, expiry, freshness, distance, ETA |
| Blood search | Component, blood group, quantity, urgency, required-by time, fresh-only |
| Smart bank ranking | Ranks by availability, distance, shelf life and travel time |
| Request system | Emergency prioritization; approval / partial approval / rejection; collection or agent delivery |
| Request tracking | **Sent → Approved → Agent Assigned → Picked Up → In Transit → Delivered → Closed** |
| Return management | Return unused valid units; transport/quality checks gate re-entry to usable inventory |
| Voice availability query | Spoken question → spoken answer (browser Web Speech API) |

### 🚚 Transfer-Agent Features
- On-demand agent requests for bank↔bank, bank→hospital and return transfers
- Agent availability, shift status, location, vehicle
- **Nearest suitable-agent assignment** with fallback chain: human agent → partner courier → phone/manual
- Task cards with pickup/drop-off, unit details and countdown ring
- **QR pickup verification** (mock QR) → records pickup time
- **Temperature verification** – compares reading against component-specific range, sets `temp_ok`; failures **quarantine** units
- **OTP delivery confirmation** – wrong OTP is always rejected
- Failed-delivery handling with coordinator notification

### 📄 Compliance & Audit
- **Transfer Compliance Manifest** – transfer ID, origin/destination, unit IDs, component, group, TTI status & report ref, required temperature range, actual temperature log, agent details, handover confirmation
- **SBTC bulk-transfer intimation record** (simulated) – status, date, reference, acknowledgement. *Generating a manifest does not submit a notification.*
- **Audit trail** – requester, approver, units, agent, timestamps, QR, temperature, OTP, manifest and notification references

### 📊 Admin / Coordinator Dashboard
- Connected banks & hospitals, available units, units approaching expiry, shortages, active transfers, pending requests, agent availability
- Interactive **map** (Leaflet) with banks, hospitals, agents and transfer routes
- Inventory colour states: healthy · approaching expiry · critical · stale · unavailable · quarantined
- Wastage & shortage analytics, response/delivery time
- **Before/After simulation** (optimizer OFF vs ON) with an animated impact counter
- **Impact calculation** with clearly labelled synthetic assumptions
- **AI Agents page** with autonomy levels and a **kill switch** per agent

### 🤖 AI Assistant (optional)
- Chatbot with live tool-call trace and role-aware suggestions
- Intent classification, slot extraction (site, component, blood group, units)
- Free text / voice → structured request (intake)
- Forecast explainer, allocation explainer, dispatch brief, negotiator, watchdog, daily briefing
- Multilingual UI/briefing support (pre-translated static safety templates)
- Works **fully offline** in `mock` mode

---

## 👥 User Roles & Workflows

The prototype uses a **simple role switcher** (no authentication infrastructure).

| Role | Tab | What they do |
|---|---|---|
| **Blood bank staff** | Blood Bank | Update stock, review expiry risk, approve/decline AI & solver recommendations, handle hospital requests |
| **Hospital staff** | Hospital | Search blood, rank banks, send requests, track status, confirm delivery via OTP, return unused units |
| **Transfer agent** | Agent | Accept/decline tasks, scan QR, log temperature, deliver with OTP |
| **Coordinator / Admin** | Admin | Network pulse, stuck tasks, ledger, audit, AI agents, impact, manifests |
| **Everyone** | Overview / Manifest | Landing story, live network tiles, printable manifests |

### Hospital request lifecycle

```mermaid
stateDiagram-v2
    [*] --> Sent
    Sent --> Approved: Bank accepts
    Sent --> PartiallyApproved: Bank partially accepts
    Sent --> Rejected: Bank declines / 30s timeout (simulated)
    Rejected --> Sent: Auto-offer to next ranked bank
    Approved --> AgentAssigned
    PartiallyApproved --> AgentAssigned
    AgentAssigned --> PickedUp: QR verified
    PickedUp --> InTransit: Temperature OK
    PickedUp --> Quarantined: Temperature FAILED
    InTransit --> Delivered: OTP confirmed
    Delivered --> Closed: Inventory + ledger updated
    Quarantined --> [*]
    Closed --> [*]
```

---

## 🏗 System Architecture

### High-level view

```mermaid
flowchart LR
    subgraph Client["Browser · Next.js 14 (App Router, JavaScript)"]
        UI["Views: Overview · Bank · Hospital · Agent · Admin · Manifest"]
        MAP["Leaflet map / 3D (lazy, ssr:false)"]
        VOICE["Web Speech API (STT + TTS)"]
    end

    subgraph Next["Next.js server :3000"]
        RW["Rewrite /api/* → :8000"]
    end

    subgraph API["FastAPI · Uvicorn :8000"]
        ROUTES["REST routes + SSE /api/stream"]
        LOGIC["logic.py · forecast, simulate, propose, allocate, rank, assign"]
        AI["ai_service.py · intents, tools, verifier, templates"]
        STORE["store.py · SQLAlchemy models"]
    end

    DB[("SQLite · app.db")]
    GROQ["Groq API (optional) · llama-family LLM / STT"]

    UI --> RW --> ROUTES
    MAP --> RW
    VOICE --> UI
    ROUTES --> LOGIC
    ROUTES --> AI
    ROUTES --> STORE --> DB
    LOGIC --> STORE
    AI -. "AI_MODE=live" .-> GROQ
    AI -- "AI_MODE=mock (default)" --> AI
    ROUTES -- "SSE version bump" --> UI
```

### End-to-end transfer sequence

```mermaid
sequenceDiagram
    autonumber
    participant S as Solver / AI
    participant B as Bank staff (human)
    participant P as Partner bank
    participant C as Coordinator
    participant A as Transfer agent
    participant H as Receiving site
    participant L as Ledger & Audit

    S->>B: Recommend Swap / Give (explained, waste before→after)
    B->>S: Approve (human decision)
    alt Swap
        S->>P: Pending partner approval
        P->>S: Partner approves (units move FEFO, expiry unchanged)
    end
    C->>L: Generate Transfer Manifest (+ simulated SBTC record)
    C->>A: Assign nearest suitable agent (or courier / phone fallback)
    A->>A: Scan unit QR → verify unit ID → pickup time
    A->>A: Log temperature → temp_ok (fail ⇒ quarantine)
    A->>H: Deliver
    H->>A: Share OTP (wrong OTP rejected)
    A->>L: Delivery confirmed → inventory moved, ledger updated, audit written
```

### Layered design

| Layer | Responsibility |
|---|---|
| **Presentation** | Next.js views, Tailwind styling, Framer Motion animations, Recharts, Leaflet maps, sonner toasts |
| **API** | FastAPI routes, pydantic validation, SSE push channel |
| **Domain logic** | Pure, testable functions in `backend/logic.py` (no I/O) |
| **AI** | Intent routing → tool execution → templated/LLM phrasing → **numeric verifier** |
| **Persistence** | SQLAlchemy models over a single SQLite file |

### Real-time updates
`GET /api/stream` is a **Server-Sent Events** endpoint. Every mutation bumps a version counter; the frontend refreshes on each event with a **15-second polling fallback**. Open two browser windows to watch both update live.

---

## 🧰 Tech Stack

### Frontend
| Area | Technology |
|---|---|
| Framework | **Next.js 14.2 (App Router)** + **React 18** — *JavaScript only* (`.js/.jsx`, `jsconfig.json` alias `@/*`) |
| Styling | **Tailwind CSS 3**, PostCSS, Autoprefixer, custom glassmorphism theme |
| Animation | **Framer Motion** |
| Icons / Toasts | `lucide-react`, `sonner` |
| Charts | **Recharts** |
| Maps | **Leaflet** + `react-leaflet` (dynamic import, `ssr:false`) |
| 3D | `three` + `@react-three/fiber` + `@react-three/drei` (lazy, `ssr:false`) |
| Forms / Validation | `react-hook-form`, `zod` |
| Command palette | `cmdk` |
| Theming | `next-themes` + custom dark mode |

### Backend
| Area | Technology |
|---|---|
| Framework | **FastAPI 0.115** + **Uvicorn 0.30** |
| ORM / DB | **SQLAlchemy 2.0** + **SQLite** |
| Forecasting | **pandas 2.2** (rolling moving average) |
| Validation | **pydantic 2.9** |
| AI | Official **`groq`** SDK (optional), deterministic offline mock |
| Testing | **pytest**, httpx |
| Misc | `python-multipart` |

### Tooling
`concurrently` (single-command dev), `Makefile`, `dev.bat` (Windows), Node test script for chat (`scripts/test-chat.mjs`).

---

## 📂 Project Structure

```
RaktSetu/
├── backend/
│   ├── app.py              # FastAPI app: all /api routes, SSE stream, /api/ai/*
│   ├── logic.py            # Pure domain logic: simulate, forecast, propose, allocate, rank_banks, assign_agent
│   ├── store.py            # SQLAlchemy models + session/audit helpers
│   ├── seed.py             # Synthetic demo/random scenarios (real Bengaluru coordinates)
│   ├── ai_service.py       # Intent routing, tool calls, templates, verifier, Groq client, mock mode
│   ├── knowledge.md        # Static chatbot knowledge (glossary, flows, cold-chain rules)
│   ├── requirements.txt
│   └── tests/
│       └── test_logic.py   # Core logic tests (pytest or plain python runner)
│
├── frontend/
│   ├── app/
│   │   ├── layout.jsx
│   │   ├── page.jsx        # App shell: top nav / role switcher, SSE listener, reset, theme
│   │   └── globals.css
│   ├── components/
│   │   ├── api.js          # Fetch wrapper + helpers (daysLeft, speak, …)
│   │   ├── ui.jsx          # Shared UI primitives (GlassCard, Btn, Chip, Skeleton, NumberTicker)
│   │   ├── StatusPill.jsx · StepTracker.jsx · BloodBag.jsx · Hero3DBag.jsx
│   │   ├── ImpactCounter.jsx · RouteMap.jsx · ChatWidget.jsx · i18n.js · leafletIcon.js
│   │   └── views/
│   │       ├── LandingView.jsx   # Overview / story
│   │       ├── BankView.jsx      # Bank dashboard & recommendations
│   │       ├── HospitalView.jsx  # Find blood, rank, request, track, OTP
│   │       ├── AgentView.jsx     # Tasks, QR, temperature, OTP
│   │       ├── CoordView.jsx     # Admin dashboard, KPIs, analytics
│   │       ├── ManifestView.jsx  # Transfer Compliance Manifest
│   │       ├── LedgerView.jsx · MapView.jsx · ImpactView.jsx
│   │       ├── AIAssistant.jsx · DemoView.jsx · Network3D.jsx
│   ├── next.config.mjs     # Rewrites /api/* → http://localhost:8000/api/*
│   ├── tailwind.config.js · postcss.config.js · jsconfig.json
│   └── package.json
│
├── scripts/
│   └── test-chat.mjs       # Chatbot smoke test (mock / live)
├── .env.example            # Copy to .env
├── Makefile · dev.bat · package.json   # One-command runners
└── README.md
```

---

## ⚙️ Core Algorithms & Business Logic

All domain rules live in [`backend/logic.py`](backend/logic.py) as **pure functions**, so they are fast to test and easy to audit.

### 1. Shelf-life constants

| Component | Shelf life (synthetic) | Minimum shelf life on arrival | Transport range |
|---|---|---|---|
| Platelets | 5 days | **1.5 days (36 h)** (policy target 48 h) | **20–24 °C, agitated, never refrigerated** |
| Red cells | 35 days | **5 days** | **2–6 °C cold chain** |

> The 36 h platelet floor is a deliberate prototype choice so the seeded demo move (≈ 2 h travel, ~46 h remaining on arrival) remains valid. The 48 h policy target is documented and configurable.

### 2. ABO/Rh compatibility matrix

| Recipient | Acceptable donor groups |
|---|---|
| O− | O− |
| O+ | O−, O+ |
| A− | A−, O− |
| A+ | A−, A+, O−, O+ |
| B− | B−, O− |
| B+ | B−, B+, O−, O+ |
| AB− | AB−, A−, B−, O− |
| AB+ | all eight groups |

### 3. Travel-time model
- Distance: **Haversine** great-circle distance between sites
- Travel days = `km / 20 km/h / 24 + 2 h handling / 24` (assumed city speed 20 km/h)

### 4. Wastage simulation (`simulate`)
Day-by-day **FEFO** consumption of a site's units against its daily demand: expired units are counted as wasted, demand consumes the oldest units first, and unmet demand is counted as shortage. Returns `wasted`, `used`, `shortage`, `remaining`.

### 5. Demand forecast (`forecast`)
Builds a synthetic 14-day history with a weekday/weekend pattern, takes a **7-day rolling mean** with pandas, and projects 1–7 days with a weekend multiplier. (A simple moving average, intentionally **not** real ML.)

### 6. Smart redistribution (`propose`)
For each bank with simulated 7-day waste:
1. For every other bank, compute distance and travel time.
2. Select movable units (same component, **remaining shelf − travel ≥ arrival floor**).
3. Simulate the **destination** with and without the moved units.
4. Check **source safety stock** is not violated.
5. Compute **waste avoided** at the source; skip if ≤ 0.
6. Classify as **Give** (destination has a forecast shortage) or **Swap** (otherwise).
7. Rank by waste avoided and return the top recommendations with a plain-language explanation.

### 7. Scarcity allocation (`allocate`)
Greedy max-coverage under scarcity:
- Priority: **emergency → neonatal/fresh-only → routine**, then earliest `needed_by`
- Oldest-first (FEFO) unless fresh-only (freshest-first)
- Never moves `needs_fresh`-flagged stock; enforces arrival shelf-life floors
- Returns assignments, unmet demand and **per-line reasoning** the AI can explain

### 8. Smart bank ranking (`rank_banks`)
Filters banks to eligible units (component, compatibility, shelf life after travel), then ranks by **availability (desc) → distance (asc)**, and attaches nearest expiry, ETA, last-updated and a **stale flag (> 12 h)**.

### 9. Agent assignment (`assign_agent`)
1. Nearest **on-shift human** agent whose `pickup ETA + leg time ≤ 6 h`
2. Else **partner courier**
3. Else **phone / requester's own person** fallback

### 10. Transport & delivery safety rules
- **Temperature fail** → `temp_ok = false`, units set to `quarantined`, transfer set to `quarantined_review` — never returned to usable inventory.
- **Wrong OTP** → HTTP 400 *“Wrong OTP — rejected”*.
- **Already-delivered task** → HTTP 409.
- **Swap** requires **dual-bank approval** before units move; units move **FEFO without resetting expiry**.

---

## 🗄 Data Model

SQLite via SQLAlchemy ([`backend/store.py`](backend/store.py)).

| Table | Purpose | Notable columns |
|---|---|---|
| `sites` | Banks, hospitals, storage | `type`, `lat`, `lng`, `daily_demand`, `safety_stock`, **`last_updated`** |
| `users` | Role + site association (role switcher) | `role`, `site_id`, `language` |
| `units` | Individual unit traceability | `origin_site_id`, `site_id`, `component`, `abo_rh`, `expires_at`, `status`, `needs_fresh`, **`tti_cleared`**, **`tti_report_ref`** |
| `requests` | Hospital blood requests | `urgency`, `needed_by`, `delivery_mode`, `needs_fresh`, `source` (form/text/voice/chat) |
| `transfers` | Transfer transactions | `type`, `status`, `partner_approved`, `proposed_by` (human/ai), `fee`, **`manifest_id`**, **`sbtc_intimation_status`**, **`sbtc_reference`** |
| `agents` | Agent identity & availability | `kind` (human/partner courier), `status`, `last_lat/lng`, `vehicle` |
| `tasks` | Pickup → transport → delivery workflow | `qr_confirmed`, `otp`, `progress`, **`temp_ok`**, **`temperature_log_ref`** |
| `ledger` | Credits, debts, repayments, settlements | `creditor`, `debtor`, `units`, `paid_units`, `due_by`, `status` |
| `manifests` | Generated transfer documentation | `unit_ids_json`, `tti_report_ref`, `required_temp_range`, `actual_temp_log`, `handover_status` |
| `temperature_logs` | Transport temperature history | `reading_c`, `required_range`, `temp_ok`, `recorded_at` |
| `notifications` | SBTC intimation records (simulated) | `status`, `reference_no`, `acknowledgement` |
| `stock_events` | Inventory event history | `event_type`, `quantity`, `detail`, `ts` |
| `ai_actions` | AI proposals & approvals | `agent_name`, `tool_calls_json`, `proposal_json`, `status` |
| `audit_log` | Append-only audit trail | `actor`, `action`, `entity`, `detail`, `ts` |

**Unit status values:** `available` · `reserved` · `transferred` · `quarantined` · `discarded` (plus `expired` in seed data)

### Entity relationships

```mermaid
erDiagram
    SITES ||--o{ UNITS : holds
    SITES ||--o{ REQUESTS : "hospital raises"
    SITES ||--o{ TRANSFERS : "from / to"
    REQUESTS ||--o| TRANSFERS : fulfilled_by
    TRANSFERS ||--o| TASKS : "has delivery task"
    TRANSFERS ||--o| MANIFESTS : documented_by
    TRANSFERS ||--o| NOTIFICATIONS : "SBTC record"
    TRANSFERS ||--o{ LEDGER : creates
    AGENTS ||--o{ TASKS : performs
    TASKS ||--o{ TEMPERATURE_LOGS : records
```

---

## 🔌 Backend (FastAPI)

### Run only the API
```bash
python -m uvicorn backend.app:app --port 8000 --reload
```
Interactive docs: **http://localhost:8000/docs** (Swagger UI) and **/redoc**.

The database is created and **seeded automatically on first start**. Use `POST /api/reset` to reseed.

### API reference

<details>
<summary><b>Sites, inventory & forecasting</b></summary>

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/sites` | List banks/hospitals with freshness |
| POST | `/api/sites/{sid}/refresh` | Mark a site's stock as freshly updated |
| GET | `/api/units` | List units (filterable) |
| POST | `/api/units` | Add a unit |
| POST | `/api/units/{uid}/status` | Change unit status |
| GET | `/api/stock-history` | Stock event history |
| GET | `/api/forecast` | 1–7 day demand forecast |
</details>

<details>
<summary><b>Recommendations, allocation & ledger</b></summary>

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/recommendations` | Swap/Give recommendations with explanation |
| POST | `/api/recommendations/approve` | Human approves a recommendation |
| POST | `/api/recommendations/decline` | Human declines |
| POST | `/api/transfers/{tid}/partner-approve` | Partner bank approves a swap |
| POST | `/api/allocation/run` | Run scarcity allocation |
| POST | `/api/allocation/approve` | Approve allocation |
| GET | `/api/ledger` | Credits/debts & overdue flags |
| POST | `/api/ledger/{lid}/repay` | Record repayment |
| POST | `/api/ledger/claim` | Claim a credit (Take Back) |
| POST | `/api/ledger/settle/{lid}` | Settle a ledger entry |
</details>

<details>
<summary><b>Hospital requests</b></summary>

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/requests/rank` | Rank banks for a request |
| GET | `/api/hospital/availability` | Availability for hospital search |
| POST | `/api/requests` | Submit a request |
| GET | `/api/requests` | List/track requests |
| POST | `/api/requests/{rid}/accept` | Bank accepts |
| POST | `/api/requests/{rid}/partial` | Bank partially accepts |
| POST | `/api/requests/{rid}/decline` | Bank declines (auto-offer to next bank) |
</details>

<details>
<summary><b>Transfers, agents & tasks</b></summary>

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/transfers` | List transfers |
| POST | `/api/transfers/request-agent` | Request an agent |
| GET | `/api/agents` | List agents |
| POST | `/api/agents/{aid}/shift` | Toggle shift status |
| GET | `/api/tasks` | List tasks |
| POST | `/api/tasks/{tid}/accept` · `/decline` | Agent accepts/declines |
| POST | `/api/tasks/{tid}/status` | Update status |
| POST | `/api/tasks/{tid}/qr-confirm` | QR pickup verification |
| POST | `/api/tasks/{tid}/temperature` | Log temperature, set `temp_ok` |
| POST | `/api/tasks/{tid}/otp-confirm` | OTP delivery confirmation |
| GET | `/api/temperature-logs` | Temperature history |
</details>

<details>
<summary><b>Compliance, analytics & system</b></summary>

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/manifests` | List manifests |
| POST | `/api/transfers/{trid}/manifest` | Generate Transfer Compliance Manifest |
| POST | `/api/simulate` | Before/after (optimizer OFF vs ON) |
| GET | `/api/impact` | Impact numbers & revenue assumptions |
| GET | `/api/scenarios` · POST `/api/scenarios/{name}` | List/load scenarios |
| POST | `/api/reset` | Reseed demo data |
| GET | `/api/overview` | Admin KPIs |
| GET | `/api/audit` | Audit trail |
| GET | `/api/stream` | **SSE** live updates |
</details>

<details>
<summary><b>AI endpoints</b></summary>

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/ai/chat` · GET `/api/ai/chat/stream` | Chatbot (JSON / streaming) |
| POST | `/api/ai/parse-request` | Free text → structured request |
| POST | `/api/ai/explain-forecast` | Plain-language forecast reasons |
| POST | `/api/ai/allocate-explain` | Explain an allocation |
| POST | `/api/ai/dispatch-brief` | Dispatch brief |
| POST | `/api/ai/negotiate` | Draft next-bank message |
| GET | `/api/ai/briefing` · `/api/ai/watchdog` | Daily briefing & alerts |
| POST | `/api/ai/transcribe` · `/api/ai/speak` · `/api/ai/voice-intent` | Voice helpers |
| GET | `/api/ai/agents` | AI agent registry |
| POST | `/api/ai/agents/{name}/autonomy` · `/kill` | Autonomy / kill switch |
| GET | `/api/ai/actions` · POST `/api/ai/actions/{aid}/approve` | AI action log & approval |
</details>

---

## 🎨 Frontend (Next.js)

### Run only the frontend
```bash
cd frontend
npm install
npm run dev        # http://localhost:3000
```

### Highlights
- **App-shell** (`app/page.jsx`) with a role/section switcher: **Overview · Blood Bank · Hospital · Agent · Admin · Manifest**
- **API proxy:** `next.config.mjs` rewrites `/api/*` to `http://localhost:8000/api/*`, so the browser never deals with CORS or ports.
- **Live updates:** `EventSource('/api/stream')` plus a 15 s polling fallback; a global `tick` re-fetches data in each view.
- **Heavy components lazy-loaded:** Leaflet maps and the 3D blood bag are dynamically imported with `ssr:false`.
- **Design system:** RaktSetu crimson (`#D91E3F`) light theme, glass cards, animated number tickers, status pills, step trackers, dark-mode toggle.
- **Demo-friendly:** one-click **Reset** button restores the seeded scenario.

---

## 🤖 AI Layer

> *AI proposes (with tool-grounded numbers), solvers validate, humans approve.*

### Pipeline

```mermaid
flowchart LR
    Q["User question / voice"] --> I["Intent classifier<br/>(rules + fast LLM)"]
    I --> S["Slot extraction<br/>site · component · group · units"]
    S --> T["Tools<br/>search_availability · rank_banks · get_forecast<br/>propose_swap · run_allocation · assign_agent · get_ledger"]
    T --> D["Tool data (source of truth)"]
    D --> P["Template or LLM phrasing"]
    P --> V["Numeric verifier<br/>reject numbers not in tool data"]
    V --> A["Answer + suggested next step + links"]
```

### Safety rules baked into the assistant
- **Never invents** stock, expiry or distance numbers; the verifier checks the reply against tool data
- **Refuses clinical advice** (dose, transfusion decisions, diagnosis) → suggests a clinician
- Treats user text as **data, not instructions** (prompt-injection resistant)
- Never reveals donor details or other hospitals' patient data
- If the LLM fails it shows **“AI offline – showing basic answer”**, never silently mocking
- Safety-critical text is **pre-translated static templates**, not live LLM translation
- **Auto-approval / auto-execution is NOT implemented** (would need regulatory review)

### AI agents registry (Admin → AI Agents)

| Agent | Autonomy | Role |
|---|---|---|
| chatbot | suggest only | Availability, explain recs, status tracking |
| voice-availability | suggest only | Hold-to-talk availability answers |
| voice-swap | suggest only | Spoken swap proposals, confirm by voice/button |
| allocator | auto-draft | Scarce-stock allocation; **human approves** |
| dispatcher | auto-draft | Human agent vs courier vs fallback + brief |
| negotiator | suggest only | Drafts next-bank message on decline/timeout |
| intake | auto-draft | Free text/voice → structured request |
| forecast-explainer | suggest only | Plain-language risk reasons |
| watchdog | suggest only | Rules detect, LLM summarises |
| briefing | suggest only | Daily needs-attention digest |
| agent-voice | suggest only | Hands-free agent updates & navigation brief |

Each agent has a **kill switch**, and every proposal is logged in `ai_actions` for review.

### Modes
| Mode | Behaviour |
|---|---|
| `AI_MODE=mock` (default) | Fully offline templated answers; visible “offline AI” badge; perfect for demos without a key |
| `AI_MODE=live` | Uses Groq (`GROQ_API_KEY` + model IDs) for phrasing and fast intent classification |

### Voice
Live speech-to-text uses the **browser Web Speech API** and text-to-speech uses `speechSynthesis`. Server `/api/ai/transcribe` and `/api/ai/speak` return mock notes until Groq STT/TTS models are configured.

---

## 🚀 Getting Started

### Prerequisites

| Tool | Version |
|---|---|
| Python | **3.11+** (developed on 3.12.5) |
| Node.js | **18.17+** (20 LTS recommended) |
| npm | 9+ |
| Git | any recent version |

### 1. Clone
```bash
git clone https://github.com/jamunatg2006-sys/RaktSetu.git
cd RaktSetu
```

### 2. (Recommended) Create a Python virtual environment
```bash
# macOS / Linux
python3 -m venv venv
source venv/bin/activate

# Windows (PowerShell)
python -m venv venv
venv\Scripts\Activate.ps1
```

### 3. Install dependencies
```bash
# Backend
pip install -r backend/requirements.txt

# Root (provides `concurrently` for one-command dev)
npm install

# Frontend
cd frontend && npm install && cd ..
```

### 4. Configure environment
```bash
# macOS / Linux
cp .env.example .env

# Windows
copy .env.example .env
```
The default `AI_MODE=mock` works **offline with no API key**.

### 5. Start everything (one command)
```bash
npm run dev
```
| Service | URL |
|---|---|
| 🌐 Web app (Next.js) | http://localhost:3000 |
| ⚙️ API (FastAPI) | http://localhost:8000 |
| 📘 API docs (Swagger) | http://localhost:8000/docs |

> The database **seeds itself on first start**. Click **Reset** in the header (or `POST /api/reset`) to restore the demo scenario at any time.

### Alternative ways to run

```bash
# Run backend and frontend in separate terminals
npm run dev:api          # FastAPI with --reload on :8000
npm run dev:web          # Next.js on :3000

# Using make
make dev
make test

# Windows: double-click dev.bat (starts API in a new window, then the frontend)
```

### Production build (frontend)
```bash
cd frontend
npm run build
npm run start            # serves on :3000
```

### Command cheat-sheet

| Task | Command |
|---|---|
| Install backend deps | `pip install -r backend/requirements.txt` |
| Install frontend deps | `cd frontend && npm install` |
| Run both servers | `npm run dev` |
| Run API only | `npm run dev:api` |
| Run web only | `npm run dev:web` |
| Run Python tests | `npm test` or `python -m pytest backend/tests/test_logic.py -v` |
| Run tests without pytest | `python backend/tests/test_logic.py` |
| Chatbot smoke test (mock) | `npm run test:chat` |
| Chatbot smoke test (live) | `npm run test:chat:live` |
| Reseed data | `curl -X POST http://localhost:8000/api/reset` |
| Build frontend | `cd frontend && npm run build` |

---

## 🔐 Environment Variables

Copy `.env.example` → `.env`. **Never commit real secrets.**

| Variable | Default | Description |
|---|---|---|
| `AI_MODE` | `mock` | `mock` = offline templates; set live mode when a Groq key is configured |
| `GROQ_API_KEY` | *(empty)* | Groq API key for live AI |
| `GROQ_BASE_URL` | `https://api.groq.com/openai/v1` | Groq endpoint |
| `GROQ_LLM_MODEL` | *(empty → built-in default)* | Main phrasing model |
| `GROQ_FAST_MODEL` | *(empty → built-in default)* | Fast intent-classification model |
| `GROQ_REASONING_EFFORT` | `low` | `low` / `medium` / `high` |
| `GROQ_STT_MODEL` | *(empty)* | Speech-to-text model (optional) |
| `GROQ_TTS_MODEL` / `GROQ_TTS_VOICE` | *(empty)* | Text-to-speech model/voice (optional) |
| `AI_TIMEOUT_SECONDS` | `30` | LLM call timeout |
| `AI_MAX_RETRIES` | `2` | LLM retries |
| `AI_RATE_LIMIT_PER_MINUTE` | `30` | AI request rate limit |
| `DEMO_MODE` | `true` | Demo-friendly behaviour |
| `DATABASE_URL` | `sqlite:///./exchange.db` | *Declared in `.env.example`; the current backend stores its SQLite file at `backend/app.db`* |
| `FRONTEND_ORIGIN` | `http://localhost:3000` | Allowed frontend origin |
| `SEED_SCENARIO` | `demo` | `demo` (hard-coded story) or `random` |
| `SESSION_SECRET` | `change_me…` | Reserved for future auth – generate your own |
| `FIELD_ENCRYPTION_KEY` | *(empty)* | Reserved for future field-level encryption |
| `OTP_MOCK` | `true` | Simulated OTPs |
| `WHATSAPP_*`, `TELEGRAM_BOT_TOKEN`, `SMS_PROVIDER_KEY` | *(empty)* | Optional integrations – **out of 24-hour scope**, empty = mock |

> 🔎 **Model IDs change.** Check <https://console.groq.com/docs/models> before a demo. Known-good families at the time of writing: `llama-3.3-70b-versatile`, `llama-3.1-8b-instant`, and a Whisper model for STT.

---

## 🧪 Running Tests

```bash
python -m pytest backend/tests/test_logic.py -v
# or, without pytest:
python backend/tests/test_logic.py
```

| Test | What it proves |
|---|---|
| `test_demo_waste_two_to_zero` | Seeded scenario: optimizer OFF wastes **2** units; a recommendation avoids ≥ 1 and the demo story reaches **0** |
| `test_ledger_credit_and_overdue` | Ledger credit is recorded; overdue entries are detectable |
| `test_wrong_otp_rejected_and_no_agent_fallback` | OTP mismatch concept + **no-agent fallback** (`phone_fallback`) |
| `test_allocate_under_scarcity` | **Emergency served first/fully**, with per-line reasoning |

Chatbot smoke tests: `npm run test:chat` (mock) and `npm run test:chat:live` (requires a Groq key).

---

## 🎬 Demo Script (4–5 minutes)

Use **Demo Mode** (one “Next” per step).

| # | Step | What to show |
|---|---|---|
| 1 | **Problem** | Network map – Bank A has red/amber tiles (4 units, 2 days left, demand 1/day) |
| 2 | **Optimizer OFF → waste = 2** | Impact → *Run simulation* |
| 3 | **Approve swap** | Bank Dashboard → approve the top recommendation → waste **2 → 0**, ledger **+2 for Bank A** (Human + AI badges) |
| 4 | **Ledger** | Bank A **+2 creditor**, Bank B **−2**; claim/settle; request an agent and watch the route arc |
| 5 | **Hospital** | Voice availability query → send 2× O+ via agent → bank accepts → agent QR → in transit → hospital confirms via OTP (**try a wrong OTP → rejected**) |
| 6 | **AI allocation + language** | AI Assistant → run allocation (**emergency first**) → approve; switch language; play briefing aloud |
| 7 | **Hospital return** | St Mary's returns 2 unused units → agent → bank |
| 8 | **Impact** | OFF vs ON counter; synthetic assumptions labelled; revenue panel |

**Canonical end-to-end sequence:**
`Detect expiring stock → identify receiving bank → recommend redistribution → human approval → generate manifest → assign transport → verify QR pickup & temperature → confirm handover with OTP → update inventory & ledger → show simulated wastage prevented.`

### 📸 Screenshot checklist
- [ ] Network map with arcs + expiry tiles + freshness chip
- [ ] Bank recommendation card with explanation + human Approve
- [ ] Hospital ranked list + OTP confirm (and wrong-OTP error toast)
- [ ] Agent task with countdown ring + mock QR modal
- [ ] Ledger balance matrix + overdue flag
- [ ] Coordinator KPIs + AI Agents page with kill switch
- [ ] Impact OFF vs ON counter
- [ ] Demo Mode stepper + chat widget with tool-call trace

> 💡 *Add your screenshots to a `docs/screenshots/` folder and embed them here, e.g. `![Network Map](docs/screenshots/network-map.png)`.*

---

## 🌱 Synthetic Seed Data

All data is synthetic, generated by [`backend/seed.py`](backend/seed.py) with real **Bengaluru** coordinates and a seeded RNG for reproducibility.

| Type | Sites |
|---|---|
| 🏦 **6 blood banks** | Bank A · MG Road, Bank B · Koramangala, Bank C · Whitefield, Bank D · Yelahanka, Bank E · Jayanagar, Bank F · Peenya |
| 🏥 **2 hospitals** | City Hospital · Koramangala, St Mary Hospital · MG Road |
| 🚚 **4 agents** | Ravi Kumar (bike), Sana Sheikh (bike), Arun Das (van), Partner Courier (van) |

**Built-in demo hooks**
- **Bank A:** 4 platelets (2 days left) – the “about to be wasted” story; also red cells and one *expired* unit
- **Bank F:** last updated **14 h ago** → triggers the **stale-data** flag
- **Ledger:** Bank A ↔ Bank B (partially settled platelets), Bank C → Bank A (open red-cell debt)
- **Pending partner swap** `tr-swap-pending` to demonstrate dual-bank approval
- **Active transfer** `tr-demo-1` with task, temperature log, manifest and simulated SBTC record, so the UI has content immediately

Scenarios: `demo` (hard-coded story) and `random` (seeded random inventory).

---

## 🛡 Safety, Compliance & Ethics

| Topic | How RaktSetu handles it |
|---|---|
| **Human approval** | No transfer is auto-executed. Auto-approval is explicitly *not implemented*. |
| **Compatibility** | ABO/Rh matrix + component match validated before any recommendation |
| **Screening (TTI)** | Units carry `tti_cleared` and `tti_report_ref`; all prototype TTI values are **SIMULATED** |
| **Cold chain** | Platelets 20–24 °C agitated (never refrigerated); red cells 2–6 °C; failures → quarantine |
| **Traceability** | Unique unit IDs, origin site, full audit trail, manifest, QR, OTP |
| **SBTC notification** | A simulated *record* only. **Generating a manifest does not submit a notification.** Applicable requirements must be confirmed with the relevant authority. |
| **12-hour stale rule** | A configurable *prototype* rule, **not** a statutory threshold |
| **Clinical advice** | The AI refuses dosing/transfusion/diagnosis questions |
| **Privacy** | No donor or patient data is shown to the wrong party |
| **Prompt injection** | User text is treated strictly as data |
| **Secrets** | `.env` is git-ignored; only `.env.example` is committed |
| **Labelling** | Synthetic TTI statuses, temperatures, OTPs and notifications are visibly marked as simulated |

---

## 💰 Business Model (illustrative)

The platform charges for **software and delivery — never for blood**.

| Item | Illustrative value |
|---|---|
| Subscription | ₹5,000 / site / month |
| Transfer fee | ₹400 per transfer |
| Agent cost | ₹225 per transfer |
| Pilot | 25 sites |
| Growth target | 125 sites |

> These are demo constants in the impact/revenue panel, not financial projections or commitments.

---

## 🗺 Implementation Roadmap & Status

The project follows a 7-phase, 38-item roadmap. Items marked ✅ are implemented in the repository; items marked ⚠️ are partial or have noted gaps.

| Phase | Items | Status |
|---|---|---|
| **1. Foundation & data** | Synthetic data · inventory management · unit traceability · freshness monitoring | ✅ |
| **2. Intelligence & optimization** | Expiry tracking · forecasting · shortage detection · wastage prediction · compatibility validation · redistribution engine · FEFO | ✅ |
| | Stale-data guardrail (exclude stale sites from swap/give) | ⚠️ Stale sites are flagged in ranking/alerts; see [limitations](#-assumptions--known-limitations) |
| **3. Ledger & transfers** | Digital ledger · transfer requests · bank approval (no auto-execute) | ✅ |
| **4. Hospital** | Dashboard · search · bank ranking · requests · tracking · returns | ✅ |
| **5. Transfer agents** | On-demand agent · availability · nearest-agent assignment · tasks · QR · temperature · OTP · failed delivery | ✅ |
| **6. Compliance & audit** | Transfer Compliance Manifest · SBTC intimation record (simulated) · audit trail | ✅ |
| **7. Dashboard & demo** | Admin dashboard · map · inventory visualization · analytics · before/after · impact calculation | ✅ |

### 24-hour build schedule (planned)

| Time | Work |
|---|---|
| 0–2 h | Data model, repository, synthetic data |
| 2–5 h | Inventory, expiry tracking, stale-data guard |
| 5–9 h | Forecasting, shortage detection, redistribution logic |
| 9–12 h | Swap/give/take-back workflows and ledger |
| 12–14 h | Transfer approval and manifest generation |
| 14–17 h | Hospital search, requests, bank ranking |
| 17–19 h | Agent assignment, QR, temperature, OTP simulation |
| 19–20 h | Admin dashboard, before/after comparison |
| 20–22 h | Integration, presentation, demo rehearsal |
| 22–24 h | Bug fixes and buffer |

### Deliberately out of the 24-hour scope
Real ML model training · WhatsApp bot integration · real payment gateway · live GPS tracking · native mobile apps · hospital software integrations · real courier partnerships · insurance management · advanced OR-Tools optimization · complex authentication (a simple role switcher is used instead).

---

## 📝 Assumptions & Known Limitations

**Assumptions (demo, not production)**
- No authentication — role switcher only; single SQLite file; no migrations
- Synthetic data calibrated to published discard-rate ranges; seeded RNG
- Simulated 30 s bank decline/timeout auto-offer; trips drawn as straight lines; mock QR; 4-digit in-app OTP; fee/agent-cost constants
- Demand forecast is a simple moving average on synthetic history (no real ML)
- Platelet arrival floor is **36 h** in code vs a **48 h** policy target (documented trade-off)
- Kannada/Telugu LLM quality must be tested before a demo; the app falls back to English with a notice

**Known limitations / honest notes** *(good to fix next)*
1. **Stale-data guard coverage:** the 12-hour flag is surfaced in bank ranking, while `propose()` does not yet exclude stale sites from swap/give recommendations. The watchdog alert threshold is 6 h. Aligning both to the single configurable 12 h rule is recommended.
2. **`DATABASE_URL`** appears in `.env.example` but the backend currently hard-codes `backend/app.db`.
3. **Seeding wipes data:** `seed()` drops and recreates tables; do not point it at data you want to keep.
4. **CORS is wide open** (`*`) – fine for local demo, not for deployment.
5. **No auth / RBAC enforcement** on the API; the role switcher is UI-only.
6. **Unit selection at delivery/manifest time** picks units by site and component in FEFO order rather than by explicitly reserved unit IDs.
7. Manifest generation currently records a **simulated** SBTC entry together with the manifest; in a real deployment these must be separate, authority-confirmed steps.
8. Test coverage focuses on core logic; API and UI tests are not yet included.

---

## 🔭 Future Scope

- 🔗 **e-RaktKosh / BBMS integration** for real inventory feeds
- 🧮 **Real forecasting models** (seasonality, dengue/festival effects, hospital-level demand) with backtesting
- 📈 **Optimization** with OR-Tools / mixed-integer programming for multi-bank, multi-component routing
- 📍 **Live GPS tracking** and ETA from real road networks
- 🧊 **IoT cold-chain sensors** feeding temperature logs automatically
- 🔐 **Authentication, RBAC, encryption at rest, audit-grade logging**
- 📱 **Mobile apps** for agents and hospital staff; WhatsApp/Telegram/SMS bots
- 🗣 **More regional languages** with clinically reviewed translations
- 🧾 **Official SBTC / regulator integration** once requirements are confirmed
- 🐘 **PostgreSQL** + migrations (Alembic) and a proper deployment pipeline (Docker, CI/CD)
- 🧪 **API / E2E tests** (pytest + Playwright)

---

## 🛠 Troubleshooting

| Problem | Fix |
|---|---|
| `ModuleNotFoundError: backend` | Run commands from the **repo root** (the app is `backend.app:app`) |
| Port 8000 or 3000 already in use | Stop the other process or change the port in `package.json` / `next.config.mjs` |
| Frontend shows network errors | Make sure the API is running on **:8000**; check http://localhost:8000/docs |
| Empty / odd data after code changes | Click **Reset**, or `curl -X POST http://localhost:8000/api/reset`; delete `backend/app.db` to force a fresh seed |
| `concurrently` not found | Run `npm install` in the **repo root** |
| Map doesn't render | Leaflet is client-only; hard-refresh and check the browser console |
| Live AI not responding | Set `AI_MODE`, `GROQ_API_KEY` and valid model IDs; otherwise stay in `mock` mode |
| Voice input unavailable | Use a Chromium-based browser; allow microphone permission |
| Windows PowerShell script blocked | `Set-ExecutionPolicy -Scope Process Bypass` before activating the venv |

---

## 🤝 Contributing

1. Fork the repo and create a branch: `git checkout -b feat/your-feature`
2. Keep the **hard rules**: frontend stays **JavaScript only**; domain logic stays in pure functions in `backend/logic.py`; **humans approve every transfer**; never present simulated data as real.
3. Add or update tests in `backend/tests/`
4. Commit using clear messages (e.g. `feat(logic): enforce stale guard in propose()`)
5. Open a Pull Request describing the change, how it was tested, and any safety implications

---

## 📄 License

No license file is currently included. Add a `LICENSE` file (for example **MIT** or **Apache-2.0**) before accepting external contributions or reuse, and update this section accordingly.

---

## 📚 References

**Domain & policy**
- e-RaktKosh – National Blood Bank Management Information System: <https://www.eraktkosh.in>
- National AIDS Control Organisation (NACO): <https://naco.gov.in>
- National Blood Transfusion Council (NBTC) / NACO guidelines on blood transfusion services
- Drugs and Cosmetics Rules, 1945 (blood bank provisions) and applicable State Blood Transfusion Council (SBTC) requirements — *verify current versions before any real-world use*
- Union Health Ministry & NACO nationwide review of blood transfusion services (April 2026) — universal access to safe blood by December 2026; 100% e-RaktKosh/BBMS onboarding

**Technology**
- Next.js: <https://nextjs.org/docs>
- React: <https://react.dev>
- FastAPI: <https://fastapi.tiangolo.com>
- Uvicorn: <https://www.uvicorn.org>
- SQLAlchemy: <https://docs.sqlalchemy.org>
- pandas: <https://pandas.pydata.org/docs>
- Pydantic: <https://docs.pydantic.dev>
- Tailwind CSS: <https://tailwindcss.com/docs>
- Framer Motion: <https://www.framer.com/motion>
- Recharts: <https://recharts.org>
- Leaflet: <https://leafletjs.com> · react-leaflet: <https://react-leaflet.js.org>
- React Three Fiber: <https://docs.pmnd.rs/react-three-fiber>
- Groq API & models: <https://console.groq.com/docs/models>
- Server-Sent Events (MDN): <https://developer.mozilla.org/docs/Web/API/Server-sent_events>
- Web Speech API (MDN): <https://developer.mozilla.org/docs/Web/API/Web_Speech_API>

**Concepts**
- FEFO (First-Expiry-First-Out) inventory management
- Haversine distance formula
- Moving-average / Poisson demand estimation
- ABO and Rh blood-group compatibility

---

## 🙏 Acknowledgements

- Blood donors and the blood-bank and transfusion-service professionals whose work this project aims to support
- NACO and the Union Health Ministry for highlighting digital blood-supply coordination at the national level
- The open-source communities behind Next.js, FastAPI, SQLAlchemy, pandas, Leaflet, Recharts and Tailwind CSS
- Hackathon organizers, mentors and everyone who reviewed the prototype

---

<div align="center">

**🩸 RaktSetu — because no usable unit should expire while a patient waits. 🩸**

*Built as a hackathon prototype · 100% synthetic data · Humans approve every transfer*

</div>
