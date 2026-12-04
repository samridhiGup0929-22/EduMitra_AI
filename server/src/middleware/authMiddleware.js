import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User from "../models/User.js";
import { isDatabaseConnected } from "../config/db.js";
import { ApiError } from "./errorHandler.js";

const TOKEN_ISSUER = "edumitra-api";
const TOKEN_AUDIENCE = "edumitra-client";

export async function authenticateToken(req, res, next) {
  try {
    const authorization = req.get("authorization");
    const [scheme, token, extra] = authorization?.split(" ") ?? [];

    if (scheme !== "Bearer" || !token || extra) {
      throw new ApiError(401, "A valid bearer token is required.");
    }

    let claims;
    try {
      claims = jwt.verify(token, process.env.JWT_SECRET, {
        algorithms: ["HS256"],
        issuer: TOKEN_ISSUER,
        audience: TOKEN_AUDIENCE
      });
    } catch {
      throw new ApiError(401, "Invalid or expired token.");
    }

    if (
      typeof claims === "string" ||
      typeof claims.sub !== "string" ||
      !mongoose.isValidObjectId(claims.sub)
    ) {
      throw new ApiError(401, "Invalid or expired token.");
    }

    if (!isDatabaseConnected()) {
      throw new ApiError("Database is temporarily unavailable.", {
        status: 503,
        code: "database_unavailable"
      });
    }

    const user = await User.findById(claims.sub).select("_id name email role");
    if (!user) {
      throw new ApiError(401, "Invalid or expired token.");
    }

    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}
