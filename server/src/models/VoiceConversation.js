import mongoose from "mongoose";

const voiceMessageSchema = new mongoose.Schema(
  {
    transcript: { type: String, required: true, trim: true, maxlength: 5000 },
    reply: { type: String, required: true, trim: true, maxlength: 5000 },
    language: { type: String, enum: ["en", "hi", "hinglish"], required: true },
    audioKey: { type: String, default: null, maxlength: 500 },
    audioContentType: { type: String, enum: ["audio/wav"], default: null }
  },
  { timestamps: true }
);

const voiceConversationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    language: { type: String, enum: ["en", "hi", "hinglish"], required: true },
    messages: { type: [voiceMessageSchema], default: [] }
  },
  { timestamps: true }
);

voiceConversationSchema.index({ userId: 1, updatedAt: -1 });

export default mongoose.model("VoiceConversation", voiceConversationSchema);
