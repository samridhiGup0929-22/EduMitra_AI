import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { once } from "node:events";
import mongoose from "mongoose";
import { mock, test } from "node:test";
import app from "../src/app.js";
import User from "../src/models/User.js";

test("authenticated live-token POST reaches the service client over IPv4", async (t) => {
  const previousEnvironment = {
    JWT_SECRET: process.env.JWT_SECRET,
    AI_SERVICE_URL: process.env.AI_SERVICE_URL,
    AI_SERVICE_API_KEY: process.env.AI_SERVICE_API_KEY,
    AI_SERVICE_TIMEOUT_MS: process.env.AI_SERVICE_TIMEOUT_MS
  };
  process.env.JWT_SECRET = "test-only-authenticated-live-token-secret";
  process.env.AI_SERVICE_URL = "http://127.0.0.1:8000";
  process.env.AI_SERVICE_API_KEY = "test-only-service-key-long-enough-for-validation";
  process.env.AI_SERVICE_TIMEOUT_MS = "5000";
  const previousReadyState = mongoose.connection.readyState;
  mongoose.connection.readyState = 1;
  t.after(() => {
    mongoose.connection.readyState = previousReadyState;
    for (const [name, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  const userId = "0123456789abcdef01234567";
  const findUserStub = mock.method(User, "findById", () => ({
    select: async () => ({ _id: userId, name: "Test Student", role: "student" })
  }));
  t.after(() => findUserStub.mock.restore());

  let upstreamRequest;
  const originalFetch = globalThis.fetch;
  const fetchStub = mock.method(globalThis, "fetch", async (input, init) => {
    upstreamRequest = { url: String(input), init };
    return new Response(JSON.stringify({
      access_token: "test-ephemeral-token",
      model: "gemini-4-live",
      setup: { model: "models/gemini-4-live" },
      expires_at: new Date(Date.now() + 60_000).toISOString()
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  t.after(() => fetchStub.mock.restore());

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const bearer = jwt.sign({}, process.env.JWT_SECRET, {
    algorithm: "HS256",
    subject: userId,
    issuer: "edumitra-api",
    audience: "edumitra-client",
    expiresIn: "1m"
  });
  const response = await originalFetch(`http://127.0.0.1:${server.address().port}/api/voice/live-token`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${bearer}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ language: "en" })
  });
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.model, "gemini-4-live");
  assert.equal(result.accessToken, "test-ephemeral-token");
  assert.equal(upstreamRequest.url, "http://127.0.0.1:8000/api/v1/voice/live-token");
  assert.deepEqual(JSON.parse(upstreamRequest.init.body), { language: "en" });
  assert.equal(findUserStub.mock.calls.length, 1);
});
