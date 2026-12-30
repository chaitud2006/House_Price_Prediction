import { useEffect, useMemo, useRef, useState } from "react";
import UserDashboard from "./components/ui/UserDashboard";
import { DonutChart, VerticalBarChart } from "./components/ui/Charts";
import ValuationForm from "./components/ui/ValuationForm";
import PredictionResultsPage from "./components/ui/PredictionResultsPage";
import {
  changePassword,
  clearToken,
  compareAllModels,
  disableTwoFactor,
  enableTwoFactor,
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
  setupTwoFactor,
  submitFeedback,
  updateAdminUserStatus,
  updateProfile,
  uploadDatasetCsv,
  verifyTwoFactorLogin,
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

  // Auth modes: "login" | "register" | "forgot" | "reset" | "2fa"
  const [authMode, setAuthMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [twoFaChallengeToken, setTwoFaChallengeToken] = useState("");
  const [twoFaCode, setTwoFaCode] = useState("");
  const [twoFaSetupData, setTwoFaSetupData] = useState(null);
  const [twoFaEnableCode, setTwoFaEnableCode] = useState("");
  const [twoFaDisablePassword, setTwoFaDisablePassword] = useState("");
  const [twoFaDisableCode, setTwoFaDisableCode] = useState("");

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
            const authRes = await loginWithGoogle(response.credential);
            if (authRes?.requires_2fa && authRes?.challenge_token) {
              setTwoFaChallengeToken(authRes.challenge_token);
              setTwoFaCode("");
              setAuthMode("2fa");
              setNotice("Two-factor authentication required. Enter your 6-digit authenticator code.");
              return;
            }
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
    if (nextMode !== "2fa") {
      setTwoFaChallengeToken("");
      setTwoFaCode("");
    }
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
          const authRes = await loginUser({ name: cleanName, email: cleanEmail, password });
          if (authRes?.requires_2fa && authRes?.challenge_token) {
            setTwoFaChallengeToken(authRes.challenge_token);
            setTwoFaCode("");
            setAuthMode("2fa");
            setNotice("Two-factor authentication required. Enter your 6-digit authenticator code.");
            return;
          }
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

      if (authMode === "2fa") {
        await verifyTwoFactorLogin({
          challenge_token: twoFaChallengeToken,
          code: twoFaCode.trim(),
        });
        setTwoFaChallengeToken("");
        setTwoFaCode("");
        setPassword("");
        setAuthMode("login");
        const meData = await hydrateWorkspace();
        setActiveTab(meData.role === "admin" ? "diagnostics" : "dashboard");
        setNotice(`Welcome back, ${meData.name}.`);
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
    setTwoFaChallengeToken("");
    setTwoFaCode("");
    setTwoFaSetupData(null);
    setTwoFaEnableCode("");
    setTwoFaDisablePassword("");
    setTwoFaDisableCode("");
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

  async function handleSetup2FA() {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const data = await setupTwoFactor();
      setTwoFaSetupData(data);
      setTwoFaEnableCode("");
      setNotice("Authenticator secret generated. Copy it into your app and enter a 6-digit code.");
    } catch (err) {
      setError(err.message || "Failed to initialize 2FA.");
    } finally {
      setBusy(false);
    }
  }

  async function handleEnable2FA(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const res = await enableTwoFactor(twoFaEnableCode.trim());
      setTwoFaSetupData(null);
      setTwoFaEnableCode("");
      await hydrateWorkspace();
      setNotice(res.message || "Two-factor authentication enabled.");
    } catch (err) {
      setError(err.message || "Failed to enable 2FA.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDisable2FA(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const res = await disableTwoFactor({
        password: twoFaDisablePassword,
        code: twoFaDisableCode.trim(),
      });
      setTwoFaDisablePassword("");
      setTwoFaDisableCode("");
      setTwoFaSetupData(null);
      await hydrateWorkspace();
      setNotice(res.message || "Two-factor authentication disabled.");
    } catch (err) {
      setError(err.message || "Failed to disable 2FA.");
    } finally {
      setBusy(false);
    }
  }

  // Keep your remaining prediction, admin, feedback, and render sections unchanged,
  // ensuring the auth form hides email/password on authMode === "2fa" and the
  // My Profile tab renders the 2FA setup/enable/disable Card.
  return (
    <AppShell
      user={user}
      booting={booting}
      tabs={isAdmin ? ADMIN_TABS : USER_TABS}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      onLogout={handleLogout}
      notice={notice}
      error={error}
      onClearNotice={() => setNotice("")}
      onClearError={() => setError("")}
      authCardProps={{
        authMode,
        switchAuthMode,
        handleAuthSubmit,
        busy,
        name,
        setName,
        email,
        setEmail,
        phone,
        setPhone,
        password,
        setPassword,
        resetCode,
        setResetCode,
        newPassword,
        setNewPassword,
        twoFaCode,
        setTwoFaCode,
        googleClientId: GOOGLE_CLIENT_ID,
        googleBtnHostRef,
      }}
      profileCardProps={{
        user,
        profileName,
        setProfileName,
        handleProfileSave,
        currentPassword,
        setCurrentPassword,
        nextPassword,
        setNextPassword,
        confirmPassword,
        setConfirmPassword,
        handleChangePassword,
        twoFaSetupData,
        twoFaEnableCode,
        setTwoFaEnableCode,
        twoFaDisablePassword,
        setTwoFaDisablePassword,
        twoFaDisableCode,
        setTwoFaDisableCode,
        handleSetup2FA,
        handleEnable2FA,
        handleDisable2FA,
        busy,
      }}
      workspace={{
        form,
        setForm,
        buildPayload,
        submittedInput,
        setSubmittedInput,
        prediction,
        setPrediction,
        comparison,
        setComparison,
        resultsSaved,
        setResultsSaved,
        history,
        setHistory,
        metrics,
        features,
        csvFile,
        setCsvFile,
        compareIdA,
        setCompareIdA,
        compareIdB,
        setCompareIdB,
        errorAnalysis,
        adminUsers,
        uploads,
        userQuery,
        setUserQuery,
        statusBusyId,
        setStatusBusyId,
        historyQuery,
        setHistoryQuery,
        historyModelFilter,
        setHistoryModelFilter,
        feedbackText,
        setFeedbackText,
        feedbackRating,
        setFeedbackRating,
        feedbackItems,
        setFeedbackItems,
        feedbackSubmitted,
        setFeedbackSubmitted,
        formatINR,
        formatSignedINR,
        normalizeErrorRows,
        downloadHistoryCsv,
        compareAllModels,
        predictPrice,
        fetchHistory,
        uploadDatasetCsv,
        hydrateAdminData,
        fetchAdminUsers,
        updateAdminUserStatus,
        submitFeedback,
      }}
    />
  );
}