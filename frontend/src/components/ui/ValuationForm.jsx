import { useMemo, useState } from "react";
import { AlertBanner, Badge, Button, Card, Field, Input, Select } from ".";
import { VerticalBarChart } from "./Charts";

const MODEL_OPTIONS = [
  { value: "linear_regression", label: "Linear Regression" },
  { value: "decision_tree", label: "Decision Tree" },
  { value: "random_forest", label: "Random Forest" },
  { value: "xgboost", label: "XGBoost" },
];

function formatINR(value) {
  const num = Number(value);
  if (Number.isNaN(num)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(num);
}

function validateFormValues(values) {
  const errors = {};

  if (!String(values.city || "").trim()) {
    errors.city = "City is required (e.g., Hyderabad).";
  }
  if (!String(values.locality || "").trim()) {
    errors.locality = "Locality is required (e.g., Gachibowli).";
  }

  const postal = String(values.postal_code || "").trim();
  if (postal && !/^[A-Za-z0-9\-\s]{4,10}$/.test(postal)) {
    errors.postal_code = "Enter a valid postal/PIN code (4–10 characters).";
  }

  const area = Number(values.area);
  if (!Number.isFinite(area) || area < 150 || area > 50000) {
    errors.area = "Area must be between 150 and 50,000 sq ft.";
  }

  const bedrooms = Number(values.bedrooms);
  if (!Number.isInteger(bedrooms) || bedrooms < 1 || bedrooms > 20) {
    errors.bedrooms = "Bedrooms must be a whole number from 1 to 20.";
  }

  const bathrooms = Number(values.bathrooms);
  if (!Number.isFinite(bathrooms) || bathrooms < 1 || bathrooms > 20) {
    errors.bathrooms = "Bathrooms must be between 1 and 20.";
  }

  const floors = Number(values.floors);
  if (!Number.isInteger(floors) || floors < 1 || floors > 100) {
    errors.floors = "Floors must be a whole number from 1 to 100.";
  }

  const balconies = Number(values.balconies);
  if (!Number.isInteger(balconies) || balconies < 0 || balconies > 20) {
    errors.balconies = "Balconies must be a whole number from 0 to 20.";
  }

  return errors;
}

function SectionHeading({ icon, title, subtitle }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        paddingBottom: 10,
        borderBottom: "1px solid var(--border-color)",
        marginBottom: 14,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 30,
          height: 30,
          borderRadius: "var(--radius-sm)",
          background: "var(--light-blue)",
          color: "var(--primary-blue)",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontWeight: 700,
          fontSize: "0.9rem",
          flexShrink: 0,
        }}
      >
        {icon}
      </span>
      <div>
        <h3 style={{ margin: 0, fontSize: "0.98rem", fontWeight: 700, color: "var(--text-primary)" }}>
          {title}
        </h3>
        {subtitle && (
          <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "var(--text-secondary)" }}>
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}

export default function ValuationForm({
  form,
  initialForm,
  busy = false,
  prediction = null,
  comparison = [],
  onChangeForm,
  onReset,
  onPredict,
  onCompareAll,
}) {
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [requestedAmenities, setRequestedAmenities] = useState({
    lift: false,
    security: false,
    gym: false,
    swimming_pool: false,
  });

  const activeAmenityNotes = useMemo(() => {
    const labels = [];
    if (requestedAmenities.lift) labels.push("Lift");
    if (requestedAmenities.security) labels.push("Security");
    if (requestedAmenities.gym) labels.push("Gym");
    if (requestedAmenities.swimming_pool) labels.push("Swimming Pool");
    return labels;
  }, [requestedAmenities]);

  function updateField(key, value) {
    const next = { ...form, [key]: value };
    onChangeForm(next);
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    }
    if (formError) setFormError("");
  }

  function buildNormalizedPayload() {
    return {
      ...form,
      model: form.model || "xgboost",
      city: String(form.city || "").trim(),
      locality: String(form.locality || "").trim(),
      postal_code: String(form.postal_code || "").trim(),
      area: Number(form.area),
      bedrooms: Number(form.bedrooms),
      bathrooms: Number(form.bathrooms),
      floors: Number(form.floors),
      balconies: Number(form.balconies),
    };
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const errors = validateFormValues(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError("Please fix the highlighted fields before running a valuation.");
      return;
    }
    setFieldErrors({});
    setFormError("");
    await onPredict(buildNormalizedPayload());
  }

  async function handleCompareClick() {
    const errors = validateFormValues(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError("Please fix the highlighted fields before comparing all 4 models.");
      return;
    }
    setFieldErrors({});
    setFormError("");
    await onCompareAll(buildNormalizedPayload());
  }

  function handleResetClick() {
    setFieldErrors({});
    setFormError("");
    setRequestedAmenities({
      lift: false,
      security: false,
      gym: false,
      swimming_pool: false,
    });
    if (onReset) {
      onReset(initialForm);
    }
  }

  return (
    <Card
      title="Property Valuation Form"
      subtitle="Complete the verified property attributes below to run a single-model valuation or compare all 4 ML models."
    >
      <form onSubmit={handleSubmit} noValidate style={{ display: "flex", flexDirection: "column", gap: 22 }}>
        {formError && <AlertBanner tone="error" message={formError} onDismiss={() => setFormError("")} />}

        {/* 1. Location Details */}
        <section>
          <SectionHeading
            icon="01"
            title="Location Details"
            subtitle="Market geography used by the valuation pipeline."
          />
          <div className="hpi-form-grid">
            <Field id="vf-city" label="City *" error={fieldErrors.city}>
              <Input
                id="vf-city"
                value={form.city}
                onChange={(e) => updateField("city", e.target.value)}
                placeholder="e.g., Hyderabad"
                required
              />
            </Field>
            <Field id="vf-locality" label="Locality *" error={fieldErrors.locality}>
              <Input
                id="vf-locality"
                value={form.locality}
                onChange={(e) => updateField("locality", e.target.value)}
                placeholder="e.g., Gachibowli"
                required
              />
            </Field>
            <Field id="vf-postal" label="Postal / PIN Code" error={fieldErrors.postal_code}>
              <Input
                id="vf-postal"
                value={form.postal_code || ""}
                onChange={(e) => updateField("postal_code", e.target.value)}
                placeholder="e.g., 500032"
              />
            </Field>
          </div>
        </section>

        {/* 2. Property Details */}
        <section>
          <SectionHeading
            icon="02"
            title="Property Details"
            subtitle="Structural dimensions and residential classification."
          />
          <div className="hpi-form-grid">
            <Field id="vf-area" label="Property Area (sq ft) *" error={fieldErrors.area}>
              <Input
                id="vf-area"
                type="number"
                min={150}
                max={50000}
                value={form.area}
                onChange={(e) => updateField("area", e.target.value)}
                placeholder="e.g., 1850"
                required
              />
            </Field>
            <Field id="vf-bedrooms" label="Bedrooms *" error={fieldErrors.bedrooms}>
              <Input
                id="vf-bedrooms"
                type="number"
                min={1}
                max={20}
                step={1}
                value={form.bedrooms}
                onChange={(e) => updateField("bedrooms", e.target.value)}
                placeholder="e.g., 3"
                required
              />
            </Field>
            <Field id="vf-bathrooms" label="Bathrooms *" error={fieldErrors.bathrooms}>
              <Input
                id="vf-bathrooms"
                type="number"
                min={1}
                max={20}
                step={0.5}
                value={form.bathrooms}
                onChange={(e) => updateField("bathrooms", e.target.value)}
                placeholder="e.g., 3"
                required
              />
            </Field>
            <Field id="vf-floors" label="Floors *" error={fieldErrors.floors}>
              <Input
                id="vf-floors"
                type="number"
                min={1}
                max={100}
                step={1}
                value={form.floors ?? 1}
                onChange={(e) => updateField("floors", e.target.value)}
                placeholder="e.g., 1"
                required
              />
            </Field>
            <Field id="vf-type" label="Property Type">
              <Select
                id="vf-type"
                value={form.property_type}
                onChange={(e) => updateField("property_type", e.target.value)}
              >
                <option value="Apartment">Apartment</option>
                <option value="Villa">Villa</option>
                <option value="Independent House">Independent House</option>
              </Select>
            </Field>
          </div>
        </section>

        {/* 3. Interior Features */}
        <section>
          <SectionHeading
            icon="03"
            title="Interior Features"
            subtitle="Fit-out condition, balconies, and parking."
          />
          <div className="hpi-form-grid">
            <Field id="vf-furnishing" label="Furnishing Status">
              <Select
                id="vf-furnishing"
                value={form.furnishing}
                onChange={(e) => updateField("furnishing", e.target.value)}
              >
                <option value="Unfurnished">Unfurnished</option>
                <option value="Semi-Furnished">Semi-Furnished</option>
                <option value="Furnished">Furnished</option>
              </Select>
            </Field>
            <Field id="vf-balconies" label="Balconies *" error={fieldErrors.balconies}>
              <Input
                id="vf-balconies"
                type="number"
                min={0}
                max={20}
                step={1}
                value={form.balconies ?? 0}
                onChange={(e) => updateField("balconies", e.target.value)}
                placeholder="e.g., 2"
                required
              />
            </Field>
            <Field id="vf-parking" label="Parking Availability">
              <Select
                id="vf-parking"
                value={form.parking}
                onChange={(e) => updateField("parking", e.target.value)}
              >
                <option value="Yes">Yes</option>
                <option value="No">No</option>
              </Select>
            </Field>
          </div>
        </section>

        {/* 4. Exterior Features & Facilities */}
        <section>
          <SectionHeading
            icon="04"
            title="Exterior Features & Facilities"
            subtitle="Garden is sent to /predict; extra amenities below are UI-only until added to the ML schema."
          />
          <div className="hpi-form-grid" style={{ marginBottom: 12 }}>
            <Field id="vf-garden" label="Garden Availability">
              <Select
                id="vf-garden"
                value={form.garden ?? "No"}
                onChange={(e) => updateField("garden", e.target.value)}
              >
                <option value="No">No</option>
                <option value="Yes">Yes</option>
              </Select>
            </Field>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
            {[
              ["lift", "Lift"],
              ["security", "Security"],
              ["gym", "Gym"],
              ["swimming_pool", "Swimming Pool"],
            ].map(([key, label]) => (
              <label
                key={key}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "8px 12px",
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid var(--border-color)",
                  background: "var(--page-bg)",
                  fontSize: "0.88rem",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={requestedAmenities[key]}
                  onChange={(e) =>
                    setRequestedAmenities((prev) => ({ ...prev, [key]: e.target.checked }))
                  }
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          {activeAmenityNotes.length > 0 && (
            <p style={{ margin: "10px 0 0", fontSize: "0.8rem", color: "var(--text-secondary)" }}>
              Selected extra facilities ({activeAmenityNotes.join(", ")}) are not yet columns in the
              persisted ML pipeline and will not alter predictions until backend retraining supports them.
            </p>
          )}
        </section>

        {/* 5. ML Model Selection & Actions */}
        <section>
          <SectionHeading
            icon="05"
            title="ML Model Selection"
            subtitle="Choose a single estimator or compare all four models side by side."
          />
          <div className="hpi-form-grid">
            <Field id="vf-model" label="Estimator">
              <Select
                id="vf-model"
                value={form.model}
                onChange={(e) => updateField("model", e.target.value)}
              >
                {MODEL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 14 }}>
            <Button type="submit" variant="primary" loading={busy}>
              Run Valuation
            </Button>
            <Button type="button" variant="secondary" disabled={busy} onClick={handleCompareClick}>
              Compare All 4 Models
            </Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={handleResetClick}>
              Reset Form
            </Button>
          </div>
        </section>
      </form>

      {prediction && (
        <div
          style={{
            marginTop: 20,
            padding: "18px 20px",
            borderRadius: "var(--radius-md)",
            background: "var(--light-blue)",
            border: "1px solid #bfdbfe",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>
              Estimated Market Value ({prediction.model_used})
            </div>
            <div
              style={{
                fontFamily: "var(--font-heading)",
                fontSize: "1.75rem",
                fontWeight: 700,
                color: "var(--primary-blue)",
              }}
            >
              {formatINR(prediction.predicted_price)}
            </div>
          </div>
          <Badge tone="success">Saved to history</Badge>
        </div>
      )}

      {comparison.length > 0 && (
        <div style={{ marginTop: 20, display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
            {comparison.map((row) => {
              const selected = row.model === form.model;
              return (
                <div
                  key={row.model}
                  style={{
                    padding: "14px 16px",
                    borderRadius: "var(--radius-md)",
                    border: `1px solid ${selected ? "var(--primary-blue)" : "var(--border-color)"}`,
                    background: selected ? "var(--light-blue)" : "var(--page-bg)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <span
                    style={{
                      fontSize: "0.78rem",
                      fontWeight: 700,
                      textTransform: "uppercase",
                      color: "var(--text-secondary)",
                    }}
                  >
                    {row.model.replace("_", " ")}
                  </span>
                  {row.ok ? (
                    <strong style={{ fontSize: "1.2rem", color: "var(--text-primary)" }}>
                      {formatINR(row.predicted_price)}
                    </strong>
                  ) : (
                    <span style={{ color: "var(--error-red)", fontSize: "0.88rem" }}>{row.error}</span>
                  )}
                </div>
              );
            })}
          </div>

          <VerticalBarChart
            title="4-Model Valuation Comparison"
            subtitle="Predicted market price across active ML algorithms"
            activeKey={form.model}
            data={comparison
              .filter((r) => r.ok)
              .map((r) => ({
                key: r.model,
                label: r.model.replace("_", " "),
                value: Number(r.predicted_price || 0),
              }))}
            formatValue={(v) => `₹${(v / 100000).toFixed(1)}L`}
          />
        </div>
      )}
    </Card>
  );
}