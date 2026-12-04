import { Router } from "express";
import { body, param, query } from "express-validator";
import { authenticateToken } from "../middleware/authMiddleware.js";
import { ApiError, validateRequest } from "../middleware/errorHandler.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { allowedObjectFields } from "../validators/common.js";
import {
  completeStudySession,
  createStudySession,
  deleteStudySession,
  getStudySession,
  listStudySessions,
  updateStudySession
} from "../services/studySessionService.js";

const router = Router();
router.use(authenticateToken);

const sessionFields = [
  body("subject").isString().trim().notEmpty().isLength({ max: 120 }),
  body("topic").isString().trim().notEmpty().isLength({ max: 200 }),
  body("description").optional().isString().isLength({ max: 2000 }),
  body("startAt").isISO8601().withMessage("startAt must be an ISO 8601 date."),
  body("endAt").isISO8601().withMessage("endAt must be an ISO 8601 date."),
  body("breakDurationMinutes").optional().isInt({ min: 0, max: 120 }).toInt()
];

const allowedSessionKeys = ["subject", "topic", "description", "startAt", "endAt", "breakDurationMinutes"];

router.get(
  "/sessions",
  [
    query("from").optional().isISO8601(),
    query("to").optional().isISO8601(),
    query("subject").optional().isString().trim().isLength({ max: 120 }),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    const sessions = await listStudySessions(req.user._id, req.query);
    res.json({ sessions });
  })
);

router.get(
  "/sessions/:id",
  [param("id").isMongoId(), validateRequest],
  asyncHandler(async (req, res) => {
    const session = await getStudySession(req.user._id, req.params.id);
    res.json({ session });
  })
);

router.post(
  "/sessions",
  [
    ...sessionFields,
    body().custom((value) => {
      return allowedObjectFields(value, allowedSessionKeys, { minFields: 4 });
    }),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    const session = await createStudySession(req.user._id, req.body);
    res.status(201).json({ session });
  })
);

router.put(
  "/sessions/:id",
  [
    param("id").isMongoId(),
    body().isObject(),
    body().custom((value) => allowedObjectFields(value, allowedSessionKeys, { minFields: 1 })),
    body("subject").optional().isString().trim().notEmpty().isLength({ max: 120 }),
    body("topic").optional().isString().trim().notEmpty().isLength({ max: 200 }),
    body("description").optional().isString().isLength({ max: 2000 }),
    body("startAt").optional().isISO8601(),
    body("endAt").optional().isISO8601(),
    body("breakDurationMinutes").optional().isInt({ min: 0, max: 120 }).toInt(),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    const session = await updateStudySession(req.user._id, req.params.id, req.body);
    res.json({ session });
  })
);

router.patch(
  "/sessions/:id/complete",
  [
    param("id").isMongoId(),
    body().custom((value) => allowedObjectFields(value, ["completed"], { allowMissing: true })),
    body("completed").optional().isBoolean().toBoolean(),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    if (req.body?.completed === false) throw new ApiError(400, "Completed sessions cannot be reopened.");
    const session = await completeStudySession(req.user._id, req.params.id);
    res.json({ session });
  })
);

router.delete(
  "/sessions/:id",
  [param("id").isMongoId(), validateRequest],
  asyncHandler(async (req, res) => {
    await deleteStudySession(req.user._id, req.params.id);
    res.status(204).end();
  })
);

export default router;
