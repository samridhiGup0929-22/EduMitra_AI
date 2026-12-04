import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { writeFile } from "node:fs/promises";
import ffmpegPath from "ffmpeg-static";
import sharp from "sharp";

const execFileAsync = promisify(execFile);
const framesPerSecond = 30;

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function wrapText(value, maxLength, maxLines) {
  const words = String(value).split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > maxLength && line) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) break;
    } else {
      line = next;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

function svgLines(lines, { x, y, fontSize, fill, fontWeight = 400, lineHeight }) {
  return lines.map((line, index) =>
    `<text x="${x}" y="${y + index * lineHeight}" font-family="Noto Sans Devanagari, Nirmala UI, Arial, sans-serif" font-size="${fontSize}" font-weight="${fontWeight}" fill="${fill}">${escapeXml(line)}</text>`
  ).join("");
}

function createSceneSvg(project, scene, index, total, aspectRatio) {
  const portrait = aspectRatio === "9:16";
  const width = portrait ? 720 : 1280;
  const height = portrait ? 1280 : 720;
  const headingLines = wrapText(scene.heading, portrait ? 24 : 34, portrait ? 4 : 2);
  const pointLines = scene.keyPoints.flatMap((point) =>
    wrapText(`- ${point}`, portrait ? 32 : 52, 2)
  ).slice(0, 6);
  const heading = svgLines(headingLines, {
    x: portrait ? 64 : 112,
    y: portrait ? 260 : 190,
    fontSize: portrait ? 44 : 56,
    fill: "#f8fafc",
    fontWeight: 700,
    lineHeight: portrait ? 60 : 72
  });
  const points = svgLines(pointLines, {
    x: portrait ? 76 : 128,
    y: portrait ? 520 : 380,
    fontSize: portrait ? 24 : 30,
    fill: "#dbeafe",
    lineHeight: portrait ? 42 : 48
  });
  const descriptionLines = wrapText(scene.visualDescription, portrait ? 52 : 74, portrait ? 3 : 2);
  const description = svgLines(descriptionLines, {
    x: portrait ? 64 : 112,
    y: portrait ? 860 : 670,
    fontSize: 18,
    fill: "#cbd5e1",
    lineHeight: 24
  });
  const title = svgLines(wrapText(project.title || project.topic, portrait ? 32 : 60, 2), {
    x: portrait ? 64 : 112,
    y: portrait ? 154 : 158,
    fontSize: portrait ? 20 : 21,
    fill: "#c7d2fe",
    lineHeight: 28
  });
  const card = portrait
    ? '<rect x="28" y="48" width="664" height="1184" rx="36" fill="#0f172a" opacity=".56" stroke="#64748b" stroke-opacity=".5"/>'
    : '<rect x="76" y="78" width="1128" height="564" rx="36" fill="#0f172a" opacity=".56" stroke="#64748b" stroke-opacity=".5"/>';
  const circle = portrait
    ? '<circle cx="580" cy="180" r="120" fill="#6366f1" opacity=".16"/><circle cx="580" cy="180" r="80" fill="none" stroke="#a5b4fc" stroke-width="2" opacity=".35"/>'
    : '<circle cx="1080" cy="170" r="220" fill="#6366f1" opacity=".16"/><circle cx="1100" cy="170" r="145" fill="none" stroke="#a5b4fc" stroke-width="2" opacity=".35"/>';
  return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="background" x1="0" x2="1" y1="0" y2="1">
        <stop offset="0%" stop-color="#111827"/>
        <stop offset="100%" stop-color="#312e81"/>
      </linearGradient>
      <linearGradient id="accent" x1="0" x2="1">
        <stop offset="0%" stop-color="#818cf8"/>
        <stop offset="100%" stop-color="#2dd4bf"/>
      </linearGradient>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#background)"/>
    ${circle}
    ${card}
    <rect x="${portrait ? 64 : 112}" y="${portrait ? 108 : 116}" width="120" height="8" rx="4" fill="url(#accent)"/>
    ${title}
    ${heading}
    ${points}
    ${description}
    <text x="${portrait ? 64 : 112}" y="${portrait ? 1188 : 604}" font-family="Arial, sans-serif" font-size="16" fill="#94a3b8">SCENE ${index + 1} / ${total} · EDUMITRA AI</text>
  </svg>`;
}

function getWavDuration(audio) {
  if (audio.length < 44 || audio.toString("ascii", 0, 4) !== "RIFF" || audio.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("The speech provider returned invalid WAV audio.");
  }
  let offset = 12;
  let byteRate = 0;
  let dataSize = 0;
  while (offset + 8 <= audio.length) {
    const chunkName = audio.toString("ascii", offset, offset + 4);
    const chunkSize = audio.readUInt32LE(offset + 4);
    if (chunkName === "fmt " && chunkSize >= 16) byteRate = audio.readUInt32LE(offset + 16);
    if (chunkName === "data") {
      dataSize = chunkSize;
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }
  if (!byteRate || !dataSize) throw new Error("The speech provider returned incomplete WAV audio.");
  const duration = dataSize / byteRate;
  if (!Number.isFinite(duration) || duration < 0.5 || duration > 90) {
    throw new Error("A narration segment has an unsupported duration.");
  }
  return duration;
}

async function runFfmpeg(arguments_, cwd) {
  if (!ffmpegPath) throw new Error("The bundled video renderer is unavailable.");
  try {
    await execFileAsync(ffmpegPath, arguments_, {
      cwd,
      windowsHide: true,
      timeout: 10 * 60 * 1000,
      maxBuffer: 1024 * 1024
    });
  } catch (error) {
    throw new Error("The video renderer could not process the generated media.", { cause: error });
  }
}

export async function composeGeneratedVideo({
  clips,
  scenes,
  durations,
  directory,
  outputPath,
  aspectRatio,
  subtitlesEnabled = false,
  backgroundMusicEnabled = false,
  narrationEnabled = false
}) {
  if (!clips.length || clips.length !== scenes.length || clips.length !== durations.length) {
    throw new Error("Every generated scene must have one valid video clip.");
  }
  const portrait = aspectRatio === "9:16";
  const square = aspectRatio === "1:1";
  const width = square ? 720 : portrait ? 720 : 1280;
  const height = square ? 720 : portrait ? 1280 : 720;
  const normalizedClips = [];

  for (let index = 0; index < clips.length; index += 1) {
    const normalizedPath = `normalized-${index}.mp4`;
    const videoFilters = [
      `scale=${width}:${height}:force_original_aspect_ratio=increase`,
      `crop=${width}:${height}`,
      "setsar=1"
    ];
    if (subtitlesEnabled && scenes[index].narration) {
      const subtitlePath = `generated-captions-${index}.srt`;
      await writeFile(
        join(directory, subtitlePath),
        createSceneSubtitles(scenes[index].narration, durations[index]),
        "utf8"
      );
      videoFilters.push(
        `subtitles=${subtitlePath}:force_style='FontName=Arial,FontSize=${portrait ? 30 : 24},Outline=1,Shadow=0,MarginV=${portrait ? 64 : 32}'`
      );
    }
    videoFilters.push("fade=t=in:st=0:d=0.2");
    videoFilters.push(`fade=t=out:st=${Math.max(0, durations[index] - 0.2).toFixed(3)}:d=0.2`);
    videoFilters.push("format=yuv420p");
    await runFfmpeg([
      "-hide_banner",
      "-loglevel", "error",
      "-y",
      "-i", clips[index],
      "-vf", videoFilters.join(","),
      "-t", durations[index].toFixed(3),
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      "-ar", "44100",
      "-movflags", "+faststart",
      normalizedPath
    ], directory);
    normalizedClips.push(normalizedPath);
  }

  await writeFile(
    join(directory, "generated-clips.txt"),
    `${normalizedClips.map((name) => `file '${name}'`).join("\n")}\n`
  );
  const trackPath = backgroundMusicEnabled ? join(directory, "generated-track.mp4") : outputPath;
  await runFfmpeg([
    "-hide_banner",
    "-loglevel", "error",
    "-y",
    "-f", "concat",
    "-safe", "0",
    "-i", "generated-clips.txt",
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    "-ar", "44100",
    "-movflags", "+faststart",
    trackPath
  ], directory);

  const durationSeconds = durations.reduce((sum, duration) => sum + duration, 0);
  if (backgroundMusicEnabled) {
    await runFfmpeg([
      "-hide_banner",
      "-loglevel", "error",
      "-y",
      "-i", trackPath,
      "-f", "lavfi",
      "-i", `anullsrc=channel_layout=stereo:sample_rate=44100:duration=${durationSeconds.toFixed(3)}`,
      "-f", "lavfi",
      "-i", `sine=frequency=261.63:sample_rate=44100:duration=${durationSeconds.toFixed(3)}`,
      "-f", "lavfi",
      "-i", `sine=frequency=329.63:sample_rate=44100:duration=${durationSeconds.toFixed(3)}`,
      "-f", "lavfi",
      "-i", `sine=frequency=392:sample_rate=44100:duration=${durationSeconds.toFixed(3)}`,
      "-filter_complex",
      `${narrationEnabled ? "[0:a]" : "[1:a]"}anull[base];[2:a]volume=0.025[m1];[3:a]volume=0.018[m2];[4:a]volume=0.012[m3];[m1][m2][m3]amix=inputs=3:duration=longest:normalize=0[music];[base][music]amix=inputs=2:duration=first:weights='1 0.12':normalize=0[aout]`,
      "-map", "0:v:0",
      "-map", "[aout]",
      "-c:v", "copy",
      "-c:a", "aac",
      "-shortest",
      "-movflags", "+faststart",
      outputPath
    ], directory);
  }
  await runFfmpeg(["-hide_banner", "-loglevel", "error", "-i", outputPath, "-f", "null", "-"], directory);
  return { durationSeconds, width, height };
}

export async function createStoryboardSlides(project, directory, { aspectRatio = "16:9" } = {}) {
  const slides = [];
  for (let index = 0; index < project.scenes.length; index += 1) {
    const imagePath = `scene-${index}.png`;
    await sharp(Buffer.from(createSceneSvg(
      project,
      project.scenes[index],
      index,
      project.scenes.length,
      aspectRatio
    )))
      .png()
      .toFile(join(directory, imagePath));
    slides.push(imagePath);
  }
  return slides;
}

function captionChunks(text, maxLength = 72) {
  const words = text.trim().split(/\s+/);
  const chunks = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length > maxLength && line) {
      chunks.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) chunks.push(line);
  return chunks;
}

function formatSrtTime(seconds) {
  const milliseconds = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(milliseconds / 3_600_000);
  const minutes = Math.floor((milliseconds % 3_600_000) / 60_000);
  const wholeSeconds = Math.floor((milliseconds % 60_000) / 1000);
  const remainder = milliseconds % 1000;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(wholeSeconds).padStart(2, "0")},${String(remainder).padStart(3, "0")}`;
}

function createSceneSubtitles(text, durationSeconds) {
  const chunks = captionChunks(text);
  const totalCharacters = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  let elapsed = 0;
  return chunks.map((chunk, index) => {
    const start = elapsed;
    elapsed = index === chunks.length - 1
      ? durationSeconds
      : elapsed + durationSeconds * (chunk.length / totalCharacters);
    const safeText = chunk.replaceAll("<", "‹").replaceAll(">", "›");
    return `${index + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(elapsed)}\n${safeText}\n`;
  }).join("\n");
}

export async function renderStoryboardVideo({
  project,
  narrationAudio,
  slides,
  directory,
  outputPath,
  aspectRatio = "16:9",
  subtitlesEnabled = true,
  backgroundMusicEnabled = false
}) {
  if (
    narrationAudio.length !== project.scenes.length ||
    narrationAudio.length < 3 ||
    slides.length !== project.scenes.length
  ) {
    throw new Error("Every storyboard scene must have an animation and generated narration.");
  }
  const durations = narrationAudio.map(getWavDuration);
  const totalDuration = durations.reduce((sum, duration) => sum + duration, 0);
  if (totalDuration > project.targetDurationMinutes * 60 * 1.5) {
    throw new Error("Generated narration exceeds the selected video duration.");
  }
  const portrait = aspectRatio === "9:16";
  const width = portrait ? 720 : 1280;
  const height = portrait ? 1280 : 720;

  const clipNames = [];
  for (let index = 0; index < project.scenes.length; index += 1) {
    const imagePath = slides[index];
    const audioPath = `narration-${index}.wav`;
    const clipPath = `clip-${index}.mp4`;
    await writeFile(join(directory, audioPath), narrationAudio[index]);
    const videoFilters = [
      `zoompan=z='min(zoom+0.0007,1.08)':d=1:s=${width}x${height}:fps=30`
    ];
    if (subtitlesEnabled) {
      const subtitlePath = `captions-${index}.srt`;
      await writeFile(
        join(directory, subtitlePath),
        createSceneSubtitles(project.scenes[index].narration, durations[index]),
        "utf8"
      );
      videoFilters.push(
        `subtitles=${subtitlePath}:force_style='FontName=Arial,FontSize=${portrait ? 30 : 24},Outline=1,Shadow=0,MarginV=${portrait ? 64 : 32}'`
      );
    }
    videoFilters.push("fade=t=in:st=0:d=0.25");
    videoFilters.push(`fade=t=out:st=${Math.max(0, durations[index] - 0.25).toFixed(3)}:d=0.25`);
    videoFilters.push("format=yuv420p");
    await runFfmpeg([
      "-hide_banner",
      "-loglevel", "error",
      "-y",
      "-loop", "1",
      "-framerate", String(framesPerSecond),
      "-i", imagePath,
      "-i", audioPath,
      "-vf", videoFilters.join(","),
      "-t", durations[index].toFixed(3),
      "-shortest",
      "-r", String(framesPerSecond),
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      "-ar", "44100",
      "-b:a", "128k",
      "-movflags", "+faststart",
      clipPath
    ], directory);
    clipNames.push(clipPath);
  }

  await writeFile(
    join(directory, "clips.txt"),
    `${clipNames.map((name) => `file '${name}'`).join("\n")}\n`
  );
  const videoTrackPath = backgroundMusicEnabled
    ? join(directory, "lesson-video-track.mp4")
    : outputPath;
  await runFfmpeg([
    "-hide_banner",
    "-loglevel", "error",
    "-y",
    "-f", "concat",
    "-safe", "0",
    "-i", "clips.txt",
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    "-ar", "44100",
    "-movflags", "+faststart",
    videoTrackPath
  ], directory);
  if (backgroundMusicEnabled) {
    const noteInputs = [261.63, 329.63, 392].flatMap((frequency) => [
      "-f", "lavfi",
      "-i", `sine=frequency=${frequency}:sample_rate=44100:duration=${totalDuration.toFixed(3)}`
    ]);
    await runFfmpeg([
      "-hide_banner",
      "-loglevel", "error",
      "-y",
      "-i", videoTrackPath,
      ...noteInputs,
      "-filter_complex",
      "[1:a]volume=0.08[m1];[2:a]volume=0.05[m2];[3:a]volume=0.035[m3];[m1][m2][m3]amix=inputs=3:duration=longest:normalize=0[music];[0:a][music]amix=inputs=2:duration=first:weights='1 0.18':normalize=0[aout]",
      "-map", "0:v:0",
      "-map", "[aout]",
      "-c:v", "copy",
      "-c:a", "aac",
      "-shortest",
      "-movflags", "+faststart",
      outputPath
    ], directory);
  }
  await runFfmpeg(["-hide_banner", "-loglevel", "error", "-i", outputPath, "-f", "null", "-"], directory);

  return { durationSeconds: totalDuration, width, height };
}
