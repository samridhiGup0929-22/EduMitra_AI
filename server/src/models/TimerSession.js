import mongoose from "mongoose";

const timerSessionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    cycleId: { type: String, required: true },
    startedAt: { type: Date, required: true },
    completedAt: { type: Date, required: true },
    durationSeconds: { type: Number, required: true, min: 1 },
    completionType: { type: String, enum: ["timer", "manual"], required: true },
    subject: { type: String, trim: true, maxlength: 120, default: "" },
    topic: { type: String, trim: true, maxlength: 200, default: "" }
  },
  { timestamps: true }
);

timerSessionSchema.index({ userId: 1, cycleId: 1 }, { unique: true });
timerSessionSchema.index({ userId: 1, completedAt: -1 });

export default mongoose.model("TimerSession", timerSessionSchema);
