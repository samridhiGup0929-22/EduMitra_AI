import assert from "node:assert/strict";
import test from "node:test";

const previousClientOrigin = process.env.CLIENT_ORIGIN;
process.env.CLIENT_ORIGIN = "https://edumitraai-sage.vercel.app, https://edumitraai-preview.vercel.app";
const { default: app } = await import("../src/app.js");
if (previousClientOrigin === undefined) delete process.env.CLIENT_ORIGIN;
else process.env.CLIENT_ORIGIN = previousClientOrigin;

async function startServer(t) {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));
  await new Promise((resolve) => server.once("listening", resolve));
  return `http://127.0.0.1:${server.address().port}`;
}

test("CORS reflects explicitly allowed production and preview origins only", async (t) => {
  const baseUrl = await startServer(t);

  for (const origin of [
    "https://edumitraai-sage.vercel.app",
    "https://edumitraai-preview.vercel.app"
  ]) {
    const response = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: origin }
    });
    assert.equal(response.headers.get("access-control-allow-origin"), origin);
    assert.equal(response.headers.get("access-control-allow-credentials"), null);
  }

  const blockedResponse = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: "https://unlisted.example.com" }
  });
  assert.equal(blockedResponse.headers.get("access-control-allow-origin"), null);
});

test("CORS handles allowed OPTIONS preflight with the configured methods and headers", async (t) => {
  const baseUrl = await startServer(t);
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: "OPTIONS",
    headers: {
      Origin: "https://edumitraai-sage.vercel.app",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "authorization,content-type"
    }
  });

  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://edumitraai-sage.vercel.app");
  assert.deepEqual(
    response.headers.get("access-control-allow-methods").split(",").map((method) => method.trim()),
    ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
  );
  assert.deepEqual(
    response.headers.get("access-control-allow-headers").split(",").map((header) => header.trim().toLowerCase()).sort(),
    ["authorization", "content-type"]
  );
});

test("CORS does not grant an unlisted origin an OPTIONS preflight", async (t) => {
  const baseUrl = await startServer(t);
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: "OPTIONS",
    headers: {
      Origin: "https://unlisted.example.com",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "authorization,content-type"
    }
  });

  assert.equal(response.headers.get("access-control-allow-origin"), null);
});
