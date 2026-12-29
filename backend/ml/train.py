import json
import math
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.tree import DecisionTreeRegressor
from xgboost import XGBRegressor

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_PATH = BASE_DIR / "data" / "housing.csv"
SCHEMA_PATH = BASE_DIR / "ml" / "schema_map.json"
ARTIFACTS_DIR = BASE_DIR / "ml" / "artifacts"


def load_schema() -> dict:
    if SCHEMA_PATH.exists():
        return json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    return {"target": "price", "columns": {}}


def clip_outliers(df: pd.DataFrame, col: str) -> pd.DataFrame:
    if len(df) < 10:
        return df
    low, high = df[col].quantile([0.01, 0.99])
    df[col] = df[col].clip(lower=low, upper=high)
    return df


def build_preprocessor(X: pd.DataFrame) -> tuple[ColumnTransformer, list[str], list[str]]:
    numeric_cols = X.select_dtypes(include=["number"]).columns.tolist()
    categorical_cols = [c for c in X.columns if c not in numeric_cols]

    numeric_pipe = Pipeline([
        ("imputer", SimpleImputer(strategy="median")),
        ("scaler", StandardScaler()),
    ])

    categorical_pipe = Pipeline([
        ("imputer", SimpleImputer(strategy="most_frequent")),
        ("encoder", OneHotEncoder(handle_unknown="ignore")),
    ])

    preprocessor = ColumnTransformer([
        ("num", numeric_pipe, numeric_cols),
        ("cat", categorical_pipe, categorical_cols),
    ])
    return preprocessor, numeric_cols, categorical_cols


def error_buckets(y_true: np.ndarray, y_pred: np.ndarray) -> dict:
    errors = y_pred - y_true
    abs_pct = np.abs(errors) / np.maximum(np.abs(y_true), 1e-6) * 100
    return {
        "under_predicted_count": int((errors < 0).sum()),
        "over_predicted_count": int((errors > 0).sum()),
        "within_10_pct": int((abs_pct <= 10).sum()),
        "within_20_pct": int((abs_pct <= 20).sum()),
        "mean_residual": float(np.mean(errors)),
    }


def extract_importance(pipeline: Pipeline, numeric_cols: list[str], categorical_cols: list[str]) -> list[dict]:
    model = pipeline.named_steps["model"]
    prep = pipeline.named_steps["prep"]

    feature_names = list(numeric_cols)
    if categorical_cols and "cat" in prep.named_transformers_:
        encoder = prep.named_transformers_["cat"].named_steps["encoder"]
        feature_names.extend(encoder.get_feature_names_out(categorical_cols).tolist())

    if hasattr(model, "feature_importances_"):
        scores = model.feature_importances_
    elif hasattr(model, "coef_"):
        scores = np.abs(model.coef_)
    else:
        return []

    pairs = sorted(
        zip(feature_names, [float(s) for s in scores]),
        key=lambda item: item[1],
        reverse=True,
    )[:12]
    return [{"feature": name, "importance": score} for name, score in pairs]


def train_all(csv_path: Path = DATA_PATH) -> dict:
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    schema = load_schema()
    target = schema.get("target", "price")
    rename_map = {v: k for k, v in schema.get("columns", {}).items() if v}

    df = pd.read_csv(csv_path)
    df = df.rename(columns=rename_map)
    df.columns = [c.strip() for c in df.columns]
    df = df.drop_duplicates().copy()

    for col in df.select_dtypes(include=["object", "string"]).columns:
        df[col] = df[col].astype(str).str.strip()

    for col in ["area", "bedrooms", "bathrooms", "floors", "balconies", target]:
        if col in df.columns:
            df[col] = pd.to_numeric(df[col], errors="coerce")

    df = df.dropna(subset=[target])
    df = clip_outliers(df, target)
    if "area" in df.columns:
        df = clip_outliers(df, "area")

    feature_cols = [c for c in df.columns if c != target]
    X = df[feature_cols]
    y = df[target].to_numpy(dtype=float)

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42
    )

    preprocessor, num_cols, cat_cols = build_preprocessor(X_train)

    models = {
        "linear_regression": LinearRegression(),
        "decision_tree": DecisionTreeRegressor(max_depth=10, random_state=42),
        "random_forest": RandomForestRegressor(n_estimators=150, random_state=42, n_jobs=-1),
        "xgboost": XGBRegressor(
            n_estimators=200,
            learning_rate=0.08,
            max_depth=6,
            subsample=0.8,
            colsample_bytree=0.8,
            random_state=42,
            n_jobs=-1,
        ),
    }

    report = {
        "rows_used": int(len(df)),
        "features": feature_cols,
        "target": target,
        "models": {},
    }

    for name, estimator in models.items():
        pipe = Pipeline([("prep", preprocessor), ("model", estimator)])
        pipe.fit(X_train, y_train)

        preds = pipe.predict(X_test)
        r2 = float(r2_score(y_test, preds))
        mae = float(mean_absolute_error(y_test, preds))
        rmse = float(math.sqrt(mean_squared_error(y_test, preds)))

        joblib.dump(pipe, ARTIFACTS_DIR / f"{name}.joblib")

        report["models"][name] = {
            "r2": r2,
            "mae": mae,
            "rmse": rmse,
            "error_analysis": error_buckets(y_test, preds),
            "top_features": extract_importance(pipe, num_cols, cat_cols),
        }

    catalog_cols = [
        c for c in ["city", "locality", "postal_code", "area", "bedrooms", "bathrooms", "property_type", target]
        if c in df.columns
    ]
    df[catalog_cols].head(500).to_json(ARTIFACTS_DIR / "catalog.json", orient="records")

    metrics_path = ARTIFACTS_DIR / "metrics.json"
    metrics_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    summary = train_all()
    for model_name, stats in summary["models"].items():
        print(
            f"{model_name}: R2={stats['r2']:.4f}, MAE={stats['mae']:.2f}, RMSE={stats['rmse']:.2f}"
        )