import bcrypt from "bcrypt";
import { Router } from "express";
import { body } from "express-validator";
import { authenticateToken } from "../middleware/authMiddleware.js";
import { ApiError, validateRequest } from "../middleware/errorHandler.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { allowedObjectFields } from "../validators/common.js";

const router = Router();
router.use(authenticateToken);

router.get("/me", (req, res) => {
  res.json({
    user: {
      id: req.user.id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role
    }
  });
});

router.patch(
  "/me",
  [
    body("name").isString().trim().notEmpty().isLength({ max: 100 }),
    body().custom((value) => allowedObjectFields(value, ["name"], { minFields: 1 })),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    req.user.name = req.body.name;
    await req.user.save();
    res.json({ user: { id: req.user.id, name: req.user.name, email: req.user.email, role: req.user.role } });
  })
);

router.patch(
  "/me/password",
  [
    body("currentPassword").isString().notEmpty(),
    body("newPassword").isString().isLength({ min: 8 }).custom((value) => {
      if (Buffer.byteLength(value, "utf8") > 72) {
        throw new Error("Password must not exceed 72 UTF-8 bytes.");
      }
      return true;
    }),
    body().custom((value) =>
      allowedObjectFields(value, ["currentPassword", "newPassword"], { minFields: 2 })
    ),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    const user = await req.user.constructor.findById(req.user._id).select("+password");
    const matches = user && await bcrypt.compare(req.body.currentPassword, user.password);
    if (!matches) throw new ApiError(400, "Current password is incorrect.");
    user.password = req.body.newPassword;
    await user.save();
    res.json({ message: "Password updated successfully." });
  })
);

export default router;
