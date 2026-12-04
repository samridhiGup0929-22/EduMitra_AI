import { Router } from "express";
import rateLimit from "express-rate-limit";
import { body, param } from "express-validator";
import { authenticateToken } from "../middleware/authMiddleware.js";
import { ApiError, validateRequest } from "../middleware/errorHandler.js";
import UploadedDocument from "../models/UploadedDocument.js";
import {
  deleteConversation,
  evaluateStudentAnswer,
  explainForStudent,
  generateAndSaveNotes,
  generateAndSaveQuiz,
  getConversation,
  listConversations
} from "../services/aiLearningService.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { allowedObjectFields } from "../validators/common.js";

const router = Router();
router.use(authenticateToken);
router.use(rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false }));

router.post(
  "/tutor/explain",
  [
    body("topic").optional().isString().trim().isLength({ min: 1, max: 300 }),
    body("conversationId").optional().isMongoId(),
    body("question").optional().isString().trim().isLength({ min: 1, max: 5000 }),
    body("action").optional().isIn(["explain", "follow-up", "simplify", "examples"]),
    body("language").optional().isIn(["en", "hi", "hinglish"]),
    body("level").optional().isString().trim().isLength({ min: 1, max: 80 }),
    body("explanationStyle").optional().isIn(["simple", "short", "detailed", "step-by-step", "example-based"]),
    body("followUpCount").optional().isInt({ min: 0, max: 10 }).toInt(),
    body("context").optional().isString().isLength({ max: 10_000 }),
    body("documentId").optional().isMongoId(),
    body().custom((value) => {
      allowedObjectFields(value, [
        "topic", "conversationId", "question", "action", "language", "level", "explanationStyle",
        "followUpCount", "documentId", "context"
      ]);
      if (!value.topic && !value.conversationId && !value.documentId) {
        throw new Error("Provide a topic, conversationId, or documentId.");
      }
      if (value.action === "follow-up" && !value.question) {
        throw new Error("A follow-up question is required for follow-up requests.");
      }
      return true;
    }),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    let input = { ...req.body };
    if (input.documentId) {
      const document = await UploadedDocument.findOne({ _id: input.documentId, userId: req.user._id });
      if (!document) throw new ApiError(404, "Document not found.");
      input.topic ||= `Questions about ${document.fileName}`;
      input.context = `Answer from this uploaded document only. If the answer is not present, say so.\n${document.extractedText.slice(0, 50_000)}`;
    }

    const result = await explainForStudent(req.user._id, input);
    res.json(result);
  })
);

router.get("/tutor/conversations", asyncHandler(async (req, res) => {
  res.json({ conversations: await listConversations(req.user._id) });
}));

router.get(
  "/tutor/conversations/:id",
  [param("id").isMongoId(), validateRequest],
  asyncHandler(async (req, res) => {
    res.json({ conversation: await getConversation(req.user._id, req.params.id) });
  })
);

router.delete(
  "/tutor/conversations/:id",
  [param("id").isMongoId(), validateRequest],
  asyncHandler(async (req, res) => {
    await deleteConversation(req.user._id, req.params.id);
    res.status(204).end();
  })
);

router.post(
  "/notes/generate",
  [
    body("topic").optional().isString().trim().isLength({ min: 1, max: 300 }),
    body("sourceText").optional().isString().isLength({ min: 1, max: 100_000 }),
    body("subject").optional().isString().trim().isLength({ max: 120 }),
    body("documentId").optional().isMongoId(),
    body("context").optional().isString().isLength({ max: 10_000 }),
    body("language").optional().isIn(["en", "hi", "hinglish"]),
    body("save").optional().isBoolean().toBoolean(),
    body().custom((value) => {
      allowedObjectFields(value, ["topic", "sourceText", "subject", "documentId", "language", "save"], {
        minFields: 1
      });
      if (!value.topic && !value.sourceText && !value.documentId) {
        throw new Error("Provide topic, sourceText, or documentId.");
      }
      return true;
    }),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    let input = { ...req.body };
    if (input.documentId) {
      const document = await UploadedDocument.findOne({ _id: input.documentId, userId: req.user._id });
      if (!document) throw new ApiError(404, "Document not found.");
      input.topic ||= document.fileName;
      input.sourceText ||= document.extractedText;
    }
    const result = await generateAndSaveNotes(req.user._id, input);
    res.status(result.note ? 201 : 200).json(result);
  })
);

router.post(
  "/quizzes/generate",
  [
    body("topic").optional().isString().trim().isLength({ min: 1, max: 300 }),
    body("sourceText").optional().isString().isLength({ min: 1, max: 100_000 }),
    body("subject").optional().isString().trim().isLength({ max: 120 }),
    body("documentId").optional().isMongoId(),
    body("title").optional().isString().trim().isLength({ max: 200 }),
    body("language").optional().isIn(["en", "hi", "hinglish"]),
    body("difficulty").optional().isIn(["easy", "medium", "hard"]),
    body("questionCount").optional().isInt({ min: 1, max: 20 }).toInt(),
    body().custom((value) => {
      allowedObjectFields(value, [
        "topic", "sourceText", "subject", "documentId", "title", "language", "difficulty", "questionCount"
      ], { minFields: 1 });
      if (!value.topic && !value.sourceText && !value.documentId) {
        throw new Error("Provide topic, sourceText, or documentId.");
      }
      return true;
    }),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    const input = { ...req.body };
    if (input.documentId && !input.sourceText) {
      const document = await UploadedDocument.findOne({ _id: input.documentId, userId: req.user._id });
      if (!document) throw new ApiError(404, "Document not found.");
      input.topic ||= document.fileName;
      input.sourceText = document.extractedText;
    }
    const quiz = await generateAndSaveQuiz(req.user._id, input);
    res.status(201).json({ quiz });
  })
);

router.post(
  "/evaluations/answer",
  [
    body("question").isString().trim().notEmpty().isLength({ max: 5000 }),
    body("expectedAnswer").isString().trim().notEmpty().isLength({ max: 10_000 }),
    body("studentAnswer").isString().trim().notEmpty().isLength({ max: 10_000 }),
    body("rubric").optional().isString().isLength({ max: 10_000 }),
    body("topic").optional().isString().trim().isLength({ max: 300 }),
    body("language").optional().isIn(["en", "hi", "hinglish"]),
    body().custom((value) => allowedObjectFields(value, [
      "question", "expectedAnswer", "studentAnswer", "rubric", "topic", "language"
    ], { minFields: 3 })),
    validateRequest
  ],
  asyncHandler(async (req, res) => res.json(await evaluateStudentAnswer(req.user._id, req.body)))
);

export default router;
