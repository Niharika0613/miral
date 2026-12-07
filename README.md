# VaniDarpan — AI Communication & Confidence Practice Platform

**VaniDarpan** *(formerly MIRAL)* is a full-stack, multimodal speech and presentation coaching platform for **students, faculty, placement candidates, and speakers**. It analyzes camera gaze, posture alignment, speaking cadence, filler habits, and spoken content — pairing client-side computer vision with dual-layer audio transcription and role-calibrated AI coaching.

- **Live Application:** [https://miral-ai.onrender.com](https://miral-ai.onrender.com)
- **Repository:** [https://github.com/Niharika0613/miral](https://github.com/Niharika0613/miral)

---

## Key Capabilities

### 1. Privacy-First Computer Vision (100% In-Browser)
- **Camera Gaze Tracking:** Measures direct lens engagement and face positioning locally via `@tensorflow-models/face-landmarks-detection` (MediaPipe FaceMesh).
- **Posture & Head Tilt Analysis:** Evaluates upright shoulder alignment and head balance locally via `@tensorflow-models/pose-detection`.
- **Zero Video Storage:** Raw camera video frames remain on the user's device and are never persisted on the server.

### 2. Dual-Layer Voice Capture & Transcription
- **Live Browser Speech-to-Text (`Web Speech API`):** Real-time multilingual captions (`en-IN`, `hi-IN`, `en-US`) with segment overlap deduplication, acoustic hesitation tracking, a live **0–100% microphone signal meter**, and an interactive **microphone device selector**.
- **Server-Side Audio Fallback (`MediaRecorder` -> Cloud STT):** Uploads recorded audio chunks/blobs to `/api/audio/transcribe-chunk` and `/api/sessions/{id}/complete`, transcribing via **Groq Whisper (`whisper-large-v3-turbo`)**, **Gemini Audio (`gemini-2.0-flash` / `gemini-2.5-flash`)**, or optional **Local Vosk** (`ffmpeg` offline fallback) when browser speech recognition drops words.

### 3. Role-Calibrated AI Coaching (8 Evaluation Rubrics)
Sessions are scored and coached strictly through the speaker's practiced topic, `targetRole`, and `accountTrack` — avoiding generic feedback:

| Role Track | Sweet Spot (WPM) | Focus & Evaluation Criteria |
| :--- | :--- | :--- |
| **Faculty Lecture, Teaching & Academic Seminar** | `115–142 WPM` | Intuitive framing before notation, concrete analogies, note-taking pauses |
| **Technical Viva & Architecture Defense** | `122–150 WPM` | End-to-end system flow, PREP clarity, explicit latency/privacy/cost trade-offs |
| **HR, Admissions & Placement Interview** | `130–155 WPM` | Opening headline, STAR accountability, first-person ownership & measurable outcomes |
| **Debate, MUN & Group Discussion** | `135–162 WPM` | Decisive contention frame, empirical precedent, counter-argument rebuttal |
| **Startup Pitch & Persuasion** | `138–165 WPM` | Urgent pain hook in 15s, clear differentiator, proof & closing ask |
| **Leadership, Management & Product Strategy** | `125–150 WPM` | Bottom Line Up Front (BLUF), risk & stakeholder alignment, next-step owners |
| **Keynote, Public Speaking & Stage Address** | `120–145 WPM` | Opening contrast/question, Rule of Three, 1-second deliberate pauses |
| **Universal Communication & Fluency** | `125–155 WPM` | Direct main point, concrete examples, filler control |

### 4. Multi-Tier AI Router & Speech Polisher
- **Multi-Provider Resilience:** Routes through **Google Gemini (`gemini-2.0-flash`, `gemini-2.5-flash`)** -> **Groq (`llama-3.3-70b-versatile`, `llama-3.1-8b-instant`)** -> **OpenAI (`gpt-4o-mini`)** -> **Local Ollama (`gemma:2b`)** -> **VASE Engine** (role-calibrated deterministic fallback extracting spoken keywords and structural signals).
- **Topic-Enhanced Speech Polisher (`/api/sessions/polish`):** Repairs voice-to-text phonetic mishears, removes verbal crutches, builds a clean enhanced version from the speaker's own ideas, suggests sharper power phrases, and generates a tailored action drill.

### 5. Campus TPO Portal, Leaderboard & Certificates
- **TPO Cohort Dashboard (`/tpo`):** Displays total enrolled candidates, practice runs, readiness index, branch-wise heatmaps, searchable candidate tables, and one-click CSV cohort export.
- **Verifiable Cumulative Certificates (`/verify/:id`):** Unlocks tiered mastery certificates (`Bronze`, `Silver`, `Gold` divisions) once users complete 3+ sessions and meet progress criteria.
- **Pricing & Campus Pilot Tiers (`/pricing`):** Free practice access, 4-Week Campus Pilot & Professors Speaking League preview, and `₹49/mo` (`₹129/3 mos`, `₹399/yr`) Pro plans.

---

## System Architecture

```
+-----------------------------------------------------------------------------+
|                           VANIDARPAN PLATFORM                               |
+-----------------------------------------------------------------------------+
|                                                                             |
|  CLIENT (React 18 + TypeScript + Vite)                                      |
|  - Webcam Vision: TensorFlow.js FaceMesh + Pose Detection (100% Local)      |
|  - Audio Capture: Web Speech API + MediaRecorder + Mic Level & Selector     |
|  - Pages: Home, Scenarios, Practice, Report, Dashboard, TPO, Pricing, FAQ   |
|         |                                                 ^                 |
|         | REST (/api/*) + WebSocket (/ws/audio)           | JSON / Metrics  |
|         v                                                 |                 |
|  BACKEND (FastAPI + Uvicorn - main.py -> server/app.py)                     |
|  - Security Middleware: Sliding-window Rate Limiter + HTTP Security Headers |
|  - Auth & Profile: bcrypt + JWT tokens, Google/OTP flows, targetRole meta   |
|  - Audio STT: Groq Whisper -> Gemini Flash Audio -> Local Vosk               |
|  - Coaching LLM: Gemini 2.0/2.5 Flash -> Groq Llama 3.3 -> OpenAI -> VASE   |
|         |                                                                   |
|         v                                                                   |
|  DATABASE LAYER (server/database.py)                                        |
|  - Primary: PostgreSQL / Supabase (asyncpg, auto-migrated schema helpers)   |
|  - Fallback: Local SQLite (vanidarpan.db / aiosqlite)                       |
+-----------------------------------------------------------------------------+
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, TypeScript, Vite 5, Tailwind CSS, Radix UI (`shadcn/ui`), Wouter, TanStack Query, Framer Motion, Recharts |
| **Client-Side Vision** | TensorFlow.js (`@tensorflow/tfjs`), `@tensorflow-models/face-landmarks-detection`, `@tensorflow-models/pose-detection` |
| **Backend** | Python 3.11+, FastAPI, Uvicorn, Gunicorn, WebSockets, Pydantic v2, SQLAlchemy (Async) |
| **Database** | PostgreSQL / Supabase (`asyncpg`, `psycopg2-binary`), SQLite fallback (`aiosqlite`) |
| **Speech & LLM** | Web Speech API, Groq Whisper (`whisper-large-v3-turbo`), Google Gemini (`gemini-2.0-flash` / `gemini-2.5-flash`), Groq (`llama-3.3-70b-versatile`), OpenAI (`gpt-4o-mini`), Ollama (`gemma:2b`), Vosk |
| **Security** | bcrypt, JWT (`python-jose`), per-IP rate limiting, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` |

---

## Project Structure

```
miral/
├── main.py                        # Root ASGI/Uvicorn entrypoint (Render & production)
├── render.yaml                    # Render Web Service build & start blueprint
├── package.json                   # Frontend scripts & dependencies
├── requirements.txt               # Python backend dependencies
├── vite.config.ts                 # Vite config (dev port 5000, proxies /api -> :8000)
├── .env.example                   # Sample environment variable template
├── client/
│   ├── src/
│   │   ├── components/            # Shared UI primitives & feature components
│   │   ├── hooks/                 # use-audio-recorder, use-webcam, useAIFeatures, etc.
│   │   ├── lib/                   # face-detection.ts, posture-detection.ts, queryClient.ts
│   │   ├── pages/                 # home, practice, report, scenarios, tpo, pricing, profile, etc.
│   │   ├── utils/                 # auth.ts (session & profile metadata helpers)
│   │   └── App.tsx                # Client routes (/tpo, /practice, /report/:id, /verify/:id, ...)
│   └── public/                    # Static icons & brand assets
├── server/
│   ├── app.py                     # FastAPI factory, CORS, rate limiter, health & static serving
│   ├── config.py                  # Pydantic settings loader (.env & os.environ)
│   ├── database.py                # Async PostgreSQL/Supabase engine + SQLite fallback
│   ├── models.py                  # SQLAlchemy ORM models (User, Session, Feedback, ResetToken)
│   ├── schemas.py                 # Pydantic request/response contracts
│   ├── auth.py                    # Password hashing & JWT authentication
│   ├── storage.py                 # Database read/write repository helpers
│   ├── routes.py                  # REST endpoints (auth, sessions, polish, live coach, TPO)
│   ├── ollama_service.py          # Multi-tier AI router, 8 role rubrics, speech polisher, VASE
│   ├── openai_service.py          # Audio transcription cascade (Groq Whisper / Gemini / Vosk)
│   ├── audio_utils.py             # Multilingual filler detection & honest confidence scoring
│   ├── realtime.py                # Real-time WebSocket audio streaming handler (/ws/audio)
│   └── main.py                    # Local development runner inside server/
└── shared/                        # Shared schema contracts (Drizzle / TypeScript)
```

---

## Local Installation & Setup

### Prerequisites
- **Node.js** `20+` and `npm`
- **Python** `3.11+`
- PostgreSQL / Supabase connection string *(optional locally — falls back to `vanidarpan.db` SQLite automatically)*
- API key for **Google Gemini** (`GEMINI_API_KEY`, starts with `AIza...`) and/or **Groq** (`GROQ_API_KEY`, starts with `gsk_...`)

### 1. Clone & Configure Environment
```bash
git clone https://github.com/Niharika0613/miral.git
cd miral
cp .env.example .env
```

Update `.env` with your keys:
```env
DATABASE_URL=sqlite+aiosqlite:///./vanidarpan.db
GEMINI_API_KEY=AIza...
GROQ_API_KEY=gsk_...
SECRET_KEY=replace-with-strong-32-char-secret
```

### 2. Start Backend (FastAPI — Port `8000`)
```bash
python -m venv venv

# Windows:
venv\Scripts\activate
# Linux / macOS:
# source venv/bin/activate

pip install -r requirements.txt
python main.py
```

### 3. Start Frontend (Vite — Port `5000`)
In a second terminal:
```bash
npm install
npm run dev
```

Open [http://localhost:5000](http://localhost:5000) (`vite.config.ts` proxies `/api/*` requests directly to `http://localhost:8000`).

---

## Environment Variables & Render Deployment

`render.yaml` deploys VaniDarpan as a single Web Service:

- **Build Command:** `npm install && npm run build && pip install --upgrade pip && pip install -r requirements.txt`
- **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`

| Variable | Required | Notes |
| :--- | :--- | :--- |
| `DATABASE_URL` | Recommended | PostgreSQL / Supabase URL (use Supabase **Session Pooler** URI if on IPv4-only hosting; falls back to SQLite if unset) |
| `GEMINI_API_KEY` | Recommended | Google AI Studio key (`AIza...`) for primary coaching, speech polish & audio fallback |
| `GROQ_API_KEY` | Recommended | Groq Cloud key (`gsk_...`) for `whisper-large-v3-turbo` audio STT & Llama 3.3 fallback |
| `SECRET_KEY` | Recommended | Strong random string used to sign JWT auth tokens |
| `OPENAI_API_KEY` | Optional | Fallback OpenAI `gpt-4o-mini` coaching & speech polish inference |
| `CORS_ORIGINS` | Optional | Comma-separated allowed origins (defaults to `*`) |

---

## Core API Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | Service health, Vosk availability, Ollama URL check |
| `POST` | `/api/auth/signup`, `/api/auth/login` | Account registration & JWT authentication |
| `POST` | `/api/auth/google`, `/api/auth/phone/send-otp` | Google sign-in & phone OTP verification |
| `GET`, `PUT` | `/api/users/{user_id}/profile` | Fetch or update `targetRole`, `accountTrack`, campus details |
| `POST`, `GET` | `/api/sessions` | Create and list practice sessions |
| `POST` | `/api/sessions/{session_id}/complete` | Finalize metrics, transcribe backup audio, save coaching output |
| `POST` | `/api/feedback/live` | Periodic 18s live coaching pulse during practice |
| `POST` | `/api/audio/transcribe-chunk` | Server fallback audio transcription chunk endpoint |
| `POST` | `/api/sessions/polish` | Role-calibrated transcript repair, enhanced response & vocabulary |
| `GET` | `/api/tpo/stats`, `/api/tpo/heatmap`, `/api/tpo/students`, `/api/tpo/export-csv` | Campus readiness aggregates & CSV download |
| `WS` | `/ws/audio` | Real-time streaming audio WebSocket |

---

## Verification Checks

```bash
# TypeScript check & production Vite build
npm run check
npm run build

# Python syntax check across server modules
python -m py_compile server/config.py server/schemas.py server/ollama_service.py server/openai_service.py server/routes.py server/app.py
```

---

## License

This project is open source under the **MIT License**.
