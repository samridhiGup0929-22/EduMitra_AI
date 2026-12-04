import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, BrainCircuit, MessageCircle, Plus, Sparkles, Trash2 } from "lucide-react";
import { usePreferences } from "../auth/PreferencesContext.jsx";
import { ErrorState, LoadingState, PageHeader, Panel } from "../components/Ui.jsx";
import { apiRequest } from "../services/apiClient.js";

function AnswerCard({ answer, onFollowUp }) {
  if (!answer) return null;
  return (
    <div className="space-y-4">
      {answer.definition && <div><h3 className="text-sm font-bold text-indigo-700 dark:text-indigo-300">In brief</h3><p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-700 dark:text-slate-200">{answer.definition}</p></div>}
      <div><h3 className="text-sm font-bold text-slate-900 dark:text-white">Explanation</h3><p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-700 dark:text-slate-200">{answer.explanation}</p></div>
      {answer.summary && <div><h3 className="text-sm font-bold text-slate-900 dark:text-white">Summary</h3><p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-700 dark:text-slate-200">{answer.summary}</p></div>}
      {answer.teaching_steps?.length > 0 && <div><h3 className="text-sm font-bold text-slate-900 dark:text-white">Step by step</h3><ol className="mt-2 list-inside list-decimal space-y-2 text-sm leading-6 text-slate-700 dark:text-slate-200">{answer.teaching_steps.map((step, index) => <li key={`${index}-${step}`}>{step}</li>)}</ol></div>}
      {answer.real_world_examples?.length > 0 && <div><h3 className="text-sm font-bold text-slate-900 dark:text-white">Examples</h3><ul className="mt-2 list-inside list-disc space-y-1 text-sm leading-6 text-slate-700 dark:text-slate-200">{answer.real_world_examples.map((example) => <li key={example}>{example}</li>)}</ul></div>}
      {answer.follow_up_questions?.length > 0 && <div><h3 className="text-sm font-bold text-slate-900 dark:text-white">Explore next</h3><div className="mt-2 flex flex-wrap gap-2">{answer.follow_up_questions.map((question) => <button className="rounded-full bg-slate-100 px-3 py-1.5 text-left text-xs text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-indigo-950 dark:hover:text-indigo-200" key={question} onClick={() => onFollowUp(question)} type="button">{question}</button>)}</div></div>}
    </div>
  );
}

export default function AITutorPage() {
  const { preferences } = usePreferences();
  const [conversations, setConversations] = useState([]);
  const [conversationId, setConversationId] = useState("");
  const [hasAnswer, setHasAnswer] = useState(false);
  const [topic, setTopic] = useState("");
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [answer, setAnswer] = useState(null);
  const [language, setLanguage] = useState(preferences.learning.language);
  const [level, setLevel] = useState(preferences.learning.level);
  const [explanationStyle, setExplanationStyle] = useState(preferences.learning.explanationStyle);
  const [busy, setBusy] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [error, setError] = useState("");
  const questionInput = useRef(null);
  const formRef = useRef(null);
  const [retryMode, setRetryMode] = useState(null);
  const [retryConversationId, setRetryConversationId] = useState("");
  const [deletingConversation, setDeletingConversation] = useState(false);

  const loadConversations = useCallback(async () => {
    setLoadingList(true);
    try {
      const result = await apiRequest("/ai/tutor/conversations");
      setConversations(result.conversations);
      setError("");
      setRetryMode(null);
    } catch (requestError) {
      setError(requestError.message);
      setRetryMode("conversations");
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => { loadConversations(); }, [loadConversations]);
  useEffect(() => { setLanguage(preferences.learning.language); }, [preferences.learning.language]);
  useEffect(() => { setLevel(preferences.learning.level); }, [preferences.learning.level]);
  useEffect(() => { setExplanationStyle(preferences.learning.explanationStyle); }, [preferences.learning.explanationStyle]);

  function chooseFollowUp(questionText) {
    setQuestion(questionText);
    questionInput.current?.focus();
  }

  async function selectConversation(id) {
    setError("");
    setRetryMode(null);
    setAnswer(null);
    try {
      const result = await apiRequest(`/ai/tutor/conversations/${id}`);
      const conversation = result.conversation;
      setConversationId(conversation._id);
      setTopic(conversation.topic);
      setMessages(conversation.messages || []);
      setHasAnswer(conversation.messages?.length > 0);
    } catch (requestError) {
      setError(requestError.message);
      setRetryConversationId(id);
      setRetryMode("conversation");
    }
  }

  function newConversation() {
    setConversationId("");
    setTopic("");
    setQuestion("");
    setMessages([]);
    setAnswer(null);
    setHasAnswer(false);
    setError("");
    setRetryMode(null);
  }

  async function clearConversation() {
    if (!conversationId) {
      newConversation();
      return;
    }
    if (!window.confirm("Delete this saved tutor conversation? This cannot be undone.")) return;

    setDeletingConversation(true);
    setError("");
    try {
      await apiRequest(`/ai/tutor/conversations/${conversationId}`, { method: "DELETE" });
      setConversations((items) => items.filter((item) => item._id !== conversationId));
      newConversation();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setDeletingConversation(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    const trimmedTopic = topic.trim();
    const trimmedQuestion = question.trim();
    if ((!hasAnswer && !trimmedTopic) || (hasAnswer && !trimmedQuestion)) {
      setError(hasAnswer ? "Write a follow-up question first." : "Enter a topic to begin learning.");
      return;
    }

    setBusy(true);
    setError("");
    setRetryMode(null);
    setAnswer(null);
    const studentText = hasAnswer ? trimmedQuestion : `Explain ${trimmedTopic}`;
    setMessages((items) => [...items, { role: "student", content: studentText }]);
    try {
      const result = await apiRequest("/ai/tutor/explain", {
        method: "POST",
        body: hasAnswer
          ? {
              ...(conversationId
                ? { conversationId }
                : {
                    topic,
                    context: messages
                      .slice(-10)
                      .map(({ role, content }) => `${role}: ${content.slice(0, 2000)}`)
                      .join("\n")
                      .slice(0, 8000)
                  }),
              question: trimmedQuestion,
              action: "follow-up",
              language,
              level,
              explanationStyle
            }
          : { topic: trimmedTopic, action: "explain", language, level, explanationStyle }
      });
      setConversationId(result.conversationId);
      setHasAnswer(true);
      setAnswer(result.answer);
      setMessages((items) => [...items, { role: "assistant", content: result.answer.explanation }]);
      setTopic(trimmedTopic || topic);
      setQuestion("");
      await loadConversations();
    } catch (requestError) {
      setMessages((items) => items.slice(0, -1));
      setError(requestError.message);
      setRetryMode("request");
    } finally {
      setBusy(false);
    }
  }

  function retry() {
    if (retryMode === "request") formRef.current?.requestSubmit();
    if (retryMode === "conversations") loadConversations();
    if (retryMode === "conversation" && retryConversationId) selectConversation(retryConversationId);
  }

  return (
    <>
      <PageHeader eyebrow="Personal AI tutor" title="Learn any topic, step by step" description="Ask for an explanation, examples, or a follow-up. Responses use your learning preferences and are saved to your account." actions={<div className="flex flex-wrap gap-2"><button className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800" onClick={newConversation} type="button"><Plus className="h-4 w-4" />New conversation</button>{conversationId && <button className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-rose-200 bg-white px-4 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-rose-950/30" disabled={deletingConversation} onClick={clearConversation} type="button"><Trash2 className="h-4 w-4" />{deletingConversation ? "Deleting..." : "Clear conversation"}</button>}</div>} />
      {error && <div className="mb-5"><ErrorState error={error} onRetry={retryMode ? retry : undefined} /></div>}
      <div className="grid gap-5 xl:grid-cols-[270px_minmax(0,1fr)]">
        <Panel title="Your conversations" description="Saved to your EduMitra account" className="h-fit">
          {loadingList ? <LoadingState label="Loading conversations..." /> : conversations.length ? (
            <div className="max-h-[65vh] space-y-1 overflow-y-auto">
              {conversations.map((conversation) => (
                <button className={`w-full rounded-xl px-3 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800 ${conversation._id === conversationId ? "bg-indigo-50 dark:bg-indigo-950/60" : ""}`} key={conversation._id} onClick={() => selectConversation(conversation._id)} type="button">
                  <span className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100"><MessageCircle className="h-4 w-4 shrink-0 text-indigo-600" /><span className="truncate">{conversation.title}</span></span>
                  <span className="mt-1 block truncate pl-6 text-xs text-slate-500">{conversation.topic}</span>
                </button>
              ))}
            </div>
          ) : <p className="text-sm text-slate-500">Your tutor conversations will appear here.</p>}
        </Panel>

        <Panel className="flex min-h-[65vh] flex-col overflow-hidden p-0">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
            <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200"><BrainCircuit className="h-5 w-5" /></span><div><h2 className="font-semibold text-slate-900 dark:text-white">{topic || "Start a new topic"}</h2><p className="text-xs text-slate-500">Explanations tailored to your study level</p></div></div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs text-slate-500">Language<select aria-label="Response language" className="ml-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white" onChange={(event) => setLanguage(event.target.value)} value={language}><option value="en">English</option><option value="hi">Hindi</option><option value="hinglish">Hinglish</option></select></label>
              <label className="text-xs text-slate-500">Level<select aria-label="Learning level" className="ml-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white" onChange={(event) => setLevel(event.target.value)} value={level}><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label>
              <label className="text-xs text-slate-500">Style<select aria-label="Explanation style" className="ml-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white" onChange={(event) => setExplanationStyle(event.target.value)} value={explanationStyle}><option value="simple">Simple</option><option value="short">Short</option><option value="detailed">Detailed</option><option value="step-by-step">Step by step</option><option value="example-based">Example based</option></select></label>
            </div>
          </div>
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {!messages.length && !busy && <div className="grid min-h-64 place-items-center text-center"><div><Sparkles className="mx-auto h-8 w-8 text-indigo-500" /><p className="mt-3 font-semibold text-slate-800 dark:text-white">What would you like to understand?</p><p className="mt-1 text-sm text-slate-500">Start with any subject or topic you’re studying.</p></div></div>}
            {messages.map((message, index) => (
              <div className={`flex ${message.role === "student" ? "justify-end" : "justify-start"}`} key={`${index}-${message.content.slice(0, 14)}`}>
                <div className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-6 ${message.role === "student" ? "bg-indigo-600 text-white" : "bg-slate-50 text-slate-700 dark:bg-slate-800 dark:text-slate-200"}`}>{message.content}</div>
              </div>
            ))}
            {answer && <div className="rounded-2xl border border-indigo-100 bg-white p-5 dark:border-indigo-900 dark:bg-slate-950"><AnswerCard answer={answer} onFollowUp={chooseFollowUp} /></div>}
            {busy && <LoadingState label="Your tutor is preparing an explanation..." />}
          </div>
          <form className="border-t border-slate-100 p-4 dark:border-slate-800" onSubmit={submit} ref={formRef}>
            {!conversationId && <label className="mb-2 block text-xs font-semibold text-slate-600 dark:text-slate-300" htmlFor="tutor-topic">Topic</label>}
            <div className="flex gap-2">
              {!hasAnswer && <input autoComplete="off" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white" id="tutor-topic" maxLength={300} onChange={(event) => setTopic(event.target.value)} placeholder="e.g. Photosynthesis, quadratic equations..." value={topic} />}
              {hasAnswer && <input autoComplete="off" className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white" maxLength={5000} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask a follow-up question..." ref={questionInput} value={question} />}
              <button aria-label="Send to tutor" className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50" disabled={busy} type="submit"><ArrowUp className="h-5 w-5" /></button>
            </div>
          </form>
        </Panel>
      </div>
    </>
  );
}
