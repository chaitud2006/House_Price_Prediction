import { useMemo } from "react";
import { Badge, Button, Card, DataTable } from ".";
import ModelComparisonSection from "./ModelComparisonSection";

const MODEL_ORDER = [
  { key: "linear_regression", label: "Linear Regression" },
  { key: "decision_tree", label: "Decision Tree" },
  { key: "random_forest", label: "Random Forest" },
  { key: "xgboost", label: "XGBoost" },
];

function formatINR(value) {
  const num = Number(value);
  if (value == null || value === "" || Number.isNaN(num)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(num);
}

function formatDateTime(raw) {
  if (!raw) return new Date().toLocaleString("en-IN");
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export default function PredictionResultsPage({
  prediction = null,
  comparison = [],
  submittedInput = null,
  metrics = null,
  features = [],
  busy = false,
  error = "",
  savedConfirmed = false,
  onSaveConfirm,
  onCompareAll,
  onViewHistory,
  onPredictAnother,
}) {
  const activeModelKey = prediction?.model_used || submittedInput?.model || "xgboost";
  const activeModelLabel =
    MODEL_ORDER.find((m) => m.key === activeModelKey)?.label ||
    String(activeModelKey).replace(/_/g, " ");

  const locationText = useMemo(() => {
    const parts = [submittedInput?.locality, submittedInput?.city].filter(Boolean);
    if (submittedInput?.postal_code) {
      parts.push(`PIN ${submittedInput.postal_code}`);
    }
    return parts.join(" • ") || "—";
  }, [submittedInput]);

  const performanceRows = useMemo(() => {
    const modelsObj = metrics?.models || {};
    return MODEL_ORDER.map((m) => {
      const stats = modelsObj[m.key];
      return {
        model: m.key,
        label: m.label,
        r2: stats?.r2 != null ? Number(stats.r2).toFixed(4) : "—",
        mae: stats?.mae != null ? formatINR(stats.mae) : "—",
        rmse: stats?.rmse != null ? formatINR(stats.rmse) : "—",
      };
    });
  }, [metrics]);

  const topFeatures = useMemo(() => {
    if (!Array.isArray(features) || features.length === 0) return [];
    return features.slice(0, 8);
  }, [features]);

  const maxFeatureScore = useMemo(() => {
    if (!topFeatures.length) return 1;
    return Math.max(...topFeatures.map((f) => Math.abs(Number(f.score || 0))), 0.0001);
  }, [topFeatures]);

  function handleDownloadPdf() {
    if (!prediction) return;
    const reportWin = window.open("", "_blank", "width=900,height=700");
    if (!reportWin) return;

    reportWin.document.write(`<!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>House Price Intelligence — Valuation Report</title>
          <style>
            body { font-family: Inter, Arial, sans-serif; color: #0f172a; padding: 28px; }
            h1 { color: #1e3a8a; margin: 0 0 6px; font-size: 22px; }
            .price { font-size: 32px; font-weight: 700; color: #2563eb; margin: 12px 0; }
            .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin: 14px 0 20px; }
            .item { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; }
            .label { font-size: 12px; color: #64748b; }
            .val { font-weight: 600; margin-top: 2px; }
          </style>
        </head>
        <body>
          <h1>House Price Intelligence — Valuation Report</h1>
          <div style="color:#64748b;font-size:13px;">Generated: ${escapeHtml(
            formatDateTime(prediction.created_at || prediction.timestamp)
          )}</div>
          <div class="price">${escapeHtml(formatINR(prediction.predicted_price))}</div>
          <div>Selected Model: <strong>${escapeHtml(activeModelLabel)}</strong></div>
          <div class="grid">
            <div class="item"><div class="label">Location</div><div class="val">${escapeHtml(locationText)}</div></div>
            <div class="item"><div class="label">Area</div><div class="val">${escapeHtml(
              submittedInput?.area ? `${submittedInput.area} sq ft` : "—"
            )}</div></div>
            <div class="item"><div class="label">Bedrooms / Bathrooms</div><div class="val">${escapeHtml(
              `${submittedInput?.bedrooms ?? "—"} BHK / ${submittedInput?.bathrooms ?? "—"} Bath`
            )}</div></div>
            <div class="item"><div class="label">Property Type & Furnishing</div><div class="val">${escapeHtml(
              `${submittedInput?.property_type || "—"} • ${submittedInput?.furnishing || "—"}`
            )}</div></div>
          </div>
          <p style="font-size:12px;color:#64748b;">Note: Model evaluation metrics (R², MAE, RMSE) measure historical dataset fit and are distinct from this individual property estimate.</p>
        </body>
      </html>`);
    reportWin.document.close();
    reportWin.focus();
    reportWin.print();
  }

  if (!prediction && (!Array.isArray(comparison) || comparison.length === 0)) {
    return null;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {prediction && (
        <Card
          title="Prediction Results"
          subtitle="Individual property estimate saved to your account history."
          actions={
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <Badge tone="info">{activeModelLabel}</Badge>
              <Badge tone="success">{savedConfirmed ? "Confirmed in History" : "Saved to History"}</Badge>
            </div>
          }
        >
          <div
            style={{
              padding: "22px 24px",
              borderRadius: "var(--radius-md)",
              background: "linear-gradient(135deg, #eff6ff 0%, #f8fafc 100%)",
              border: "1px solid #bfdbfe",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 16,
              marginBottom: 18,
            }}
          >
            <div>
              <div style={{ fontSize: "0.82rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "#1e3a8a" }}>
                Estimated House Price
              </div>
              <div
                style={{
                  fontFamily: "var(--font-heading)",
                  fontSize: "clamp(1.9rem, 3.6vw, 2.6rem)",
                  fontWeight: 700,
                  color: "#1d4ed8",
                  lineHeight: 1.15,
                  marginTop: 4,
                }}
              >
                {formatINR(prediction.predicted_price)}
              </div>
            </div>
            <div style={{ textAlign: "right", fontSize: "0.85rem", color: "var(--text-secondary)" }}>
              <div>Selected ML Model: <strong>{activeModelLabel}</strong></div>
              <div style={{ marginTop: 4 }}>
                Predicted on: <strong>{formatDateTime(prediction.created_at || prediction.timestamp)}</strong>
              </div>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
              gap: 12,
              marginBottom: 18,
            }}
          >
            <div style={{ padding: 12, borderRadius: "var(--radius-sm)", border: "1px solid var(--border-color)", background: "var(--page-bg)" }}>
              <div style={{ fontSize: "0.76rem", color: "var(--text-secondary)" }}>Location</div>
              <strong style={{ fontSize: "0.94rem" }}>{locationText}</strong>
            </div>
            <div style={{ padding: 12, borderRadius: "var(--radius-sm)", border: "1px solid var(--border-color)", background: "var(--page-bg)" }}>
              <div style={{ fontSize: "0.76rem", color: "var(--text-secondary)" }}>Property Area</div>
              <strong style={{ fontSize: "0.94rem" }}>
                {submittedInput?.area ? `${submittedInput.area} sq ft` : "—"}
              </strong>
            </div>
            <div style={{ padding: 12, borderRadius: "var(--radius-sm)", border: "1px solid var(--border-color)", background: "var(--page-bg)" }}>
              <div style={{ fontSize: "0.76rem", color: "var(--text-secondary)" }}>Bedrooms & Bathrooms</div>
              <strong style={{ fontSize: "0.94rem" }}>
                {submittedInput?.bedrooms ?? "—"} BHK / {submittedInput?.bathrooms ?? "—"} Bath
              </strong>
            </div>
            <div style={{ padding: 12, borderRadius: "var(--radius-sm)", border: "1px solid var(--border-color)", background: "var(--page-bg)" }}>
              <div style={{ fontSize: "0.76rem", color: "var(--text-secondary)" }}>Property Type</div>
              <strong style={{ fontSize: "0.94rem" }}>{submittedInput?.property_type || "—"}</strong>
            </div>
            <div style={{ padding: 12, borderRadius: "var(--radius-sm)", border: "1px solid var(--border-color)", background: "var(--page-bg)" }}>
              <div style={{ fontSize: "0.76rem", color: "var(--text-secondary)" }}>Furnishing Status</div>
              <strong style={{ fontSize: "0.94rem" }}>{submittedInput?.furnishing || "—"}</strong>
            </div>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            <Button variant="primary" disabled={busy} onClick={onSaveConfirm}>
              {savedConfirmed ? "Saved & Verified" : "Save Prediction"}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={handleDownloadPdf}>
              Download PDF Report
            </Button>
            <Button variant="secondary" loading={busy} onClick={onCompareAll}>
              Compare All Models
            </Button>
            <Button variant="ghost" onClick={onViewHistory}>
              View Prediction History
            </Button>
            <Button variant="ghost" onClick={onPredictAnother}>
              Predict Another Property
            </Button>
          </div>
        </Card>
      )}

      <ModelComparisonSection
        comparison={comparison}
        selectedModel={activeModelKey}
        metrics={metrics}
        submittedInput={submittedInput}
        loading={busy}
        error={error}
        savedConfirmed={savedConfirmed}
        onSaveComparison={onSaveConfirm}
        onPredictAnother={onPredictAnother}
      />

      <Card
        title="Model Performance Information"
        subtitle="Dataset evaluation metrics (R², MAE, RMSE) from /models/metrics. These measure historical model accuracy—not a confidence score for this house."
      >
        <DataTable
          emptyMessage="No persisted model metrics available."
          rows={performanceRows}
          getRowKey={(r) => r.model}
          columns={[
            { key: "label", label: "Model", render: (r) => <strong>{r.label}</strong> },
            { key: "r2", label: "R² Score" },
            { key: "mae", label: "MAE" },
            { key: "rmse", label: "RMSE" },
          ]}
        />
      </Card>

      <Card
        title="Feature Influence"
        subtitle="Global feature importance returned by the backend analysis endpoint."
      >
        {topFeatures.length > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {topFeatures.map((feat) => {
              const score = Number(feat.score || 0);
              const pct = Math.min(100, Math.round((Math.abs(score) / maxFeatureScore) * 100));
              return (
                <div
                  key={feat.name}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "170px minmax(0, 1fr) 76px",
                    gap: 12,
                    alignItems: "center",
                  }}
                >
                  <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{feat.name}</span>
                  <div
                    style={{
                      height: 10,
                      borderRadius: "var(--radius-pill)",
                      background: "var(--page-bg)",
                      border: "1px solid var(--border-color)",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${pct}%`,
                        height: "100%",
                        borderRadius: "var(--radius-pill)",
                        background: "linear-gradient(90deg, #1e3a8a, #2563eb)",
                      }}
                    />
                  </div>
                  <span style={{ textAlign: "right", fontFamily: "var(--font-mono)", color: "var(--text-secondary)" }}>
                    {score.toFixed(3)}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p style={{ margin: 0, color: "var(--text-secondary)" }}>
            Feature importance is not available for the current model/endpoint response.
          </p>
        )}
      </Card>
    </div>
  );
}