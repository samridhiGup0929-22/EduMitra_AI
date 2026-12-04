import { validationResult } from "express-validator";
import { isDatabaseUnavailableError } from "../config/db.js";

export class ApiError extends Error {
  constructor(status, message, details) {
    if (typeof status === "string") {
      const options = message || {};
      super(status);
      this.status = options.status || 500;
      this.code = options.code;
      this.details = options.details;
      return;
    }

    super(message);
    this.status = status;
    this.details = details;
  }
}

export function validateRequest(req, res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) {
    return next();
  }

  const details = result.array().map(({ path, msg }) => ({ field: path, message: msg }));
  return next(new ApiError(400, "Request validation failed.", details));
}

export function notFoundHandler(req, res, next) {
  next(new ApiError(404, "Route not found."));
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (error.code === 11000) {
    return res.status(409).json({ error: "Email is already registered." });
  }

  if (error.name === "ValidationError" || error.name === "CastError") {
    return res.status(400).json({ error: "Request validation failed." });
  }

  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Request body must contain valid JSON." });
  }

  if (error.name === "MulterError") {
    const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    return res.status(status).json({
      error: status === 413 ? "Uploaded file exceeds the configured size limit." : "Invalid file upload."
    });
  }

  if (isDatabaseUnavailableError(error)) {
    return res.status(503).json({
      error: "Database is temporarily unavailable.",
      code: "database_unavailable"
    });
  }

  const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600
    ? error.status
    : 500;

  if (status >= 500) {
    console.error("Unhandled API error:", error);
  }

  const response = {
    error: status === 500 ? "Internal server error." : error.message
  };
  if (error.code) response.code = error.code;
  if (status === 400 && error.details) {
    response.details = error.details;
  }

  return res.status(status).json(response);
}
