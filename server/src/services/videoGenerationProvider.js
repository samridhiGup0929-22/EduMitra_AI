import { ApiError } from "../middleware/errorHandler.js";
import { MagicHourVideoProvider } from "./magicHourVideoProvider.js";

const providerName = "gemini_omni";
const outputCostPerSecond = {
  "360p": 0.023,
  "720p": 0.07,
  "1080p": 0.104,
  "4k": 0.209
};
const supportedResolutions = Object.keys(outputCostPerSecond);

export class VideoGenerationProvider {
  getCapabilities() {
    throw new Error("Video provider must implement getCapabilities().");
  }

  async startGeneration() {
    throw new Error("Video provider must implement startGeneration().");
  }

  async getGeneration() {
    throw new Error("Video provider must implement getGeneration().");
  }
}

export function estimateVideoGenerationCost({ durationSeconds, resolution, clipCount = 1 }) {
  if (!supportedResolutions.includes(resolution) || !Number.isInteger(clipCount) || clipCount < 1) {
    throw new ApiError("Video estimate settings are invalid.", {
      status: 400,
      code: "invalid_video_settings"
    });
  }
  const cost = outputCostPerSecond[resolution] * durationSeconds * clipCount;
  return Math.round(cost * 100) / 100;
}

export class GeminiOmniVideoProvider extends VideoGenerationProvider {
  constructor({
    apiKey = process.env.GEMINI_VIDEO_API_KEY,
    model = process.env.GEMINI_VIDEO_MODEL,
    fetchImplementation = globalThis.fetch
  } = {}) {
    super();
    this.apiKey = apiKey?.trim();
    this.model = model?.trim();
    this.fetchImplementation = fetchImplementation;
  }

  isConfigured() {
    return Boolean(this.apiKey && this.model);
  }

  getCapabilities() {
    return {
      id: providerName,
      name: "Google Gemini Omni",
      configured: this.isConfigured(),
      freeTierAvailable: false,
      model: this.model || null,
      inputModes: ["text_to_video", "image_to_video"],
      durationsSeconds: { min: 3, max: 15 },
      resolutions: supportedResolutions,
      providerAspectRatios: ["16:9", "9:16"],
      billingUnit: "USD",
      outputCostUsdPerSecond: outputCostPerSecond,
      costDisclaimer: "Estimated video-output cost only; prompt and image input may add charges. Rates can change."
    };
  }

  #endpoint(path = "") {
    if (!this.isConfigured()) {
      throw new ApiError("Generative video is not configured. Contact the administrator.", {
        status: 503,
        code: "video_provider_not_configured"
      });
    }
    return `https://generativelanguage.googleapis.com/v1beta/interactions${path}?key=${encodeURIComponent(this.apiKey)}`;
  }

  async #request(path, { method = "GET", body } = {}) {
    let response;
    try {
      response = await this.fetchImplementation(this.#endpoint(path), {
        method,
        ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(120_000)
      });
    } catch (error) {
      const timeout = error.name === "TimeoutError" || error.name === "AbortError";
      throw new ApiError(
        timeout ? "The video provider took too long to respond." : "The video provider is unavailable.",
        { status: timeout ? 504 : 503, code: timeout ? "video_provider_timeout" : "video_provider_unavailable" }
      );
    }

    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const status = response.status === 401 || response.status === 403
        ? 503
        : response.status === 429
          ? 429
          : response.status >= 500
            ? 503
            : 502;
      const code = response.status === 401 || response.status === 403
        ? "video_provider_credentials_invalid"
        : response.status === 429
          ? "video_provider_quota_exceeded"
          : "video_provider_error";
      throw new ApiError(
        status === 429
          ? "The video provider is over quota. Try again later."
          : status === 503
            ? "The video provider is temporarily unavailable or not enabled for this account."
            : "The video provider rejected the generation request.",
        { status, code }
      );
    }
    return data;
  }

  async startGeneration({ prompt, negativePrompt = "", mode = "text_to_video", image, durationSeconds, aspectRatio, resolution }) {
    if (!["text_to_video", "image_to_video"].includes(mode)) {
      throw new ApiError("The selected video mode is not supported.", { status: 422, code: "invalid_video_mode" });
    }
    if ((mode === "image_to_video") !== Boolean(image)) {
      throw new ApiError("Image-to-video requires one supported image.", { status: 422, code: "invalid_video_image" });
    }

    const avoidInstruction = negativePrompt.trim()
      ? ` Avoid these elements: ${negativePrompt.trim()}.`
      : "";
    const input = [
      { type: "text", text: `${prompt.trim()}${avoidInstruction}` },
      ...(image ? [{
        type: "image",
        data: image.buffer.toString("base64"),
        mime_type: image.mimeType
      }] : [])
    ];
    const providerAspectRatio = aspectRatio === "1:1" ? "16:9" : aspectRatio;
    const interaction = await this.#request("", {
      method: "POST",
      body: {
        model: this.model,
        input,
        background: true,
        response_format: {
          type: "video",
          aspect_ratio: providerAspectRatio,
          resolution,
          duration: `${durationSeconds}s`
        },
        video_config: { task: mode }
      }
    });
    if (typeof interaction?.id !== "string" || !interaction.id) {
      throw new ApiError("The video provider returned an invalid job reference.", {
        status: 502,
        code: "video_provider_invalid_response"
      });
    }
    return {
      id: interaction.id,
      status: interaction.status || "in_progress",
      result: this.#extractVideo(interaction)
    };
  }

  async getGeneration(id) {
    const interaction = await this.#request(`/${encodeURIComponent(id)}`);
    return {
      id: interaction.id,
      status: interaction.status || "in_progress",
      result: this.#extractVideo(interaction),
      error: interaction.error
    };
  }

  #extractVideo(interaction) {
    for (const step of interaction?.steps || []) {
      for (const content of step.content || []) {
        if (content.type !== "video" || typeof content.data !== "string") continue;
        const video = Buffer.from(content.data, "base64");
        if (
          video.length < 4096 ||
          video.toString("base64") !== content.data ||
          content.mime_type !== "video/mp4" ||
          video.toString("ascii", 4, 8) !== "ftyp"
        ) {
          throw new ApiError("The video provider returned an invalid MP4 file.", {
            status: 502,
            code: "video_provider_invalid_video"
          });
        }
        return video;
      }
    }
    return null;
  }
}

export function getVideoGenerationProvider() {
  const configuredProvider = (process.env.AI_VIDEO_PROVIDER || "").trim();
  if (!configuredProvider) return null;
  if (configuredProvider === "magic_hour") {
    return new MagicHourVideoProvider();
  }
  if (configuredProvider !== providerName) {
    throw new ApiError("The configured AI video provider is not supported.", {
      status: 503,
      code: "video_provider_unsupported"
    });
  }
  return new GeminiOmniVideoProvider();
}

export async function getVideoGenerationAccountStatus(provider = getVideoGenerationProvider()) {
  if (!provider?.isConfigured()) {
    return {
      status: "unavailable",
      credits: null,
      message: "Magic Hour account credits cannot be checked until the provider is configured."
    };
  }
  if (typeof provider.getAccount !== "function") {
    return { status: "not_supported", credits: null, message: null };
  }
  try {
    return await provider.getAccount();
  } catch (error) {
    return {
      status: "unavailable",
      credits: null,
      message: error instanceof ApiError ? error.message : "Magic Hour account credits are unavailable."
    };
  }
}

export function getVideoGenerationCapabilities() {
  const provider = getVideoGenerationProvider();
  const dailyLimit = Number(process.env.AI_VIDEO_DAILY_LIMIT || 1);
  return {
    configured: Boolean(provider?.isConfigured()),
    provider: provider?.getCapabilities() || null,
    dailyGenerationLimit: Number.isInteger(dailyLimit) && dailyLimit > 0 ? dailyLimit : 1,
    available: Boolean(provider?.isConfigured())
  };
}
