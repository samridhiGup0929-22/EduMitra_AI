import assert from "node:assert/strict";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import test from "node:test";
import studioRoutes from "../src/routes/studioRoutes.js";
import User from "../src/models/User.js";
import { errorHandler } from "../src/middleware/errorHandler.js";

test("Studio capability and generation routes require a valid bearer token", async (t) => {
  const app = express();
  app.use(express.json());
  app.use("/api/studio/projects", studioRoutes);
  app.use(errorHandler);

  const server = app.listen(0);
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();

  for (const [path, options] of [
    ["/api/studio/projects/video-capabilities", {}],
    ["/api/studio/projects/video-jobs", { method: "POST" }]
  ]) {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, options);
    assert.equal(response.status, 401);
    assert.match((await response.json()).error, /bearer token/i);
  }
});

test("authenticated Studio estimate route rejects unsupported settings before provider calls", async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  const previousReadyState = mongoose.connection.readyState;
  const previousFindById = User.findById;
  const secret = "test-studio-jwt-secret-with-at-least-32-bytes";
  const userId = "111111111111111111111111";
  process.env.JWT_SECRET = secret;
  mongoose.connection.readyState = 1;
  User.findById = () => ({
    select: async () => ({ _id: userId, name: "Test", email: "test@example.com", role: "student" })
  });
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
    mongoose.connection.readyState = previousReadyState;
    User.findById = previousFindById;
  });

  const app = express();
  app.use(express.json());
  app.use("/api/studio/projects", studioRoutes);
  app.use(errorHandler);

  const server = app.listen(0);
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));
  await new Promise((resolve) => server.once("listening", resolve));
  const token = jwt.sign({}, secret, {
    subject: userId,
    issuer: "edumitra-api",
    audience: "edumitra-client",
    expiresIn: "5m"
  });
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/studio/projects/video-estimate`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ durationSeconds: 6, resolution: "invalid", unexpected: true })
  });

  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /validation/i);
});
