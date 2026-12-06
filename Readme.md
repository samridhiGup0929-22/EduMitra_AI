# EduMitra

**An AI learning companion for students.** Ask a tutor in English, Hindi or Hinglish, talk to it out loud, turn any topic into an animated video lesson, and keep notes, quizzes, a study planner and progress analytics in one workspace.

**Live demo:** https://edu-mitra-ai-eight.vercel.app

---

## Features

| Area | What it does |
| --- | --- |
| **AI Tutor** | Step-by-step explanations and follow-ups, tuned to the student's language, level and style. Conversations are saved to the account. |
| **Voice Tutor** | Speak a question and hear the answer. The free mode uses the browser's Web Speech APIs; a Gemini Live mode is optional. |
| **EduMitra Studio** | Generates an animated lesson video from a topic: script, storyboard and animation planning with Gemini, narration with local Piper TTS, and rendering with FFmpeg. A cloud "generative video" mode is available through a configured provider. |
| **My Learning, Notes, PDF** | Learning library, AI-assisted notes and PDF upload. |
| **Practice & Quiz** | Quiz generation and answer evaluation. |
| **Study Planner and Timer** | Plan study sessions and track focused time. |
| **Progress Analytics** | Charts of learning activity and progress. |
| **Notifications and Settings** | Reminders and per-student learning preferences. |

Supported teaching languages: **English, Hindi and Hinglish**.

---

## Architecture

```
Browser (React + Vite, Vercel)
        │  HTTPS, JWT
        ▼
Node.js / Express API (Render)  ──►  MongoDB
        │  server-to-server, private API key
        ├──────────────►  FastAPI AI service (Render)  ──►  Google Gemini
        │
        └──►  Piper (local TTS) + FFmpeg + sharp   →   Studio videos (media storage)
```

- The **browser never talks to the AI service** and never sees any API key. The Node API authenticates the student, checks authorization and then calls the AI service with a shared private key.
- **CORS** is an exact allow-list of frontend origins.
- Generated Studio media is stored locally by default, or in any S3-compatible bucket.

---

## Tech stack

- **Frontend:** React, Vite, React Router, Recharts, lucide-react
- **Backend:** Node.js 20+, Express, Mongoose (MongoDB), JWT, bcrypt, Helmet, express-rate-limit, multer, sharp, ffmpeg-static
- **AI service:** Python 3.11+, FastAPI, Pydantic, httpx, google-genai
- **AI and media:** Google Gemini (OpenAI-compatible endpoint), Piper TTS, FFmpeg
- **Hosting:** Vercel (frontend), Render (backend and AI service), MongoDB Atlas

---

## Repository structure

```
EduMitra_AI/
├── client/
│   └── dashboard/        # React + Vite app
├── server/               # Express API (auth, learning data, Studio, gateway to AI)
│   ├── src/
│   └── install-piper.sh  # downloads Piper + voice models at build time
├── ai-service/           # FastAPI service (tutor, notes, quiz, PDF, voice, Studio scripts)
│   └── app/
└── README.md
```

More detail on every environment variable is in `server/README.md` and `ai-service/README.md`.

---

## Run locally

You need three things running: MongoDB, the AI service and the Node API, plus the dashboard.

**Prerequisites:** Node.js 20+, Python 3.11+, a MongoDB connection string, a Google Gemini API key.

### 1. AI service

```bash
cd ai-service
python -m venv .venv
source .venv/bin/activate          # Windows: .\.venv\Scripts\Activate.ps1
pip install -e .
cp .env.example .env               # Windows: Copy-Item .env.example .env
```

Fill in `ai-service/.env`:

- `AI_SERVICE_API_KEY`: a random secret of at least 32 bytes
- `LLM_API_KEY`: your Gemini API key
- `LLM_BASE_URL`: `https://generativelanguage.googleapis.com/v1beta/openai/`
- `LLM_MODEL`: a Gemini model ID that is enabled for your key

```bash
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Health check: http://127.0.0.1:8000/health (should show `provider_configured: true`).

### 2. Node API

```bash
cd server
npm install
cp .env.example .env
```

Fill in `server/.env`:

- `MONGODB_URI`, `JWT_SECRET` (at least 32 bytes)
- `AI_SERVICE_URL=http://127.0.0.1:8000` and the **same** `AI_SERVICE_API_KEY` as the AI service
- `CLIENT_ORIGIN=http://localhost:5173` (exact origin, no path)
- For Studio narration: `PIPER_EXECUTABLE` and the `PIPER_VOICE_*` model paths (see below)

```bash
npm run dev
```

The API listens on port 5000 and exposes `GET /api/health`.

### 3. Dashboard

```bash
cd client/dashboard
npm install
npm run dev
```

The dev server proxies `/api` to `http://localhost:5000` (`VITE_API_PROXY_TARGET`).

### Studio narration locally (Piper)

Studio narration needs the Piper executable and one `.onnx` voice model plus its `.onnx.json` file per voice. Download them from the Piper releases and the `rhasspy/piper-voices` repository, then set:

```
PIPER_EXECUTABLE=/path/to/piper
PIPER_VOICE_EN_DEFAULT=/path/to/english.onnx
PIPER_VOICE_EN_ALTERNATE=/path/to/english-2.onnx
PIPER_VOICE_HI_DEFAULT=/path/to/hindi.onnx
PIPER_VOICE_HI_ALTERNATE=/path/to/hindi-2.onnx
```

FFmpeg does not need to be installed separately; it is bundled through `ffmpeg-static`.

---

## Deployment

| Part | Platform | Notes |
| --- | --- | --- |
| Dashboard | Vercel | Root `client/dashboard`. Set `VITE_API_BASE_URL=https://<api-host>/api` as a **Config** (not Secret) variable, then redeploy, because Vite bakes it in at build time. |
| Node API | Render (Web Service, root `server`) | Build command: `npm install && bash install-piper.sh`. Start command: `npm start`. |
| AI service | Render (Web Service, public `https`) | Start with `uvicorn app.main:app --host 0.0.0.0 --port $PORT`. |
| Database | MongoDB Atlas | Allow Render's outbound access. |

**Node API environment (Render):**

```
MONGODB_URI, JWT_SECRET
CLIENT_ORIGIN=https://<your-production-domain>.vercel.app        # comma-separated, each entry starts with https://
AI_SERVICE_URL=https://<ai-service-host>                         # no trailing path
AI_SERVICE_API_KEY=<same key as the AI service>
AI_SERVICE_TIMEOUT_MS=120000                                     # 1000 to 120000
PIPER_EXECUTABLE=./piper-bin/piper/piper
PIPER_VOICE_EN_DEFAULT=./voices/english-default.onnx
PIPER_VOICE_EN_ALTERNATE=./voices/english-alternate.onnx
PIPER_VOICE_HI_DEFAULT=./voices/hindi-default.onnx
PIPER_VOICE_HI_ALTERNATE=./voices/hindi-alternate.onnx
```

`install-piper.sh` downloads the Piper binary and four voice models into `server/piper-bin` and `server/voices` during the Render build, so Studio narration works without Docker.

**AI service environment (Render):**

```
AI_SERVICE_API_KEY, LLM_API_KEY, LLM_BASE_URL, LLM_MODEL
LLM_TIMEOUT_SECONDS=90
```

Share only the **production** Vercel domain. Per-deployment preview URLs are protected by Vercel and ask for a login.

---

## Known limitations

- **Free-tier cold starts.** Render free instances sleep after inactivity. Open `/api/health` and the AI service's `/health` a few minutes before a demo, then send one test question.
- **Studio media is not permanent on local storage.** Videos are written to the instance's disk and disappear on redeploy. Use `MEDIA_STORAGE_PROVIDER=s3` for durable storage.
- **Studio needs memory.** Piper and the FFmpeg render are RAM-heavy; a 512 MB instance may restart on long videos. Prefer 1-minute lessons on small instances.
- **Gemini availability.** Google can return `503` when a model is busy or `429` when a quota is reached. The AI service retries automatically; if errors persist, switch `LLM_MODEL` to another Gemini model.
- **Browser voice** relies on the browser's speech recognition and works best in desktop Chrome on a stable network.

---

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| "AI service is unavailable" | `AI_SERVICE_URL` is missing or points to `127.0.0.1` on the deployed API; it must be the AI service's public `https` URL. Restart the API after changing it. |
| Login blocked, CORS error in the console | The site's exact origin is not in `CLIENT_ORIGIN`. Every entry needs `https://` and no trailing slash. |
| "Route not found" on login | `VITE_API_BASE_URL` is missing the `/api` suffix. |
| "A valid AI service key is required" | `AI_SERVICE_API_KEY` differs between the API and the AI service. |
| Studio says Piper is not configured | `install-piper.sh` did not run in the build command, or the `PIPER_*` variables are missing. |
| "The AI provider could not complete this request" | Gemini returned an error. Check the AI service logs for the status code and adjust the model or wait for the quota to reset. |
| Voice Tutor: "speech recognition unavailable" | Use Chrome, allow the microphone, and check the network or VPN. |

---

## Security

- All secrets (`JWT_SECRET`, API keys, database URI) live in server-side environment variables. `.env` files are never committed.
- Only `https` AI service URLs are accepted outside localhost; CORS accepts only listed origins.
- `VITE_`-prefixed variables are public in the browser bundle. Never put keys in them.

---

## Author

**Samridhi Gupta**: [github.com/samridhiGup0929-22](https://github.com/samridhiGup0929-22)
