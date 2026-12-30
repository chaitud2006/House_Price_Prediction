from contextlib import asynccontextmanager
import os

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.auth import ensure_phone_column, hash_password
from app.config import CORS_ORIGINS, DEFAULT_ADMIN_EMAIL, DEFAULT_ADMIN_PASSWORD
from app.database import Base, SessionLocal, engine
from app.models import User
from app.routes import admin, auth, feedback, predict

GITHUB_PAGES_ORIGIN = "https://chaitud2006.github.io"


def _normalize_origin(origin: str) -> str:
    return origin.strip().rstrip("/")


def _resolve_cors_origins() -> list[str]:
    defaults = [
        GITHUB_PAGES_ORIGIN,
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
    raw = CORS_ORIGINS
    if isinstance(raw, str):
        parsed = [_normalize_origin(o) for o in raw.split(",") if _normalize_origin(o)]
    elif isinstance(raw, (list, tuple, set)):
        parsed = [_normalize_origin(str(o)) for o in raw if _normalize_origin(str(o))]
    else:
        parsed = []

    env_extra = os.getenv("EXTRA_CORS_ORIGINS", "")
    if env_extra:
        parsed.extend(
            _normalize_origin(o) for o in env_extra.split(",") if _normalize_origin(o)
        )

    merged: list[str] = []
    for origin in [*parsed, *(_normalize_origin(d) for d in defaults)]:
        if origin and origin not in merged:
            merged.append(origin)
    return merged


ALLOWED_ORIGINS = _resolve_cors_origins()


def _seed_admin_and_schema() -> None:
    Base.metadata.create_all(bind=engine)
    ensure_phone_column()

    db = SessionLocal()
    try:
        admin_email = DEFAULT_ADMIN_EMAIL.strip().lower()
        existing = db.query(User).filter(User.email == admin_email).first()
        if not existing:
            admin_user = User(
                name="Admin",
                email=admin_email,
                password_hash=hash_password(DEFAULT_ADMIN_PASSWORD),
                role="admin",
                is_active=True,
            )
            db.add(admin_user)
            db.commit()
    finally:
        db.close()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    print("ALLOWED_CORS_ORIGINS:", ALLOWED_ORIGINS)
    _seed_admin_and_schema()
    yield


app = FastAPI(
    title="House Price Prediction API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    origin = _normalize_origin(request.headers.get("origin", ""))
    headers = {}
    if origin and origin in ALLOWED_ORIGINS:
        headers["Access-Control-Allow-Origin"] = origin
        headers["Access-Control-Allow-Credentials"] = "true"
    return JSONResponse(
        status_code=500,
        content={"detail": f"Internal server error: {exc}"},
        headers=headers,
    )


@app.get("/health")
def health():
    return {"status": "ok"}


app.include_router(auth.router)
app.include_router(predict.router)
app.include_router(admin.router)
app.include_router(feedback.router)
