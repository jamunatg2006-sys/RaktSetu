# RaktSetu (BloodLink) — Intelligent Blood & Platelet Exchange Network


**[Live Demo](<ADD_DEPLOYED_URL>)** · **[Demo Video](<ADD_VIDEO_URL>)** · **[Local API Docs](http://localhost:8000/docs)**

An intelligence and coordination layer above licensed blood banks that runs **FEFO (First Expired, First Out)** demand forecasting, detects blood and platelet units at risk of expiry, recommends solver-validated swaps/transfers on a fair unit-credit ledger, lets hospitals find and request blood, and dispatches human transfer agents with QR, cold-chain temperature, and 4-digit OTP chain-of-custody verification.

> **Core Principle:** AI proposes with tool-grounded numbers, solvers validate, and **humans approve every transfer**. The platform charges for software and delivery logistics (₹400/transfer)—**never for blood**.

---

## The Problem: Blood Availability, Wastage & Distribution Challenges

Blood is one of the most critical resources in healthcare, yet ensuring that the right blood component is available at the right place and at the right time remains a major challenge:

- **Short Shelf Life & Avoidable Wastage:** Blood banks must hold buffer inventory for emergencies and unpredictable patient demand—especially for short-lived components like platelets. Fluctuating demand causes some banks to hold surplus units that expire unused while nearby facilities face shortages of the exact same component.
- **Siloed Inventory Visibility:** Because blood banks generally manage inventory independently, limited visibility into cross-bank stock levels, expiry dates, and shifting demand prevents surplus stock from being identified and redistributed in time.
- **Manual Hospital Procurement & Logistics:** When hospitals need blood from external banks, staff must manually locate sources, contact banks, verify stock, submit requisitions, coordinate approvals, and arrange authorized transport with end-to-end tracking.

### National Healthcare Context

In April 2026, the Union Health Ministry and the National AIDS Control Organization (NACO) conducted a nationwide review of blood transfusion services, emphasizing universal access to safe blood by December 2026—including 100% onboarding of blood centres onto **e-RaktKosh** and **Blood Bank Management Systems (BBMS)** with real-time inventory updates and improved traceability.

**RaktSetu** complements this national digital infrastructure by focusing on the next operational layer: **predicting blood component expiry risks, identifying surplus inventory, and orchestrating timely, auditable redistribution between connected blood banks, hospitals, and authorized transfer agents.**

### What RaktSetu Addresses

- Real-time visibility into blood components, expiry dates, and stock freshness across connected blood banks
- FEFO demand forecasting to anticipate shortages and flag surplus or expiry-risk units early
- Fair inter-bank redistribution (swap, give, take-back) backed by a transparent unit-credit ledger
- Fast hospital blood discovery, ranked availability search, voice queries, and structured requisitions
- Human-in-the-loop review and approval for blood banks and partner sites
- Authorized transfer-agent dispatch with compliance manifests, QR pickup checks, cold-chain temperature logs, and 4-digit OTP delivery confirmation

---

## Core Workflow: `Detect → Match → Approve → Move → Deliver → Settle`

```mermaid
flowchart LR
    D["1. Detect (FEFO & Expiry Risk)"] --> M["2. Match (Solver + Stale Guard)"]
    M --> A["3. Approve (Human Sign-Off)"]
    A --> MV["4. Move (Agent + QR + Temp)"]
    MV --> DL["5. Deliver (Hospital 4-Digit OTP)"]
    DL --> S["6. Settle (Unit-Credit Ledger)"]
```

### Clinical & Operational Safeguards
- **FEFO Prioritization:** Always recommends dispatching oldest viable units first (platelets enforce a 36h arrival floor against a 48h policy target).
- **12-Hour Stale Guard:** Any blood bank whose inventory hasn't been refreshed in **12 hours** is flagged `Stale` and excluded from swap recommendations until updated.
- **Cold-Chain Enforcement (Simulated):**
  - **Platelets:** `20–24°C`, agitated, **never refrigerated**
  - **Red Blood Cells:** `2–6°C` cold chain
  - Out-of-range temperature readings mark `temp_ok=false` and automatically **quarantine units for review**.
- **Compliance & Traceability:** Generates Transfer Compliance Manifests (`Manifest`), simulated **TTI** (infection screening) and **SBTC** (State Blood Transfusion Council) records, and an immutable audit trail.
- **AI Safety Guardrails:** Tool-grounded numbers only (never model-invented), refuses clinical/medical advice, isolates donor/patient data across roles, treats user input as data against prompt injection, supports a per-agent **Kill Switch**, and explicitly surfaces `"AI offline - showing basic answer"` if Groq is unavailable.

---

## Platform Views & Features

| Screen / Module | Component | What It Does |
| --- | --- | --- |
| **Landing & 3D Hero** | `LandingView.jsx`, `Hero3DBag.jsx` | Interactive Three.js blood-bag hero, project overview, and role switcher |
| **Network Map & 3D View** | `MapView.jsx`, `RouteMap.jsx`, `Network3D.jsx` | Interactive Leaflet map with live transfer arcs, expiry tiles, freshness chips, and 3D network view |
| **Bank Dashboard** | `BankView.jsx` | Expiry risk alerts, FEFO forecasts, AI swap/give/take-back recommendations with human Approve/Decline, and hospital request triage (accept / partial / decline) |
| **Find Blood (Hospital)** | `HospitalView.jsx` | Ranked bank availability, voice availability queries (spoken answer), blood requests, 4-digit OTP confirmation (rejects wrong OTPs), and unused-unit returns |
| **My Tasks (Agent)** | `AgentView.jsx` | Shift toggles, task accept/decline, countdown ring, mock QR pickup check, temperature logging, and OTP handoff |
| **Coordinator Control** | `CoordView.jsx` | Network KPIs, watchdog alerts, audit logs, AI autonomy controls (`suggest only` / `auto-draft`), and per-agent **Kill Switch** |
| **Fair Credit Ledger** | `LedgerView.jsx` | Unit-credit balance matrix (credits in units, never money), overdue flags, claim/repay/settlement flows |
| **Compliance Manifests** | `ManifestView.jsx` | Transfer compliance manifests, TTI/SBTC records, and cold-chain temperature logs |
| **Before / After Impact** | `ImpactView.jsx`, `ImpactCounter.jsx` | **OFF vs. ON** waste-reduction simulator, synthetic calibration disclosure, and SaaS/logistics economics panel |
| **AI Assistant & Voice** | `AIAssistant.jsx`, `ChatWidget.jsx` | Streaming tool-grounded chat, emergency-first scarcity allocation, forecast explainers, negotiation drafts, 7-language glossary & multilingual briefings (English, Hindi, Kannada, Telugu), and Web Speech STT/TTS |
| **Demo Mode** | `DemoView.jsx`, `StepTracker.jsx` | Guided 8-step presentation stepper with optional auto-run |

---

## System Architecture

```mermaid
flowchart LR
    Roles["Users (Bank / Hospital / Agent / Coordinator)"] --> FE["Next.js 14 App Router (:3000)"]
    FE -->|"/api/* proxy"| BE["FastAPI + Uvicorn (:8000)"]
    BE --> Logic["FEFO Forecasting & Solver (backend/logic.py)"]
    BE --> DB["SQLite + SQLAlchemy (exchange.db)"]
    BE --> AI["Groq SDK / Mock AI (backend/ai_service.py)"]
    BE -->|"SSE Stream (GET /api/stream)"| FE
```

Every state mutation bumps a version counter on the backend and pushes live updates to all connected clients via **Server-Sent Events (`GET /api/stream`)** with an automatic 15-second polling fallback.

---

## Tech Stack

- **Frontend (`frontend/`):** Next.js `14.2.15` (App Router), React `18.3.1` (JavaScript `.js`/`.jsx` with `jsconfig.json` path aliases), Tailwind CSS `3.4.13`, `next-themes`, Framer Motion `11.11`, `lucide-react`, `cmdk`, `sonner`, `react-hook-form` + `zod`, Recharts `2.13`, Leaflet `1.9.4` + `react-leaflet`, Three.js `0.169` + `@react-three/fiber` + `@react-three/drei`
- **Backend (`backend/`):** Python `3.11+` (tested on `3.12.5`), FastAPI `0.115.0`, Uvicorn `0.30.6`, SQLAlchemy `2.0.35` (SQLite), Pandas `2.2.3`, Pydantic `2.9.2`, Groq SDK `0.11.0`, `python-multipart`
- **Testing & DevOps:** `pytest` `8.3.4`, `httpx` `0.27.2`, Node.js chat verification (`scripts/test-chat.mjs`), `concurrently`, `Makefile`, `dev.bat`

---

## Repository Structure

```text
RaktSetu/
├── backend/
│   ├── app.py                 # FastAPI REST & SSE endpoints
│   ├── logic.py               # FEFO forecasting, expiry detection, scarcity allocation & ledger rules
│   ├── ai_service.py          # Groq LLM integration, tool-grounded prompts & offline mock mode
│   ├── store.py               # SQLAlchemy ORM models & SQLite persistence
│   ├── seed.py                # Demo & randomized scenario seeding
│   ├── knowledge.md           # Canonical static domain knowledge, glossary & AI guardrails
│   ├── requirements.txt       # Pinned Python dependencies
│   └── tests/
│       └── test_logic.py      # Business logic, ledger, OTP & allocation tests
├── frontend/
│   ├── app/                   # Next.js App Router (`layout.jsx`, `page.jsx`, `globals.css`)
│   └── components/
│       ├── views/             # 12 feature views (Landing, Bank, Hospital, Agent, Coord, Map, 3D, Ledger, Manifest, Impact, AI, Demo)
│       ├── BloodBag.jsx       # Blood component unit card
│       ├── ChatWidget.jsx     # Floating AI assistant with tool-call trace
│       ├── Hero3DBag.jsx      # Interactive 3D blood bag visual
│       ├── ImpactCounter.jsx  # OFF vs ON waste counter
│       ├── RouteMap.jsx       # Leaflet route & live transfer arc map
│       ├── StatusPill.jsx     # Status indicator pill
│       ├── StepTracker.jsx    # Stepper & progress tracker
│       ├── api.js             # Backend API client & SSE stream handler
│       ├── i18n.js            # Multilingual UI & static safety templates
│       ├── leafletIcon.js     # Custom Leaflet map pins
│       └── ui.jsx             # Reusable shadcn-style UI primitives
├── scripts/
│   └── test-chat.mjs          # Automated AI chat smoke test (mock & live)
├── .env.example               # Environment variable template
├── Makefile                   # `make dev` and `make test`
├── dev.bat                    # Windows one-click launcher
├── package.json               # Root scripts (`dev`, `dev:api`, `dev:web`, `test`, `test:chat`)
└── README.md
```

---

## Quick Start

### Prerequisites
- **Python 3.11+** (tested on `3.12.5`)
- **Node.js 18+** and **npm**

### 1. Install Dependencies

```bash
git clone [https://github.com/jamunatg2006-sys/RaktSetu.git](https://github.com/jamunatg2006-sys/RaktSetu.git)
cd RaktSetu

pip install -r backend/requirements.txt
npm install
cd frontend && npm install && cd ..
```

### 2. Configure Environment

```bash
cp .env.example .env
```

- **Offline Mode (default):** `AI_MODE=mock` works without any API key (displays an `"offline AI"` badge).
- **Live AI Mode:** Set `AI_MODE=live`, `GROQ_API_KEY`, and model IDs in `.env` (see [Groq Models](https://console.groq.com/docs/models); known-good families: `llama-3.3-70b-versatile`, `llama-3.1-8b-instant`, `whisper-large-v3` for STT).

### 3. Run the Application

```bash
npm run dev
# FastAPI API -> http://localhost:8000 (Swagger docs at /docs)
# Next.js Web -> http://localhost:3000 (rewrites /api/* -> :8000)
```

Other run options:
- `make dev` (using `Makefile`)
- Double-click `dev.bat` (Windows)
- `npm run dev:api` and `npm run dev:web` (separate terminals, with `--reload` on FastAPI)

---

## Environment Variables (`.env.example`)

| Category | Variable | Default | Description |
| --- | --- | --- | --- |
| **AI / Groq** | `AI_MODE` | `mock` | `mock` (offline deterministic) or `live` (Groq API) |
| **AI / Groq** | `GROQ_API_KEY` | — | Groq API key (required in live mode) |
| **AI / Groq** | `GROQ_BASE_URL` | `https://api.groq.com/openai/v1` | OpenAI-compatible Groq endpoint |
| **AI / Groq** | `GROQ_LLM_MODEL` | — | Primary chat/reasoning model ID |
| **AI / Groq** | `GROQ_FAST_MODEL` | — | Fast model ID for lightweight tasks |
| **AI / Groq** | `GROQ_REASONING_EFFORT` | `low` | Reasoning effort parameter |
| **AI / Groq** | `GROQ_STT_MODEL` / `GROQ_TTS_MODEL` / `GROQ_TTS_VOICE` | — | Optional server-side speech models & voice |
| **AI / Groq** | `AI_TIMEOUT_SECONDS` / `AI_MAX_RETRIES` / `AI_RATE_LIMIT_PER_MINUTE` | `30` / `2` / `30` | Timeout, retry, and rate-limit guards |
| **App** | `DEMO_MODE` | `true` | Enables guided Demo Mode stepper |
| **App** | `DATABASE_URL` | `sqlite:///./exchange.db` | SQLAlchemy SQLite database path |
| **App** | `FRONTEND_ORIGIN` | `http://localhost:3000` | Allowed CORS origin |
| **App** | `SEED_SCENARIO` | `demo` | Initial dataset seed (`demo` or `random`) |
| **Security** | `SESSION_SECRET` / `FIELD_ENCRYPTION_KEY` / `OTP_MOCK` | `change_me_...` / — / `true` | Session secret, optional encryption key, and in-app OTP toggle |
| **Integrations** | `WHATSAPP_*`, `TELEGRAM_BOT_TOKEN`, `SMS_PROVIDER_KEY` | — | Optional external messaging hooks |

---

## API Overview

Full interactive Swagger documentation is available at **`http://localhost:8000/docs`**.

| Domain | Endpoints |
| --- | --- |
| **Sites & Inventory** | `GET /api/sites`, `POST /api/sites/{sid}/refresh`, `GET/POST /api/units`, `POST /api/units/{uid}/status`, `GET /api/stock-history`, `GET /api/forecast` |
| **Recommendations & Allocation** | `GET /api/recommendations`, `POST /api/recommendations/approve\|decline`, `POST /api/transfers/{tid}/partner-approve`, `POST /api/allocation/run\|approve` |
| **Fair Credit Ledger** | `GET /api/ledger`, `POST /api/ledger/{lid}/repay`, `POST /api/ledger/claim`, `POST /api/ledger/settle/{lid}` |
| **Hospital Requests** | `GET /api/requests/rank`, `GET /api/hospital/availability`, `GET/POST /api/requests`, `POST /api/requests/{rid}/accept\|partial\|decline` |
| **Agents, Logistics & Custody** | `GET /api/transfers`, `POST /api/transfers/request-agent`, `GET /api/agents`, `POST /api/agents/{aid}/shift`, `GET /api/tasks`, `POST /api/tasks/{tid}/accept\|decline\|status\|qr-confirm\|otp-confirm\|temperature`, `GET /api/temperature-logs`, `GET /api/manifests`, `POST /api/transfers/{trid}/manifest` |
| **Simulation & Live Stream** | `POST /api/simulate`, `GET /api/impact`, `GET /api/scenarios`, `POST /api/scenarios/{name}`, `POST /api/reset`, `GET /api/overview`, `GET /api/audit`, `GET /api/stream` |
| **AI & Agents** | `POST /api/ai/chat`, `GET /api/ai/chat/stream`, `POST /api/ai/parse-request`, `POST /api/ai/explain-forecast`, `POST /api/ai/allocate-explain`, `POST /api/ai/dispatch-brief`, `POST /api/ai/negotiate`, `GET /api/ai/briefing`, `GET /api/ai/watchdog`, `POST /api/ai/transcribe\|speak\|voice-intent`, `GET /api/ai/agents`, `POST /api/ai/agents/{name}/autonomy\|kill`, `GET /api/ai/actions` |

---

## Testing

```bash
# Core logic & allocation tests (waste 2->0, ledger credits & overdue detection,
# wrong-OTP rejection, no-agent fallback, emergency-first scarcity allocation)
python -m pytest backend/tests/test_logic.py -v
# Alternatives: make test  |  npm test  |  python backend/tests/test_logic.py

# AI chat verification (requires backend running on :8000)
npm run test:chat        # verifies mock mode
npm run test:chat:live   # verifies live Groq mode
```

---

## 4–5 Minute Demo Walkthrough

Open **Demo Mode** (one **"Next"** per step; steps 3–5 can auto-run):

1. **Problem on the Map:** Bank A shows red/amber expiry tiles (`4u`, `2d` left, demand `1/day`).
2. **Baseline Waste (`OFF = 2`):** Open **Impact** → run simulation to show 2 units expiring unused.
3. **Approve Swap:** Open **Bank Dashboard** → approve the top recommendation (waste drops `2 → 0`, Bank A ledger `+2`; Human + AI badges shown).
4. **Ledger & Dispatch:** Open **Ledger** (Bank A `+2` creditor, Bank B `-2`), claim/settle, request a transfer agent, and watch the live route arc.
5. **Hospital Request & OTP Custody:** Run a voice availability query, request `2× O+` via agent, accept at the bank, complete QR pickup → transit → hospital OTP confirm (try a wrong OTP to verify rejection).
6. **AI Allocation & Multilingual Briefing:** Open **AI Assistant**, run scarcity allocation (emergency served first), approve, switch language to **Hindi / Kannada**, and play the briefing aloud.
7. **Hospital Return:** Return St. Mary's 2 unused units via transfer agent back to the blood bank.
8. **Impact & Revenue Model:** Inspect the **OFF vs. ON** waste counter (synthetic assumptions labeled) and revenue panel (₹5,000/site/mo SaaS, ₹400 transfer fee, ₹225 agent cost; pilot 25 → growth 125 sites).

---

## Screenshots

> Save screenshots under `docs/screenshots/` and replace the placeholders below.

| Screen | Preview |
| --- | --- |
| Network Map & Expiry Tiles | `[docs/screenshots/network-map.png]` |
| Bank Recommendations & Human Approval | `[docs/screenshots/bank-dashboard.png]` |
| Hospital Search & OTP Confirmation | `[docs/screenshots/hospital-otp.png]` |
| Agent Countdown Ring & QR Modal | `[docs/screenshots/agent-task.png]` |
| Ledger Balance Matrix & Overdue Flag | `[docs/screenshots/ledger-matrix.png]` |
| Coordinator KPIs & AI Kill Switch | `[docs/screenshots/coordinator-ai.png]` |
| Impact OFF vs ON Counter | `[docs/screenshots/impact-counter.png]` |
| Demo Mode Stepper & AI Tool-Call Trace | `[docs/screenshots/demo-chat.png]` |

---

## Demo Scope & Production Roadmap

### Prototype Scope (Simulated, Not Production)
- Uses a role switcher (no authentication) and a single SQLite file (`exchange.db`) seeded on first start (`POST /api/reset` reseeds; no migrations).
- Synthetic datasets calibrated to published discard rates (`demo` / `random` RNG seeds).
- Simulated TTI screening, SBTC manifests, 30s decline/timeout auto-offers, straight-line trips, mock QR payloads, cold-chain temperature readings, and in-app 4-digit OTPs (`OTP_MOCK=true`).
- AI autonomy is limited to `"suggest only"` and `"auto-draft"`; autonomous execution is intentionally disabled pending regulatory review.
- Safety-critical text uses pre-translated static templates rather than live LLM translation (with English fallback + notice).
- Voice uses browser Web Speech API (STT) and `speechSynthesis` (TTS); `/api/ai/transcribe` and `/api/ai/speak` act as mock hooks until Groq STT/TTS models are configured.

### Roadmap to Production
- [ ] Role-based authentication (RBAC) and tamper-evident audit logging
- [ ] PostgreSQL + Alembic schema migrations
- [ ] Direct integration with **e-RaktKosh** / **BBMS** and NACO/SBTC regulatory workflows
- [ ] Live GPS courier tracking, cryptographically signed QR manifests, and SMS/WhatsApp OTP delivery
- [ ] IoT cold-chain temperature telemetry sensors during transit

---

## Team

| Name | Role | GitHub |
| --- | --- | --- |
| `<Member 1>` | `<Role>` | `[@handle](https://github.com/handle)` |
| `<Member 2>` | `<Role>` | `[@handle](https://github.com/handle)` |

*Built for `<Hackathon / Event Name>`.*

---

## License

This project is licensed under the **MIT License** — see the `LICENSE` file for details.
