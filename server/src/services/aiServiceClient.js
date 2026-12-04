import { ApiError } from "../middleware/errorHandler.js";

function isString(value) {
  return typeof value === "string" && value.length > 0;
}

function isStringArray(value) {
  return Array.isArray(value) && value.every(isString);
}

function hasExpectedResponse(path, data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  if (path === "/api/v1/tutor/explain") {
    return isString(data.definition) &&
      isString(data.explanation) &&
      isString(data.summary) &&
      Array.isArray(data.real_world_examples) &&
      data.real_world_examples.length > 0 &&
      isStringArray(data.real_world_examples) &&
      Array.isArray(data.teaching_steps) &&
      data.teaching_steps.length > 0 &&
      isStringArray(data.teaching_steps) &&
      isStringArray(data.follow_up_questions);
  }
  if (path === "/api/v1/notes/generate") {
    return isString(data.title) &&
      isString(data.summary) &&
      Array.isArray(data.key_points) &&
      data.key_points.length > 0 &&
      isStringArray(data.key_points) &&
      isStringArray(data.definitions) &&
      isStringArray(data.examples);
  }
  if (path === "/api/v1/quizzes/generate") {
    return Array.isArray(data.questions) &&
      data.questions.length > 0 &&
      data.questions.every((question) =>
        question &&
        typeof question === "object" &&
        isString(question.question) &&
        Array.isArray(question.choices) &&
        question.choices.length >= 2 &&
        question.choices.length <= 6 &&
        isStringArray(question.choices) &&
        Number.isInteger(question.answer_index) &&
        question.answer_index >= 0 &&
        question.answer_index < question.choices.length &&
        isString(question.explanation)
      );
  }
  if (path === "/api/v1/evaluations/answer") {
    return Number.isInteger(data.score) &&
      data.score >= 0 &&
      data.score <= 100 &&
      isString(data.feedback) &&
      isString(data.improved_answer) &&
      isStringArray(data.strengths) &&
      isStringArray(data.misconceptions) &&
      isStringArray(data.weak_topics);
  }
  if (path === "/api/v1/documents/extract") {
    return isString(data.file_name) &&
      isString(data.extracted_text) &&
      Number.isInteger(data.page_count) &&
      data.page_count >= 1 &&
      typeof data.truncated === "boolean";
  }
  if (path === "/api/v1/voice/turn") {
    return isString(data.transcript) &&
      isString(data.reply) &&
      ["en", "hi", "hinglish"].includes(data.language) &&
      typeof data.audio_base64 === "string" &&
      data.audio_base64.length >= 100 &&
      data.audio_base64.length % 4 === 0 &&
      /^[A-Za-z0-9+/]+={0,2}$/.test(data.audio_base64) &&
      data.audio_content_type === "audio/wav";
  }
  if (path === "/api/v1/voice/live-token") {
    return isString(data.access_token) &&
      isString(data.model) &&
      data.setup &&
      typeof data.setup === "object" &&
      !Array.isArray(data.setup) &&
      typeof data.expires_at === "string" &&
      !Number.isNaN(Date.parse(data.expires_at));
  }
  if (path === "/api/v1/voice/synthesize") {
    return typeof data.audio_base64 === "string" &&
      data.audio_base64.length >= 100 &&
      data.audio_base64.length % 4 === 0 &&
      /^[A-Za-z0-9+/]+={0,2}$/.test(data.audio_base64) &&
      data.audio_content_type === "audio/wav";
  }
  if (path === "/api/v1/studio/storyboard") {
    return isString(data.title) &&
      isString(data.learning_objective) &&
      isString(data.script) &&
      Array.isArray(data.scenes) &&
      data.scenes.length >= 3 &&
      data.scenes.length <= 8 &&
      data.scenes.every((scene) =>
        scene &&
        typeof scene === "object" &&
        isString(scene.heading) &&
        isString(scene.narration) &&
        isString(scene.visual_description) &&
        isStringArray(scene.key_points) &&
        scene.key_points.length > 0
      );
  }
  return false;
}

function isConfiguredServiceKey(value) {
  const normalized = value?.trim().toLowerCase();
  return Boolean(normalized) && Buffer.byteLength(value.trim(), "utf8") >= 32 &&
    !normalized.startsWith("replace-with") &&
    !normalized.startsWith("your_") && !normalized.startsWith("<");
}

function getServiceConfig() {
  const baseUrl = process.env.AI_SERVICE_URL || "http://127.0.0.1:8000";
  const apiKey = process.env.AI_SERVICE_API_KEY;
  if (!isConfiguredServiceKey(apiKey)) {
    throw new ApiError("AI service is not configured.", {
      status: 503,
      code: "ai_service_unavailable"
    });
  }
  let parsedUrl;
  try {
    parsedUrl = new URL(baseUrl);
  } catch {
    throw new ApiError("AI service URL is invalid.", {
      status: 500,
      code: "ai_service_configuration_error"
    });
  }
  const localHosts = new Set(["127.0.0.1", "localhost", "::1"]);
  if (
    parsedUrl.username ||
    parsedUrl.password ||
    (parsedUrl.protocol !== "https:" && !(parsedUrl.protocol === "http:" && localHosts.has(parsedUrl.hostname)))
  ) {
    throw new ApiError("AI service URL must use HTTPS except for localhost.", {
      status: 500,
      code: "ai_service_configuration_error"
    });
  }
  const timeoutMs = Number(process.env.AI_SERVICE_TIMEOUT_MS || 120_000);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 120_000) {
    throw new ApiError("AI service timeout must be between 1000 and 120000 milliseconds.", {
      status: 500,
      code: "ai_service_configuration_error"
    });
  }
  return {
    baseUrl: parsedUrl.toString().replace(/\/+$/, ""),
    apiKey,
    timeoutMs
  };
}

async function request(path, { body, formData } = {}) {
  const config = getServiceConfig();
  let response;
  try {
    response = await fetch(`${config.baseUrl}${path}`, {
      method: "POST",
      headers: {
        "X-AI-Service-Key": config.apiKey,
        ...(formData ? {} : { "Content-Type": "application/json" })
      },
      body: formData || JSON.stringify(body),
      signal: AbortSignal.timeout(config.timeoutMs)
    });
  } catch (error) {
    const timeout = error.name === "TimeoutError" || error.name === "AbortError";
    throw new ApiError(
      timeout ? "AI service request timed out." : "AI service is unavailable.",
      {
        status: 503,
        code: timeout ? "ai_service_timeout" : "ai_service_unavailable"
      }
    );
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const code = data?.error?.code || "ai_service_error";
    const userInputErrors = {
      document_too_large: "The PDF exceeds the AI service upload limit.",
      encrypted_pdf: "Password-protected PDFs are not supported.",
      invalid_pdf: "The uploaded PDF could not be read.",
      no_extractable_text: "No selectable text could be extracted. This PDF may be scanned or image-only; OCR is not available.",
      too_many_pdf_pages: "The PDF exceeds the AI service page limit.",
      unsupported_document_type: "Upload a PDF file with the application/pdf content type.",
      invalid_audio: "The audio recording could not be read. Please record it again.",
      no_speech_detected: "No clear speech was detected. Please try recording again.",
      unsupported_audio: "This audio format is not supported.",
      speech_provider_not_configured: "Voice Tutor is not configured. Please contact the administrator.",
      speech_provider_billing_required: "Voice Tutor is unavailable because the speech provider account requires billing attention. Please contact the administrator.",
      speech_provider_unavailable: "The speech provider is unavailable. Please try again later.",
      speech_provider_timeout: "The speech provider took too long to respond. Please try again.",
      speech_provider_error: "The speech provider could not complete this request.",
      speech_invalid_response: "The speech provider returned an invalid response.",
      provider_not_configured: "The AI provider is not configured. Please contact the administrator.",
      provider_unavailable: "The AI provider is unavailable. Please try again later.",
      provider_timeout: "The AI provider took too long to respond. Please try again.",
      provider_error: "The AI provider could not complete this request.",
      invalid_provider_response: "The AI provider returned an invalid response. Please try again.",
      live_provider_not_configured: "Real-time Voice Tutor is not configured. Please contact the administrator.",
      live_provider_quota: "Gemini Live is temporarily over quota. Please wait before reconnecting.",
      live_provider_access_denied: "Gemini Live access is unavailable for this API project.",
      live_model_unavailable: "The configured real-time voice model is unavailable.",
      live_provider_unavailable: "Real-time Voice Tutor is temporarily unavailable. Please try again.",
      live_provider_invalid_response: "The real-time voice service returned an invalid session."
    };
    const status = response.status === 401 || response.status === 403
      ? 503
      : [400, 413, 415, 422].includes(response.status)
        ? response.status
        : [429, 500, 502, 503, 504].includes(response.status)
          ? response.status
          : 502;
    throw new ApiError(
      userInputErrors[code] || data?.error?.message || "AI service could not complete the request.",
      { code, status }
    );
  }
  if (!hasExpectedResponse(path, data)) {
    throw new ApiError("AI service returned an invalid response.", {
      status: 502,
      code: "invalid_ai_response"
    });
  }
  return data;
}

export function callAI(path, body) {
  return request(path, { body });
}

export function callAILiveToken(body) {
  return request("/api/v1/voice/live-token", { body });
}

export function callAIWithFile(path, file) {
  const formData = new FormData();
  formData.append("file", new Blob([file.buffer], { type: file.mimetype }), file.originalname);
  return request(path, { formData });
}

export function callAIWithAudio(path, file, fields) {
  const formData = new FormData();
  const extensions = {
    "audio/webm": "webm",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/mp4": "m4a",
    "audio/m4a": "m4a",
    "audio/ogg": "ogg",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3"
  };
  formData.append(
    "file",
    new Blob([file.buffer], { type: file.mimetype }),
    `voice-turn.${extensions[file.mimetype] || "audio"}`
  );
  for (const [name, value] of Object.entries(fields)) {
    formData.append(name, value);
  }
  return request(path, { formData });
}
