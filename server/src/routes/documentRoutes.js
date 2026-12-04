import { Router } from "express";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { body, param } from "express-validator";
import { authenticateToken } from "../middleware/authMiddleware.js";
import { ApiError, validateRequest } from "../middleware/errorHandler.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { allowedObjectFields } from "../validators/common.js";
import {
  askDocument,
  deleteDocument,
  getDocument,
  listDocuments,
  summarizeDocument,
  uploadDocument
} from "../services/documentService.js";

const router = Router();
router.use(authenticateToken);

const maxUploadBytes = Number(process.env.PDF_MAX_UPLOAD_MB || 10) * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxUploadBytes, files: 1 }
});
const uploadRateLimit = rateLimit({
  windowMs: 60 * 60_000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user._id)
});

router.get("/", asyncHandler(async (req, res) => {
  res.json({ documents: await listDocuments(req.user._id) });
}));

router.post(
  "/upload",
  uploadRateLimit,
  upload.single("file"),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new ApiError(400, "A PDF file is required.");
    const document = await uploadDocument(req.user._id, req.file);
    res.status(201).json({
      document: {
        id: document.id,
        fileName: document.fileName,
        contentType: document.contentType,
        sizeBytes: document.sizeBytes,
        pageCount: document.pageCount,
        truncated: document.truncated,
        createdAt: document.createdAt
      }
    });
  })
);

router.get(
  "/:id",
  [param("id").isMongoId(), validateRequest],
  asyncHandler(async (req, res) => res.json({ document: await getDocument(req.user._id, req.params.id) }))
);

router.post(
  "/:id/ask",
  [
    param("id").isMongoId(),
    body("question").isString().trim().notEmpty().isLength({ max: 5000 }),
    body().custom((value) => allowedObjectFields(value, ["question"], { minFields: 1 })),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    res.json(await askDocument(req.user._id, req.params.id, req.body.question));
  })
);

router.post(
  "/:id/summarize",
  [
    param("id").isMongoId(),
    body().custom((value) => allowedObjectFields(value, [], { allowMissing: true })),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    res.status(201).json(await summarizeDocument(req.user._id, req.params.id));
  })
);

router.delete(
  "/:id",
  [param("id").isMongoId(), validateRequest],
  asyncHandler(async (req, res) => {
    await deleteDocument(req.user._id, req.params.id);
    res.status(204).end();
  })
);

export default router;
