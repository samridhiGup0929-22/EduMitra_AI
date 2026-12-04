import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { once } from "node:events";
import mongoose from "mongoose";
import { mock, test } from "node:test";
import app from "../src/app.js";
import { authenticateToken } from "../src/middleware/authMiddleware.js";
import { errorHandler } from "../src/middleware/errorHandler.js";
import StudioProject from "../src/models/StudioProject.js";
import User from "../src/models/User.js";
import { startStudioWorker } from "../src/services/studioWorker.js";

function createResponse() {
  return {
    statusCode: undefined,
    body: undefined,
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

test("health reports the current Mongoose connection state", async (t) => {
  const previousReadyState = mongoose.connection.readyState;
  mongoose.connection.readyState = 0;
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    mongoose.connection.readyState = previousReadyState;
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  });

  const disconnected = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
  assert.equal(disconnected.status, 503);
  assert.deepEqual(await disconnected.json(), {
    status: "unavailable",
    database: "disconnected"
  });

  mongoose.connection.readyState = 1;
  const connected = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
  assert.equal(connected.status, 200);
  assert.deepEqual(await connected.json(), {
    status: "ok",
    database: "connected"
  });
});

test("authenticated database requests return 503 before querying during disconnect", async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  const previousReadyState = mongoose.connection.readyState;
  process.env.JWT_SECRET = "test-only-database-unavailable-secret";
  mongoose.connection.readyState = 0;
  t.after(() => {
    mongoose.connection.readyState = previousReadyState;
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const userLookup = mock.method(User, "findById");
  t.after(() => userLookup.mock.restore());
  const token = jwt.sign({}, process.env.JWT_SECRET, {
    algorithm: "HS256",
    subject: "0123456789abcdef01234567",
    issuer: "edumitra-api",
    audience: "edumitra-client",
    expiresIn: "1m"
  });
  const request = { get: () => `Bearer ${token}` };
  let receivedError;
  await authenticateToken(request, {}, (error) => {
    receivedError = error;
  });

  assert.equal(receivedError.status, 503);
  assert.equal(receivedError.code, "database_unavailable");
  assert.equal(userLookup.mock.calls.length, 0);
});

test("MongoDB selection failures return a controlled 503 response", () => {
  const response = createResponse();
  errorHandler({ name: "MongoServerSelectionError", message: "private connection detail" }, {}, response, () => {});

  assert.equal(response.statusCode, 503);
  assert.deepEqual(response.body, {
    error: "Database is temporarily unavailable.",
    code: "database_unavailable"
  });
});

test("Mongoose buffering timeouts return a controlled 503 response", () => {
  const response = createResponse();
  errorHandler({ name: "MongooseError", message: "Operation users.findById() buffering timed out" }, {}, response, () => {});

  assert.equal(response.statusCode, 503);
  assert.equal(response.body.code, "database_unavailable");
});

test("Studio worker pauses database polling and resumes after reconnection", async (t) => {
  const previousReadyState = mongoose.connection.readyState;
  mongoose.connection.readyState = 0;
  let resolveFirstPoll;
  const firstPoll = new Promise((resolve) => {
    resolveFirstPoll = resolve;
  });
  let resolveQueueLookup;
  const queueLookup = new Promise((resolve) => {
    resolveQueueLookup = resolve;
  });
  const expiredJobsUpdate = mock.method(StudioProject, "updateMany", async (...args) => {
    resolveFirstPoll(args);
    return {};
  });
  const queuedProjectLookup = mock.method(StudioProject, "findOneAndUpdate", async (...args) => {
    resolveQueueLookup(args);
    return null;
  });
  t.after(() => {
    mongoose.connection.readyState = previousReadyState;
    expiredJobsUpdate.mock.restore();
    queuedProjectLookup.mock.restore();
  });

  const stopWorker = startStudioWorker();
  t.after(stopWorker);
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(expiredJobsUpdate.mock.calls.length, 0);

  mongoose.connection.readyState = 1;
  mongoose.connection.emit("connected");
  await Promise.all([firstPoll, queueLookup]);
  assert.equal(expiredJobsUpdate.mock.calls.length, 1);
  assert.equal(queuedProjectLookup.mock.calls.length, 1);
});
