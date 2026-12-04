import { Router } from "express";
import { param, query } from "express-validator";
import { authenticateToken } from "../middleware/authMiddleware.js";
import { ApiError, validateRequest } from "../middleware/errorHandler.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  countUnreadNotifications,
  deleteNotification,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from "../services/notificationService.js";

const router = Router();
router.use(authenticateToken);

router.get(
  "/",
  [
    query("unreadOnly").optional().isBoolean().toBoolean(),
    query("limit").optional().isInt({ min: 1, max: 100 }).toInt(),
    validateRequest
  ],
  asyncHandler(async (req, res) => {
    const notifications = await listNotifications(req.user._id, req.query);
    res.json({ notifications });
  })
);

router.get("/unread-count", asyncHandler(async (req, res) => {
  res.json({ count: await countUnreadNotifications(req.user._id) });
}));

router.patch(
  "/read-all",
  asyncHandler(async (req, res) => {
    res.json({ updated: await markAllNotificationsRead(req.user._id) });
  })
);

router.patch(
  "/:id/read",
  [param("id").isMongoId(), validateRequest],
  asyncHandler(async (req, res) => {
    const notification = await markNotificationRead(req.user._id, req.params.id);
    if (!notification) throw new ApiError(404, "Notification not found.");
    res.json({ notification });
  })
);

router.delete(
  "/:id",
  [param("id").isMongoId(), validateRequest],
  asyncHandler(async (req, res) => {
    const notification = await deleteNotification(req.user._id, req.params.id);
    if (!notification) throw new ApiError(404, "Notification not found.");
    res.status(204).end();
  })
);

export default router;
