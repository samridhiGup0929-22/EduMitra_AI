import { useCallback, useEffect, useState } from "react";
import { ArrowRight, BookOpen, BrainCircuit, CalendarPlus, Clock3, FileText, Flame, Target } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { apiRequest } from "../services/apiClient.js";
import { EmptyState, ErrorState, LoadingState, PageHeader, Panel } from "../components/Ui.jsx";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";

function formatTime(value) {
  return new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiRequest("/dashboard/summary");
      setSummary(result.summary);
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadSummary(); }, [loadSummary]);

  return (
    <>
      <PageHeader
        eyebrow="Your learning space"
        title={`Welcome back, ${user?.name?.split(" ")[0] || "Student"}`}
        description="A clear view of your learning, built from your saved study sessions and quiz attempts."
        actions={<Link className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700" to="/planner"><CalendarPlus className="h-4 w-4" />Plan a session</Link>}
      />
      {loading && <LoadingState label="Loading your learning summary..." />}
      {error && <ErrorState error={error} onRetry={loadSummary} />}
      {!loading && summary && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Panel className="relative overflow-hidden">
              <div className="flex items-start justify-between">
                <div><p className="text-sm text-slate-500 dark:text-slate-400">Today’s goal</p><p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{summary.goal.completedMinutes}<span className="ml-1 text-sm font-medium text-slate-500">/ {summary.goal.targetMinutes} min</span></p></div>
                <Target className="h-5 w-5 text-indigo-600 dark:text-indigo-300" />
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${summary.goal.progressPercent}%` }} /></div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{summary.goal.progressPercent}% from completed Pomodoro intervals</p>
            </Panel>
            <Panel>
              <div className="flex items-start justify-between">              <div><p className="text-sm text-slate-500 dark:text-slate-400">Study streak</p><p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{summary.streak.days ?? "Off"}<span className="ml-1 text-sm font-medium text-slate-500">{summary.streak.days === null ? "" : " days"}</span></p></div><Flame className="h-5 w-5 text-orange-500" /></div>
              <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">{summary.streak.days === null ? "Progress analytics are disabled in privacy settings" : summary.streak.hasActivityThisWeek ? "Based on recorded study intervals" : "Complete a study interval to begin tracking"}</p>
            </Panel>
            <Panel>
              <div className="flex items-start justify-between"><div><p className="text-sm text-slate-500 dark:text-slate-400">Quiz attempts</p><p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{summary.quizSummary.attempts ?? "Off"}</p></div><BookOpen className="h-5 w-5 text-indigo-600 dark:text-indigo-300" /></div>
              <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">{summary.quizSummary.attempts === null ? "Progress analytics are disabled in privacy settings" : summary.quizSummary.recentAverageScore === null ? "No quiz results yet" : `Recent average: ${summary.quizSummary.recentAverageScore}%`}</p>
            </Panel>
            <Panel>
              <div className="flex items-start justify-between"><div><p className="text-sm text-slate-500 dark:text-slate-400">Focus timer</p>              <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">25<span className="ml-1 text-sm font-medium text-slate-500"> min</span></p></div><Clock3 className="h-5 w-5 text-indigo-600 dark:text-indigo-300" /></div>
              <Link className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:underline dark:text-indigo-300" to="/timer">Open Pomodoro timer <ArrowRight className="h-3.5 w-3.5" /></Link>
            </Panel>
          </div>

          <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
            <Panel title="Learning activity" description="Study time from completed Pomodoro intervals over the last seven days.">
              {summary.weeklyStudy.some((day) => day.studyMinutes > 0) ? (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={summary.weeklyStudy} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "#64748b", fontSize: 12 }} />
                      <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "#64748b", fontSize: 12 }} />
                      <Tooltip formatter={(value) => [`${Math.round(value)} min`, "Study time"]} />
                      <Line type="monotone" dataKey="studyMinutes" stroke="#4f46e5" strokeWidth={3} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : <EmptyState title={summary.analyticsEnabled ? "Your study activity will appear here" : "Progress analytics are turned off"} description={summary.analyticsEnabled ? "Completed timer sessions are recorded automatically. Start a focus session when you’re ready." : "You can enable this in Settings → Account and privacy."} action={summary.analyticsEnabled && <Link className="text-sm font-semibold text-indigo-700 dark:text-indigo-300" to="/timer">Start a study timer</Link>} />}
            </Panel>
            <Panel title="Upcoming sessions" description="Your next scheduled study blocks.">
              {summary.upcomingSessions.length ? (
                <div className="space-y-3">
                  {summary.upcomingSessions.map((session) => (
                    <div className="rounded-xl border border-slate-100 p-3 dark:border-slate-800" key={session._id}>
                      <div className="flex items-start justify-between gap-3"><div><p className="font-semibold text-slate-800 dark:text-slate-100">{session.subject}</p><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{session.topic}</p></div><span className="whitespace-nowrap text-xs text-slate-500">{formatTime(session.startAt)}</span></div>
                    </div>
                  ))}
                  <Link className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-700 dark:text-indigo-300" to="/planner">Open planner <ArrowRight className="h-4 w-4" /></Link>
                </div>
              ) : <EmptyState title="No upcoming sessions" description="Schedule a study block to make time for your next topic." action={<Link className="text-sm font-semibold text-indigo-700 dark:text-indigo-300" to="/planner">Create a study session</Link>} />}
            </Panel>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Recent activity" description="Your latest completed study intervals and quiz attempts.">
              {summary.recentActivity.length ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {summary.recentActivity.map((item) => (
                    <div className="flex items-center justify-between gap-3 py-3" key={item.id}>
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200">{item.type === "study" ? <Clock3 className="h-4 w-4" /> : <BookOpen className="h-4 w-4" />}</span>
                        <div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{item.title}</p><p className="mt-1 text-xs text-slate-500">{item.type === "study" ? `${item.durationMinutes} minutes studied` : `Quiz score: ${item.score}%`}</p></div>
                      </div>
                      <time className="shrink-0 text-xs text-slate-500">{formatTime(item.occurredAt)}</time>
                    </div>
                  ))}
                </div>
              ) : <EmptyState title={summary.analyticsEnabled ? "No activity recorded yet" : "Progress analytics are turned off"} description={summary.analyticsEnabled ? "Your real learning history will show here as you study and complete quizzes." : "Enable activity analytics in Settings to view your history here."} />}
            </Panel>
            <Panel title="Topic insights" description="Based on at least two recorded answers per topic.">
              <div className="space-y-4">
                <div><h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300">Topics to revisit</h3>{summary.weakTopics.length ? <div className="space-y-2">{summary.weakTopics.map((topic) => <div className="flex items-center justify-between gap-3 rounded-xl bg-amber-50 px-4 py-3 dark:bg-amber-950/30" key={topic.topic}><div><p className="font-semibold text-slate-800 dark:text-slate-100">{topic.topic}</p><p className="mt-1 text-xs text-slate-500">{topic.correct} correct of {topic.total} answers</p></div><span className="rounded-full bg-white px-3 py-1 text-sm font-bold text-amber-800 dark:bg-slate-900 dark:text-amber-300">{topic.accuracy}%</span></div>)}</div> : <p className="text-sm text-slate-500">Not enough evidence for weak-topic signals yet.</p>}</div>
                <div><h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">Strong topics</h3>{summary.strongTopics.length ? <div className="space-y-2">{summary.strongTopics.map((topic) => <div className="flex items-center justify-between gap-3 rounded-xl bg-emerald-50 px-4 py-3 dark:bg-emerald-950/30" key={topic.topic}><div><p className="font-semibold text-slate-800 dark:text-slate-100">{topic.topic}</p><p className="mt-1 text-xs text-slate-500">{topic.correct} correct of {topic.total} answers</p></div><span className="rounded-full bg-white px-3 py-1 text-sm font-bold text-emerald-800 dark:bg-slate-900 dark:text-emerald-300">{topic.accuracy}%</span></div>)}</div> : <p className="text-sm text-slate-500">Strong-topic signals appear at 80% accuracy or higher.</p>}</div>
              </div>
            </Panel>
          </div>

          <Panel title="Quick actions" description="Pick up where you want to learn next.">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[
                [BrainCircuit, "Ask your AI tutor", "Get a step-by-step explanation", "/ai-tutor"],
                [CalendarPlus, "Plan a study session", "Set a subject and time", "/planner"],
                [BookOpen, "Practice a quiz", "Generate questions for a topic", "/quiz"],
                [FileText, "Review your notes", "Open saved learning notes", "/notes"]
              ].map(([Icon, title, description, to]) => (
                <Link className="group rounded-xl border border-slate-200 p-4 transition hover:border-indigo-300 hover:bg-indigo-50/50 dark:border-slate-800 dark:hover:border-indigo-800 dark:hover:bg-indigo-950/30" key={to} to={to}>
                  <Icon className="h-5 w-5 text-indigo-600 dark:text-indigo-300" />
                  <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-white">{title}</p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{description}</p>
                </Link>
              ))}
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}
