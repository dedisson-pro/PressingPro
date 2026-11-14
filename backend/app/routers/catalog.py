"""Services & tarifs, clients (CRM de base)."""
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from .. import schemas as s
from ..core import EMPLOYEE, MANAGER, OWNER, get_current_user, get_db, get_owned, normalize_phone, require_roles, utcnow
from ..models import Customer, Order, Service, User, audit

router = APIRouter(tags=["catalogue & clients"])


# ---------------------------------------------------------------- services
@router.get("/services", response_model=list[s.ServiceOut])
def list_services(include_inactive: bool = False, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    q = select(Service).where(Service.organization_id == user.organization_id)
    if not include_inactive:
        q = q.where(Service.is_active)
    return db.scalars(q.order_by(Service.name)).all()


@router.post("/services", response_model=s.ServiceOut, status_code=201)
def create_service(data: s.ServiceIn, user: User = Depends(require_roles(OWNER, MANAGER)), db: Session = Depends(get_db)):
    svc = Service(organization_id=user.organization_id, **data.model_dump())
    db.add(svc)
    db.flush()
    audit(db, user, "tarif_cree", "service", svc.id, svc.price, nom=svc.name)
    db.commit()
    return svc


@router.patch("/services/{service_id}", response_model=s.ServiceOut)
def update_service(service_id: int, data: s.ServiceUpdate, user: User = Depends(require_roles(OWNER, MANAGER)), db: Session = Depends(get_db)):
    svc = get_owned(db, Service, service_id, user)
    changes = data.model_dump(exclude_unset=True)
    before = {k: getattr(svc, k) for k in changes}
    for k, v in changes.items():
        setattr(svc, k, v)
    audit(db, user, "tarif_modifie", "service", svc.id, svc.price, nom=svc.name, avant=before, apres=changes)
    db.commit()
    return svc


# ---------------------------------------------------------------- clients
def get_or_create_customer(db: Session, org_id: int, data: s.CustomerIn) -> Customer:
    phone = normalize_phone(data.phone)
    existing = db.scalar(select(Customer).where(Customer.organization_id == org_id, Customer.phone == phone))
    if existing:
        return existing
    customer = Customer(organization_id=org_id, full_name=data.full_name.strip(), phone=phone, notes=data.notes)
    db.add(customer)
    db.flush()
    return customer


def _segment(count: int, last_order_at) -> str:
    if count == 0:
        return "nouveau"
    if last_order_at and last_order_at < utcnow() - timedelta(days=30):
        return "inactif"
    if count >= 10:
        return "vip"
    if count >= 3:
        return "fidele"
    return "nouveau"


@router.get("/customers", response_model=list[s.CustomerStats])
def list_customers(
    q: str | None = None,
    limit: int = Query(50, le=200),
    offset: int = 0,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    valid = Order.status != "annule"
    stmt = (
        select(
            Customer,
            func.count(Order.id).filter(valid),
            func.coalesce(func.sum(Order.total).filter(valid), 0),
            func.coalesce(func.sum(Order.total - Order.paid_amount).filter(valid), 0),
            func.max(Order.created_at).filter(valid),
        )
        .outerjoin(Order, Order.customer_id == Customer.id)
        .where(Customer.organization_id == user.organization_id)
        .group_by(Customer.id)
        .order_by(Customer.full_name)
        .limit(limit)
        .offset(offset)
    )
    if q:
        like = f"%{q.strip()}%"
        digits = "".join(c for c in q if c.isdigit())
        conds = [Customer.full_name.ilike(like)]
        if digits:
            conds.append(Customer.phone.like(f"%{digits}%"))
        stmt = stmt.where(or_(*conds))
    out = []
    for cust, count, spent, unpaid, last in db.execute(stmt).all():
        out.append(
            s.CustomerStats(
                **s.CustomerOut.model_validate(cust).model_dump(),
                orders_count=count, total_spent=spent, unpaid=unpaid,
                last_order_at=last, segment=_segment(count, last),
            )
        )
    return out


@router.post("/customers", response_model=s.CustomerOut, status_code=201)
def create_customer(data: s.CustomerIn, user: User = Depends(require_roles(OWNER, MANAGER, EMPLOYEE)), db: Session = Depends(get_db)):
    phone = normalize_phone(data.phone)
    if db.scalar(select(Customer).where(Customer.organization_id == user.organization_id, Customer.phone == phone)):
        raise HTTPException(409, "Un client avec ce numéro existe déjà")
    customer = get_or_create_customer(db, user.organization_id, data)
    db.commit()
    return customer


@router.get("/customers/{customer_id}/orders", response_model=list[s.OrderOut])
def customer_orders(customer_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    get_owned(db, Customer, customer_id, user)
    return db.scalars(
        select(Order).where(Order.customer_id == customer_id).order_by(Order.id.desc()).limit(100)
    ).all()
