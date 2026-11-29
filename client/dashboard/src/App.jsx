import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth/AuthContext.jsx";
import ProtectedRoute from "./auth/ProtectedRoute.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import FeaturePreviewPage from "./pages/FeaturePreviewPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";

const upcomingSections = [
  { path: "subjects", title: "My Subjects", description: "Your courses, topics, and learning progress." },
  { path: "ai-tutor", title: "AI Personal Tutor", description: "A focused study chat for your selected subject." },
  { path: "doubt-solver", title: "AI Doubt Solver", description: "Work through questions and document-based doubts." },
  { path: "quiz", title: "Quiz Center", description: "Practice with topic-based quizzes and timed questions." },
  { path: "quiz-analysis", title: "Quiz Analysis", description: "Review your results and identify topics to revisit." },
  { path: "analytics", title: "Study Analytics", description: "Track your study time, habits, and progress." },
  { path: "profile", title: "Profile", description: "Your student profile and learning preferences." },
  { path: "settings", title: "Settings", description: "Manage your learning experience." }
];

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
    <Routes>
      <Route path="/" element={<Navigate to={homePath} replace />} />
      <Route path="/login" element={<LoginRoute />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        {upcomingSections.map((section) => (
          <Route
            key={section.path}
            path={`/${section.path}`}
            element={<FeaturePreviewPage title={section.title} description={section.description} />}
          />
        ))}
      </Route>
      <Route path="*" element={<Navigate to={homePath} replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
