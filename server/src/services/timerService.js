import { randomUUID } from "node:crypto";
import TimerSession from "../models/TimerSession.js";
import TimerState from "../models/TimerState.js";
import { ApiError } from "../middleware/errorHandler.js";
import { createNotification } from "./notificationService.js";

async function getOrCreateState(userId) {
  let state = await TimerState.findOne({ userId });
  if (!state) {
    try {
      state = await TimerState.create({ userId });
    } catch (error) {
      if (error.code !== 11000) throw error;
      state = await TimerState.findOne({ userId });
    }
  }
  return state;
}

function elapsedSince(runStartedAt, now) {
  return runStartedAt ? Math.max(0, Math.floor((now.getTime() - runStartedAt.getTime()) / 1000)) : 0;
}

function beginPhase(state, phase, startedAt, status = "running") {
  const duration = phase === "study" ? state.studyDurationSeconds : state.breakDurationSeconds;
  state.phase = phase;
  state.status = status;
  state.phaseDurationSeconds = duration;
  state.remainingSeconds = duration;
  state.accumulatedSeconds = 0;
  state.cycleId = randomUUID();
  state.cycleStartedAt = startedAt;
  state.phaseRunStartedAt = status === "running" ? startedAt : null;
  state.phaseEndsAt = status === "running" ? new Date(startedAt.getTime() + duration * 1000) : null;
}

async function saveCompletedStudy(state, completedAt, durationSeconds) {
  if (durationSeconds <= 0 || !state.cycleId || !state.cycleStartedAt) return;
  try {
    await TimerSession.create({
      userId: state.userId,
      cycleId: state.cycleId,
      startedAt: state.cycleStartedAt,
      completedAt,
      durationSeconds,
      completionType: "timer",
      subject: state.subject,
      topic: state.topic
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
  }

  await createNotification({
    userId: state.userId,
    type: "study_completed",
    title: "Study interval completed",
    message: state.topic ? `You completed a study interval for ${state.topic}.` : "You completed a study interval.",
    link: "/timer",
    dedupeKey: `timer-cycle:${state.cycleId}`
  }).catch((error) => {
    if (error.code !== 11000) throw error;
  });
}

async function reconcile(state, now = new Date()) {
  let transitions = 0;
  while (
    state.status === "running" &&
    state.phaseEndsAt &&
    state.phaseEndsAt <= now &&
    transitions < 1000
  ) {
    const completedAt = state.phaseEndsAt;
    if (state.phase === "study") {
      await saveCompletedStudy(state, completedAt, state.phaseDurationSeconds);
      beginPhase(state, "break", completedAt);
    } else {
      beginPhase(state, "study", completedAt);
    }
    transitions += 1;
  }

  if (transitions >= 1000 && state.phaseEndsAt && state.phaseEndsAt <= now) {
    state.status = "idle";
    state.phaseRunStartedAt = null;
    state.phaseEndsAt = null;
    state.remainingSeconds = state.phaseDurationSeconds;
    state.accumulatedSeconds = 0;
  }

  if (state.status === "running" && state.phaseEndsAt) {
    state.remainingSeconds = Math.max(
      0,
      Math.ceil((state.phaseEndsAt.getTime() - now.getTime()) / 1000)
    );
  }
  if (transitions > 0) await state.save();
  return state;
}

function serializeState(state, now = new Date()) {
  const remainingSeconds =
    state.status === "running" && state.phaseEndsAt
      ? Math.max(0, Math.ceil((state.phaseEndsAt.getTime() - now.getTime()) / 1000))
      : state.remainingSeconds;
  return {
    phase: state.phase,
    status: state.status,
    studyDurationSeconds: state.studyDurationSeconds,
    breakDurationSeconds: state.breakDurationSeconds,
    phaseDurationSeconds: state.phaseDurationSeconds,
    remainingSeconds,
    accumulatedSeconds:
      state.accumulatedSeconds +
      (state.status === "running" ? elapsedSince(state.phaseRunStartedAt, now) : 0),
    subject: state.subject,
    topic: state.topic,
    cycleStartedAt: state.cycleStartedAt,
    phaseEndsAt: state.phaseEndsAt
  };
}

export async function getTimerState(userId) {
  const state = await getOrCreateState(userId);
  return serializeState(await reconcile(state));
}

export async function startTimer(userId, input = {}) {
  const state = await getOrCreateState(userId);
  await reconcile(state);
  if (state.status !== "idle") {
    throw new ApiError(409, "Timer is already active. Pause or reset it first.");
  }

  if (input.studyDurationMinutes !== undefined) {
    state.studyDurationSeconds = input.studyDurationMinutes * 60;
  }
  if (input.breakDurationMinutes !== undefined) {
    state.breakDurationSeconds = input.breakDurationMinutes * 60;
  }
  if (input.subject !== undefined) state.subject = input.subject;
  if (input.topic !== undefined) state.topic = input.topic;

  beginPhase(state, "study", new Date());
  await state.save();
  return serializeState(state);
}

export async function pauseTimer(userId) {
  const state = await getOrCreateState(userId);
  await reconcile(state);
  if (state.status !== "running" || !state.phaseRunStartedAt || !state.phaseEndsAt) {
    throw new ApiError(409, "Only a running timer can be paused.");
  }

  const now = new Date();
  const elapsed = elapsedSince(state.phaseRunStartedAt, now);
  state.accumulatedSeconds += elapsed;
  state.remainingSeconds = Math.max(
    0,
    Math.ceil((state.phaseEndsAt.getTime() - now.getTime()) / 1000)
  );
  state.status = "paused";
  state.phaseRunStartedAt = null;
  state.phaseEndsAt = null;
  await state.save();
  return serializeState(state);
}

export async function resumeTimer(userId) {
  const state = await getOrCreateState(userId);
  await reconcile(state);
  if (state.status !== "paused") throw new ApiError(409, "Only a paused timer can be resumed.");

  const now = new Date();
  state.status = "running";
  state.phaseRunStartedAt = now;
  state.phaseEndsAt = new Date(now.getTime() + state.remainingSeconds * 1000);
  await state.save();
  return serializeState(state);
}

export async function completeTimerPhase(userId) {
  const state = await getOrCreateState(userId);
  await reconcile(state);
  if (state.status === "idle") throw new ApiError(409, "There is no active timer phase to complete.");

  const now = new Date();
  const elapsed =
    state.accumulatedSeconds +
    (state.status === "running" ? elapsedSince(state.phaseRunStartedAt, now) : 0);

  if (state.phase === "study") {
    await saveCompletedStudy(state, now, elapsed);
  }
  const nextPhase = state.phase === "study" ? "break" : "study";
  beginPhase(state, nextPhase, now, "paused");
  await state.save();
  return serializeState(state, now);
}

export async function resetTimer(userId, input = {}) {
  const state = await getOrCreateState(userId);
  if (input.studyDurationMinutes !== undefined) {
    state.studyDurationSeconds = input.studyDurationMinutes * 60;
  }
  if (input.breakDurationMinutes !== undefined) {
    state.breakDurationSeconds = input.breakDurationMinutes * 60;
  }
  if (input.subject !== undefined) state.subject = input.subject;
  if (input.topic !== undefined) state.topic = input.topic;

  state.phase = "study";
  state.status = "idle";
  state.phaseDurationSeconds = state.studyDurationSeconds;
  state.remainingSeconds = state.studyDurationSeconds;
  state.accumulatedSeconds = 0;
  state.cycleId = null;
  state.cycleStartedAt = null;
  state.phaseRunStartedAt = null;
  state.phaseEndsAt = null;
  await state.save();
  return serializeState(state);
}

export async function listTimerHistory(userId, { from, to, limit = 100 } = {}) {
  const filter = { userId };
  if (from || to) {
    filter.completedAt = {};
    if (from) filter.completedAt.$gte = new Date(from);
    if (to) filter.completedAt.$lte = new Date(to);
  }
  return TimerSession.find(filter).sort({ completedAt: -1 }).limit(limit);
}
