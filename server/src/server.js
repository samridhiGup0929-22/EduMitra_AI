import "dotenv/config";
import mongoose from "mongoose";
import app from "./app.js";
import { connectDatabase, isDatabaseConnected } from "./config/db.js";
import { startStudioWorker } from "./services/studioWorker.js";

const initialDatabaseRetryMs = 1500;
const maxDatabaseRetryMs = 30_000;

const express = require("express");
const cors = require("cors");

const app = express();
app.use(cors());

function validateEnvironment() {
  const requiredVariables = ["MONGODB_URI", "JWT_SECRET"];
  const missingVariables = requiredVariables.filter((name) => !process.env[name]);

  if (missingVariables.length > 0) {
    throw new Error(`Missing required environment variables: ${missingVariables.join(", ")}`);
  }

  if (Buffer.byteLength(process.env.JWT_SECRET, "utf8") < 32) {
    throw new Error("JWT_SECRET must be at least 32 bytes long.");
  }

  if (process.env.PORT) {
    const port = Number(process.env.PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error("PORT must be an integer between 1 and 65535.");
    }

    if (process.env.PDF_MAX_UPLOAD_MB) {
      const maxUploadMb = Number(process.env.PDF_MAX_UPLOAD_MB);
      if (!Number.isInteger(maxUploadMb) || maxUploadMb < 1 || maxUploadMb > 50) {
        throw new Error("PDF_MAX_UPLOAD_MB must be an integer between 1 and 50.");
      }
    }
  }

  if (process.env.VOICE_MAX_UPLOAD_MB) {
    const maxVoiceUploadMb = Number(process.env.VOICE_MAX_UPLOAD_MB);
    if (!Number.isInteger(maxVoiceUploadMb) || maxVoiceUploadMb < 1 || maxVoiceUploadMb > 25) {
      throw new Error("VOICE_MAX_UPLOAD_MB must be an integer between 1 and 25.");
    }
  }
}

async function startServer() {
  validateEnvironment();
  const port = Number(process.env.PORT || 5000);
  const stopStudioWorker = startStudioWorker();
  const server = app.listen(port, () => {
    console.log(`EduMitra API listening on port ${port}.`);
  });

  let stopping = false;
  let retryTimer;
  let resolveRetry;

  mongoose.connection.on("disconnected", () => {
    console.error("MongoDB connection lost.");
  });

  mongoose.connection.on("connected", () => {
    console.log("MongoDB connected.");
  });

  async function connectWithRetry() {
    let retryDelayMs = initialDatabaseRetryMs;
    while (!stopping && !isDatabaseConnected()) {
      try {
        await connectDatabase();
      } catch (error) {
        if (stopping) return;
        console.error(
          `MongoDB connection attempt failed (${error?.name || "Error"}); retrying in ${retryDelayMs}ms.`
        );
        await new Promise((resolve) => {
          resolveRetry = resolve;
          retryTimer = setTimeout(resolve, retryDelayMs);
        });
        retryDelayMs = Math.min(retryDelayMs * 2, maxDatabaseRetryMs);
      }
    }
  }
  const databaseConnectionTask = connectWithRetry();

  async function shutdown(signal) {
    console.log(`${signal} received; shutting down.`);
    stopping = true;
    clearTimeout(retryTimer);
    resolveRetry?.();
    await stopStudioWorker();
    await databaseConnectionTask;
    server.close(async (serverError) => {
      if (serverError) {
        console.error("Failed to close the HTTP server:", serverError);
        process.exitCode = 1;
      }

      try {
        await mongoose.disconnect();
      } catch (error) {
        console.error("Failed to disconnect from MongoDB:", error);
        process.exitCode = 1;
      }
    });
  }

  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}

startServer().catch((error) => {
  console.error("Failed to start EduMitra API:", error);
  process.exitCode = 1;
});
