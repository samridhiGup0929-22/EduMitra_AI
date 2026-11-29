const API_BASE_URL = (
  import.meta.env?.VITE_API_BASE_URL ||
  window.EDUMITRA_API_BASE_URL ||
  "/api"
).replace(/\/+$/, "");

const TOKEN_STORAGE_KEY = "edumitra.auth.token";

export class AuthApiError extends Error {
  constructor(message, { status, details } = {}) {
    super(message);
    this.name = "AuthApiError";
    this.status = status;
    this.details = details;
  }
}

async function request(path, { method = "GET", body, token = getStoredToken() } = {}) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
  } catch {
    throw new AuthApiError("Unable to reach the EduMitra server. Check your connection and try again.");
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new AuthApiError("The EduMitra server returned an invalid response.", {
      status: response.status
    });
  }

  if (!response.ok) {
    throw new AuthApiError(data.error || "Authentication failed.", {
      status: response.status,
      details: Array.isArray(data.details) ? data.details : []
    });
  }

  return data;
}

function assertSession(data) {
  if (
    typeof data?.token !== "string" ||
    !data.user ||
    typeof data.user.id !== "string" ||
    typeof data.user.name !== "string" ||
    typeof data.user.email !== "string"
  ) {
    throw new AuthApiError("The EduMitra server returned an incomplete authentication response.");
  }

  return { token: data.token, user: data.user };
}

export async function registerStudent(credentials) {
  return assertSession(await request("/auth/register", {
    method: "POST",
    body: credentials,
    token: null
  }));
}

export async function loginStudent(credentials) {
  return assertSession(await request("/auth/login", {
    method: "POST",
    body: credentials,
    token: null
  }));
}

export async function getCurrentStudent() {
  const data = await request("/auth/me");
  if (!data.user || typeof data.user.id !== "string") {
    throw new AuthApiError("The EduMitra server returned an incomplete user response.");
  }
  return data.user;
}

export function storeAuthSession({ token }) {
  window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export function getStoredToken() {
  return window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
}

export function clearAuthSession() {
  window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
}

export function formatAuthError(error) {
  if (!Array.isArray(error?.details) || error.details.length === 0) {
    return error instanceof Error ? error.message : "Authentication failed.";
  }

  const details = error.details
    .map(({ field, message }) => `${field ? `${field}: ` : ""}${message}`)
    .join("\n");
  return `${error.message}\n${details}`;
}
