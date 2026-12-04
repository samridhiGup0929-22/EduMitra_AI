import { useEffect, useState } from "react";
import {
  BarChart3,
  Bell,
  BookOpenCheck,
  BrainCircuit,
  CalendarDays,
  Clock3,
  Clapperboard,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  FileText,
  House,
  LogOut,
  Menu,
  Mic,
  Settings,
  UserRound,
  X
} from "lucide-react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { usePreferences } from "../auth/PreferencesContext.jsx";
import { apiRequest } from "../services/apiClient.js";

const navigation = [
  { label: "Dashboard", to: "/dashboard", icon: House, end: true },
  { label: "AI Tutor", to: "/ai-tutor", icon: BrainCircuit },
  { label: "Voice Tutor", to: "/voice-tutor", icon: Mic },
  { label: "EduMitra Studio", to: "/studio", icon: Clapperboard },
  { label: "My Learning", to: "/learning", icon: BookOpenCheck },
  { label: "My Notes", to: "/notes", icon: FileText },
  { label: "Practice & Quiz", to: "/quiz", icon: CircleHelp },
  { label: "Study Planner", to: "/planner", icon: CalendarDays },
  { label: "Study Timer", to: "/timer", icon: Clock3 },
  { label: "Progress Analytics", to: "/analytics", icon: BarChart3 },
  { label: "Notifications", to: "/notifications", icon: Bell, notification: true },
  { label: "Settings", to: "/settings", icon: Settings }
];

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const { source, syncError } = usePreferences();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("edumitra.sidebar.collapsed") === "true");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [notificationError, setNotificationError] = useState("");
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const result = await apiRequest("/notifications/unread-count");
        if (active) {
          setUnread(result.count);
          setNotificationError("");
        }
      } catch (error) {
        if (active) setNotificationError(error.message);
      }
    };
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [location.pathname]);

  useEffect(() => setMobileOpen(false), [location.pathname]);

  function toggleCollapsed() {
    setCollapsed((value) => {
      localStorage.setItem("edumitra.sidebar.collapsed", String(!value));
      return !value;
    });
  }

  function signOut() {
    logout();
    navigate("/login", { replace: true });
  }

  const navContent = (
    <>
      <div className={`flex h-16 items-center ${collapsed ? "justify-center" : "gap-3 px-5"}`}>
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white">
          <BrainCircuit className="h-5 w-5" />
        </div>
        {!collapsed && <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">EduMitra</span>}
      </div>
      <nav aria-label="Main navigation" className="mt-5 space-y-1 px-3">
        {navigation.map(({ label, to, icon: Icon, end, notification }) => (
          <NavLink
            aria-label={collapsed ? label : undefined}
            className={({ isActive }) =>
              `group flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition ${
                isActive
                  ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              } ${collapsed ? "justify-center" : ""}`
            }
            end={end}
            key={to}
            onClick={() => setMobileOpen(false)}
            title={collapsed ? label : undefined}
            to={to}
          >
            <Icon className="h-5 w-5 shrink-0" />
            {!collapsed && <span className="flex-1">{label}</span>}
            {notification && unread > 0 && (
              <span className={`${collapsed ? "absolute ml-5 -mt-5" : ""} grid min-h-5 min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white`}>
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </NavLink>
        ))}
      </nav>
      {!collapsed && (
        <div className="mx-3 mt-auto mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Data storage</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {source === "server" ? "Synced with your account" : "Saved on this device"}
          </p>
        </div>
      )}
    </>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 dark:bg-slate-950 dark:text-slate-100">
      {mobileOpen && <button aria-label="Close navigation" className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden" onClick={() => setMobileOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-slate-200 bg-white transition-all duration-200 dark:border-slate-800 dark:bg-slate-950 ${collapsed ? "w-[76px]" : "w-64"} ${mobileOpen ? "translate-x-0" : "-translate-x-full"} lg:translate-x-0`}>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{navContent}</div>
        <button
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="hidden min-h-11 items-center justify-center border-t border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-900 lg:flex"
          onClick={toggleCollapsed}
          type="button"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          {!collapsed && <span className="ml-2 text-xs">Collapse sidebar</span>}
        </button>
      </aside>

      <div className={`min-h-screen transition-[padding] duration-200 ${collapsed ? "lg:pl-[76px]" : "lg:pl-64"}`}>
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90 sm:px-7">
          <div className="flex items-center gap-3">
            <button aria-label="Open navigation" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 lg:hidden" onClick={() => setMobileOpen(true)} type="button">
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden text-sm text-slate-500 sm:block">Your personal learning workspace</div>
          </div>
          <div className="flex items-center gap-2">
            <button aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} className="relative rounded-xl p-2.5 text-slate-600 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800" onClick={() => navigate("/notifications")} type="button">
              <Bell className="h-5 w-5" />
              {unread > 0 && <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-rose-500 dark:border-slate-950" />}
            </button>
            <div className="relative">
              <button aria-expanded={profileOpen} aria-haspopup="menu" className="flex items-center gap-2 rounded-xl p-1.5 pr-2.5 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => setProfileOpen((open) => !open)} type="button">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200">{user?.name?.slice(0, 1).toUpperCase()}</span>
                <span className="hidden max-w-32 truncate text-sm font-semibold text-slate-700 dark:text-slate-200 sm:block">{user?.name}</span>
              </button>
              {profileOpen && (
                <div className="absolute right-0 top-12 z-30 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900" role="menu">
                  <div className="border-b border-slate-100 px-3 py-2 dark:border-slate-800">
                    <p className="truncate text-sm font-semibold text-slate-800 dark:text-white">{user?.name}</p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user?.email}</p>
                  </div>
                  <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800" onClick={() => { setProfileOpen(false); navigate("/settings"); }} role="menuitem" type="button"><UserRound className="h-4 w-4" />Account settings</button>
                  <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950" onClick={signOut} role="menuitem" type="button"><LogOut className="h-4 w-4" />Log out</button>
                </div>
              )}
            </div>
            {mobileOpen && <button aria-label="Close menu" onClick={() => setMobileOpen(false)} type="button"><X className="h-4 w-4" /></button>}
          </div>
        </header>
        {(syncError || notificationError) && (
          <div className="mx-4 mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200" role="status">
            {syncError || `Notifications could not be refreshed: ${notificationError}`}
          </div>
        )}
        <main className="mx-auto max-w-[1500px] px-4 py-7 sm:px-7 lg:px-9">
          <div className="page-enter" key={location.pathname}><Outlet /></div>
        </main>
      </div>
    </div>
  );
}
