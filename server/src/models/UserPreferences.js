import mongoose from "mongoose";

const customReminderSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true, maxlength: 60 },
    label: { type: String, required: true, trim: true, maxlength: 100 },
    time: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    days: {
      type: [String],
      enum: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
      required: true,
      validate: (value) => value.length > 0
    },
    enabled: { type: Boolean, default: true }
  },
  { _id: false }
);

const userPreferencesSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true
    },
    appearance: {
      theme: { type: String, enum: ["light", "dark", "system"], default: "system" },
      accent: { type: String, enum: ["indigo", "blue", "teal", "rose"], default: "indigo" },
      fontSize: { type: String, enum: ["small", "medium", "large"], default: "medium" },
      density: { type: String, enum: ["comfortable", "compact"], default: "comfortable" }
    },
    learning: {
      language: { type: String, enum: ["en", "hi", "hinglish"], default: "en" },
      level: { type: String, enum: ["beginner", "intermediate", "advanced"], default: "beginner" },
      explanationStyle: {
        type: String,
        enum: ["simple", "detailed", "step-by-step", "example-based"],
        default: "step-by-step"
      },
      quizDifficulty: { type: String, enum: ["easy", "medium", "hard"], default: "medium" },
      dailyGoalMinutes: { type: Number, min: 5, max: 720, default: 60 },
      preferredSubjects: { type: [String], default: [] }
    },
    schedule: {
      startTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, default: "17:00" },
      endTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/, default: "20:00" },
      preferredDays: {
        type: [String],
        enum: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
        default: ["mon", "tue", "wed", "thu", "fri"]
      },
      studyDurationMinutes: { type: Number, min: 5, max: 240, default: 25 },
      breakDurationMinutes: { type: Number, min: 1, max: 60, default: 5 },
      examDate: { type: Date, default: null },
      timezone: {
        type: String,
        default: "UTC",
        maxlength: 100,
        validate: {
          validator(value) {
            try {
              new Intl.DateTimeFormat("en-US", { timeZone: value });
              return true;
            } catch {
              return false;
            }
          },
          message: "Timezone must be a valid IANA timezone."
        }
      }
    },
    notifications: {
      enabled: { type: Boolean, default: true },
      upcomingSession: { type: Boolean, default: true },
      missedSession: { type: Boolean, default: true },
      dailyGoal: { type: Boolean, default: true },
      dailySummary: { type: Boolean, default: false },
      quiz: { type: Boolean, default: true },
      reminderBeforeMinutes: { type: Number, min: 1, max: 1440, default: 15 },
      customReminders: {
        type: [customReminderSchema],
        default: [],
        validate: (value) => value.length <= 5
      }
    },
    media: {
      downloadQuality: { type: String, enum: ["low", "standard", "high"], default: "standard" },
      downloadNetwork: { type: String, enum: ["wifi", "mobile", "both"], default: "wifi" },
      autoplayNextLecture: { type: Boolean, default: false },
      forwardSkipSeconds: { type: Number, enum: [5, 10, 15, 30], default: 10 },
      backwardSkipSeconds: { type: Number, enum: [5, 10, 15, 30], default: 10 },
      playbackSpeed: { type: Number, enum: [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2], default: 1 },
      rememberPlaybackSpeed: { type: Boolean, default: true },
      resumeLastPosition: { type: Boolean, default: true }
    },
    privacy: {
      analyticsEnabled: { type: Boolean, default: true },
      aiDataRetention: { type: Boolean, default: true }
    }
  },
  { timestamps: true, optimisticConcurrency: true }
);

export default mongoose.model("UserPreferences", userPreferencesSchema);
