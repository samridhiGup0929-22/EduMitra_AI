import { Router } from "express";
import { query } from "express-validator";
import { authenticateToken } from "../middleware/authMiddleware.js";
import { ApiError, validateRequest } from "../middleware/errorHandler.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { getAnalyticsSummary } from "../services/analyticsService.js";
import { getPreferences } from "../services/preferencesService.js";

const router = Router();
router.use(authenticateToken);

router.get(
  "/summary",
  [query("days").optional().isInt({ min: 7, max: 90 }).toInt(), validateRequest],
  asyncHandler(async (req, res) => {
    const preferences = await getPreferences(req.user._id);
    if (!preferences.privacy.analyticsEnabled) {
      throw new ApiError(403, "Progress analytics are disabled in your privacy settings.");
    }
    res.json({ analytics: await getAnalyticsSummary(req.user._id, req.query.days || 30) });
  })
);

export default router;
