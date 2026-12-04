import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Clock3, Pencil, Plus, Trash2 } from "lucide-react";
import { Button, EmptyState, ErrorState, LoadingState, Modal, PageHeader, Panel } from "../components/Ui.jsx";
import { apiRequest } from "../services/apiClient.js";

const dayMs = 24 * 60 * 60 * 1000;

function localDateKey(date) {
  const value = new Date(date);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

function startOfWeek(date) {
  const value = new Date(date);
  value.setHours(0, 0, 0, 0);
  value.setDate(value.getDate() - ((value.getDay() + 6) % 7));
  return value;
}

function toLocalInput(date) {
  const value = new Date(date);
  const offset = value.getTimezoneOffset() * 60_000;
  return new Date(value.getTime() - offset).toISOString().slice(0, 16);
}

function initialForm() {
  const start = new Date();
  start.setMinutes(0, 0, 0);
  start.setHours(start.getHours() + 1);
  const end = new Date(start.getTime() + 45 * 60_000);
  return { subject: "", topic: "", description: "", startAt: toLocalInput(start), endAt: toLocalInput(end), breakDurationMinutes: 5 };
}

function dateLabel(date, options = { weekday: "long", month: "short", day: "numeric" }) {
  return new Intl.DateTimeFormat(undefined, options).format(date);
}

export default function PlannerPage() {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [view, setView] = useState("week");
  const [anchorDate, setAnchorDate] = useState(new Date());
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);

  const range = useMemo(() => {
    if (view === "day") {
      const start = new Date(anchorDate);
      start.setHours(0, 0, 0, 0);
      return { from: start, to: new Date(start.getTime() + dayMs - 1) };
    }
    const start = startOfWeek(anchorDate);
    return { from: start, to: new Date(start.getTime() + 7 * dayMs - 1) };
  }, [anchorDate, view]);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams({ from: range.from.toISOString(), to: range.to.toISOString() });
      const result = await apiRequest(`/planner/sessions?${query}`);
      setSessions(result.sessions);
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => { loadSessions(); }, [loadSessions]);

  function openCreate() {
    setEditingId("");
    setForm(initialForm());
    setModalOpen(true);
  }

  function openEdit(session) {
    setEditingId(session._id);
    setForm({
      subject: session.subject,
      topic: session.topic,
      description: session.description || "",
      startAt: toLocalInput(session.startAt),
      endAt: toLocalInput(session.endAt),
      breakDurationMinutes: session.breakDurationMinutes ?? 5
    });
    setModalOpen(true);
  }

  async function saveSession(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const body = {
      ...form,
      startAt: new Date(form.startAt).toISOString(),
      endAt: new Date(form.endAt).toISOString(),
      breakDurationMinutes: Number(form.breakDurationMinutes)
    };
    try {
      await apiRequest(editingId ? `/planner/sessions/${editingId}` : "/planner/sessions", {
        method: editingId ? "PUT" : "POST",
        body
      });
      setModalOpen(false);
      await loadSessions();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function completeSession(id) {
    try {
      await apiRequest(`/planner/sessions/${id}/complete`, { method: "PATCH", body: { completed: true } });
      await loadSessions();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function deleteSession(id) {
    if (!window.confirm("Delete this scheduled study session?")) return;
    try {
      await apiRequest(`/planner/sessions/${id}`, { method: "DELETE" });
      await loadSessions();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  function moveRange(direction) {
    setAnchorDate((date) => new Date(date.getTime() + direction * (view === "day" ? dayMs : 7 * dayMs)));
  }

  const days = view === "day"
    ? [new Date(anchorDate)]
    : Array.from({ length: 7 }, (_, index) => new Date(range.from.getTime() + index * dayMs));

  return (
    <>
      <PageHeader eyebrow="Study planner" title="Make time for what matters" description="Create and manage your study sessions. Your schedule is saved to your EduMitra account." actions={<Button onClick={openCreate}><Plus className="h-4 w-4" />Add session</Button>} />
      {error && <div className="mb-5"><ErrorState error={error} onRetry={loadSessions} /></div>}
      <Panel>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button onClick={() => moveRange(-1)} variant="secondary" aria-label="Previous period"><ChevronLeft className="h-4 w-4" /></Button>
            <h2 className="min-w-36 text-center text-sm font-bold text-slate-800 dark:text-white">{view === "day" ? dateLabel(anchorDate) : `${dateLabel(range.from, { month: "short", day: "numeric" })} – ${dateLabel(new Date(range.to.getTime() - 1), { month: "short", day: "numeric" })}`}</h2>
            <Button onClick={() => moveRange(1)} variant="secondary" aria-label="Next period"><ChevronRight className="h-4 w-4" /></Button>
            <Button onClick={() => setAnchorDate(new Date())} variant="secondary">Today</Button>
          </div>
          <div className="flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            {["day", "week"].map((item) => <button className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${view === item ? "bg-white text-indigo-700 shadow-sm dark:bg-slate-700 dark:text-indigo-200" : "text-slate-500"}`} key={item} onClick={() => setView(item)} type="button">{item === "day" ? "Daily" : "Weekly"}</button>)}
          </div>
        </div>
        {loading ? <LoadingState label="Loading your timetable..." /> : sessions.length === 0 ? (
          <EmptyState title="No sessions scheduled in this period" description="Add a session to create a clear, flexible study timetable." action={<Button onClick={openCreate}><Plus className="h-4 w-4" />Add session</Button>} />
        ) : (
          <div className={`grid gap-3 ${view === "week" ? "md:grid-cols-2 xl:grid-cols-3" : ""}`}>
            {days.map((day) => {
              const daySessions = sessions.filter((session) => localDateKey(session.startAt) === localDateKey(day));
              return (
                <section className="rounded-xl border border-slate-200 p-3 dark:border-slate-800" key={localDateKey(day)}>
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-800 dark:text-white">{dateLabel(day)}</h3>
                    <span className="text-xs text-slate-500">{daySessions.length} {daySessions.length === 1 ? "session" : "sessions"}</span>
                  </div>
                  {daySessions.length > 0 && <p className="mb-3 text-xs text-slate-500">{Math.round((daySessions.filter((session) => session.status === "completed").length / daySessions.length) * 100)}% completed</p>}
                  {!daySessions.length ? <p className="py-4 text-center text-xs text-slate-400">No sessions</p> : (
                    <div className="space-y-2">
                      {daySessions.map((session) => (
                        <article className={`rounded-xl border p-3 ${session.status === "completed" ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/20" : "border-indigo-100 bg-indigo-50/60 dark:border-indigo-900 dark:bg-indigo-950/20"}`} key={session._id}>
                          <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{session.subject}</p><p className="mt-1 truncate text-xs text-slate-600 dark:text-slate-300">{session.topic}</p></div><span className="shrink-0 rounded-full bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 dark:bg-slate-900 dark:text-slate-300">{session.status}</span></div>
                          <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500"><Clock3 className="h-3.5 w-3.5" />{new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(session.startAt))} – {new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(session.endAt))}</p>
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {session.status === "scheduled" && <button className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-slate-900 dark:text-emerald-300" onClick={() => completeSession(session._id)} type="button"><Check className="h-3.5 w-3.5" />Complete</button>}
                            {session.status === "scheduled" && <button aria-label={`Edit ${session.topic}`} className="rounded-lg bg-white p-1.5 text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300" onClick={() => openEdit(session)} type="button"><Pencil className="h-3.5 w-3.5" /></button>}
                            <button aria-label={`Delete ${session.topic}`} className="rounded-lg bg-white p-1.5 text-rose-600 hover:bg-rose-50 dark:bg-slate-900" onClick={() => deleteSession(session._id)} type="button"><Trash2 className="h-3.5 w-3.5" /></button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </Panel>

      {modalOpen && <Modal onClose={() => setModalOpen(false)} title={editingId ? "Edit study session" : "Add study session"}>
        <form className="space-y-4" onSubmit={saveSession}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Subject<input className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950" maxLength={120} onChange={(event) => setForm({ ...form, subject: event.target.value })} required value={form.subject} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Topic<input className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950" maxLength={200} onChange={(event) => setForm({ ...form, topic: event.target.value })} required value={form.topic} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Start<input className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950" onChange={(event) => setForm({ ...form, startAt: event.target.value })} required type="datetime-local" value={form.startAt} /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">End<input className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950" onChange={(event) => setForm({ ...form, endAt: event.target.value })} required type="datetime-local" value={form.endAt} /></label>
          </div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Notes<textarea className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950" maxLength={2000} onChange={(event) => setForm({ ...form, description: event.target.value })} rows={3} value={form.description} /></label>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Break duration (minutes)<input className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950" max={120} min={0} onChange={(event) => setForm({ ...form, breakDurationMinutes: event.target.value })} type="number" value={form.breakDurationMinutes} /></label>
          {error && <p className="whitespace-pre-line text-sm text-rose-700" role="alert">{error}</p>}
          <div className="flex justify-end gap-2"><Button onClick={() => setModalOpen(false)} type="button" variant="secondary">Cancel</Button><Button disabled={saving} type="submit">{saving ? "Saving..." : editingId ? "Save changes" : "Create session"}</Button></div>
        </form>
      </Modal>}
    </>
  );
}
