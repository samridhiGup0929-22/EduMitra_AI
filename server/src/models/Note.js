import mongoose from "mongoose";

const noteSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    subject: { type: String, trim: true, maxlength: 120, default: "" },
    topic: { type: String, trim: true, maxlength: 200, default: "" },
    content: { type: String, required: true, maxlength: 100_000 },
    source: { type: String, enum: ["manual", "ai", "document"], default: "manual" },
    documentId: { type: mongoose.Schema.Types.ObjectId, ref: "UploadedDocument", default: null },
    pinned: { type: Boolean, default: false },
    tags: { type: [String], default: [] }
  },
  { timestamps: true }
);

noteSchema.index({ userId: 1, updatedAt: -1 });
noteSchema.index({ userId: 1, subject: 1, topic: 1 });
noteSchema.index({ title: "text", content: "text", subject: "text", topic: "text" });

export default mongoose.model("Note", noteSchema);
