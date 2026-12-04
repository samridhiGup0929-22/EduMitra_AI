import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { mock, test } from "node:test";
import { login, register } from "../src/controllers/authController.js";
import User from "../src/models/User.js";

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

function setTestSecret(t) {
  const previous = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only-secret-that-is-long-enough";
  t.after(() => {
    if (previous === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous;
  });
}

test("registration awaits save on the users collection used by login", async (t) => {
  setTestSecret(t);
  assert.equal(User.db, mongoose.connection);
  assert.equal(User.collection.collectionName, "users");

  let releaseSave;
  let savedUser;
  const saveStub = mock.method(User.prototype, "save", function save() {
    savedUser = this;
    return new Promise((resolve) => {
      releaseSave = () => resolve(this);
    });
  });
  t.after(() => saveStub.mock.restore());

  const response = createResponse();
  const next = (error) => {
    throw error;
  };
  const registration = register({
    body: {
      name: "Sanjay Gupta",
      email: "sanjay-registration-test@example.invalid",
      password: "test-password-123"
    }
  }, response, next);

  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(savedUser instanceof User, true);
  assert.equal(response.statusCode, undefined);
  releaseSave();
  await registration;

  assert.equal(response.statusCode, 201);
  assert.equal(response.body.user.name, "Sanjay Gupta");
  assert.equal(response.body.user.email, "sanjay-registration-test@example.invalid");
  assert.equal(typeof response.body.token, "string");
});

test("login looks up the user model's users collection and compares its stored hash", async (t) => {
  setTestSecret(t);
  const password = "test-password-123";
  const user = {
    id: new mongoose.Types.ObjectId().toString(),
    name: "Sanjay Gupta",
    email: "sanjay-registration-test@example.invalid",
    role: "student",
    password: await bcrypt.hash(password, 4)
  };
  let selectedFields;
  const findStub = mock.method(User, "findOne", (query) => ({
    select(fields) {
      selectedFields = fields;
      return Promise.resolve(user);
    }
  }));
  t.after(() => findStub.mock.restore());

  const response = createResponse();
  await login({
    body: { email: user.email, password }
  }, response, (error) => {
    throw error;
  });

  assert.deepEqual(findStub.mock.calls[0].arguments[0], { email: user.email });
  assert.equal(selectedFields, "+password");
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.user.id, user.id);
});

const testMongoUri = process.env.EDUMITRA_AUTH_TEST_MONGODB_URI;
test("MongoDB registration persists in the collection used by login", {
  skip: testMongoUri ? false : "Set EDUMITRA_AUTH_TEST_MONGODB_URI to a disposable auth-test database."
}, async (t) => {
  const uri = new URL(testMongoUri);
  const databaseName = decodeURIComponent(uri.pathname.replace(/^\/+/, ""));
  assert.match(databaseName, /^edumitra_auth_test(?:_|$)/);

  setTestSecret(t);
  const email = `auth-persistence-${randomUUID()}@example.invalid`;
  let connected = false;
  let createdUserId;
  try {
    await mongoose.connect(testMongoUri, { serverSelectionTimeoutMS: 10000 });
    connected = true;
    assert.equal(User.db, mongoose.connection);
    assert.equal(User.collection.collectionName, "users");

    const registrationResponse = createResponse();
    await register({
      body: { name: "Sanjay Gupta", email, password: "test-password-123" }
    }, registrationResponse, (error) => {
      throw error;
    });
    assert.equal(registrationResponse.statusCode, 201);
    createdUserId = registrationResponse.body.user.id;

    const persistedUser = await User.findOne({ email }).select("+password");
    assert.ok(persistedUser);
    assert.equal(persistedUser.id, createdUserId);
    assert.equal(persistedUser.name, "Sanjay Gupta");
    assert.equal(await bcrypt.compare("test-password-123", persistedUser.password), true);

    const loginResponse = createResponse();
    await login({
      body: { email, password: "test-password-123" }
    }, loginResponse, (error) => {
      throw error;
    });
    assert.equal(loginResponse.statusCode, 200);
    assert.equal(loginResponse.body.user.id, createdUserId);
  } finally {
    if (connected) {
      if (createdUserId) await User.deleteOne({ _id: createdUserId });
      await mongoose.disconnect();
    }
  }
});
