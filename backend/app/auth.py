import os
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import engine, get_db
from app.models import User

SECRET_KEY = os.getenv("JWT_SECRET_KEY", "change-me-in-production-hpi-secret")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440"))

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    if not hashed_password:
        return False
    return pwd_context.verify(plain_password, hashed_password)


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


def ensure_auth_columns() -> None:
    """Safely ensures auth and 2FA columns exist on an existing `users` table."""
    try:
        with engine.begin() as conn:
            dialect = conn.dialect.name
            if dialect == "sqlite":
                cols = {row[1] for row in conn.execute(text("PRAGMA table_info(users)"))}
                if cols and "phone" not in cols:
                    conn.execute(text("ALTER TABLE users ADD COLUMN phone VARCHAR"))
                if cols and "is_active" not in cols:
                    conn.execute(
                        text("ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT 1")
                    )
                if cols and "totp_secret" not in cols:
                    conn.execute(text("ALTER TABLE users ADD COLUMN totp_secret VARCHAR(128)"))
                if cols and "is_2fa_enabled" not in cols:
                    conn.execute(
                        text("ALTER TABLE users ADD COLUMN is_2fa_enabled BOOLEAN NOT NULL DEFAULT 0")
                    )
            elif dialect in ("postgresql", "mysql"):
                conn.execute(
                    text("ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(64)")
                )
                conn.execute(
                    text(
                        "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE"
                    )
                )
                conn.execute(
                    text("ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret VARCHAR(128)")
                )
                conn.execute(
                    text(
                        "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_2fa_enabled BOOLEAN NOT NULL DEFAULT FALSE"
                    )
                )
    except Exception:
        pass


def ensure_phone_column() -> None:
    """Startup hook imported by app.main."""
    ensure_auth_columns()


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        sub = payload.get("sub")
        if not sub:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    user = db.query(User).filter(User.id == int(sub)).first() if str(sub).isdigit() else None
    if not user:
        user = db.query(User).filter(User.email == str(sub).lower()).first()
    if not user:
        raise credentials_exception

    if getattr(user, "is_active", True) is False:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been deactivated. Contact an administrator.",
        )
    return user


def require_role(*allowed_roles: str):
    """FastAPI dependency enforcing RBAC roles (e.g., `Depends(require_role("admin"))`)."""
    normalized_roles = {r.lower() for r in allowed_roles}

    def _role_checker(current_user: User = Depends(get_current_user)) -> User:
        role = (getattr(current_user, "role", "") or "").lower()
        if normalized_roles and role not in normalized_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Administrator privileges are required for this action.",
            )
        return current_user

    return _role_checker