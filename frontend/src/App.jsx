import { useEffect, useMemo, useRef, useState } from "react";
import UserDashboard from "./components/ui/UserDashboard";
import { DonutChart, VerticalBarChart } from "./components/ui/Charts";
import ValuationForm from "./components/ui/ValuationForm";
import PredictionResultsPage from "./components/ui/PredictionResultsPage";
import {
  changePassword,
  clearToken,
  compareAllModels,
  fetchAdminUsers,
  fetchDatasetUploads,
  fetchErrorAnalysis,
  fetchFeatureImportance,
  fetchHistory,
  fetchMe,
  fetchModelMetrics,
  fetchMyFeedback,
  getToken,
  loginUser,
  loginWithGoogle,
  predictPrice,
  registerUser,
  requestPasswordReset,
  resetPassword,
  submitFeedback,
  updateAdminUserStatus,
  updateProfile,
  uploadDatasetCsv,
} from "./api/client";
import {
  AlertBanner,
  AppShell,
  Badge,
  BrandMark,
  Button,
  Card,
  DataTable,
  Field,
  Input,
  KpiCard,
  PageHeader,
  Select,
} from "./components/ui";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";

const INITIAL_FORM = {
  model: "xgboost",
  city: "Hyderabad",
  locality: "Gachibowli",
  postal_code: "500032",
  area: 1850,
  bedrooms: 3,
  bathrooms: 3,
  floors: 1,
  property_type: "Apartment",
  parking: "Yes",
  furnishing: "Semi-Furnished",
  balconies: 2,
  garden: "No",
};

const USER_TABS = [
  { id: "dashboard", label: "Dashboard" },
  { id: "valuate", label: "Predict House Price" },
  { id: "history", label: "My Predictions" },
  { id: "insights", label: "Market Insights" },
  { id: "similar", label: "Similar Properties" },
  { id: "profile", label: "My Profile" },
  { id: "feedback", label: "Feedback" },
];

const ADMIN_TABS = [
  { id: "retrain", label: "Dataset Retraining" },
  { id: "diagnostics", label: "Error & Users" },
];

function formatINR(value) {
  const num = Number(value);
  if (value == null || Number.isNaN(num)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(num);
}

function formatSignedINR(value) {
  const num = Number(value);
  if (Number.isNaN(num)) return "—";
  const sign = num > 0 ? "+" : num < 0 ? "-" : "";
  return `${sign}${formatINR(Math.abs(num))}`;
}

function normalizeFeatures(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((item, i) => ({
      name: item.feature || item.name || `feature_${i + 1}`,
      score: Number(item.importance ?? item.score ?? 0),
    }));
  }
  const source = raw.features || raw;
  return Object.entries(source).map(([name, score]) => ({
    name,
    score: Number(score ?? 0),
  }));
}

function normalizeErrorRows(errorPayload, metricsPayload) {
  const source =
    errorPayload?.models ||
    errorPayload?.error_analysis ||
    errorPayload ||
    metricsPayload?.models ||
    {};

  if (Array.isArray(source)) {
    return source.map((item) => ({
      model: item.model || item.name || "unknown",
      under: Number(item.under_predicted_count ?? item.under ?? 0),
      over: Number(item.over_predicted_count ?? item.over ?? 0),
      mae: item.mae ?? null,
      rmse: item.rmse ?? null,
      r2: item.r2 ?? null,
    }));
  }

  return Object.entries(source)
    .filter(([, val]) => val && typeof val === "object")
    .map(([model, val]) => {
      const ea = val.error_analysis || val;
      return {
        model,
        under: Number(ea.under_predicted_count ?? 0),
        over: Number(ea.over_predicted_count ?? 0),
        mae: val.mae ?? metricsPayload?.models?.[model]?.mae ?? null,
        rmse: val.rmse ?? metricsPayload?.models?.[model]?.rmse ?? null,
        r2: val.r2 ?? metricsPayload?.models?.[model]?.r2 ?? null,
      };
    });
}

function downloadHistoryCsv(rows) {
  const headers = ["id", "model_used", "city", "locality", "area", "bedrooms", "predicted_price"];
  const lines = [
    headers.join(","),
    ...rows.map((r) =>
      [
        r.id ?? "",
        r.model_used ?? "",
        `"${String(r.input?.city ?? "").replace(/"/g, '""')}"`,
        `"${String(r.input?.locality ?? "").replace(/"/g, '""')}"`,
        r.input?.area ?? "",
        r.input?.bedrooms ?? "",
        r.predicted_price ?? "",
      ].join(",")
    ),
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "valuations-history.csv";
  a.click();
  URL.revokeObjectURL(url);
}

function assertAllowedRole(profile) {
  const role = String(profile?.role || "").toLowerCase();
  if (role !== "user" && role !== "admin") {
    throw new Error("Only registered user or administrator accounts can access this application.");
  }
  return role;
}

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(Boolean(getToken()));
  const [activeTab, setActiveTab] = useState("dashboard");

  // Auth modes: "login" | "register" | "forgot" | "reset"
  const [authMode, setAuthMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");

  // Profile editing state
  const [profileName, setProfileName] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Feedback state
  const [feedbackText, setFeedbackText] = useState("");
  const [feedbackRating, setFeedbackRating] = useState("5");
  const [feedbackItems, setFeedbackItems] = useState([]);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);

  const googleBtnHostRef = useRef(null);
  const googleInitializedRef = useRef(false);

  // Workspace state
  const [form, setForm] = useState(INITIAL_FORM);
  const [submittedInput, setSubmittedInput] = useState(null);
  const [prediction, setPrediction] = useState(null);
  const [comparison, setComparison] = useState([]);
  const [resultsSaved, setResultsSaved] = useState(false);
  const [history, setHistory] = useState([]);
  const [metrics, setMetrics] = useState(null);
  const [features, setFeatures] = useState([]);
  const [csvFile, setCsvFile] = useState(null);

  // Side-by-side property comparison IDs
  const [compareIdA, setCompareIdA] = useState("");
  const [compareIdB, setCompareIdB] = useState("");

  // Admin state
  const [errorAnalysis, setErrorAnalysis] = useState(null);
  const [adminUsers, setAdminUsers] = useState([]);
  const [uploads, setUploads] = useState([]);
  const [userQuery, setUserQuery] = useState("");
  const [statusBusyId, setStatusBusyId] = useState(null);

  // History filters
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyModelFilter, setHistoryModelFilter] = useState("all");

  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const isAdmin = String(user?.role || "").toLowerCase() === "admin";

  function buildPayload(source = form) {
    return {
      ...source,
      area: Number(source.area),
      bedrooms: Number(source.bedrooms),
      bathrooms: Number(source.bathrooms),
      floors: Number(source.floors),
      balconies: Number(source.balconies),
    };
  }

  async function hydrateAdminData() {
    const [eaData, usersData, uploadsData] = await Promise.all([
      fetchErrorAnalysis().catch(() => null),
      fetchAdminUsers().catch(() => []),
      fetchDatasetUploads().catch(() => []),
    ]);
    setErrorAnalysis(eaData);
    setAdminUsers(Array.isArray(usersData) ? usersData : usersData?.users || []);
    setUploads(Array.isArray(uploadsData) ? uploadsData : uploadsData?.uploads || []);
  }

  async function hydrateWorkspace() {
    const meData = await fetchMe();
    const role = assertAllowedRole(meData);

    const [historyData, metricsData, featData, myFeedback] = await Promise.all([
      fetchHistory().catch(() => []),
      fetchModelMetrics().catch(() => null),
      fetchFeatureImportance().catch(() => null),
      fetchMyFeedback().catch(() => []),
    ]);

    const historyList = Array.isArray(historyData) ? historyData : [];
    const normalizedUser = { ...meData, role, is_active: meData?.is_active ?? true };
    setUser(normalizedUser);
    setProfileName(normalizedUser.name || "");
    setHistory(historyList);
    setMetrics(metricsData);
    setFeatures(normalizeFeatures(featData));
    setFeedbackItems(Array.isArray(myFeedback) ? myFeedback : []);

    if (historyList.length >= 2) {
      setCompareIdA((prev) => prev || String(historyList[0].id ?? 0));
      setCompareIdB((prev) => prev || String(historyList[1].id ?? 1));
    }

    if (role === "admin") {
      await hydrateAdminData();
    } else {
      setErrorAnalysis(null);
      setAdminUsers([]);
      setUploads([]);
    }

    return normalizedUser;
  }

  useEffect(() => {
    if (!getToken()) return;
    hydrateWorkspace()
      .catch(() => {
        clearToken();
        setUser(null);
      })
      .finally(() => setBooting(false));
  }, []);

  useEffect(() => {
    const isAdminTab = ADMIN_TABS.some((t) => t.id === activeTab);
    if (isAdminTab && !isAdmin) setActiveTab("dashboard");
  }, [activeTab, isAdmin]);

  useEffect(() => {
    if (user || !GOOGLE_CLIENT_ID) return;
    const gis = window.google?.accounts?.id;
    if (!gis || !googleBtnHostRef.current) return;

    if (!googleInitializedRef.current) {
      gis.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async (response) => {
          if (!response?.credential) {
            setError("Google sign-in was cancelled.");
            return;
          }
          setError("");
          setNotice("");
          setBusy(true);
          try {
            await loginWithGoogle(response.credential);
            const meData = await hydrateWorkspace();
            setActiveTab(meData.role === "admin" ? "diagnostics" : "dashboard");
            setNotice(`Signed in with Google as ${meData.name}.`);
          } catch (err) {
            clearToken();
            setUser(null);
            setError(err.message || "Google sign-in failed.");
          } finally {
            setBusy(false);
          }
        },
      });
      googleInitializedRef.current = true;
    }

    googleBtnHostRef.current.innerHTML = "";
    gis.renderButton(googleBtnHostRef.current, {
      theme: "outline",
      size: "large",
      text: "continue_with",
      shape: "pill",
      width: 380,
    });
  }, [user, authMode]);

  function switchAuthMode(nextMode) {
    setAuthMode(nextMode);
    setError("");
    setNotice("");
    setPassword("");
    if (nextMode === "register" && email.trim().toLowerCase() === "admin@example.com") {
      setName("");
      setEmail("");
      setPhone("");
    }
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      if (authMode === "register") {
        await registerUser({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
          password,
        });
        setPassword("");
        setPhone("");
        setAuthMode("login");
        setNotice("Account created successfully! Please sign in with your full name, email, and password.");
        return;
      }

      if (authMode === "login") {
        const cleanName = name.trim();
        const cleanEmail = email.trim().toLowerCase();
        try {
          await loginUser({ name: cleanName, email: cleanEmail, password });
          const meData = await hydrateWorkspace();
          if (cleanName && meData.name && meData.name.trim().toLowerCase() !== cleanName.toLowerCase()) {
            clearToken();
            setUser(null);
            throw new Error("This user does not exist. Please create an account first.");
          }
          setActiveTab(meData.role === "admin" ? "diagnostics" : "dashboard");
          setNotice(`Welcome back, ${meData.name}.`);
        } catch (err) {
          clearToken();
          setUser(null);
          if (err.status === 404 || /not found|does not exist/i.test(err.message || "")) {
            throw new Error("This user does not exist. Please create an account first.");
          }
          throw err;
        }
        return;
      }

      if (authMode === "forgot") {
        const res = await requestPasswordReset(email.trim().toLowerCase());
        if (res.dev_reset_code) {
          setResetCode(res.dev_reset_code);
          setNotice(`Reset code generated (Dev mode): ${res.dev_reset_code}`);
        } else {
          setNotice(res.message || "Reset code sent to your email.");
        }
        setAuthMode("reset");
        return;
      }

      if (authMode === "reset") {
        await resetPassword({
          email: email.trim().toLowerCase(),
          token: resetCode.trim(),
          new_password: newPassword,
        });
        setResetCode("");
        setNewPassword("");
        setPassword("");
        setAuthMode("login");
        setNotice("Password updated successfully. You can now sign in.");
      }
    } catch (err) {
      setError(err.message || "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  function handleLogout() {
    clearToken();
    setUser(null);
    setPrediction(null);
    setComparison([]);
    setSubmittedInput(null);
    setResultsSaved(false);
    setHistory([]);
    setMetrics(null);
    setFeatures([]);
    setFeedbackItems([]);
    setErrorAnalysis(null);
    setAdminUsers([]);
    setUploads([]);
    setCurrentPassword("");
    setNextPassword("");
    setConfirmPassword("");
    setFeedbackText("");
    setFeedbackSubmitted(false);
    setActiveTab("dashboard");
    setAuthMode("login");
    setPassword("");
    setError("");
    setNotice("Signed out.");
  }

  async function handleProfileSave(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const updated = await updateProfile({ name: profileName.trim() });
      setUser((prev) => ({ ...prev, ...updated }));
      setProfileName(updated.name || "");
      setNotice("Profile details updated.");
    } catch (err) {
      setError(err.message || "Failed to update profile.");
    } finally {
      setBusy(false);
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    if (nextPassword !== confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }
    setBusy(true);
    try {
      const res = await changePassword({
        current_password: currentPassword,
        new_password: nextPassword,
      });
      setCurrentPassword("");
      setNextPassword("");
      setConfirmPassword("");
      setNotice(res.message || "Password changed successfully.");
    } catch (err) {
      setError(err.message || "Failed to change password.");
    } finally {
      setBusy(false);
    }
  }

  async function handleFeedbackSubmit(e) {
    e.preventDefault();
    const clean = feedbackText.trim();
    if (!clean) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const ratingNum = feedbackRating ? Number(feedbackRating) : null;
      const created = await submitFeedback({ message: clean, rating: ratingNum });
      setFeedbackItems((prev) => [created, ...prev]);
      setFeedbackText("");
      setFeedbackSubmitted(true);
      setNotice("Feedback saved to your account.");
    } catch (err) {
      setError(err.message || "Failed to save feedback.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleUserStatus(targetUser) {
    if (!isAdmin) return;
    setError("");
    setNotice("");
    setStatusBusyId(targetUser.id);
    const nextActive = !(targetUser.is_active ?? true);
    try {
      const updated = await updateAdminUserStatus(targetUser.id, nextActive);
      setAdminUsers((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, is_active: updated.is_active } : u))
      );
      setNotice(`${targetUser.email} is now ${updated.is_active ? "active" : "deactivated"}.`);
    } catch (err) {
      setError(err.message || "Failed to update user status.");
    } finally {
      setStatusBusyId(null);
    }
  }

  async function handlePredict(payloadOverride) {
    const payload = buildPayload(payloadOverride || form);
    setSubmittedInput(payload);
    setResultsSaved(false);
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const res = await predictPrice(payload);
      setPrediction(res);
      setHistory(await fetchHistory());
      setNotice("Valuation complete and saved to your history.");
    } catch (err) {
      setError(err.message || "Prediction failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCompareModels(payloadOverride) {
    const payload = buildPayload(payloadOverride || form);
    setSubmittedInput(payload);
    setResultsSaved(false);
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const rows = await compareAllModels(payload);
      setComparison(rows);
      const firstOk = rows.find((r) => r.ok && r.predicted_price != null);
      if (firstOk) {
        setPrediction((prev) => prev || { model_used: firstOk.model, predicted_price: firstOk.predicted_price });
      }
      setHistory(await fetchHistory());
      setNotice("Side-by-side 4-model comparison complete.");
    } catch (err) {
      setError(err.message || "Comparison failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCsvRetrain(e) {
    e.preventDefault();
    if (!csvFile || !isAdmin) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await uploadDatasetCsv(csvFile);
      const [metricsData, featData] = await Promise.all([
        fetchModelMetrics().catch(() => null),
        fetchFeatureImportance().catch(() => null),
      ]);
      setMetrics(metricsData);
      setFeatures(normalizeFeatures(featData));
      await hydrateAdminData();
      setCsvFile(null);
      setNotice("Dataset ingested and all 4 models retrained.");
    } catch (err) {
      setError(err.message || "Retraining failed.");
    } finally {
      setBusy(false);
    }
  }

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return history.filter((item) => {
      if (historyModelFilter !== "all" && item.model_used !== historyModelFilter) return false;
      if (!q) return true;
      const hay = `${item.model_used || ""} ${item.input?.city || ""} ${item.input?.locality || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [history, historyQuery, historyModelFilter]);

  const recordA = useMemo(
    () => history.find((item, idx) => String(item.id ?? idx) === String(compareIdA)) || null,
    [history, compareIdA]
  );
  const recordB = useMemo(
    () => history.find((item, idx) => String(item.id ?? idx) === String(compareIdB)) || null,
    [history, compareIdB]
  );

  const errorRows = useMemo(
    () => normalizeErrorRows(errorAnalysis, metrics),
    [errorAnalysis, metrics]
  );

  const errorTotals = useMemo(() => {
    const under = errorRows.reduce((acc, r) => acc + r.under, 0);
    const over = errorRows.reduce((acc, r) => acc + r.over, 0);
    return { under, over, total: under + over };
  }, [errorRows]);

  const filteredUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    if (!q) return adminUsers;
    return adminUsers.filter((u) =>
      `${u.name || ""} ${u.email || ""} ${u.phone || ""} ${u.role || ""}`.toLowerCase().includes(q)
    );
  }, [adminUsers, userQuery]);

  const maxFeatureScore = useMemo(() => {
    if (!features.length) return 1;
    return Math.max(...features.map((f) => Math.abs(f.score)), 0.0001);
  }, [features]);

  const similarProperties = Array.isArray(prediction?.similar_properties)
    ? prediction.similar_properties
    : [];

  const modelEntries = Object.entries(metrics?.models || {});
  const benchmarkRows = modelEntries.map(([key, stats]) => ({
    model: key,
    r2: Number(stats.r2 ?? 0),
    mae: stats.mae,
    rmse: stats.rmse,
  }));

  if (booting) {
    return (
      <div className="hpi-auth-bg">
        <div className="hpi-auth-card">
          <AlertBanner tone="info" message="Restoring your session…" />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="hpi-auth-bg">
        <div className="hpi-auth-card">
          <div style={{ marginBottom: 20 }}>
            <BrandMark theme="light" subtitle="Multi-model residential valuation suite" />
          </div>

          {(authMode === "login" || authMode === "register") && (
            <div
              role="tablist"
              aria-label="Authentication mode"
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 6,
                padding: 4,
                borderRadius: "var(--radius-md)",
                background: "var(--page-bg)",
                border: "1px solid var(--border-color)",
                marginBottom: 18,
              }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={authMode === "login"}
                onClick={() => switchAuthMode("login")}
                style={{
                  padding: "8px 12px",
                  borderRadius: "var(--radius-sm)",
                  border: "none",
                  cursor: "pointer",
                  fontWeight: 600,
                  background: authMode === "login" ? "var(--card-bg)" : "transparent",
                  color: authMode === "login" ? "var(--text-primary)" : "var(--text-secondary)",
                  boxShadow: authMode === "login" ? "var(--shadow-xs)" : "none",
                }}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={authMode === "register"}
                onClick={() => switchAuthMode("register")}
                style={{
                  padding: "8px 12px",
                  borderRadius: "var(--radius-sm)",
                  border: "none",
                  cursor: "pointer",
                  fontWeight: 600,
                  background: authMode === "register" ? "var(--card-bg)" : "transparent",
                  color: authMode === "register" ? "var(--text-primary)" : "var(--text-secondary)",
                  boxShadow: authMode === "register" ? "var(--shadow-xs)" : "none",
                }}
              >
                Create Account
              </button>
            </div>
          )}

          {authMode === "forgot" && (
            <div style={{ marginBottom: 14 }}>
              <h2 className="hpi-heading" style={{ fontSize: "1.15rem" }}>Forgot Password</h2>
              <p style={{ margin: "4px 0 0", fontSize: "0.86rem", color: "var(--text-secondary)" }}>
                Enter your registered email to receive a reset code.
              </p>
            </div>
          )}

          {authMode === "reset" && (
            <div style={{ marginBottom: 14 }}>
              <h2 className="hpi-heading" style={{ fontSize: "1.15rem" }}>Reset Password</h2>
              <p style={{ margin: "4px 0 0", fontSize: "0.86rem", color: "var(--text-secondary)" }}>
                Enter your reset code and choose a new password.
              </p>
            </div>
          )}

          <form onSubmit={handleAuthSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {(authMode === "login" || authMode === "register") && (
              <Field id="auth-name" label="Full Name">
                <Input
                  id="auth-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ananya Rao"
                  required
                />
              </Field>
            )}

            <Field id="auth-email" label="Email ID">
              <Input
                id="auth-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                autoComplete="username"
                required
              />
            </Field>

            {authMode === "register" && (
              <Field id="auth-phone" label="Phone Number">
                <Input
                  id="auth-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  required
                />
              </Field>
            )}

            {(authMode === "login" || authMode === "register") && (
              <Field id="auth-password" label="Password">
                <Input
                  id="auth-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete={authMode === "login" ? "current-password" : "new-password"}
                  required
                />
              </Field>
            )}

            {authMode === "reset" && (
              <>
                <Field id="reset-code" label="Reset Code">
                  <Input
                    id="reset-code"
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    placeholder="Enter 6-character code"
                    required
                  />
                </Field>
                <Field id="new-password" label="New Password">
                  <Input
                    id="new-password"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                  />
                </Field>
              </>
            )}

            {authMode === "login" && (
              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: -6 }}>
                <button
                  type="button"
                  onClick={() => switchAuthMode("forgot")}
                  style={{
                    background: "none",
                    border: "none",
                    padding: 0,
                    color: "var(--primary-blue)",
                    fontSize: "0.84rem",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Forgot password?
                </button>
              </div>
            )}

            <Button type="submit" variant="primary" fullWidth loading={busy}>
              {authMode === "login"
                ? "Sign In to Workspace"
                : authMode === "register"
                  ? "Create Account"
                  : authMode === "forgot"
                    ? "Send Reset Code"
                    : "Update Password"}
            </Button>

            {(authMode === "forgot" || authMode === "reset") && (
              <Button variant="ghost" fullWidth onClick={() => switchAuthMode("login")}>
                Back to Sign In
              </Button>
            )}
          </form>

          {(authMode === "login" || authMode === "register") && GOOGLE_CLIENT_ID && (
            <>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  margin: "16px 0 12px",
                  color: "var(--text-secondary)",
                  fontSize: "0.78rem",
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                }}
              >
                <span style={{ flex: 1, height: 1, background: "var(--border-color)" }} />
                <span>or</span>
                <span style={{ flex: 1, height: 1, background: "var(--border-color)" }} />
              </div>

              <div ref={googleBtnHostRef} style={{ display: "flex", justifyContent: "center", width: "100%" }} />
            </>
          )}

          {import.meta.env.DEV && authMode === "login" && (
            <div
              style={{
                marginTop: 14,
                padding: "10px 12px",
                borderRadius: "var(--radius-sm)",
                background: "var(--page-bg)",
                border: "1px dashed var(--border-hover)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                fontSize: "0.8rem",
                color: "var(--text-secondary)",
              }}
            >
              <span>Local admin seed</span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setName("Admin");
                  setEmail("admin@example.com");
                  setPassword("Admin@123");
                }}
              >
                Fill Demo Admin
              </Button>
            </div>
          )}

          <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 8 }}>
            <AlertBanner tone="success" message={notice} onDismiss={() => setNotice("")} />
            <AlertBanner tone="error" message={error} onDismiss={() => setError("")} />
          </div>
        </div>
      </div>
    );
  }

  const currentTabLabel =
    [...USER_TABS, ...ADMIN_TABS].find((t) => t.id === activeTab)?.label || "Workspace";

  const userNavItems = USER_TABS.map((tab) => ({
    key: tab.id,
    label: tab.label,
    badge: tab.id === "history" ? history.length : undefined,
  }));

  const adminNavItems = isAdmin
    ? ADMIN_TABS.map((tab) => ({
        key: tab.id,
        label: tab.label,
        badge: tab.id === "diagnostics" && adminUsers.length > 0 ? adminUsers.length : undefined,
      }))
    : [];

  return (
    <AppShell
      userNavItems={userNavItems}
      adminNavItems={adminNavItems}
      activeKey={activeTab}
      onSelectNav={setActiveTab}
      userSummary={user}
      onLogout={handleLogout}
      header={({ onOpenNav }) => (
        <PageHeader
          title={currentTabLabel}
          subtitle={
            isAdmin
              ? "Admin Operations Console — RBAC-protected retraining, diagnostics, and user management."
              : "User Workspace — property valuations, history, benchmarks, and profile settings."
          }
          onOpenNav={onOpenNav}
          badge={<Badge tone={isAdmin ? "info" : "success"}>{isAdmin ? "Administrator" : "User"}</Badge>}
          actions={
            <Button
              variant="secondary"
              size="sm"
              loading={busy}
              onClick={() => hydrateWorkspace().catch((e) => setError(e.message))}
            >
              Refresh Data
            </Button>
          }
        />
      )}
      alerts={
        (notice || error) && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <AlertBanner tone="success" message={notice} onDismiss={() => setNotice("")} />
            <AlertBanner tone="error" message={error} onDismiss={() => setError("")} />
          </div>
        )
      }
    >
      {activeTab === "dashboard" && !isAdmin && (
        <UserDashboard
          user={user}
          history={history}
          latestPrediction={prediction}
          loading={busy}
          error={error}
          onNavigate={setActiveTab}
          onRetry={() => hydrateWorkspace().catch((e) => setError(e.message))}
        />
      )}

      {activeTab === "valuate" && (
        <>
          <div className="hpi-studio-hero">
            <div>
              <h2>Residential Valuation Studio</h2>
              <p>
                Estimate market values across four ML models, inspect side-by-side forecasts,
                and track local property intelligence in real time.
              </p>
            </div>
            <Button variant="secondary" onClick={() => handleCompareModels()} disabled={busy}>
              Quick Compare All 4
            </Button>
          </div>

          <div className="hpi-kpi-grid">
            <KpiCard label="Active Model" value={form.model.replace("_", " ")} meta="Selected estimator" />
            <KpiCard label="Saved Valuations" value={history.length} meta="Stored in account history" />
            <KpiCard label="Models Benchmarked" value={modelEntries.length || 4} meta="Linear, DT, RF, XGBoost" />
            <KpiCard label="Target Market" value={form.city || "—"} meta={form.locality || "Locality"} />
          </div>

          <ValuationForm
            form={form}
            initialForm={INITIAL_FORM}
            busy={busy}
            prediction={prediction}
            comparison={comparison}
            onChangeForm={setForm}
            onReset={(defaults) => {
              setForm(defaults);
              setPrediction(null);
              setComparison([]);
              setSubmittedInput(null);
              setResultsSaved(false);
            }}
            onPredict={handlePredict}
            onCompareAll={handleCompareModels}
          />

          <PredictionResultsPage
            prediction={prediction}
            comparison={comparison}
            submittedInput={submittedInput || form}
            metrics={metrics}
            features={features}
            busy={busy}
            error={error}
            savedConfirmed={resultsSaved}
            onSaveConfirm={async () => {
              setBusy(true);
              try {
                setHistory(await fetchHistory());
                setResultsSaved(true);
                setNotice("Prediction verified in your account history.");
              } catch (err) {
                setError(err.message || "Could not verify saved prediction.");
              } finally {
                setBusy(false);
              }
            }}
            onCompareAll={() => handleCompareModels(submittedInput || form)}
            onViewHistory={() => setActiveTab("history")}
            onPredictAnother={() => {
              setPrediction(null);
              setComparison([]);
              setSubmittedInput(null);
              setResultsSaved(false);
              setForm(INITIAL_FORM);
            }}
          />

          {similarProperties.length > 0 && (
            <Card title="Comparable Properties" subtitle="Closest matches from the active catalog.">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
                {similarProperties.map((prop, i) => (
                  <Card key={prop.id || i} interactive style={{ padding: 16 }}>
                    <strong>{prop.locality || prop.city || `Listing #${i + 1}`}</strong>
                    <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--primary-blue)", marginTop: 4 }}>
                      {formatINR(prop.price ?? prop.predicted_price)}
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6, fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                      {prop.city && <span>{prop.city}</span>}
                      {prop.area && <span>{prop.area} sq ft</span>}
                      {prop.bedrooms && <span>{prop.bedrooms} BHK</span>}
                    </div>
                  </Card>
                ))}
              </div>
            </Card>
          )}
        </>
      )}

      {activeTab === "history" && (
        <>
          <div className="hpi-charts-grid">
            <DonutChart
              title="Valuations by Model"
              subtitle="Distribution of your saved predictions"
              centerLabel="Runs"
              data={["xgboost", "random_forest", "decision_tree", "linear_regression"].map((m) => ({
                label: m.replace("_", " "),
                value: history.filter((h) => h.model_used === m).length,
              }))}
            />
            <VerticalBarChart
              title="Recent Estimated Prices"
              subtitle="Latest saved valuations"
              data={history.slice(0, 6).map((h, i) => ({
                key: h.id || i,
                label: h.input?.locality || `#${i + 1}`,
                value: Number(h.predicted_price || 0),
              }))}
              formatValue={(v) => `₹${(v / 100000).toFixed(1)}L`}
            />
          </div>

          {history.length >= 2 && (
            <Card
              title="Compare Saved Properties"
              subtitle="Side-by-side price and feature comparison between two historical valuations."
            >
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12, marginBottom: 16 }}>
                <Field id="compare-a" label="Property A">
                  <Select id="compare-a" value={compareIdA} onChange={(e) => setCompareIdA(e.target.value)}>
                    {history.map((item, idx) => {
                      const val = String(item.id ?? idx);
                      return (
                        <option key={val} value={val}>
                          {item.input?.locality || item.input?.city || `Record #${idx + 1}`} — {formatINR(item.predicted_price)}
                        </option>
                      );
                    })}
                  </Select>
                </Field>
                <Field id="compare-b" label="Property B">
                  <Select id="compare-b" value={compareIdB} onChange={(e) => setCompareIdB(e.target.value)}>
                    {history.map((item, idx) => {
                      const val = String(item.id ?? idx);
                      return (
                        <option key={val} value={val}>
                          {item.input?.locality || item.input?.city || `Record #${idx + 1}`} — {formatINR(item.predicted_price)}
                        </option>
                      );
                    })}
                  </Select>
                </Field>
              </div>

              {recordA && recordB && (
                <DataTable
                  rows={[
                    {
                      metric: "Estimated Price",
                      a: formatINR(recordA.predicted_price),
                      b: formatINR(recordB.predicted_price),
                      diff: formatSignedINR(Number(recordB.predicted_price || 0) - Number(recordA.predicted_price || 0)),
                    },
                    {
                      metric: "Location",
                      a: `${recordA.input?.city || "—"} — ${recordA.input?.locality || "—"}`,
                      b: `${recordB.input?.city || "—"} — ${recordB.input?.locality || "—"}`,
                      diff: "—",
                    },
                    {
                      metric: "Area (sq ft)",
                      a: recordA.input?.area ?? "—",
                      b: recordB.input?.area ?? "—",
                      diff:
                        recordA.input?.area != null && recordB.input?.area != null
                          ? `${Number(recordB.input.area) - Number(recordA.input.area)} sq ft`
                          : "—",
                    },
                    {
                      metric: "Model Used",
                      a: recordA.model_used || "—",
                      b: recordB.model_used || "—",
                      diff: "—",
                    },
                  ]}
                  getRowKey={(r) => r.metric}
                  columns={[
                    { key: "metric", label: "Attribute", render: (r) => <strong>{r.metric}</strong> },
                    { key: "a", label: "Property A" },
                    { key: "b", label: "Property B" },
                    { key: "diff", label: "B − A Delta" },
                  ]}
                />
              )}
            </Card>
          )}

          <Card
            title="Saved Valuations"
            subtitle={`Showing ${filteredHistory.length} of ${history.length} records`}
            actions={
              <>
                <Input
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="Search city or locality…"
                  style={{ width: 210 }}
                />
                <Select value={historyModelFilter} onChange={(e) => setHistoryModelFilter(e.target.value)} style={{ width: 170 }}>
                  <option value="all">All Models</option>
                  <option value="xgboost">XGBoost</option>
                  <option value="random_forest">Random Forest</option>
                  <option value="decision_tree">Decision Tree</option>
                  <option value="linear_regression">Linear Regression</option>
                </Select>
                <Button variant="success" size="sm" disabled={!filteredHistory.length} onClick={() => downloadHistoryCsv(filteredHistory)}>
                  Export CSV
                </Button>
              </>
            }
          >
            <DataTable
              emptyMessage="No matching predictions found."
              rows={filteredHistory}
              columns={[
                { key: "model_used", label: "Model", render: (item) => <Badge tone="info">{item.model_used}</Badge> },
                { key: "location", label: "Location", render: (item) => `${item.input?.city || "—"} — ${item.input?.locality || "—"}` },
                { key: "area", label: "Area", render: (item) => (item.input?.area ? `${item.input.area} sq ft` : "—") },
                { key: "predicted_price", label: "Estimated Value", render: (item) => <strong>{formatINR(item.predicted_price)}</strong> },
              ]}
            />
          </Card>
        </>
      )}

      {activeTab === "insights" && (
        <>
          <Card title="Model Benchmarks" subtitle="Validation metrics across persisted estimators.">
            <DataTable
              emptyMessage="No metrics available."
              rows={benchmarkRows}
              getRowKey={(row) => row.model}
              columns={[
                { key: "model", label: "Model", render: (r) => <strong>{r.model}</strong> },
                { key: "r2", label: "R²", render: (r) => Number(r.r2 ?? 0).toFixed(4) },
                { key: "mae", label: "MAE", render: (r) => formatINR(r.mae) },
                { key: "rmse", label: "RMSE", render: (r) => formatINR(r.rmse) },
              ]}
            />
          </Card>

          <Card title="Feature Importance" subtitle="Relative impact of inputs on valuation.">
            {features.length ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {features.map((feat) => {
                  const pct = Math.min(100, Math.round((Math.abs(feat.score) / maxFeatureScore) * 100));
                  return (
                    <div key={feat.name} style={{ display: "grid", gridTemplateColumns: "170px minmax(0, 1fr) 72px", gap: 12, alignItems: "center" }}>
                      <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{feat.name}</span>
                      <div style={{ height: 10, borderRadius: "var(--radius-pill)", background: "var(--page-bg)", border: "1px solid var(--border-color)", overflow: "hidden" }}>
                        <div style={{ width: `${pct}%`, height: "100%", borderRadius: "var(--radius-pill)", background: "linear-gradient(90deg, var(--primary-blue), #3b82f6)" }} />
                      </div>
                      <span style={{ textAlign: "right", fontFamily: "var(--font-mono)", color: "var(--text-secondary)" }}>
                        {feat.score.toFixed(3)}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p style={{ color: "var(--text-secondary)", margin: 0 }}>
                No feature-importance payload returned yet (ensure <code>GET /analysis/features</code> is enabled).
              </p>
            )}
          </Card>
        </>
      )}

      {activeTab === "similar" && (
        <Card title="Similar Properties" subtitle="Comparable listings returned from your latest valuation.">
          {similarProperties.length > 0 ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
              {similarProperties.map((prop, i) => (
                <Card key={prop.id || i} interactive style={{ padding: 16 }}>
                  <strong>{prop.locality || prop.city || `Listing #${i + 1}`}</strong>
                  <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--primary-blue)", marginTop: 4 }}>
                    {formatINR(prop.price ?? prop.predicted_price)}
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6, fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                    {prop.city && <span>{prop.city}</span>}
                    {prop.area && <span>{prop.area} sq ft</span>}
                    {prop.bedrooms && <span>{prop.bedrooms} BHK</span>}
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
              <p style={{ margin: 0, color: "var(--text-secondary)" }}>
                No comparable properties available yet. Run a valuation to populate matches.
              </p>
              <Button variant="primary" size="sm" onClick={() => setActiveTab("valuate")}>
                Predict House Price
              </Button>
            </div>
          )}
        </Card>
      )}

      {activeTab === "profile" && (
        <div className="hpi-charts-grid">
          <Card title="Profile Details" subtitle="Update your display name.">
            <form onSubmit={handleProfileSave} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <Field id="profile-email" label="Email ID">
                <Input id="profile-email" value={user.email || ""} disabled />
              </Field>
              <Field id="profile-role" label="Role">
                <div>
                  <Badge tone={isAdmin ? "info" : "success"}>{isAdmin ? "Administrator" : "User"}</Badge>
                </div>
              </Field>
              <Field id="profile-name" label="Full Name">
                <Input
                  id="profile-name"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  required
                />
              </Field>
              <Button type="submit" variant="primary" loading={busy}>
                Save Profile Changes
              </Button>
            </form>
          </Card>

          <Card title="Change Password" subtitle="Rotate your account password securely.">
            <form onSubmit={handleChangePassword} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <Field id="current-password" label="Current Password">
                <Input
                  id="current-password"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              </Field>
              <Field id="next-password" label="New Password">
                <Input
                  id="next-password"
                  type="password"
                  value={nextPassword}
                  onChange={(e) => setNextPassword(e.target.value)}
                  minLength={6}
                  required
                />
              </Field>
              <Field id="confirm-password" label="Confirm New Password">
                <Input
                  id="confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={6}
                  required
                />
              </Field>
              <Button type="submit" variant="secondary" loading={busy}>
                Update Password
              </Button>
            </form>
          </Card>
        </div>
      )}

      {activeTab === "feedback" && (
        <div style={{ display: "grid", gap: 20 }}>
          <Card
            title="User Feedback"
            subtitle="Share accuracy notes or feature requests — saved to your account."
          >
            <form
              onSubmit={handleFeedbackSubmit}
              style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 640 }}
            >
              <Field id="feedback-rating" label="Valuation Accuracy Rating (1–5)">
                <Select
                  id="feedback-rating"
                  value={feedbackRating}
                  onChange={(e) => setFeedbackRating(e.target.value)}
                  style={{ maxWidth: 200 }}
                >
                  <option value="5">5 — Very accurate</option>
                  <option value="4">4 — Mostly accurate</option>
                  <option value="3">3 — Fair</option>
                  <option value="2">2 — Off mark</option>
                  <option value="1">1 — Inaccurate</option>
                </Select>
              </Field>
              <Field id="feedback-notes" label="Your Feedback">
                <textarea
                  id="feedback-notes"
                  rows={4}
                  value={feedbackText}
                  onChange={(e) => {
                    setFeedbackText(e.target.value);
                    setFeedbackSubmitted(false);
                  }}
                  placeholder="Tell us how the valuation matched your locality…"
                  required
                  style={{
                    width: "100%",
                    padding: 12,
                    borderRadius: "var(--radius-sm)",
                    border: "1px solid var(--border-color)",
                    fontFamily: "inherit",
                  }}
                />
              </Field>
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <Button type="submit" variant="primary" loading={busy} disabled={!feedbackText.trim()}>
                  Submit Feedback
                </Button>
                {feedbackSubmitted && <Badge tone="success">Saved to database</Badge>}
              </div>
            </form>
          </Card>

          <Card title="My Submitted Feedback" subtitle="Persisted history from /feedback/mine.">
            <DataTable
              emptyMessage="No feedback submitted yet."
              rows={feedbackItems}
              getRowKey={(item) => item.id}
              columns={[
                {
                  key: "rating",
                  label: "Rating",
                  render: (item) => (item.rating ? <Badge tone="info">{item.rating} / 5</Badge> : "—"),
                },
                { key: "message", label: "Message" },
                {
                  key: "created_at",
                  label: "Submitted",
                  render: (item) => (item.created_at ? new Date(item.created_at).toLocaleString() : "—"),
                },
              ]}
            />
          </Card>
        </div>
      )}

      {activeTab === "retrain" && isAdmin && (
        <div style={{ display: "grid", gap: 20 }}>
          <Card title="Dataset Upload & Retraining" subtitle="Rebuilds all 4 .joblib artifacts and refreshes metrics.json.">
            <form onSubmit={handleCsvRetrain} style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
              <Input type="file" accept=".csv" onChange={(e) => setCsvFile(e.target.files?.[0] || null)} style={{ maxWidth: 340 }} />
              <Button type="submit" variant="primary" disabled={!csvFile} loading={busy}>Upload & Retrain</Button>
            </form>
          </Card>

          <Card title="Upload History" subtitle="Recent CSV retraining runs logged by the backend.">
            <DataTable
              emptyMessage="No upload logs returned yet (ensure GET /admin/uploads is enabled)."
              rows={uploads}
              columns={[
                { key: "filename", label: "Filename", render: (u) => u.filename || u.file_name || "dataset.csv" },
                { key: "rows", label: "Rows", render: (u) => u.rows ?? u.row_count ?? u.rows_used ?? "—" },
                { key: "uploaded_by", label: "Uploaded By", render: (u) => u.uploaded_by || u.user_email || "admin" },
                { key: "created_at", label: "Date", render: (u) => (u.created_at ? new Date(u.created_at).toLocaleString() : "—") },
              ]}
            />
          </Card>
        </div>
      )}

      {activeTab === "diagnostics" && isAdmin && (
        <div style={{ display: "grid", gap: 20 }}>
          <Card title="Error Analysis Dashboard" subtitle="Under- vs. over-prediction counts across all models.">
            <div className="hpi-kpi-grid" style={{ marginBottom: 18 }}>
              <KpiCard label="Active Models" value={errorRows.length} meta="Loaded from artifacts" />
              <KpiCard label="Under-Predicted" value={errorTotals.under} meta="Actual > Predicted" />
              <KpiCard label="Over-Predicted" value={errorTotals.over} meta="Predicted > Actual" />
              <KpiCard label="Registered Users" value={adminUsers.length} meta="RBAC accounts" />
            </div>

            <div className="hpi-charts-grid" style={{ marginBottom: 18 }}>
              <DonutChart
                title="Prediction Error Split"
                subtitle="Under-predicted vs. over-predicted samples"
                centerLabel="Errors"
                data={[
                  { label: "Under-Predicted", value: errorTotals.under, color: "#f59e0b" },
                  { label: "Over-Predicted", value: errorTotals.over, color: "#2563eb" },
                ]}
              />
              <VerticalBarChart
                title="Model R² Comparison"
                subtitle="Higher bars indicate stronger fit"
                data={errorRows.map((r) => ({
                  key: r.model,
                  label: r.model.replace("_", " "),
                  value: Math.max(0, Number(r.r2 ?? 0)),
                }))}
                formatValue={(v) => v.toFixed(2)}
              />
            </div>

            <DataTable
              emptyMessage="No error-analysis metrics available yet."
              rows={errorRows}
              getRowKey={(row) => row.model}
              columns={[
                { key: "model", label: "Model", render: (r) => <strong>{r.model}</strong> },
                { key: "r2", label: "R²", render: (r) => (r.r2 != null ? Number(r.r2).toFixed(4) : "—") },
                { key: "mae", label: "MAE", render: (r) => (r.mae != null ? formatINR(r.mae) : "—") },
                { key: "rmse", label: "RMSE", render: (r) => (r.rmse != null ? formatINR(r.rmse) : "—") },
                { key: "under", label: "Under-Pred", render: (r) => <Badge tone="warning">{r.under}</Badge> },
                { key: "over", label: "Over-Pred", render: (r) => <Badge tone="info">{r.over}</Badge> },
              ]}
            />
          </Card>

          <Card
            title="User Management (RBAC)"
            subtitle={`Showing ${filteredUsers.length} of ${adminUsers.length} accounts`}
            actions={
              <Input
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Search name, email, or role…"
                style={{ width: 240 }}
              />
            }
          >
            <DataTable
              emptyMessage="No users found."
              rows={filteredUsers}
              getRowKey={(u) => u.id || u.email}
              columns={[
                { key: "name", label: "Name", render: (u) => <strong>{u.name || "—"}</strong> },
                { key: "email", label: "Email" },
                { key: "phone", label: "Phone", render: (u) => u.phone || "—" },
                {
                  key: "role",
                  label: "Role",
                  render: (u) => <Badge tone={u.role === "admin" ? "info" : "success"}>{u.role || "user"}</Badge>,
                },
                {
                  key: "status",
                  label: "Status",
                  render: (u) => {
                    const active = u.is_active ?? true;
                    return <Badge tone={active ? "success" : "warning"}>{active ? "Active" : "Deactivated"}</Badge>;
                  },
                },
                {
                  key: "actions",
                  label: "Action",
                  render: (u) => {
                    const active = u.is_active ?? true;
                    const isSelf = u.id === user.id;
                    return (
                      <Button
                        size="sm"
                        variant={active ? "danger" : "success"}
                        disabled={isSelf || statusBusyId === u.id}
                        loading={statusBusyId === u.id}
                        onClick={() => handleToggleUserStatus(u)}
                      >
                        {active ? "Deactivate" : "Activate"}
                      </Button>
                    );
                  },
                },
              ]}
            />
          </Card>
        </div>
      )}
    </AppShell>
  );
}