import { DateTime } from "luxon";
import QuizAttempt from "../models/QuizAttempt.js";
import StudySession from "../models/StudySession.js";
import TimerSession from "../models/TimerSession.js";
import { getStrongTopics, getWeakTopics } from "./quizService.js";
import { getPreferences } from "./preferencesService.js";

function localDate(date, timezone) {
  return DateTime.fromJSDate(date, { zone: timezone }).toISODate();
}

function activityDates(sessions, timezone) {
  return new Set(sessions.map((session) => localDate(session.completedAt, timezone)));
}

function calculateStreak(activeDates, today) {
  let date = activeDates.has(today) ? DateTime.fromISO(today) : DateTime.fromISO(today).minus({ days: 1 });
  let days = 0;
  while (activeDates.has(date.toISODate())) {
    days += 1;
    date = date.minus({ days: 1 });
  }
  return days;
}

function buildDailySeries(start, days, timezone) {
  return Array.from({ length: days }, (_, index) => {
    const date = start.plus({ days: index });
    return {
      date: date.toISODate(),
      label: date.toFormat("ccc"),
      studyMinutes: 0,
      quizAttempts: 0,
      averageQuizScore: null
    };
  });
}

function fillStudySeries(series, sessions, timezone) {
  const byDate = new Map(series.map((day) => [day.date, day]));
  for (const session of sessions) {
    const day = byDate.get(localDate(session.completedAt, timezone));
    if (day) day.studyMinutes += session.durationSeconds / 60;
  }
}

function fillQuizSeries(series, attempts, timezone) {
  const byDate = new Map(series.map((day) => [day.date, day]));
  const scores = new Map();
  for (const attempt of attempts) {
    const day = byDate.get(localDate(attempt.completedAt, timezone));
    if (!day) continue;
    day.quizAttempts += 1;
    const values = scores.get(day.date) || [];
    values.push(attempt.score);
    scores.set(day.date, values);
  }
  for (const [date, values] of scores) {
    byDate.get(date).averageQuizScore = Math.round(values.reduce((sum, score) => sum + score, 0) / values.length);
  }
}

function buildSubjectTotals(sessions) {
  const totals = new Map();
  for (const session of sessions) {
    const subject = session.subject || "Unspecified";
    totals.set(subject, (totals.get(subject) || 0) + session.durationSeconds);
  }
  return [...totals.entries()]
    .map(([subject, seconds]) => ({ subject, studyMinutes: Math.round(seconds / 60) }))
    .sort((left, right) => right.studyMinutes - left.studyMinutes);
}

export async function getDashboardSummary(userId) {
  const preferences = await getPreferences(userId);
  const timezone = preferences.schedule.timezone || "UTC";
  const now = DateTime.now().setZone(timezone);
  const dayStart = now.startOf("day").toJSDate();
  const weekStart = now.startOf("day").minus({ days: 6 }).toJSDate();
  const todayKey = now.toISODate();
  const analyticsEnabled = preferences.privacy.analyticsEnabled;

  if (!analyticsEnabled) {
    const [todaySessions, upcomingSessions] = await Promise.all([
      TimerSession.find({ userId, completedAt: { $gte: dayStart } }).select("durationSeconds"),
      StudySession.find({ userId, status: "scheduled", startAt: { $gte: new Date() } })
        .sort({ startAt: 1 })
        .limit(5)
    ]);
    const targetMinutes = preferences.learning.dailyGoalMinutes;
    const completedMinutes = Math.floor(todaySessions.reduce((total, session) => total + session.durationSeconds, 0) / 60);
    return {
      generatedAt: new Date(),
      analyticsEnabled: false,
      goal: {
        targetMinutes,
        completedMinutes,
        progressPercent: targetMinutes ? Math.min(100, Math.round((completedMinutes / targetMinutes) * 100)) : 0,
        source: "completed Pomodoro study intervals"
      },
      streak: { days: null, hasActivityThisWeek: false },
      weeklyStudy: [],
      quizSummary: { attempts: null, recentAverageScore: null },
      recentActivity: [],
      upcomingSessions,
      weakTopics: [],
      strongTopics: []
    };
  }

  const [todaySessions, weekSessions, upcomingSessions, recentAttempts, attemptCount, recentTimerSessions, weakTopics, strongTopics] =
    await Promise.all([
      TimerSession.find({ userId, completedAt: { $gte: dayStart } }).select("durationSeconds completedAt"),
      TimerSession.find({ userId, completedAt: { $gte: weekStart } }).select("durationSeconds completedAt"),
      StudySession.find({ userId, status: "scheduled", startAt: { $gte: new Date() } })
        .sort({ startAt: 1 })
        .limit(5),
      QuizAttempt.find({ userId }).populate({ path: "quizId", select: "title subject topic" })
        .sort({ completedAt: -1 }).limit(5),
      QuizAttempt.countDocuments({ userId }),
      TimerSession.find({ userId }).sort({ completedAt: -1 }).limit(5),
      getWeakTopics(userId),
      getStrongTopics(userId)
    ]);

  const dayStartLocal = now.startOf("day");
  const weeklySeries = buildDailySeries(dayStartLocal.minus({ days: 6 }), 7, timezone);
  fillStudySeries(weeklySeries, weekSessions, timezone);
  const completedMinutes = Math.floor(todaySessions.reduce((total, session) => total + session.durationSeconds, 0) / 60);
  const targetMinutes = preferences.learning.dailyGoalMinutes;
  const active = activityDates(weekSessions, timezone);
  const streakSessions = await TimerSession.find({
    userId,
    completedAt: { $gte: now.startOf("day").minus({ days: 365 }).toJSDate() }
  }).select("completedAt");
  const streakDays = calculateStreak(activityDates(streakSessions, timezone), todayKey);
  const quizAverage = recentAttempts.length
    ? Math.round(recentAttempts.reduce((sum, attempt) => sum + attempt.score, 0) / recentAttempts.length)
    : null;

  const activity = [
    ...recentTimerSessions.map((session) => ({
      id: `study-${session.id}`,
      type: "study",
      title: session.topic || session.subject || "Study session",
      subject: session.subject,
      durationMinutes: Math.round(session.durationSeconds / 60),
      occurredAt: session.completedAt
    })),
    ...recentAttempts.map((attempt) => ({
      id: `quiz-${attempt.id}`,
      type: "quiz",
      title: attempt.quizId?.title || "Quiz completed",
      subject: attempt.quizId?.subject || "",
      score: attempt.score,
      occurredAt: attempt.completedAt
    }))
  ].sort((left, right) => new Date(right.occurredAt) - new Date(left.occurredAt)).slice(0, 8);

  return {
    generatedAt: new Date(),
    analyticsEnabled: true,
    goal: {
      targetMinutes,
      completedMinutes,
      progressPercent: targetMinutes ? Math.min(100, Math.round((completedMinutes / targetMinutes) * 100)) : 0,
      source: "completed Pomodoro study intervals"
    },
    streak: { days: streakDays, hasActivityThisWeek: active.size > 0 },
    weeklyStudy: weeklySeries,
    quizSummary: { attempts: attemptCount, recentAverageScore: quizAverage },
    recentActivity: activity,
    upcomingSessions,
    weakTopics,
    strongTopics
  };
}

export async function getAnalyticsSummary(userId, days = 30) {
  const preferences = await getPreferences(userId);
  const timezone = preferences.schedule.timezone || "UTC";
  const end = DateTime.now().setZone(timezone).endOf("day");
  const start = end.startOf("day").minus({ days: days - 1 });
  const range = { $gte: start.toJSDate(), $lte: end.toJSDate() };

  const [sessions, attempts, totalAttempts] = await Promise.all([
    TimerSession.find({ userId, completedAt: range }).sort({ completedAt: 1 }),
    QuizAttempt.find({ userId, completedAt: range }).sort({ completedAt: 1 }),
    QuizAttempt.countDocuments({ userId })
  ]);
  const series = buildDailySeries(start, days, timezone);
  fillStudySeries(series, sessions, timezone);
  fillQuizSeries(series, attempts, timezone);

  const scores = attempts.map((attempt) => attempt.score);
  const totalSeconds = sessions.reduce((sum, session) => sum + session.durationSeconds, 0);
  const activeDayKeys = activityDates(sessions, timezone);

  return {
    range: { from: start.toISODate(), to: end.toISODate(), timezone },
    summary: {
      studyMinutes: Math.round(totalSeconds / 60),
      completedStudyIntervals: sessions.length,
      quizAttempts: attempts.length,
      allTimeQuizAttempts: totalAttempts,
      averageQuizScore: scores.length
        ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length)
        : null,
      activeStudyDays: activeDayKeys.size,
      streakDays: calculateStreak(
        activityDates(
          await TimerSession.find({
            userId,
            completedAt: { $gte: end.startOf("day").minus({ days: 365 }).toJSDate() }
          }).select("completedAt"),
          timezone
        ),
        end.toISODate()
      )
    },
    daily: series.map((day) => ({ ...day, studyMinutes: Math.round(day.studyMinutes) })),
    subjects: buildSubjectTotals(sessions),
    weakTopics: await getWeakTopics(userId),
    strongTopics: await getStrongTopics(userId)
  };
}
