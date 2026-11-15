import secrets

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import schemas as s
from ..core import (
    OWNER,
    create_token,
    decode_token,
    get_current_user,
    get_db,
    get_owned,
    hash_password,
    normalize_phone,
    require_roles,
    verify_password,
)
from ..models import Branch, Organization, Service, User, audit

router = APIRouter(tags=["auth & équipe"])

# Catalogue de départ : le patron ajuste ses prix, il ne part pas d'une page vide.
DEFAULT_SERVICES = [
    ("Chemise", 1000), ("Pantalon", 1000), ("Robe", 2000), ("Jupe", 1000),
    ("Veste", 2000), ("Costume 2 pièces", 3000), ("Boubou / Bazin", 3000),
    ("Pagne (complet)", 2500), ("Drap", 1500), ("Couette", 5000), ("Rideau (m²)", 1000),
]


def _tokens(user: User) -> s.TokenOut:
    return s.TokenOut(
        access_token=create_token(user.id, user.organization_id, user.role, "access"),
        refresh_token=create_token(user.id, user.organization_id, user.role, "refresh"),
        user=s.UserOut.model_validate(user),
    )


@router.post("/auth/register", response_model=s.TokenOut, status_code=201)
def register(data: s.RegisterIn, db: Session = Depends(get_db)):
    """Inscription d'un pressing : crée l'organisation, la boutique, le propriétaire et un catalogue de départ."""
    phone = normalize_phone(data.phone)
    if db.scalar(select(User).where(User.phone == phone)):
        raise HTTPException(409, "Ce numéro est déjà utilisé")
    org = Organization(name=data.pressing_name, phone=phone, address=data.pressing_address)
    db.add(org)
    db.flush()
    branch = Branch(organization_id=org.id, name="Boutique principale", address=data.pressing_address)
    db.add(branch)
    db.flush()
    owner = User(
        organization_id=org.id, branch_id=branch.id, full_name=data.owner_name,
        phone=phone, password_hash=hash_password(data.password), role=OWNER,
    )
    db.add(owner)
    db.add_all(Service(organization_id=org.id, name=n, price=p) for n, p in DEFAULT_SERVICES)
    db.commit()
    return _tokens(owner)


@router.post("/auth/login", response_model=s.TokenOut)
def login(data: s.LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.phone == normalize_phone(data.phone)))
    if not user or not user.is_active or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Numéro ou mot de passe incorrect")
    return _tokens(user)


@router.post("/auth/refresh", response_model=s.TokenOut)
def refresh(data: s.RefreshIn, db: Session = Depends(get_db)):
    payload = decode_token(data.refresh_token, "refresh")
    user = db.get(User, int(payload["sub"]))
    if not user or not user.is_active:
        raise HTTPException(401, "Compte désactivé ou introuvable")
    return _tokens(user)


@router.get("/auth/me", response_model=s.UserOut)
def me(user: User = Depends(get_current_user)):
    return user


# ---------------------------------------------------------------- mots de passe
_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # sans 0/O ni 1/I : se recopie sans erreur


def _clean_code(code: str) -> str:
    return "".join(c for c in code.upper() if c.isalnum())


@router.post("/auth/change-password", status_code=204)
def change_password(data: s.ChangePasswordIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(400, "Mot de passe actuel incorrect")
    user.password_hash = hash_password(data.new_password)
    audit(db, user, "mot_de_passe_change", "user", user.id)
    db.commit()


@router.post("/auth/recovery-code")
def new_recovery_code(user: User = Depends(require_roles(OWNER)), db: Session = Depends(get_db)):
    """Génère un code de secours, affiché une seule fois. Un nouveau code annule le précédent."""
    raw = "".join(secrets.choice(_ALPHABET) for _ in range(12))
    user.recovery_hash = hash_password(raw)
    audit(db, user, "code_secours_genere", "user", user.id)
    db.commit()
    return {"recovery_code": "-".join(raw[i:i + 4] for i in (0, 4, 8))}


@router.post("/auth/reset-password", status_code=204)
def reset_password(data: s.ResetPasswordIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.phone == normalize_phone(data.phone)))
    ok = bool(user and user.is_active and user.recovery_hash and verify_password(_clean_code(data.recovery_code), user.recovery_hash))
    if not ok:
        raise HTTPException(400, "Numéro ou code de secours incorrect")
    user.password_hash = hash_password(data.new_password)
    user.recovery_hash = None  # usage unique : il faudra en générer un nouveau
    audit(db, user, "mot_de_passe_reinitialise", "user", user.id, moyen="code de secours")
    db.commit()


# ---------------------------------------------------------------- équipe (propriétaire uniquement)
@router.get("/users", response_model=list[s.UserOut])
def list_users(user: User = Depends(require_roles(OWNER)), db: Session = Depends(get_db)):
    return db.scalars(
        select(User).where(User.organization_id == user.organization_id).order_by(User.id)
    ).all()


@router.post("/users", response_model=s.UserOut, status_code=201)
def create_user(data: s.UserCreate, user: User = Depends(require_roles(OWNER)), db: Session = Depends(get_db)):
    phone = normalize_phone(data.phone)
    if db.scalar(select(User).where(User.phone == phone)):
        raise HTTPException(409, "Ce numéro est déjà utilisé")
    new = User(
        organization_id=user.organization_id, branch_id=user.branch_id, full_name=data.full_name,
        phone=phone, password_hash=hash_password(data.password), role=data.role,
    )
    db.add(new)
    db.flush()
    audit(db, user, "employe_cree", "user", new.id, nom=new.full_name, role=new.role)
    db.commit()
    return new


@router.patch("/users/{user_id}", response_model=s.UserOut)
def update_user(user_id: int, data: s.UserUpdate, user: User = Depends(require_roles(OWNER)), db: Session = Depends(get_db)):
    target = get_owned(db, User, user_id, user)
    if target.role == OWNER:
        raise HTTPException(400, "Le compte propriétaire ne se modifie pas ici")
    changes = data.model_dump(exclude_unset=True)
    if "password" in changes:
        target.password_hash = hash_password(changes.pop("password"))
        changes["mot_de_passe"] = "réinitialisé"
    for key in ("full_name", "role", "is_active"):
        if key in changes:
            setattr(target, key, changes[key])
    audit(db, user, "employe_modifie", "user", target.id, **changes)
    db.commit()
    return target
