import mongoose from "mongoose";

const studySessionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    subject: { type: String, required: true, trim: true, maxlength: 120 },
    topic: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 2000, default: "" },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    durationMinutes: { type: Number, required: true, min: 1, max: 1440 },
    breakDurationMinutes: { type: Number, min: 0, max: 120, default: 5 },
    status: { type: String, enum: ["scheduled", "completed", "cancelled"], default: "scheduled" },
    completedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

studySessionSchema.index({ userId: 1, startAt: 1, endAt: 1 });
studySessionSchema.index({ userId: 1, status: 1, startAt: 1 });

export default mongoose.model("StudySession", studySessionSchema);
