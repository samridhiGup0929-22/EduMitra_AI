import { Router } from "express";
import { body } from "express-validator";
import { login, register } from "../controllers/authController.js";
import { authenticateToken } from "../middleware/authMiddleware.js";
import { validateRequest } from "../middleware/errorHandler.js";

const router = Router();

const emailValidation = body("email")
  .isString().withMessage("Email is required.")
  .bail()
  .trim()
  .isEmail().withMessage("A valid email address is required.")
  .bail()
  .normalizeEmail();

const passwordValidation = body("password")
  .isString().withMessage("Password is required.")
  .bail()
  .isLength({ min: 8 }).withMessage("Password must be at least 8 characters.")
  .bail()
  .custom((password) => {
    if (Buffer.byteLength(password, "utf8") > 72) {
      throw new Error("Password must not exceed 72 UTF-8 bytes.");
    }
    return true;
  });

router.post(
  "/register",
  [
    body("name")
      .isString().withMessage("Name is required.")
      .bail()
      .trim()
      .notEmpty().withMessage("Name is required.")
      .isLength({ max: 100 }).withMessage("Name must not exceed 100 characters."),
    emailValidation,
    passwordValidation,
    validateRequest
  ],
  register
);

router.post(
  "/login",
  [emailValidation, passwordValidation, validateRequest],
  login
);

router.get("/me", authenticateToken, (req, res) => {
  res.status(200).json({
    user: {
      id: req.user.id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role
    }
  });
});

export default router;
