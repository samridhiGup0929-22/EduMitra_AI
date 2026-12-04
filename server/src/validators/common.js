import { body, param, query } from "express-validator";
import { validateRequest } from "../middleware/errorHandler.js";

export const objectIdParam = (name = "id") =>
  param(name).isMongoId().withMessage(`A valid ${name} is required.`);

export const requiredText = (field, max = 500) =>
  body(field)
    .isString().withMessage(`${field} must be a string.`)
    .bail()
    .trim()
    .notEmpty().withMessage(`${field} is required.`)
    .isLength({ max }).withMessage(`${field} must not exceed ${max} characters.`);

export const optionalText = (field, max = 500) =>
  body(field)
    .optional({ nullable: true })
    .isString().withMessage(`${field} must be a string.`)
    .bail()
    .trim()
    .isLength({ max }).withMessage(`${field} must not exceed ${max} characters.`);

export const dateRangeQuery = [
  query("from").optional().isISO8601().withMessage("from must be an ISO date."),
  query("to").optional().isISO8601().withMessage("to must be an ISO date."),
  query("subject").optional().isString().trim().isLength({ max: 120 })
];

export function allowedObjectFields(value, allowedFields, { minFields = 0, allowMissing = false } = {}) {
  if (value === undefined && allowMissing) value = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Request body must be a JSON object.");
  }
  const keys = Object.keys(value);
  if (keys.length < minFields || keys.some((key) => !allowedFields.includes(key))) {
    throw new Error("Request contains missing or unsupported fields.");
  }
  return true;
}

export { validateRequest };
