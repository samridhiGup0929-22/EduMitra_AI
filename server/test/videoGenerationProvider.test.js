import assert from "node:assert/strict";
import test from "node:test";
import {
  estimateVideoGenerationCost,
  GeminiOmniVideoProvider
} from "../src/services/videoGenerationProvider.js";
import { MagicHourVideoProvider } from "../src/services/magicHourVideoProvider.js";
import {
  createAiVideoProject,
  estimateAiVideoCredits,
  getAiVideoEstimate,
  validateAiVideoSceneEdits,
  validateAiVideoCreditApproval
} from "../src/services/aiVideoProjectService.js";
import { getVideoGenerationCapabilities } from "../src/services/videoGenerationProvider.js";

function providerResponse(data, { ok = true, status = 200 } = {}) {
  return { ok, status, json: async () => data };
}

test("video estimates validate settings and expose output-only prices", async (t) => {
  const previous = {
    provider: process.env.AI_VIDEO_PROVIDER,
    magicKey: process.env.MAGIC_HOUR_API_KEY,
    geminiKey: process.env.GEMINI_VIDEO_API_KEY,
    geminiModel: process.env.GEMINI_VIDEO_MODEL
  };
  delete process.env.AI_VIDEO_PROVIDER;
  delete process.env.MAGIC_HOUR_API_KEY;
  delete process.env.GEMINI_VIDEO_API_KEY;
  delete process.env.GEMINI_VIDEO_MODEL;
  t.after(() => {
    for (const [key, value] of [
      ["AI_VIDEO_PROVIDER", previous.provider],
      ["MAGIC_HOUR_API_KEY", previous.magicKey],
      ["GEMINI_VIDEO_API_KEY", previous.geminiKey],
      ["GEMINI_VIDEO_MODEL", previous.geminiModel]
    ]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  assert.equal(estimateVideoGenerationCost({ durationSeconds: 6, resolution: "720p" }), 0.42);
  assert.equal((await getAiVideoEstimate({ durationSeconds: 3, resolution: "360p" })).estimatedCostUsd, 0.07);
  await assert.rejects(
    getAiVideoEstimate({ durationSeconds: 2, resolution: "720p" }),
    (error) => error.code === "invalid_video_settings"
  );
  assert.throws(
    () => estimateVideoGenerationCost({ durationSeconds: 6, resolution: "unknown" }),
    (error) => error.code === "invalid_video_settings"
  );
});

test("generative video stays disabled unless the provider is explicitly configured", async (t) => {
  const previous = {
    provider: process.env.AI_VIDEO_PROVIDER,
    magicKey: process.env.MAGIC_HOUR_API_KEY,
    apiKey: process.env.GEMINI_VIDEO_API_KEY,
    model: process.env.GEMINI_VIDEO_MODEL
  };
  delete process.env.AI_VIDEO_PROVIDER;
  delete process.env.MAGIC_HOUR_API_KEY;
  delete process.env.GEMINI_VIDEO_API_KEY;
  delete process.env.GEMINI_VIDEO_MODEL;
  t.after(() => {
    if (previous.provider === undefined) delete process.env.AI_VIDEO_PROVIDER;
    else process.env.AI_VIDEO_PROVIDER = previous.provider;
    if (previous.magicKey === undefined) delete process.env.MAGIC_HOUR_API_KEY;
    else process.env.MAGIC_HOUR_API_KEY = previous.magicKey;
    if (previous.apiKey === undefined) delete process.env.GEMINI_VIDEO_API_KEY;
    else process.env.GEMINI_VIDEO_API_KEY = previous.apiKey;
    if (previous.model === undefined) delete process.env.GEMINI_VIDEO_MODEL;
    else process.env.GEMINI_VIDEO_MODEL = previous.model;
  });

  assert.equal(getVideoGenerationCapabilities().available, false);
  await assert.rejects(
    createAiVideoProject("000000000000000000000000", {
      prompt: "A classroom lesson about photosynthesis.",
      mode: "text_to_video",
      durationSeconds: 6,
      resolution: "720p",
      confirmScenePlanning: true
    }),
    (error) => error.status === 503 && error.code === "video_provider_not_configured"
  );

  process.env.AI_VIDEO_PROVIDER = "gemini_omni";
  process.env.GEMINI_VIDEO_API_KEY = "unit-test-key";
  process.env.GEMINI_VIDEO_MODEL = "unit-test-model";
  await assert.rejects(
    createAiVideoProject("000000000000000000000000", {
      prompt: "Animate this classroom image.",
      mode: "image_to_video",
      durationSeconds: 6,
      resolution: "720p",
      confirmScenePlanning: true
    }, { mimetype: "image/png", buffer: Buffer.from("not a PNG") }),
    (error) => error.status === 415 && error.code === "invalid_video_image"
  );
});

test("Gemini adapter sends text and image generation through its configured server-side adapter", async () => {
  let requestUrl;
  let requestOptions;
  const provider = new GeminiOmniVideoProvider({
    apiKey: "test-key-not-a-credential",
    model: "test-video-model",
    fetchImplementation: async (url, options) => {
      requestUrl = new URL(url);
      requestOptions = options;
      return providerResponse({ id: "operation-123", status: "in_progress" });
    }
  });

  const result = await provider.startGeneration({
    prompt: "Animate a classroom scene.",
    negativePrompt: "Avoid text.",
    mode: "image_to_video",
    image: { buffer: Buffer.from("image-data"), mimeType: "image/png" },
    durationSeconds: 6,
    aspectRatio: "1:1",
    resolution: "720p"
  });

  assert.equal(result.id, "operation-123");
  assert.equal(requestUrl.pathname, "/v1beta/interactions");
  assert.equal(requestUrl.searchParams.get("key"), "test-key-not-a-credential");
  assert.equal(requestOptions.method, "POST");
  const body = JSON.parse(requestOptions.body);
  assert.equal(body.model, "test-video-model");
  assert.equal(body.background, true);
  assert.equal(body.response_format.aspect_ratio, "16:9");
  assert.equal(body.response_format.duration, "6s");
  assert.equal(body.video_config.task, "image_to_video");
  assert.equal(body.input[1].mime_type, "image/png");
  assert.equal(body.input[1].data, Buffer.from("image-data").toString("base64"));
  assert.match(body.input[0].text, /Avoid these elements: Avoid text/);
});

test("Gemini adapter validates the returned MP4 bytes and sanitizes provider quota errors", async () => {
  const video = Buffer.alloc(5000);
  video.write("ftyp", 4);
  const validProvider = new GeminiOmniVideoProvider({
    apiKey: "test-key",
    model: "test-video-model",
    fetchImplementation: async () => providerResponse({
      id: "operation-456",
      status: "completed",
      steps: [{ content: [{ type: "video", mime_type: "video/mp4", data: video.toString("base64") }] }]
    })
  });
  const result = await validProvider.getGeneration("operation-456");
  assert.deepEqual(result.result, video);
  assert.equal(result.status, "completed");

  const quotaProvider = new GeminiOmniVideoProvider({
    apiKey: "test-key",
    model: "test-video-model",
    fetchImplementation: async () => providerResponse(
      { error: { message: "private provider detail" } },
      { ok: false, status: 429 }
    )
  });
  await assert.rejects(
    quotaProvider.getGeneration("operation-456"),
    (error) => error.status === 429 &&
      error.code === "video_provider_quota_exceeded" &&
      !error.message.includes("private provider detail")
  );
});

test("Magic Hour checks account and estimates using documented read-only endpoints", async () => {
  const requests = [];
  const provider = new MagicHourVideoProvider({
    apiKey: "test-key-not-a-credential",
    fetchImplementation: async (url, options) => {
      requests.push({ url: new URL(url), options });
      if (new URL(url).pathname === "/v1/account") {
        return providerResponse({ credits: 840, tier: "test-tier" });
      }
      return providerResponse({ estimated_credits: 75 });
    }
  });

  assert.deepEqual(await provider.getAccount(), {
    status: "available",
    credits: 840,
    tier: "test-tier"
  });
  assert.equal(await provider.getCreditEstimate({
    mode: "image_to_video",
    durationSeconds: 5,
    resolution: "720p",
    audio: true
  }), 75);
  assert.equal(requests[0].url.pathname, "/v1/account");
  assert.equal(requests[1].url.pathname, "/v1/estimate/video");
  assert.equal(requests[1].url.searchParams.get("tool"), "image-to-video");
  assert.equal(requests[1].url.searchParams.get("model"), "default");
  assert.equal(requests[1].url.searchParams.get("audio"), "true");
  assert.equal(requests[0].options.headers.Authorization, "Bearer test-key-not-a-credential");
  assert.equal(requests[1].options.method, "GET");
});

test("Magic Hour text and image generation adapters use mocked create, upload, poll and download responses", async () => {
  const requests = [];
  const video = Buffer.alloc(5000);
  video.write("ftyp", 4);
  const provider = new MagicHourVideoProvider({
    apiKey: "test-key-not-a-credential",
    fetchImplementation: async (url, options = {}) => {
      const requestUrl = new URL(url);
      requests.push({ url: requestUrl, options });
      if (requestUrl.pathname === "/v1/text-to-video") {
        return providerResponse({ id: "text-job", status: "queued", credits_charged: 40 });
      }
      if (requestUrl.pathname === "/v1/files/upload-urls") {
        return providerResponse({
          items: [{
            upload_url: "https://videos.magichour.ai/api-assets/test/image.png?signature=mock",
            file_path: "api-assets/test/image.png"
          }]
        });
      }
      if (requestUrl.pathname === "/api-assets/test/image.png") {
        return { ok: true, status: 200, json: async () => ({}) };
      }
      if (requestUrl.pathname === "/v1/image-to-video") {
        return providerResponse({ id: "image-job", status: "queued", credits_charged: 55 });
      }
      if (requestUrl.pathname === "/v1/video-projects/image-job") {
        return providerResponse({
          id: "image-job",
          status: "complete",
          downloads: [{ url: "https://videos.magichour.ai/result.mp4", expires_at: "2030-01-01T00:00:00Z" }]
        });
      }
      if (requestUrl.pathname === "/result.mp4") {
        return {
          ok: true,
          status: 200,
          headers: { get: () => String(video.length) },
          arrayBuffer: async () => video.buffer.slice(video.byteOffset, video.byteOffset + video.byteLength)
        };
      }
      throw new Error(`Unexpected mocked request: ${requestUrl.pathname}`);
    }
  });

  const textProject = await provider.startGeneration({
    prompt: "A clear educational scene.",
    negativePrompt: "Avoid text overlays.",
    mode: "text_to_video",
    durationSeconds: 5,
    aspectRatio: "16:9",
    resolution: "720p",
    idempotencyKey: "test-text-job-0"
  });
  assert.equal(textProject.id, "text-job");
  assert.equal(textProject.creditsCharged, 40);
  const textRequest = requests.find(({ url }) => url.pathname === "/v1/text-to-video");
  const textBody = JSON.parse(textRequest.options.body);
  assert.equal(textRequest.options.headers["Idempotency-Key"], "test-text-job-0");
  assert.equal(textBody.model, "default");
  assert.equal(textBody.end_seconds, 5);
  assert.equal(textBody.style.prompt.includes("Avoid these elements"), true);

  const imageProject = await provider.startGeneration({
    prompt: "Move the camera toward the classroom board.",
    mode: "image_to_video",
    image: { buffer: Buffer.from("image-data"), mimeType: "image/png" },
    durationSeconds: 5,
    aspectRatio: "9:16",
    resolution: "720p",
    idempotencyKey: "test-image-job-0"
  });
  assert.equal(imageProject.id, "image-job");
  const imageRequest = requests.find(({ url }) => url.pathname === "/v1/image-to-video");
  assert.deepEqual(JSON.parse(imageRequest.options.body).assets, {
    image_file_path: "api-assets/test/image.png"
  });
  const uploadRequest = requests.find(({ url }) => url.pathname === "/api-assets/test/image.png");
  assert.equal(uploadRequest.options.method, "PUT");
  assert.equal(uploadRequest.options.headers["Content-Type"], "image/png");
  assert.equal(uploadRequest.options.headers.Authorization, undefined);
  const completed = await provider.getGeneration("image-job");
  assert.equal(completed.status, "completed");
  assert.deepEqual(completed.result, video);
  assert.equal(requests.some(({ url }) => url.pathname === "/v1/video-projects/image-job"), true);
});

test("Magic Hour approval requires a fresh estimate and sufficient credits without creating jobs", async (t) => {
  const previousProvider = process.env.AI_VIDEO_PROVIDER;
  const previousKey = process.env.MAGIC_HOUR_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.AI_VIDEO_PROVIDER = "magic_hour";
  process.env.MAGIC_HOUR_API_KEY = "test-key-not-a-credential";
  let credits = 80;
  let estimatedCredits = 80;
  const calls = [];
  globalThis.fetch = async (url) => {
    const requestUrl = new URL(url);
    calls.push(requestUrl.pathname);
    if (requestUrl.pathname === "/v1/account") {
      return providerResponse({ credits, tier: "test-tier" });
    }
    if (requestUrl.pathname === "/v1/estimate/video") {
      return providerResponse({ estimated_credits: estimatedCredits / 2 });
    }
    throw new Error("Generation endpoints must not be called by approval checks.");
  };
  t.after(() => {
    if (previousProvider === undefined) delete process.env.AI_VIDEO_PROVIDER;
    else process.env.AI_VIDEO_PROVIDER = previousProvider;
    if (previousKey === undefined) delete process.env.MAGIC_HOUR_API_KEY;
    else process.env.MAGIC_HOUR_API_KEY = previousKey;
    globalThis.fetch = previousFetch;
  });

  const estimate = await getAiVideoEstimate({
    durationSeconds: 6,
    resolution: "720p",
    mode: "text_to_video"
  });
  assert.equal(estimate.estimatedCredits, 80);
  assert.equal(estimate.creditsAvailable, 80);
  assert.equal(await estimateAiVideoCredits({
    durationSeconds: 6,
    resolution: "720p",
    sceneCount: 2
  }), 80);

  const project = {
    durationSeconds: 6,
    resolution: "720p",
    videoMode: "text_to_video",
    generationOptions: { narrationEnabled: false },
    scenes: [{}, {}],
    estimatedCredits: 80,
    save: async () => {}
  };
  assert.equal(await validateAiVideoCreditApproval(project), 80);
  credits = 79;
  await assert.rejects(
    validateAiVideoCreditApproval(project),
    (error) => error.code === "video_provider_insufficient_credits"
  );
  credits = 100;
  estimatedCredits = 90;
  await assert.rejects(
    validateAiVideoCreditApproval(project),
    (error) => error.code === "video_credit_estimate_changed"
  );
  assert.equal(project.estimatedCredits, 90);
  assert.equal(calls.some((pathname) => pathname === "/v1/text-to-video"), false);
  assert.equal(calls.some((pathname) => pathname === "/v1/image-to-video"), false);
});

test("edited video scenes enforce prompt limits and preserve ordering", () => {
  const scenes = validateAiVideoSceneEdits([
    {
      heading: "Opening",
      narration: "Introduce the topic.",
      visualDescription: "A classroom appears as the camera moves toward the board.",
      keyPoints: ["Opening"]
    },
    {
      heading: "Example",
      narration: "Follow the example step by step and note the main result.",
      visualDescription: "Show one clear educational example using simple objects.",
      keyPoints: ["Example"]
    }
  ]);
  assert.deepEqual(scenes.map(({ heading }) => heading), ["Opening", "Example"]);
  assert.throws(
    () => validateAiVideoSceneEdits([{ heading: "A", visualDescription: "Too short" }]),
    (error) => error.code === "invalid_video_scenes"
  );
});
