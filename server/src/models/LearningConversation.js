import mongoose from "mongoose";

const conversationMessageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ["student", "assistant"], required: true },
    content: { type: String, required: true, maxlength: 20_000 },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: true }
);

const learningConversationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, trim: true, maxlength: 200, default: "Learning conversation" },
    topic: { type: String, required: true, trim: true, maxlength: 300 },
    messages: { type: [conversationMessageSchema], default: [] },
    documentId: { type: mongoose.Schema.Types.ObjectId, ref: "UploadedDocument", default: null }
  },
  { timestamps: true }
);

learningConversationSchema.index({ userId:  1, updatedAt: -1 });

export default mongoose.model("LearningConversation", learningConversationSchema);
