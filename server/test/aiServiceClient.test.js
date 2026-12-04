import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { callAI, callAILiveToken } from "../src/services/aiServiceClient.js";

test("live session tokens are accepted only in the expected response shape", async (t) => {
  const previousEnvironment = {
    AI_SERVICE_URL: process.env.AI_SERVICE_URL,
    AI_SERVICE_API_KEY: process.env.AI_SERVICE_API_KEY,
    AI_SERVICE_TIMEOUT_MS: process.env.AI_SERVICE_TIMEOUT_MS
  };
  process.env.AI_SERVICE_URL = "http://127.0.0.1:8000";
  process.env.AI_SERVICE_API_KEY = "test-only-internal-key-that-is-long-enough";
  process.env.AI_SERVICE_TIMEOUT_MS = "5000";
  t.after(() => {
    for (const [name, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  const fetchStub = mock.method(globalThis, "fetch", async () => new Response(
    JSON.stringify({
      access_token: "short-lived-test-token",
      model: "gemini-4-live",
      setup: { model: "models/gemini-4-live" },
      expires_at: new Date(Date.now() + 60_000).toISOString()
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  ));
  t.after(() => fetchStub.mock.restore());

  const result = await callAILiveToken({ language: "en" });

  assert.equal(result.access_token, "short-lived-test-token");
  assert.equal(result.model, "gemini-4-live");
  assert.equal(fetchStub.mock.calls[0].arguments[0], "http://127.0.0.1:8000/api/v1/voice/live-token");
});

test("live provider quota errors are actionable through the Node API client", async (t) => {
  const previousEnvironment = {
    AI_SERVICE_URL: process.env.AI_SERVICE_URL,
    AI_SERVICE_API_KEY: process.env.AI_SERVICE_API_KEY,
    AI_SERVICE_TIMEOUT_MS: process.env.AI_SERVICE_TIMEOUT_MS
  };
  process.env.AI_SERVICE_URL = "http://127.0.0.1:8000";
  process.env.AI_SERVICE_API_KEY = "test-only-internal-key-that-is-long-enough";
  process.env.AI_SERVICE_TIMEOUT_MS = "5000";
  t.after(() => {
    for (const [name, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  const fetchStub = mock.method(globalThis, "fetch", async () => new Response(
    JSON.stringify({
      error: { code: "live_provider_quota", message: "No credentials or other internal details." }
    }),
    { status: 429, headers: { "Content-Type": "application/json" } }
  ));
  t.after(() => fetchStub.mock.restore());

  await assert.rejects(
    callAILiveToken({ language: "hi" }),
    (error) => {
      assert.equal(error.status, 429);
      assert.equal(error.code, "live_provider_quota");
      assert.match(error.message, /over quota/);
      return true;
    }
  );
});

test("speech provider billing errors remain actionable through the Node API client", async (t) => {
  const previousEnvironment = {
    AI_SERVICE_URL: process.env.AI_SERVICE_URL,
    AI_SERVICE_API_KEY: process.env.AI_SERVICE_API_KEY,
    AI_SERVICE_TIMEOUT_MS: process.env.AI_SERVICE_TIMEOUT_MS
  };
  process.env.AI_SERVICE_URL = "http://127.0.0.1:8000";
  process.env.AI_SERVICE_API_KEY = "test-only-internal-key-that-is-long-enough";
  process.env.AI_SERVICE_TIMEOUT_MS = "5000";
  t.after(() => {
    for (const [name, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  const fetchStub = mock.method(globalThis, "fetch", async () => new Response(
    JSON.stringify({
      error: {
        code: "speech_provider_billing_required",
        message: "The speech provider account requires billing attention. Please contact the administrator."
      }
    }),
    { status: 503, headers: { "Content-Type": "application/json" } }
  ));
  t.after(() => fetchStub.mock.restore());

  await assert.rejects(
    callAI("/api/v1/voice/turn", {}),
    (error) => {
      assert.equal(error.status, 503);
      assert.equal(error.code, "speech_provider_billing_required");
      assert.match(error.message, /billing attention/);
      return true;
    }
  );
});
