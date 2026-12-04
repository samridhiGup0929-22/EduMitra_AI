import { Router } from "express";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { body, param } from "express-validator";
import { authenticateToken } from "../middleware/authMiddleware.js";
import { ApiError, validateRequest } from "../middleware/errorHandler.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { allowedObjectFields } from "../validators/common.js";
import {
  createVoiceTurn,
  createLiveVoiceToken,
  deleteVoiceConversation,
  getVoiceConversation,
  getVoiceReplyAudio,
  listVoiceConversations,
  signLiveResumeHandle,
  saveLiveVoiceTurn
} from "../services/voiceService.js";

const router = Router();
router.use(authenticateToken);

const maxUploadMb = Number(process.env.VOICE_MAX_UPLOAD_MB || 10);
if (!Number.isInteger(maxUploadMb) || maxUploadMb < 1 || maxUploadMb > 25) {
  throw new Error("VOICE_MAX_UPLOAD_MB must be an integer between 1 and 25.");
}
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxUploadMb * 1024 * 1024, files: 1 }
});
const turnRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 8,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user._id)
});
const liveRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 6,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user._id)
});
const liveResumeRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 24,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user._id)
});

router.get("/conversations", asyncHandler(async (req, res) => {
  res.json({ conversations: await listVoiceConversations(req.user._id) });
}));

router.post(
  "/live-token",
  liveRateLimit,
  [
    body("language").isIn(["en", "hi", "hinglish"]),
    body("resumeToken").optional().isString().isLength({ max: 6000 }),
    body().custom((value) => allowedObjectFields(value, ["language", "resumeToken"], { minFields: 1 })),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    res.json(await createLiveVoiceToken(req.user._id, {
      language: req.body.language,
      resumeToken: req.body.resumeToken
    }));
  })
);

router.post(
  "/live-resumption",
  liveResumeRateLimit,
  [
    body("handle").isString().trim().isLength({ min: 1, max: 4096 }),
    body().custom((value) => allowedObjectFields(value, ["handle"], { minFields: 1 })),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    res.json({ resumeToken: signLiveResumeHandle(req.user._id, req.body.handle) });
  })
);

router.post(
  "/live-turns",
  liveRateLimit,
  [
    body("language").isIn(["en", "hi", "hinglish"]),
    body("conversationId").optional({ values: "falsy" }).isMongoId(),
    body("transcript").isString().trim().isLength({ min: 1, max: 5000 }),
    body("reply").isString().trim().isLength({ min: 1, max: 5000 }),
    body().custom((value) => allowedObjectFields(value, [
      "language",
      "conversationId",
      "transcript",
      "reply"
    ], { minFields: 3 })),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    res.status(201).json(await saveLiveVoiceTurn(req.user._id, {
      language: req.body.language,
      conversationId: req.body.conversationId || undefined,
      transcript: req.body.transcript,
      reply: req.body.reply
    }));
  })
);

router.get(
  "/conversations/:id",
  [param("id").isMongoId(), validateRequest],
  asyncHandler(async (req, res) => {
    res.json({ conversation: await getVoiceConversation(req.user._id, req.params.id) });
  })
);

router.post(
  "/turns",
  turnRateLimit,
  upload.single("file"),
  [
    body("language").isIn(["en", "hi", "hinglish"]),
    body("conversationId").optional({ values: "falsy" }).isMongoId(),
    body("context").optional().isString().isLength({ max: 8000 }),
    body().custom((value) => allowedObjectFields(value, [
      "language",
      "conversationId",
      "context"
    ], { minFields: 1 })),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    if (!req.file) throw new ApiError(400, "Record a voice question before sending.");
    const result = await createVoiceTurn(req.user._id, {
      file: req.file,
      language: req.body.language,
      conversationId: req.body.conversationId || undefined,
      context: req.body.context || ""
    });
    res.status(201).json(result);
  })
);

router.get(
  "/conversations/:conversationId/messages/:messageId/audio",
  [
    param("conversationId").isMongoId(),
    param("messageId").isMongoId(),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    const audio = await getVoiceReplyAudio(
      req.user._id,
      req.params.conversationId,
      req.params.messageId
    );
    res.set({
      "Cache-Control": "private, no-store",
      "Content-Type": audio.contentType,
      "X-Content-Type-Options": "nosniff"
    });
    res.send(audio.body);
  })
);

router.delete(
  "/conversations/:id",
  [param("id").isMongoId(), validateRequest],
  asyncHandler(async (req, res) => {
    await deleteVoiceConversation(req.user._id, req.params.id);
    res.status(204).end();
  })
);

export default router;
