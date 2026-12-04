import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import AiVideoUsage from "../models/AiVideoUsage.js";
import StudioProject from "../models/StudioProject.js";
import { ApiError } from "../middleware/errorHandler.js";
import { deleteMedia, getMedia, putMedia } from "./mediaStorage.js";
import {
  estimateVideoGenerationCost,
  getVideoGenerationCapabilities,
  getVideoGenerationProvider
} from "./videoGenerationProvider.js";

const imageContentTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const maxImageBytes = 10 * 1024 * 1024;
const allowedResolutions = new Set(["360p", "480p", "720p", "1080p", "4k"]);

function isValidImage(file) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length > maxImageBytes) return false;
  if (!imageContentTypes.has(file.mimetype)) return false;
  if (file.mimetype === "image/jpeg") {
    return file.buffer[0] === 0xff && file.buffer[1] === 0xd8 && file.buffer[2] === 0xff;
  }
  if (file.mimetype === "image/png") {
    return file.buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  return file.buffer.toString("ascii", 0, 4) === "RIFF" &&
    file.buffer.toString("ascii", 8, 12) === "WEBP";
}

function getDailyLimit() {
  const parsed = Number(process.env.AI_VIDEO_DAILY_LIMIT || 1);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 100 ? parsed : 1;
}

function utcDay() {
  return new Date().toISOString().slice(0, 10);
}

export async function reserveAiVideoQuota(userId) {
  const day = utcDay();
  const dailyLimit = getDailyLimit();
  try {
    const usage = await AiVideoUsage.findOneAndUpdate(
      { userId, day, generations: { $lt: dailyLimit } },
      { $inc: { generations: 1 } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    if (usage?.generations <= dailyLimit) return usage;
  } catch (error) {
    if (error.code !== 11000) throw error;
    const usage = await AiVideoUsage.findOneAndUpdate(
      { userId, day, generations: { $lt: dailyLimit } },
      { $inc: { generations: 1 } },
      { new: true }
    );
    if (usage) return usage;
  }
  throw new ApiError("Your daily AI video generation limit has been reached.", {
    status: 429,
    code: "ai_video_daily_quota_exceeded"
  });
}

export function getAiVideoClipDurations(durationSeconds, sceneCount) {
  const baseDuration = Math.floor(durationSeconds / sceneCount);
  let remainder = durationSeconds % sceneCount;
  return Array.from({ length: sceneCount }, () => {
    const duration = baseDuration + (remainder > 0 ? 1 : 0);
    remainder = Math.max(0, remainder - 1);
    return duration;
  });
}

export async function estimateAiVideoCredits({
  durationSeconds,
  resolution,
  mode = "text_to_video",
  audio = false,
  sceneCount = Math.max(1, Math.min(5, Math.floor(durationSeconds / 3))),
  clipDurations
}) {
  const provider = getVideoGenerationProvider();
  if (!provider?.isConfigured() || typeof provider.getCreditEstimate !== "function") return null;
  const durations = clipDurations || getAiVideoClipDurations(durationSeconds, sceneCount);
  const estimates = await Promise.all(durations.map((clipDuration, index) =>
    provider.getCreditEstimate({
      mode: mode === "image_to_video" && index === 0 ? "image_to_video" : "text_to_video",
      durationSeconds: clipDuration,
      resolution,
      audio
    })
  ));
  return estimates.reduce((total, credits) => total + credits, 0);
}

export async function getAiVideoEstimate({
  durationSeconds,
  resolution,
  mode = "text_to_video",
  audio = false,
  sceneCount
}) {
  if (!allowedResolutions.has(resolution) ||
      !Number.isInteger(durationSeconds) ||
      durationSeconds < 3 ||
      durationSeconds > 15 ||
      !["text_to_video", "image_to_video"].includes(mode)) {
    throw new ApiError("The selected video duration or resolution is not supported.", {
      status: 422,
      code: "invalid_video_settings"
    });
  }
  const capabilities = getVideoGenerationCapabilities();
  if (capabilities.provider?.billingUnit === "credits") {
    try {
      const [estimatedCredits, account] = await Promise.all([
        estimateAiVideoCredits({ durationSeconds, resolution, mode, audio, sceneCount }),
        getVideoGenerationProvider().getAccount()
      ]);
      return {
        estimatedCredits,
        creditsAvailable: account.credits,
        accountStatus: "available",
        resolution,
        durationSeconds,
        disclaimer: "Credits are an estimate for all scenes; the final charge may vary by model and output."
      };
    } catch (error) {
      return {
        estimatedCredits: null,
        creditsAvailable: null,
        accountStatus: "unavailable",
        resolution,
        durationSeconds,
        message: error instanceof ApiError
          ? error.message
          : "Magic Hour credits or estimates are unavailable. Generation is blocked until they can be checked."
      };
    }
  }
  return {
    estimatedCostUsd: estimateVideoGenerationCost({ durationSeconds, resolution }),
    resolution,
    durationSeconds,
    disclaimer: "Estimated video-output cost only. Text/image input may add charges; actual usage and pricing can vary."
  };
}

export async function validateAiVideoCreditApproval(project) {
  const provider = getVideoGenerationProvider();
  if (typeof provider?.getCreditEstimate !== "function") return null;
  if (!provider.isConfigured()) {
    throw new ApiError("Magic Hour is not configured. No generation request was sent.", {
      status: 503,
      code: "video_provider_not_configured"
    });
  }

  const estimatedCredits = await estimateAiVideoCredits({
    durationSeconds: project.durationSeconds,
    resolution: project.resolution,
    mode: project.videoMode,
    audio: project.generationOptions.narrationEnabled,
    sceneCount: Math.min(project.scenes.length, Math.floor(project.durationSeconds / 3))
  });
  const account = await provider.getAccount();
  if (!Number.isInteger(project.estimatedCredits) || estimatedCredits > project.estimatedCredits) {
    project.estimatedCredits = estimatedCredits;
    await project.save();
    throw new ApiError("The credit estimate changed. Review the refreshed estimate and confirm again.", {
      status: 409,
      code: "video_credit_estimate_changed"
    });
  }
  if (account.credits < estimatedCredits) {
    throw new ApiError("Your Magic Hour credit balance is insufficient for this video.", {
      status: 402,
      code: "video_provider_insufficient_credits"
    });
  }
  return estimatedCredits;
}

export async function createAiVideoProject(userId, input, imageFile) {
  const capabilities = getVideoGenerationCapabilities();
  if (!capabilities.available) {
    throw new ApiError(
      capabilities.provider
        ? capabilities.provider.id === "magic_hour"
          ? "Magic Hour is missing its server-side API key. Contact the administrator."
          : "The configured video provider is missing credentials or a model. Contact the administrator."
        : "AI video generation is not configured. No provider is enabled.",
      { status: 503, code: "video_provider_not_configured" }
    );
  }

  const mode = input.mode;
  if (!["text_to_video", "image_to_video"].includes(mode)) {
    throw new ApiError("Choose text-to-video or image-to-video generation.", {
      status: 422,
      code: "invalid_video_mode"
    });
  }
  if (mode === "image_to_video" && !isValidImage(imageFile)) {
    throw new ApiError("Upload a valid JPEG, PNG, or WebP image smaller than 10 MB.", {
      status: 415,
      code: "invalid_video_image"
    });
  }
  if (mode === "text_to_video" && imageFile) {
    throw new ApiError("An image is not accepted for text-to-video generation.", {
      status: 422,
      code: "unexpected_video_image"
    });
  }
  if (!input.confirmScenePlanning) {
    throw new ApiError("Confirm that Gemini may generate the scene plan before continuing.", {
      status: 400,
      code: "scene_planning_confirmation_required"
    });
  }
  const estimate = await getAiVideoEstimate({
    durationSeconds: input.durationSeconds,
    resolution: input.resolution,
    mode: input.mode,
    audio: input.generationOptions?.narrationEnabled ?? false
  });
  if ((await getAiVideoUsage(userId)).remaining < 1) {
    throw new ApiError("Your daily AI video generation limit has been reached.", {
      status: 429,
      code: "ai_video_daily_quota_exceeded"
    });
  }

  const projectId = randomUUID();
  let sourceImageKey = "";
  try {
    if (imageFile) {
      const extension = imageFile.mimetype === "image/jpeg" ? "jpg" : imageFile.mimetype.split("/")[1];
      sourceImageKey = `studio/${userId}/source-${projectId}.${extension}`;
      await putMedia(sourceImageKey, imageFile.buffer, imageFile.mimetype);
    }

    const project = await StudioProject.create({
      _id: new mongoose.Types.ObjectId(),
      userId,
      topic: input.prompt.slice(0, 300),
      title: input.prompt.slice(0, 160),
      language: input.language,
      level: input.level,
      targetDurationMinutes: 1,
      aspectRatio: input.aspectRatio,
      studioMode: "ai_video",
      videoMode: mode,
      videoPrompt: input.prompt,
      negativePrompt: input.negativePrompt,
      durationSeconds: input.durationSeconds,
      resolution: input.resolution,
      provider: capabilities.provider.id,
      sourceImageKey,
      estimatedCostUsd: estimate.estimatedCostUsd || 0,
      estimatedCredits: estimate.estimatedCredits,
      generationOptions: {
        narrationEnabled: input.generationOptions?.narrationEnabled ?? false,
        subtitlesEnabled: input.generationOptions?.subtitlesEnabled ?? false,
        backgroundMusicEnabled: input.generationOptions?.backgroundMusicEnabled ?? false,
        voiceStyle: input.generationOptions?.voiceStyle || "neutral"
      },
      scenePlanningConfirmed: true,
      paidGenerationConfirmed: false,
      status: "queued",
      jobType: "ai_video_script",
      step: "script"
    });
    return {
      project,
      estimate
    };
  } catch (error) {
    if (sourceImageKey) {
      await deleteMedia(sourceImageKey).catch((cleanupError) => {
        console.error("Failed to remove source image after AI video project creation failed:", cleanupError?.name || "Error");
      });
    }
    throw error;
  }
}

export async function releaseAiVideoQuota(userId) {
  const day = utcDay();
  await AiVideoUsage.updateOne(
    { userId, day, generations: { $gt: 0 } },
    { $inc: { generations: -1 } }
  );
}

export async function getAiVideoUsage(userId) {
  const day = utcDay();
  const usage = await AiVideoUsage.findOne({ userId, day }).select("generations");
  return {
    day,
    used: usage?.generations || 0,
    dailyLimit: getDailyLimit(),
    remaining: Math.max(0, getDailyLimit() - (usage?.generations || 0))
  };
}

export async function getAiVideoSourceImage(project) {
  if (!project.sourceImageKey) return null;
  const buffer = await getMedia(project.sourceImageKey);
  const extension = project.sourceImageKey.toLowerCase();
  const mimeType = extension.endsWith(".jpg") ? "image/jpeg" :
    extension.endsWith(".png") ? "image/png" : "image/webp";
  return { buffer, mimeType };
}

export async function deleteAiVideoSourceImage(project) {
  if (project.sourceImageKey) await deleteMedia(project.sourceImageKey);
}

export function validateAiVideoSceneEdits(scenes) {
  if (!Array.isArray(scenes) || scenes.length < 1 || scenes.length > 5) {
    throw new ApiError("Provide between one and five scene prompts.", {
      status: 422,
      code: "invalid_video_scenes"
    });
  }
  return scenes.map((scene) => {
    if (
      !scene ||
      Object.keys(scene).some((key) => !["heading", "narration", "visualDescription", "keyPoints"].includes(key)) ||
      typeof scene.heading !== "string" ||
      scene.heading.trim().length < 2 ||
      scene.heading.length > 100 ||
      typeof scene.narration !== "string" ||
      scene.narration.trim().length < 20 ||
      scene.narration.length > 1200 ||
      typeof scene.visualDescription !== "string" ||
      scene.visualDescription.trim().length < 10 ||
      scene.visualDescription.trim().length > 1500 ||
      !Array.isArray(scene.keyPoints) ||
      scene.keyPoints.length < 1 ||
      scene.keyPoints.length > 4 ||
      scene.keyPoints.some((point) => typeof point !== "string" || !point.trim() || point.length > 120)
    ) {
      throw new ApiError("Each scene needs a heading and a prompt between 10 and 1500 characters.", {
        status: 422,
        code: "invalid_video_scenes"
      });
    }
    return {
      heading: scene.heading.trim(),
      narration: scene.narration.trim(),
      visualDescription: scene.visualDescription.trim(),
      keyPoints: scene.keyPoints.map((point) => point.trim())
    };
  });
}
