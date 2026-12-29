import { useMemo } from "react";
import { AlertBanner, Badge, Button, Card, DataTable, KpiCard } from ".";
import { VerticalBarChart } from "./Charts";

const MODEL_META = [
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

function formatSignedINR(value) {
  const num = Number(value);
  if (value == null || Number.isNaN(num)) return "—";
  const sign = num > 0 ? "+" : num < 0 ? "-" : "";
  return `${sign}${formatINR(Math.abs(num))}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export default function ModelComparisonSection({
  comparison = [],
  selectedModel = "xgboost",
  metrics = null,
  submittedInput = null,
  loading = false,
  error = "",
  savedConfirmed = false,
  onSaveComparison,
  onPredictAnother,
}) {
  const normalizedRows = useMemo(() => {
    if (!Array.isArray(comparison) || comparison.length === 0) return [];
    const map = new Map(comparison.map((row) => [row.model, row]));
    const ordered = MODEL_META.map(
      (m) => map.get(m.key) || { model: m.key, ok: false, error: "Not returned by API" }
    );
    const extra = comparison.filter((row) => !MODEL_META.some((m) => m.key === row.model));
    return [...ordered, ...extra];
  }, [comparison]);

  const validPredictions = useMemo(
    () =>
      normalizedRows
        .filter((r) => r.ok && r.predicted_price != null && !Number.isNaN(Number(r.predicted_price)))
        .map((r) => ({ model: r.model, price: Number(r.predicted_price) })),
    [normalizedRows]
  );

  const priceStats = useMemo(() => {
    if (validPredictions.length === 0) return null;
    let minItem = validPredictions[0];
    let maxItem = validPredictions[0];
    let sum = 0;

    for (const item of validPredictions) {
      if (item.price < minItem.price) minItem = item;
      if (item.price > maxItem.price) maxItem = item;
      sum += item.price;
    }

    const mean = sum / validPredictions.length;
    const spread = maxItem.price - minItem.price;
    const spreadPct = mean !== 0 ? (spread / mean) * 100 : null;

    return {
      minItem,
      maxItem,
      mean,
      spread,
      spreadPct,
      count: validPredictions.length,
    };
  }, [validPredictions]);

  const baselinePrice = useMemo(() => {
    const selectedRow = normalizedRows.find((r) => r.model === selectedModel && r.ok);
    if (selectedRow && selectedRow.predicted_price != null && !Number.isNaN(Number(selectedRow.predicted_price))) {
      return Number(selectedRow.predicted_price);
    }
    return priceStats?.mean ?? null;
  }, [normalizedRows, selectedModel, priceStats]);

  const tableRows = useMemo(
    () =>
      normalizedRows.map((row) => {
        const label =
          MODEL_META.find((m) => m.key === row.model)?.label || row.model.replace(/_/g, " ");
        const isSelected = row.model === selectedModel;
        const ok = Boolean(row.ok && row.predicted_price != null && !Number.isNaN(Number(row.predicted_price)));
        const price = ok ? Number(row.predicted_price) : null;

        let diffFromBaseline = null;
        let pctDiffFromBaseline = null;
        if (ok && baselinePrice != null) {
          diffFromBaseline = price - baselinePrice;
          pctDiffFromBaseline = baselinePrice !== 0 ? (diffFromBaseline / baselinePrice) * 100 : null;
        }

        const isLowest = ok && priceStats && row.model === priceStats.minItem.model;
        const isHighest = ok && priceStats && row.model === priceStats.maxItem.model;

        return {
          model: row.model,
          label,
          isSelected,
          ok,
          price,
          error: row.error || "Unavailable",
          diffFromBaseline,
          pctDiffFromBaseline,
          isLowest,
          isHighest,
        };
      }),
    [normalizedRows, selectedModel, baselinePrice, priceStats]
  );

  const metricRows = useMemo(() => {
    const modelsObj = metrics?.models || {};
    return MODEL_META.map((m) => {
      const stats = modelsObj[m.key] || {};
      const r2 = stats.r2 != null && !Number.isNaN(Number(stats.r2)) ? Number(stats.r2) : null;
      const mae = stats.mae != null && !Number.isNaN(Number(stats.mae)) ? Number(stats.mae) : null;
      const rmse = stats.rmse != null && !Number.isNaN(Number(stats.rmse)) ? Number(stats.rmse) : null;
      return {
        model: m.key,
        label: m.label,
        isSelected: m.key === selectedModel,
        r2,
        mae,
        rmse,
      };
    });
  }, [metrics, selectedModel]);

  const summary = useMemo(() => {
    const withR2 = metricRows.filter((r) => r.r2 != null);
    const withMae = metricRows.filter((r) => r.mae != null);
    const withRmse = metricRows.filter((r) => r.rmse != null);

    const bestR2 = withR2.length ? [...withR2].sort((a, b) => b.r2 - a.r2)[0] : null;
    const lowestMae = withMae.length ? [...withMae].sort((a, b) => a.mae - b.mae)[0] : null;
    const lowestRmse = withRmse.length ? [...withRmse].sort((a, b) => a.rmse - b.rmse)[0] : null;

    return { bestR2, lowestMae, lowestRmse };
  }, [metricRows]);

  function handleDownloadPdf() {
    if (tableRows.length === 0) return;
    const win = window.open("", "_blank", "width=960,height=740");
    if (!win) return;

    const loc = [submittedInput?.locality, submittedInput?.city].filter(Boolean).join(", ") || "—";
    const rowsHtml = tableRows
      .map(
        (r) => `
          <tr>
            <td>${escapeHtml(r.label)}${r.isSelected ? " (Selected)" : ""}</td>
            <td>${r.ok ? escapeHtml(formatINR(r.price)) : escapeHtml(r.error)}</td>
            <td>${r.ok && r.diffFromBaseline != null ? escapeHtml(formatSignedINR(r.diffFromBaseline)) : "—"}</td>
            <td>${
              r.ok && r.pctDiffFromBaseline != null
                ? `${r.pctDiffFromBaseline >= 0 ? "+" : ""}${r.pctDiffFromBaseline.toFixed(2)}%`
                : "—"
            }</td>
          </tr>
        `
      )
      .join("");

    const metricsHtml = metricRows
      .map(
        (m) => `
          <tr>
            <td>${escapeHtml(m.label)}</td>
            <td>${m.r2 != null ? m.r2.toFixed(4) : "—"}</td>
            <td>${m.mae != null ? escapeHtml(formatINR(m.mae)) : "—"}</td>
            <td>${m.rmse != null ? escapeHtml(formatINR(m.rmse)) : "—"}</td>
          </tr>
        `
      )
      .join("");

    win.document.write(`<!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>House Price Intelligence — 4-Model Comparison Report</title>
          <style>
            body { font-family: Inter, Arial, sans-serif; color: #0f172a; padding: 28px; }
            h1 { color: #1e3a8a; margin: 0 0 6px; font-size: 22px; }
            table { width: 100%; border-collapse: collapse; margin: 12px 0 22px; }
            th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; font-size: 13px; }
            th { background: #eff6ff; color: #1e3a8a; }
            .meta { color: #475569; font-size: 13px; margin-bottom: 14px; }
          </style>
        </head>
        <body>
          <h1>House Price Intelligence — Compare All 4 Models Report</h1>
          <div class="meta">
            Property: <strong>${escapeHtml(loc)}</strong> • Area: <strong>${escapeHtml(
      submittedInput?.area ? `${submittedInput.area} sq ft` : "—"
    )}</strong> • Selected Model: <strong>${escapeHtml(
      MODEL_META.find((m) => m.key === selectedModel)?.label || selectedModel
    )}</strong>
          </div>
          <h3>Property Price Predictions</h3>
          <table>
            <thead>
              <tr><th>Model</th><th>Predicted Price</th><th>Diff vs Selected</th><th>% Diff</th></tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <h3>Evaluation Metrics (Separate from Individual Property Estimate)</h3>
          <table>
            <thead>
              <tr><th>Model</th><th>R²</th><th>MAE</th><th>RMSE</th></tr>
            </thead>
            <tbody>${metricsHtml}</tbody>
          </table>
          <p style="font-size:12px;color:#475569;">
            Note: Highest or lowest predicted price does not automatically indicate higher accuracy.
          </p>
        </body>
      </html>`);
    win.document.close();
    win.focus();
    win.print();
  }

  if (loading && normalizedRows.length === 0) {
    return (
      <Card title="Comparing All 4 Models" subtitle="Running identical property features across all estimators…">
        <AlertBanner tone="info" message="Fetching predictions from Linear Regression, Decision Tree, Random Forest, and XGBoost…" />
      </Card>
    );
  }

  if (normalizedRows.length === 0) {
    return null;
  }

  const unavailableCount = tableRows.filter((r) => !r.ok).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <Card
        title="Compare All 4 Models"
        subtitle="Side-by-side price estimates and evaluation benchmarks for the same submitted property."
        actions={
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <Button size="sm" variant="primary" disabled={loading} onClick={onSaveComparison}>
              {savedConfirmed ? "Saved in History" : "Save Comparison to History"}
            </Button>
            <Button size="sm" variant="secondary" disabled={loading} onClick={handleDownloadPdf}>
              Download PDF Report
            </Button>
            <Button size="sm" variant="ghost" disabled={loading} onClick={onPredictAnother}>
              Predict Another Property
            </Button>
          </div>
        }
      >
        {error && <AlertBanner tone="error" message={error} />}
        {unavailableCount > 0 && (
          <div style={{ marginBottom: 14 }}>
            <AlertBanner
              tone="warning"
              message={`${unavailableCount} model(s) did not return a valid prediction. Available models are still shown below.`}
            />
          </div>
        )}

        {priceStats && (
          <div className="hpi-kpi-grid" style={{ marginBottom: 18 }}>
            <KpiCard
              label="Lowest Prediction"
              value={formatINR(priceStats.minItem.price)}
              meta={MODEL_META.find((m) => m.key === priceStats.minItem.model)?.label || priceStats.minItem.model}
            />
            <KpiCard
              label="Highest Prediction"
              value={formatINR(priceStats.maxItem.price)}
              meta={MODEL_META.find((m) => m.key === priceStats.maxItem.model)?.label || priceStats.maxItem.model}
            />
            <KpiCard
              label="Prediction Spread"
              value={formatINR(priceStats.spread)}
              meta={
                priceStats.spreadPct != null
                  ? `${priceStats.spreadPct.toFixed(1)}% of mean (${formatINR(priceStats.mean)})`
                  : "Across valid models"
              }
            />
            <KpiCard
              label="Models Returned"
              value={`${priceStats.count} / ${normalizedRows.length}`}
              meta="Shared preprocessing pipeline"
            />
          </div>
        )}

        {priceStats && priceStats.maxItem.price > 0 && (
          <div
            style={{
              padding: "14px 16px",
              borderRadius: "var(--radius-md)",
              background: "var(--page-bg)",
              border: "1px solid var(--border-color)",
              marginBottom: 18,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.82rem", color: "var(--text-secondary)", marginBottom: 8 }}>
              <span>Min: <strong>{formatINR(priceStats.minItem.price)}</strong></span>
              <span>Range Spread: <strong>{formatINR(priceStats.spread)}</strong></span>
              <span>Max: <strong>{formatINR(priceStats.maxItem.price)}</strong></span>
            </div>
            <div style={{ height: 10, borderRadius: "var(--radius-pill)", background: "#e2e8f0", position: "relative", overflow: "hidden" }}>
              {(() => {
                const startPct = Math.max(0, Math.min(95, (priceStats.minItem.price / priceStats.maxItem.price) * 100));
                const widthPct = Math.max(5, 100 - startPct);
                return (
                  <div
                    style={{
                      position: "absolute",
                      left: `${startPct}%`,
                      width: `${widthPct}%`,
                      height: "100%",
                      background: "linear-gradient(90deg, #3b82f6, #1e3a8a)",
                      borderRadius: "var(--radius-pill)",
                    }}
                  />
                );
              })()}
            </div>
          </div>
        )}

        {validPredictions.length > 0 && (
          <div style={{ marginBottom: 18 }}>
            <VerticalBarChart
              title="Predicted Price Comparison (INR)"
              subtitle="Highlighted bar marks your currently selected model"
              activeKey={selectedModel}
              data={validPredictions.map((item) => ({
                key: item.model,
                label: MODEL_META.find((m) => m.key === item.model)?.label || item.model.replace(/_/g, " "),
                value: item.price,
              }))}
              formatValue={(v) => `₹${(v / 100000).toFixed(1)}L`}
            />
          </div>
        )}

        <DataTable
          emptyMessage="No model predictions available."
          rows={tableRows}
          getRowKey={(r) => r.model}
          columns={[
            {
              key: "label",
              label: "Model",
              render: (r) => (
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <strong>{r.label}</strong>
                  {r.isSelected && <Badge tone="info">Selected</Badge>}
                  {r.isLowest && <Badge tone="success">Lowest</Badge>}
                  {r.isHighest && <Badge tone="warning">Highest</Badge>}
                </div>
              ),
            },
            {
              key: "price",
              label: "Predicted Price (₹)",
              render: (r) =>
                r.ok ? (
                  <strong>{formatINR(r.price)}</strong>
                ) : (
                  <span style={{ color: "var(--error-red)" }}>{r.error}</span>
                ),
            },
            {
              key: "diff",
              label: "Diff vs Selected",
              render: (r) =>
                r.ok && r.diffFromBaseline != null ? formatSignedINR(r.diffFromBaseline) : "—",
            },
            {
              key: "pct",
              label: "% Difference",
              render: (r) =>
                r.ok && r.pctDiffFromBaseline != null
                  ? `${r.pctDiffFromBaseline >= 0 ? "+" : ""}${r.pctDiffFromBaseline.toFixed(2)}%`
                  : "—",
            },
          ]}
        />
      </Card>

      <Card
        title="Evaluation Metrics Comparison (Dataset Benchmarks)"
        subtitle="Higher R² generally indicates better fit; lower MAE indicates smaller average absolute errors; lower RMSE indicates smaller errors with greater penalty for large outliers."
      >
        <DataTable
          emptyMessage="No evaluation metrics loaded from /models/metrics."
          rows={metricRows}
          getRowKey={(r) => r.model}
          columns={[
            {
              key: "label",
              label: "Model",
              render: (r) => (
                <span>
                  <strong>{r.label}</strong> {r.isSelected && <Badge tone="info">Selected</Badge>}
                </span>
              ),
            },
            { key: "r2", label: "R² Score", render: (r) => (r.r2 != null ? r.r2.toFixed(4) : "—") },
            { key: "mae", label: "MAE", render: (r) => (r.mae != null ? formatINR(r.mae) : "—") },
            { key: "rmse", label: "RMSE", render: (r) => (r.rmse != null ? formatINR(r.rmse) : "—") },
          ]}
        />
      </Card>

      <Card
        title="Comparison Summary"
        subtitle="Balanced synthesis separating historical dataset accuracy from individual property variance."
      >
        <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 8, color: "var(--text-primary)" }}>
          <li>
            <strong>Best R² on evaluation dataset:</strong>{" "}
            {summary.bestR2 ? `${summary.bestR2.label} (${summary.bestR2.r2.toFixed(4)})` : "Not available"}
          </li>
          <li>
            <strong>Lowest MAE:</strong>{" "}
            {summary.lowestMae ? `${summary.lowestMae.label} (${formatINR(summary.lowestMae.mae)})` : "Not available"}
          </li>
          <li>
            <strong>Lowest RMSE:</strong>{" "}
            {summary.lowestRmse ? `${summary.lowestRmse.label} (${formatINR(summary.lowestRmse.rmse)})` : "Not available"}
          </li>
          <li>
            <strong>Property prediction variance:</strong>{" "}
            {priceStats
              ? `Predictions span ${formatINR(priceStats.spread)} between ${
                  MODEL_META.find((m) => m.key === priceStats.minItem.model)?.label || priceStats.minItem.model
                } (${formatINR(priceStats.minItem.price)}) and ${
                  MODEL_META.find((m) => m.key === priceStats.maxItem.model)?.label || priceStats.maxItem.model
                } (${formatINR(priceStats.maxItem.price)}). A higher estimate does not automatically mean higher accuracy.`
              : "No valid model predictions available to compute variance."}
          </li>
        </ul>
      </Card>
    </div>
  );
}