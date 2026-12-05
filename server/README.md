# EduMitra API

The Node.js API is the authenticated gateway for the EduMitra dashboard. It
stores student-owned learning data in MongoDB and calls the private FastAPI
service for AI features. The browser must not call the AI service directly.

## Requirements and setup

- Node.js 20 or newer
- npm
- MongoDB
- `ai-service/` running for AI tutor, notes, quiz-generation, PDF, and Studio script generation
- Studio rendering dependencies (`sharp` and the bundled `ffmpeg-static` executable), installed with `npm install`; no system FFmpeg or Redis service is required
- A local Piper executable and voice models for each language/voice used by Studio

From this directory:

```powershell
npm install
Copy-Item .env.example .env
```

Set the following values in `.env`:

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | No | API port; defaults to `5000` |
| `CLIENT_ORIGIN` | For browser clients | Comma-separated exact frontend origins, such as `https://app.example.com,https://preview.example.com`; do not include paths or use `*` |
| `MONGODB_URI` | Yes | MongoDB connection string |
| `JWT_SECRET` | Yes | Random secret of at least 32 UTF-8 bytes |
| `JWT_EXPIRES_IN` | No | JWT lifetime; defaults to `1h` |
| `AI_SERVICE_URL` | For AI/PDF | FastAPI URL; HTTP is allowed only for localhost |
| `AI_SERVICE_API_KEY` | For AI/PDF | Same private service key configured in `ai-service/.env` |
| `AI_SERVICE_TIMEOUT_MS` | No | AI request timeout from 1000 to 120000 ms; defaults to `45000` |
| `AI_VIDEO_PROVIDER` | For generative video | Set to `magic_hour` to select Magic Hour, or `gemini_omni` to select the separate Gemini adapter |
| `MAGIC_HOUR_API_KEY` | For Magic Hour video | Server-only Magic Hour API key; never put this in the dashboard environment |
| `GEMINI_VIDEO_API_KEY` | For Gemini video | Optional server-only Gemini API key; Gemini is not selected by default |
| `GEMINI_VIDEO_MODEL` | For Gemini video | Current supported Gemini video model ID for the account |
| `AI_VIDEO_DAILY_LIMIT` | No | Per-student daily generation-attempt limit; defaults to `1` |
| `PDF_MAX_UPLOAD_MB` | No | Maximum PDF upload size in MB; defaults to `10` |
| `VOICE_MAX_UPLOAD_MB` | No | Maximum voice recording size in MB; defaults to `10` |
| `PIPER_EXECUTABLE` | For Studio narration | Piper CLI executable; defaults to `piper` on `PATH` |
| `PIPER_VOICE_EN_DEFAULT`, `PIPER_VOICE_EN_ALTERNATE` | For English narration | Paths to the selected local English `.onnx` Piper voice models |
| `PIPER_VOICE_HI_DEFAULT`, `PIPER_VOICE_HI_ALTERNATE` | For Hindi narration | Paths to the selected local Hindi `.onnx` Piper voice models; Hinglish uses Hindi |
| `MEDIA_STORAGE_PROVIDER` | No | `local` by default, or `s3` for private S3-compatible media storage |
| `MEDIA_STORAGE_DIR` | No | Local private media directory; defaults to `server/var/media` |
| `S3_ENDPOINT` | For S3 | Optional S3-compatible service endpoint |
| `S3_BUCKET` | For S3 | Private bucket used for generated media |
| `S3_REGION` | For S3 | Bucket region; defaults to `us-east-1` |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | For S3 | Optional pair; omit both when the deployment provides an AWS credential role |

Browser requests are allowed only from the HTTP(S) origins listed in
`CLIENT_ORIGIN`. Requests without an `Origin` header remain usable for
server-to-server clients; unlisted browser origins receive no CORS permission.
The API allows `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, and `OPTIONS`, with
`Content-Type` and `Authorization` headers.

Generate secrets rather than using example values. In PowerShell:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Use a private `AI_SERVICE_API_KEY` of at least 32 bytes and set the same value
in both server-side `.env` files. Do not commit `.env` or expose these values to
the frontend.

The default Voice Tutor uses the browser Web Speech APIs for speech recognition
and playback, and the authenticated AI Tutor endpoint for Gemini-generated
answers. It does not use a paid speech API. Browser recognition support and
language availability vary by browser.

Studio narration requires a local Piper installation and separate voice model
files; it does not call Sarvam or another speech API. Install Piper locally and
download voice models whose licenses suit your use. Configure all four
`PIPER_VOICE_*` paths in this server's `.env`, or remove voice choices you do
not plan to offer. Models are not bundled with the application.

## Run

```powershell
npm run dev
```

Use `npm start` for regular startup. The API remains available while MongoDB
retries its connection; database-dependent requests return `503` while it is
disconnected.

## Authentication

Register: `POST /api/auth/register`

```json
{
  "name": "Aarav Sharma",
  "email": "aarav@example.com",
  "password": "a-strong-password"
}
```

Login: `POST /api/auth/login`

```json
{
  "email": "aarav@example.com",
  "password": "a-strong-password"
}
```

Both return a JWT and public user details. Duplicate email returns `409`;
invalid credentials return a generic `401`. Authenticated requests send
`Authorization: Bearer <token>`. `GET /api/auth/me` returns the current user.

## Learning API

All endpoints below except `/api/health` require a bearer token. Data is scoped
to the authenticated student.

| Area | Routes |
| --- | --- |
| Account | `GET/PATCH /api/users/me`, `PATCH /api/users/me/password` |
| Preferences | `GET/PUT /api/preferences` |
| Study planner | `GET/POST /api/planner/sessions`, `GET/PUT/DELETE /api/planner/sessions/:id`, `PATCH /api/planner/sessions/:id/complete` |
| Pomodoro timer | `GET /api/timer/state`, `POST /api/timer/start`, `/pause`, `/resume`, `/complete`, `/reset`, `GET /api/timer/history` |
| Notifications | `GET /api/notifications`, `GET /api/notifications/unread-count`, `PATCH /api/notifications/read-all`, `PATCH /api/notifications/:id/read`, `DELETE /api/notifications/:id` |
| Notes | `GET/POST /api/notes`, `GET/PUT/DELETE /api/notes/:id`, `PATCH /api/notes/:id/pin` |
| Quizzes | `GET /api/quizzes`, `GET /api/quizzes/:id`, `POST /api/quizzes/:id/submit`, `GET /api/quizzes/history`, `GET /api/quizzes/weak-topics` |
| AI tutor and learning | `POST /api/ai/tutor/explain`, `GET /api/ai/tutor/conversations`, `GET/DELETE /api/ai/tutor/conversations/:id`, `POST /api/ai/notes/generate`, `POST /api/ai/quizzes/generate`, `POST /api/ai/evaluations/answer` |
| Voice Tutor | Browser voice uses `POST /api/ai/tutor/explain` and the existing user-scoped AI Tutor conversation routes. Optional Gemini Live and legacy recorded endpoints remain available under `/api/voice`. |
| EduMitra Studio | `POST/GET /api/studio/projects`, `GET/DELETE /api/studio/projects/:id`, `POST /api/studio/projects/:id/approve`, `POST /api/studio/projects/:id/retry`, `GET /api/studio/projects/:id/video` |
| PDF learning | `POST /api/documents/upload` (multipart field `file`), `GET /api/documents`, `GET/DELETE /api/documents/:id`, `POST /api/documents/:id/ask`, `POST /api/documents/:id/summarize` |
| Dashboard and analytics | `GET /api/dashboard/summary`, `GET /api/analytics/summary?days=7\|30\|90` |

Real-time Gemini Live Voice Tutor requires a valid student JWT. `POST /api/voice/live-token`
returns a single-use, short-lived Gemini token and its constrained Live setup;
the long-lived Gemini API key remains in `ai-service/.env`. Session-resumption
handles are wrapped in short-lived tokens bound to the authenticated student.
Completed Live turns are saved under that student's voice conversation only
when `privacy.aiDataRetention` is enabled. Live microphone audio is not stored.

`PUT /api/preferences` stores appearance, study, schedule, notification,
privacy, and media preferences. Custom learning reminders accept up to five
entries with a label, local time, selected weekdays, and enabled state.
Download and playback preferences are stored for future media features; the
dashboard does not currently include a course-video player or media downloader.

## Generative Video Studio

The Studio keeps the existing local slide-animation workflow and adds a separate
real-video workflow. Magic Hour is selected by the example configuration;
generation remains unavailable until `MAGIC_HOUR_API_KEY` is configured on the
backend. The Magic Hour adapter uses the documented `default` model, which
selects a model based on the account plan, resolution, and duration. Gemini
remains available as a separate adapter when explicitly selected with
`AI_VIDEO_PROVIDER=gemini_omni`, `GEMINI_VIDEO_API_KEY`, and
`GEMINI_VIDEO_MODEL`. Provider credentials are never sent to React.

Before video submission, the server reads the account balance and requests
read-only credit estimates for every scene. The dashboard displays the estimate
and balance; a student must explicitly approve the estimate. The server
rechecks both immediately before queueing and before each clip request, and
blocks generation if either check fails or the balance is insufficient. Magic
Hour charges credits when a generation is queued; estimates and model
availability depend on the account and selected settings and may change. The
adapter never purchases credits or enables billing. No real generation request
is used in automated tests. See [Magic Hour authentication](https://docs.magichour.ai/get-started/authentication.md),
[Magic Hour API documentation](https://docs.magichour.ai/), and
[Magic Hour pricing](https://magichour.ai/api#api-cost-calculator) for current
account and provider restrictions.

A daily per-student attempt limit defaults to one; each retry consumes another
attempt and requires a new confirmation. Scene planning is separately
consent-gated and uses the existing FastAPI/Gemini service. Uploaded images and
completed videos use configured private media storage and authenticated,
owner-scoped routes. Magic Hour supports both text-to-video and image-to-video.
The uploaded image is sent to Magic Hour only after the user confirms
generation. The background worker downloads completed clips and composes the
final private MP4 with FFmpeg. Cancellation stops EduMitra's job; a provider
operation already submitted may continue.

Authenticated routes:

| Route | Purpose |
| --- | --- |
| `GET /api/studio/projects/video-capabilities` | Provider status, read-only account credit status, and current student's daily usage |
| `POST /api/studio/projects/video-estimate` | Read-only full-video estimate and balance for `durationSeconds`, `resolution`, `mode`, and `audio` |
| `POST /api/studio/projects/video-jobs` | Queue text-to-video or image-to-video scene planning; multipart image field is `image` |
| `PUT /api/studio/projects/video-jobs/:id/scenes` | Edit/reorder scene prompts before generation |
| `POST /api/studio/projects/:id/approve` | Queue paid generation; JSON body must include `{"confirmPaidGeneration":true}` |
| `POST /api/studio/projects/:id/retry` | Retry a failed generation; paid jobs require the same confirmation field |
| `POST /api/studio/projects/video-jobs/:id/cancel` | Cancel a queued or processing job; an upstream operation may continue |
| `GET /api/studio/projects/:id/video` | Authenticated inline playback/download of the completed MP4 |

For multipart job creation, provide `prompt`, `mode` (`text_to_video` or
`image_to_video`), `durationSeconds` (3–15), `aspectRatio` (`16:9`, `9:16`,
`1:1`), `resolution`, `language`, and `confirmScenePlanning=true`. Image mode
also requires a JPEG, PNG, or WebP file no larger than 10 MB. Scene planning
uses the existing FastAPI/Gemini service; real clip generation starts only
after a separate explicit confirmation of the displayed credit estimate.
Magic Hour uses `GET /v1/account`, `GET /v1/estimate/video`,
`POST /v1/text-to-video`, `POST /v1/image-to-video`,
`POST /v1/files/upload-urls`, and `GET /v1/video-projects/{id}`. Private images
are uploaded to the returned signed URL; generated clip downloads are copied
into the existing private media storage before FFmpeg composition.

Example planner session:

```json
{
  "subject": "Biology",
  "topic": "Cell structure",
  "startAt": "2026-06-15T10:00:00.000Z",
  "endAt": "2026-06-15T10:45:00.000Z",
  "breakDurationMinutes": 5
}
```

Example timer start (omitted durations use the 25/5-minute defaults):

```json
{
  "studyDurationMinutes": 25,
  "breakDurationMinutes": 5,
  "subject": "Biology",
  "topic": "Cell structure"
}
```

Example AI tutor request:

```json
{
  "topic": "Photosynthesis",
  "language": "en"
}
```

Generate/save notes with `POST /api/ai/notes/generate`:

```json
{
  "topic": "Photosynthesis",
  "save": true
}
```

Generate a quiz with `POST /api/ai/quizzes/generate`:

```json
{
  "topic": "Photosynthesis",
  "difficulty": "medium",
  "questionCount": 5
}
```

The quiz endpoint persists questions and answers server-side; submission
accepts question IDs and selected answer indexes only. Scores are calculated by
the Node API, not accepted from the browser.

## Data integrity and errors

Planner sessions, timer records, conversations, notes, quizzes, attempts,
documents, preferences, and notifications are stored in MongoDB and scoped by
the authenticated user. Analytics should be derived from these actual records;
the API does not synthesize learning activity when a student has none.

PDF file bytes are stored in MongoDB GridFS. Extracted document text is bounded
by the AI service configuration. Voice Tutor authenticates the student in Node,
does not retain raw microphone recordings, and stores generated reply audio in a
private local directory by default or a private S3-compatible bucket when
configured. Audio is served only through an authenticated, ownership-checked
endpoint. When AI data retention is disabled, voice transcripts and reply audio
are returned to the active browser session without persistence.

Studio stores projects and job state in MongoDB, reviews the generated
storyboard before paid narration/rendering, and processes jobs through an
atomic MongoDB-backed worker queue. Redis/BullMQ is not required; the queue is
isolated behind the Studio worker so it can be replaced if deployment scale
requires it. Rendered lessons use animated 2D motion-graphic scenes, Sarvam
narration, and a bundled FFmpeg encoder. A project is marked complete only
after the MP4 container is checked and FFmpeg successfully decodes the final
file. Generated video is private media and only available through an
authenticated, ownership-checked stream endpoint.

AI and speech provider calls use server-side credentials and are never exposed
to the browser. `npm test` runs the focused API-side storage, authentication,
audio validation, and video rendering tests. The real MongoDB auth persistence
test is skipped unless `EDUMITRA_AUTH_TEST_MONGODB_URI` points to a disposable
database named `edumitra_auth_test` or `edumitra_auth_test_*`; it removes only
the uniquely generated user it creates. Do not point it at a production
database. Smart reminders are created when authenticated
notification endpoints are requested (the dashboard refreshes those endpoints
while open); they do not depend on browser permission. Errors use JSON `{ "error": "..." }`; validation
errors return `400` and include a `details` array. The server does not expose
internal error details to API clients.
