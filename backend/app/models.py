"""Modèle de données multi-tenant : chaque table métier porte organization_id.

Règles :
- les montants sont des entiers en FCFA (jamais de float) ;
- un paiement n'est jamais modifié ni supprimé : on ajoute une ligne (remboursement = montant négatif) ;
- une commande n'est jamais supprimée : elle est annulée, avec motif.
"""
import secrets
from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Index, Integer, String, UniqueConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

from .core import utcnow


class Base(DeclarativeBase):
    pass


def _token() -> str:
    return secrets.token_urlsafe(12)


class Organization(Base):
    __tablename__ = "organizations"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str | None] = mapped_column(String(20))
    address: Mapped[str | None] = mapped_column(String(255))
    order_seq: Mapped[int] = mapped_column(Integer, default=0)  # compteur de numéros de commande
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Branch(Base):
    __tablename__ = "branches"
    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    address: Mapped[str | None] = mapped_column(String(255))


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    branch_id: Mapped[int | None] = mapped_column(ForeignKey("branches.id"))
    full_name: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str] = mapped_column(String(20), unique=True, index=True)  # identifiant de connexion
    password_hash: Mapped[str] = mapped_column(String(100))
    # Empreinte du code de secours (jamais le code lui-même) : permet de réinitialiser sans SMS ni e-mail
    recovery_hash: Mapped[str | None] = mapped_column(String(100))
    role: Mapped[str] = mapped_column(String(20))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    organization: Mapped[Organization] = relationship(lazy="joined")

    @property
    def organization_name(self) -> str:
        return self.organization.name

    @property
    def has_recovery_code(self) -> bool:
        return self.recovery_hash is not None


class Service(Base):
    """Ligne du catalogue : un article + son tarif (ex. Chemise — 1 000 FCFA)."""

    __tablename__ = "services"
    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    price: Mapped[int] = mapped_column(Integer)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Customer(Base):
    __tablename__ = "customers"
    __table_args__ = (UniqueConstraint("organization_id", "phone", name="uq_customer_org_phone"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    full_name: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str] = mapped_column(String(20))
    notes: Mapped[str | None] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Order(Base):
    __tablename__ = "orders"
    __table_args__ = (
        UniqueConstraint("organization_id", "number", name="uq_order_org_number"),
        UniqueConstraint("organization_id", "client_uuid", name="uq_order_org_client_uuid"),
        Index("ix_orders_org_created", "organization_id", "created_at"),
        Index("ix_orders_org_status", "organization_id", "status"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"))
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id"))
    customer_id: Mapped[int] = mapped_column(ForeignKey("customers.id"), index=True)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    number: Mapped[str] = mapped_column(String(30))
    public_token: Mapped[str] = mapped_column(String(32), unique=True, default=_token)
    # Identifiant généré par l'appareil : rend la création rejouable (base du mode hors-ligne)
    client_uuid: Mapped[str | None] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(20), default="recu")
    subtotal: Mapped[int] = mapped_column(Integer)
    discount: Mapped[int] = mapped_column(Integer, default=0)
    total: Mapped[int] = mapped_column(Integer)
    paid_amount: Mapped[int] = mapped_column(Integer, default=0)
    notes: Mapped[str | None] = mapped_column(String(500))
    due_date: Mapped[datetime | None] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    ready_at: Mapped[datetime | None] = mapped_column(DateTime)
    picked_up_at: Mapped[datetime | None] = mapped_column(DateTime)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime)
    cancel_reason: Mapped[str | None] = mapped_column(String(255))

    customer: Mapped[Customer] = relationship(lazy="joined")
    items: Mapped[list["OrderItem"]] = relationship(lazy="selectin", cascade="all, delete-orphan")
    payments: Mapped[list["Payment"]] = relationship(lazy="selectin", order_by="Payment.id")

    @property
    def balance(self) -> int:
        return self.total - self.paid_amount

    @property
    def payment_status(self) -> str:
        if self.paid_amount <= 0:
            return "impaye"
        return "paye" if self.paid_amount >= self.total else "partiel"


class OrderItem(Base):
    __tablename__ = "order_items"
    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"))
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)
    service_id: Mapped[int | None] = mapped_column(ForeignKey("services.id"))
    label: Mapped[str] = mapped_column(String(120))  # copie du nom : la facture ne change pas si le tarif change
    unit_price: Mapped[int] = mapped_column(Integer)
    quantity: Mapped[int] = mapped_column(Integer)
    line_total: Mapped[int] = mapped_column(Integer)


class Payment(Base):
    __tablename__ = "payments"
    __table_args__ = (
        UniqueConstraint("organization_id", "client_uuid", name="uq_payment_org_client_uuid"),
        Index("ix_payments_org_created", "organization_id", "created_at"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"))
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id"))
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)
    cash_session_id: Mapped[int | None] = mapped_column(ForeignKey("cash_sessions.id"), index=True)
    received_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    amount: Mapped[int] = mapped_column(Integer)  # signé : négatif = remboursement
    method: Mapped[str] = mapped_column(String(20))
    kind: Mapped[str] = mapped_column(String(20), default="paiement")  # paiement | remboursement
    reason: Mapped[str | None] = mapped_column(String(255))
    client_uuid: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Expense(Base):
    __tablename__ = "expenses"
    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id"))
    cash_session_id: Mapped[int | None] = mapped_column(ForeignKey("cash_sessions.id"))
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    label: Mapped[str] = mapped_column(String(160))
    amount: Mapped[int] = mapped_column(Integer)
    method: Mapped[str] = mapped_column(String(20), default="especes")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class CashSession(Base):
    """Une journée de caisse : ouverture, encaissements, fermeture, rapprochement."""

    __tablename__ = "cash_sessions"
    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"), index=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id"))
    opened_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    closed_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    opened_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime)
    opening_float: Mapped[int] = mapped_column(Integer, default=0)  # fond de caisse en espèces
    expected: Mapped[dict | None] = mapped_column(JSON)  # {methode: montant attendu}
    declared: Mapped[dict | None] = mapped_column(JSON)  # {methode: montant déclaré}
    gap: Mapped[int | None] = mapped_column(Integer)  # déclaré - attendu (négatif = manque)


class AuditLog(Base):
    """Journal anti-détournement. Écrit dans la même transaction que l'action : jamais l'un sans l'autre."""

    __tablename__ = "audit_logs"
    __table_args__ = (Index("ix_audit_org_created", "organization_id", "created_at"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"))
    branch_id: Mapped[int | None] = mapped_column(ForeignKey("branches.id"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    action: Mapped[str] = mapped_column(String(40))
    entity: Mapped[str] = mapped_column(String(30))
    entity_id: Mapped[int | None] = mapped_column(Integer)
    amount: Mapped[int | None] = mapped_column(Integer)
    details: Mapped[dict | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    user: Mapped[User] = relationship(lazy="joined")


def audit(db, user, action: str, entity: str, entity_id=None, amount=None, **details):
    """Ajoute une ligne d'audit à la session en cours (commit fait par l'appelant)."""
    db.add(
        AuditLog(
            organization_id=user.organization_id,
            branch_id=user.branch_id,
            user_id=user.id,
            action=action,
            entity=entity,
            entity_id=entity_id,
            amount=amount,
            details=details or None,
        )
    )
