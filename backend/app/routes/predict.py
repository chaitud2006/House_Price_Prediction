import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.ml_service import registry
from app.models import PredictionHistory, User

router = APIRouter(tags=["predictions"])


class PropertyInput(BaseModel):
    model: str = Field(default="xgboost")
    city: str
    locality: str
    postal_code: str = ""
    area: float = Field(..., gt=0)
    bedrooms: int = Field(..., ge=1)
    bathrooms: float = Field(..., ge=1)
    floors: int = Field(default=1, ge=1)
    property_type: str = "Apartment"
    parking: str = "Yes"
    furnishing: str = "Semi-Furnished"
    balconies: int = Field(default=1, ge=0)
    garden: str = "No"


@router.post("/predict")
def predict_price(
    payload: PropertyInput,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    model_key = payload.model.strip().lower()
    if model_key not in registry.models:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown model '{payload.model}'. Available: {list(registry.models.keys())}",
        )

    features = payload.model_dump(exclude={"model"})
    predicted_price = registry.predict(model_key, features)

    record = PredictionHistory(
        user_id=current_user.id,
        model_used=model_key,
        input_json=json.dumps(features),
        predicted_price=predicted_price,
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    # Simple similarity match by city + closest area from catalog.json
    similar = [
        item for item in registry.catalog
        if str(item.get("city", "")).lower() == payload.city.lower()
    ]
    similar.sort(key=lambda row: abs(float(row.get("area", 0)) - payload.area))

    return {
        "id": record.id,
        "model_used": model_key,
        "predicted_price": predicted_price,
        "similar_properties": similar[:3],
    }


@router.get("/history")
def prediction_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(PredictionHistory)
        .filter(PredictionHistory.user_id == current_user.id)
        .order_by(PredictionHistory.created_at.desc())
        .limit(50)
        .all()
    )
    return [
        {
            "id": r.id,
            "model_used": r.model_used,
            "predicted_price": r.predicted_price,
            "input": json.loads(r.input_json),
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.get("/models/metrics")
def model_metrics():
    return registry.metrics


@router.get("/analysis/features")
def feature_analysis(model: Optional[str] = Query(default="xgboost")):
    models_data = registry.metrics.get("models", {})
    key = (model or "xgboost").lower()
    if key not in models_data:
        raise HTTPException(status_code=404, detail="Model metrics not found")
    return {
        "model": key,
        "top_features": models_data[key].get("top_features", []),
    }
    from fastapi import APIRouter
from app.ml_service import registry

@router.get("/analysis/features")
def get_analysis_features():
    return {"features": registry.feature_importances()}