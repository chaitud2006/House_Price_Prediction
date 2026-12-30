import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

import pyotp
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from jose import JWTError, jwt
from passlib.context import CryptContext
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User

SECRET_KEY = os.getenv("JWT_SECRET_KEY", "change-me-in-production-hpi-secret")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440"))
TWO_FA_CHALLENGE_MINUTES = int(os.getenv("TWO_FA_CHALLENGE_MINUTES", "5"))
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")
TOTP_ISSUER = os.getenv("TOTP_ISSUER", "House Price Intelligence")
EXPOSE_DEV_RESET_CODE = os.getenv("EXPOSE_DEV_RESET_CODE", "true").lower() == "true"

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")

router = APIRouter(prefix="/auth", tags=["auth"])

_RESET_TOKENS: dict[str, dict] = {}


def _get_password_hash(user: User) -> str:
    return getattr(user, "password_hash", None) or getattr(user, "hashed_password", "")


def _set_password_hash(user: User, hashed: str) -> None:
    if hasattr(user, "password_hash"):
        user.password_hash = hashed
    if hasattr(user, "hashed_password"):
        user.hashed_password = hashed


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed: str) -> bool:
    if not hashed:
        return False
    return pwd_context.verify(plain_password, hashed)


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


def create_2fa_challenge_token(user: User) -> str:
    return create_access_token(
        {"sub": str(user.id), "role": user.role, "purpose": "2fa_challenge"},
        expires_delta=timedelta(minutes=TWO_FA_CHALLENGE_MINUTES),
    )


def _verify_totp(secret: Optional[str], code: str) -> bool:
    if not secret:
        return False
    cleaned = "".join(ch for ch in (code or "") if ch.isdigit())
    if len(cleaned) != 6:
        return False
    totp = pyotp.TOTP(secret)
    return bool(totp.verify(cleaned, valid_window=1))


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
        if payload.get("purpose") == "2fa_challenge":
            raise credentials_exception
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


# ---------- Schemas ----------

class RegisterRequest(BaseModel):
    name: str
    email: EmailStr
    phone: Optional[str] = None
    password: str


class ProfileUpdateRequest(BaseModel):
    name: str
    phone: Optional[str] = None


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    email: EmailStr
    token: str
    new_password: str


class GoogleAuthRequest(BaseModel):
    credential: str


class TwoFactorCodeRequest(BaseModel):
    code: str


class TwoFactorDisableRequest(BaseModel):
    password: Optional[str] = None
    code: Optional[str] = None


class TwoFactorLoginVerifyRequest(BaseModel):
    challenge_token: str
    code: str


class UserOut(BaseModel):
    id: int
    name: str
    email: str
    phone: Optional[str] = None
    role: str
    is_active: bool = True
    is_2fa_enabled: bool = False

    class Config:
        from_attributes = True


# ---------- Routes ----------

@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_user(payload: RegisterRequest, db: Session = Depends(get_db)):
    normalized_email = payload.email.strip().lower()
    if db.query(User).filter(User.email == normalized_email).first():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An account with this email already exists.",
        )

    clean_name = payload.name.strip()
    if not clean_name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Full name is required.")
    if len(payload.password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 6 characters.",
        )

    user = User(
        name=clean_name,
        email=normalized_email,
        phone=(payload.phone or "").strip() or None,
        role="user",
    )
    _set_password_hash(user, hash_password(payload.password))
    if hasattr(user, "is_active"):
        user.is_active = True

    db.add(user)
    db.commit()
    db.refresh(user)
    return {"message": "Account created successfully. Please sign in.", "email": user.email, "role": user.role}


@router.post("/login")
def login_user(
    form_data: OAuth2PasswordRequestForm = Depends(),
    name: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    normalized_email = form_data.username.strip().lower()
    user = db.query(User).filter(User.email == normalized_email).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="This user does not exist. Please create an account first.",
        )
    if getattr(user, "is_active", True) is False:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is deactivated. Contact an administrator.",
        )
    if not verify_password(form_data.password, _get_password_hash(user)):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if name and name.strip() and user.name.strip().lower() != name.strip().lower():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Full name does not match this account.",
        )

    if getattr(user, "is_2fa_enabled", False) and getattr(user, "totp_secret", None):
        return {
            "requires_2fa": True,
            "challenge_token": create_2fa_challenge_token(user),
            "token_type": "bearer",
            "role": user.role,
        }

    token = create_access_token({"sub": str(user.id), "role": user.role})
    return {"access_token": token, "token_type": "bearer", "role": user.role, "requires_2fa": False}


@router.post("/2fa/verify")
def verify_login_2fa(payload: TwoFactorLoginVerifyRequest, db: Session = Depends(get_db)):
    try:
        claims = jwt.decode(payload.challenge_token, SECRET_KEY, algorithms=[ALGORITHM])
        if claims.get("purpose") != "2fa_challenge":
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid 2FA challenge.")
        sub = claims.get("sub")
        if not sub:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid 2FA challenge.")
    except JWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="2FA challenge expired or invalid.")

    user = db.query(User).filter(User.id == int(sub)).first() if str(sub).isdigit() else None
    if not user or getattr(user, "is_active", True) is False:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User account unavailable.")

    if not _verify_totp(getattr(user, "totp_secret", None), payload.code):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid 2FA code.")

    token = create_access_token({"sub": str(user.id), "role": user.role})
    return {"access_token": token, "token_type": "bearer", "role": user.role}


@router.post("/2fa/setup")
def setup_2fa(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    secret = pyotp.random_base32()
    current_user.totp_secret = secret
    db.commit()
    db.refresh(current_user)

    otpauth_uri = pyotp.TOTP(secret).provisioning_uri(
        name=current_user.email,
        issuer_name=TOTP_ISSUER,
    )
    return {
        "secret": secret,
        "otpauth_uri": otpauth_uri,
        "is_2fa_enabled": bool(getattr(current_user, "is_2fa_enabled", False)),
    }


@router.post("/2fa/enable")
def enable_2fa(
    payload: TwoFactorCodeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    secret = getattr(current_user, "totp_secret", None)
    if not secret:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Run 2FA setup first.")
    if not _verify_totp(secret, payload.code):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid 6-digit code.")

    current_user.is_2fa_enabled = True
    db.commit()
    db.refresh(current_user)
    return {"message": "Two-factor authentication enabled.", "is_2fa_enabled": True}


@router.post("/2fa/disable")
def disable_2fa(
    payload: TwoFactorDisableRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verified = False
    if payload.password and verify_password(payload.password, _get_password_hash(current_user)):
        verified = True
    if payload.code and _verify_totp(getattr(current_user, "totp_secret", None), payload.code):
        verified = True

    if not verified:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide your current password or a valid 6-digit 2FA code to disable 2FA.",
        )

    current_user.is_2fa_enabled = False
    current_user.totp_secret = None
    db.commit()
    db.refresh(current_user)
    return {"message": "Two-factor authentication disabled.", "is_2fa_enabled": False}


@router.get("/me", response_model=UserOut)
def read_current_user(current_user: User = Depends(get_current_user)):
    return current_user


@router.patch("/me", response_model=UserOut)
@router.put("/me", response_model=UserOut)
def update_current_user_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    clean_name = payload.name.strip()
    if not clean_name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Full name is required.")

    current_user.name = clean_name
    if payload.phone is not None and hasattr(current_user, "phone"):
        current_user.phone = payload.phone.strip() or None
    db.commit()
    db.refresh(current_user)
    return current_user


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, _get_password_hash(current_user)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    if len(payload.new_password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be at least 6 characters.",
        )

    _set_password_hash(current_user, hash_password(payload.new_password))
    db.commit()
    return {"message": "Password changed successfully."}


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    normalized_email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == normalized_email).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No registered account found for this email.",
        )

    code = secrets.token_hex(3).upper()
    _RESET_TOKENS[normalized_email] = {
        "code": code,
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=15),
    }
    response = {"message": "Reset code generated. Valid for 15 minutes."}
    if EXPOSE_DEV_RESET_CODE:
        response["dev_reset_code"] = code
    return response


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    normalized_email = payload.email.strip().lower()
    record = _RESET_TOKENS.get(normalized_email)
    if not record or record["code"] != payload.token.strip().upper():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid reset code.")
    if datetime.now(timezone.utc) > record["expires_at"]:
        _RESET_TOKENS.pop(normalized_email, None)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Reset code has expired.")

    user = db.query(User).filter(User.email == normalized_email).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    _set_password_hash(user, hash_password(payload.new_password))
    db.commit()
    _RESET_TOKENS.pop(normalized_email, None)
    return {"message": "Password updated successfully. You can now sign in."}


@router.post("/google")
def google_sign_in(payload: GoogleAuthRequest, db: Session = Depends(get_db)):
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="Google Sign-In is not configured on the server (set GOOGLE_CLIENT_ID).",
        )

    try:
        from google.auth.transport import requests as google_requests
        from google.oauth2 import id_token as google_id_token

        claims = google_id_token.verify_oauth2_token(
            payload.credential,
            google_requests.Request(),
            GOOGLE_CLIENT_ID,
        )
    except Exception:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Google ID token.")

    email = (claims.get("email") or "").strip().lower()
    if not email:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Google account email is missing.")

    user = db.query(User).filter(User.email == email).first()
    if not user:
        user = User(
            name=(claims.get("name") or email.split("@")[0]).strip(),
            email=email,
            phone=None,
            role="user",
        )
        _set_password_hash(user, hash_password(secrets.token_urlsafe(32)))
        if hasattr(user, "is_active"):
            user.is_active = True
        db.add(user)
        db.commit()
        db.refresh(user)
    elif getattr(user, "is_active", True) is False:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is deactivated. Contact an administrator.",
        )

    if getattr(user, "is_2fa_enabled", False) and getattr(user, "totp_secret", None):
        return {
            "requires_2fa": True,
            "challenge_token": create_2fa_challenge_token(user),
            "token_type": "bearer",
            "role": user.role,
        }

    token = create_access_token({"sub": str(user.id), "role": user.role})
    return {"access_token": token, "token_type": "bearer", "role": user.role, "requires_2fa": False}