import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "./AuthContext.jsx";
import { ApiError } from "../services/apiClient.js";
import {
  fetchPreferences,
  getLocalPreferences,
  persistPreferences,
  saveLocalPreferences
} from "../services/preferencesService.js";

const PreferencesContext = createContext(null);

function applyAppearance(appearance) {
  const root = document.documentElement;
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  root.classList.toggle("dark", appearance.theme === "dark" || (appearance.theme === "system" && systemDark));
  root.dataset.accent = appearance.accent;
  root.dataset.fontSize = appearance.fontSize;
  root.dataset.density = appearance.density;
}

export function PreferencesProvider({ children }) {
  const { user, isRestoring } = useAuth();
  const [preferences, setPreferences] = useState(getLocalPreferences);
  const [source, setSource] = useState("device");
  const [syncError, setSyncError] = useState("");

  useEffect(() => {
    applyAppearance(preferences.appearance);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleSystemTheme = () => {
      if (preferences.appearance.theme === "system") applyAppearance(preferences.appearance);
    };
    media.addEventListener?.("change", handleSystemTheme);
    return () => media.removeEventListener?.("change", handleSystemTheme);
  }, [preferences.appearance]);

  useEffect(() => {
    if (!user || isRestoring) {
      if (!user && !isRestoring) {
        setPreferences(getLocalPreferences());
        setSource("device");
      }
      return;
    }
    let active = true;
    fetchPreferences()
      .then((serverPreferences) => {
        if (!active) return;
        setPreferences(serverPreferences);
        saveLocalPreferences(serverPreferences);
        setSource("server");
        setSyncError("");
      })
      .catch((error) => {
        if (!active) return;
        setSyncError(error.message);
        if (!(error instanceof ApiError && error.status >= 400 && error.status < 500)) {
          setPreferences(getLocalPreferences());
          setSource("device");
        }
      });
    return () => {
      active = false;
    };
  }, [user, isRestoring]);

  const updatePreferences = useCallback(async (patch) => {
    const previous = preferences;
    const optimistic = {
      ...preferences,
      ...patch,
      appearance: { ...preferences.appearance, ...patch.appearance },
      learning: { ...preferences.learning, ...patch.learning },
      schedule: { ...preferences.schedule, ...patch.schedule },
      notifications: { ...preferences.notifications, ...patch.notifications },
      media: { ...preferences.media, ...patch.media },
      privacy: { ...preferences.privacy, ...patch.privacy }
    };
    setPreferences(optimistic);
    saveLocalPreferences(optimistic);
    setSyncError("");
    try {
      const saved = await persistPreferences(patch);
      setPreferences(saved);
      saveLocalPreferences(saved);
      setSource("server");
      return saved;
    } catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        setPreferences(previous);
        saveLocalPreferences(previous);
        throw error;
      }
      setSource("device");
      setSyncError(`${error.message} Changes are saved on this device only.`);
      return optimistic;
    }
  }, [preferences]);

  const value = useMemo(() => ({
    preferences,
    source,
    syncError,
    updatePreferences
  }), [preferences, source, syncError, updatePreferences]);

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences() {
  const context = useContext(PreferencesContext);
  if (!context) throw new Error("usePreferences must be used within PreferencesProvider.");
  return context;
}
