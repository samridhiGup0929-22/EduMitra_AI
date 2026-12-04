import StudySession from "../models/StudySession.js";
import { ApiError } from "../middleware/errorHandler.js";

function parseSessionTimes(input) {
  const startAt = new Date(input.startAt);
  const endAt = new Date(input.endAt);
  if (!Number.isFinite(startAt.getTime()) || !Number.isFinite(endAt.getTime()) || endAt <= startAt) {
    throw new ApiError(400, "Session end time must be after its start time.");
  }

  const durationMinutes = Math.ceil((endAt.getTime() - startAt.getTime()) / 60_000);
  if (durationMinutes > 24 * 60) {
    throw new ApiError(400, "A study session cannot exceed 24 hours.");
  }
  return { startAt, endAt, durationMinutes };
}

async function assertNoOverlap(userId, startAt, endAt, excludedId) {
  const filter = {
    userId,
    status: "scheduled",
    startAt: { $lt: endAt },
    endAt: { $gt: startAt }
  };
  if (excludedId) filter._id = { $ne: excludedId };
  const overlapping = await StudySession.exists(filter);
  if (overlapping) {
    throw new ApiError(409, "This time overlaps another scheduled study session.");
  }
}

export async function listStudySessions(userId, { from, to, subject } = {}) {
  const filter = { userId };
  if (from || to) {
    filter.startAt = {};
    if (from) filter.startAt.$gte = new Date(from);
    if (to) filter.startAt.$lte = new Date(to);
  }
  if (subject) filter.subject = subject;
  return StudySession.find(filter).sort({ startAt: 1 });
}

export async function getStudySession(userId, id) {
  const session = await StudySession.findOne({ _id: id, userId });
  if (!session) throw new ApiError(404, "Study session not found.");
  return session;
}

export async function createStudySession(userId, input) {
  const times = parseSessionTimes(input);
  await assertNoOverlap(userId, times.startAt, times.endAt);
  return StudySession.create({
    userId,
    ...input,
    ...times,
    status: "scheduled",
    completedAt: null
  });
}

export async function updateStudySession(userId, id, input) {
  const existing = await StudySession.findOne({ _id: id, userId });
  if (!existing) throw new ApiError(404, "Study session not found.");
  if (existing.status === "completed") {
    throw new ApiError(409, "Completed study sessions cannot be edited.");
  }

  const merged = { ...existing.toObject(), ...input };
  const times = parseSessionTimes(merged);
  await assertNoOverlap(userId, times.startAt, times.endAt, id);
  Object.assign(existing, input, times);
  await existing.save();
  return existing;
}

export async function completeStudySession(userId, id) {
  const session = await StudySession.findOne({ _id: id, userId });
  if (!session) throw new ApiError(404, "Study session not found.");
  if (session.status === "cancelled") {
    throw new ApiError(409, "Cancelled study sessions cannot be completed.");
  }

  session.status = "completed";
  session.completedAt = new Date();
  await session.save();
  return session;
}

export async function deleteStudySession(userId, id) {
  const session = await StudySession.findOneAndDelete({ _id: id, userId });
  if (!session) throw new ApiError(404, "Study session not found.");
  return session;
}
