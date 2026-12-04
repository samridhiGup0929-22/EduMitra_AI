import { randomUUID } from "node:crypto";
import StudioProject from "../models/StudioProject.js";
import {
  releaseAiVideoQuota,
  reserveAiVideoQuota,
  validateAiVideoSceneEdits,
  validateAiVideoCreditApproval
} from "./aiVideoProjectService.js";
import { ApiError } from "../middleware/errorHandler.js";
import { deleteMedia, getMediaStream } from "./mediaStorage.js";
import { getPreferences } from "./preferencesService.js";

function serializeProject(project) {
  return {
    id: project.id,
    topic: project.topic,
    title: project.title,
    language: project.language,
    level: project.level,
    targetDurationMinutes: project.targetDurationMinutes,
    aspectRatio: project.aspectRatio,
    voice: project.voice,
    subtitlesEnabled: project.subtitlesEnabled,
    backgroundMusicEnabled: project.backgroundMusicEnabled,
    studioMode: project.studioMode,
    videoMode: project.videoMode,
    videoPrompt: project.videoPrompt,
    negativePrompt: project.negativePrompt,
    durationSeconds: project.durationSeconds,
    resolution: project.resolution,
    provider: project.provider,
    estimatedCostUsd: project.estimatedCostUsd,
    estimatedCredits: project.estimatedCredits,
    approvedCredits: project.approvedCredits,
    providerCreditsCharged: project.providerCreditsCharged,
    generationOptions: project.generationOptions,
    status: project.status,
    step: project.step,
    learningObjective: project.learningObjective,
    script: project.script,
    scenes: project.scenes.map((scene) => ({
      heading: scene.heading,
      narration: scene.narration,
      visualDescription: scene.visualDescription,
      keyPoints: scene.keyPoints
    })),
    videoUrl: project.status === "completed" ? `/studio/projects/${project.id}/video` : null,
    videoSizeBytes: project.videoSizeBytes,
    videoDurationSeconds: project.videoDurationSeconds,
    errorMessage: project.errorMessage,
    attempts: project.attempts,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt
  };
}

export async function createStudioProject(userId, input) {
  const preferences = await getPreferences(userId);
  const project = await StudioProject.create({
    userId,
    topic: input.topic,
    language: input.language || preferences.learning.language,
    level: input.level || preferences.learning.level,
    targetDurationMinutes: input.targetDurationMinutes || 3,
    aspectRatio: input.aspectRatio || "16:9",
    voice: input.voice || "default",
    subtitlesEnabled: input.subtitlesEnabled ?? true,
    backgroundMusicEnabled: input.backgroundMusicEnabled ?? false,
    status: "queued",
    jobType: "script",
    step: "script"
  });
  return serializeProject(project);
}

export async function listStudioProjects(userId) {
  const projects = await StudioProject.find({ userId })
    .sort({ updatedAt: -1 })
    .limit(50);
  return projects.map(serializeProject);
}

export async function getStudioProject(userId, projectId) {
  const project = await StudioProject.findOne({ _id: projectId, userId });
  if (!project) throw new ApiError(404, "Studio project not found.");
  return serializeProject(project);
}

export async function approveStudioStoryboard(userId, projectId, paidGenerationConfirmed = false) {
  const project = await StudioProject.findOne({ _id: projectId, userId, status: "awaiting_approval" });
  if (!project) {
    const exists = await StudioProject.exists({ _id: projectId, userId });
    if (!exists) throw new ApiError(404, "Studio project not found.");
    throw new ApiError(409, "This storyboard is not waiting for approval.");
  }
  if (project.studioMode === "ai_video") {
    if (!paidGenerationConfirmed) {
      throw new ApiError("Confirm the estimated provider charge before starting generation.", {
        status: 400,
        code: "paid_video_confirmation_required"
      });
    }
    const approvedCredits = await validateAiVideoCreditApproval(project);

    const claimed = await StudioProject.findOneAndUpdate(
      { _id: projectId, userId, status: "awaiting_approval", studioMode: "ai_video" },
      {
        $set: {
          status: "processing",
          step: "video_generation",
          paidGenerationConfirmed: true,
          ...(approvedCredits !== null ? {
            estimatedCredits: approvedCredits,
            approvedCredits,
            providerCreditsCharged: 0,
            providerOperationIds: [],
            generationRequestId: randomUUID()
          } : {}),
          workerLeaseUntil: new Date(Date.now() + 5 * 60_000)
        }
      },
      { new: true }
    );
    if (!claimed) throw new ApiError(409, "This storyboard is no longer waiting for approval.");

    try {
      await reserveAiVideoQuota(userId);
      const queued = await StudioProject.findOneAndUpdate(
        { _id: projectId, userId, status: "processing", paidGenerationConfirmed: true },
        {
          $set: {
            status: "queued",
            jobType: "ai_video",
            step: "video_generation",
            dailyQuotaReservedAt: new Date(),
            errorMessage: "",
            workerLeaseUntil: null
          }
        },
        { new: true }
      );
      if (!queued) {
        await releaseAiVideoQuota(userId);
        throw new ApiError(409, "This video job changed before generation could be queued.");
      }
      return serializeProject(queued);
    } catch (error) {
      await StudioProject.updateOne(
        { _id: projectId, userId, status: "processing", dailyQuotaReservedAt: null },
        {
          $set: {
            status: "awaiting_approval",
            step: "storyboard",
            paidGenerationConfirmed: false,
            workerLeaseUntil: null
          }
        }
      );
      throw error;
    }
  }
  project.status = "queued";
  project.jobType = "render";
  project.step = "animation";
  project.errorMessage = "";
  project.workerLeaseUntil = null;
  await project.save();
  return serializeProject(project);
}

export async function updateAiVideoScenes(userId, projectId, scenes) {
  const project = await StudioProject.findOne({ _id: projectId, userId });
  if (!project) throw new ApiError(404, "Studio project not found.");
  if (project.studioMode !== "ai_video" || project.status !== "awaiting_approval") {
    throw new ApiError(409, "Only an unapproved AI video storyboard can be edited.");
  }
  project.scenes = validateAiVideoSceneEdits(scenes);
  await project.save();
  return serializeProject(project);
}

export async function cancelStudioProject(userId, projectId) {
  const project = await StudioProject.findOneAndUpdate(
    { _id: projectId, userId, status: { $in: ["queued", "processing"] } },
    { $set: { status: "cancelled", errorMessage: "Cancelled by the student.", workerLeaseUntil: null } },
    { new: true }
  );
  if (!project) {
    const exists = await StudioProject.exists({ _id: projectId, userId });
    if (!exists) throw new ApiError(404, "Studio project not found.");
    throw new ApiError(409, "This project can no longer be cancelled.");
  }
  return serializeProject(project);
}

export async function retryStudioProject(userId, projectId, paidGenerationConfirmed = false) {
  const project = await StudioProject.findOne({ _id: projectId, userId });
  if (!project) throw new ApiError(404, "Studio project not found.");
  if (project.status !== "failed") {
    throw new ApiError(409, "Only failed projects can be retried.");
  }
  if (project.studioMode === "ai_video" && project.jobType === "ai_video") {
    if (!paidGenerationConfirmed) {
      throw new ApiError("Confirm the estimated provider charge before retrying.", {
        status: 400,
        code: "paid_video_confirmation_required"
      });
    }
  }
  const isPaidVideoRetry = project.studioMode === "ai_video" && project.jobType === "ai_video";
  const approvedCredits = isPaidVideoRetry ? await validateAiVideoCreditApproval(project) : null;
  const claimLeaseUntil = new Date(Date.now() + 5 * 60_000);
  const claimed = await StudioProject.findOneAndUpdate(
    { _id: projectId, userId, status: "failed" },
    {
      $set: {
        status: "processing",
        errorMessage: "",
        workerLeaseUntil: claimLeaseUntil,
        ...(isPaidVideoRetry ? {
          paidGenerationConfirmed: true,
          ...(approvedCredits !== null ? {
            estimatedCredits: approvedCredits,
            approvedCredits,
            providerCreditsCharged: 0,
            providerOperationIds: [],
            generationRequestId: randomUUID()
          } : {})
        } : {})
      }
    },
    { new: true }
  );
  if (!claimed) throw new ApiError(409, "This project is no longer available to retry.");

  try {
    if (isPaidVideoRetry) await reserveAiVideoQuota(userId);
    const queued = await StudioProject.findOneAndUpdate(
      { _id: projectId, userId, status: "processing", workerLeaseUntil: claimLeaseUntil },
      {
        $set: {
          status: "queued",
          step: claimed.jobType === "script" || claimed.jobType === "ai_video_script"
            ? "script"
            : isPaidVideoRetry ? "video_generation" : "animation",
          errorMessage: "",
          workerLeaseUntil: null,
          ...(isPaidVideoRetry ? { dailyQuotaReservedAt: new Date() } : {})
        }
      },
      { new: true }
    );
    if (!queued) {
      if (isPaidVideoRetry) await releaseAiVideoQuota(userId);
      throw new ApiError(409, "This project changed before it could be retried.");
    }
    return serializeProject(queued);
  } catch (error) {
    await StudioProject.updateOne(
      { _id: projectId, userId, status: "processing", workerLeaseUntil: claimLeaseUntil },
      {
        $set: {
          status: "failed",
          errorMessage: project.errorMessage || "The retry could not be queued.",
          workerLeaseUntil: null,
          ...(isPaidVideoRetry ? { paidGenerationConfirmed: false, dailyQuotaReservedAt: null } : {})
        }
      }
    );
    throw error;
  }
}

export async function deleteStudioProject(userId, projectId) {
  const project = await StudioProject.findOne({ _id: projectId, userId });
  if (!project) throw new ApiError(404, "Studio project not found.");
  if (["queued", "processing"].includes(project.status)) {
    throw new ApiError(409, "A project cannot be deleted while generation is running.");
  }
  if (project.videoKey) await deleteMedia(project.videoKey);
  if (project.sourceImageKey) await deleteMedia(project.sourceImageKey);
  await StudioProject.deleteOne({ _id: project._id, userId });
}

export async function getStudioVideo(userId, projectId) {
  const project = await StudioProject.findOne({ _id: projectId, userId })
    .select("status videoKey videoSizeBytes");
  if (!project) throw new ApiError(404, "Studio project not found.");
  if (project.status !== "completed" || !project.videoKey) {
    throw new ApiError(409, "The video is not ready to download.");
  }
  const media = await getMediaStream(project.videoKey);
  return {
    stream: media.stream,
    sizeBytes: project.videoSizeBytes || media.sizeBytes
  };
}
