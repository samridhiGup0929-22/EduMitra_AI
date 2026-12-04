import { getStoredToken } from "./authService.js";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(message, { status, details, code } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
    this.code = code;
  }
}

export async function apiRequest(path, { method = "GET", body, headers = {} } = {}) {
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        ...(!isFormData && body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(getStoredToken() ? { Authorization: `Bearer ${getStoredToken()}` } : {}),
        ...headers
      },
      ...(body !== undefined ? { body: isFormData ? body : JSON.stringify(body) } : {})
    });
  } catch {
    throw new ApiError("Unable to reach the EduMitra server. Check your connection and try again.");
  }

  let data = null;
  if (response.status !== 204) {
    try {
      data = await response.json();
    } catch {
      throw new ApiError("The EduMitra server returned an invalid response.", { status: response.status });
    }
  }
  if (!response.ok) {
    const details = Array.isArray(data?.details) ? data.details : [];
    const detailText = details
      .map(({ field, message }) => `${field ? `${field}: ` : ""}${message}`)
      .join("\n");
    const message = data?.error || "The request could not be completed.";
    throw new ApiError(detailText ? `${message}\n${detailText}` : message, {
      status: response.status,
      details,
      code: data?.code
    });
  }
  return data;
}

export async function apiRequestBlob(path) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      headers: {
        ...(getStoredToken() ? { Authorization: `Bearer ${getStoredToken()}` } : {})
      }
    });
  } catch {
    throw new ApiError("Unable to reach the EduMitra server. Check your connection and try again.");
  }

  if (!response.ok) {
    let data = null;
    try {
      data = await response.json();
    } catch {
      throw new ApiError("The EduMitra server returned an invalid response.", { status: response.status });
    }
    throw new ApiError(data?.error || "The request could not be completed.", {
      status: response.status,
      code: data?.code
    });
  }

  return response.blob();
}

export function formatApiError(error) {
  return error?.message || "Something went wrong.";
}
