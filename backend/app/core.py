"""Configuration, base de données, sécurité et dépendances communes."""
import os
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import create_engine
from sqlalchemy.pool import NullPool
from sqlalchemy.orm import Session, sessionmaker

# ---------------------------------------------------------------- config
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./pressingpro.db")
# Render / Supabase / Neon donnent "postgres://" ou "postgresql://"
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql+psycopg://", 1)
elif DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+psycopg://", 1)

SECRET_KEY = os.getenv("SECRET_KEY", "dev-only-change-me-in-production-please-32b")
ACCESS_TOKEN_MINUTES = int(os.getenv("ACCESS_TOKEN_MINUTES", "60"))
REFRESH_TOKEN_DAYS = int(os.getenv("REFRESH_TOKEN_DAYS", "30"))
PUBLIC_BASE_URL = os.getenv("PUBLIC_BASE_URL", "http://localhost:3000")
CORS_ORIGINS = os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
DEFAULT_COUNTRY_CODE = os.getenv("DEFAULT_COUNTRY_CODE", "225")  # Côte d'Ivoire

# ---------------------------------------------------------------- database
_is_sqlite = DATABASE_URL.startswith("sqlite")
if _is_sqlite:
    engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
else:
    # Hébergement sans serveur (Vercel) + pooler Supabase : pas de pool côté application,
    # et pas de requêtes préparées (le pooler en mode transaction ne les supporte pas).
    engine = create_engine(DATABASE_URL, poolclass=NullPool, connect_args={"prepare_threshold": None})
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def utcnow() -> datetime:
    """UTC naïf. Abidjan est en UTC+0 toute l'année : l'heure stockée = l'heure locale."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


# ---------------------------------------------------------------- sécurité
def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode(), hashed.encode())
    except ValueError:
        return False


def create_token(user_id: int, org_id: int, role: str, kind: str) -> str:
    delta = (
        timedelta(minutes=ACCESS_TOKEN_MINUTES)
        if kind == "access"
        else timedelta(days=REFRESH_TOKEN_DAYS)
    )
    payload = {
        "sub": str(user_id),
        "org": org_id,
        "role": role,
        "kind": kind,
        "exp": datetime.now(timezone.utc) + delta,
    }
    return jwt.encode(payload, SECRET_KEY, algorithm="HS256")


def decode_token(token: str, kind: str) -> dict:
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expirée ou invalide")
    if payload.get("kind") != kind:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Type de jeton invalide")
    return payload


def normalize_phone(raw: str) -> str:
    """'07 12 34 56 78' -> '+2250712345678' (numéros ivoiriens à 10 chiffres)."""
    digits = "".join(c for c in raw if c.isdigit())
    if digits.startswith("00"):
        digits = digits[2:]
    if len(digits) == 10:
        digits = DEFAULT_COUNTRY_CODE + digits
    if len(digits) < 8:
        raise HTTPException(422, "Numéro de téléphone invalide")
    return "+" + digits


# ---------------------------------------------------------------- dépendances
_bearer = HTTPBearer(auto_error=False)

OWNER, MANAGER, EMPLOYEE, CASHIER = "owner", "manager", "employee", "cashier"
ROLES = (OWNER, MANAGER, EMPLOYEE, CASHIER)


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db),
):
    from .models import User

    if creds is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Authentification requise")
    payload = decode_token(creds.credentials, "access")
    user = db.get(User, int(payload["sub"]))
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Compte désactivé ou introuvable")
    return user


def require_roles(*roles: str):
    def checker(user=Depends(get_current_user)):
        if user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Action non autorisée pour votre rôle")
        return user

    return checker


def get_owned(db: Session, model, obj_id: int, user):
    """Charge un objet en garantissant qu'il appartient à l'organisation de l'utilisateur."""
    obj = db.get(model, obj_id)
    if obj is None or obj.organization_id != user.organization_id:
        raise HTTPException(404, "Introuvable")
    return obj
