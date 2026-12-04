import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpenCheck, FileText, MessageCircleQuestion, NotebookPen, Trash2, Upload } from "lucide-react";
import { Link } from "react-router-dom";
import { usePreferences } from "../auth/PreferencesContext.jsx";
import { Button, EmptyState, ErrorState, LoadingState, PageHeader, Panel } from "../components/Ui.jsx";
import { apiRequest } from "../services/apiClient.js";

export default function LearningPage() {
  const { preferences } = usePreferences();
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [questionById, setQuestionById] = useState({});
  const [answerById, setAnswerById] = useState({});
  const [busyId, setBusyId] = useState("");
  const fileInput = useRef(null);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiRequest("/documents");
      setDocuments(result.documents);
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadDocuments(); }, [loadDocuments]);

  async function uploadPdf(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.type !== "application/pdf" || !file.name.toLowerCase().endsWith(".pdf")) {
      setError("Choose a PDF file to upload.");
      event.target.value = "";
      return;
    }
    setUploading(true);
    setError("");
    const formData = new FormData();
    formData.append("file", file);
    try {
      await apiRequest("/documents/upload", { method: "POST", body: formData });
      await loadDocuments();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  async function askDocument(documentId) {
    const question = questionById[documentId]?.trim();
    if (!question) {
      setError("Enter a question about this document.");
      return;
    }
    setBusyId(documentId);
    setError("");
    try {
      const result = await apiRequest(`/documents/${documentId}/ask`, { method: "POST", body: { question } });
      setAnswerById((current) => ({ ...current, [documentId]: result.answer }));
      setQuestionById((current) => ({ ...current, [documentId]: "" }));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyId("");
    }
  }

  async function summarize(documentId) {
    setBusyId(documentId);
    setError("");
    try {
      const result = await apiRequest(`/documents/${documentId}/summarize`, { method: "POST", body: {} });
      setAnswerById((current) => ({
        ...current,
        [documentId]: {
          definition: `Saved as “${result.note.title}” in My Notes.`,
          explanation: result.notes.summary,
          teaching_steps: [],
          real_world_examples: []
        }
      }));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyId("");
    }
  }

  async function removeDocument(documentId) {
    if (!window.confirm("Delete this PDF and its extracted learning content?")) return;
    try {
      await apiRequest(`/documents/${documentId}`, { method: "DELETE" });
      setAnswerById((current) => {
        const next = { ...current };
        delete next[documentId];
        return next;
      });
      await loadDocuments();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <>
      <PageHeader eyebrow="My learning" title="Study materials and subjects" description="Keep your subjects together, learn from uploaded PDFs, and turn document content into real notes." actions={<><input accept="application/pdf,.pdf" className="hidden" onChange={uploadPdf} ref={fileInput} type="file" /><Button disabled={uploading} onClick={() => fileInput.current?.click()}><Upload className="h-4 w-4" />{uploading ? "Uploading..." : "Upload PDF"}</Button></>} />
      {error && <div className="mb-5"><ErrorState error={error} onRetry={loadDocuments} /></div>}
      <div className="grid gap-6 xl:grid-cols-[0.8fr_1.2fr]">
        <Panel title="Your subjects" description="Subjects come from your saved learning preferences.">
          {preferences.learning.preferredSubjects.length ? <div className="flex flex-wrap gap-2">{preferences.learning.preferredSubjects.map((subject) => <span className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-2 text-sm font-medium text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200" key={subject}><BookOpenCheck className="h-4 w-4" />{subject}</span>)}</div> : <EmptyState title="No subjects added yet" description="Add the subjects you’re learning in your study preferences. They will be used to tailor tutor explanations." action={<Link className="text-sm font-semibold text-indigo-700 dark:text-indigo-300" to="/settings">Set study preferences</Link>} />}
          <div className="mt-5 rounded-xl bg-slate-50 p-4 dark:bg-slate-800"><p className="text-sm font-semibold text-slate-800 dark:text-white">Personalized learning</p><p className="mt-1 text-xs leading-5 text-slate-500">The AI tutor uses your chosen language, learning level, and explanation style.</p><Link className="mt-3 inline-flex text-xs font-semibold text-indigo-700 dark:text-indigo-300" to="/ai-tutor">Open AI Tutor</Link></div>
        </Panel>

        <Panel title="PDF learning library" description="Uploaded documents are private to your account and stored by the backend.">
          {loading ? <LoadingState label="Loading your documents..." /> : documents.length ? (
            <div className="space-y-4">
              {documents.map((document) => (
                <article className="rounded-xl border border-slate-200 p-4 dark:border-slate-800" key={document._id}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-200"><FileText className="h-5 w-5" /></span><div className="min-w-0"><h3 className="break-all font-semibold text-slate-900 dark:text-white">{document.fileName}</h3><p className="mt-1 text-xs text-slate-500">{document.pageCount} pages · {(document.sizeBytes / 1024 / 1024).toFixed(1)} MB{document.truncated ? " · Extracted text truncated to service limit" : ""}</p></div></div>
                    <button aria-label={`Delete ${document.fileName}`} className="rounded-lg p-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950" onClick={() => removeDocument(document._id)} type="button"><Trash2 className="h-4 w-4" /></button>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button disabled={busyId === document._id} onClick={() => summarize(document._id)} variant="secondary"><NotebookPen className="h-4 w-4" />Generate notes</Button>
                    <Link className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200" to="/ai-tutor"><MessageCircleQuestion className="h-4 w-4" />Open tutor</Link>
                  </div>
                  <form className="mt-4 flex flex-col gap-2 sm:flex-row" onSubmit={(event) => { event.preventDefault(); askDocument(document._id); }}>
                    <input className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950" maxLength={5000} onChange={(event) => setQuestionById((current) => ({ ...current, [document._id]: event.target.value }))} placeholder="Ask a question based on this PDF..." value={questionById[document._id] || ""} />
                    <Button disabled={busyId === document._id} type="submit"><MessageCircleQuestion className="h-4 w-4" />Ask</Button>
                  </form>
                  {answerById[document._id] && <div className="mt-4 rounded-xl bg-slate-50 p-4 dark:bg-slate-800"><p className="text-sm font-semibold text-slate-800 dark:text-white">{answerById[document._id].definition}</p><p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-600 dark:text-slate-300">{answerById[document._id].explanation}</p></div>}
                </article>
              ))}
            </div>
          ) : <EmptyState title="No PDFs in your library" description="Upload class notes or a textbook PDF to ask questions and generate study notes from its extracted content." action={<Button onClick={() => fileInput.current?.click()}><Upload className="h-4 w-4" />Upload a PDF</Button>} />}
        </Panel>
      </div>
    </>
  );
}
