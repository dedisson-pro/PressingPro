"""Mode Patron : chiffres du jour, alertes, évolution du CA, équipe, journal d'audit."""
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core import MANAGER, OWNER, get_db, require_roles, utcnow
from ..models import AuditLog, CashSession, Expense, Order, Payment, User
from .orders import METHOD_LABELS, fcfa

router = APIRouter(tags=["mode patron"])
BOSS = (OWNER, MANAGER)


def _bounds(day: date | None):
    day = day or utcnow().date()
    start = datetime(day.year, day.month, day.day)
    return start, start + timedelta(days=1)


def _sum(db: Session, col, *where) -> int:
    return db.scalar(select(func.coalesce(func.sum(col), 0)).where(*where))


def _count(db: Session, model, *where) -> int:
    return db.scalar(select(func.count(model.id)).where(*where))


@router.get("/dashboard/today")
def today(day: date | None = None, user: User = Depends(require_roles(*BOSS)), db: Session = Depends(get_db)):
    org, now = user.organization_id, utcnow()
    start, end = _bounds(day)
    o_day = (Order.organization_id == org, Order.created_at >= start, Order.created_at < end, Order.status != "annule")
    p_day = (Payment.organization_id == org, Payment.created_at >= start, Payment.created_at < end)
    a_day = (AuditLog.organization_id == org, AuditLog.created_at >= start, AuditLog.created_at < end)
    live = (Order.organization_id == org, Order.status != "annule")

    revenue = _sum(db, Order.total, *o_day)
    orders = _count(db, Order, *o_day)
    collected = _sum(db, Payment.amount, *p_day)
    expenses = _sum(db, Expense.amount, Expense.organization_id == org, Expense.created_at >= start, Expense.created_at < end)
    unpaid_total = _sum(db, Order.total - Order.paid_amount, *live)
    by_method = {m: 0 for m in METHOD_LABELS}
    for method, total in db.execute(select(Payment.method, func.sum(Payment.amount)).where(*p_day).group_by(Payment.method)):
        by_method[method] = total

    # ---- alertes
    late = _count(db, Order, *live, Order.status.in_(["recu", "en_traitement"]), Order.due_date < now)
    waiting = _count(db, Order, *live, Order.status == "pret", Order.ready_at < now - timedelta(days=7))
    debtors = db.scalar(
        select(func.count(func.distinct(Order.customer_id))).where(*live, Order.paid_amount < Order.total)
    )
    gone_unpaid = _sum(db, Order.total - Order.paid_amount, *live, Order.status == "retire")

    def audit_stat(action):
        return db.execute(
            select(func.count(AuditLog.id), func.coalesce(func.sum(AuditLog.amount), 0)).where(*a_day, AuditLog.action == action)
        ).one()

    alerts = []

    def alert(kind, severity, count, message, amount=None):
        if count:
            alerts.append({"type": kind, "severity": severity, "count": count, "amount": amount, "message": message})

    for sess in db.scalars(
        select(CashSession).where(CashSession.organization_id == org, CashSession.closed_at >= start,
                                  CashSession.closed_at < end, CashSession.gap != 0)
    ):
        who = db.get(User, sess.closed_by).full_name
        alert("ecart_caisse", "high", 1, f"Écart de caisse de {fcfa(sess.gap)} (fermée par {who})", sess.gap)
    n, amt = audit_stat("commande_annulee")
    alert("annulations", "high", n, f"{n} commande(s) annulée(s) aujourd'hui ({fcfa(amt)})", amt)
    n, amt = audit_stat("remboursement")
    alert("remboursements", "high", n, f"{n} remboursement(s) aujourd'hui ({fcfa(-amt)})", -amt)
    n, amt = audit_stat("reduction")
    alert("reductions", "medium", n, f"{n} réduction(s) accordée(s) aujourd'hui ({fcfa(-amt)})", -amt)
    n, _ = audit_stat("prix_hors_tarif")
    alert("prix_hors_tarif", "medium", n, f"{n} commande(s) avec un prix différent du tarif")
    alert("retard", "medium", late, f"{late} commande(s) en retard")
    alert("non_retirees", "low", waiting, f"{waiting} commande(s) prête(s) non retirée(s) depuis plus de 7 jours")
    alert("retraits_impayes", "medium", 1 if gone_unpaid else 0,
          f"{fcfa(gone_unpaid)} dus sur des commandes déjà retirées", gone_unpaid)
    alert("impayes", "low", debtors, f"{debtors} client(s) n'ont pas tout payé ({fcfa(unpaid_total)})", unpaid_total)

    status_counts = dict(
        db.execute(select(Order.status, func.count(Order.id)).where(Order.organization_id == org).group_by(Order.status)).all()
    )
    return {
        "date": start.date(),
        "revenue": revenue,  # CA = commandes enregistrées ce jour
        "orders": orders,
        "average_basket": revenue // orders if orders else 0,
        "collected": collected,  # argent réellement entré ce jour (remboursements déduits)
        "collected_by_method": by_method,
        "expenses": expenses,
        "estimated_profit": collected - expenses,
        "unpaid_total": unpaid_total,  # tout ce qui reste dû, toutes dates confondues
        "orders_by_status": status_counts,
        "alerts": alerts,
    }


@router.get("/dashboard/revenue")
def revenue_series(days: int = Query(7, ge=1, le=90), user: User = Depends(require_roles(*BOSS)), db: Session = Depends(get_db)):
    org = user.organization_id
    start, _ = _bounds(utcnow().date() - timedelta(days=days - 1))
    series = {(start + timedelta(days=i)).date(): {"revenue": 0, "collected": 0, "orders": 0} for i in range(days)}
    for created, total in db.execute(
        select(Order.created_at, Order.total).where(Order.organization_id == org, Order.created_at >= start, Order.status != "annule")
    ):
        series[created.date()]["revenue"] += total
        series[created.date()]["orders"] += 1
    for created, amount in db.execute(
        select(Payment.created_at, Payment.amount).where(Payment.organization_id == org, Payment.created_at >= start)
    ):
        series[created.date()]["collected"] += amount
    return [{"date": d, **v} for d, v in series.items()]


@router.get("/dashboard/team")
def team(day: date | None = None, user: User = Depends(require_roles(OWNER)), db: Session = Depends(get_db)):
    """Performance par employé sur la journée : commandes créées, argent encaissé, actions sensibles."""
    org = user.organization_id
    start, end = _bounds(day)
    rows = {
        u.id: {"user_id": u.id, "name": u.full_name, "role": u.role, "orders": 0, "revenue": 0, "collected": 0, "sensitive_actions": 0}
        for u in db.scalars(select(User).where(User.organization_id == org))
    }
    for uid, n, total in db.execute(
        select(Order.created_by, func.count(Order.id), func.sum(Order.total))
        .where(Order.organization_id == org, Order.created_at >= start, Order.created_at < end, Order.status != "annule")
        .group_by(Order.created_by)
    ):
        rows[uid]["orders"], rows[uid]["revenue"] = n, total
    for uid, total in db.execute(
        select(Payment.received_by, func.sum(Payment.amount))
        .where(Payment.organization_id == org, Payment.created_at >= start, Payment.created_at < end)
        .group_by(Payment.received_by)
    ):
        rows[uid]["collected"] = total
    sensitive = ["reduction", "prix_hors_tarif", "commande_annulee", "remboursement", "retrait_avec_impaye"]
    for uid, n in db.execute(
        select(AuditLog.user_id, func.count(AuditLog.id))
        .where(AuditLog.organization_id == org, AuditLog.created_at >= start, AuditLog.created_at < end, AuditLog.action.in_(sensitive))
        .group_by(AuditLog.user_id)
    ):
        rows[uid]["sensitive_actions"] = n
    return list(rows.values())


@router.get("/audit-logs")
def audit_logs(
    day: date | None = None,
    user_id: int | None = None,
    action: str | None = None,
    limit: int = Query(100, le=500),
    offset: int = 0,
    user: User = Depends(require_roles(OWNER)),
    db: Session = Depends(get_db),
):
    """Qui a fait quoi, quand, sur quelle commande. Lecture seule : aucun endpoint ne modifie ce journal."""
    stmt = select(AuditLog).where(AuditLog.organization_id == user.organization_id)
    if day:
        start, end = _bounds(day)
        stmt = stmt.where(AuditLog.created_at >= start, AuditLog.created_at < end)
    if user_id:
        stmt = stmt.where(AuditLog.user_id == user_id)
    if action:
        stmt = stmt.where(AuditLog.action == action)
    logs = db.scalars(stmt.order_by(AuditLog.id.desc()).limit(limit).offset(offset)).all()
    return [
        {"id": l.id, "at": l.created_at, "user_id": l.user_id, "user": l.user.full_name, "action": l.action,
         "entity": l.entity, "entity_id": l.entity_id, "amount": l.amount, "details": l.details}
        for l in logs
    ]
