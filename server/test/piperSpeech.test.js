import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventEmitter } from "node:events";
import { Writable } from "node:stream";
import { mock, test } from "node:test";
import { synthesizeWithPiper } from "../src/services/piperSpeech.js";

function createWav() {
  const wav = Buffer.alloc(60);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(52, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(16, 40);
  return wav;
}

test("Piper narration requires a configured local voice model", async (t) => {
  const previous = process.env.PIPER_VOICE_EN_DEFAULT;
  delete process.env.PIPER_VOICE_EN_DEFAULT;
  t.after(() => {
    if (previous === undefined) delete process.env.PIPER_VOICE_EN_DEFAULT;
    else process.env.PIPER_VOICE_EN_DEFAULT = previous;
  });

  await assert.rejects(
    synthesizeWithPiper({
      text: "A short narration sentence.",
      language: "en",
      outputPath: join(tmpdir(), "unused-piper-output.wav")
    }),
    (error) => error.status === 503 && error.code === "local_tts_not_configured"
  );
});

test("Piper receives narration over stdin and its WAV output is validated", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "edumitra-piper-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const modelPath = join(directory, "voice.onnx");
  const outputPath = join(directory, "narration.wav");
  await writeFile(modelPath, "test model placeholder");

  const previousModel = process.env.PIPER_VOICE_EN_DEFAULT;
  process.env.PIPER_VOICE_EN_DEFAULT = modelPath;
  t.after(() => {
    if (previousModel === undefined) delete process.env.PIPER_VOICE_EN_DEFAULT;
    else process.env.PIPER_VOICE_EN_DEFAULT = previousModel;
  });

  const narration = "Explain how plants make food.";
  let receivedText = "";
  let capturedArguments = [];
  const spawnProcess = mock.fn((executable, args) => {
    assert.equal(executable, "test-piper");
    capturedArguments = args;
    const child = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stderr.resume = () => {};
    child.stdin = new Writable({
      write(chunk, encoding, callback) {
        receivedText += chunk.toString();
        callback();
      },
      final(callback) {
        writeFile(outputPath, createWav())
          .then(() => {
            callback();
            setImmediate(() => child.emit("close", 0));
          })
          .catch(callback);
      }
    });
    child.kill = () => {};
    return child;
  });

  const result = await synthesizeWithPiper({
    text: narration,
    language: "en",
    voice: "default",
    outputPath,
    executable: "test-piper",
    spawnProcess
  });

  assert.equal(receivedText, narration);
  assert.deepEqual(capturedArguments, ["--model", modelPath, "--output_file", outputPath]);
  assert.equal(result.toString("ascii", 0, 4), "RIFF");
  assert.equal(spawnProcess.mock.calls.length, 1);
});
