import mongoose from "mongoose";

const studioSceneSchema = new mongoose.Schema(
  {
    heading: { type: String, required: true, trim: true, maxlength: 100 },
    narration: { type: String, required: true, trim: true, maxlength: 1200 },
    visualDescription: { type: String, required: true, trim: true, maxlength: 1500 },
    keyPoints: { type: [String], required: true, validate: (items) => items.length >= 1 && items.length <= 4 }
  },
  { _id: false }
);

const studioProjectSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    topic: { type: String, required: true, trim: true, maxlength: 300 },
    title: { type: String, trim: true, maxlength: 160, default: "" },
    language: { type: String, enum: ["en", "hi", "hinglish"], required: true },
    level: { type: String, required: true, trim: true, maxlength: 80 },
    targetDurationMinutes: { type: Number, min: 1, max: 5, required: true },
    aspectRatio: { type: String, enum: ["16:9", "9:16", "1:1"], default: "16:9" },
    voice: { type: String, enum: ["default", "alternate"], default: "default" },
    subtitlesEnabled: { type: Boolean, default: true },
    backgroundMusicEnabled: { type: Boolean, default: false },
    studioMode: { type: String, enum: ["standard", "ai_video"], default: "standard", index: true },
    videoMode: { type: String, enum: ["text_to_video", "image_to_video"], default: null },
    videoPrompt: { type: String, trim: true, maxlength: 5000, default: "" },
    negativePrompt: { type: String, trim: true, maxlength: 1500, default: "" },
    durationSeconds: { type: Number, min: 3, max: 15, default: null },
    resolution: { type: String, enum: ["360p", "480p", "720p", "1080p", "4k"], default: "720p" },
    provider: { type: String, maxlength: 80, default: "" },
    providerOperationIds: { type: [String], default: [] },
    generationRequestId: { type: String, maxlength: 80, default: "" },
    sourceImageKey: { type: String, maxlength: 500, default: "" },
    estimatedCostUsd: { type: Number, min: 0, default: 0 },
    estimatedCredits: { type: Number, min: 0, default: null },
    approvedCredits: { type: Number, min: 0, default: null },
    providerCreditsCharged: { type: Number, min: 0, default: 0 },
    scenePlanningConfirmed: { type: Boolean, default: false },
    paidGenerationConfirmed: { type: Boolean, default: false },
    dailyQuotaReservedAt: { type: Date, default: null },
    generationOptions: {
      narrationEnabled: { type: Boolean, default: false },
      subtitlesEnabled: { type: Boolean, default: false },
      backgroundMusicEnabled: { type: Boolean, default: false },
      voiceStyle: { type: String, enum: ["warm_feminine", "warm_masculine", "neutral"], default: "neutral" }
    },
    status: {
      type: String,
      enum: ["queued", "processing", "awaiting_approval", "completed", "failed", "cancelled"],
      default: "queued",
      index: true
    },
    jobType: { type: String, enum: ["script", "render", "ai_video_script", "ai_video"], default: "script", required: true },
    step: {
      type: String,
      enum: ["script", "storyboard", "animation", "video_generation", "narration", "render", "composition", "complete"],
      default: "script"
    },
    learningObjective: { type: String, trim: true, maxlength: 500, default: "" },
    script: { type: String, trim: true, maxlength: 12_000, default: "" },
    scenes: { type: [studioSceneSchema], default: [] },
    videoKey: { type: String, maxlength: 500, default: "" },
    videoSizeBytes: { type: Number, min: 0, default: 0 },
    videoDurationSeconds: { type: Number, min: 0, default: 0 },
    errorMessage: { type: String, maxlength: 500, default: "" },
    attempts: { type: Number, min: 0, default: 0 },
    workerLeaseUntil: { type: Date, default: null }
  },
  { timestamps: true }
);

studioProjectSchema.index({ userId: 1, createdAt: -1 });
studioProjectSchema.index({ status: 1, createdAt: 1 });
studioProjectSchema.index({ status: 1, workerLeaseUntil: 1 });

export default mongoose.model("StudioProject", studioProjectSchema);
