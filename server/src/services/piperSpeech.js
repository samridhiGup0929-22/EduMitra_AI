import { access, readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { isAbsolute, resolve } from "node:path";
import { ApiError } from "../middleware/errorHandler.js";

const modelVariables = {
  en: {
    default: "PIPER_VOICE_EN_DEFAULT",
    alternate: "PIPER_VOICE_EN_ALTERNATE"
  },
  hi: {
    default: "PIPER_VOICE_HI_DEFAULT",
    alternate: "PIPER_VOICE_HI_ALTERNATE"
  }
};

function configuredModelPath(language, voice) {
  const voiceLanguage = language === "en" ? "en" : "hi";
  const variable = modelVariables[voiceLanguage]?.[voice];
  if (!variable) {
    throw new ApiError("The selected local narration voice is not supported.", {
      status: 422,
      code: "invalid_narration_voice"
    });
  }

  const configuredPath = process.env[variable]?.trim();
  if (!configuredPath) {
    throw new ApiError(
      `Local Piper narration is not configured for this language and voice. Set ${variable}.`,
      { status: 503, code: "local_tts_not_configured" }
    );
  }
  return isAbsolute(configuredPath) ? configuredPath : resolve(process.cwd(), configuredPath);
}

function validateWav(audio) {
  if (
    audio.length < 44 ||
    audio.toString("ascii", 0, 4) !== "RIFF" ||
    audio.toString("ascii", 8, 12) !== "WAVE"
  ) {
    throw new ApiError("Local Piper did not produce a valid WAV narration file.", {
      status: 502,
      code: "local_tts_invalid_audio"
    });
  }
}

export async function synthesizeWithPiper({
  text,
  language,
  voice = "default",
  outputPath,
  executable = process.env.PIPER_EXECUTABLE || "piper",
  timeoutMs = 120_000,
  spawnProcess = spawn
}) {
  if (typeof text !== "string" || !text.trim() || text.length > 1200) {
    throw new ApiError("Narration text must contain between 1 and 1200 characters.", {
      status: 422,
      code: "invalid_narration_text"
    });
  }
  if (!["en", "hi", "hinglish"].includes(language)) {
    throw new ApiError("The selected narration language is not supported.", {
      status: 422,
      code: "invalid_narration_language"
    });
  }

  const modelPath = configuredModelPath(language, voice);
  try {
    await access(modelPath);
  } catch {
    throw new ApiError("The configured local Piper voice model could not be found.", {
      status: 503,
      code: "local_tts_model_missing"
    });
  }

  await new Promise((resolvePromise, rejectPromise) => {
    const child = spawnProcess(executable, ["--model", modelPath, "--output_file", outputPath], {
      windowsHide: true,
      stdio: ["pipe", "ignore", "pipe"]
    });
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) rejectPromise(error);
      else resolvePromise();
    };
    const timer = setTimeout(() => {
      child.kill();
      finish(new ApiError("Local Piper narration timed out.", {
        status: 504,
        code: "local_tts_timeout"
      }));
    }, timeoutMs);

    child.stderr.resume();
    child.once("error", (error) => {
      finish(error.code === "ENOENT"
        ? new ApiError("Piper is not installed or PIPER_EXECUTABLE is not configured.", {
            status: 503,
            code: "local_tts_unavailable"
          })
        : new ApiError("Local Piper could not start.", {
            status: 503,
            code: "local_tts_unavailable"
          }));
    });
    child.once("close", (code) => {
      if (code !== 0) {
        finish(new ApiError("Local Piper could not synthesize this narration.", {
          status: 502,
          code: "local_tts_failed"
        }));
      } else {
        finish();
      }
    });
    child.stdin.once("error", (error) => {
      if (error.code !== "EPIPE") {
        finish(new ApiError("Narration text could not be sent to local Piper.", {
          status: 502,
          code: "local_tts_failed"
        }));
      }
    });
    child.stdin.end(text.trim());
  });

  let audio;
  try {
    audio = await readFile(outputPath);
  } catch {
    throw new ApiError("Local Piper did not create its narration file.", {
      status: 502,
      code: "local_tts_invalid_audio"
    });
  }
  validateWav(audio);
  return audio;
}
