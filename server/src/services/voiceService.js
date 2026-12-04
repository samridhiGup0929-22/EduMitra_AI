import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import VoiceConversation from "../models/VoiceConversation.js";
import { ApiError } from "../middleware/errorHandler.js";
import { callAIWithAudio, callAILiveToken } from "./aiServiceClient.js";
import { deleteMedia, getMedia, putMedia } from "./mediaStorage.js";
import { getPreferences } from "./preferencesService.js";

const maxContextMessages = 8;
const maxContextCharacters = 8000;

export function isSupportedAudio(file) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length < 100) return false;
  const bytes = file.buffer;
  switch (file.mimetype) {
    case "audio/webm":
      return bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    case "audio/wav":
    case "audio/x-wav":
      return bytes.toString("ascii", 0, 4) === "RIFF" &&
        bytes.toString("ascii", 8, 12) === "WAVE";
    case "audio/mp4":
    case "audio/m4a":
      return bytes.toString("ascii", 4, 8) === "ftyp";
    case "audio/ogg":
      return bytes.toString("ascii", 0, 4) === "OggS";
    case "audio/mpeg":
    case "audio/mp3":
      return bytes.toString("ascii", 0, 3) === "ID3" ||
        (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
    default:
      return false;
  }
}

function buildContext(conversation) {
  if (!conversation) return "";
  return conversation.messages
    .slice(-maxContextMessages)
    .map((message) => `Student: ${message.transcript}\nTutor: ${message.reply}`)
    .join("\n")
    .slice(-maxContextCharacters);
}

function toConversationSummary(conversation) {
  return {
    id: conversation.id,
    title: conversation.title,
    language: conversation.language,
    updatedAt: conversation.updatedAt,
    messageCount: conversation.messages.length
  };
}

function toConversation(conversation) {
  return {
    ...toConversationSummary(conversation),
    messages: conversation.messages.map((message) => ({
      id: message.id,
      transcript: message.transcript,
      reply: message.reply,
      language: message.language,
      audioUrl: message.audioKey
        ? `/voice/conversations/${conversation.id}/messages/${message.id}/audio`
        : null,
      createdAt: message.createdAt
    }))
  };
}

export async function listVoiceConversations(userId) {
  const conversations = await VoiceConversation.find({ userId })
    .sort({ updatedAt: -1 })
    .limit(50);
  return conversations.map(toConversationSummary);
}

export async function getVoiceConversation(userId, conversationId) {
  const conversation = await VoiceConversation.findOne({ _id: conversationId, userId });
  if (!conversation) throw new ApiError(404, "Voice conversation not found.");
  return toConversation(conversation);
}

export async function createVoiceTurn(userId, { file, language, conversationId, context = "" }) {
  if (!isSupportedAudio(file)) {
    throw new ApiError(415, "Record a supported audio format and try again.");
  }

  const preferences = await getPreferences(userId);
  const retainHistory = preferences.privacy.aiDataRetention;
  let conversation = null;
  if (conversationId) {
    conversation = await VoiceConversation.findOne({ _id: conversationId, userId });
    if (!conversation) throw new ApiError(404, "Voice conversation not found.");
    if (retainHistory && conversation.messages.length >= 100) {
      throw new ApiError(409, "This voice conversation is full. Start a new conversation to continue.");
    }
  }

  const aiContext = retainHistory
    ? buildContext(conversation)
    : (conversation ? buildContext(conversation) : context).slice(-maxContextCharacters);
  const result = await callAIWithAudio("/api/v1/voice/turn", file, {
    language,
    context: aiContext
  });
  const audio = Buffer.from(result.audio_base64, "base64");
  if (!audio.length || audio.toString("base64") !== result.audio_base64) {
    throw new ApiError(502, "The speech service returned invalid audio.");
  }

  if (!retainHistory) {
    return {
      conversationId: null,
      retained: false,
      message: {
        id: randomUUID(),
        transcript: result.transcript,
        reply: result.reply,
        language,
        audio_base64: result.audio_base64,
        audio_content_type: result.audio_content_type,
        createdAt: new Date()
      }
    };
  }

  const audioKey = `voice/${userId}/${randomUUID()}.wav`;
  await putMedia(audioKey, audio, result.audio_content_type);

  try {
    const message = {
      transcript: result.transcript,
      reply: result.reply,
      language,
      audioKey,
      audioContentType: result.audio_content_type
    };

    if (conversation) {
      conversation.messages.push(message);
      conversation.language = language;
      await conversation.save();
    } else {
      conversation = await VoiceConversation.create({
        userId,
        title: result.transcript.slice(0, 100),
        language,
        messages: [message]
      });
    }

    const savedMessage = conversation.messages[conversation.messages.length - 1];
    return {
      conversationId: conversation.id,
      retained: true,
      message: {
        id: savedMessage.id,
        transcript: savedMessage.transcript,
        reply: savedMessage.reply,
        language: savedMessage.language,
        audioUrl: `/voice/conversations/${conversation.id}/messages/${savedMessage.id}/audio`,
        createdAt: savedMessage.createdAt
      }
    };
  } catch (error) {
    try {
      await deleteMedia(audioKey);
    } catch (cleanupError) {
      console.error("Failed to remove generated voice audio after saving the conversation failed:", cleanupError);
    }
    throw error;
  }
}

export function signLiveResumeHandle(userId, handle) {
  return jwt.sign(
    { type: "gemini-live-resumption", handle },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      audience: "edumitra-live-resumption",
      expiresIn: "15m",
      issuer: "edumitra-api",
      subject: String(userId)
    }
  );
}

function verifyLiveResumeHandle(userId, resumeToken) {
  if (!resumeToken) return undefined;
  let claims;
  try {
    claims = jwt.verify(resumeToken, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
      audience: "edumitra-live-resumption",
      issuer: "edumitra-api"
    });
  } catch {
    throw new ApiError(400, "The live session resume token is invalid or expired.");
  }
  if (
    typeof claims === "string" ||
    claims.type !== "gemini-live-resumption" ||
    claims.sub !== String(userId) ||
    typeof claims.handle !== "string"
  ) {
    throw new ApiError(400, "The live session resume token is invalid or expired.");
  }
  return claims.handle;
}

export async function createLiveVoiceToken(userId, { language, resumeToken }) {
  const resumeHandle = verifyLiveResumeHandle(userId, resumeToken);
  const result = await callAILiveToken({
    language,
    ...(resumeHandle ? { resume_handle: resumeHandle } : {})
  });
  return {
    accessToken: result.access_token,
    model: result.model,
    setup: result.setup,
    expiresAt: result.expires_at
  };
}

export async function saveLiveVoiceTurn(userId, {
  language,
  conversationId,
  transcript,
  reply
}) {
  const preferences = await getPreferences(userId);
  if (!preferences.privacy.aiDataRetention) {
    return {
      conversationId: null,
      retained: false,
      message: { id: randomUUID(), language, transcript, reply, audioUrl: null, createdAt: new Date() }
    };
  }

  let conversation = null;
  if (conversationId) {
    conversation = await VoiceConversation.findOne({ _id: conversationId, userId });
    if (!conversation) throw new ApiError(404, "Voice conversation not found.");
  }
  if (conversation?.messages.length >= 100) {
    throw new ApiError(409, "This voice conversation is full. Start a new conversation to continue.");
  }

  if (conversation) {
    conversation.messages.push({ transcript, reply, language });
    conversation.language = language;
    await conversation.save();
  } else {
    conversation = await VoiceConversation.create({
      userId,
      title: transcript.slice(0, 100),
      language,
      messages: [{ transcript, reply, language }]
    });
  }
  const savedMessage = conversation.messages[conversation.messages.length - 1];
  return {
    conversationId: conversation.id,
    retained: true,
    message: {
      id: savedMessage.id,
      transcript: savedMessage.transcript,
      reply: savedMessage.reply,
      language: savedMessage.language,
      audioUrl: null,
      createdAt: savedMessage.createdAt
    }
  };
}

export async function getVoiceReplyAudio(userId, conversationId, messageId) {
  const conversation = await VoiceConversation.findOne({ _id: conversationId, userId });
  if (!conversation) throw new ApiError(404, "Voice conversation not found.");
  const message = conversation.messages.id(messageId);
  if (!message?.audioKey) throw new ApiError(404, "Audio reply not found.");
  return {
    body: await getMedia(message.audioKey),
    contentType: message.audioContentType
  };
}

export async function deleteVoiceConversation(userId, conversationId) {
  const conversation = await VoiceConversation.findOne({ _id: conversationId, userId });
  if (!conversation) throw new ApiError(404, "Voice conversation not found.");

  await Promise.all(
    conversation.messages
      .filter((message) => message.audioKey)
      .map((message) => deleteMedia(message.audioKey))
  );
  await VoiceConversation.deleteOne({ _id: conversation._id, userId });
}
