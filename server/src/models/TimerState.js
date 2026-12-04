import mongoose from "mongoose";

const timerStateSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    phase: { type: String, enum: ["study", "break"], default: "study" },
    status: { type: String, enum: ["idle", "running", "paused"], default: "idle" },
    studyDurationSeconds: { type: Number, min: 60, max: 14400, default: 1500 },
    breakDurationSeconds: { type: Number, min: 60, max: 3600, default: 300 },
    phaseDurationSeconds: { type: Number, min: 1, default: 1500 },
    remainingSeconds: { type: Number, min: 0, default: 1500 },
    accumulatedSeconds: { type: Number, min: 0, default: 0 },
    cycleId: { type: String, default: null },
    subject: { type: String, trim: true, maxlength: 120, default: "" },
    topic: { type: String, trim: true, maxlength: 200, default: "" },
    cycleStartedAt: { type: Date, default: null },
    phaseRunStartedAt: { type: Date, default: null },
    phaseEndsAt: { type: Date, default: null }
  },
  { timestamps: true, optimisticConcurrency: true }
);

export default mongoose.model("TimerState", timerStateSchema);
