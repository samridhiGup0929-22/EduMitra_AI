import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, EmptyState, ErrorState, LoadingState, PageHeader, Panel } from "../components/Ui.jsx";
import BrowserSpeechTutor from "../components/BrowserSpeechTutor.jsx";
import LiveVoiceTutor from "../components/LiveVoiceTutor.jsx";
import { formatConversationMessages } from "../components/BrowserSpeechTutor.jsx";
import { apiRequest, apiRequestBlob } from "../services/apiClient.js";

export default function VoiceTutorHome() {
  const [mode, setMode] = useState("browser");
  const [conversations, setConversations] = useState([]);
  const [conversationId, setConversationId] = useState("");
  const [messages, setMessages] = useState([]);
  const [language, setLanguage] = useState("en");
  const [liveSessionKey, setLiveSessionKey] = useState(0);
  const [loadingList, setLoadingList] = useState(true);
  const [error, setError] = useState("");
  const [replyAudioUrl, setReplyAudioUrl] = useState("");
  const replyAudioUrlRef = useRef("");

  useEffect(() => () => {
    if (replyAudioUrlRef.current) URL.revokeObjectURL(replyAudioUrlRef.current);
  }, []);

  const refreshConversations = useCallback(async () => {
    setLoadingList(true);
    try {
      if (mode === "browser") {
        const result = await apiRequest("/ai/tutor/conversations");
        setConversations(result.conversations.map((conversation) => ({
          id: conversation._id,
          title: conversation.title || conversation.topic,
          messageCount: conversation.messages?.length || 0
        })));
      } else {
        const result = await apiRequest("/voice/conversations");
        setConversations(result.conversations);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoadingList(false);
    }
  }, [mode]);

  useEffect(() => {
    setConversationId("");
    setMessages([]);
    setError("");
    setLiveSessionKey((key) => key + 1);
    refreshConversations();
  }, [mode, refreshConversations]);

  async function selectConversation(id) {
    setError("");
    setLiveSessionKey((key) => key + 1);
    try {
      const path = mode === "browser"
        ? `/ai/tutor/conversations/${id}`
        : `/voice/conversations/${id}`;
      const result = await apiRequest(path);
      setConversationId(id);
      setMessages(mode === "browser"
        ? formatConversationMessages(result.conversation.messages)
        : result.conversation.messages);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  function newConversation() {
    setLiveSessionKey((key) => key + 1);
    setConversationId("");
    setMessages([]);
    setError("");
  }

  async function deleteConversation() {
    if (!conversationId || !window.confirm("Delete this saved conversation?")) return;
    setError("");
    try {
      const path = mode === "browser"
        ? `/ai/tutor/conversations/${conversationId}`
        : `/voice/conversations/${conversationId}`;
      await apiRequest(path, { method: "DELETE" });
      setConversations((items) => items.filter((item) => item.id !== conversationId));
      newConversation();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function playReply(message) {
    if (!message.audioUrl) return;
    setError("");
    try {
      const audio = await apiRequestBlob(message.audioUrl);
      if (replyAudioUrlRef.current) URL.revokeObjectURL(replyAudioUrlRef.current);
      const nextUrl = URL.createObjectURL(audio);
      replyAudioUrlRef.current = nextUrl;
      setReplyAudioUrl(nextUrl);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Voice learning"
        title="Talk with your AI tutor"
        description="Speak in English or Hindi. Browser speech handles the microphone and audio; your authenticated AI Tutor generates and saves the answers."
        actions={<Button onClick={newConversation} type="button" variant="secondary"><Plus className="h-4 w-4" />New conversation</Button>}
      />
      {error && <div className="mb-5"><ErrorState error={error} /></div>}
      <div className="grid gap-5 xl:grid-cols-[270px_minmax(0,1fr)]">
        <Panel title="Conversations" description="Saved to your account">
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
                  <span className="mt-1 block text-xs font-normal text-slate-500">{conversation.messageCount} {conversation.messageCount === 1 ? "turn" : "messages"}</span>
                </button>
              ))}
            </div>
          ) : <EmptyState title="No conversations yet" description="Your spoken questions and tutor replies will appear here." />}
        </Panel>

        <div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2" role="tablist" aria-label="Voice Tutor mode">
              <Button aria-selected={mode === "browser"} onClick={() => setMode("browser")} role="tab" type="button" variant={mode === "browser" ? "primary" : "secondary"}>Free browser voice</Button>
              <Button aria-selected={mode === "live"} onClick={() => setMode("live")} role="tab" type="button" variant={mode === "live" ? "primary" : "secondary"}>Gemini Live (optional)</Button>
            </div>
            {mode === "browser" && (
              <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300" htmlFor="browser-voice-language">
                Language
                <select
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  id="browser-voice-language"
                  onChange={(event) => setLanguage(event.target.value)}
                  value={language}
                >
                  <option value="en">English</option>
                  <option value="hi">Hindi</option>
                  <option value="hinglish">Hinglish</option>
                </select>
              </label>
            )}
          </div>
          {conversationId && (
            <div className="mb-3 flex justify-end">
              <Button onClick={deleteConversation} type="button" variant="danger"><Trash2 className="h-4 w-4" />Delete conversation</Button>
            </div>
          )}
          {mode === "browser" ? (
            <BrowserSpeechTutor
              conversationId={conversationId}
              language={language}
              messages={messages}
              onConversationId={setConversationId}
              onError={setError}
              onMessages={setMessages}
              onSaved={refreshConversations}
            />
          ) : (
            <>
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
              {replyAudioUrl && <audio aria-label="Saved spoken tutor reply" className="mt-3 w-full" controls src={replyAudioUrl} />}
            </>
          )}
        </div>
      </div>
    </>
  );
}
