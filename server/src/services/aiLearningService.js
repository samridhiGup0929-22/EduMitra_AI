import LearningConversation from "../models/LearningConversation.js";
import Note from "../models/Note.js";
import Quiz from "../models/Quiz.js";
import UploadedDocument from "../models/UploadedDocument.js";
import { ApiError } from "../middleware/errorHandler.js";
import { callAI } from "./aiServiceClient.js";
import { getPreferences } from "./preferencesService.js";
import { createQuiz } from "./quizService.js";

const languageMap = { en: "en", hi: "hi", hinglish: "hinglish" };

async function getLearningContext(userId, requested) {
  const preferences = await getPreferences(userId);
  return {
    language: requested.language || languageMap[preferences.learning.language],
    level: requested.level || preferences.learning.level,
    explanationStyle: requested.explanationStyle || preferences.learning.explanationStyle,
    preferredSubjects: preferences.learning.preferredSubjects,
    retainHistory: preferences.privacy.aiDataRetention
  };
}

export async function explainForStudent(userId, input) {
  const context = await getLearningContext(userId, input);
  let conversation;
  if (input.conversationId) {
    conversation = await LearningConversation.findOne({
      _id: input.conversationId,
      userId
    });
    if (!conversation) throw new ApiError(404, "Learning conversation not found.");
  }

  const topic = input.topic || conversation?.topic;
  if (!topic) throw new ApiError(400, "A learning topic is required.");
  const history = (conversation?.messages || [])
    .slice(-10)
    .map(({ role, content }) => `${role}: ${content.slice(0, 2000)}`)
    .join("\n");
  const action = input.action || "explain";
  const contextText = [
    `Preferred explanation style: ${context.explanationStyle}.`,
    `Preferred subjects: ${context.preferredSubjects.join(", ") || "not specified"}.`,
    history ? `Conversation so far:\n${history}` : "",
    input.context ? `Reference material:\n${input.context.slice(0, 50_000)}` : "",
    input.question ? `Student follow-up: ${input.question}` : "",
    action === "simplify" ? "Simplify the explanation using more accessible language." : "",
    action === "examples" ? "Focus on additional concrete examples." : ""
  ].filter(Boolean).join("\n\n");

  const answer = await callAI("/api/v1/tutor/explain", {
    topic,
    language: context.language,
    level: context.level,
    explanation_style: context.explanationStyle,
    context: contextText.slice(0, 10_000),
    follow_up_count: input.followUpCount ?? 3
  });

  if (!context.retainHistory) {
    return { answer, conversationId: null };
  }
  if (!conversation) {
    conversation = new LearningConversation({
      userId,
      topic,
      title: topic.slice(0, 200),
      documentId: input.documentId || null,
      messages: []
    });
  }
  conversation.messages.push(
    { role: "student", content: input.question || `${action}: ${topic}` },
    { role: "assistant", content: answer.explanation }
  );
  if (conversation.messages.length > 100) {
    conversation.messages = conversation.messages.slice(-100);
  }
  await conversation.save();
  return { answer, conversationId: conversation.id };
}

export async function listConversations(userId) {
  return LearningConversation.find({ userId })
    .select("title topic documentId messages.createdAt updatedAt")
    .sort({ updatedAt: -1 })
    .limit(100);
}

export async function getConversation(userId, id) {
  const conversation = await LearningConversation.findOne({ _id: id, userId });
  if (!conversation) throw new ApiError(404, "Learning conversation not found.");
  return conversation;
}

export async function deleteConversation(userId, id) {
  const conversation = await LearningConversation.findOneAndDelete({ _id: id, userId });
  if (!conversation) throw new ApiError(404, "Learning conversation not found.");
}

export async function generateAndSaveNotes(userId, input) {
  const context = await getLearningContext(userId, input);
  const result = await callAI("/api/v1/notes/generate", {
    topic: input.topic,
    source_text: input.sourceText,
    language: context.language
  });
  if (!input.save) return { notes: result, note: null };
  const note = await Note.create({
    userId,
    title: result.title,
    subject: input.subject || "",
    topic: input.topic || "",
    source: input.documentId ? "document" : "ai",
    documentId: input.documentId || null,
    content: [result.summary, ...result.key_points, ...result.definitions, ...result.examples].join("\n\n")
  });
  return { notes: result, note };
}

export async function generateAndSaveQuiz(userId, input) {
  const context = await getLearningContext(userId, input);
  const document = input.documentId
    ? await UploadedDocument.findOne({ _id: input.documentId, userId })
    : null;
  if (input.documentId && !document) throw new ApiError(404, "Document not found.");
  const result = await callAI("/api/v1/quizzes/generate", {
    topic: input.topic,
    source_text: input.sourceText,
    language: context.language,
    difficulty: input.difficulty || (await getPreferences(userId)).learning.quizDifficulty,
    question_count: input.questionCount || 5
  });
  const quiz = await createQuiz(userId, {
    title: input.title || input.topic || document?.fileName || "Study quiz",
    subject: input.subject || "",
    topic: input.topic || document?.fileName || "Uploaded document",
    difficulty: input.difficulty || (await getPreferences(userId)).learning.quizDifficulty,
    documentId: input.documentId || null,
    questions: result.questions.map(({ answer_index: answerIndex, ...question }) => ({
      ...question,
      answerIndex,
      topic: input.topic || document?.fileName || ""
    }))
  });
  return quiz;
}

export async function evaluateStudentAnswer(userId, input) {
  const context = await getLearningContext(userId, input);
  return callAI("/api/v1/evaluations/answer", {
    question: input.question,
    expected_answer: input.expectedAnswer,
    student_answer: input.studentAnswer,
    rubric: input.rubric,
    topic: input.topic,
    language: context.language
  });
}
