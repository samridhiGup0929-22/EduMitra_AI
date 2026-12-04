import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Clock3, Pause, Play, RotateCcw } from "lucide-react";
import { Button, EmptyState, ErrorState, LoadingState, PageHeader, Panel } from "../components/Ui.jsx";
import { apiRequest } from "../services/apiClient.js";

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

export default function TimerPage() {
  const [timer, setTimer] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [studyMinutes, setStudyMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);
  const [subject, setSubject] = useState("");
  const [topic, setTopic] = useState("");
  const [now, setNow] = useState(Date.now());
  const phaseCompletedRef = useRef(false);

  const loadTimer = useCallback(async () => {
    try {
      const [stateResult, historyResult] = await Promise.all([
        apiRequest("/timer/state"),
        apiRequest("/timer/history?limit=20")
      ]);
      setTimer(stateResult.state);
      setHistory(historyResult.sessions);
      setStudyMinutes(stateResult.state.studyDurationSeconds / 60);
      setBreakMinutes(stateResult.state.breakDurationSeconds / 60);
      setSubject(stateResult.state.subject || "");
      setTopic(stateResult.state.topic || "");
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadTimer(); }, [loadTimer]);
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  const remaining = timer?.status === "running" && timer.phaseEndsAt
    ? Math.max(0, Math.ceil((new Date(timer.phaseEndsAt).getTime() - now) / 1000))
    : timer?.remainingSeconds || 0;

  useEffect(() => {
    if (!timer || timer.status !== "running" || remaining > 0 || phaseCompletedRef.current) return;
    phaseCompletedRef.current = true;
    loadTimer().finally(() => { phaseCompletedRef.current = false; });
  }, [loadTimer, remaining, timer]);

  async function perform(action, body) {
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/timer/${action}`, { method: "POST", ...(body ? { body } : {}) });
      await loadTimer();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingState label="Restoring your saved timer..." />;

  const phaseDuration = timer?.phaseDurationSeconds || timer?.studyDurationSeconds || 1500;
  const progress = phaseDuration ? Math.max(0, Math.min(1, (phaseDuration - remaining) / phaseDuration)) : 0;

  return (
    <>
      <PageHeader eyebrow="Focus time" title="Pomodoro study timer" description="Your timer state is saved to your account. Completed study intervals contribute to your real study-time history and daily goal." />
      {error && <div className="mb-5"><ErrorState error={error} onRetry={loadTimer} /></div>}
      {timer && <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <Panel className="flex flex-col items-center px-5 py-8 sm:py-12">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200"><Clock3 className="h-4 w-4" />{timer.phase === "study" ? "Focus session" : "Break time"}</div>
          <div aria-label={`${formatTime(remaining)} remaining`} className="relative grid h-64 w-64 place-items-center rounded-full sm:h-72 sm:w-72" role="timer" style={{ background: `conic-gradient(#4f46e5 ${progress * 360}deg, #e2e8f0 0deg)` }}>
            <div className="grid h-[calc(100%-16px)] w-[calc(100%-16px)] place-items-center rounded-full bg-white dark:bg-slate-900">
              <div className="text-center"><p className="font-mono text-6xl font-bold tracking-tight text-slate-900 dark:text-white">{formatTime(remaining)}</p><p className="mt-2 text-sm text-slate-500">{timer.status === "running" ? "In progress" : timer.status === "paused" ? "Paused" : "Ready when you are"}</p></div>
            </div>
          </div>
          <div className="mt-7 flex flex-wrap justify-center gap-2">
            {timer.status === "idle" && <Button disabled={busy} onClick={() => perform("start", { studyDurationMinutes: Number(studyMinutes), breakDurationMinutes: Number(breakMinutes), subject, topic })}><Play className="h-4 w-4" />Start</Button>}
            {timer.status === "running" && <Button disabled={busy} onClick={() => perform("pause")}><Pause className="h-4 w-4" />Pause</Button>}
            {timer.status === "paused" && <Button disabled={busy} onClick={() => perform("resume")}><Play className="h-4 w-4" />Resume</Button>}
            {timer.status !== "idle" && <Button disabled={busy} onClick={() => perform("complete")} variant="secondary"><Check className="h-4 w-4" />Complete phase</Button>}
            <Button disabled={busy} onClick={() => perform("reset", { studyDurationMinutes: Number(studyMinutes), breakDurationMinutes: Number(breakMinutes), subject, topic })} variant="secondary"><RotateCcw className="h-4 w-4" />Reset</Button>
          </div>
          {timer.topic && <p className="mt-4 text-sm text-slate-500">{timer.subject ? `${timer.subject} · ` : ""}{timer.topic}</p>}
        </Panel>

        <div className="space-y-6">
          <Panel title="Timer settings" description="Set a focus and break length before starting. Defaults are 25 and 5 minutes.">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Study minutes<input className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950" disabled={timer.status !== "idle"} max={240} min={1} onChange={(event) => setStudyMinutes(event.target.value)} type="number" value={studyMinutes} /></label>
              <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Break minutes<input className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950" disabled={timer.status !== "idle"} max={60} min={1} onChange={(event) => setBreakMinutes(event.target.value)} type="number" value={breakMinutes} /></label>
              <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Subject<input className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950" disabled={timer.status !== "idle"} maxLength={120} onChange={(event) => setSubject(event.target.value)} value={subject} /></label>
              <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Topic<input className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950" disabled={timer.status !== "idle"} maxLength={200} onChange={(event) => setTopic(event.target.value)} value={topic} /></label>
            </div>
          </Panel>
          <Panel title="Completed focus sessions" description="Only completed timer intervals are counted toward your study history.">
            {history.length ? <div className="space-y-2">{history.map((item) => <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800" key={item._id}><div><p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{item.topic || item.subject || "Study interval"}</p><p className="mt-1 text-xs text-slate-500">{formatDate(item.completedAt)}</p></div><span className="text-sm font-bold text-indigo-700 dark:text-indigo-300">{Math.round(item.durationSeconds / 60)} min</span></div>)}</div> : <EmptyState title="No completed study intervals yet" description="Your completed focus sessions will be recorded here. Paused or reset time is not counted as completed study." />}
          </Panel>
        </div>
      </div>}
    </>
  );
}
