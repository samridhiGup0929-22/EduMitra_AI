import { mkdtemp, open, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import StudioProject from "../models/StudioProject.js";
import { ApiError } from "../middleware/errorHandler.js";
import { isDatabaseConnected, isDatabaseUnavailableError } from "../config/db.js";
import { callAI } from "./aiServiceClient.js";
import { deleteMedia, getMedia, putMediaFile } from "./mediaStorage.js";
import { synthesizeWithPiper } from "./piperSpeech.js";
import { composeGeneratedVideo, createStoryboardSlides, renderStoryboardVideo } from "./studioRenderer.js";
import {
  estimateAiVideoCredits,
  getAiVideoClipDurations,
  getAiVideoEstimate
} from "./aiVideoProjectService.js";
import {
  estimateVideoGenerationCost,
  getVideoGenerationProvider
} from "./videoGenerationProvider.js";

const pollIntervalMs = 1500;
const maxDatabaseBackoffMs = 30_000;
const leaseDurationMs = 90 * 60 * 1000;

async function setStep(project, step) {
  project.step = step;
  project.workerLeaseUntil = new Date(Date.now() + leaseDurationMs);
  await project.save();
}

async function generateStoryboard(project) {
  const storyboard = await callAI("/api/v1/studio/storyboard", {
    topic: project.topic,
    language: project.language,
    level: project.level,
    target_duration_minutes: project.targetDurationMinutes
  });
  project.title = storyboard.title;
  project.learningObjective = storyboard.learning_objective;
  project.script = storyboard.script;
  project.scenes = storyboard.scenes.map((scene) => ({
    heading: scene.heading,
    narration: scene.narration,
    visualDescription: scene.visual_description,
    keyPoints: scene.key_points
  }));
  project.status = "awaiting_approval";
  project.step = "storyboard";
  project.errorMessage = "";
  project.workerLeaseUntil = null;
  await project.save();
}

async function generateAiVideoStoryboard(project) {
  const sceneCount = Math.max(1, Math.min(5, Math.floor(project.durationSeconds / 3)));
  const storyboard = await callAI("/api/v1/studio/storyboard", {
    topic: project.topic,
    prompt: project.videoPrompt,
    negative_prompt: project.negativePrompt,
    scene_count: sceneCount,
    language: project.language,
    level: project.level,
    target_duration_minutes: 1
  });
  project.title = storyboard.title;
  project.learningObjective = storyboard.learning_objective;
  project.script = storyboard.script;
  project.scenes = storyboard.scenes.slice(0, sceneCount).map((scene) => ({
    heading: scene.heading,
    narration: scene.narration,
    visualDescription: scene.visual_description,
    keyPoints: scene.key_points
  }));
  const providerEstimate = await getAiVideoEstimate({
    durationSeconds: project.durationSeconds,
    resolution: project.resolution,
    mode: project.videoMode,
    audio: project.generationOptions.narrationEnabled,
    sceneCount: Math.min(project.scenes.length, Math.floor(project.durationSeconds / 3))
  });
  project.estimatedCredits = providerEstimate.estimatedCredits ?? null;
  project.estimatedCostUsd = providerEstimate.estimatedCostUsd || 0;
  project.errorMessage = providerEstimate.message || "";
  project.status = "awaiting_approval";
  project.step = "storyboard";
  project.errorMessage = "";
  project.workerLeaseUntil = null;
  await project.save();
}

async function waitForProviderResult(project, provider, operationId) {
  const deadline = Date.now() + 15 * 60 * 1000;
  while (Date.now() < deadline) {
    const currentProject = await StudioProject.findOne({ _id: project._id, status: "processing" })
      .select("status");
    if (!currentProject) return null;
    const result = await provider.getGeneration(operationId);
    if (result.status === "failed" || result.status === "cancelled") {
      throw new ApiError("The video provider could not generate this scene.", {
        status: 502,
        code: "video_provider_generation_failed"
      });
    }
    if (result.result) return result.result;
    if (result.status === "completed") {
      throw new ApiError("The provider completed without returning an MP4 clip.", {
        status: 502,
        code: "video_provider_missing_video"
      });
    }
    await new Promise((resolve) => setTimeout(resolve, 10_000));
  }
  throw new ApiError("Video generation timed out. Retry the project later.", {
    status: 504,
    code: "video_provider_timeout"
  });
}

async function generateAiVideo(project) {
  const provider = getVideoGenerationProvider();
  if (!provider?.isConfigured()) {
    throw new ApiError("AI video provider credentials are not configured.", {
      status: 503,
      code: "video_provider_not_configured"
    });
  }
  if (!project.paidGenerationConfirmed || !project.dailyQuotaReservedAt) {
    throw new ApiError("Paid video generation has not been explicitly confirmed.", {
      status: 403,
      code: "paid_video_confirmation_required"
    });
  }
  if (typeof provider.getCreditEstimate === "function" && !project.generationRequestId) {
    throw new ApiError("This video job needs renewed confirmation before it can be submitted.", {
      status: 409,
      code: "paid_video_confirmation_required"
    });
  }

  const directory = await mkdtemp(join(tmpdir(), "edumitra-ai-video-"));
  let videoKey = "";
  try {
    const clipCount = Math.min(project.scenes.length, Math.floor(project.durationSeconds / 3));
    const scenes = project.scenes.slice(0, clipCount);
    const durations = getAiVideoClipDurations(project.durationSeconds, scenes.length);
    project.step = "video_generation";
    if (typeof provider.getCreditEstimate !== "function") {
      project.providerOperationIds = [];
    }
    if (provider.getCapabilities().billingUnit === "USD") {
      project.estimatedCostUsd = estimateVideoGenerationCost({
        durationSeconds: project.durationSeconds,
        resolution: project.resolution
      });
    }
    await project.save();

    const sourceImage = project.sourceImageKey
      ? {
          buffer: await getMedia(project.sourceImageKey),
          mimeType: project.sourceImageKey.endsWith(".jpg")
            ? "image/jpeg"
            : project.sourceImageKey.endsWith(".png")
              ? "image/png"
              : "image/webp"
        }
      : null;
    const clipPaths = [];
    for (let index = 0; index < scenes.length; index += 1) {
      const currentProject = await StudioProject.findOne({ _id: project._id, status: "processing" })
        .select("status");
      if (!currentProject) return;
      const isCreditProvider = typeof provider.getCreditEstimate === "function";
      if (isCreditProvider) {
        const remainingEstimate = await estimateAiVideoCredits({
          durationSeconds: project.durationSeconds,
          resolution: project.resolution,
          mode: index === 0 ? project.videoMode : "text_to_video",
          audio: project.generationOptions.narrationEnabled,
          sceneCount: scenes.length - index,
          clipDurations: durations.slice(index)
        });
        const account = await provider.getAccount();
        if (remainingEstimate > (project.approvedCredits - project.providerCreditsCharged)) {
          throw new ApiError("The remaining credit estimate exceeds the amount you approved. No further clips were submitted.", {
            status: 409,
            code: "video_credit_estimate_changed"
          });
        }
        if (account.credits < remainingEstimate) {
          throw new ApiError("Magic Hour no longer has enough credits for the remaining scenes.", {
            status: 402,
            code: "video_provider_insufficient_credits"
          });
        }
      }
      const prompt = [
        project.videoPrompt,
        `Scene ${index + 1} of ${scenes.length}: ${scenes[index].visualDescription}`,
        project.generationOptions.narrationEnabled
          ? `Include clear teacher-style spoken narration in a ${project.generationOptions.voiceStyle.replace("_", " ")} voice.`
          : "Do not add spoken narration.",
        "Use cinematic motion, maintain recurring character and visual continuity, and avoid captions or text overlays."
      ].join("\n");
      const operation = await provider.startGeneration({
        prompt,
        negativePrompt: project.negativePrompt,
        mode: index === 0 && sourceImage ? "image_to_video" : "text_to_video",
        image: index === 0 ? sourceImage : null,
        durationSeconds: durations[index],
        aspectRatio: project.aspectRatio === "1:1" && provider.getCapabilities().id !== "magic_hour"
          ? "16:9"
          : project.aspectRatio,
        resolution: project.resolution,
        audio: project.generationOptions.narrationEnabled,
        ...(isCreditProvider ? {
          idempotencyKey: `${project.generationRequestId}-${index}`
        } : {})
      });
      if (!project.providerOperationIds.includes(operation.id)) {
        project.providerOperationIds.push(operation.id);
        project.providerCreditsCharged = Number(project.providerCreditsCharged || 0) + (operation.creditsCharged ??
          (isCreditProvider ? await estimateAiVideoCredits({
            durationSeconds: durations[index],
            resolution: project.resolution,
            mode: index === 0 ? project.videoMode : "text_to_video",
            audio: project.generationOptions.narrationEnabled,
            sceneCount: 1
          }) : 0));
      }
      await project.save();
      const clip = operation.result || await waitForProviderResult(project, provider, operation.id);
      if (!clip) return;
      const clipPath = join(directory, `generated-${index}.mp4`);
      await writeFile(clipPath, clip);
      clipPaths.push(clipPath);
    }

    const latestProject = await StudioProject.findOne({ _id: project._id, status: "processing" });
    if (!latestProject || clipPaths.length !== scenes.length) return;
    project.step = "composition";
    await project.save();
    const outputPath = join(directory, "lesson.mp4");
    const rendered = await composeGeneratedVideo({
      clips: clipPaths,
      scenes,
      durations,
      directory,
      outputPath,
      aspectRatio: project.aspectRatio,
      subtitlesEnabled: project.generationOptions.subtitlesEnabled,
      backgroundMusicEnabled: project.generationOptions.backgroundMusicEnabled,
      narrationEnabled: project.generationOptions.narrationEnabled
    });
    const fileInfo = await stat(outputPath);
    const file = await open(outputPath, "r");
    const header = Buffer.alloc(12);
    try {
      await file.read(header, 0, header.length, 0);
    } finally {
      await file.close();
    }
    if (fileInfo.size < 4096 || header.toString("ascii", 4, 8) !== "ftyp") {
      throw new ApiError("FFmpeg did not produce a valid MP4 file.", {
        status: 502,
        code: "invalid_generated_mp4"
      });
    }
    videoKey = `studio/${project.userId}/${randomUUID()}.mp4`;
    const videoSizeBytes = await putMediaFile(videoKey, outputPath, "video/mp4");
    const completion = await StudioProject.updateOne(
      { _id: project._id, status: "processing" },
      {
        $set: {
          videoKey,
          videoSizeBytes,
          videoDurationSeconds: Math.round(rendered.durationSeconds * 100) / 100,
          status: "completed",
          step: "complete",
          errorMessage: "",
          workerLeaseUntil: null
        }
      }
    );
    if (completion.modifiedCount === 0) await deleteMedia(videoKey);
  } catch (error) {
    if (videoKey) {
      await deleteMedia(videoKey).catch(() => {});
    }
    throw error;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function generateVideo(project) {
  const directory = await mkdtemp(join(tmpdir(), "edumitra-studio-"));
  let videoKey = "";
  try {
    await setStep(project, "animation");
    const slides = await createStoryboardSlides(project, directory, {
      aspectRatio: project.aspectRatio,
      subtitlesEnabled: project.subtitlesEnabled
    });
    const narrationAudio = [];
    await setStep(project, "narration");
    for (let index = 0; index < project.scenes.length; index += 1) {
      narrationAudio.push(await synthesizeWithPiper({
        text: project.scenes[index].narration,
        language: project.language,
        voice: project.voice,
        outputPath: join(directory, `narration-${index}.wav`)
      }));
    }

    await setStep(project, "render");
    const outputPath = join(directory, "lesson.mp4");
    const rendered = await renderStoryboardVideo({
      project,
      narrationAudio,
      slides,
      directory,
      outputPath,
      aspectRatio: project.aspectRatio,
      subtitlesEnabled: project.subtitlesEnabled,
      backgroundMusicEnabled: project.backgroundMusicEnabled
    });
    const fileInfo = await stat(outputPath);
    const file = await open(outputPath, "r");
    const header = Buffer.alloc(12);
    try {
      await file.read(header, 0, header.length, 0);
    } finally {
      await file.close();
    }
    if (fileInfo.size < 4096 || header.toString("ascii", 4, 8) !== "ftyp") {
      throw new Error("The renderer did not produce a valid MP4 file.");
    }

    videoKey = `studio/${project.userId}/${randomUUID()}.mp4`;
    const videoSizeBytes = await putMediaFile(videoKey, outputPath, "video/mp4");
    project.videoKey = videoKey;
    project.videoSizeBytes = videoSizeBytes;
    project.videoDurationSeconds = Math.round(rendered.durationSeconds * 100) / 100;
    project.status = "completed";
    project.step = "complete";
    project.errorMessage = "";
    project.workerLeaseUntil = null;
    await project.save();
  } catch (error) {
    if (videoKey) {
      try {
        await deleteMedia(videoKey);
      } catch (cleanupError) {
        console.error("Failed to remove generated video after project completion failed:", cleanupError);
      }
    }
    throw error;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function publicFailureMessage(error) {
  if (error instanceof ApiError) return error.message;
  return "Video generation failed. Please retry.";
}

async function processProject(project) {
  try {
    if (project.jobType === "script") await generateStoryboard(project);
    else if (project.jobType === "ai_video_script") await generateAiVideoStoryboard(project);
    else if (project.jobType === "ai_video") await generateAiVideo(project);
    else await generateVideo(project);
  } catch (error) {
    console.error("Studio generation failed:", error?.name || "Error");
    await StudioProject.updateOne(
      { _id: project._id, status: "processing" },
      {
        $set: {
          status: "failed",
          errorMessage: publicFailureMessage(error),
          workerLeaseUntil: null
        }
      }
    );
  }
}

async function claimQueuedProject() {
  return StudioProject.findOneAndUpdate(
    { status: "queued" },
    {
      $set: {
        status: "processing",
        errorMessage: "",
        workerLeaseUntil: new Date(Date.now() + leaseDurationMs)
      },
      $inc: { attempts: 1 }
    },
    { new: true, sort: { createdAt: 1 } }
  );
}

async function failExpiredJobs() {
  await StudioProject.updateMany(
    { status: "processing", workerLeaseUntil: { $lt: new Date() } },
    {
      $set: {
        status: "failed",
        errorMessage: "Generation was interrupted. Retry this project to continue.",
        workerLeaseUntil: null
      }
    }
  );
}

export function startStudioWorker() {
  let stopped = false;
  let running = false;
  let timer;
  let drainResolver;
  let databaseBackoffMs = pollIntervalMs;

  function schedulePoll(delay) {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(poll, delay);
  }

  function backOffDatabasePolling() {
    databaseBackoffMs = Math.min(databaseBackoffMs * 2, maxDatabaseBackoffMs);
  }

  function handleDatabaseConnected() {
    databaseBackoffMs = pollIntervalMs;
    if (!running && !stopped) schedulePoll(0);
  }

  async function poll() {
    if (stopped || running) return;
    if (!isDatabaseConnected()) {
      backOffDatabasePolling();
      schedulePoll(databaseBackoffMs);
      return;
    }

    running = true;
    try {
      await failExpiredJobs();
      const project = await claimQueuedProject();
      if (project) await processProject(project);
    } catch (error) {
      if (isDatabaseUnavailableError(error)) {
        backOffDatabasePolling();
      } else {
        console.error("Studio worker poll failed:", error?.name || "Error");
      }
    } finally {
      running = false;
      if (stopped) drainResolver?.();
      else schedulePoll(databaseBackoffMs);
    }
  }

  mongoose.connection.on("connected", handleDatabaseConnected);
  schedulePoll(0);
  return async () => {
    stopped = true;
    clearTimeout(timer);
    mongoose.connection.off("connected", handleDatabaseConnected);
    if (running) {
      await new Promise((resolve) => {
        drainResolver = resolve;
      });
    }
  };
}
