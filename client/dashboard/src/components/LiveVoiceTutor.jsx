import { useEffect, useRef, useState } from "react";
import { AudioLines, Mic, MicOff, Phone, Volume2, VolumeX, Waves } from "lucide-react";
import { Button, EmptyState, Panel } from "./Ui.jsx";
import { GeminiLiveSession } from "../services/geminiLiveSession.js";
import { apiRequest } from "../services/apiClient.js";

const states = {
  idle: "Ready when you are",
  connecting: "Connecting securely to Gemini Live…",
  listening: "Listening — speak naturally",
  speaking: "Your tutor is speaking",
  reconnecting: "Reconnecting your live session…",
  error: "Connection needs attention",
  ended: "Conversation ended"
};

export default function LiveVoiceTutor({
  language,
  onLanguageChange,
  conversationId,
  messages,
  onConversationId,
  onMessages,
  onConversations,
  onError,
  onPlayReply
}) {
  const [sessionState, setSessionState] = useState("idle");
  const [draft, setDraft] = useState({ transcript: "", reply: "" });
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const sessionRef = useRef(null);
  const conversationIdRef = useRef(conversationId);
  const saveQueueRef = useRef(Promise.resolve());

  useEffect(() => {
    conversationIdRef.current = conversationId;
    if (sessionRef.current) sessionRef.current.conversationId = conversationId;
  }, [conversationId]);

  useEffect(() => () => {
    void sessionRef.current?.close();
    sessionRef.current = null;
  }, []);

  async function startConversation() {
    onError("");
    setDraft({ transcript: "", reply: "" });
    const session = new GeminiLiveSession({
      language,
      conversationId,
      volume,
      onState: setSessionState,
      onTranscript: setDraft,
      onError,
      onTurn: (turn) => {
        saveQueueRef.current = saveQueueRef.current.then(async () => {
          const result = await apiRequest("/voice/live-turns", {
            method: "POST",
            body: {
              ...turn,
              ...(conversationIdRef.current ? { conversationId: conversationIdRef.current } : {})
            }
          });
          conversationIdRef.current = result.conversationId || "";
          onMessages((current) => [...current, result.message]);
          onConversationId(conversationIdRef.current);
          if (result.retained) {
            const saved = await apiRequest("/voice/conversations");
            onConversations(saved.conversations);
          }
        }).catch((error) => {
          onError(error.message);
        });
      }
    });
    sessionRef.current = session;
    await session.start();
  }

  async function endConversation() {
    await sessionRef.current?.close();
    sessionRef.current = null;
    setMuted(false);
    setDraft({ transcript: "", reply: "" });
  }

  function toggleMute() {
    const nextMuted = !muted;
    setMuted(nextMuted);
    sessionRef.current?.setMuted(nextMuted);
  }

  function updateVolume(event) {
    const nextVolume = Number(event.target.value);
    setVolume(nextVolume);
    sessionRef.current?.setVolume(nextVolume);
  }

  const active = ["connecting", "listening", "speaking", "reconnecting"].includes(sessionState);

  return (
    <Panel className="flex min-h-[65vh] flex-col overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
        <div>
          <h2 className="font-semibold text-slate-900 dark:text-white">Real-time Voice Tutor</h2>
          <p aria-live="polite" className="mt-1 text-xs text-slate-500">{states[sessionState]}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs text-slate-500" htmlFor="live-language">Language</label>
          <select
            className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            disabled={active}
            id="live-language"
            onChange={(event) => onLanguageChange(event.target.value)}
            value={language}
          >
            <option value="en">English</option>
            <option value="hi">Hindi</option>
            <option value="hinglish">Hinglish</option>
          </select>
          <span className={`h-2.5 w-2.5 rounded-full ${sessionState === "listening" ? "bg-emerald-500" : sessionState === "speaking" ? "bg-indigo-500" : "bg-slate-300 dark:bg-slate-600"}`} />
          <span className="text-xs text-slate-500">{sessionState === "speaking" ? "Speaking" : active ? "Live" : "Offline"}</span>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
        <section aria-label="Audio activity" className="rounded-2xl bg-gradient-to-br from-indigo-50 to-sky-50 px-4 py-6 dark:from-indigo-950/50 dark:to-slate-800">
          <div className="flex h-16 items-center justify-center gap-1.5" aria-hidden="true">
            {Array.from({ length: 25 }, (_, index) => (
              <span
                className={`w-1.5 rounded-full transition-all ${sessionState === "speaking" ? "bg-indigo-500 animate-pulse" : sessionState === "listening" ? "bg-emerald-500/80 animate-pulse" : "bg-slate-300 dark:bg-slate-600"}`}
                key={index}
                style={{ height: `${10 + ((index * 17) % 35)}px`, animationDelay: `${(index % 7) * 70}ms` }}
              />
            ))}
          </div>
          <p className="mt-3 text-center text-sm font-medium text-slate-700 dark:text-slate-200">
            {sessionState === "speaking" ? "You can interrupt your tutor at any time." : "Speak naturally — no push-to-talk needed."}
          </p>
        </section>

        <div className="space-y-4">
          {!messages.length && !draft.transcript && !draft.reply && (
            <EmptyState
              title="Start a live conversation"
              description="Your voice streams directly to Gemini Live using a short-lived session token. Microphone audio is not saved."
            />
          )}
          {draft.transcript && (
            <article className="rounded-2xl border border-sky-200 bg-sky-50/60 p-4 dark:border-sky-900 dark:bg-sky-950/30">
              <p className="text-xs font-bold uppercase tracking-wide text-sky-700 dark:text-sky-300">Live transcript · You</p>
              <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-800 dark:text-slate-100">{draft.transcript}</p>
            </article>
          )}
          {draft.reply && (
            <article className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 dark:border-indigo-900 dark:bg-indigo-950/30">
              <p className="text-xs font-bold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">Live transcript · Tutor</p>
              <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-800 dark:text-slate-100">{draft.reply}</p>
            </article>
          )}
          {messages.map((message) => (
            <article className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-700" key={message.id}>
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">You said</p>
                <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-800 dark:text-slate-100">{message.transcript}</p>
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-indigo-600 dark:text-indigo-300">Tutor reply</p>
                <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-700 dark:text-slate-200">{message.reply}</p>
              </div>
              {message.audioUrl && (
                <Button onClick={() => onPlayReply(message)} type="button" variant="secondary">
                  <AudioLines className="h-4 w-4" />Load spoken reply
                </Button>
              )}
            </article>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-4 dark:border-slate-800">
        <div className="flex items-center gap-3">
          {active && (
            <>
              <Button aria-label={muted ? "Unmute microphone" : "Mute microphone"} onClick={toggleMute} type="button" variant="secondary">
                {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}{muted ? "Unmute" : "Mute"}
              </Button>
              <label className="flex items-center gap-2 text-xs text-slate-500" htmlFor="live-volume">
                {volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                <input id="live-volume" max="1" min="0" onChange={updateVolume} step="0.05" type="range" value={volume} />
              </label>
            </>
          )}
        </div>
        {active ? (
          <Button className="bg-rose-600 hover:bg-rose-700" onClick={endConversation} type="button">
            <Phone className="h-4 w-4 rotate-[135deg]" />End conversation
          </Button>
        ) : (
          <Button disabled={sessionState === "connecting" || sessionState === "reconnecting"} onClick={startConversation} type="button">
            <Waves className="h-4 w-4" />{sessionState === "error" ? "Try again" : "Start conversation"}
          </Button>
        )}
      </div>
    </Panel>
  );
}
