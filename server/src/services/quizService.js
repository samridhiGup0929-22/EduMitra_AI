import Quiz from "../models/Quiz.js";
import QuizAttempt from "../models/QuizAttempt.js";
import { ApiError } from "../middleware/errorHandler.js";
import { createNotification } from "./notificationService.js";

function publicQuiz(quiz) {
  const value = quiz.toObject ? quiz.toObject() : quiz;
  return {
    id: String(value._id),
    title: value.title,
    subject: value.subject,
    topic: value.topic,
    difficulty: value.difficulty,
    questions: value.questions.map((question) => ({
      id: String(question._id),
      question: question.question,
      choices: question.choices
    })),
    createdAt: value.createdAt
  };
}

export async function createQuiz(userId, input) {
  const quiz = await Quiz.create({ userId, ...input });
  return publicQuiz(quiz);
}

export async function listQuizzes(userId, limit = 50) {
  const quizzes = await Quiz.find({ userId }).sort({ createdAt: -1 }).limit(limit);
  return quizzes.map(publicQuiz);
}

export async function getQuiz(userId, id) {
  const quiz = await Quiz.findOne({ _id: id, userId });
  if (!quiz) throw new ApiError(404, "Quiz not found.");
  return publicQuiz(quiz);
}

export async function submitQuiz(userId, quizId, answers) {
  const quiz = await Quiz.findOne({ _id: quizId, userId });
  if (!quiz) throw new ApiError(404, "Quiz not found.");
  if (answers.length !== quiz.questions.length) {
    throw new ApiError(400, "Submit exactly one answer for every quiz question.");
  }

  const answerByQuestionId = new Map(answers.map((answer) => [String(answer.questionId), answer.answerIndex]));
  const questionIds = new Set(quiz.questions.map((question) => String(question._id)));
  if (answerByQuestionId.size !== answers.length || answers.some((answer) => !questionIds.has(String(answer.questionId)))) {
    throw new ApiError(400, "Answers contain duplicate or unknown question IDs.");
  }

  const markedAnswers = quiz.questions.map((question) => {
    const selectedIndex = answerByQuestionId.get(String(question._id));
    if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= question.choices.length) {
      throw new ApiError(400, "Each selected answer must reference a valid choice.");
    }
    return {
      questionId: question._id,
      selectedIndex,
      correct: selectedIndex === question.answerIndex
    };
  });
  const correctCount = markedAnswers.filter((answer) => answer.correct).length;
  const score = Math.round((correctCount / quiz.questions.length) * 100);
  const attempt = await QuizAttempt.create({
    userId,
    quizId: quiz._id,
    answers: markedAnswers,
    score,
    correctCount,
    totalQuestions: quiz.questions.length
  });

  await createNotification({
    userId,
    type: "quiz_result",
    title: "Quiz completed",
    message: `You scored ${score}% on ${quiz.title}.`,
    link: "/quiz",
    dedupeKey: `quiz-attempt:${attempt.id}`
  });

  return {
    attempt: {
      id: attempt.id,
      score,
      correctCount,
      totalQuestions: quiz.questions.length,
      completedAt: attempt.completedAt
    },
    answers: quiz.questions.map((question) => {
      const submitted = markedAnswers.find((answer) => String(answer.questionId) === String(question._id));
      return {
        questionId: String(question._id),
        selectedIndex: submitted.selectedIndex,
        correctIndex: question.answerIndex,
        correct: submitted.correct,
        explanation: question.explanation
      };
    })
  };
}

export function getQuizHistory(userId, limit = 100) {
  return QuizAttempt.find({ userId })
    .populate({ path: "quizId", select: "title subject topic difficulty" })
    .sort({ completedAt: -1 })
    .limit(limit);
}

async function getTopicPerformance(userId) {
  const attempts = await QuizAttempt.find({ userId })
    .select("quizId answers completedAt")
    .sort({ completedAt: -1 })
    .limit(1000);
  if (attempts.length === 0) return [];

  const questionIds = attempts.flatMap((attempt) => attempt.answers.map((answer) => answer.questionId));
  const quizzes = await Quiz.find({ userId, "questions._id": { $in: questionIds } });
  const questionTopics = new Map();
  for (const quiz of quizzes) {
    for (const question of quiz.questions) {
      questionTopics.set(String(question._id), question.topic || quiz.topic);
    }
  }

  const stats = new Map();
  for (const attempt of attempts) {
    for (const answer of attempt.answers) {
      const topic = questionTopics.get(String(answer.questionId));
      if (!topic) continue;
      const entry = stats.get(topic) || { topic, correct: 0, total: 0 };
      entry.total += 1;
      if (answer.correct) entry.correct += 1;
      stats.set(topic, entry);
    }
  }
  return [...stats.values()]
    .map((entry) => ({ ...entry, accuracy: Math.round((entry.correct / entry.total) * 100) }))
    .filter((entry) => entry.total >= 2);
}

export async function getWeakTopics(userId) {
  return (await getTopicPerformance(userId))
    .filter((entry) => entry.accuracy < 60)
    .sort((left, right) => left.accuracy - right.accuracy);
}

export async function getStrongTopics(userId) {
  return (await getTopicPerformance(userId))
    .filter((entry) => entry.accuracy >= 80)
    .sort((left, right) => right.accuracy - left.accuracy);
}
