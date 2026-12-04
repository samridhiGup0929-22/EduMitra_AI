import { Router } from "express";
import { body } from "express-validator";
import { authenticateToken } from "../middleware/authMiddleware.js";
import { validateRequest } from "../middleware/errorHandler.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { allowedObjectFields } from "../validators/common.js";
import { getPreferences, updatePreferences } from "../services/preferencesService.js";

const router = Router();
router.use(authenticateToken);

const days = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

router.get("/", asyncHandler(async (req, res) => {
  const preferences = await getPreferences(req.user._id);
  res.json({ preferences });
}));

router.put(
  "/",
  [
    body().isObject().withMessage("Preferences must be a JSON object."),
    body().custom((value) => {
      return allowedObjectFields(value, ["appearance", "learning", "schedule", "notifications", "media", "privacy"], {
        minFields: 1
      });
    }),
    body("appearance").optional().isObject(),
    body("appearance").optional().custom((value) =>
      allowedObjectFields(value, ["theme", "accent", "fontSize", "density"], { minFields: 1 })
    ),
    body("appearance.theme").optional().isIn(["light", "dark", "system"]),
    body("appearance.accent").optional().isIn(["indigo", "blue", "teal", "rose"]),
    body("appearance.fontSize").optional().isIn(["small", "medium", "large"]),
    body("appearance.density").optional().isIn(["comfortable", "compact"]),
    body("learning").optional().isObject(),
    body("learning").optional().custom((value) =>
      allowedObjectFields(value, [
        "language", "level", "explanationStyle", "quizDifficulty", "dailyGoalMinutes", "preferredSubjects"
      ], { minFields: 1 })
    ),
    body("learning.language").optional().isIn(["en", "hi", "hinglish"]),
    body("learning.level").optional().isIn(["beginner", "intermediate", "advanced"]),
    body("learning.explanationStyle").optional().isIn(["simple", "detailed", "step-by-step", "example-based"]),
    body("learning.quizDifficulty").optional().isIn(["easy", "medium", "hard"]),
    body("learning.dailyGoalMinutes").optional().isInt({ min: 5, max: 720 }).toInt(),
    body("learning.preferredSubjects").optional().isArray({ max: 50 }),
    body("learning.preferredSubjects.*").optional().isString().trim().isLength({ min: 1, max: 120 }),
    body("schedule").optional().isObject(),
    body("schedule").optional().custom((value) =>
      allowedObjectFields(value, [
        "startTime", "endTime", "preferredDays", "studyDurationMinutes", "breakDurationMinutes", "examDate", "timezone"
      ], { minFields: 1 })
    ),
    body("schedule.startTime").optional().matches(/^([01]\d|2[0-3]):[0-5]\d$/),
    body("schedule.endTime").optional().matches(/^([01]\d|2[0-3]):[0-5]\d$/),
    body("schedule.preferredDays").optional().isArray({ max: 7 }),
    body("schedule.preferredDays.*").optional().isIn(days),
    body("schedule.studyDurationMinutes").optional().isInt({ min: 5, max: 240 }).toInt(),
    body("schedule.breakDurationMinutes").optional().isInt({ min: 1, max: 60 }).toInt(),
    body("schedule.examDate").optional({ nullable: true }).isISO8601(),
    body("schedule.timezone").optional().isString().trim().isLength({ min: 1, max: 100 }).custom((value) => {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: value });
        return true;
      } catch {
        throw new Error("Timezone must be a valid IANA timezone.");
      }
    }),
    body("notifications").optional().isObject(),
    body("notifications").optional().custom((value) =>
      allowedObjectFields(value, [
        "enabled", "upcomingSession", "missedSession", "dailyGoal", "dailySummary", "quiz",
        "reminderBeforeMinutes", "customReminders"
      ], { minFields: 1 })
    ),
    body("notifications.enabled").optional().isBoolean().toBoolean(),
    body("notifications.upcomingSession").optional().isBoolean().toBoolean(),
    body("notifications.missedSession").optional().isBoolean().toBoolean(),
    body("notifications.dailyGoal").optional().isBoolean().toBoolean(),
    body("notifications.dailySummary").optional().isBoolean().toBoolean(),
    body("notifications.quiz").optional().isBoolean().toBoolean(),
    body("notifications.reminderBeforeMinutes").optional().isInt({ min: 1, max: 1440 }).toInt(),
    body("notifications.customReminders").optional().isArray({ max: 5 }),
    body("notifications.customReminders").optional().custom((reminders) => {
      if (!Array.isArray(reminders)) return true;
      const ids = reminders.map((reminder) => reminder?.id);
      if (new Set(ids).size !== ids.length) {
        throw new Error("Custom reminder IDs must be unique.");
      }
      return true;
    }),
    body("notifications.customReminders.*").custom((reminder) =>
      allowedObjectFields(reminder, ["id", "label", "time", "days", "enabled"], { minFields: 5 })
    ),
    body("notifications.customReminders.*.id").isString().trim().matches(/^[\w-]{1,60}$/),
    body("notifications.customReminders.*.label").isString().trim().notEmpty().isLength({ max: 100 }),
    body("notifications.customReminders.*.time").matches(/^([01]\d|2[0-3]):[0-5]\d$/),
    body("notifications.customReminders.*.days").isArray({ min: 1, max: 7 }).custom((reminderDays) => {
      if (new Set(reminderDays).size !== reminderDays.length) {
        throw new Error("Custom reminder days must not contain duplicates.");
      }
      return true;
    }),
    body("notifications.customReminders.*.days.*").isIn(days),
    body("notifications.customReminders.*.enabled").isBoolean().toBoolean(),
    body("media").optional().isObject(),
    body("media").optional().custom((value) =>
      allowedObjectFields(value, [
        "downloadQuality", "downloadNetwork", "autoplayNextLecture", "forwardSkipSeconds",
        "backwardSkipSeconds", "playbackSpeed", "rememberPlaybackSpeed", "resumeLastPosition"
      ], { minFields: 1 })
    ),
    body("media.downloadQuality").optional().isIn(["low", "standard", "high"]),
    body("media.downloadNetwork").optional().isIn(["wifi", "mobile", "both"]),
    body("media.autoplayNextLecture").optional().isBoolean().toBoolean(),
    body("media.forwardSkipSeconds").optional().isInt().toInt().isIn([5, 10, 15, 30]),
    body("media.backwardSkipSeconds").optional().isInt().toInt().isIn([5, 10, 15, 30]),
    body("media.playbackSpeed").optional().isFloat().toFloat().isIn([0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]),
    body("media.rememberPlaybackSpeed").optional().isBoolean().toBoolean(),
    body("media.resumeLastPosition").optional().isBoolean().toBoolean(),
    body("privacy").optional().isObject(),
    body("privacy").optional().custom((value) =>
      allowedObjectFields(value, ["analyticsEnabled", "aiDataRetention"], { minFields: 1 })
    ),
    body("privacy.analyticsEnabled").optional().isBoolean().toBoolean(),
    body("privacy.aiDataRetention").optional().isBoolean().toBoolean(),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    const preferences = await updatePreferences(req.user._id, req.body);
    res.json({ preferences });
  })
);

export default router;
