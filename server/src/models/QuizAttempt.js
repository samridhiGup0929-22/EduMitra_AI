import mongoose from "mongoose";

const quizAttemptAnswerSchema = new mongoose.Schema(
  {
    questionId: { type: mongoose.Schema.Types.ObjectId, required: true },
    selectedIndex: { type: Number, required: true, min: 0, max: 5 },
    correct: { type: Boolean, required: true }
  },
  { _id: false }
);

const quizAttemptSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    quizId: { type: mongoose.Schema.Types.ObjectId, ref: "Quiz", required: true },
    answers: { type: [quizAttemptAnswerSchema], required: true },
    score: { type: Number, required: true, min: 0, max: 100 },
    correctCount: { type: Number, required: true, min: 0 },
    totalQuestions: { type: Number, required: true, min: 1 },
    completedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

quizAttemptSchema.index({ userId: 1, completedAt: -1 });
quizAttemptSchema.index({ userId: 1, quizId: 1, completedAt: -1 });

export default mongoose.model("QuizAttempt", quizAttemptSchema);
