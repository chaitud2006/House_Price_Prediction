const API_BASE = (
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV
    ? "http://127.0.0.1:8000"
    : "https://house-price-prediction-6rle.onrender.com")
).replace(/\/+$/, "");

export function getToken() {
  return localStorage.getItem("token");
}

export function setToken(token) {
  localStorage.setItem("token", token);
}

export function clearToken() {
  localStorage.removeItem("token");
}

export async function apiRequest(path, { method = "GET", body, isForm = false } = {}) {
  const headers = {};
  const token = getToken();

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (!isForm && body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: isForm ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const message = err.detail || `Request failed (${res.status})`;
    const error = new Error(message);
    error.status = res.status;
    throw error;
  }

  return res.json();
}

export async function loginUser(credentialsOrEmail, passwordArg) {
  const payload =
    typeof credentialsOrEmail === "object" && credentialsOrEmail !== null
      ? credentialsOrEmail
      : { email: credentialsOrEmail, password: passwordArg };

  const form = new URLSearchParams();
  form.append("username", payload.email.trim().toLowerCase());
  form.append("password", payload.password);

  const query = payload.name ? `?name=${encodeURIComponent(payload.name.trim())}` : "";

  const data = await apiRequest(`/auth/login${query}`, {
    method: "POST",
    body: form,
    isForm: true,
  });

  if (data?.requires_2fa && data?.challenge_token) {
    return data;
  }

  if (!data?.access_token) {
    throw new Error("This user does not exist. Please create an account first.");
  }

  setToken(data.access_token);
  return data;
}

export function registerUser(payload) {
  return apiRequest("/auth/register", { method: "POST", body: payload });
}

export function requestPasswordReset(email) {
  return apiRequest("/auth/forgot-password", {
    method: "POST",
    body: { email: email.trim().toLowerCase() },
  });
}

export function resetPassword({ email, token, new_password }) {
  return apiRequest("/auth/reset-password", {
    method: "POST",
    body: { email: email.trim().toLowerCase(), token, new_password },
  });
}

export async function loginWithGoogle(credential) {
  const data = await apiRequest("/auth/google", {
    method: "POST",
    body: { credential },
  });
  if (data?.requires_2fa && data?.challenge_token) {
    return data;
  }
  if (data.access_token) {
    setToken(data.access_token);
  }
  return data;
}

export async function verifyTwoFactorLogin({ challenge_token, code }) {
  const data = await apiRequest("/auth/2fa/verify", {
    method: "POST",
    body: { challenge_token, code },
  });
  if (data.access_token) {
    setToken(data.access_token);
  }
  return data;
}

export function setupTwoFactor() {
  return apiRequest("/auth/2fa/setup", { method: "POST" });
}

export function enableTwoFactor(code) {
  return apiRequest("/auth/2fa/enable", {
    method: "POST",
    body: { code },
  });
}

export function disableTwoFactor({ password = "", code = "" }) {
  return apiRequest("/auth/2fa/disable", {
    method: "POST",
    body: {
      password: password || null,
      code: code || null,
    },
  });
}

export function fetchMe() {
  return apiRequest("/auth/me");
}

export function updateProfile({ name }) {
  return apiRequest("/auth/me", {
    method: "PATCH",
    body: { name },
  });
}

export function changePassword({ current_password, new_password }) {
  return apiRequest("/auth/change-password", {
    method: "POST",
    body: { current_password, new_password },
  });
}

export function predictPrice(payload) {
  return apiRequest("/predict", { method: "POST", body: payload });
}

export function fetchHistory() {
  return apiRequest("/history");
}

export function fetchModelMetrics() {
  return apiRequest("/models/metrics");
}

export function uploadDatasetCsv(file) {
  const form = new FormData();
  form.append("file", file);
  return apiRequest("/admin/upload-csv", {
    method: "POST",
    body: form,
    isForm: true,
  });
}

export async function fetchFeatureImportance() {
  return apiRequest("/analysis/features");
}

export async function compareAllModels(payload) {
  const models = ["xgboost", "random_forest", "decision_tree", "linear_regression"];
  const results = await Promise.allSettled(
    models.map(async (model) => {
      const res = await predictPrice({ ...payload, model });
      return { model, ...res };
    })
  );

  return results.map((entry, idx) => {
    if (entry.status === "fulfilled") {
      return { ...entry.value, ok: true };
    }
    return {
      model: models[idx],
      ok: false,
      error: entry.reason?.message || "Failed",
    };
  });
}

export async function fetchErrorAnalysis() {
  return apiRequest("/admin/error-analysis");
}

export async function fetchAdminUsers(query = "") {
  const q = query.trim();
  const suffix = q ? `?q=${encodeURIComponent(q)}` : "";
  return apiRequest(`/admin/users${suffix}`);
}

export function updateAdminUserStatus(userId, is_active) {
  return apiRequest(`/admin/users/${userId}/status`, {
    method: "PATCH",
    body: { is_active },
  });
}

export async function fetchDatasetUploads() {
  return apiRequest("/admin/uploads");
}

export function submitFeedback({ message, rating = null }) {
  return apiRequest("/feedback", {
    method: "POST",
    body: { message, rating },
  });
}

export function fetchMyFeedback() {
  return apiRequest("/feedback/mine");
}