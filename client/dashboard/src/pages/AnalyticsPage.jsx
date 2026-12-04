import { useCallback, useEffect, useState } from "react";
import { Activity, Award, CalendarCheck, Clock3 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState, ErrorState, LoadingState, PageHeader, Panel } from "../components/Ui.jsx";
import { apiRequest } from "../services/apiClient.js";

export default function AnalyticsPage() {
  const [days, setDays] = useState(30);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiRequest(`/analytics/summary?days=${days}`);
      setAnalytics(result.analytics);
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => { loadAnalytics(); }, [loadAnalytics]);

  return (
    <>
      <PageHeader eyebrow="Progress analytics" title="Your learning, grounded in your activity" description="Study time comes from completed Pomodoro intervals; quiz results come from submitted attempts. Empty history is shown as empty, not estimated." actions={<select aria-label="Analytics period" className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900" onChange={(event) => setDays(Number(event.target.value))} value={days}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select>} />
      {error && <div className="mb-5"><ErrorState error={error} onRetry={loadAnalytics} /></div>}
      {loading && <LoadingState label="Calculating your learning analytics..." />}
      {!loading && analytics && <>
        <p className="mb-5 text-xs text-slate-500">Period: {analytics.range.from} – {analytics.range.to} ({analytics.range.timezone}) · Derived from saved account activity</p>
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            [Clock3, "Study time", `${analytics.summary.studyMinutes} min`, `${analytics.summary.completedStudyIntervals} completed intervals`],
            [Activity, "Quiz attempts", analytics.summary.quizAttempts, `${analytics.summary.allTimeQuizAttempts} all time`],
            [Award, "Average quiz score", analytics.summary.averageQuizScore === null ? "—" : `${analytics.summary.averageQuizScore}%`, analytics.summary.quizAttempts ? `Across ${analytics.summary.quizAttempts} attempts in this period` : "No attempts in this period"],
            [CalendarCheck, "Active study days", analytics.summary.activeStudyDays, `${analytics.summary.streakDays} day current streak`]
          ].map(([Icon, title, value, caption]) => <Panel key={title}><div className="flex items-start justify-between"><div><p className="text-sm text-slate-500 dark:text-slate-400">{title}</p><p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">{value}</p></div><Icon className="h-5 w-5 text-indigo-600 dark:text-indigo-300" /></div><p className="mt-3 text-xs text-slate-500">{caption}</p></Panel>)}
        </div>
        {analytics.summary.completedStudyIntervals === 0 && analytics.summary.quizAttempts === 0 ? <EmptyState title="No activity in this period" description="Complete focus timer intervals or submit quizzes to start building an accurate learning history." /> : (
          <div className="grid gap-6 xl:grid-cols-2">
            <Panel title="Daily study time" description="Minutes from completed focus intervals.">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={analytics.daily} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fill: "#64748b", fontSize: 10 }} minTickGap={24} tickFormatter={(value) => value.slice(5)} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "#64748b", fontSize: 12 }} />
                    <Tooltip formatter={(value) => [`${value} min`, "Study time"]} />
                    <Line dataKey="studyMinutes" type="monotone" stroke="#4f46e5" strokeWidth={2.5} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>
            <Panel title="Quiz attempts by day" description="Daily submitted attempts and mean score where available.">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.daily} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tickLine={false} axisLine={false} tick={{ fill: "#64748b", fontSize: 10 }} minTickGap={24} tickFormatter={(value) => value.slice(5)} />
                    <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "#64748b", fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="quizAttempts" fill="#6366f1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>
        )}
        <div className="mt-6 grid gap-6 xl:grid-cols-2">
          <Panel title="Study time by subject" description="Subjects are read from your completed Pomodoro records.">
            {analytics.subjects.length ? <div className="space-y-3">{analytics.subjects.map((subject) => <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-800" key={subject.subject}><span className="text-sm font-semibold text-slate-800 dark:text-slate-100">{subject.subject}</span><span className="text-sm text-slate-500">{subject.studyMinutes} min</span></div>)}</div> : <EmptyState title="No subject data yet" description="Add a subject to a timer session to see actual time grouped here." />}
          </Panel>
          <Panel title="Topics to revisit" description="Topics with at least two recorded answers and below 60% accuracy.">
            {analytics.weakTopics.length ? <div className="space-y-2">{analytics.weakTopics.map((topic) => <div className="flex items-center justify-between rounded-xl bg-amber-50 px-4 py-3 dark:bg-amber-950/30" key={topic.topic}><span className="text-sm font-semibold text-slate-800 dark:text-slate-100">{topic.topic} <span className="font-normal text-slate-500">({topic.total} answers)</span></span><span className="font-bold text-amber-800 dark:text-amber-300">{topic.accuracy}%</span></div>)}</div> : <EmptyState title="Not enough quiz evidence yet" description="Your topic insights will appear when enough quiz answers have been submitted." />}
          </Panel>
        </div>
        <Panel className="mt-6" title="Strong topics" description="Topics with at least two recorded answers and 80% accuracy or higher.">
          {analytics.strongTopics.length ? <div className="grid gap-2 sm:grid-cols-2">{analytics.strongTopics.map((topic) => <div className="flex items-center justify-between rounded-xl bg-emerald-50 px-4 py-3 dark:bg-emerald-950/30" key={topic.topic}><span className="text-sm font-semibold text-slate-800 dark:text-slate-100">{topic.topic} <span className="font-normal text-slate-500">({topic.total} answers)</span></span><span className="font-bold text-emerald-800 dark:text-emerald-300">{topic.accuracy}%</span></div>)}</div> : <EmptyState title="No strong-topic signal yet" description="Keep practicing to build enough real quiz evidence for strengths." />}
        </Panel>
      </>}
    </>
  );
}
