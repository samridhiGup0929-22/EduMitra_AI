import UserPreferences from "../models/UserPreferences.js";
import { ApiError } from "../middleware/errorHandler.js";

const allowedPreferences = {
  appearance: ["theme", "accent", "fontSize", "density"],
  learning: [
    "language",
    "level",
    "explanationStyle",
    "quizDifficulty",
    "dailyGoalMinutes",
    "preferredSubjects"
  ],
  schedule: [
    "startTime",
    "endTime",
    "preferredDays",
    "studyDurationMinutes",
    "breakDurationMinutes",
    "examDate",
    "timezone"
  ],
  notifications: [
    "enabled",
    "upcomingSession",
    "missedSession",
    "dailyGoal",
    "dailySummary",
    "quiz",
    "reminderBeforeMinutes",
    "customReminders"
  ],
  media: [
    "downloadQuality",
    "downloadNetwork",
    "autoplayNextLecture",
    "forwardSkipSeconds",
    "backwardSkipSeconds",
    "playbackSpeed",
    "rememberPlaybackSpeed",
    "resumeLastPosition"
  ],
  privacy: ["analyticsEnabled", "aiDataRetention"]
};

export async function getPreferences(userId) {
  let preferences = await UserPreferences.findOne({ userId });
  if (!preferences) {
    try {
      preferences = await UserPreferences.create({ userId });
    } catch (error) {
      if (error.code !== 11000) throw error;
      preferences = await UserPreferences.findOne({ userId });
    }
  }
  return preferences;
}

export async function updatePreferences(userId, input) {
  const existing = await getPreferences(userId);
  const startTime = input.schedule?.startTime ?? existing.schedule.startTime;
  const endTime = input.schedule?.endTime ?? existing.schedule.endTime;
  if (startTime >= endTime) {
    throw new ApiError(400, "Study schedule end time must be after its start time.");
  }

  const update = {};
  for (const [section, allowedKeys] of Object.entries(allowedPreferences)) {
    const sectionValues = input[section];
    if (!sectionValues || typeof sectionValues !== "object" || Array.isArray(sectionValues)) {
      continue;
    }

    for (const key of allowedKeys) {
      if (Object.hasOwn(sectionValues, key)) {
        update[`${section}.${key}`] = sectionValues[key];
      }
    }
  }

  if (Object.keys(update).length === 0) {
    return getPreferences(userId);
  }

  let preferences = await UserPreferences.findOneAndUpdate(
    { userId },
    { $set: update, $setOnInsert: { userId } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  );
  return preferences;
}
