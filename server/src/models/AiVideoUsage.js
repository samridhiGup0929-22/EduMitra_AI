import mongoose from "mongoose";

const aiVideoUsageSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    day: { type: String, required: true },
    generations: { type: Number, required: true, min: 0, default: 0 }
  },
  { timestamps: true }
);

aiVideoUsageSchema.index({ userId: 1, day: 1 }, { unique: true });

export default mongoose.model("AiVideoUsage", aiVideoUsageSchema);
