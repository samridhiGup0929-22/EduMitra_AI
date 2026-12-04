import mongoose from "mongoose";

const quizQuestionSchema = new mongoose.Schema(
  {
    question: { type: String, required: true, maxlength: 5000 },
    choices: { type: [String], required: true, validate: (choices) => choices.length >= 2 && choices.length <= 6 },
    answerIndex: { type: Number, required: true, min: 0, max: 5 },
    explanation: { type: String, required: true, maxlength: 5000 },
    topic: { type: String, trim: true, maxlength: 200, default: "" }
  },
  { _id: true }
);

const quizSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    subject: { type: String, trim: true, maxlength: 120, default: "" },
    topic: { type: String, required: true, trim: true, maxlength: 300 },
    difficulty: { type: String, enum: ["easy", "medium", "hard"], required: true },
    questions: { type: [quizQuestionSchema], required: true },
    documentId: { type: mongoose.Schema.Types.ObjectId, ref: "UploadedDocument", default: null }
  },
  { timestamps: true }
);

quizSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.model("Quiz", quizSchema);
