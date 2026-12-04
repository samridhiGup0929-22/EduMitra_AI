import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Square, Volume2, Waves } from "lucide-react";
import { Button, EmptyState, Panel } from "./Ui.jsx";
import { apiRequest } from "../services/apiClient.js";

const languageSettings = {
  en: { recognition: "en-US", speech: "en-US" },
  hi: { recognition: "hi-IN", speech: "hi-IN" },
  hinglish: { recognition: "hi-IN", speech: "hi-IN" }
};

function recognitionErrorMessage(code) {
  if (code === "not-allowed" || code === "service-not-allowed") {
    return "Microphone permission was denied. Allow microphone access in your browser and try again.";
  }
  if (code === "audio-capture") {
    return "No microphone was found. Connect a microphone and try again.";
  }
  if (code === "network") {
    return "Browser speech recognition is unavailable on the network. Check your connection and try again.";
  }
  if (code === "no-speech") {
    return "No speech was detected. Try again and speak clearly.";
  }
  return "Speech recognition stopped unexpectedly. Try starting the microphone again.";
}

function formatConversationMessages(messages = []) {
  const turns = [];
  for (let index = 0; index < messages.length; index += 2) {
    const student = messages[index];
    if (student?.role !== "student") continue;
    const tutor = messages[index + 1];
    turns.push({
      id: `${student.createdAt || index}-${index}`,
      transcript: student.content,
      reply: tutor?.role === "assistant" ? tutor.content : ""
    });
  }
  return turns;
}

export default function BrowserSpeechTutor({
  language,
  conversationId,
  messages,
  onConversationId,
  onMessages,
  onSaved,
  onError
}) {
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [recognitionSupported, setRecognitionSupported] = useState(true);
  const recognitionRef = useRef(null);
  const speechPartsRef = useRef("");
  const submitAfterStopRef = useRef(false);
  const conversationIdRef = useRef(conversationId);

  useEffect(() => {
    conversationIdRef.current = conversationId;
  }, [conversationId]);

  useEffect(() => () => {
    submitAfterStopRef.current = false;
    recognitionRef.current?.abort();
    window.speechSynthesis?.cancel();
  }, []);

  async function submitTurn(transcript) {
    const question = transcript.trim();
    if (!question || busy) return;
    setBusy(true);
    onError("");
    try {
      const currentConversationId = conversationIdRef.current;
      const result = await apiRequest("/ai/tutor/explain", {
        method: "POST",
        body: {
          ...(currentConversationId
            ? { conversationId: currentConversationId, action: "follow-up" }
            : { topic: question.slice(0, 300), action: "explain" }),
          question,
          language,
          explanationStyle: "simple"
        }
      });
      const nextConversationId = result.conversationId || "";
      const reply = result.answer.explanation;
      conversationIdRef.current = nextConversationId;
      onConversationId(nextConversationId);
      onMessages((current) => [...current, {
        id: `${Date.now()}-${current.length}`,
        transcript: question,
        reply
      }]);
      await onSaved();

      if (!window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== "function") {
        onError("Your tutor replied in text, but spoken playback is not supported by this browser.");
        return;
      }
      const utterance = new window.SpeechSynthesisUtterance(reply);
      utterance.lang = languageSettings[language]?.speech || "en-US";
      utterance.rate = 0.95;
      utterance.onstart = () => setSpeaking(true);
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => {
        setSpeaking(false);
        onError("Your tutor replied in text, but browser speech playback failed.");
      };
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
    } catch (requestError) {
      onError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  function startListening() {
    onError("");
    window.speechSynthesis?.cancel();
    setSpeaking(false);
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      setRecognitionSupported(false);
      onError("Speech recognition is not supported by this browser. Try a current version of Chrome or Edge.");
      return;
    }

    speechPartsRef.current = "";
    submitAfterStopRef.current = false;
    setInterimTranscript("");
    const recognition = new Recognition();
    recognition.lang = languageSettings[language]?.recognition || "en-US";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onstart = () => setListening(true);
    recognition.onresult = (event) => {
      let interim = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const text = result[0]?.transcript || "";
        if (result.isFinal) speechPartsRef.current += `${text} `;
        else interim += text;
      }
      setInterimTranscript(`${speechPartsRef.current}${interim}`.trim());
    };
    recognition.onerror = (event) => {
      submitAfterStopRef.current = false;
      setListening(false);
      onError(recognitionErrorMessage(event.error));
    };
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
      const shouldSubmit = submitAfterStopRef.current;
      submitAfterStopRef.current = false;
      const transcript = speechPartsRef.current.trim();
      setInterimTranscript("");
      if (shouldSubmit && transcript) void submitTurn(transcript);
      else if (shouldSubmit) onError("No speech was detected. Try again and speak clearly.");
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setListening(false);
      onError("The microphone could not be started. Check browser permissions and try again.");
    }
  }

  function stopListening() {
    if (!recognitionRef.current) return;
    submitAfterStopRef.current = true;
    recognitionRef.current.stop();
  }

  function interruptTutor() {
    window.speechSynthesis?.cancel();
    setSpeaking(false);
    startListening();
  }

  const status = busy
    ? "Your tutor is preparing an answer…"
    : listening
      ? "Listening — speak, then stop the microphone to send"
      : speaking
        ? "Your tutor is speaking"
        : "Ready when you are";

  return (
    <Panel className="flex min-h-[65vh] flex-col overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
        <div>
          <h2 className="font-semibold text-slate-900 dark:text-white">Browser Voice Tutor</h2>
          <p aria-live="polite" className="mt-1 text-xs text-slate-500">{status}</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span className={`h-2.5 w-2.5 rounded-full ${listening ? "bg-emerald-500" : speaking ? "bg-indigo-500" : "bg-slate-300 dark:bg-slate-600"}`} />
          {listening ? "Listening" : speaking ? "Speaking" : "Microphone off"}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
        <section aria-label="Voice activity" className="rounded-2xl bg-gradient-to-br from-indigo-50 to-sky-50 px-4 py-6 dark:from-indigo-950/50 dark:to-slate-800">
          <div className="flex h-16 items-center justify-center gap-1.5" aria-hidden="true">
            {Array.from({ length: 25 }, (_, index) => (
              <span
                className={`w-1.5 rounded-full transition-all ${listening ? "animate-pulse bg-emerald-500/80" : speaking ? "animate-pulse bg-indigo-500" : "bg-slate-300 dark:bg-slate-600"}`}
                key={index}
                style={{ height: `${10 + ((index * 17) % 35)}px`, animationDelay: `${(index % 7) * 70}ms` }}
              />
            ))}
          </div>
          <p className="mt-3 text-center text-sm font-medium text-slate-700 dark:text-slate-200">
            {speaking ? "Interrupt your tutor whenever you want to speak." : "Speech is recognized in your browser; answers use your authenticated AI Tutor."}
          </p>
        </section>

        {!messages.length && !interimTranscript && (
          <EmptyState title="Ask your tutor out loud" description="Start the microphone, ask a question in English or Hindi, then stop to send it." />
        )}
        {interimTranscript && (
          <article aria-live="polite" className="rounded-2xl border border-sky-200 bg-sky-50/60 p-4 dark:border-sky-900 dark:bg-sky-950/30">
            <p className="text-xs font-bold uppercase tracking-wide text-sky-700 dark:text-sky-300">Recognized speech · You</p>
            <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-800 dark:text-slate-100">{interimTranscript}</p>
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
          </article>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-4 dark:border-slate-800">
        <p className="text-xs text-slate-500">Your microphone audio is not uploaded or stored.</p>
        <div className="flex flex-wrap gap-2">
          {speaking && (
            <Button onClick={interruptTutor} type="button" variant="secondary">
              <MicOff className="h-4 w-4" />Interrupt &amp; speak
            </Button>
          )}
          {listening ? (
            <Button className="bg-rose-600 hover:bg-rose-700" disabled={busy} onClick={stopListening} type="button">
              <Square className="h-4 w-4 fill-current" />Stop and send
            </Button>
          ) : (
            <Button disabled={busy || !recognitionSupported} onClick={startListening} type="button">
              {speaking ? <Volume2 className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              {speaking ? "Speak again" : busy ? "Preparing answer…" : "Start microphone"}
            </Button>
          )}
          {busy && <Waves aria-hidden="true" className="self-center text-indigo-500" />}
        </div>
      </div>
    </Panel>
  );
}

export { formatConversationMessages };
