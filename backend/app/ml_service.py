import json
from pathlib import Path
from typing import Any

import joblib
import pandas as pd

BASE_DIR = Path(__file__).resolve().parent.parent
ARTIFACTS_DIR = BASE_DIR / "ml" / "artifacts"

MODEL_FILES: dict[str, str] = {
    "linear_regression": "linear_regression.joblib",
    "decision_tree": "decision_tree.joblib",
    "random_forest": "random_forest.joblib",
    "xgboost": "xgboost.joblib",
}


class ModelRegistry:
    def __init__(self) -> None:
        self.models: dict[str, Any] = {}
        self.metrics: dict[str, Any] = {}
        self.catalog: list[dict[str, Any]] = []
        self.load()

    def load(self) -> None:
        self.models = {}
        for key, filename in MODEL_FILES.items():
            path = ARTIFACTS_DIR / filename
            if path.exists():
                self.models[key] = joblib.load(path)

        metrics_path = ARTIFACTS_DIR / "metrics.json"
        if metrics_path.exists():
            self.metrics = json.loads(metrics_path.read_text(encoding="utf-8"))
        else:
            self.metrics = {}

        catalog_path = ARTIFACTS_DIR / "catalog.json"
        if catalog_path.exists():
            loaded_catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
            self.catalog = loaded_catalog if isinstance(loaded_catalog, list) else []
        else:
            self.catalog = []

    def available_models(self) -> list[str]:
        return list(self.models.keys())

    def predict(self, model_name: str, payload: dict[str, Any]) -> float:
        if model_name not in self.models:
            raise ValueError(f"Model '{model_name}' is not loaded.")
        frame = pd.DataFrame([payload])
        pred = self.models[model_name].predict(frame)[0]
        return float(pred)

    def similar_properties(self, payload: dict[str, Any], limit: int = 3) -> list[dict[str, Any]]:
        if not self.catalog:
            return []

        target_city = str(payload.get("city", "")).strip().lower()
        target_area = float(payload.get("area") or 0)
        target_beds = float(payload.get("bedrooms") or 0)

        def score(item: dict[str, Any]) -> tuple[int, float]:
            item_city = str(item.get("city", "")).strip().lower()
            city_penalty = 0 if (target_city and item_city == target_city) else 1
            item_area = float(item.get("area") or 0)
            item_beds = float(item.get("bedrooms") or 0)
            area_diff = abs(item_area - target_area) / max(target_area, 1.0)
            bed_diff = abs(item_beds - target_beds) * 0.25
            return (city_penalty, area_diff + bed_diff)

        ranked = sorted(self.catalog, key=score)
        return ranked[:limit]

    def feature_importances(self, top_n: int = 12) -> list[dict[str, Any]]:
        for key in ("xgboost", "random_forest", "decision_tree"):
            model = self.models.get(key)
            if model is None:
                continue

            estimator = model
            if hasattr(model, "named_steps"):
                for step_name in ("model", "regressor", "estimator"):
                    if step_name in model.named_steps:
                        estimator = model.named_steps[step_name]
                        break

            importances = getattr(estimator, "feature_importances_", None)
            if importances is None:
                continue

            names = getattr(estimator, "feature_names_in_", None)
            if names is None and hasattr(model, "feature_names_in_"):
                names = model.feature_names_in_
            if names is None:
                names = [f"feature_{i}" for i in range(len(importances))]

            rows = [
                {"feature": str(name), "importance": float(val)}
                for name, val in zip(names, importances)
            ]
            rows.sort(key=lambda r: abs(r["importance"]), reverse=True)
            return rows[:top_n]

        return []


registry = ModelRegistry()