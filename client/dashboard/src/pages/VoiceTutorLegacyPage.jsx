import { useCallback, useEffect, useRef, useState } from "react";
import { AudioLines, Mic, Plus, Square, Trash2 } from "lucide-react";
import { Button, EmptyState, ErrorState, LoadingState, PageHeader, Panel } from "../components/Ui.jsx";
import LiveVoiceTutor from "../components/LiveVoiceTutor.jsx";
import { apiRequest, apiRequestBlob } from "../services/apiClient.js";

const languageOptions = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
  { value: "hinglish", label: "Hinglish" }
];

function audioFileName(type) {
  const subtype = type.split(";")[0].split("/")[1];
  const extension = subtype === "mpeg" ? "mp3" : subtype === "mp4" ? "m4a" : subtype;
  return `voice-question.${extension}`;
}

export default function VoiceTutorPage() {
  const [conversations, setConversations] = useState([]);
  const [conversationId, setConversationId] = useState("");
  const [messages, setMessages] = useState([]);
  const [language, setLanguage] = useState("en");
  const [liveMode, setLiveMode] = useState(true);
  const [liveSessionKey, setLiveSessionKey] = useState(0);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [error, setError] = useState("");
  const [lastRecording, setLastRecording] = useState(null);
  const [audioUrl, setAudioUrl] = useState("");
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const audioUrlRef = useRef("");
  const mountedRef = useRef(false);

  const refreshConversations = useCallback(async () => {
    setLoadingList(true);
    try {
      const result = await apiRequest("/voice/conversations");
      if (mountedRef.current) setConversations(result.conversations);
    } catch (requestError) {
      if (mountedRef.current) setError(requestError.message);
    } finally {
      if (mountedRef.current) setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    refreshConversations();
    return () => {
      mountedRef.current = false;
      if (recorderRef.current?.state === "recording") {
        recorderRef.current.onstop = null;
        recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    };
  }, [refreshConversations]);

  function setReplyAudioUrl(nextUrl) {
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    audioUrlRef.current = nextUrl;
    setAudioUrl(nextUrl);
  }

  async function submitRecording(blob) {
    setLastRecording(blob);
    setBusy(true);
    setError("");
    const formData = new FormData();
    const type = blob.type || "audio/webm";
    formData.append("file", blob, audioFileName(type));
    formData.append("language", language);
    if (conversationId) formData.append("conversationId", conversationId);
    if (messages.length) {
      const context = messages
        .slice(-8)
        .map((message) => `Student: ${message.transcript}\nTutor: ${message.reply}`)
        .join("\n")
        .slice(-8000);
      formData.append("context", context);
    }

    try {
      const result = await apiRequest("/voice/turns", { method: "POST", body: formData });
      if (!mountedRef.current) return;
      setConversationId(result.conversationId || "");
      setMessages((items) => [...items, result.message]);
      setLastRecording(null);
      if (result.message.audio_base64) {
        const binary = atob(result.message.audio_base64);
        const audio = Uint8Array.from(binary, (character) => character.charCodeAt(0));
        setReplyAudioUrl(URL.createObjectURL(new Blob([audio], { type: result.message.audio_content_type })));
      } else {
        const audio = await apiRequestBlob(result.message.audioUrl);
        if (!mountedRef.current) return;
        setReplyAudioUrl(URL.createObjectURL(audio));
        const conversationsResult = await apiRequest("/voice/conversations");
        if (mountedRef.current) setConversations(conversationsResult.conversations);
      }
    } catch (requestError) {
      if (mountedRef.current) setError(requestError.message);
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  async function startRecording() {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setError("Voice recording is not supported by this browser. Use a current browser with microphone support.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const supportedTypes = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];
      const mimeType = supportedTypes.find((type) => MediaRecorder.isTypeSupported?.(type));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        const type = recorder.mimeType?.split(";")[0] || "audio/webm";
        const recordingBlob = new Blob(chunksRef.current, { type });
        chunksRef.current = [];
        if (recordingBlob.size < 100) {
          setError("The recording was too short. Please try again.");
          return;
        }
        submitRecording(recordingBlob);
      };
      recorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);
    } catch (recordingError) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      const denied = recordingError?.name === "NotAllowedError" || recordingError?.name === "PermissionDeniedError";
      setError(denied
        ? "Microphone permission was denied. Allow microphone access in your browser and try again."
        : "The microphone could not be started. Check that it is connected and available.");
    }
  }

  function stopRecording() {
    if (recorderRef.current?.state === "recording") {
      setRecording(false);
      recorderRef.current.stop();
    }
  }

  async function selectConversation(id) {
    setError("");
    setLiveSessionKey((key) => key + 1);
    try {
      const result = await apiRequest(`/voice/conversations/${id}`);
      setConversationId(id);
      setMessages(result.conversation.messages);
      setReplyAudioUrl("");
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  function newConversation() {
    setLiveSessionKey((key) => key + 1);
    setConversationId("");
    setMessages([]);
    setError("");
    setLastRecording(null);
    setReplyAudioUrl("");
  }

  async function deleteConversation() {
    if (!conversationId || !window.confirm("Delete this saved voice conversation and its audio replies?")) return;
    setError("");
    try {
      await apiRequest(`/voice/conversations/${conversationId}`, { method: "DELETE" });
      setConversations((items) => items.filter((item) => item.id !== conversationId));
      newConversation();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function playReply(message) {
    setError("");
    try {
      const audio = await apiRequestBlob(message.audioUrl);
      setReplyAudioUrl(URL.createObjectURL(audio));
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Voice learning"
        title="Talk with your AI tutor"
        description="Talk with your tutor in real time, or use recorded voice as a fallback. English, Hindi, and Hinglish are available."
        actions={<Button onClick={newConversation} type="button" variant="secondary"><Plus className="h-4 w-4" />New conversation</Button>}
      />
      {error && <div className="mb-5"><ErrorState error={error} onRetry={lastRecording && !busy ? () => submitRecording(lastRecording) : undefined} /></div>}
      <div className="grid gap-5 xl:grid-cols-[270px_minmax(0,1fr)]">
        <Panel title="Voice conversations" description="Saved to your account">
          {loadingList ? <LoadingState label="Loading conversations..." /> : conversations.length ? (
            <div className="max-h-[65vh] space-y-1 overflow-y-auto">
              {conversations.map((conversation) => (
                <button
                  className={`w-full rounded-xl px-3 py-3 text-left text-sm font-semibold transition hover:bg-slate-50 dark:hover:bg-slate-800 ${conversation.id === conversationId ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200" : "text-slate-800 dark:text-slate-100"}`}
                  key={conversation.id}
                  onClick={() => selectConversation(conversation.id)}
                  type="button"
                >
                  <span className="block truncate">{conversation.title}</span>
                  <span className="mt-1 block text-xs font-normal text-slate-500">{conversation.messageCount} {conversation.messageCount === 1 ? "turn" : "turns"}</span>
                </button>
              ))}
            </div>
          ) : <EmptyState title="No voice sessions yet" description="Your saved spoken questions and tutor replies will appear here." />}
        </Panel>

        <div>
          <div className="mb-3 flex gap-2" role="tablist" aria-label="Voice Tutor mode">
            <Button aria-selected={liveMode} onClick={() => setLiveMode(true)} role="tab" type="button" variant={liveMode ? "primary" : "secondary"}>Live conversation</Button>
            <Button aria-selected={!liveMode} onClick={() => setLiveMode(false)} role="tab" type="button" variant={!liveMode ? "primary" : "secondary"}>Recorded fallback</Button>
          </div>
          {liveMode ? (
            <LiveVoiceTutor
              conversationId={conversationId}
              key={liveSessionKey}
              language={language}
              onLanguageChange={setLanguage}
              messages={messages}
              onConversationId={setConversationId}
              onConversations={setConversations}
              onError={setError}
              onMessages={setMessages}
              onPlayReply={playReply}
            />
          ) : <Panel className="flex min-h-[65vh] flex-col overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
            <div>
              <h2 className="font-semibold text-slate-900 dark:text-white">Voice Tutor</h2>
              <p className="mt-1 text-xs text-slate-500">Your recording is sent when you stop; it is not saved as raw audio.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs text-slate-500" htmlFor="voice-language">Reply language</label>
              <select
                className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                id="voice-language"
                onChange={(event) => setLanguage(event.target.value)}
                value={language}
              >
                {languageOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              {conversationId && <Button onClick={deleteConversation} type="button" variant="danger"><Trash2 className="h-4 w-4" />Delete</Button>}
            </div>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {!messages.length && !busy && (
              <EmptyState
                title="Ask your question out loud"
                description="Choose a language, start recording, ask your question, then stop to send it to your tutor."
              />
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
                {message.audioUrl && <Button onClick={() => playReply(message)} type="button" variant="secondary"><AudioLines className="h-4 w-4" />Load spoken reply</Button>}
              </article>
            ))}
            {audioUrl && <audio aria-label="Spoken tutor reply" className="w-full" controls src={audioUrl} />}
            {busy && <LoadingState label="Transcribing your question and preparing a spoken answer..." />}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-4 dark:border-slate-800">
            <p className="text-xs text-slate-500">{recording ? "Recording… stop when you are ready to send." : "Microphone access is requested only when you start recording."}</p>
            {recording ? (
              <Button className="bg-rose-600 hover:bg-rose-700" disabled={busy} onClick={stopRecording} type="button">
                <Square className="h-4 w-4 fill-current" />Stop and send
              </Button>
            ) : (
              <Button disabled={busy} onClick={startRecording} type="button"><Mic className="h-4 w-4" />{busy ? "Working..." : "Start recording"}</Button>
            )}
          </div>
          </Panel>}
        </div>
      </div>
    </>
  );
}
