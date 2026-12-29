const CHART_COLORS = ["#2563eb", "#16a36a", "#f59e0b", "#10243b", "#dc4444", "#7c3aed"];

export function DonutChart({ title, subtitle, data = [], centerLabel = "Total" }) {
  const valid = data.filter((d) => Number(d.value) > 0);
  const total = valid.reduce((sum, d) => sum + Number(d.value), 0);
  const radius = 58;
  const stroke = 18;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;

  return (
    <div className="hpi-chart-card">
      <div>
        <h3 className="hpi-chart-title">{title}</h3>
        {subtitle && <p className="hpi-chart-sub">{subtitle}</p>}
      </div>

      {total === 0 ? (
        <p style={{ color: "var(--text-secondary)", fontSize: "0.88rem", margin: 0 }}>
          No data available yet.
        </p>
      ) : (
        <div className="hpi-donut-layout">
          <svg width="160" height="160" viewBox="0 0 160 160" aria-label={title}>
            <circle
              cx="80"
              cy="80"
              r={radius}
              fill="none"
              stroke="#e2e8f0"
              strokeWidth={stroke}
            />
            {valid.map((item, idx) => {
              const frac = Number(item.value) / total;
              const dash = frac * circumference;
              const offset = -cumulative * circumference;
              cumulative += frac;
              const color = item.color || CHART_COLORS[idx % CHART_COLORS.length];

              return (
                <circle
                  key={item.label}
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="none"
                  stroke={color}
                  strokeWidth={stroke}
                  strokeDasharray={`${dash} ${circumference}`}
                  strokeDashoffset={offset}
                  transform="rotate(-90 80 80)"
                />
              );
            })}
            <text
              x="80"
              y="76"
              textAnchor="middle"
              fill="#172b4d"
              fontSize="22"
              fontWeight="700"
              fontFamily="var(--font-heading)"
            >
              {total}
            </text>
            <text
              x="80"
              y="96"
              textAnchor="middle"
              fill="#64748b"
              fontSize="11"
              fontWeight="600"
            >
              {centerLabel}
            </text>
          </svg>

          <div className="hpi-legend">
            {valid.map((item, idx) => {
              const color = item.color || CHART_COLORS[idx % CHART_COLORS.length];
              const pct = Math.round((Number(item.value) / total) * 100);
              return (
                <div key={item.label} className="hpi-legend-item">
                  <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="hpi-legend-dot" style={{ backgroundColor: color }} />
                    <span>{item.label}</span>
                  </span>
                  <strong>
                    {item.value} <span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>({pct}%)</span>
                  </strong>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function VerticalBarChart({ title, subtitle, data = [], formatValue, activeKey }) {
  const maxVal = Math.max(...data.map((d) => Math.abs(Number(d.value || 0))), 1);

  return (
    <div className="hpi-chart-card">
      <div>
        <h3 className="hpi-chart-title">{title}</h3>
        {subtitle && <p className="hpi-chart-sub">{subtitle}</p>}
      </div>

      {!data.length ? (
        <p style={{ color: "var(--text-secondary)", fontSize: "0.88rem", margin: 0 }}>
          Run a comparison or valuation to populate this chart.
        </p>
      ) : (
        <div>
          <div className="hpi-vbar-wrap">
            {data.map((item) => {
              const raw = Number(item.value || 0);
              const heightPct = Math.max(8, Math.round((Math.abs(raw) / maxVal) * 100));
              const isHighlighted = activeKey ? item.key === activeKey : true;
              return (
                <div key={item.key || item.label} className="hpi-vbar-col">
                  <span className="hpi-vbar-val">
                    {formatValue ? formatValue(raw) : raw}
                  </span>
                  <div
                    className={`hpi-vbar-fill ${isHighlighted ? "" : "is-secondary"}`}
                    style={{ height: `${heightPct}%` }}
                    title={`${item.label}: ${formatValue ? formatValue(raw) : raw}`}
                  />
                </div>
              );
            })}
          </div>
          <div style={{ display: "flex", justifyContent: "space-around", gap: 14, padding: "0 10px" }}>
            {data.map((item) => (
              <div key={`${item.key || item.label}-lbl`} className="hpi-vbar-label" style={{ flex: 1 }}>
                {item.label}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}