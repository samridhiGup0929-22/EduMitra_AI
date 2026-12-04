import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  clearAuthSession,
  getCurrentStudent,
  getStoredToken,
  loginStudent,
  registerStudent,
  storeAuthSession
} from "../services/authService.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isRestoring, setIsRestoring] = useState(true);

  useEffect(() => {
    let active = true;

    async function restoreSession() {
      if (!getStoredToken()) {
        setIsRestoring(false);
        return;
      }

      try {
        const currentUser = await getCurrentStudent();
        if (active) setUser(currentUser);
      } catch (error) {
        if (error.status === 401) clearAuthSession();
        else console.error("Could not verify the saved EduMitra session:", error);
      } finally {
        if (active) setIsRestoring(false);
      }
    }

    restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const establishSession = useCallback(async (authenticate) => {
    const session = await authenticate();
    storeAuthSession(session);
    setUser(session.user);
    return session.user;
  }, []);

  const login = useCallback(
    (credentials) => establishSession(() => loginStudent(credentials)),
    [establishSession]
  );

  const register = useCallback(
    (credentials) => establishSession(() => registerStudent(credentials)),
    [establishSession]
  );

  const logout = useCallback(() => {
    clearAuthSession();
    setUser(null);
  }, []);

  const updateUser = useCallback((updates) => {
    setUser((current) => current ? { ...current, ...updates } : current);
  }, []);

  const value = useMemo(
    () => ({ user, login, register, logout, updateUser, isRestoring }),
    [user, login, register, logout, updateUser, isRestoring]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return context;
}
