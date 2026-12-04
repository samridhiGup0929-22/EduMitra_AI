# EduMitra AI Service

Private, modular FastAPI service for EduMitra AI tutoring. The Node.js backend
should authenticate students, enforce authorization, and call this service
server-to-server. Do not call this API directly from a browser.

## Requirements and setup

- Python 3.11 or newer
- A Google Gemini API key and a Gemini model enabled for your account
- A random service-to-service key shared securely with the Node.js backend

From `ai-service/`:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e .
Copy-Item .env.example .env
```

Set the values in `.env`. Generate independent random values for
`AI_SERVICE_API_KEY` (at least 32 bytes); set `LLM_API_KEY` to your Gemini API
key, `LLM_MODEL` to a Gemini model ID enabled for that key, and
`LLM_BASE_URL` to
`https://generativelanguage.googleapis.com/v1beta/openai/`.
The model ID is read from the environment, not embedded in application code.
Never commit `.env` or expose these values to client-side code.

Real-time Voice Tutor uses the same server-side `LLM_API_KEY` with the official
`google-genai` SDK. Set `GEMINI_LIVE_MODEL` to a Live API model enabled for the
project (the example selects `gemini-4-live`; the code assumes no model). The
service creates a single-use, short-lived token constrained to the model and teaching
configuration; only that token and its setup are returned to the authenticated
Node backend. The browser never receives `LLM_API_KEY`. Gemini Live availability
and rate limits depend on the Google AI Studio project and usage tier.
Google's current Live API language table lists both Hindi and English; Hinglish
is requested through the teacher instruction as natural code-switching, not as a
separately listed language. The current Gemini 4 Live rate-limit page lists
65,000 TPM for the free tier and no fixed RPM/RPD; Google notes that actual
capacity varies. Check the project's active limits before deployment.

Browser Voice Tutor and Studio narration do not use Sarvam or any hosted speech
API. Browser speech is handled by the browser's Web Speech APIs; Studio uses
the locally installed Piper executable in the Node.js service. This FastAPI
service keeps the former Sarvam-backed recorded-audio endpoints for
compatibility only. `SARVAM_API_KEY` is optional and is not included in the
example environment file.

## Run

```powershell
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Interactive API documentation is available at `http://127.0.0.1:8000/docs`.

## API

Except for `GET /health`, all routes require the server-side header
`X-AI-Service-Key: <AI_SERVICE_API_KEY>`.

- `GET /health` — liveness and provider configuration status.
- `POST /api/v1/tutor/explain` — returns a definition, explanation, real-world
  examples, teaching steps, a summary, and follow-up questions. Requests can
  select simple, short, detailed, step-by-step, or example-based explanations.
- `POST /api/v1/notes/generate` — creates structured notes from a topic or
  supplied source text.
- `POST /api/v1/quizzes/generate` — returns quiz questions, choices, and answer
  keys from a topic or source text.
- `POST /api/v1/evaluations/answer` — evaluates a student's answer against an
  expected answer and optional rubric, returning feedback, a suggested improved
  answer, and weak-topic signals.
- `POST /api/v1/documents/extract` — extracts bounded text from a PDF upload.
  The service does not persist uploaded files; Node.js owns document storage and
  student-scoped authorization.
- `POST /api/v1/voice/turn` — legacy recorded-audio endpoint. It accepts an
  audio file and bounded context, uses Sarvam for transcription and speech
  output, and requires `SARVAM_API_KEY`; the browser Voice Tutor does not call
  it.
- `POST /api/v1/voice/live-token` — provisions a constrained ephemeral Gemini
  Live token for the authenticated Node backend. It requires the internal
  service key and a configured `LLM_API_KEY`.
- `POST /api/v1/voice/synthesize` — legacy Sarvam-backed speech endpoint. The
  Studio worker uses local Piper directly and does not call this route.
- `POST /api/v1/studio/storyboard` — generates a structured script and
  storyboard for an approved lesson topic. Rendering and media persistence are
  owned by the Node.js backend.

Language values are `en`, `hi`, and `hinglish`. Topic/source requests and all
LLM-produced structures are validated with Pydantic. Errors use a JSON `error`
object and never include provider secrets or raw provider response bodies.
Legacy Sarvam voice endpoints support English, Hindi, and Hinglish. Provider
failures are returned as errors rather than fabricated transcripts, replies,
or audio. New browser speech and local Piper workflows do not require these
routes or credentials.

Run focused service tests with `python -m unittest discover -s tests`.

Example request:

```powershell
curl.exe -X POST http://127.0.0.1:8000/api/v1/tutor/explain `
  -H "Content-Type: application/json" `
  -H "X-AI-Service-Key: $env:AI_SERVICE_API_KEY" `
  -d '{\"topic\":\"Photosynthesis\",\"language\":\"hinglish\",\"level\":\"beginner\"}'
```

Example JSON body:

```json
{
  "topic": "Photosynthesis",
  "language": "hinglish",
  "level": "beginner",
  "context": null,
  "follow_up_count": 3
}
```

## Node.js integration

Configure the Node backend with the internal AI service base URL and the same
service key (for example `AI_SERVICE_URL=http://127.0.0.1:8000` and
`AI_SERVICE_API_KEY=...`). Its HTTP client should call the versioned routes,
send `X-AI-Service-Key`, use bounded timeouts, and forward only server-authorized
student requests. Keep student JWT verification and ownership checks in Node.

## Provider architecture

Business services depend on a small asynchronous LLM provider interface. The
provider factory selects the implementation using `LLM_PROVIDER`; the initial
implementation uses the OpenAI-compatible chat-completions API over `httpx`.
The initial implementation uses Google's OpenAI-compatible Chat Completions
endpoint through `httpx`. Provider settings are read from environment variables,
structured outputs are parsed and validated against Pydantic models, and
provider timeouts/invalid responses are converted to safe service errors.
