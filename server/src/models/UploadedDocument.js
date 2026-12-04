import mongoose from "mongoose";

const uploadedDocumentSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    fileId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
    fileName: { type: String, required: true, trim: true, maxlength: 255 },
    contentType: { type: String, enum: ["application/pdf"], required: true },
    sizeBytes: { type: Number, required: true, min: 1 },
    pageCount: { type: Number, required: true, min: 1 },
    extractedText: { type: String, required: true, maxlength: 100_000 },
    truncated: { type: Boolean, default: false }
  },
  { timestamps: true }
);

uploadedDocumentSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.model("UploadedDocument", uploadedDocumentSchema);
