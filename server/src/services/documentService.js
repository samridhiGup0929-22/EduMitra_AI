import mongoose from "mongoose";
import UploadedDocument from "../models/UploadedDocument.js";
import LearningConversation from "../models/LearningConversation.js";
import Note from "../models/Note.js";
import { ApiError } from "../middleware/errorHandler.js";
import { callAI, callAIWithFile } from "./aiServiceClient.js";
import { getPreferences } from "./preferencesService.js";

function getBucket() {
  if (!mongoose.connection.db) throw new ApiError(503, "Database is not available.");
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "documents" });
}

function storeFile(file, userId, fileId) {
  return new Promise((resolve, reject) => {
    const upload = getBucket().openUploadStreamWithId(fileId, file.originalname, {
      contentType: file.mimetype,
      metadata: { userId: String(userId) }
    });
    upload.once("error", reject);
    upload.once("finish", () => resolve(fileId));
    upload.end(file.buffer);
  });
}

export async function uploadDocument(userId, file) {
  if (!file || file.mimetype !== "application/pdf" || !file.buffer.subarray(0, 5).equals(Buffer.from("%PDF-"))) {
    throw new ApiError(415, "Upload a valid PDF document.");
  }

  const extraction = await callAIWithFile("/api/v1/documents/extract", file);
  const fileId = new mongoose.Types.ObjectId();
  await storeFile(file, userId, fileId);
  try {
    return await UploadedDocument.create({
      userId,
      fileId,
      fileName: extraction.file_name,
      contentType: file.mimetype,
      sizeBytes: file.size,
      pageCount: extraction.page_count,
      extractedText: extraction.extracted_text,
      truncated: extraction.truncated
    });
  } catch (error) {
    try {
      await getBucket().delete(fileId);
    } catch (cleanupError) {
      console.error("Failed to remove uploaded PDF from GridFS after metadata save failed:", cleanupError);
    }
    throw error;
  }
}

export function listDocuments(userId) {
  return UploadedDocument.find({ userId })
    .select("-extractedText -fileId")
    .sort({ createdAt: -1 })
    .limit(100);
}

export async function getDocument(userId, id) {
  const document = await UploadedDocument.findOne({ _id: id, userId }).select("-fileId");
  if (!document) throw new ApiError(404, "Document not found.");
  return document;
}

export async function askDocument(userId, id, question) {
  const document = await UploadedDocument.findOne({ _id: id, userId });
  if (!document) throw new ApiError(404, "Document not found.");
  const preferences = await getPreferences(userId);
  const answer = await callAI("/api/v1/tutor/explain", {
    topic: question,
    language: preferences.learning.language,
    level: preferences.learning.level,
    context: `Answer using this uploaded document only. If the answer is not present, say so.\n\nDocument: ${document.fileName}\n${document.extractedText.slice(0, 50_000)}`
  });
  if (!preferences.privacy.aiDataRetention) {
    return { answer, conversationId: null };
  }
  const conversation = await LearningConversation.create({
    userId,
    title: `Questions about ${document.fileName}`.slice(0, 200),
    topic: question,
    documentId: document._id,
    messages: [
      { role: "student", content: question },
      { role: "assistant", content: answer.explanation }
    ]
  });
  return { answer, conversationId: conversation.id };
}

export async function summarizeDocument(userId, id) {
  const document = await UploadedDocument.findOne({ _id: id, userId });
  if (!document) throw new ApiError(404, "Document not found.");
  const preferences = await getPreferences(userId);
  const notes = await callAI("/api/v1/notes/generate", {
    topic: document.fileName,
    source_text: document.extractedText,
    language: preferences.learning.language
  });
  const note = await Note.create({
    userId,
    title: notes.title,
    subject: "",
    topic: document.fileName,
    source: "document",
    documentId: document._id,
    content: [notes.summary, ...notes.key_points, ...notes.definitions, ...notes.examples].join("\n\n")
  });
  return { notes, note };
}

export async function deleteDocument(userId, id) {
  const document = await UploadedDocument.findOneAndDelete({ _id: id, userId });
  if (!document) throw new ApiError(404, "Document not found.");

  await Promise.all([
    getBucket().delete(document.fileId),
    Note.updateMany({ userId, documentId: document._id }, { $set: { documentId: null } }),
    LearningConversation.updateMany(
      { userId, documentId: document._id },
      { $set: { documentId: null } }
    )
  ]);
  return document;
}
