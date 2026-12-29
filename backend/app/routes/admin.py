import json
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from pydantic import BaseModel
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.auth import require_role
from app.database import get_db
from app.models import User

router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_role("admin"))],
)

ARTIFACTS_DIR = Path(__file__).resolve().parent.parent / "artifacts"


class UserStatusUpdate(BaseModel):
    is_active: bool


@router.get("/users")
def list_users(
    q: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(User)
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        query = query.filter(
            or_(
                User.name.ilike(pattern),
                User.email.ilike(pattern),
                User.role.ilike(pattern),
            )
        )
    users = query.order_by(User.id.asc()).all()
    return [
        {
            "id": u.id,
            "name": u.name,
            "email": u.email,
            "phone": getattr(u, "phone", None),
            "role": u.role,
            "is_active": bool(getattr(u, "is_active", True)),
        }
        for u in users
    ]


@router.patch("/users/{user_id}/status")
def set_user_status(
    user_id: int,
    payload: UserStatusUpdate,
    admin_user: User = Depends(require_role("admin")),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if target.id == admin_user.id and not payload.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot deactivate your own administrator account.",
        )

    target.is_active = bool(payload.is_active)
    db.commit()
    db.refresh(target)
    return {
        "id": target.id,
        "name": target.name,
        "email": target.email,
        "role": target.role,
        "is_active": bool(target.is_active),
    }


@router.get("/error-analysis")
def error_analysis():
    metrics_path = ARTIFACTS_DIR / "metrics.json"
    if not metrics_path.exists():
        return {"models": {}}
    return json.loads(metrics_path.read_text(encoding="utf-8"))


@router.get("/uploads")
def list_uploads():
    uploads_log = ARTIFACTS_DIR / "uploads.json"
    if not uploads_log.exists():
        return []
    return json.loads(uploads_log.read_text(encoding="utf-8"))


@router.post("/upload-csv")
async def upload_csv(
    file: UploadFile = File(...),
    admin_user: User = Depends(require_role("admin")),
):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Please upload a .csv file.")
    content = await file.read()
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    target = ARTIFACTS_DIR / "latest_dataset.csv"
    target.write_bytes(content)
    return {
        "message": "Dataset uploaded.",
        "filename": file.filename,
        "bytes": len(content),
        "uploaded_by": admin_user.email,
    }