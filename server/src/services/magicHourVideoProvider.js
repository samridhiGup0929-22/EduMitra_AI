import { ApiError } from "../middleware/errorHandler.js";

const apiBaseUrl = "https://api.magichour.ai";
const mediaHost = "videos.magichour.ai";
const supportedResolutions = ["360p", "480p", "720p", "1080p", "4k"];
const maxVideoBytes = 100 * 1024 * 1024;

function providerError(response) {
  const status = response.status;
  if (status === 401 || status === 403) {
    return new ApiError("Magic Hour credentials are invalid or unauthorized.", {
      status: 503,
      code: "video_provider_credentials_invalid"
    });
  }
  if (status === 402) {
    return new ApiError("Magic Hour does not have enough credits for this request.", {
      status: 402,
      code: "video_provider_insufficient_credits"
    });
  }
  if (status === 429) {
    return new ApiError("Magic Hour is over quota or rate limited. Try again later.", {
      status: 429,
      code: "video_provider_quota_exceeded"
    });
  }
  return new ApiError(
    status >= 500
      ? "Magic Hour is temporarily unavailable."
      : "Magic Hour rejected the request. Review the selected settings.",
    { status: status >= 500 ? 503 : 422, code: "video_provider_error" }
  );
}

function isValidMp4(buffer) {
  return Buffer.isBuffer(buffer) &&
    buffer.length >= 4096 &&
    buffer.toString("ascii", 4, 8) === "ftyp";
}

function parseMediaUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new ApiError("Magic Hour returned an invalid media URL.", {
      status: 502,
      code: "video_provider_invalid_response"
    });
  }
  if (url.protocol !== "https:" || url.hostname !== mediaHost) {
    throw new ApiError("Magic Hour returned an unsupported media URL.", {
      status: 502,
      code: "video_provider_invalid_response"
    });
  }
  return url;
}

async function readVideoBytes(response) {
  const reader = response.body?.getReader?.();
  if (!reader) {
    try {
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length > maxVideoBytes) {
        throw new ApiError("Magic Hour returned an oversized video file.", {
          status: 502,
          code: "video_provider_invalid_video"
        });
      }
      return buffer;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError("The generated video could not be downloaded from Magic Hour.", {
        status: 503,
        code: "video_provider_download_failed"
      });
    }
  }

  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxVideoBytes) {
        await reader.cancel();
        throw new ApiError("Magic Hour returned an oversized video file.", {
          status: 502,
          code: "video_provider_invalid_video"
        });
      }
      chunks.push(Buffer.from(value));
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("The generated video could not be downloaded from Magic Hour.", {
      status: 503,
      code: "video_provider_download_failed"
    });
  }
  return Buffer.concat(chunks, totalBytes);
}

export class MagicHourVideoProvider {
  constructor({
    apiKey = process.env.MAGIC_HOUR_API_KEY,
    fetchImplementation = globalThis.fetch
  } = {}) {
    this.apiKey = apiKey?.trim();
    this.fetchImplementation = fetchImplementation;
  }

  isConfigured() {
    return Boolean(this.apiKey);
  }

  getCapabilities() {
    return {
      id: "magic_hour",
      name: "Magic Hour",
      configured: this.isConfigured(),
      freeTierAvailable: null,
      model: "default",
      inputModes: ["text_to_video", "image_to_video"],
      durationsSeconds: { min: 3, max: 15 },
      resolutions: supportedResolutions,
      providerAspectRatios: ["16:9", "9:16", "1:1"],
      billingUnit: "credits",
      costDisclaimer: "Magic Hour selects a model for your plan and settings; estimates and model availability can change."
    };
  }

  #assertConfigured() {
    if (!this.isConfigured()) {
      throw new ApiError("Magic Hour is not configured. Contact the administrator.", {
        status: 503,
        code: "video_provider_not_configured"
      });
    }
  }

  async #request(path, { method = "GET", body, idempotencyKey } = {}) {
    this.#assertConfigured();
    let response;
    try {
      response = await this.fetchImplementation(`${apiBaseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {})
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(120_000)
      });
    } catch (error) {
      const timeout = error.name === "TimeoutError" || error.name === "AbortError";
      throw new ApiError(
        timeout ? "Magic Hour took too long to respond." : "Magic Hour is unavailable.",
        { status: timeout ? 504 : 503, code: timeout ? "video_provider_timeout" : "video_provider_unavailable" }
      );
    }

    const data = await response.json().catch(() => null);
    if (!response.ok) throw providerError(response);
    return data;
  }

  async getAccount() {
    const account = await this.#request("/v1/account");
    if (!Number.isFinite(account?.credits) || account.credits < 0) {
      throw new ApiError("Magic Hour returned an invalid account credit balance.", {
        status: 502,
        code: "video_provider_invalid_response"
      });
    }
    return {
      status: "available",
      credits: account.credits,
      tier: typeof account.tier === "string" ? account.tier : null
    };
  }

  async getCreditEstimate({ mode, durationSeconds, resolution, audio = false }) {
    const tool = mode === "image_to_video" ? "image-to-video" : "text-to-video";
    const query = new URLSearchParams({
      tool,
      end_seconds: String(durationSeconds),
      model: "default",
      resolution,
      audio: String(Boolean(audio))
    });
    const result = await this.#request(`/v1/estimate/video?${query}`);
    if (!Number.isInteger(result?.estimated_credits) || result.estimated_credits < 0) {
      throw new ApiError("Magic Hour returned an invalid credit estimate.", {
        status: 502,
        code: "video_provider_invalid_response"
      });
    }
    return result.estimated_credits;
  }

  async #uploadImage(image) {
    const extension = image.mimeType === "image/jpeg" ? "jpg" :
      image.mimeType === "image/png" ? "png" : "webp";
    const upload = await this.#request("/v1/files/upload-urls", {
      method: "POST",
      body: { items: [{ type: "image", extension }] }
    });
    const item = upload?.items?.[0];
    if (typeof item?.upload_url !== "string" || typeof item.file_path !== "string") {
      throw new ApiError("Magic Hour returned an invalid image upload destination.", {
        status: 502,
        code: "video_provider_invalid_response"
      });
    }
    const uploadUrl = parseMediaUrl(item.upload_url);

    let response;
    try {
      response = await this.fetchImplementation(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": image.mimeType },
        body: image.buffer,
        signal: AbortSignal.timeout(120_000)
      });
    } catch {
      throw new ApiError("The image could not be uploaded to Magic Hour.", {
        status: 503,
        code: "video_provider_upload_failed"
      });
    }
    if (!response.ok) {
      throw new ApiError("The image could not be uploaded to Magic Hour.", {
        status: 502,
        code: "video_provider_upload_failed"
      });
    }
    return item.file_path;
  }

  async startGeneration({
    prompt,
    negativePrompt = "",
    mode = "text_to_video",
    image,
    durationSeconds,
    aspectRatio,
    resolution,
    audio = false,
    idempotencyKey
  }) {
    if (!["text_to_video", "image_to_video"].includes(mode)) {
      throw new ApiError("The selected video mode is not supported.", { status: 422, code: "invalid_video_mode" });
    }
    if ((mode === "image_to_video") !== Boolean(image)) {
      throw new ApiError("Image-to-video requires one supported image.", { status: 422, code: "invalid_video_image" });
    }

    const promptText = [
      prompt.trim(),
      negativePrompt.trim() ? `Avoid these elements: ${negativePrompt.trim()}.` : ""
    ].filter(Boolean).join("\n");
    const body = {
      name: "EduMitra educational scene",
      end_seconds: durationSeconds,
      model: "default",
      aspect_ratio: aspectRatio,
      resolution,
      audio: Boolean(audio),
      style: { prompt: promptText },
      ...(image ? { assets: { image_file_path: await this.#uploadImage(image) } } : {})
    };
    const endpoint = mode === "image_to_video" ? "/v1/image-to-video" : "/v1/text-to-video";
    const project = await this.#request(endpoint, {
      method: "POST",
      body,
      idempotencyKey
    });
    if (typeof project?.id !== "string" || !project.id) {
      throw new ApiError("Magic Hour returned an invalid generation job reference.", {
        status: 502,
        code: "video_provider_invalid_response"
      });
    }
    return {
      id: project.id,
      status: project.status || "queued",
      creditsCharged: Number.isInteger(project.credits_charged) ? project.credits_charged : null,
      result: null
    };
  }

  async getGeneration(id) {
    const project = await this.#request(`/v1/video-projects/${encodeURIComponent(id)}`);
    const status = {
      queued: "queued",
      rendering: "in_progress",
      complete: "completed",
      error: "failed",
      canceled: "cancelled"
    }[project?.status] || "in_progress";
    let result = null;
    if (status === "completed") {
      const downloadUrl = project.downloads?.[0]?.url;
      if (typeof downloadUrl !== "string") {
        throw new ApiError("Magic Hour completed without providing a video download.", {
          status: 502,
          code: "video_provider_missing_video"
        });
      }
      const url = parseMediaUrl(downloadUrl);
      let response;
      try {
        response = await this.fetchImplementation(url, { signal: AbortSignal.timeout(120_000) });
      } catch {
        throw new ApiError("The generated video could not be downloaded from Magic Hour.", {
          status: 503,
          code: "video_provider_download_failed"
        });
      }
      const contentLength = Number(response.headers?.get?.("content-length") || 0);
      if (!response.ok || (contentLength > 0 && contentLength > maxVideoBytes)) {
        throw new ApiError("The generated video could not be downloaded from Magic Hour.", {
          status: 502,
          code: "video_provider_download_failed"
        });
      }
      const bytes = await readVideoBytes(response);
      if (!isValidMp4(bytes)) {
        throw new ApiError("Magic Hour returned an invalid or oversized MP4 file.", {
          status: 502,
          code: "video_provider_invalid_video"
        });
      }
      result = bytes;
    }
    return {
      id: project.id,
      status,
      result,
      error: status === "failed" ? "Magic Hour could not generate this scene." : null
    };
  }
}
