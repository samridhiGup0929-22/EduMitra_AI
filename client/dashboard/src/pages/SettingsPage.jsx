import { useEffect, useState } from "react";
import { BellRing, Check, LogOut, Moon, Palette, Sun, UserRound } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { usePreferences } from "../auth/PreferencesContext.jsx";
import { Button, ErrorState, PageHeader, Panel } from "../components/Ui.jsx";
import { apiRequest } from "../services/apiClient.js";

const weekDays = [
  ["mon", "Mon"], ["tue", "Tue"], ["wed", "Wed"], ["thu", "Thu"],
  ["fri", "Fri"], ["sat", "Sat"], ["sun", "Sun"]
];

export default function SettingsPage() {
  const { user, logout, updateUser } = useAuth();
  const { preferences, source, updatePreferences } = usePreferences();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [name, setName] = useState(user?.name || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [browserPermission, setBrowserPermission] = useState(
    typeof Notification === "undefined" ? "unsupported" : Notification.permission
  );
  const [busy, setBusy] = useState(false);
  const [scheduleDraft, setScheduleDraft] = useState(preferences.schedule);
  const [reminderDraft, setReminderDraft] = useState({ label: "", time: "18:00" });
  const [reminderDays, setReminderDays] = useState(preferences.schedule.preferredDays);

  useEffect(() => setScheduleDraft(preferences.schedule), [preferences.schedule]);

  async function savePreference(section, key, value) {
    setError("");
    setSaved("");
    try {
      await updatePreferences({ [section]: { [key]: value } });
      setSaved("Preference saved.");
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function saveName(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { user: updated } = await apiRequest("/users/me", { method: "PATCH", body: { name: name.trim() } });
      updateUser(updated);
      setSaved("Profile updated.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await apiRequest("/users/me/password", {
        method: "PATCH",
        body: { currentPassword, newPassword }
      });
      setCurrentPassword("");
      setNewPassword("");
      setSaved("Password changed successfully.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveSchedule(event) {
    event.preventDefault();
    if (scheduleDraft.startTime >= scheduleDraft.endTime) {
      setError("Study schedule end time must be after its start time.");
      return;
    }
    setError("");
    setSaved("");
    try {
      await updatePreferences({ schedule: scheduleDraft });
      setSaved("Study schedule saved.");
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function saveCustomReminders(customReminders, successMessage) {
    setError("");
    setSaved("");
    try {
      await updatePreferences({ notifications: { customReminders } });
      setSaved(successMessage);
      return true;
    } catch (requestError) {
      setError(requestError.message);
      return false;
    }
  }

  async function addCustomReminder(event) {
    event.preventDefault();
    const currentReminders = preferences.notifications.customReminders || [];
    if (currentReminders.length >= 5) {
      setError("You can save up to five custom learning reminders.");
      return;
    }
    if (!reminderDraft.label.trim() || reminderDays.length === 0) {
      setError("Add a reminder name and select at least one day.");
      return;
    }

    const savedReminder = await saveCustomReminders([
      ...currentReminders,
      {
        id: globalThis.crypto.randomUUID(),
        label: reminderDraft.label.trim(),
        time: reminderDraft.time,
        days: reminderDays,
        enabled: true
      }
    ], "Custom learning reminder added.");
    if (savedReminder) setReminderDraft({ label: "", time: "18:00" });
  }

  function toggleReminderDay(day, checked) {
    setReminderDays((current) => checked
      ? [...new Set([...current, day])]
      : current.filter((value) => value !== day));
  }

  async function requestNotificationPermission() {
    if (typeof Notification === "undefined") {
      setBrowserPermission("unsupported");
      return;
    }
    setBrowserPermission(await Notification.requestPermission());
  }

  function signOut() {
    logout();
    navigate("/login", { replace: true });
  }

  function updateDays(day, checked) {
    const current = scheduleDraft.preferredDays;
    const next = checked ? [...new Set([...current, day])] : current.filter((value) => value !== day);
    if (next.length) setScheduleDraft({ ...scheduleDraft, preferredDays: next });
  }

  return (
    <>
      <PageHeader eyebrow="Preferences and account" title="Settings" description={`Preferences are currently ${source === "server" ? "synced with your account" : "saved on this device"}. Appearance updates as you make changes.`} />
      {error && <div className="mb-5"><ErrorState error={error} /></div>}
      {saved && <p className="mb-5 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200" role="status"><Check className="h-4 w-4" />{saved}</p>}

      <div className="space-y-6">
        <Panel title="Appearance" description="Choose a theme and adjust how the dashboard feels.">
          <div className="grid gap-6 md:grid-cols-2">
            <fieldset><legend className="mb-2 text-sm font-semibold text-slate-800 dark:text-white">Theme</legend><div className="flex flex-wrap gap-2">{[["light", Sun, "Light"], ["dark", Moon, "Dark"], ["system", Palette, "System"]].map(([value, Icon, label]) => <button aria-pressed={preferences.appearance.theme === value} className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${preferences.appearance.theme === value ? "border-indigo-500 bg-indigo-50 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200" : "border-slate-200 dark:border-slate-700"}`} key={value} onClick={() => savePreference("appearance", "theme", value)} type="button"><Icon className="h-4 w-4" />{label}</button>)}</div></fieldset>
            <fieldset><legend className="mb-2 text-sm font-semibold text-slate-800 dark:text-white">Accent colour</legend><div className="flex gap-3">{[["indigo", "#4f46e5"], ["blue", "#2563eb"], ["teal", "#0f766e"], ["rose", "#e11d48"]].map(([value, color]) => <button aria-label={`${value} accent`} aria-pressed={preferences.appearance.accent === value} className={`h-9 w-9 rounded-full ring-offset-2 ring-offset-white transition dark:ring-offset-slate-900 ${preferences.appearance.accent === value ? "ring-2 ring-slate-900 dark:ring-white" : ""}`} key={value} onClick={() => savePreference("appearance", "accent", value)} style={{ backgroundColor: color }} type="button" />)}</div></fieldset>
            <label className="text-sm font-semibold text-slate-800 dark:text-white">Font size<select className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" onChange={(event) => savePreference("appearance", "fontSize", event.target.value)} value={preferences.appearance.fontSize}><option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option></select></label>
            <label className="text-sm font-semibold text-slate-800 dark:text-white">Layout density<select className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" onChange={(event) => savePreference("appearance", "density", event.target.value)} value={preferences.appearance.density}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></label>
          </div>
        </Panel>

        <Panel title="Study preferences" description="Used to tailor AI explanations, generated quizzes, and your daily goal.">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <label className="text-sm font-semibold text-slate-800 dark:text-white">Preferred language<select className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" onChange={(event) => savePreference("learning", "language", event.target.value)} value={preferences.learning.language}><option value="en">English</option><option value="hi">Hindi</option><option value="hinglish">Hinglish</option></select></label>
            <label className="text-sm font-semibold text-slate-800 dark:text-white">Learning level<select className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" onChange={(event) => savePreference("learning", "level", event.target.value)} value={preferences.learning.level}><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label>
            <label className="text-sm font-semibold text-slate-800 dark:text-white">Explanation style<select className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" onChange={(event) => savePreference("learning", "explanationStyle", event.target.value)} value={preferences.learning.explanationStyle}><option value="simple">Simple</option><option value="detailed">Detailed</option><option value="step-by-step">Step by step</option><option value="example-based">Example based</option></select></label>
            <label className="text-sm font-semibold text-slate-800 dark:text-white">Quiz difficulty<select className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" onChange={(event) => savePreference("learning", "quizDifficulty", event.target.value)} value={preferences.learning.quizDifficulty}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label>
            <label className="text-sm font-semibold text-slate-800 dark:text-white">Daily learning goal (minutes)<input className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" key={preferences.learning.dailyGoalMinutes} max={720} min={5} onBlur={(event) => savePreference("learning", "dailyGoalMinutes", Number(event.target.value))} type="number" defaultValue={preferences.learning.dailyGoalMinutes} /></label>
            <label className="text-sm font-semibold text-slate-800 dark:text-white">Subjects (comma separated)<input className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" key={preferences.learning.preferredSubjects.join(",")} onBlur={(event) => savePreference("learning", "preferredSubjects", event.target.value.split(",").map((subject) => subject.trim()).filter(Boolean))} defaultValue={preferences.learning.preferredSubjects.join(", ")} placeholder="Math, Biology, History" /></label>
          </div>
        </Panel>

        <Panel title="Study schedule" description="Set preferred study hours, session lengths, and reminder timing.">
          <form onSubmit={saveSchedule}>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <label className="text-sm font-semibold text-slate-800 dark:text-white">Start time<input className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" onChange={(event) => setScheduleDraft({ ...scheduleDraft, startTime: event.target.value })} type="time" value={scheduleDraft.startTime} /></label>
            <label className="text-sm font-semibold text-slate-800 dark:text-white">End time<input className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" onChange={(event) => setScheduleDraft({ ...scheduleDraft, endTime: event.target.value })} type="time" value={scheduleDraft.endTime} /></label>
            <label className="text-sm font-semibold text-slate-800 dark:text-white">Study duration (minutes)<input className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" max={240} min={5} onChange={(event) => setScheduleDraft({ ...scheduleDraft, studyDurationMinutes: Number(event.target.value) })} type="number" value={scheduleDraft.studyDurationMinutes} /></label>
            <label className="text-sm font-semibold text-slate-800 dark:text-white">Break duration (minutes)<input className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" max={60} min={1} onChange={(event) => setScheduleDraft({ ...scheduleDraft, breakDurationMinutes: Number(event.target.value) })} type="number" value={scheduleDraft.breakDurationMinutes} /></label>
            <label className="text-sm font-semibold text-slate-800 dark:text-white">Exam date<input className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" onChange={(event) => setScheduleDraft({ ...scheduleDraft, examDate: event.target.value || null })} type="date" value={scheduleDraft.examDate ? new Date(scheduleDraft.examDate).toISOString().slice(0, 10) : ""} /></label>
            <label className="text-sm font-semibold text-slate-800 dark:text-white">Timezone<input className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" maxLength={100} onChange={(event) => setScheduleDraft({ ...scheduleDraft, timezone: event.target.value })} value={scheduleDraft.timezone} /></label>
          </div>
          <fieldset className="mt-5"><legend className="mb-2 text-sm font-semibold text-slate-800 dark:text-white">Study days</legend><div className="flex flex-wrap gap-2">{weekDays.map(([day, label]) => <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700" key={day}><input checked={scheduleDraft.preferredDays.includes(day)} onChange={(event) => updateDays(day, event.target.checked)} type="checkbox" />{label}</label>)}</div></fieldset>
          <Button className="mt-5" type="submit">Save schedule</Button>
          </form>
        </Panel>

        <Panel title="Notifications" description="Smart reminders are available in the app. Browser notifications require your permission.">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
            <div><p className="font-semibold text-slate-800 dark:text-white">Browser notification permission</p><p className="mt-1 text-xs text-slate-500">Current status: {browserPermission}</p></div>
            <Button onClick={requestNotificationPermission} variant="secondary"><BellRing className="h-4 w-4" />{browserPermission === "granted" ? "Permission granted" : "Enable browser notifications"}</Button>
          </div>
          {browserPermission !== "granted" && <p className="mt-3 text-xs leading-5 text-slate-500">In-app notifications remain available if browser notifications are unavailable or declined.</p>}
          <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[
              ["enabled", "Enable all notifications"],
              ["upcomingSession", "Upcoming study sessions"],
              ["missedSession", "Missed session reminders"],
              ["dailyGoal", "Daily learning goal"],
              ["dailySummary", "Daily learning summary"],
              ["quiz", "Quiz reminders"]
            ].map(([key, label]) => <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 p-3 text-sm dark:border-slate-800" key={key}><span className="text-slate-700 dark:text-slate-200">{label}</span><input checked={preferences.notifications[key]} onChange={(event) => savePreference("notifications", key, event.target.checked)} type="checkbox" /></label>)}
            <label className="text-sm font-semibold text-slate-800 dark:text-white">Remind before (minutes)<input className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" max={1440} min={1} onBlur={(event) => savePreference("notifications", "reminderBeforeMinutes", Number(event.target.value))} type="number" defaultValue={preferences.notifications.reminderBeforeMinutes} /></label>
          </div>
          <div className="mt-6 border-t border-slate-100 pt-5 dark:border-slate-800">
            <h3 className="font-semibold text-slate-800 dark:text-white">Custom learning reminders</h3>
            <p className="mt-1 text-sm text-slate-500">Reminders are added to your in-app notification list when you open the dashboard after the selected time.</p>
            <div className="mt-3 space-y-2">
              {(preferences.notifications.customReminders || []).map((reminder) => (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-3 dark:border-slate-800" key={reminder.id}>
                  <div>
                    <p className="font-medium text-slate-800 dark:text-white">{reminder.label} <span className="font-normal text-slate-500">at {reminder.time}</span></p>
                    <p className="text-xs text-slate-500">{reminder.days.map((day) => weekDays.find(([value]) => value === day)?.[1]).join(", ")}</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                      <input checked={reminder.enabled} onChange={(event) => saveCustomReminders(
                        preferences.notifications.customReminders.map((item) => item.id === reminder.id
                          ? { ...item, enabled: event.target.checked }
                          : item),
                        "Custom reminder updated."
                      )} type="checkbox" />
                      Enabled
                    </label>
                    <Button onClick={() => saveCustomReminders(
                      preferences.notifications.customReminders.filter((item) => item.id !== reminder.id),
                      "Custom reminder removed."
                    )} variant="secondary">Remove</Button>
                  </div>
                </div>
              ))}
            </div>
            <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={addCustomReminder}>
              <label className="text-sm font-semibold text-slate-800 dark:text-white">Reminder name<input className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" maxLength={100} onChange={(event) => setReminderDraft({ ...reminderDraft, label: event.target.value })} required value={reminderDraft.label} /></label>
              <label className="text-sm font-semibold text-slate-800 dark:text-white">Time<input className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" onChange={(event) => setReminderDraft({ ...reminderDraft, time: event.target.value })} required type="time" value={reminderDraft.time} /></label>
              <fieldset className="sm:col-span-2">
                <legend className="mb-2 text-sm font-semibold text-slate-800 dark:text-white">Repeat on</legend>
                <div className="flex flex-wrap gap-2">{weekDays.map(([day, label]) => <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700" key={day}><input checked={reminderDays.includes(day)} onChange={(event) => toggleReminderDay(day, event.target.checked)} type="checkbox" />{label}</label>)}</div>
              </fieldset>
              <div className="sm:col-span-2"><Button disabled={(preferences.notifications.customReminders || []).length >= 5} type="submit">Add custom reminder</Button></div>
            </form>
          </div>
        </Panel>

        <Panel title="Downloads and video" description="These preferences are saved to your account for future media features. No course-video player or media downloader is currently connected.">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <label className="text-sm font-semibold text-slate-800 dark:text-white">Download quality<select className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" onChange={(event) => savePreference("media", "downloadQuality", event.target.value)} value={preferences.media.downloadQuality}><option value="low">Low</option><option value="standard">Standard</option><option value="high">High</option></select></label>
            <label className="text-sm font-semibold text-slate-800 dark:text-white">Download network<select className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" onChange={(event) => savePreference("media", "downloadNetwork", event.target.value)} value={preferences.media.downloadNetwork}><option value="wifi">Wi-Fi only</option><option value="mobile">Mobile data</option><option value="both">Wi-Fi and mobile data</option></select></label>
            <label className="text-sm font-semibold text-slate-800 dark:text-white">Playback speed<select className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" onChange={(event) => savePreference("media", "playbackSpeed", Number(event.target.value))} value={preferences.media.playbackSpeed}>{[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((speed) => <option key={speed} value={speed}>{speed}x</option>)}</select></label>
            <label className="text-sm font-semibold text-slate-800 dark:text-white">Forward skip<select className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" onChange={(event) => savePreference("media", "forwardSkipSeconds", Number(event.target.value))} value={preferences.media.forwardSkipSeconds}>{[5, 10, 15, 30].map((seconds) => <option key={seconds} value={seconds}>{seconds} seconds</option>)}</select></label>
            <label className="text-sm font-semibold text-slate-800 dark:text-white">Backward skip<select className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-950" onChange={(event) => savePreference("media", "backwardSkipSeconds", Number(event.target.value))} value={preferences.media.backwardSkipSeconds}>{[5, 10, 15, 30].map((seconds) => <option key={seconds} value={seconds}>{seconds} seconds</option>)}</select></label>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {[
              ["autoplayNextLecture", "Autoplay the next lecture"],
              ["rememberPlaybackSpeed", "Remember playback speed"],
              ["resumeLastPosition", "Resume from last watched position"]
            ].map(([key, label]) => <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 p-3 text-sm dark:border-slate-800" key={key}><span className="text-slate-700 dark:text-slate-200">{label}</span><input checked={preferences.media[key]} onChange={(event) => savePreference("media", key, event.target.checked)} type="checkbox" /></label>)}
          </div>
        </Panel>

        <Panel title="Account and privacy" description="Manage your profile, password, and learning-data preferences.">
          <div className="grid gap-6 lg:grid-cols-2">
            <form className="space-y-3" onSubmit={saveName}>
              <h3 className="flex items-center gap-2 font-semibold text-slate-800 dark:text-white"><UserRound className="h-4 w-4" />Profile information</h3>
              <label className="block text-sm text-slate-600 dark:text-slate-300">Name<input className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950" maxLength={100} onChange={(event) => setName(event.target.value)} required value={name} /></label>
              <label className="block text-sm text-slate-600 dark:text-slate-300">Email<input className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-500 dark:border-slate-700 dark:bg-slate-800" readOnly value={user?.email || ""} /></label>
              <Button disabled={busy || name.trim() === user?.name} type="submit">Save profile</Button>
            </form>
            <form className="space-y-3" onSubmit={changePassword}>
              <h3 className="font-semibold text-slate-800 dark:text-white">Change password</h3>
              <label className="block text-sm text-slate-600 dark:text-slate-300">Current password<input autoComplete="current-password" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950" minLength={1} onChange={(event) => setCurrentPassword(event.target.value)} required type="password" value={currentPassword} /></label>
              <label className="block text-sm text-slate-600 dark:text-slate-300">New password<input autoComplete="new-password" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-950" minLength={8} onChange={(event) => setNewPassword(event.target.value)} required type="password" value={newPassword} /></label>
              <Button disabled={busy} type="submit">Update password</Button>
            </form>
          </div>
          <div className="mt-6 grid gap-3 border-t border-slate-100 pt-5 sm:grid-cols-2 dark:border-slate-800">
            {[["analyticsEnabled", "Use my activity for learning analytics"], ["aiDataRetention", "Keep AI tutor conversation history in my account"]].map(([key, label]) => <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 p-3 text-sm dark:border-slate-800" key={key}><span className="text-slate-700 dark:text-slate-200">{label}</span><input checked={preferences.privacy[key]} onChange={(event) => savePreference("privacy", key, event.target.checked)} type="checkbox" /></label>)}
          </div>
          <div className="mt-5 flex justify-end"><Button onClick={signOut} variant="danger"><LogOut className="h-4 w-4" />Log out</Button></div>
        </Panel>
      </div>
    </>
  );
}
