import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";

const links = [
  ["My Subjects", "/subjects"],
  ["AI Personal Tutor", "/ai-tutor"],
  ["AI Doubt Solver", "/doubt-solver"],
  ["Quiz Center", "/quiz"],
  ["Quiz Analysis", "/quiz-analysis"],
  ["Study Analytics", "/analytics"],
  ["Profile", "/profile"]
];

export default function DashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-8 text-slate-800 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Link className="text-xl font-bold tracking-tight text-indigo-700" to="/dashboard">
            EduMitra
          </Link>
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700">
              Demo session
            </span>
            <button
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-indigo-300 hover:text-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              onClick={handleLogout}
              type="button"
            >
              Log out
            </button>
          </div>
        </header>

        <section className="mt-12 rounded-3xl border border-indigo-100 bg-white p-7 shadow-sm sm:p-10">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-indigo-600">
            Your learning space
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Welcome, {user.name}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">
            You’re signed in with temporary demo authentication as {user.email}. This session is held
            in memory only; no password is stored or sent to a server.
          </p>
        </section>

        <section className="mt-10" aria-labelledby="features-heading">
          <h2 className="text-lg font-bold text-slate-900" id="features-heading">
            Learning tools
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {links.map(([label, path]) => (
              <Link
                className="group flex min-h-20 items-center justify-between rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-200 hover:text-indigo-700 hover:shadow-md"
                key={path}
                to={path}
              >
                {label}
                <span aria-hidden="true" className="text-lg text-indigo-500 transition group-hover:translate-x-1">
                  →
                </span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
