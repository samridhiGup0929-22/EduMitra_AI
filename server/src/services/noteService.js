import Note from "../models/Note.js";
import { ApiError } from "../middleware/errorHandler.js";

export async function listNotes(userId, { search, subject, pinned } = {}) {
  const filter = { userId };
  if (subject) filter.subject = subject;
  if (pinned !== undefined) filter.pinned = pinned;
  if (search) filter.$text = { $search: search };
  return Note.find(filter).sort({ pinned: -1, updatedAt: -1 }).limit(200);
}

export async function getNote(userId, id) {
  const note = await Note.findOne({ _id: id, userId });
  if (!note) throw new ApiError(404, "Note not found.");
  return note;
}

export async function createNote(userId, input) {
  return Note.create({ userId, ...input });
}

export async function updateNote(userId, id, input) {
  const note = await Note.findOneAndUpdate({ _id: id, userId }, { $set: input }, {
    new: true,
    runValidators: true
  });
  if (!note) throw new ApiError(404, "Note not found.");
  return note;
}

export async function togglePinnedNote(userId, id) {
  const note = await Note.findOne({ _id: id, userId });
  if (!note) throw new ApiError(404, "Note not found.");
  note.pinned = !note.pinned;
  await note.save();
  return note;
}

export async function deleteNote(userId, id) {
  const note = await Note.findOneAndDelete({ _id: id, userId });
  if (!note) throw new ApiError(404, "Note not found.");
  return note;
}
