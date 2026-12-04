import { Router } from "express";
import { body, param, query } from "express-validator";
import { authenticateToken } from "../middleware/authMiddleware.js";
import { ApiError, validateRequest } from "../middleware/errorHandler.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { allowedObjectFields } from "../validators/common.js";
import { getPreferences } from "../services/preferencesService.js";
import {
  getQuiz,
  getQuizHistory,
  getWeakTopics,
  listQuizzes,
  submitQuiz
} from "../services/quizService.js";

const router = Router();
router.use(authenticateToken);

router.get("/", [query("limit").optional().isInt({ min: 1, max: 100 }).toInt(), validateRequest],
  asyncHandler(async (req, res) => res.json({ quizzes: await listQuizzes(req.user._id, req.query.limit) }))
);

router.get("/history", [query("limit").optional().isInt({ min: 1, max: 200 }).toInt(), validateRequest],
  asyncHandler(async (req, res) => res.json({ attempts: await getQuizHistory(req.user._id, req.query.limit) }))
);

router.get("/weak-topics", asyncHandler(async (req, res) => {
  const preferences = await getPreferences(req.user._id);
  if (!preferences.privacy.analyticsEnabled) {
    throw new ApiError(403, "Topic analytics are disabled in your privacy settings.");
  }
  res.json({ topics: await getWeakTopics(req.user._id) });
}));

router.get("/:id", [param("id").isMongoId(), validateRequest],
  asyncHandler(async (req, res) => res.json({ quiz: await getQuiz(req.user._id, req.params.id) }))
);

router.post(
  "/:id/submit",
  [
    param("id").isMongoId(),
    body("answers").isArray({ min: 1, max: 20 }),
    body("answers.*.questionId").isMongoId(),
    body("answers.*.answerIndex").isInt({ min: 0, max: 5 }).toInt(),
    body().custom((value) => allowedObjectFields(value, ["answers"], { minFields: 1 })),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    const result = await submitQuiz(req.user._id, req.params.id, req.body.answers);
    res.json(result);
  })
);

router.delete("/:id", [param("id").isMongoId(), validateRequest], asyncHandler(async (req, res) => {
  const { default: Quiz } = await import("../models/Quiz.js");
  const quiz = await Quiz.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
  if (!quiz) throw new ApiError(404, "Quiz not found.");
  res.status(204).end();
}));

export default router;
