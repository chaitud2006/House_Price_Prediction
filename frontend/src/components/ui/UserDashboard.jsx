import { useMemo, useState } from "react";
import { DonutChart, VerticalBarChart } from "./Charts";
import { AlertBanner, Badge, Button, Card, DataTable, KpiCard } from ".";

function formatINR(value) {
  const num = Number(value);
  if (Number.isNaN(num)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(num);
}

function formatDate(raw) {
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function UserDashboard({
  user,
  history = [],
  latestPrediction = null,
  loading = false,
  error = "",
  onNavigate,
  onRetry,
}) {
  const [selectedItem, setSelectedItem] = useState(null);

  const sortedHistory = useMemo(() => {
    const list = Array.isArray(history) ? [...history] : [];
    return list.sort((a, b) => {
      const ta = new Date(a?.created_at || a?.timestamp || 0).getTime();
      const tb = new Date(b?.created_at || b?.timestamp || 0).getTime();
      if (ta && tb && ta !== tb) return tb - ta;
      return Number(b?.id || 0) - Number(a?.id || 0);
    });
  }, [history]);

  const latestItem = sortedHistory[0] || null;
  const recentFive = sortedHistory.slice(0, 5);

  const highlight = useMemo(() => {
    if (latestItem) {
      return {
        location:
          [latestItem.input?.locality, latestItem.input?.city].filter(Boolean).join(", ") ||
          "Property Valuation",
        area: latestItem.input?.area ? `${latestItem.input.area} sq ft` : "—",
        bedrooms: latestItem.input?.bedrooms ? `${latestItem.input.bedrooms} BHK` : "—",
        price: latestItem.predicted_price,
        model: latestItem.model_used || "—",
        date: formatDate(latestItem.created_at || latestItem.timestamp),
      };
    }
    if (latestPrediction?.predicted_price != null) {
      return {
        location: "Latest Session Estimate",
        area: "—",
        bedrooms: "—",
        price: latestPrediction.predicted_price,
        model: latestPrediction.model_used || "—",
        date: "Just now",
      };
    }
    return null;
  }, [latestItem, latestPrediction]);

  const cityStats = useMemo(() => {
    const map = new Map();
    for (const item of sortedHistory) {
      const city = (item?.input?.city || "").trim();
      const price = Number(item?.predicted_price);
      if (!city || Number.isNaN(price)) continue;
      const cur = map.get(city) || { city, sum: 0, count: 0 };
      cur.sum += price;
      cur.count += 1;
      map.set(city, cur);
    }
    return Array.from(map.values())
      .map((c) => ({ ...c, avg: c.sum / c.count }))
      .sort((a, b) => b.count - a.count);
  }, [sortedHistory]);

  const localityCounts = useMemo(() => {
    const map = new Map();
    for (const item of sortedHistory) {
      const loc = (item?.input?.locality || "").trim();
      if (!loc) continue;
      map.set(loc, (map.get(loc) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([locality, count]) => ({ locality, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [sortedHistory]);

  const modelDistribution = useMemo(() => {
    const models = ["xgboost", "random_forest", "decision_tree", "linear_regression"];
    return models.map((m) => ({
      label: m.replace("_", " "),
      value: sortedHistory.filter((h) => h.model_used === m).length,
    }));
  }, [sortedHistory]);

  const displayName = user?.name?.trim() || "there";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div className="hpi-studio-hero">
        <div>
          <h2>Welcome back, {displayName}</h2>
          <p>Explore property values and understand your real estate investment.</p>
        </div>
        <Button variant="primary" onClick={() => onNavigate("valuate")}>
          Predict House Price
        </Button>
      </div>

      {error && (
        <AlertBanner
          tone="error"
          message={error}
          onDismiss={onRetry ? undefined : undefined}
        />
      )}

      <div className="hpi-kpi-grid">
        <KpiCard
          label="Total Predictions"
          value={loading ? "…" : sortedHistory.length}
          meta="Valuations in your account"
        />
        <KpiCard
          label="Last Estimated Price"
          value={loading ? "…" : highlight ? formatINR(highlight.price) : "—"}
          meta={highlight ? highlight.model.replace("_", " ") : "No valuations yet"}
        />
        <KpiCard
          label="Recent Activity"
          value={loading ? "…" : highlight ? highlight.date : "—"}
          meta={highlight ? highlight.location : "Run a valuation to start"}
        />
      </div>

      <Card title="Quick Actions" subtitle="Jump directly to your valuation workflows.">
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: 12,
          }}
        >
          <Button variant="primary" onClick={() => onNavigate("valuate")}>
            Predict House Price
          </Button>
          <Button variant="secondary" onClick={() => onNavigate("history")}>
            View Prediction History
          </Button>
          <Button variant="secondary" onClick={() => onNavigate("insights")}>
            Explore Market Insights
          </Button>
          <Button variant="ghost" onClick={() => onNavigate("profile")}>
            Manage My Profile
          </Button>
        </div>
      </Card>

      <Card title="Latest Valuation Highlight" subtitle="Your most recent successful property estimate.">
        {loading ? (
          <p style={{ margin: 0, color: "var(--text-secondary)" }}>Loading latest valuation…</p>
        ) : highlight ? (
          <div
            style={{
              padding: "18px 20px",
              borderRadius: "var(--radius-md)",
              background: "var(--light-blue)",
              border: "1px solid #bfdbfe",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 16,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ fontWeight: 700, fontSize: "1.05rem", color: "var(--text-primary)" }}>
                {highlight.location}
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: "0.85rem", color: "var(--text-secondary)" }}>
                <span>Area: {highlight.area}</span>
                <span>•</span>
                <span>{highlight.bedrooms}</span>
                <span>•</span>
                <span>Date: {highlight.date}</span>
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontFamily: "var(--font-heading)", fontSize: "1.65rem", fontWeight: 700, color: "var(--primary-blue)" }}>
                {formatINR(highlight.price)}
              </div>
              <Badge tone="info">{highlight.model}</Badge>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
            <p style={{ margin: 0, color: "var(--text-secondary)" }}>
              No valuations recorded yet. Run your first estimate to see it highlighted here.
            </p>
            <Button variant="primary" size="sm" onClick={() => onNavigate("valuate")}>
              Predict House Price
            </Button>
          </div>
        )}
      </Card>

      <Card
        title="Recent Property Valuations"
        subtitle="Your latest 5 predictions."
        actions={
          <Button variant="secondary" size="sm" onClick={() => onNavigate("history")}>
            View All History
          </Button>
        }
      >
        {loading ? (
          <p style={{ margin: 0, color: "var(--text-secondary)" }}>Loading predictions…</p>
        ) : recentFive.length === 0 ? (
          <div style={{ padding: "12px 0", display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 10 }}>
            <p style={{ margin: 0, color: "var(--text-secondary)" }}>
              You haven&apos;t made any property valuations yet.
            </p>
            <Button variant="primary" size="sm" onClick={() => onNavigate("valuate")}>
              Make Your First Prediction
            </Button>
          </div>
        ) : (
          <DataTable
            rows={recentFive}
            getRowKey={(item, idx) => item.id ?? idx}
            columns={[
              {
                key: "location",
                label: "Location",
                render: (item) =>
                  [item.input?.locality, item.input?.city].filter(Boolean).join(", ") || "—",
              },
              {
                key: "area",
                label: "Area",
                render: (item) => (item.input?.area ? `${item.input.area} sq ft` : "—"),
              },
              {
                key: "bedrooms",
                label: "Bedrooms",
                render: (item) => (item.input?.bedrooms ? `${item.input.bedrooms} BHK` : "—"),
              },
              {
                key: "estimated_price",
                label: "Estimated Price",
                render: (item) => <strong>{formatINR(item.predicted_price)}</strong>,
              },
              {
                key: "model_used",
                label: "ML Model",
                render: (item) => <Badge tone="info">{item.model_used || "—"}</Badge>,
              },
              {
                key: "date",
                label: "Date",
                render: (item) => formatDate(item.created_at || item.timestamp),
              },
              {
                key: "action",
                label: "Details",
                render: (item) => (
                  <Button size="sm" variant="ghost" onClick={() => setSelectedItem(item)}>
                    View details
                  </Button>
                ),
              },
            ]}
          />
        )}
      </Card>

      {selectedItem && (
        <Card
          title="Valuation Details"
          subtitle={`Record #${selectedItem.id ?? "—"} • ${selectedItem.model_used || ""}`}
          actions={
            <Button size="sm" variant="secondary" onClick={() => setSelectedItem(null)}>
              Close
            </Button>
          }
        >
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
            <div>
              <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>Estimated Price</div>
              <strong>{formatINR(selectedItem.predicted_price)}</strong>
            </div>
            <div>
              <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>City</div>
              <strong>{selectedItem.input?.city || "—"}</strong>
            </div>
            <div>
              <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>Locality</div>
              <strong>{selectedItem.input?.locality || "—"}</strong>
            </div>
            <div>
              <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>Area</div>
              <strong>{selectedItem.input?.area ? `${selectedItem.input.area} sq ft` : "—"}</strong>
            </div>
            <div>
              <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)" }}>Configuration</div>
              <strong>
                {selectedItem.input?.bedrooms ? `${selectedItem.input.bedrooms} BHK` : "—"} /{" "}
                {selectedItem.input?.property_type || "—"}
              </strong>
            </div>
          </div>
        </Card>
      )}

      <Card
        title="Market Insights Preview"
        subtitle="Calculated from your actual recorded valuations (no synthetic market averages)."
      >
        {cityStats.length === 0 ? (
          <p style={{ margin: 0, color: "var(--text-secondary)" }}>
            Run valuations across cities and localities to unlock average price comparisons here.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="hpi-charts-grid">
              <VerticalBarChart
                title="Average Price by City (Your History)"
                subtitle="Mean estimated value per city"
                data={cityStats.slice(0, 6).map((c) => ({
                  key: c.city,
                  label: c.city,
                  value: Math.round(c.avg),
                }))}
                formatValue={(v) => `₹${(v / 100000).toFixed(1)}L`}
              />
              <DonutChart
                title="Models Used"
                subtitle="Distribution across your runs"
                centerLabel="Runs"
                data={modelDistribution}
              />
            </div>

            {localityCounts.length > 0 && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <span style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-secondary)" }}>
                  Top Localities in Your History:
                </span>
                {localityCounts.map((loc) => (
                  <Badge key={loc.locality} tone="info">
                    {loc.locality} ({loc.count})
                  </Badge>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

      {onRetry && error && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Retry Sync
        </Button>
      )}
    </div>
  );
}