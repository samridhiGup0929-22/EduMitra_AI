import { Router } from "express";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { body, param } from "express-validator";
import { authenticateToken } from "../middleware/authMiddleware.js";
import { validateRequest } from "../middleware/errorHandler.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { allowedObjectFields } from "../validators/common.js";
import {
  approveStudioStoryboard,
  createStudioProject,
  deleteStudioProject,
  getStudioProject,
  getStudioVideo,
  listStudioProjects,
  retryStudioProject
} from "../services/studioProjectService.js";
import {
  cancelStudioProject,
  updateAiVideoScenes
} from "../services/studioProjectService.js";
import {
  createAiVideoProject,
  getAiVideoEstimate,
  getAiVideoUsage
} from "../services/aiVideoProjectService.js";
import {
  getVideoGenerationAccountStatus,
  getVideoGenerationCapabilities
} from "../services/videoGenerationProvider.js";

const router = Router();
router.use(authenticateToken);
const aiVideoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 }
});
const projectRateLimit = rateLimit({
  windowMs: 60 * 60_000,
  limit: 3,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user._id)
});

function validateAllowedVideoFields(value, allowedFields, minFields) {
  try {
    return allowedObjectFields(value, allowedFields, { minFields });
  } catch {
    return false;
  }
}

router.get("/video-capabilities", asyncHandler(async (req, res) => {
  res.json({
    ...getVideoGenerationCapabilities(),
    providerAccount: await getVideoGenerationAccountStatus(),
    usage: await getAiVideoUsage(req.user._id)
  });
}));

router.post(
  "/video-estimate",
  [
    body("durationSeconds").isInt({ min: 3, max: 15 }).toInt(),
    body("resolution").isIn(["360p", "480p", "720p", "1080p", "4k"]),
    body("mode").optional().isIn(["text_to_video", "image_to_video"]),
    body("audio").optional().isBoolean().toBoolean(),
    body().custom((value) => validateAllowedVideoFields(value, ["durationSeconds", "resolution", "mode", "audio"], 2))
      .withMessage("Request contains missing or unsupported fields."),
    validateRequest
  ],
  asyncHandler(async (req, res) => res.json(await getAiVideoEstimate(req.body)))
);

router.post(
  "/video-jobs",
  projectRateLimit,
  aiVideoUpload.single("image"),
  [
    body("prompt").isString().trim().isLength({ min: 10, max: 5000 }),
    body("negativePrompt").optional().isString().trim().isLength({ max: 1500 }),
    body("mode").isIn(["text_to_video", "image_to_video"]),
    body("language").optional().isIn(["en", "hi", "hinglish"]),
    body("level").optional().isString().trim().isLength({ min: 1, max: 80 }),
    body("aspectRatio").optional().isIn(["16:9", "9:16", "1:1"]),
    body("durationSeconds").isInt({ min: 3, max: 15 }).toInt(),
    body("resolution").optional().isIn(["360p", "480p", "720p", "1080p", "4k"]),
    body("confirmScenePlanning").isBoolean().toBoolean(),
    body("narrationEnabled").optional().isBoolean().toBoolean(),
    body("subtitlesEnabled").optional().isBoolean().toBoolean(),
    body("backgroundMusicEnabled").optional().isBoolean().toBoolean(),
    body("voiceStyle").optional().isIn(["warm_feminine", "warm_masculine", "neutral"]),
    body().custom((value) => validateAllowedVideoFields(value, [
      "prompt",
      "negativePrompt",
      "mode",
      "language",
      "level",
      "aspectRatio",
      "durationSeconds",
      "resolution",
      "confirmScenePlanning",
      "narrationEnabled",
      "subtitlesEnabled",
      "backgroundMusicEnabled",
      "voiceStyle"
    ], 1)).withMessage("Request contains missing or unsupported fields."),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    const durationSeconds = Number(req.body.durationSeconds);
    const input = {
      prompt: req.body.prompt.trim(),
      negativePrompt: (req.body.negativePrompt || "").trim(),
      mode: req.body.mode,
      language: req.body.language || "en",
      level: req.body.level || "beginner",
      aspectRatio: req.body.aspectRatio || "16:9",
      durationSeconds,
      resolution: req.body.resolution || "720p",
      confirmScenePlanning: req.body.confirmScenePlanning === true,
      generationOptions: {
        narrationEnabled: req.body.narrationEnabled === true,
        subtitlesEnabled: req.body.subtitlesEnabled === true,
        backgroundMusicEnabled: req.body.backgroundMusicEnabled === true,
        voiceStyle: req.body.voiceStyle || "neutral"
      }
    };
    const { project, estimate } = await createAiVideoProject(req.user._id, input, req.file);
    res.status(202).json({
      project: await getStudioProject(req.user._id, project.id),
      estimate
    });
  })
);

router.put(
  "/video-jobs/:id/scenes",
  [
    param("id").isMongoId(),
    body("scenes").isArray({ min: 1, max: 5 }),
    body().custom((value) => validateAllowedVideoFields(value, ["scenes"], 1))
      .withMessage("Request contains missing or unsupported fields."),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    const project = await updateAiVideoScenes(req.user._id, req.params.id, req.body.scenes);
    res.json({ project });
  })
);

router.post(
  "/video-jobs/:id/cancel",
  [param("id").isMongoId(), validateRequest],
  asyncHandler(async (req, res) => {
    const project = await cancelStudioProject(req.user._id, req.params.id);
    res.json({ project });
  })
);

router.get("/", asyncHandler(async (req, res) => {
  res.json({ projects: await listStudioProjects(req.user._id) });
}));

router.post(
  "/",
  projectRateLimit,
  [
    body("topic").isString().trim().isLength({ min: 2, max: 300 }),
    body("language").optional().isIn(["en", "hi", "hinglish"]),
    body("level").optional().isString().trim().isLength({ min: 1, max: 80 }),
    body("targetDurationMinutes").optional().isInt({ min: 1, max: 5 }).toInt(),
    body("aspectRatio").optional().isIn(["16:9", "9:16"]),
    body("voice").optional().isIn(["default", "alternate"]),
    body("subtitlesEnabled").optional().isBoolean().toBoolean(),
    body("backgroundMusicEnabled").optional().isBoolean().toBoolean(),
    body().custom((value) => allowedObjectFields(value, [
      "topic",
      "language",
      "level",
      "targetDurationMinutes",
      "aspectRatio",
      "voice",
      "subtitlesEnabled",
      "backgroundMusicEnabled"
    ], { minFields: 1 })),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    const project = await createStudioProject(req.user._id, req.body);
    res.status(202).json({ project });
  })
);

router.get(
  "/:id",
  [param("id").isMongoId(), validateRequest],
  asyncHandler(async (req, res) => {
    res.json({ project: await getStudioProject(req.user._id, req.params.id) });
  })
);

router.post(
  "/:id/approve",
  projectRateLimit,
  [
    param("id").isMongoId(),
    body().custom((value) => allowedObjectFields(value, ["confirmPaidGeneration"], { allowMissing: true })),
    body("confirmPaidGeneration").optional().isBoolean().toBoolean(),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    res.json({
      project: await approveStudioStoryboard(
        req.user._id,
        req.params.id,
        req.body.confirmPaidGeneration === true
      )
    });
  })
);

router.post(
  "/:id/retry",
  projectRateLimit,
  [
    param("id").isMongoId(),
    body().custom((value) => allowedObjectFields(value, ["confirmPaidGeneration"], { allowMissing: true })),
    body("confirmPaidGeneration").optional().isBoolean().toBoolean(),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    res.json({
      project: await retryStudioProject(
        req.user._id,
        req.params.id,
        req.body.confirmPaidGeneration === true
      )
    });
  })
);

router.get(
  "/:id/video",
  [param("id").isMongoId(), validateRequest],
  asyncHandler(async (req, res, next) => {
    const video = await getStudioVideo(req.user._id, req.params.id);
    res.set({
      "Cache-Control": "private, no-store",
      "Content-Disposition": 'inline; filename="edumitra-lesson.mp4"',
      "Content-Length": String(video.sizeBytes),
      "Content-Type": "video/mp4",
      "X-Content-Type-Options": "nosniff"
    });
    video.stream.on("error", (error) => (res.headersSent ? res.destroy(error) : next(error)));
    video.stream.pipe(res);
  })
);

router.delete(
  "/:id",
  [param("id").isMongoId(), validateRequest],
  asyncHandler(async (req, res) => {
    await deleteStudioProject(req.user._id, req.params.id);
    res.status(204).end();
  })
);

export default router;
