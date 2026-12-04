import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import test from "node:test";
import ffmpegPath from "ffmpeg-static";
import {
  composeGeneratedVideo,
  createStoryboardSlides,
  renderStoryboardVideo
} from "../src/services/studioRenderer.js";
import { getMediaStream, putMediaFile } from "../src/services/mediaStorage.js";

const execFileAsync = promisify(execFile);

function createSilentWav(durationSeconds = 1) {
  const sampleRate = 8000;
  const dataSize = sampleRate * durationSeconds * 2;
  const wav = Buffer.alloc(44 + dataSize);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + dataSize, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(dataSize, 40);
  return wav;
}

test("Studio renderer creates and decodes a real storyboard MP4", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "edumitra-studio-render-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));

  const project = {
    title: "Java Inheritance",
    topic: "Inheritance in Java",
    targetDurationMinutes: 1,
    scenes: [
      {
        heading: "What is inheritance?",
        narration: "Inheritance lets a class reuse another class.",
        visualDescription: "A parent class and a child class.",
        keyPoints: ["Reuse behavior", "Build class hierarchies"]
      },
      {
        heading: "How it works",
        narration: "A child class extends a parent class.",
        visualDescription: "A child class connected to its parent.",
        keyPoints: ["Use the extends keyword"]
      },
      {
        heading: "Why use it?",
        narration: "Inheritance can reduce repeated code.",
        visualDescription: "Shared behavior used by multiple classes.",
        keyPoints: ["Reuse code", "Keep related types together"]
      }
    ]
  };
  const slides = await createStoryboardSlides(project, directory);
  const narrationAudio = project.scenes.map(() => createSilentWav());
  const outputPath = join(directory, "lesson.mp4");

  const result = await renderStoryboardVideo({
    project,
    narrationAudio,
    slides,
    directory,
    outputPath
  });

  const video = await readFile(outputPath);
  assert.equal(result.durationSeconds, 3);
  assert.equal(result.width, 1280);
  assert.equal(result.height, 720);
  assert.ok(video.length > 4096);
  assert.equal(video.toString("ascii", 4, 8), "ftyp");

  const portraitPath = join(directory, "portrait-lesson.mp4");
  const portraitResult = await renderStoryboardVideo({
    project,
    narrationAudio,
    slides: await createStoryboardSlides(project, directory, { aspectRatio: "9:16" }),
    directory,
    outputPath: portraitPath,
    aspectRatio: "9:16",
    subtitlesEnabled: true,
    backgroundMusicEnabled: true
  });
  const portraitVideo = await readFile(portraitPath);
  assert.equal(portraitResult.width, 720);
  assert.equal(portraitResult.height, 1280);
  assert.ok(portraitVideo.length > 4096);
  assert.equal(portraitVideo.toString("ascii", 4, 8), "ftyp");

  const generatedClipPath = join(directory, "generated-video.mp4");
  const generatedResult = await composeGeneratedVideo({
    clips: [outputPath, outputPath, outputPath],
    scenes: project.scenes,
    durations: [1, 1, 1],
    directory,
    outputPath: generatedClipPath,
    aspectRatio: "1:1",
    subtitlesEnabled: true,
    backgroundMusicEnabled: true,
    narrationEnabled: true
  });
  const generatedVideo = await readFile(generatedClipPath);
  assert.equal(generatedResult.width, 720);
  assert.equal(generatedResult.height, 720);
  assert.equal(generatedResult.durationSeconds, 3);
  assert.ok(generatedVideo.length > 4096);
  assert.equal(generatedVideo.toString("ascii", 4, 8), "ftyp");

  const silentClipPath = join(directory, "video-only.mp4");
  await execFileAsync(ffmpegPath, [
    "-hide_banner",
    "-loglevel", "error",
    "-y",
    "-f", "lavfi",
    "-i", "color=c=black:s=320x240:d=1",
    "-an",
    "-c:v", "libx264",
    "-pix_fmt", "yuv420p",
    silentClipPath
  ]);
  const silentCompositionPath = join(directory, "generated-video-with-music.mp4");
  await composeGeneratedVideo({
    clips: [silentClipPath],
    scenes: project.scenes.slice(0, 1),
    durations: [1],
    directory,
    outputPath: silentCompositionPath,
    aspectRatio: "16:9",
    backgroundMusicEnabled: true,
    narrationEnabled: false
  });
  const silentComposition = await readFile(silentCompositionPath);
  assert.ok(silentComposition.length > 4096);
  assert.equal(silentComposition.toString("ascii", 4, 8), "ftyp");

  const previousProvider = process.env.MEDIA_STORAGE_PROVIDER;
  const previousDirectory = process.env.MEDIA_STORAGE_DIR;
  process.env.MEDIA_STORAGE_PROVIDER = "local";
  process.env.MEDIA_STORAGE_DIR = join(directory, "private-media");
  t.after(() => {
    if (previousProvider === undefined) delete process.env.MEDIA_STORAGE_PROVIDER;
    else process.env.MEDIA_STORAGE_PROVIDER = previousProvider;
    if (previousDirectory === undefined) delete process.env.MEDIA_STORAGE_DIR;
    else process.env.MEDIA_STORAGE_DIR = previousDirectory;
  });

  const mediaKey = "studio/0123456789abcdef01234567/lesson.mp4";
  assert.equal(await putMediaFile(mediaKey, outputPath, "video/mp4"), video.length);
  const storedVideo = await getMediaStream(mediaKey);
  const chunks = [];
  for await (const chunk of storedVideo.stream) chunks.push(chunk);
  assert.equal(storedVideo.sizeBytes, video.length);
  assert.deepEqual(Buffer.concat(chunks), video);
});
