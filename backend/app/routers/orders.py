"""Commandes, paiements, remboursements, annulations, messages WhatsApp, suivi public."""
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from .. import schemas as s
from ..core import (
    CASHIER, EMPLOYEE, MANAGER, OWNER, PUBLIC_BASE_URL,
    get_current_user, get_db, get_owned, require_roles, utcnow,
)
from ..models import CashSession, Customer, Order, OrderItem, Organization, Payment, Service, User, audit
from .catalog import get_or_create_customer

router = APIRouter(tags=["commandes & paiements"])

FLOW = ["recu", "en_traitement", "pret", "retire"]
METHOD_LABELS = {
    "especes": "Espèces", "orange_money": "Orange Money", "mtn_momo": "MTN MoMo",
    "moov_money": "Moov Money", "wave": "Wave",
}


def fcfa(n: int) -> str:
    return f"{n:,}".replace(",", " ") + " FCFA"


def open_session(db: Session, user: User) -> CashSession | None:
    return db.scalar(
        select(CashSession).where(
            CashSession.organization_id == user.organization_id,
            CashSession.branch_id == user.branch_id,
            CashSession.closed_at.is_(None),
        )
    )


def _next_number(db: Session, org_id: int) -> str:
    # Verrou de ligne sous PostgreSQL : deux commandes simultanées n'auront jamais le même numéro.
    org = db.execute(select(Organization).where(Organization.id == org_id).with_for_update()).scalar_one()
    org.order_seq += 1
    return f"CMD-{utcnow().year}-{org.order_seq:06d}"


def _add_payment(db: Session, user: User, order: Order, amount: int, method: str, kind="paiement", reason=None, client_uuid=None) -> Payment:
    session = open_session(db, user)
    pay = Payment(
        organization_id=order.organization_id, branch_id=order.branch_id, order_id=order.id,
        cash_session_id=session.id if session else None, received_by=user.id,
        amount=amount, method=method, kind=kind, reason=reason, client_uuid=client_uuid,
    )
    db.add(pay)
    order.paid_amount += amount
    db.flush()
    audit(
        db, user, "paiement_enregistre" if kind == "paiement" else "remboursement", "order", order.id, amount,
        numero=order.number, methode=method, motif=reason, hors_caisse=session is None,
    )
    return pay


# ---------------------------------------------------------------- création
@router.post("/orders", response_model=s.OrderOut, status_code=201)
def create_order(data: s.OrderIn, user: User = Depends(require_roles(OWNER, MANAGER, EMPLOYEE)), db: Session = Depends(get_db)):
    org_id = user.organization_id
    if data.client_uuid:  # rejouée après une coupure réseau : on renvoie la commande déjà créée
        existing = db.scalar(select(Order).where(Order.organization_id == org_id, Order.client_uuid == data.client_uuid))
        if existing:
            return existing

    if data.customer_id:
        customer = get_owned(db, Customer, data.customer_id, user)
    elif data.customer:
        customer = get_or_create_customer(db, org_id, data.customer)
    else:
        raise HTTPException(422, "Client requis (customer_id ou customer)")

    items, overrides = [], []
    for it in data.items:
        if it.service_id:
            svc = get_owned(db, Service, it.service_id, user)
            price = svc.price if it.unit_price is None else it.unit_price
            label = it.label or svc.name
            if price != svc.price:
                overrides.append({"article": svc.name, "tarif": svc.price, "applique": price})
        else:
            if not it.label or it.unit_price is None:
                raise HTTPException(422, "Article libre : libellé et prix requis")
            label, price = it.label, it.unit_price
            overrides.append({"article": label, "tarif": None, "applique": price})
        items.append(
            OrderItem(organization_id=org_id, service_id=it.service_id, label=label,
                      unit_price=price, quantity=it.quantity, line_total=price * it.quantity)
        )

    subtotal = sum(i.line_total for i in items)
    if data.discount > subtotal:
        raise HTTPException(422, "La réduction dépasse le montant de la commande")
    total = subtotal - data.discount
    if data.initial_payment and data.initial_payment.amount > total:
        raise HTTPException(422, "L'acompte dépasse le total de la commande")

    order = Order(
        organization_id=org_id, branch_id=user.branch_id, customer_id=customer.id, created_by=user.id,
        number=_next_number(db, org_id), client_uuid=data.client_uuid, subtotal=subtotal,
        discount=data.discount, total=total, due_date=data.due_date, notes=data.notes, items=items,
    )
    db.add(order)
    db.flush()
    audit(db, user, "commande_creee", "order", order.id, total, numero=order.number, client=customer.full_name)
    if data.discount:
        audit(db, user, "reduction", "order", order.id, -data.discount, numero=order.number)
    if overrides:
        audit(db, user, "prix_hors_tarif", "order", order.id, numero=order.number, lignes=overrides)
    if data.initial_payment:
        p = data.initial_payment
        _add_payment(db, user, order, p.amount, p.method, client_uuid=p.client_uuid)
    db.commit()
    db.refresh(order)
    return order


# ---------------------------------------------------------------- lecture
@router.get("/orders", response_model=list[s.OrderOut])
def list_orders(
    status: s.Status | None = None,
    q: str | None = None,
    unpaid: bool = False,
    late: bool = False,
    limit: int = Query(50, le=200),
    offset: int = 0,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(Order).where(Order.organization_id == user.organization_id)
    if status:
        stmt = stmt.where(Order.status == status)
    if unpaid:
        stmt = stmt.where(Order.status != "annule", Order.paid_amount < Order.total)
    if late:
        stmt = stmt.where(Order.status.in_(["recu", "en_traitement"]), Order.due_date < utcnow())
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.join(Customer, Customer.id == Order.customer_id).where(
            or_(Order.number.ilike(like), Customer.full_name.ilike(like), Customer.phone.like(like))
        )
    return db.scalars(stmt.order_by(Order.id.desc()).limit(limit).offset(offset)).all()


@router.get("/orders/{order_id}", response_model=s.OrderOut)
def get_order(order_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return get_owned(db, Order, order_id, user)


# ---------------------------------------------------------------- cycle de vie
@router.post("/orders/{order_id}/status", response_model=s.OrderOut)
def change_status(order_id: int, data: s.StatusIn, user: User = Depends(require_roles(OWNER, MANAGER, EMPLOYEE)), db: Session = Depends(get_db)):
    order = get_owned(db, Order, order_id, user)
    if order.status in ("annule", "retire"):
        raise HTTPException(409, "Cette commande est clôturée")
    old_i, new_i = FLOW.index(order.status), FLOW.index(data.status)
    if new_i <= old_i:
        # Retour en arrière = action sensible, réservée et tracée
        if user.role not in (OWNER, MANAGER):
            raise HTTPException(403, "Seul un responsable peut faire reculer une commande")
        if new_i == old_i:
            return order
    previous = order.status
    order.status = data.status
    now = utcnow()
    if data.status == "pret":
        order.ready_at = now
    if data.status == "retire":
        order.picked_up_at = now
        order.ready_at = order.ready_at or now
        if order.balance > 0:
            audit(db, user, "retrait_avec_impaye", "order", order.id, order.balance, numero=order.number)
    audit(db, user, "statut_change", "order", order.id, numero=order.number, avant=previous, apres=data.status)
    db.commit()
    return order


@router.post("/orders/{order_id}/payments", response_model=s.OrderOut, status_code=201)
def add_payment(order_id: int, data: s.PaymentIn, user: User = Depends(require_roles(OWNER, MANAGER, EMPLOYEE, CASHIER)), db: Session = Depends(get_db)):
    order = get_owned(db, Order, order_id, user)
    if data.client_uuid and db.scalar(
        select(Payment).where(Payment.organization_id == user.organization_id, Payment.client_uuid == data.client_uuid)
    ):
        return order
    if order.status == "annule":
        raise HTTPException(409, "Commande annulée")
    if data.amount > order.balance:
        raise HTTPException(422, f"Le montant dépasse le reste à payer ({fcfa(order.balance)})")
    _add_payment(db, user, order, data.amount, data.method, client_uuid=data.client_uuid)
    db.commit()
    db.refresh(order)
    return order


@router.post("/orders/{order_id}/refund", response_model=s.OrderOut, status_code=201)
def refund(order_id: int, data: s.RefundIn, user: User = Depends(require_roles(OWNER, MANAGER)), db: Session = Depends(get_db)):
    order = get_owned(db, Order, order_id, user)
    if data.amount > order.paid_amount:
        raise HTTPException(422, "Le remboursement dépasse le montant encaissé")
    _add_payment(db, user, order, -data.amount, data.method, kind="remboursement", reason=data.reason)
    db.commit()
    db.refresh(order)
    return order


@router.post("/orders/{order_id}/cancel", response_model=s.OrderOut)
def cancel(order_id: int, data: s.CancelIn, user: User = Depends(require_roles(OWNER, MANAGER)), db: Session = Depends(get_db)):
    order = get_owned(db, Order, order_id, user)
    if order.status in ("annule", "retire"):
        raise HTTPException(409, "Cette commande est clôturée")
    if order.paid_amount > 0:
        raise HTTPException(409, f"Remboursez d'abord les {fcfa(order.paid_amount)} encaissés")
    order.status, order.cancelled_at, order.cancel_reason = "annule", utcnow(), data.reason
    audit(db, user, "commande_annulee", "order", order.id, order.total, numero=order.number, motif=data.reason)
    db.commit()
    return order


# ---------------------------------------------------------------- WhatsApp (lien wa.me, sans API Meta)
def _message(order: Order, org_name: str, event: str) -> str:
    link = f"{PUBLIC_BASE_URL}/suivi/{order.public_token}"
    first = order.customer.full_name.split()[0]
    if event == "created":
        lines = "\n".join(f"• {i.quantity} × {i.label} — {fcfa(i.line_total)}" for i in order.items)
        due = f"\nPrêt le : {order.due_date:%d/%m/%Y}" if order.due_date else ""
        return (
            f"Bonjour {first}, {org_name} a bien reçu vos vêtements.\n\n"
            f"Commande {order.number}\n{lines}\n\nTotal : {fcfa(order.total)}\n"
            f"Payé : {fcfa(order.paid_amount)}\nReste à payer : {fcfa(order.balance)}{due}\n\nSuivi : {link}"
        )
    if event == "ready":
        rest = f" Reste à payer : {fcfa(order.balance)}." if order.balance > 0 else ""
        return f"Bonjour {first}, votre commande {order.number} est prête chez {org_name}.{rest}\n\nSuivi : {link}"
    if event == "pickup_reminder":
        return f"Bonjour {first}, votre commande {order.number} vous attend chez {org_name}. Merci de passer la retirer."
    return f"Bonjour {first}, il reste {fcfa(order.balance)} à régler sur votre commande {order.number} chez {org_name}. Merci !"


@router.get("/orders/{order_id}/whatsapp")
def whatsapp_link(
    order_id: int,
    event: str = Query("created", pattern="^(created|ready|pickup_reminder|payment_reminder)$"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Renvoie le message prêt à envoyer + le lien wa.me qui ouvre WhatsApp sur le numéro du client."""
    order = get_owned(db, Order, order_id, user)
    org = db.get(Organization, user.organization_id)
    text = _message(order, org.name, event)
    phone = order.customer.phone.lstrip("+")
    audit(db, user, "whatsapp_prepare", "order", order.id, numero=order.number, evenement=event)
    db.commit()
    return {"phone": order.customer.phone, "message": text, "url": f"https://wa.me/{phone}?text={quote(text)}"}


# ---------------------------------------------------------------- suivi public (client sans compte)
@router.get("/public/orders/{token}", tags=["public"])
def track(token: str, db: Session = Depends(get_db)):
    order = db.scalar(select(Order).where(Order.public_token == token))
    if not order:
        raise HTTPException(404, "Commande introuvable")
    org = db.get(Organization, order.organization_id)
    return {
        "pressing": org.name, "pressing_phone": org.phone, "number": order.number, "status": order.status,
        "items": [{"label": i.label, "quantity": i.quantity, "line_total": i.line_total} for i in order.items],
        "total": order.total, "paid_amount": order.paid_amount, "balance": order.balance,
        "created_at": order.created_at, "due_date": order.due_date, "ready_at": order.ready_at,
    }
