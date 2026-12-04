import { Router } from "express";
import { authenticateToken } from "../middleware/authMiddleware.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { getDashboardSummary } from "../services/analyticsService.js";

const router = Router();
router.use(authenticateToken);

router.get("/summary", asyncHandler(async (req, res) => {
  res.json({ summary: await getDashboardSummary(req.user._id) });
}));

export default router;
