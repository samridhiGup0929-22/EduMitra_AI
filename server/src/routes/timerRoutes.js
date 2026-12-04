import { Router } from "express";
import { body, query } from "express-validator";
import { authenticateToken } from "../middleware/authMiddleware.js";
import { validateRequest } from "../middleware/errorHandler.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { allowedObjectFields } from "../validators/common.js";
import {
  completeTimerPhase,
  getTimerState,
  listTimerHistory,
  pauseTimer,
  resetTimer,
  resumeTimer,
  startTimer
} from "../services/timerService.js";

const router = Router();
router.use(authenticateToken);

const optionalTimerSettings = [
  body("studyDurationMinutes").optional().isInt({ min: 1, max: 240 }).toInt(),
  body("breakDurationMinutes").optional().isInt({ min: 1, max: 60 }).toInt(),
  body("subject").optional().isString().trim().isLength({ max: 120 }),
  body("topic").optional().isString().trim().isLength({ max: 200 }),
  body().custom((value) => allowedObjectFields(value, [
    "studyDurationMinutes", "breakDurationMinutes", "subject", "topic"
  ], { allowMissing: true }))
];
const requireEmptyBody = body().custom((value) =>
  allowedObjectFields(value, [], { allowMissing: true })
);

router.get("/state", asyncHandler(async (req, res) => {
  res.json({ state: await getTimerState(req.user._id) });
}));

router.post(
  "/start",
  [...optionalTimerSettings, validateRequest],
  asyncHandler(async (req, res) => {
    res.json({ state: await startTimer(req.user._id, req.body) });
  })
);

router.post("/pause", [requireEmptyBody, validateRequest], asyncHandler(async (req, res) => {
  res.json({ state: await pauseTimer(req.user._id) });
}));

router.post("/resume", [requireEmptyBody, validateRequest], asyncHandler(async (req, res) => {
  res.json({ state: await resumeTimer(req.user._id) });
}));

router.post("/complete", [requireEmptyBody, validateRequest], asyncHandler(async (req, res) => {
  res.json({ state: await completeTimerPhase(req.user._id) });
}));

router.post(
  "/reset",
  [...optionalTimerSettings, validateRequest],
  asyncHandler(async (req, res) => {
    res.json({ state: await resetTimer(req.user._id, req.body) });
  })
);

router.get(
  "/history",
  [
    query("from").optional().isISO8601(),
    query("to").optional().isISO8601(),
    query("limit").optional().isInt({ min: 1, max: 500 }).toInt(),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    const sessions = await listTimerHistory(req.user._id, req.query);
    res.json({ sessions });
  })
);

export default router;
