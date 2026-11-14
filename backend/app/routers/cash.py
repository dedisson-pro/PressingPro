"""Caisse : ouverture, dépenses, fermeture et rapprochement par moyen de paiement."""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import schemas as s
from ..core import CASHIER, MANAGER, OWNER, get_db, require_roles, utcnow
from ..models import CashSession, Expense, Payment, User, audit
from .orders import METHOD_LABELS, open_session

router = APIRouter(tags=["caisse & dépenses"])
CASH_ROLES = (OWNER, MANAGER, CASHIER)


def expected_by_method(db: Session, session: CashSession) -> dict[str, int]:
    """Ce que la caisse DEVRAIT contenir, moyen par moyen."""
    expected = {m: 0 for m in METHOD_LABELS}
    for method, total in db.execute(
        select(Payment.method, func.sum(Payment.amount)).where(Payment.cash_session_id == session.id).group_by(Payment.method)
    ):
        expected[method] += total
    for method, total in db.execute(
        select(Expense.method, func.sum(Expense.amount)).where(Expense.cash_session_id == session.id).group_by(Expense.method)
    ):
        expected[method] -= total
    expected["especes"] += session.opening_float
    return expected


@router.post("/cash/open", response_model=s.CashSessionOut, status_code=201)
def open_cash(data: s.CashOpenIn, user: User = Depends(require_roles(*CASH_ROLES)), db: Session = Depends(get_db)):
    if open_session(db, user):
        raise HTTPException(409, "Une caisse est déjà ouverte")
    session = CashSession(
        organization_id=user.organization_id, branch_id=user.branch_id,
        opened_by=user.id, opening_float=data.opening_float,
    )
    db.add(session)
    db.flush()
    audit(db, user, "caisse_ouverte", "cash_session", session.id, data.opening_float)
    db.commit()
    return session


@router.get("/cash/current")
def current_cash(user: User = Depends(require_roles(*CASH_ROLES)), db: Session = Depends(get_db)):
    session = open_session(db, user)
    if not session:
        return {"open": False}
    out = {"open": True, "session": s.CashSessionOut.model_validate(session)}
    # L'employé qui compte sa caisse ne voit pas le montant attendu : il déclare à l'aveugle.
    if user.role in (OWNER, MANAGER):
        out["expected"] = expected_by_method(db, session)
    return out


@router.post("/cash/close", response_model=s.CashSessionOut)
def close_cash(data: s.CashCloseIn, user: User = Depends(require_roles(*CASH_ROLES)), db: Session = Depends(get_db)):
    session = open_session(db, user)
    if not session:
        raise HTTPException(409, "Aucune caisse ouverte")
    expected = expected_by_method(db, session)
    declared = {m: int(data.declared.get(m, 0)) for m in METHOD_LABELS}
    gaps = {m: declared[m] - expected[m] for m in METHOD_LABELS}
    session.expected, session.declared = expected, declared
    session.gap = sum(gaps.values())
    session.closed_at, session.closed_by = utcnow(), user.id
    audit(
        db, user, "caisse_fermee", "cash_session", session.id, session.gap,
        ecarts={m: g for m, g in gaps.items() if g}, attendu=sum(expected.values()), declare=sum(declared.values()),
    )
    db.commit()
    return session


@router.get("/cash/sessions", response_model=list[s.CashSessionOut])
def list_sessions(limit: int = Query(30, le=100), user: User = Depends(require_roles(OWNER, MANAGER)), db: Session = Depends(get_db)):
    return db.scalars(
        select(CashSession).where(CashSession.organization_id == user.organization_id)
        .order_by(CashSession.id.desc()).limit(limit)
    ).all()


# ---------------------------------------------------------------- dépenses
@router.post("/expenses", response_model=s.ExpenseOut, status_code=201)
def create_expense(data: s.ExpenseIn, user: User = Depends(require_roles(*CASH_ROLES)), db: Session = Depends(get_db)):
    session = open_session(db, user)
    exp = Expense(
        organization_id=user.organization_id, branch_id=user.branch_id, created_by=user.id,
        cash_session_id=session.id if session else None, **data.model_dump(),
    )
    db.add(exp)
    db.flush()
    audit(db, user, "depense", "expense", exp.id, -exp.amount, libelle=exp.label, methode=exp.method)
    db.commit()
    return exp


@router.get("/expenses", response_model=list[s.ExpenseOut])
def list_expenses(limit: int = Query(50, le=200), user: User = Depends(require_roles(OWNER, MANAGER)), db: Session = Depends(get_db)):
    return db.scalars(
        select(Expense).where(Expense.organization_id == user.organization_id).order_by(Expense.id.desc()).limit(limit)
    ).all()
