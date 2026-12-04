import { apiRequest } from "./apiClient.js";
import { processLiveServerMessage, sanitizeLiveCloseReason } from "./geminiLiveProtocol.js";

const websocketUrl = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";
const reconnectLimit = 2;

function toBase64(bytes) {
  let binary = "";
  const blockSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += blockSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + blockSize));
  }
  return btoa(binary);
}

function decodePcm16(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  const samples = new Int16Array(Math.floor(bytes.length / 2));
  const data = new DataView(bytes.buffer);
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = data.getInt16(index * 2, true);
  }
  return samples;
}

export class GeminiLiveSession {
  constructor({ language, conversationId, volume = 0.8, onState, onTranscript, onTurn, onError }) {
    this.language = language;
    this.conversationId = conversationId;
    this.onState = onState;
    this.onTranscript = onTranscript;
    this.onTurn = onTurn;
    this.onError = onError;
    this.volume = volume;
    this.stream = null;
    this.audioContext = null;
    this.captureNode = null;
    this.socket = null;
    this.socketAttempts = 0;
    this.sessionReady = false;
    this.outputGain = null;
    this.playbackSources = new Set();
    this.nextPlaybackTime = 0;
    this.resumeToken = null;
    this.resumeTokenRequest = null;
    this.turn = { transcript: "", reply: "" };
    this.reconnects = 0;
    this.muted = false;
    this.closed = false;
  }

  async start() {
    this.onState("connecting");
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true }
      });
      this.audioContext = new AudioContext();
      this.outputGain = this.audioContext.createGain();
      this.outputGain.gain.value = this.volume;
      this.outputGain.connect(this.audioContext.destination);
      await this.audioContext.resume();
      await this.audioContext.audioWorklet.addModule("/voice-capture-worklet.js");
      this.captureNode = new AudioWorkletNode(this.audioContext, "voice-capture-processor", {
        processorOptions: { chunkSize: 4096 }
      });
      this.captureNode.port.onmessage = (event) => this.sendAudio(event.data);
      const source = this.audioContext.createMediaStreamSource(this.stream);
      const silentGain = this.audioContext.createGain();
      silentGain.gain.value = 0;
      source.connect(this.captureNode);
      this.captureNode.connect(silentGain);
      silentGain.connect(this.audioContext.destination);
      await this.connect();
    } catch (error) {
      this.closed = true;
      this.socket?.close(1000, "Session setup failed");
      await this.cleanup();
      if (error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError") {
        this.onError("Microphone permission was denied. Allow microphone access and try again.");
      } else if (error?.name === "NotFoundError") {
        this.onError("No microphone was found. Connect a microphone and try again.");
      } else if (error?.name === "ApiError" && error.message) {
        this.onError(error.message);
      } else {
        this.onError("The live voice session could not be started. Check browser support and try again.");
      }
      this.onState("error");
    }
  }

  async connect() {
    if (this.closed) return;
    const attempt = this.socketAttempts + 1;
    this.logLifecycle("token-request-started", {
      attempt,
      resuming: Boolean(this.resumeToken)
    });
    let token;
    try {
      token = await apiRequest("/voice/live-token", {
        method: "POST",
        body: {
          language: this.language,
          ...(this.resumeToken ? { resumeToken: this.resumeToken } : {})
        }
      });
    } catch (error) {
      this.logLifecycle("token-request-failed", {
        attempt,
        status: Number.isInteger(error?.status) ? error.status : undefined,
        code: typeof error?.code === "string" ? error.code : undefined
      });
      throw error;
    }
    if (this.closed) return;

    this.socketAttempts = attempt;
    this.logLifecycle("token-request-succeeded", { attempt, model: token.model });
    const socket = new WebSocket(`${websocketUrl}?access_token=${encodeURIComponent(token.accessToken)}`);
    this.socket = socket;
    const openedAt = { value: null };
    socket.onopen = () => {
      openedAt.value = performance.now();
      this.sessionReady = false;
      this.logLifecycle("websocket-opened", { attempt });
      socket.send(JSON.stringify({ setup: token.setup }));
      this.logLifecycle("setup-sent", { attempt, model: token.model });
      this.onState("connecting");
    };
    socket.onmessage = (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        this.fail("Gemini Live returned an unreadable message.");
        return;
      }
      if (!message || typeof message !== "object" || Array.isArray(message)) {
        this.fail("Gemini Live returned an unreadable message.");
        return;
      }
      if (message.error) {
        const code = message.error.code || message.error.status;
        this.logLifecycle("provider-error", {
          attempt,
          code: typeof code === "string" || Number.isInteger(code) ? code : undefined
        });
        const description = code === 429 || code === "RESOURCE_EXHAUSTED"
          ? "Gemini Live is temporarily over quota. Please wait before reconnecting."
          : code === 401 || code === 403
            ? "Gemini Live access is unavailable for this API project."
            : "Gemini Live could not complete this connection.";
        this.fail(description);
        return;
      }
      if (message.setupComplete) {
        this.sessionReady = true;
        this.logLifecycle("setup-complete", { attempt });
        this.onState("listening");
        return;
      }
      if (message.goAway) {
        this.logLifecycle("go-away", {
          attempt,
          timeLeft: typeof message.goAway.timeLeft === "string" ? message.goAway.timeLeft : undefined
        });
      }
      processLiveServerMessage(message, {
        onResumeHandle: (handle) => {
          this.resumeTokenRequest = (this.resumeTokenRequest || Promise.resolve())
            .then(() => apiRequest("/voice/live-resumption", {
              method: "POST",
              body: { handle }
            }))
            .then(({ resumeToken }) => {
              this.resumeToken = resumeToken;
            })
            .catch((error) => {
              this.resumeToken = null;
              this.onError(error.message);
            });
        },
        onInterrupted: () => {
          this.stopPlayback();
          this.onState("listening");
        },
        onInputTranscript: (text) => {
          this.turn.transcript += text;
          this.publishTranscript();
        },
        onOutputTranscript: (text) => {
          this.turn.reply += text;
          this.publishTranscript();
          this.onState("speaking");
        },
        onAudio: (data) => this.playAudio(data),
        onTurnComplete: () => this.completeTurn()
      });
    };
    socket.onerror = () => {
      this.logLifecycle("websocket-error", {
        attempt,
        readyState: socket.readyState
      });
      if (!this.closed) this.onError("The Gemini Live connection encountered an error.");
    };
    socket.onclose = (event) => {
      this.logLifecycle("websocket-closed", {
        attempt,
        code: event.code,
        clean: event.wasClean,
        durationMs: openedAt.value === null
          ? null
          : Math.round(performance.now() - openedAt.value),
        reason: sanitizeLiveCloseReason(event.reason)
      });
      if (this.closed) return;
      this.reconnect();
    };
  }

  logLifecycle(event, details = {}) {
    console.info("[Gemini Live]", event, details);
  }

  sendAudio(buffer) {
    if (this.closed || this.muted || !this.sessionReady || this.socket?.readyState !== WebSocket.OPEN) return;
    const bytes = new Uint8Array(buffer);
    this.socket.send(JSON.stringify({
      realtimeInput: {
        audio: {
          data: toBase64(bytes),
          mimeType: `audio/pcm;rate=${this.audioContext.sampleRate}`
        }
      }
    }));
  }

  playAudio(base64) {
    if (!this.audioContext || !this.outputGain) return;
    const pcm = decodePcm16(base64);
    if (!pcm.length) return;
    const audioBuffer = this.audioContext.createBuffer(1, pcm.length, 24000);
    const channel = audioBuffer.getChannelData(0);
    for (let index = 0; index < pcm.length; index += 1) {
      channel[index] = pcm[index] / 32768;
    }
    const source = this.audioContext.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.outputGain);
    source.onended = () => this.playbackSources.delete(source);
    this.playbackSources.add(source);
    this.nextPlaybackTime = Math.max(this.nextPlaybackTime, this.audioContext.currentTime + 0.03);
    source.start(this.nextPlaybackTime);
    this.nextPlaybackTime += audioBuffer.duration;
    this.onState("speaking");
  }

  completeTurn() {
    const turn = { ...this.turn };
    this.turn = { transcript: "", reply: "" };
    this.publishTranscript();
    this.onState("listening");
    if (turn.transcript.trim() && turn.reply.trim()) {
      this.onTurn({
        language: this.language,
        conversationId: this.conversationId,
        transcript: turn.transcript.trim(),
        reply: turn.reply.trim()
      });
    }
  }

  publishTranscript() {
    this.onTranscript({ ...this.turn });
  }

  stopPlayback() {
    for (const source of this.playbackSources) {
      try {
        source.stop();
      } catch {
        // A source may already have completed.
      }
    }
    this.playbackSources.clear();
    this.nextPlaybackTime = this.audioContext?.currentTime || 0;
  }

  async reconnect() {
    this.logLifecycle("reconnect-triggered", {
      closed: this.closed,
      reconnects: this.reconnects,
      limit: reconnectLimit
    });
    if (this.reconnects >= reconnectLimit) {
      this.onState("error");
      this.onError("The live session disconnected. End the session and start a new conversation to reconnect.");
      this.closed = true;
      this.socket?.close(1000, "Reconnect limit reached");
      await this.cleanup("reconnect-limit");
      return;
    }
    this.reconnects += 1;
    this.onState("reconnecting");
    await new Promise((resolve) => window.setTimeout(resolve, 750 * this.reconnects));
    await this.resumeTokenRequest;
    this.resumeTokenRequest = null;
    try {
      await this.connect();
    } catch {
      this.reconnect();
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.stream) {
      for (const track of this.stream.getAudioTracks()) track.enabled = !muted;
    }
  }

  setVolume(volume) {
    this.volume = volume;
    if (this.outputGain) this.outputGain.gain.value = volume;
  }

  fail(message) {
    this.closed = true;
    this.logLifecycle("session-failed");
    this.socket?.close(1000, "Session error");
    void this.cleanup("session-failed");
    this.onError(message);
    this.onState("error");
  }

  async cleanup(reason = "unspecified") {
    this.logLifecycle("cleanup-started", { reason });
    this.sessionReady = false;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.captureNode?.disconnect();
    this.captureNode = null;
    this.stopPlayback();
    if (this.audioContext && this.audioContext.state !== "closed") {
      await this.audioContext.close();
    }
    this.audioContext = null;
  }

  async close() {
    this.closed = true;
    this.logLifecycle("cleanup-triggered", { reason: "student-ended-session" });
    this.socket?.close(1000, "Session ended by student");
    await this.cleanup("student-ended-session");
    this.onState("ended");
  }
}
