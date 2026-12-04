import { DateTime } from "luxon";
import Notification from "../models/Notification.js";
import StudySession from "../models/StudySession.js";
import TimerSession from "../models/TimerSession.js";
import QuizAttempt from "../models/QuizAttempt.js";
import { getPreferences } from "./preferencesService.js";

async function createOnce(notification) {
  try {
    await Notification.updateOne(
      { userId: notification.userId, dedupeKey: notification.dedupeKey },
      { $setOnInsert: notification },
      { upsert: true }
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
}

export async function refreshSmartReminders(userId, now = new Date()) {
  const preferences = await getPreferences(userId);
  const { notifications, schedule, learning } = preferences;
  if (!notifications.enabled) return;

  const timezone = schedule.timezone || "UTC";
  const localNow = DateTime.fromJSDate(now, { zone: timezone });
  const weekday = ["", "mon", "tue", "wed", "thu", "fri", "sat", "sun"][localNow.weekday];
  if (notifications.customReminders?.length) {
    const currentMinutes = localNow.hour * 60 + localNow.minute;
    for (const reminder of notifications.customReminders) {
      const [hour, minute] = reminder.time.split(":").map(Number);
      if (
        reminder.enabled &&
        reminder.days.includes(weekday) &&
        currentMinutes >= hour * 60 + minute
      ) {
        await createOnce({
          userId,
          type: "custom_learning",
          title: reminder.label,
          message: "Your scheduled learning reminder is due.",
          link: "/planner",
          dedupeKey: `custom-learning:${reminder.id}:${localNow.toISODate()}`
        });
      }
    }
  }

  const reminderWindow = new Date(now.getTime() + notifications.reminderBeforeMinutes * 60_000);
  if (notifications.upcomingSession) {
    const upcoming = await StudySession.find({
      userId,
      status: "scheduled",
      startAt: { $gte: now, $lte: reminderWindow }
    }).limit(50);

    for (const session of upcoming) {
      await createOnce({
        userId,
        type: "upcoming_session",
        title: "Study session coming up",
        message: `${session.subject}: ${session.topic}`,
        link: "/planner",
        dedupeKey: `upcoming:${session.id}`
      });
    }
  }

  if (notifications.missedSession) {
    const missed = await StudySession.find({
      userId,
      status: "scheduled",
      endAt: { $lt: now }
    }).limit(50);

    for (const session of missed) {
      await createOnce({
        userId,
        type: "missed_session",
        title: "A study session was missed",
        message: `${session.subject}: ${session.topic}`,
        link: "/planner",
        dedupeKey: `missed:${session.id}`
      });
    }
  }

  if (notifications.dailyGoal || notifications.dailySummary) {
    const [endHour, endMinute] = schedule.endTime.split(":").map(Number);
    if (localNow.hour * 60 + localNow.minute >= endHour * 60 + endMinute) {
      const start = localNow.startOf("day").toJSDate();
      const end = localNow.endOf("day").toJSDate();
      const result = await TimerSession.aggregate([
        { $match: { userId: preferences.userId, completedAt: { $gte: start, $lte: end } } },
        { $group: { _id: null, seconds: { $sum: "$durationSeconds" } } }
      ]);
      const completedMinutes = Math.floor((result[0]?.seconds || 0) / 60);
      if (notifications.dailyGoal && completedMinutes < learning.dailyGoalMinutes) {
        await createOnce({
          userId,
          type: "daily_goal",
          title: "Daily learning goal",
          message: `You studied ${completedMinutes} of ${learning.dailyGoalMinutes} minutes today.`,
          link: "/dashboard",
          dedupeKey: `daily-goal:${localNow.toISODate()}`
        });
      }
      if (notifications.dailySummary) {
        const quizAttempts = await QuizAttempt.countDocuments({
          userId: preferences.userId,
          completedAt: { $gte: start, $lte: end }
        });
        await createOnce({
          userId,
          type: "daily_summary",
          title: "Your daily learning summary",
          message: `You studied ${completedMinutes} minutes and completed ${quizAttempts} ${quizAttempts === 1 ? "quiz" : "quizzes"} today.`,
          link: "/analytics",
          dedupeKey: `daily-summary:${localNow.toISODate()}`
        });
      }
    }
  }
}

export async function createNotification(notification) {
  const preferences = await getPreferences(notification.userId);
  if (!preferences.notifications.enabled) return null;
  if (notification.type === "quiz_result" && !preferences.notifications.quiz) return null;
  return Notification.create(notification);
}

export async function listNotifications(userId, { unreadOnly = false, limit = 50 } = {}) {
  await refreshSmartReminders(userId);
  const filter = { userId, dismissedAt: null };
  if (unreadOnly) filter.readAt = null;
  return Notification.find(filter).sort({ createdAt: -1 }).limit(limit);
}

export async function countUnreadNotifications(userId) {
  await refreshSmartReminders(userId);
  return Notification.countDocuments({ userId, dismissedAt: null, readAt: null });
}

export async function markNotificationRead(userId, id) {
  const notification = await Notification.findOneAndUpdate(
    { _id: id, userId, dismissedAt: null },
    { $set: { readAt: new Date() } },
    { new: true }
  );
  return notification;
}

export async function markAllNotificationsRead(userId) {
  const result = await Notification.updateMany(
    { userId, dismissedAt: null, readAt: null },
    { $set: { readAt: new Date() } }
  );
  return result.modifiedCount;
}

export async function deleteNotification(userId, id) {
  return Notification.findOneAndUpdate(
    { _id: id, userId, dismissedAt: null },
    { $set: { dismissedAt: new Date(), readAt: new Date() } },
    { new: true }
  );
}
