import { Router } from "express";
import { body, param, query } from "express-validator";
import { authenticateToken } from "../middleware/authMiddleware.js";
import { ApiError, validateRequest } from "../middleware/errorHandler.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { createNote, deleteNote, getNote, listNotes, togglePinnedNote, updateNote } from "../services/noteService.js";

const router = Router();
router.use(authenticateToken);
const allowedFields = ["title", "subject", "topic", "content", "source", "documentId", "tags"];

router.get(
  "/",
  [
    query("search").optional().isString().trim().isLength({ max: 100 }),
    query("subject").optional().isString().trim().isLength({ max: 120 }),
    query("pinned").optional().isBoolean().toBoolean(),
    validateRequest
  ],
  asyncHandler(async (req, res) => res.json({ notes: await listNotes(req.user._id, req.query) }))
);

router.get(
  "/:id",
  [param("id").isMongoId(), validateRequest],
  asyncHandler(async (req, res) => res.json({ note: await getNote(req.user._id, req.params.id) }))
);

function noteValidators({ partial = false } = {}) {
  const titleValidator = body("title");
  const contentValidator = body("content");
  if (partial) {
    titleValidator.optional();
    contentValidator.optional();
  }
  return [
    titleValidator.isString().trim().notEmpty().isLength({ max: 200 }),
    body("subject").optional().isString().trim().isLength({ max: 120 }),
    body("topic").optional().isString().trim().isLength({ max: 200 }),
    contentValidator.isString().notEmpty().isLength({ max: 100_000 }),
    body("source").optional().isIn(["manual", "ai", "document"]),
    body("documentId").optional({ nullable: true }).isMongoId(),
    body("tags").optional().isArray({ max: 30 }),
    body("tags.*").optional().isString().trim().isLength({ max: 50 }),
    body().custom((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new Error("Note must be a JSON object.");
      }
      if (Object.keys(value).some((key) => !allowedFields.includes(key))) {
        throw new Error("Note contains unsupported fields.");
      }
      return true;
    })
  ];
}

router.post(
  "/",
  [...noteValidators(), validateRequest],
  asyncHandler(async (req, res) => {
    const note = await createNote(req.user._id, req.body);
    res.status(201).json({ note });
  })
);

router.put(
  "/:id",
  [
    body().isObject(),
    body().custom((value) => {
      const keys = Object.keys(value);
      if (!keys.length || keys.some((key) => !allowedFields.includes(key))) {
        throw new Error("Provide valid note fields to update.");
      }
      return true;
    }),
    ...noteValidators({ partial: true }),
    [param("id").isMongoId()],
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    const note = await updateNote(req.user._id, req.params.id, req.body);
    res.json({ note });
  })
);

router.patch(
  "/:id/pin",
  [param("id").isMongoId(), body().custom((value) => Object.keys(value).length === 0), validateRequest],
  asyncHandler(async (req, res) => res.json({ note: await togglePinnedNote(req.user._id, req.params.id) }))
);

router.delete(
  "/:id",
  [param("id").isMongoId(), validateRequest],
  asyncHandler(async (req, res) => {
    const note = await deleteNote(req.user._id, req.params.id);
    if (!note) throw new ApiError(404, "Note not found.");
    res.status(204).end();
  })
);

export default router;
