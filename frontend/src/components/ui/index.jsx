import { useState } from "react";

export function BrandMark({
  subtitle = "Residential Valuation Suite",
  theme = "dark",
}) {
  const isLight = theme === "light";

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
      <div
        aria-hidden="true"
        style={{
          width: 38,
          height: 38,
          borderRadius: 10,
          display: "grid",
          placeItems: "center",
          background: "linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)",
          color: "#ffffff",
          fontFamily: "var(--font-heading)",
          fontWeight: 700,
          fontSize: "0.95rem",
          boxShadow: "0 6px 14px -4px rgba(37, 99, 235, 0.65)",
          flexShrink: 0,
        }}
      >
        HPI
      </div>
      <div style={{ minWidth: 0 }}>
        <div
          className="hpi-heading"
          style={{
            color: isLight ? "var(--text-primary)" : "#ffffff",
            fontSize: "1rem",
            fontWeight: 700,
          }}
        >
          House Price Intelligence
        </div>
        <div
          style={{
            fontSize: "0.75rem",
            color: isLight ? "var(--text-secondary)" : "#94a3b8",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {subtitle}
        </div>
      </div>
    </div>
  );
}

export function Button({
  variant = "primary",
  size = "md",
  fullWidth = false,
  loading = false,
  icon = null,
  type = "button",
  className = "",
  children,
  disabled,
  ...props
}) {
  const classes = [
    "hpi-btn",
    `hpi-btn--${variant}`,
    size === "sm" ? "hpi-btn--sm" : "",
    fullWidth ? "hpi-btn--full" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      type={type}
      className={classes}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <span className="hpi-spinner" aria-hidden="true" /> : icon}
      <span>{children}</span>
    </button>
  );
}

export function Card({
  title,
  subtitle,
  actions,
  interactive = false,
  className = "",
  children,
  ...props
}) {
  return (
    <section
      className={`hpi-card ${interactive ? "hpi-card--interactive" : ""} ${className}`}
      {...props}
    >
      {(title || subtitle || actions) && (
        <div className="hpi-card__header">
          <div>
            {title && <h2 className="hpi-card__title">{title}</h2>}
            {subtitle && <p className="hpi-card__subtitle">{subtitle}</p>}
          </div>
          {actions && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Badge({ tone = "info", icon = null, children }) {
  return (
    <span className={`hpi-badge hpi-badge--${tone}`}>
      {icon}
      <span>{children}</span>
    </span>
  );
}

export function PageHeader({ title, subtitle, badge, actions, onOpenNav }) {
  return (
    <header className="hpi-page-header">
      <div className="hpi-page-header__left">
        {onOpenNav && (
          <Button
            variant="secondary"
            size="sm"
            className="hpi-mobile-toggle"
            onClick={onOpenNav}
            aria-label="Open navigation menu"
          >
            Menu
          </Button>
        )}
        <div>
          <div className="hpi-page-header__title-row">
            <h1 className="hpi-page-header__title">{title}</h1>
            {badge}
          </div>
          {subtitle && <p className="hpi-page-header__subtitle">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="hpi-page-header__actions">{actions}</div>}
    </header>
  );
}

export function Field({ id, label, hint, error, children }) {
  return (
    <div className="hpi-field">
      {label && (
        <label htmlFor={id} className="hpi-field__label">
          {label}
        </label>
      )}
      {children}
      {error ? (
        <span className="hpi-field__error">{error}</span>
      ) : hint ? (
        <span className="hpi-field__hint">{hint}</span>
      ) : null}
    </div>
  );
}

export function Input({ className = "", ...props }) {
  return <input className={`hpi-input ${className}`} {...props} />;
}

export function Select({ className = "", children, ...props }) {
  return (
    <select className={`hpi-select ${className}`} {...props}>
      {children}
    </select>
  );
}

export function AlertBanner({ tone = "info", message, onDismiss }) {
  if (!message) return null;
  return (
    <div className={`hpi-alert hpi-alert--${tone}`} role="status">
      <div className="hpi-alert__content">
        {tone === "info" && <span className="hpi-spinner" aria-hidden="true" />}
        <span>{message}</span>
      </div>
      {onDismiss && (
        <Button variant="ghost" size="sm" onClick={onDismiss}>
          Dismiss
        </Button>
      )}
    </div>
  );
}

export function KpiCard({ label, value, meta, icon }) {
  return (
    <div className="hpi-kpi-card">
      <div className="hpi-kpi-card__top">
        <span>{label}</span>
        {icon}
      </div>
      <div className="hpi-kpi-card__value">{value}</div>
      {meta && <div className="hpi-kpi-card__meta">{meta}</div>}
    </div>
  );
}

export function DataTable({ columns = [], rows = [], emptyMessage = "No records available.", getRowKey }) {
  if (!rows.length) {
    return <p style={{ color: "var(--text-secondary)", margin: 0 }}>{emptyMessage}</p>;
  }

  return (
    <div className="hpi-table-wrap">
      <table className="hpi-table">
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key}>{col.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => (
            <tr key={getRowKey ? getRowKey(row, idx) : row.id ?? idx}>
              {columns.map((col) => (
                <td key={col.key}>
                  {col.render ? col.render(row, idx) : row[col.key] ?? "—"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AppShell({
  userNavItems = [],
  adminNavItems = [],
  activeKey,
  onSelectNav,
  userSummary,
  onLogout,
  header,
  alerts,
  children,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const renderNavItem = (item) => (
    <button
      key={item.key}
      type="button"
      className={`hpi-nav-item ${activeKey === item.key ? "is-active" : ""}`}
      onClick={() => {
        onSelectNav(item.key);
        setMobileOpen(false);
      }}
    >
      <span className="hpi-nav-item__left">
        {item.icon}
        <span>{item.label}</span>
      </span>
      {typeof item.badge === "number" && (
        <span className="hpi-nav-item__count">{item.badge}</span>
      )}
    </button>
  );

  return (
    <div className="hpi-shell">
      <div
        className={`hpi-backdrop ${mobileOpen ? "is-open" : ""}`}
        onClick={() => setMobileOpen(false)}
      />

      <aside className={`hpi-sidebar ${mobileOpen ? "is-open" : ""}`} aria-label="Primary navigation">
        <div>
          <div className="hpi-sidebar__brand">
            <BrandMark
              theme="dark"
              subtitle={userSummary?.role === "admin" ? "Admin Console" : "Client Studio"}
            />
          </div>

          <div className="hpi-sidebar__section">Workspace</div>
          <nav className="hpi-nav-list">{userNavItems.map(renderNavItem)}</nav>

          {adminNavItems.length > 0 && (
            <>
              <div className="hpi-sidebar__section">Administration</div>
              <nav className="hpi-nav-list">{adminNavItems.map(renderNavItem)}</nav>
            </>
          )}
        </div>

        <div className="hpi-sidebar__footer">
          {userSummary && (
            <div className="hpi-sidebar__user">
              <div style={{ fontWeight: 600, color: "#ffffff" }}>{userSummary.name}</div>
              <div
                style={{
                  color: "#94a3b8",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {userSummary.email}
              </div>
            </div>
          )}
          {onLogout && (
            <Button variant="danger" size="sm" fullWidth onClick={onLogout}>
              Sign Out
            </Button>
          )}
        </div>
      </aside>

      <main className="hpi-shell__main">
        {header &&
          (typeof header === "function"
            ? header({ onOpenNav: () => setMobileOpen(true) })
            : header)}
        {alerts}
        {children}
      </main>
    </div>
  );
}