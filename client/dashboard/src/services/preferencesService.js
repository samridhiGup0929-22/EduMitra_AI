import { apiRequest } from "./apiClient.js";

export const DEFAULT_PREFERENCES = {
  appearance: { theme: "system", accent: "indigo", fontSize: "medium", density: "comfortable" },
  learning: {
    language: "en",
    level: "beginner",
    explanationStyle: "step-by-step",
    quizDifficulty: "medium",
    dailyGoalMinutes: 60,
    preferredSubjects: []
  },
  schedule: {
    startTime: "17:00",
    endTime: "20:00",
    preferredDays: ["mon", "tue", "wed", "thu", "fri"],
    studyDurationMinutes: 25,
    breakDurationMinutes: 5,
    examDate: null,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
  },
  notifications: {
    enabled: true,
    upcomingSession: true,
    missedSession: true,
    dailyGoal: true,
    dailySummary: false,
    quiz: true,
    reminderBeforeMinutes: 15,
    customReminders: []
  },
  media: {
    downloadQuality: "standard",
    downloadNetwork: "wifi",
    autoplayNextLecture: false,
    forwardSkipSeconds: 10,
    backwardSkipSeconds: 10,
    playbackSpeed: 1,
    rememberPlaybackSpeed: true,
    resumeLastPosition: true
  },
  privacy: { analyticsEnabled: true, aiDataRetention: true }
};

const STORAGE_KEY = "edumitra.preferences.v1";

function mergePreferences(saved) {
  return {
    ...DEFAULT_PREFERENCES,
    ...saved,
    appearance: { ...DEFAULT_PREFERENCES.appearance, ...saved?.appearance },
    learning: { ...DEFAULT_PREFERENCES.learning, ...saved?.learning },
    schedule: { ...DEFAULT_PREFERENCES.schedule, ...saved?.schedule },
    notifications: { ...DEFAULT_PREFERENCES.notifications, ...saved?.notifications },
    media: { ...DEFAULT_PREFERENCES.media, ...saved?.media },
    privacy: { ...DEFAULT_PREFERENCES.privacy, ...saved?.privacy }
  };
}

export function getLocalPreferences() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved ? mergePreferences(JSON.parse(saved)) : DEFAULT_PREFERENCES;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function saveLocalPreferences(preferences) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
}

export async function fetchPreferences() {
  const { preferences } = await apiRequest("/preferences");
  return mergePreferences(preferences);
}

export async function persistPreferences(patch) {
  const { preferences } = await apiRequest("/preferences", { method: "PUT", body: patch });
  return mergePreferences(preferences);
}
