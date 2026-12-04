import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { mock, test } from "node:test";
import { deleteMedia, getMedia, putMedia } from "../src/services/mediaStorage.js";
import {
  createLiveVoiceToken,
  isSupportedAudio,
  saveLiveVoiceTurn,
  signLiveResumeHandle
} from "../src/services/voiceService.js";
import VoiceConversation from "../src/models/VoiceConversation.js";
import UserPreferences from "../src/models/UserPreferences.js";

test("voice uploads require supported audio signatures", () => {
  const webm = Buffer.alloc(128);
  Buffer.from([0x1a, 0x45, 0xdf, 0xa3]).copy(webm);
  assert.equal(isSupportedAudio({ buffer: webm, mimetype: "audio/webm" }), true);
  assert.equal(isSupportedAudio({ buffer: webm, mimetype: "audio/wav" }), false);
  assert.equal(isSupportedAudio({ buffer: Buffer.alloc(16), mimetype: "audio/webm" }), false);
  assert.equal(isSupportedAudio(null), false);
});

test("live transcripts are saved without raw audio to the authenticated user's conversation", async (t) => {
  const userId = "0123456789abcdef01234567";
  const conversationId = "abcdef0123456789abcdef01";
  const preferencesStub = mock.method(UserPreferences, "findOne", async () => ({
    privacy: { aiDataRetention: true }
  }));
  const conversation = {
    id: conversationId,
    messages: [],
    async save() {}
  };
  const findStub = mock.method(VoiceConversation, "findOne", async (query) => {
    assert.deepEqual(query, { _id: conversationId, userId });
    return conversation;
  });
  t.after(() => preferencesStub.mock.restore());
  t.after(() => findStub.mock.restore());

  const result = await saveLiveVoiceTurn(userId, {
    language: "hinglish",
    conversationId,
    transcript: "Inheritance kya hota hai?",
    reply: "A child class can reuse a parent class's behavior."
  });

  assert.equal(result.retained, true);
  assert.equal(result.conversationId, conversationId);
  assert.equal(conversation.messages.length, 1);
  assert.deepEqual(conversation.messages[0], {
    transcript: "Inheritance kya hota hai?",
    reply: "A child class can reuse a parent class's behavior.",
    language: "hinglish"
  });
  assert.equal("audioKey" in conversation.messages[0], false);
  assert.equal(findStub.mock.calls.length, 1);
});

test("live resumption tokens are signed and scoped to their authenticated user", async (t) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only-live-resumption-secret";
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });

  const token = signLiveResumeHandle("0123456789abcdef01234567", "provider-resume-handle");
  await assert.rejects(
    createLiveVoiceToken("abcdef0123456789abcdef01", { language: "en", resumeToken: token }),
    (error) => error.status === 400 && /resume token is invalid/.test(error.message)
  );
});

test("local media storage keeps generated audio private and supports cleanup", async (t) => {
  const previousProvider = process.env.MEDIA_STORAGE_PROVIDER;
  const previousDirectory = process.env.MEDIA_STORAGE_DIR;
  const directory = await mkdtemp(resolve(tmpdir(), "edumitra-media-test-"));
  process.env.MEDIA_STORAGE_PROVIDER = "local";
  process.env.MEDIA_STORAGE_DIR = directory;
  t.after(async () => {
    if (previousProvider === undefined) delete process.env.MEDIA_STORAGE_PROVIDER;
    else process.env.MEDIA_STORAGE_PROVIDER = previousProvider;
    if (previousDirectory === undefined) delete process.env.MEDIA_STORAGE_DIR;
    else process.env.MEDIA_STORAGE_DIR = previousDirectory;
    await rm(directory, { recursive: true, force: true });
  });

  const audio = Buffer.from("private audio bytes");
  await putMedia("voice/0123456789abcdef01234567/turn.wav", audio, "audio/wav");
  assert.deepEqual(await getMedia("voice/0123456789abcdef01234567/turn.wav"), audio);
  await deleteMedia("voice/0123456789abcdef01234567/turn.wav");
  await assert.rejects(
    getMedia("voice/0123456789abcdef01234567/turn.wav"),
    (error) => error.status === 404
  );
  await assert.rejects(
    putMedia("../escaped.wav", audio, "audio/wav"),
    (error) => error.status === 400
  );
});
