import mongoose from "mongoose";

const unavailableMongoErrorNames = new Set([
  "MongoNetworkError",
  "MongoNetworkTimeoutError",
  "MongoNotConnectedError",
  "MongoServerSelectionError",
  "MongoTopologyClosedError",
  "MongooseServerSelectionError"
]);
const unavailableNetworkCodes = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "EAI_AGAIN",
  "ENOTFOUND",
  "ESERVFAIL",
  "ETIMEDOUT"
]);

export function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}

export function isDatabaseUnavailableError(error) {
  let current = error;
  for (let depth = 0; current && depth < 5; depth += 1, current = current.cause) {
    if (
      unavailableMongoErrorNames.has(current.name) ||
      unavailableNetworkCodes.has(current.code) ||
      (current.name === "MongooseError" && /buffering timed out/i.test(current.message))
    ) {
      return true;
    }
  }
  return false;
}

let connectionErrorListenerAttached = false;

export async function connectDatabase() {
  if (!connectionErrorListenerAttached) {
    mongoose.connection.on("error", (error) => {
      console.error("MongoDB connection error:", error?.name || "Error");
    });
    connectionErrorListenerAttached = true;
  }

  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000
  });
}
