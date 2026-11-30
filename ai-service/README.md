# EduMitra AI Service

Private, modular FastAPI service for EduMitra AI tutoring. The Node.js backend
should authenticate students, enforce authorization, and call this service
server-to-server. Do not call this API directly from a browser.

## Requirements and setup

- Python 3.11 or newer
- An OpenAI-compatible chat-completions provider and API key
- A random service-to-service key shared securely with the Node.js backend

From `ai-service/`:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e .
Copy-Item .env.example .env
```

Set the values in `.env`. Generate independent random values for
`AI_SERVICE_API_KEY`; set `LLM_API_KEY` to the secret from your chosen provider.
`LLM_BASE_URL` and `LLM_MODEL` select the provider-compatible endpoint and model.
Never commit `.env` or expose these values to client-side code.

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
  examples, teaching steps, and follow-up questions.
- `POST /api/v1/notes/generate` — creates structured notes from a topic or
  supplied source text.
- `POST /api/v1/quizzes/generate` — returns quiz questions, choices, and answer
  keys from a topic or source text.
- `POST /api/v1/evaluations/answer` — evaluates a student's answer against an
  expected answer and optional rubric, returning feedback and weak-topic signals.
- `POST /api/v1/documents/extract` — extracts bounded text from a PDF upload.
  The service does not persist uploaded files; Node.js owns document storage and
  student-scoped authorization.

Language values are `en`, `hi`, and `hinglish`. Topic/source requests and all
LLM-produced structures are validated with Pydantic. Errors use a JSON `error`
object and never include provider secrets or raw provider response bodies.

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
Provider-specific settings are read from environment variables, structured
outputs are parsed and validated against Pydantic models, and provider
timeouts/invalid responses are converted to safe service errors.
