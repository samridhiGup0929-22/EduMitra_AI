import { Link, useLocation } from "react-router-dom";

export default function FeaturePreviewPage({ title, description }) {
  const location = useLocation();

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-10 text-slate-800 sm:px-8">
      <section className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white p-7 shadow-sm sm:p-10">
        <p className="text-sm font-semibold text-indigo-600">EduMitra learning space</p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">{title}</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">{description}</p>
        <p className="mt-6 rounded-xl bg-indigo-50 px-4 py-3 text-sm leading-6 text-indigo-900">
          This section is scheduled for a later build stage. Your route is protected and ready for its
          dedicated experience.
        </p>
        <Link
          className="mt-7 inline-flex rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          to="/dashboard"
          state={{ from: location.pathname }}
        >
          Return to dashboard
        </Link>
      </section>
    </main>
  );
}
