import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, CheckCircle2, Clapperboard, Film, Play, RefreshCw, Trash2 } from "lucide-react";
import { usePreferences } from "../auth/PreferencesContext.jsx";
import { Button, EmptyState, ErrorState, LoadingState, PageHeader, Panel } from "../components/Ui.jsx";
import { apiRequest, apiRequestBlob } from "../services/apiClient.js";

const steps = [
  ["script", "Script"],
  ["storyboard", "Storyboard"],
  ["animation", "Animation"],
  ["narration", "Narration"],
  ["render", "Rendering"],
  ["complete", "Playable MP4"]
];
const aiVideoSteps = [
  ["script", "Scene plan"],
  ["storyboard", "Review scenes"],
  ["video_generation", "Generate clips"],
  ["composition", "Compose MP4"],
  ["complete", "Playable MP4"]
];

function stepPosition(project) {
  if (!project) return -1;
  const projectSteps = project.studioMode === "ai_video" ? aiVideoSteps : steps;
  return projectSteps.findIndex(([key]) => key === project.step);
}

export default function StudioPage() {
  const { preferences } = usePreferences();
  const [projects, setProjects] = useState([]);
  const [project, setProject] = useState(null);
  const [selectedId, setSelectedId] = useState("");
  const [topic, setTopic] = useState("");
  const [language, setLanguage] = useState(preferences.learning.language);
  const [level, setLevel] = useState(preferences.learning.level);
  const [duration, setDuration] = useState(3);
  const [aspectRatio, setAspectRatio] = useState("16:9");
  const [voice, setVoice] = useState("default");
  const [subtitlesEnabled, setSubtitlesEnabled] = useState(true);
  const [backgroundMusicEnabled, setBackgroundMusicEnabled] = useState(false);
  const [studioMode, setStudioMode] = useState("standard");
  const [videoMode, setVideoMode] = useState("text_to_video");
  const [videoPrompt, setVideoPrompt] = useState("");
  const [negativePrompt, setNegativePrompt] = useState("");
  const [videoDuration, setVideoDuration] = useState(6);
  const [resolution, setResolution] = useState("720p");
  const [videoNarrationEnabled, setVideoNarrationEnabled] = useState(false);
  const [videoVoiceStyle, setVideoVoiceStyle] = useState("neutral");
  const [videoImage, setVideoImage] = useState(null);
  const [videoImagePreview, setVideoImagePreview] = useState("");
  const [scenePlanningConfirmed, setScenePlanningConfirmed] = useState(false);
  const [paidGenerationConfirmed, setPaidGenerationConfirmed] = useState(false);
  const [videoCapabilities, setVideoCapabilities] = useState(null);
  const [videoEstimate, setVideoEstimate] = useState(null);
  const [sceneDrafts, setSceneDrafts] = useState([]);
  const [scenesSaving, setScenesSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const videoUrlRef = useRef("");

  const clearVideoUrl = useCallback(() => {
    if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
    videoUrlRef.current = "";
    setVideoUrl("");
  }, []);

  const loadProjects = useCallback(async () => {
    try {
      const result = await apiRequest("/studio/projects");
      setProjects(result.projects);
      setError("");
      if (!selectedId && result.projects.length) setSelectedId(result.projects[0].id);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  const loadProject = useCallback(async (id) => {
    try {
      const result = await apiRequest(`/studio/projects/${id}`);
      setProject(result.project);
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    }
  }, []);

  useEffect(() => {
    loadProjects();
    apiRequest("/studio/projects/video-capabilities")
      .then(setVideoCapabilities)
      .catch((requestError) => setError(requestError.message));
    return () => {
      if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
    };
  }, [loadProjects]);

  useEffect(() => {
    clearVideoUrl();
    setProject(null);
    setPaidGenerationConfirmed(false);
    if (selectedId) loadProject(selectedId);
  }, [clearVideoUrl, loadProject, selectedId]);

  useEffect(() => {
    if (!videoImage) {
      setVideoImagePreview("");
      return undefined;
    }
    const url = URL.createObjectURL(videoImage);
    setVideoImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [videoImage]);

  useEffect(() => {
    const provider = videoCapabilities?.provider;
    if (!provider) return;
    if (provider.resolutions.length && !provider.resolutions.includes(resolution)) {
      setResolution(provider.resolutions[0]);
    }
    if (
      provider.providerAspectRatios.length &&
      !provider.providerAspectRatios.includes(aspectRatio) &&
      aspectRatio !== "1:1"
    ) {
      setAspectRatio(provider.providerAspectRatios[0]);
    }
    const { min, max } = provider.durationsSeconds;
    if (videoDuration < min || videoDuration > max) setVideoDuration(min);
  }, [aspectRatio, resolution, videoCapabilities, videoDuration]);

  useEffect(() => {
    if (!project?.scenes) {
      setSceneDrafts([]);
      return;
    }
    setSceneDrafts(project.scenes.map((scene) => ({ ...scene })));
  }, [project?.id, project?.scenes]);

  useEffect(() => {
    if (!project || project.studioMode !== "ai_video" ||
        !["awaiting_approval", "failed"].includes(project.status)) return;
    apiRequest("/studio/projects/video-capabilities")
      .then(setVideoCapabilities)
      .catch((requestError) => setError(requestError.message));
  }, [project?.id, project?.status, project?.studioMode]);

  useEffect(() => {
    if (studioMode !== "ai_video") return undefined;
    let active = true;
    const timer = window.setTimeout(() => {
      apiRequest("/studio/projects/video-estimate", {
        method: "POST",
        body: {
          durationSeconds: Number(videoDuration),
          resolution,
          mode: videoMode,
          audio: videoNarrationEnabled
        }
      })
        .then((estimate) => {
          if (active) setVideoEstimate(estimate);
        })
        .catch((requestError) => {
          if (active) {
            setVideoEstimate(null);
            setError(requestError.message);
          }
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [resolution, studioMode, videoDuration, videoMode, videoNarrationEnabled]);

  useEffect(() => {
    if (!selectedId || !project || !["queued", "processing"].includes(project.status)) return undefined;
    const timer = window.setInterval(() => {
      loadProject(selectedId);
      loadProjects();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [loadProject, loadProjects, project, selectedId]);

  useEffect(() => {
    if (project?.status !== "completed" || !project.videoUrl) return undefined;
    let active = true;
    apiRequestBlob(project.videoUrl)
      .then((blob) => {
        if (!active) return;
        const url = URL.createObjectURL(blob);
        videoUrlRef.current = url;
        setVideoUrl(url);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, [project?.status, project?.videoUrl]);

  async function createProject(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest("/studio/projects", {
        method: "POST",
        body: {
          topic: topic.trim(),
          language,
          level,
          targetDurationMinutes: Number(duration),
          aspectRatio,
          voice,
          subtitlesEnabled,
          backgroundMusicEnabled
        }
      });
      setTopic("");
      setProject(result.project);
      setSelectedId(result.project.id);
      await loadProjects();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function createAiVideo(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.set("prompt", videoPrompt.trim());
      form.set("negativePrompt", negativePrompt.trim());
      form.set("mode", videoMode);
      form.set("language", language);
      form.set("level", level);
      form.set("durationSeconds", String(videoDuration));
      form.set("aspectRatio", aspectRatio);
      form.set("resolution", resolution);
      form.set("confirmScenePlanning", String(scenePlanningConfirmed));
      form.set("narrationEnabled", String(videoNarrationEnabled));
      form.set("subtitlesEnabled", String(subtitlesEnabled));
      form.set("backgroundMusicEnabled", String(backgroundMusicEnabled));
      form.set("voiceStyle", videoVoiceStyle);
      if (videoMode === "image_to_video" && videoImage) form.set("image", videoImage);
      const result = await apiRequest("/studio/projects/video-jobs", { method: "POST", body: form });
      setProject(result.project);
      setSelectedId(result.project.id);
      setVideoPrompt("");
      setNegativePrompt("");
      setVideoImage(null);
      setScenePlanningConfirmed(false);
      setVideoEstimate(result.estimate);
      await loadProjects();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function approveStoryboard() {
    if (!project) return;
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest(`/studio/projects/${project.id}/approve`, {
        method: "POST",
        body: { confirmPaidGeneration: project.studioMode === "ai_video" && paidGenerationConfirmed }
      });
      setProject(result.project);
      setPaidGenerationConfirmed(false);
      await loadProjects();
      if (project.studioMode === "ai_video") {
        setVideoCapabilities(await apiRequest("/studio/projects/video-capabilities"));
      }
    } catch (requestError) {
      setError(requestError.message);
      if (project.provider === "magic_hour") {
        setPaidGenerationConfirmed(false);
        await loadProject(project.id);
        try {
          setVideoCapabilities(await apiRequest("/studio/projects/video-capabilities"));
        } catch (refreshError) {
          setError(`${requestError.message} Credit status refresh failed: ${refreshError.message}`);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function retryProject() {
    if (!project) return;
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest(`/studio/projects/${project.id}/retry`, {
        method: "POST",
        body: { confirmPaidGeneration: project.studioMode === "ai_video" && paidGenerationConfirmed }
      });
      setProject(result.project);
      setPaidGenerationConfirmed(false);
      await loadProjects();
      if (project.studioMode === "ai_video") {
        setVideoCapabilities(await apiRequest("/studio/projects/video-capabilities"));
      }
    } catch (requestError) {
      setError(requestError.message);
      if (project.provider === "magic_hour") {
        setPaidGenerationConfirmed(false);
        await loadProject(project.id);
        try {
          setVideoCapabilities(await apiRequest("/studio/projects/video-capabilities"));
        } catch (refreshError) {
          setError(`${requestError.message} Credit status refresh failed: ${refreshError.message}`);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function cancelProject() {
    if (!project) return;
    if (!window.confirm("Cancel this job? A provider operation already in progress may continue and incur a charge.")) return;
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest(`/studio/projects/video-jobs/${project.id}/cancel`, { method: "POST", body: {} });
      setProject(result.project);
      await loadProjects();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveSceneDrafts() {
    if (!project) return;
    setScenesSaving(true);
    setError("");
    try {
      const result = await apiRequest(`/studio/projects/video-jobs/${project.id}/scenes`, {
        method: "PUT",
        body: { scenes: sceneDrafts }
      });
      setProject(result.project);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setScenesSaving(false);
    }
  }

  async function removeProject() {
    if (!project || !window.confirm("Delete this Studio project and its generated video?")) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/studio/projects/${project.id}`, { method: "DELETE" });
      clearVideoUrl();
      setProject(null);
      setSelectedId("");
      await loadProjects();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  const projectSteps = project?.studioMode === "ai_video" ? aiVideoSteps : steps;
  const currentStep = stepPosition(project);
  const aiVideoUsage = videoCapabilities?.usage;
  const providerCapabilities = videoCapabilities?.provider;
  const providerAccount = videoCapabilities?.providerAccount;
  const isCreditProvider = providerCapabilities?.billingUnit === "credits";
  const providerCreditBlocked = project?.provider === "magic_hour" && (
    !Number.isInteger(project.estimatedCredits) ||
    providerAccount?.status !== "available" ||
    project.estimatedCredits > providerAccount.credits
  );
  const supportedDurations = providerCapabilities
    ? Array.from(
        { length: providerCapabilities.durationsSeconds.max - providerCapabilities.durationsSeconds.min + 1 },
        (_, index) => providerCapabilities.durationsSeconds.min + index
      )
    : [];

  return (
    <>
      <PageHeader
        eyebrow="EduMitra Studio"
        title="Create educational videos"
        description="Build an animated lesson from slides, or generate real video clips with a configured cloud provider."
      />
      {error && <div className="mb-5"><ErrorState error={error} /></div>}
      <div className="grid gap-5 xl:grid-cols-[320px_minmax(0,1fr)]">
        <div className="space-y-5">
          <Panel
            title="Create a video"
            description={studioMode === "ai_video"
              ? "Generate actual video clips through the configured provider, then compose a private MP4."
              : "Gemini writes the lesson; local Piper and FFmpeg render the slide-based lesson locally."}
          >
            <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="tablist" aria-label="Video creation mode">
              <button
                aria-selected={studioMode === "standard"}
                className={`rounded-lg px-3 py-2 text-sm font-semibold ${studioMode === "standard" ? "bg-white text-indigo-700 shadow-sm dark:bg-slate-950 dark:text-indigo-300" : "text-slate-600 dark:text-slate-300"}`}
                onClick={() => {
                  setStudioMode("standard");
                  if (aspectRatio === "1:1") setAspectRatio("16:9");
                }}
                role="tab"
                type="button"
              >Animated lesson</button>
              <button
                aria-selected={studioMode === "ai_video"}
                className={`rounded-lg px-3 py-2 text-sm font-semibold ${studioMode === "ai_video" ? "bg-white text-indigo-700 shadow-sm dark:bg-slate-950 dark:text-indigo-300" : "text-slate-600 dark:text-slate-300"}`}
                onClick={() => setStudioMode("ai_video")}
                role="tab"
                type="button"
              >Generative video</button>
            </div>
            {studioMode === "standard" ? <form className="space-y-4" onSubmit={createProject}>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200" htmlFor="studio-topic">Topic
                <input
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  id="studio-topic"
                  maxLength={300}
                  minLength={2}
                  onChange={(event) => setTopic(event.target.value)}
                  placeholder="e.g. Photosynthesis or database normalization"
                  required
                  value={topic}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-sm font-medium text-slate-700 dark:text-slate-200" htmlFor="studio-language">Language
                  <select className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white" id="studio-language" onChange={(event) => setLanguage(event.target.value)} value={language}>
                    <option value="en">English</option>
                    <option value="hi">Hindi</option>
                    <option value="hinglish">Hinglish</option>
                  </select>
                </label>
                <label className="text-sm font-medium text-slate-700 dark:text-slate-200" htmlFor="studio-level">Level
                  <select className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white" id="studio-level" onChange={(event) => setLevel(event.target.value)} value={level}>
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </label>
              </div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200" htmlFor="studio-duration">Target length
                <select className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white" id="studio-duration" onChange={(event) => setDuration(event.target.value)} value={duration}>
                  {[1, 2, 3, 4, 5].map((minutes) => <option key={minutes} value={minutes}>{minutes} {minutes === 1 ? "minute" : "minutes"}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-sm font-medium text-slate-700 dark:text-slate-200" htmlFor="studio-format">Video format
                  <select className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white" id="studio-format" onChange={(event) => setAspectRatio(event.target.value)} value={aspectRatio}>
                    <option value="16:9">Landscape · 16:9</option>
                    <option value="9:16">Portrait · 9:16</option>
                  </select>
                </label>
                <label className="text-sm font-medium text-slate-700 dark:text-slate-200" htmlFor="studio-voice">Local Piper voice
                  <select className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white" id="studio-voice" onChange={(event) => setVoice(event.target.value)} value={voice}>
                    <option value="default">Default</option>
                    <option value="alternate">Alternate</option>
                  </select>
                </label>
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                <input checked={subtitlesEnabled} className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" onChange={(event) => setSubtitlesEnabled(event.target.checked)} type="checkbox" />
                Burn synchronized subtitles into the video
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                <input checked={backgroundMusicEnabled} className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" onChange={(event) => setBackgroundMusicEnabled(event.target.checked)} type="checkbox" />
                Add an original, locally synthesized ambient bed
              </label>
              <Button className="w-full" disabled={busy || !topic.trim()} type="submit"><Clapperboard className="h-4 w-4" />{busy ? "Creating..." : "Generate script"}</Button>
            </form>
              : <form className="space-y-4" onSubmit={createAiVideo}>
                <div className="grid grid-cols-2 gap-2">
                  <button className={`rounded-xl border px-3 py-2 text-sm font-medium ${videoMode === "text_to_video" ? "border-indigo-400 bg-indigo-50 text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200" : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"}`} onClick={() => setVideoMode("text_to_video")} type="button">Text to video</button>
                  <button className={`rounded-xl border px-3 py-2 text-sm font-medium ${videoMode === "image_to_video" ? "border-indigo-400 bg-indigo-50 text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200" : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"}`} onClick={() => setVideoMode("image_to_video")} type="button">Image to video</button>
                </div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200" htmlFor="ai-video-prompt">
                  {videoMode === "image_to_video" ? "Describe the movement" : "Describe the video"}
                  <textarea className="mt-1.5 min-h-28 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white" id="ai-video-prompt" maxLength={5000} minLength={10} onChange={(event) => setVideoPrompt(event.target.value)} placeholder="A cinematic educational video showing the evolution of artificial intelligence..." required value={videoPrompt} />
                </label>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200" htmlFor="ai-video-negative">
                  Avoid instructions <span className="font-normal text-slate-500">(sent as prompt guidance; no separate provider field)</span>
                  <textarea className="mt-1.5 min-h-16 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white" id="ai-video-negative" maxLength={1500} onChange={(event) => setNegativePrompt(event.target.value)} placeholder="Avoid logos, captions, or rapid camera movement" value={negativePrompt} />
                </label>
                {videoMode === "image_to_video" && (
                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-200" htmlFor="ai-video-image">Starting image (JPEG, PNG, or WebP; up to 10 MB)</label>
                    <input accept="image/jpeg,image/png,image/webp" className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:font-semibold file:text-indigo-700 dark:text-slate-300 dark:file:bg-indigo-950 dark:file:text-indigo-200" id="ai-video-image" onChange={(event) => {
                      const file = event.target.files?.[0] || null;
                      if (file && file.size > 10 * 1024 * 1024) {
                        setError("Choose an image smaller than 10 MB.");
                        event.target.value = "";
                        return;
                      }
                      setError("");
                      setVideoImage(file);
                    }} required type="file" />
                    {videoImagePreview && <img alt="Selected video starting frame" className="max-h-40 rounded-xl object-contain" src={videoImagePreview} />}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-sm font-medium text-slate-700 dark:text-slate-200" htmlFor="ai-video-language">Language
                    <select className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white" id="ai-video-language" onChange={(event) => setLanguage(event.target.value)} value={language}>
                      <option value="en">English</option><option value="hi">Hindi</option><option value="hinglish">Hinglish</option>
                    </select>
                  </label>
                  <label className="text-sm font-medium text-slate-700 dark:text-slate-200" htmlFor="ai-video-level">Learning level
                    <select className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white" id="ai-video-level" onChange={(event) => setLevel(event.target.value)} value={level}>
                      <option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option>
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-sm font-medium text-slate-700 dark:text-slate-200" htmlFor="ai-video-duration">Duration
                    <select className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white" id="ai-video-duration" onChange={(event) => setVideoDuration(event.target.value)} value={videoDuration}>
                      {supportedDurations.map((seconds) => <option key={seconds} value={seconds}>{seconds} seconds</option>)}
                    </select>
                  </label>
                  <label className="text-sm font-medium text-slate-700 dark:text-slate-200" htmlFor="ai-video-ratio">Aspect ratio
                    <select className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white" id="ai-video-ratio" onChange={(event) => setAspectRatio(event.target.value)} value={aspectRatio}>
                      {providerCapabilities?.providerAspectRatios.includes("16:9") && <option value="16:9">Landscape · 16:9</option>}
                      {providerCapabilities?.providerAspectRatios.includes("9:16") && <option value="9:16">Portrait · 9:16</option>}
                      {providerCapabilities?.providerAspectRatios.includes("16:9") && <option value="1:1">Square · 1:1 (cropped)</option>}
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-sm font-medium text-slate-700 dark:text-slate-200" htmlFor="ai-video-resolution">Resolution
                    <select className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white" id="ai-video-resolution" onChange={(event) => setResolution(event.target.value)} value={resolution}>
                      {(providerCapabilities?.resolutions || []).map((size) => <option key={size} value={size}>{size}</option>)}
                    </select>
                  </label>
                  <label className="text-sm font-medium text-slate-700 dark:text-slate-200" htmlFor="ai-video-voice">Requested voice style
                    <select className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white" id="ai-video-voice" onChange={(event) => setVideoVoiceStyle(event.target.value)} value={videoVoiceStyle}>
                      <option value="neutral">Neutral</option><option value="warm_feminine">Warm feminine</option><option value="warm_masculine">Warm masculine</option>
                    </select>
                  </label>
                </div>
                <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
                  <input checked={subtitlesEnabled} className="mt-1 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" onChange={(event) => setSubtitlesEnabled(event.target.checked)} type="checkbox" />
                  Burn subtitles from the approved script into the final video
                </label>
                <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
                  <input checked={backgroundMusicEnabled} className="mt-1 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" onChange={(event) => setBackgroundMusicEnabled(event.target.checked)} type="checkbox" />
                  Add a locally synthesized ambient music bed
                </label>
                <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
                  <input checked={videoNarrationEnabled} className="mt-1 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" onChange={(event) => setVideoNarrationEnabled(event.target.checked)} type="checkbox" />
                  Request spoken teacher narration in generated clips
                </label>
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                  {videoCapabilities?.available
                    ? isCreditProvider
                      ? `Provider: ${videoCapabilities.provider.name}. ${videoEstimate?.accountStatus === "available"
                        ? `Available balance: ${videoEstimate.creditsAvailable} credits. Estimated total: ${videoEstimate.estimatedCredits ?? "unavailable"} credits.`
                        : videoEstimate?.message || providerAccount?.message || "Account balance and credit estimate are unavailable; generation will remain blocked."} The estimate is refreshed before generation.`
                      : `Provider: ${videoCapabilities.provider.name}. Estimated output cost: ${videoEstimate ? `$${videoEstimate.estimatedCostUsd.toFixed(2)} USD` : "calculating..."}. Prompt/image input may add charges. You will be asked to confirm before video generation.`
                    : "Generative video is unavailable until an administrator configures a supported provider. No request will be sent."}
                  {videoCapabilities?.usage && <span className="mt-1 block">Daily generations: {videoCapabilities.usage.used}/{videoCapabilities.usage.dailyLimit}.</span>}
                  {videoCapabilities?.usage?.remaining === 0 && <span className="mt-1 block font-semibold">Your daily generation limit is reached.</span>}
                </div>
                <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
                  <input checked={scenePlanningConfirmed} className="mt-1 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" onChange={(event) => setScenePlanningConfirmed(event.target.checked)} type="checkbox" />
                  I agree to send this prompt to Gemini to create an editable scene plan.
                </label>
                <Button className="w-full" disabled={busy || !videoCapabilities?.available || videoCapabilities?.usage?.remaining === 0 || !videoPrompt.trim() || !scenePlanningConfirmed || (videoMode === "image_to_video" && !videoImage)} type="submit">
                  <Clapperboard className="h-4 w-4" />{busy ? "Submitting..." : "Create editable scene plan"}
                </Button>
              </form>}
          </Panel>

          <Panel title="Your Studio projects">
            {loading ? <LoadingState label="Loading projects..." /> : projects.length ? (
              <div className="max-h-[55vh] space-y-2 overflow-y-auto">
                {projects.map((item) => (
                  <button
                    className={`w-full rounded-xl border p-3 text-left transition ${selectedId === item.id ? "border-indigo-300 bg-indigo-50 dark:border-indigo-800 dark:bg-indigo-950/50" : "border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800"}`}
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    type="button"
                  >
                    <span className="block truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{item.title || item.topic}</span>
                    <span className="mt-1 block text-xs capitalize text-slate-500">{item.status.replaceAll("_", " ")} · {item.language}</span>
                  </button>
                ))}
              </div>
            ) : <EmptyState title="No projects yet" description="Generated scripts and videos will appear here." />}
          </Panel>
        </div>

        <Panel className="min-h-[65vh]">
          {!project ? <EmptyState title="Your lesson workspace" description="Create a project to generate its script and storyboard." /> : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-indigo-600 dark:text-indigo-300">
                    {project.studioMode === "ai_video" ? "Generative video project" : "Animated lesson project"}
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">{project.title || project.topic}</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {project.status.replaceAll("_", " ")} · {project.language} ·
                    {" "}{project.studioMode === "ai_video" ? `${project.durationSeconds}s` : `${project.targetDurationMinutes} min`} ·
                    {" "}{project.aspectRatio}
                    {project.studioMode === "ai_video" ? ` · ${project.resolution} · ${project.provider}` : ` · ${project.voice} voice`}
                  </p>
                </div>
                <div className="flex gap-2">
                  {["queued", "processing"].includes(project.status) && <Button disabled={busy} onClick={cancelProject} type="button" variant="secondary">Cancel</Button>}
                  {project.status === "failed" && <Button disabled={busy || (project.studioMode === "ai_video" && project.jobType === "ai_video" && (!paidGenerationConfirmed || videoCapabilities?.usage?.remaining === 0 || providerCreditBlocked))} onClick={retryProject} type="button" variant="secondary"><RefreshCw className="h-4 w-4" />Retry</Button>}
                  {!["queued", "processing"].includes(project.status) && <Button disabled={busy} onClick={removeProject} type="button" variant="danger"><Trash2 className="h-4 w-4" />Delete</Button>}
                </div>
              </div>
              {project.status === "failed" && project.studioMode === "ai_video" && project.jobType === "ai_video" && (
                <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                  <input checked={paidGenerationConfirmed} className="mt-1 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" onChange={(event) => setPaidGenerationConfirmed(event.target.checked)} type="checkbox" />
                  I confirm another provider generation may incur charges ({project.provider === "magic_hour"
                    ? `estimated ${Number(project.estimatedCredits || 0)} credits`
                    : `estimated $${Number(project.estimatedCostUsd || 0).toFixed(2)} USD`}). The balance and estimate are checked again before submission.
                </label>
              )}

              <ol aria-label="Video generation steps" className="grid gap-2 sm:grid-cols-3">
                {projectSteps.map(([key, label], index) => {
                  const done = currentStep >= 0 && index < currentStep;
                  const active = project.step === key && ["queued", "processing", "awaiting_approval"].includes(project.status);
                  return (
                    <li className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${done ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200" : active ? "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200" : "border-slate-200 text-slate-500 dark:border-slate-800"}`} key={key}>
                      {done || (project.status === "completed" && index === projectSteps.length - 1) ? <CheckCircle2 className="h-4 w-4" /> : <span className="grid h-4 w-4 place-items-center rounded-full border text-[10px]">{index + 1}</span>}
                      {label}
                    </li>
                  );
                })}
              </ol>

              {project.status === "queued" || project.status === "processing" ? (
                <LoadingState label={project.step === "script" ? "Writing your lesson script and storyboard..." : project.step === "video_generation" ? "Generating real video clips with the configured provider..." : project.step === "composition" ? "Composing and validating your MP4..." : `Preparing ${project.step}...`} />
              ) : null}
              {project.errorMessage && <ErrorState error={project.errorMessage} />}

              {project.learningObjective && (
                <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/70">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Learning objective</h3>
                  <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-300">{project.learningObjective}</p>
                </div>
              )}

              {project.scenes?.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Film className="h-4 w-4 text-indigo-600" />
                    <h3 className="font-semibold text-slate-900 dark:text-white">
                      {project.studioMode === "ai_video" ? "Editable scene timeline" : "Storyboard"}
                    </h3>
                  </div>
                  {project.studioMode === "ai_video" && project.status === "awaiting_approval" ? sceneDrafts.map((scene, index) => (
                    <article className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800" key={`${index}-${scene.heading}`}>
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Scene {index + 1}</p>
                        <div className="flex gap-1">
                          <Button aria-label={`Move scene ${index + 1} up`} disabled={index === 0 || scenesSaving} onClick={() => setSceneDrafts((current) => current.map((item, currentIndex) => currentIndex === index - 1 ? current[index] : currentIndex === index ? current[index - 1] : item))} type="button" variant="secondary"><ArrowUp className="h-4 w-4" /></Button>
                          <Button aria-label={`Move scene ${index + 1} down`} disabled={index === sceneDrafts.length - 1 || scenesSaving} onClick={() => setSceneDrafts((current) => current.map((item, currentIndex) => currentIndex === index ? current[index + 1] : currentIndex === index + 1 ? current[index] : item))} type="button" variant="secondary"><ArrowDown className="h-4 w-4" /></Button>
                        </div>
                      </div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Scene heading
                        <input className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white" maxLength={100} onChange={(event) => setSceneDrafts((current) => current.map((item, currentIndex) => currentIndex === index ? { ...item, heading: event.target.value } : item))} value={scene.heading} />
                      </label>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Video scene prompt
                        <textarea className="mt-1 min-h-20 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white" maxLength={1500} minLength={10} onChange={(event) => setSceneDrafts((current) => current.map((item, currentIndex) => currentIndex === index ? { ...item, visualDescription: event.target.value } : item))} value={scene.visualDescription} />
                      </label>
                      <p className="text-sm leading-6 text-slate-600 dark:text-slate-300">{scene.narration}</p>
                    </article>
                  )) : project.scenes.map((scene, index) => (
                    <article className="rounded-xl border border-slate-200 p-4 dark:border-slate-800" key={`${index}-${scene.heading}`}>
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Scene {index + 1}</p>
                      <h4 className="mt-1 font-semibold text-slate-900 dark:text-white">{scene.heading}</h4>
                      <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{scene.narration}</p>
                      <p className="mt-2 text-xs leading-5 text-slate-500">Visual: {scene.visualDescription}</p>
                      <ul className="mt-2 list-inside list-disc text-xs text-slate-500">{scene.keyPoints.map((point) => <li key={point}>{point}</li>)}</ul>
                    </article>
                  ))}
                  {project.studioMode === "ai_video" && project.status === "awaiting_approval" && (
                    <Button disabled={busy || scenesSaving} onClick={saveSceneDrafts} type="button" variant="secondary">{scenesSaving ? "Saving scenes..." : "Save scene edits"}</Button>
                  )}
                </div>
              )}

              {project.status === "awaiting_approval" && (
                <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-900 dark:bg-indigo-950/30">
                  <p className="text-sm text-indigo-900 dark:text-indigo-200">
                    {project.studioMode === "ai_video"
                      ? project.provider === "magic_hour"
                        ? `Review the scenes before creating real clips with Magic Hour. Estimated total: ${Number(project.estimatedCredits || 0)} credits. Current account balance: ${providerAccount?.status === "available" ? `${providerAccount.credits} credits` : "unavailable"}. Balance and estimate are checked again before each submission.`
                        : `Review and edit each scene before creating real clips with ${project.provider}. Estimated output cost: $${Number(project.estimatedCostUsd || 0).toFixed(2)} USD; prompt/image inputs may add charges. Google may store background interactions.`
                      : "Review the script and scenes before starting local narration and rendering."}
                  </p>
                  {project.studioMode === "ai_video" && (
                    <label className="flex items-start gap-2 text-sm text-indigo-950 dark:text-indigo-100">
                      <input checked={paidGenerationConfirmed} className="mt-1 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" onChange={(event) => setPaidGenerationConfirmed(event.target.checked)} type="checkbox" />
                      I explicitly approve this provider generation and accept the estimated {project.provider === "magic_hour" ? "credit use" : "charge"} shown above.
                    </label>
                  )}
                  <Button disabled={busy ||
                    (project.studioMode === "ai_video" && !paidGenerationConfirmed) ||
                    providerCreditBlocked} onClick={approveStoryboard} type="button">
                    <Play className="h-4 w-4" />{project.studioMode === "ai_video" ? "Confirm cost and generate clips" : "Approve and render"}
                  </Button>
                </div>
              )}

              {project.status === "completed" && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-slate-900 dark:text-white">Generated video</h3>
                    <span className="text-xs text-slate-500">{project.videoDurationSeconds}s · {(project.videoSizeBytes / (1024 * 1024)).toFixed(1)} MB</span>
                  </div>
                  {videoUrl ? (
                    <>
                      <video className={project.aspectRatio === "9:16" ? "mx-auto aspect-[9/16] max-h-[75vh] rounded-xl bg-black" : project.aspectRatio === "1:1" ? "mx-auto aspect-square max-h-[75vh] rounded-xl bg-black" : "aspect-video w-full rounded-xl bg-black"} controls playsInline src={videoUrl} />
                      <a className="inline-flex rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700" download="edumitra-lesson.mp4" href={videoUrl}>Download MP4</a>
                    </>
                  ) : <LoadingState label="Loading private video..." />}
                </div>
              )}
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
