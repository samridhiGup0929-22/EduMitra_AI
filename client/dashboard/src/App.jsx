import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth/AuthContext.jsx";
import ProtectedRoute from "./auth/ProtectedRoute.jsx";
import LoginPage from "./pages/LoginPage.jsx";

const DashboardLayout = lazy(() => import("./components/DashboardLayout.jsx"));
const DashboardPage = lazy(() => import("./pages/DashboardPage.jsx"));
const AITutorPage = lazy(() => import("./pages/AITutorPage.jsx"));
const VoiceTutorPage = lazy(() => import("./pages/VoiceTutorPage.jsx"));
const StudioPage = lazy(() => import("./pages/StudioPage.jsx"));
const LearningPage = lazy(() => import("./pages/LearningPage.jsx"));
const NotesPage = lazy(() => import("./pages/NotesPage.jsx"));
const QuizPage = lazy(() => import("./pages/QuizPage.jsx"));
const PlannerPage = lazy(() => import("./pages/PlannerPage.jsx"));
const TimerPage = lazy(() => import("./pages/TimerPage.jsx"));
const AnalyticsPage = lazy(() => import("./pages/AnalyticsPage.jsx"));
const NotificationsPage = lazy(() => import("./pages/NotificationsPage.jsx"));
const SettingsPage = lazy(() => import("./pages/SettingsPage.jsx"));

function LoginRoute() {
  const { user } = useAuth();
  return user ? <Navigate to="/dashboard" replace /> : <LoginPage />;
}

function AppRoutes() {
  const { user, isRestoring } = useAuth();
  const homePath = user ? "/dashboard" : "/login";

  if (isRestoring) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 text-sm text-slate-200">
        Checking your EduMitra session…
      </main>
    );
  }

  return (
    <Suspense fallback={<main className="flex min-h-[50vh] items-center justify-center text-sm text-slate-500">Loading learning space…</main>}>
      <Routes>
        <Route path="/" element={<Navigate to={homePath} replace />} />
        <Route path="/login" element={<LoginRoute />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<DashboardLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/ai-tutor" element={<AITutorPage />} />
            <Route path="/voice-tutor" element={<VoiceTutorPage />} />
            <Route path="/studio" element={<StudioPage />} />
            <Route path="/learning" element={<LearningPage />} />
            <Route path="/notes" element={<NotesPage />} />
            <Route path="/quiz" element={<QuizPage />} />
            <Route path="/planner" element={<PlannerPage />} />
            <Route path="/timer" element={<TimerPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/subjects" element={<Navigate to="/learning" replace />} />
            <Route path="/doubt-solver" element={<Navigate to="/ai-tutor" replace />} />
            <Route path="/quiz-analysis" element={<Navigate to="/analytics" replace />} />
            <Route path="/profile" element={<Navigate to="/settings" replace />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to={homePath} replace />} />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
