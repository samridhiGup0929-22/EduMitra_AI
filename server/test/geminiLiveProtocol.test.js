import assert from "node:assert/strict";
import test from "node:test";
import {
  processLiveServerMessage,
  sanitizeLiveCloseReason
} from "../../client/dashboard/src/services/geminiLiveProtocol.js";

test("live WebSocket close reasons are bounded and redact credential-like values", () => {
  const reason = "failed access_token=hidden auth_tokens/hidden-key api_key=hidden";
  const sanitized = sanitizeLiveCloseReason(reason);

  assert.equal(sanitized.includes("hidden"), false);
  assert.equal(sanitized.length <= 160, true);
});

test("live protocol reports interruptions, transcripts, audio, resumption and turn completion", () => {
  const events = [];
  processLiveServerMessage({
    sessionResumptionUpdate: { newHandle: "resume-handle" },
    serverContent: {
      interrupted: true,
      inputTranscription: { text: "What is inheritance?" },
      outputTranscription: { text: "A child class reuses behavior." },
      modelTurn: { parts: [{ inlineData: { data: "cpcm" } }] },
      turnComplete: true
    }
  }, {
    onResumeHandle: (handle) => events.push(["resume", handle]),
    onInterrupted: () => events.push(["interrupted"]),
    onInputTranscript: (text) => events.push(["input", text]),
    onOutputTranscript: (text) => events.push(["output", text]),
    onAudio: (data) => events.push(["audio", data]),
    onTurnComplete: () => events.push(["complete"])
  });

  assert.deepEqual(events, [
    ["resume", "resume-handle"],
    ["interrupted"],
    ["input", "What is inheritance?"],
    ["output", "A child class reuses behavior."],
    ["audio", "cpcm"],
    ["complete"]
  ]);
});
