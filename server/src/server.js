import "dotenv/config";
import mongoose from "mongoose";
import app from "./app.js";
import { connectDatabase } from "./config/db.js";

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
  }
}

async function startServer() {
  validateEnvironment();
  await connectDatabase();

  app.locals.databaseConnected = true;
  const port = Number(process.env.PORT || 5000);
  const server = app.listen(port, () => {
    console.log(`EduMitra API listening on port ${port}.`);
  });

  mongoose.connection.on("disconnected", () => {
    app.locals.databaseConnected = false;
    console.error("MongoDB connection lost.");
  });

  mongoose.connection.on("connected", () => {
    app.locals.databaseConnected = true;
    console.log("MongoDB connected.");
  });

  async function shutdown(signal) {
    console.log(`${signal} received; shutting down.`);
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
