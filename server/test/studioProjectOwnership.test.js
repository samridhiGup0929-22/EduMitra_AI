import assert from "node:assert/strict";
import test from "node:test";
import StudioProject from "../src/models/StudioProject.js";
import {
  cancelStudioProject,
  getStudioProject,
  retryStudioProject
} from "../src/services/studioProjectService.js";

const userId = "111111111111111111111111";
const projectId = "222222222222222222222222";

function projectFixture(overrides = {}) {
  return {
    id: projectId,
    topic: "Cell biology",
    title: "Cell biology",
    language: "en",
    level: "beginner",
    targetDurationMinutes: 1,
    aspectRatio: "16:9",
    voice: "default",
    subtitlesEnabled: true,
    backgroundMusicEnabled: false,
    studioMode: "ai_video",
    videoMode: "text_to_video",
    videoPrompt: "A video explaining cell biology.",
    negativePrompt: "",
    durationSeconds: 6,
    resolution: "720p",
    provider: "magic_hour",
    estimatedCostUsd: 0,
    estimatedCredits: 80,
    approvedCredits: null,
    providerCreditsCharged: 0,
    generationOptions: {
      narrationEnabled: false,
      subtitlesEnabled: false,
      backgroundMusicEnabled: false,
      voiceStyle: "neutral"
    },
    status: "cancelled",
    step: "video_generation",
    learningObjective: "",
    script: "",
    scenes: [],
    videoSizeBytes: 0,
    videoDurationSeconds: 0,
    errorMessage: "",
    attempts: 0,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...overrides
  };
}

test("Studio project reads and cancellation scope database queries to the owner", async (t) => {
  const originals = {
    findOne: StudioProject.findOne,
    findOneAndUpdate: StudioProject.findOneAndUpdate,
    exists: StudioProject.exists
  };
  t.after(() => Object.assign(StudioProject, originals));
  const queries = [];

  StudioProject.findOne = async (filter) => {
    queries.push(filter);
    return projectFixture();
  };
  assert.equal((await getStudioProject(userId, projectId)).id, projectId);

  StudioProject.findOneAndUpdate = async (filter) => {
    queries.push(filter);
    return projectFixture({ status: "cancelled" });
  };
  assert.equal((await cancelStudioProject(userId, projectId)).status, "cancelled");
  assert.deepEqual(queries.map(({ _id, userId: owner }) => ({ _id, userId: owner })), [
    { _id: projectId, userId },
    { _id: projectId, userId }
  ]);
  assert.deepEqual(queries[1].status, { $in: ["queued", "processing"] });
});

test("Studio project reads and retry failures do not reveal another user's project", async (t) => {
  const originals = {
    findOne: StudioProject.findOne,
    exists: StudioProject.exists,
    findOneAndUpdate: StudioProject.findOneAndUpdate
  };
  t.after(() => Object.assign(StudioProject, originals));
  let observedQuery;
  StudioProject.findOne = async (filter) => {
    observedQuery = filter;
    return null;
  };
  StudioProject.exists = async (filter) => {
    observedQuery = filter;
    return null;
  };

  await assert.rejects(getStudioProject(userId, projectId), (error) => error.status === 404);
  assert.deepEqual(observedQuery, { _id: projectId, userId });
  await assert.rejects(retryStudioProject(userId, projectId, true), (error) => error.status === 404);
  assert.deepEqual(observedQuery, { _id: projectId, userId });

  StudioProject.findOne = async (filter) => {
    observedQuery = filter;
    return projectFixture({ status: "failed", jobType: "ai_video" });
  };
  await assert.rejects(
    retryStudioProject(userId, projectId, false),
    (error) => error.code === "paid_video_confirmation_required"
  );
  assert.deepEqual(observedQuery, { _id: projectId, userId });
  assert.equal(StudioProject.findOneAndUpdate, originals.findOneAndUpdate);
});
