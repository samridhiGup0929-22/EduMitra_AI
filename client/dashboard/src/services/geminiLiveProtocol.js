export function sanitizeLiveCloseReason(reason) {
  return String(reason || "")
    .replace(/access_token=[^&\s]+/gi, "access_token=[redacted]")
    .replace(/auth_tokens\/[A-Za-z0-9._-]+/g, "auth_tokens/[redacted]")
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[redacted-key]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[redacted-token]")
    .replace(/((?:api[_-]?key|token|authorization)\s*["']?\s*[:=]\s*["']?)[^"',\s]+/gi, "$1[redacted]")
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, 160);
}

export function processLiveServerMessage(message, handlers) {
  if (message.sessionResumptionUpdate?.newHandle) {
    handlers.onResumeHandle?.(message.sessionResumptionUpdate.newHandle);
  }

  const content = message.serverContent;
  if (!content) return;

  if (content.interrupted) handlers.onInterrupted?.();

  if (content.inputTranscription?.text) {
    handlers.onInputTranscript?.(content.inputTranscription.text);
  }
  if (content.outputTranscription?.text) {
    handlers.onOutputTranscript?.(content.outputTranscription.text);
  }

  for (const part of content.modelTurn?.parts || []) {
    if (part.inlineData?.data) handlers.onAudio?.(part.inlineData.data);
  }

  if (content.turnComplete) handlers.onTurnComplete?.();
}
