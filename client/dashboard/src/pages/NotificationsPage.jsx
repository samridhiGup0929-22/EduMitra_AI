import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Check, CheckCheck, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { usePreferences } from "../auth/PreferencesContext.jsx";
import { Button, EmptyState, ErrorState, LoadingState, PageHeader, Panel } from "../components/Ui.jsx";
import { apiRequest } from "../services/apiClient.js";

const typeLabels = {
  upcoming_session: "Upcoming session",
  missed_session: "Missed session",
  daily_goal: "Daily goal",
  daily_summary: "Daily summary",
  quiz_result: "Quiz result",
  study_completed: "Study interval"
};

function notificationTime(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export default function NotificationsPage() {
  const { preferences } = usePreferences();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const knownIds = useRef(new Set());
  const initialized = useRef(false);

  const loadNotifications = useCallback(async () => {
    try {
      const result = await apiRequest("/notifications?limit=100");
      const next = result.notifications;
      let browserError = "";
      if (!initialized.current) {
        next.forEach((item) => knownIds.current.add(item._id));
        initialized.current = true;
      } else if (
        preferences.notifications.enabled &&
        typeof Notification !== "undefined" &&
        Notification.permission === "granted"
      ) {
        for (const item of next.filter((entry) => !entry.readAt && !knownIds.current.has(entry._id))) {
          knownIds.current.add(item._id);
          try {
            const browserNotification = new Notification(item.title, { body: item.message, tag: item.dedupeKey });
            browserNotification.onclick = () => {
              window.focus();
              if (item.link) window.location.assign(item.link);
            };
          } catch {
            browserError = "Browser notification could not be displayed. In-app notifications are still available.";
          }
        }
      }
      setNotifications(next);
      setError(browserError);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [preferences.notifications.enabled]);

  useEffect(() => {
    loadNotifications();
    const timer = window.setInterval(loadNotifications, 30_000);
    return () => window.clearInterval(timer);
  }, [loadNotifications]);

  async function markRead(id) {
    try {
      await apiRequest(`/notifications/${id}/read`, { method: "PATCH", body: {} });
      await loadNotifications();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function markAllRead() {
    try {
      await apiRequest("/notifications/read-all", { method: "PATCH", body: {} });
      await loadNotifications();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function removeNotification(id) {
    try {
      await apiRequest(`/notifications/${id}`, { method: "DELETE" });
      await loadNotifications();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  const unreadCount = notifications.filter((item) => !item.readAt).length;

  return (
    <>
      <PageHeader eyebrow="In-app reminders" title="Notifications" description="Study reminders are generated from your schedule and actual learning activity. In-app notifications work even when browser notifications are unavailable." actions={unreadCount > 0 && <Button onClick={markAllRead} variant="secondary"><CheckCheck className="h-4 w-4" />Mark all read</Button>} />
      {error && <div className="mb-5"><ErrorState error={error} onRetry={loadNotifications} /></div>}
      <Panel>
        {loading ? <LoadingState label="Loading notifications..." /> : notifications.length ? <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {notifications.map((item) => <article className={`flex items-start gap-3 py-4 ${item.readAt ? "opacity-70" : ""}`} key={item._id}>
            <span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl ${item.readAt ? "bg-slate-100 text-slate-500 dark:bg-slate-800" : "bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200"}`}><Bell className="h-4 w-4" /></span>
            <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold text-slate-900 dark:text-white">{item.title}</h2><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800">{typeLabels[item.type] || "Learning update"}</span></div><p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-300">{item.message}</p><time className="mt-2 block text-xs text-slate-500">{notificationTime(item.createdAt)}</time>{item.link && <Link className="mt-2 inline-flex text-xs font-semibold text-indigo-700 dark:text-indigo-300" to={item.link}>Open related page</Link>}</div>
            <div className="flex shrink-0 gap-1">{!item.readAt && <button aria-label={`Mark ${item.title} read`} className="rounded-lg p-2 text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950" onClick={() => markRead(item._id)} type="button"><Check className="h-4 w-4" /></button>}<button aria-label={`Delete ${item.title}`} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => removeNotification(item._id)} type="button"><Trash2 className="h-4 w-4" /></button></div>
          </article>)}
        </div> : <EmptyState title="You’re all caught up" description="Upcoming study session, missed-session, and daily goal reminders will appear here when relevant." /> }
      </Panel>
    </>
  );
}
