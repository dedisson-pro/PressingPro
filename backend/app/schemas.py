from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Role = Literal["owner", "manager", "employee", "cashier"]
StaffRole = Literal["manager", "employee", "cashier"]
Method = Literal["especes", "orange_money", "mtn_momo", "moov_money", "wave"]
Status = Literal["recu", "en_traitement", "pret", "retire", "annule"]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---- auth
class RegisterIn(BaseModel):
    pressing_name: str = Field(min_length=2, max_length=120)
    pressing_address: str | None = None
    owner_name: str = Field(min_length=2, max_length=120)
    phone: str
    password: str = Field(min_length=6, max_length=72)


class LoginIn(BaseModel):
    phone: str
    password: str = Field(max_length=72)


class ChangePasswordIn(BaseModel):
    current_password: str = Field(max_length=72)
    new_password: str = Field(min_length=6, max_length=72)


class ResetPasswordIn(BaseModel):
    phone: str
    recovery_code: str = Field(min_length=8, max_length=40)
    new_password: str = Field(min_length=6, max_length=72)


class RefreshIn(BaseModel):
    refresh_token: str


class UserOut(ORM):
    id: int
    organization_id: int
    organization_name: str
    branch_id: int | None
    full_name: str
    phone: str
    role: Role
    is_active: bool
    has_recovery_code: bool = False


class TokenOut(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserOut


class UserCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    phone: str
    password: str = Field(min_length=4, max_length=72)
    role: StaffRole


class UserUpdate(BaseModel):
    full_name: str | None = None
    role: StaffRole | None = None
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=4, max_length=72)


# ---- catalogue / clients
class ServiceIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    price: int = Field(ge=0)


class ServiceUpdate(BaseModel):
    name: str | None = None
    price: int | None = Field(default=None, ge=0)
    is_active: bool | None = None


class ServiceOut(ORM):
    id: int
    name: str
    price: int
    is_active: bool


class CustomerIn(BaseModel):
    full_name: str = Field(min_length=1, max_length=120)
    phone: str
    notes: str | None = None


class CustomerOut(ORM):
    id: int
    full_name: str
    phone: str
    notes: str | None
    created_at: datetime


class CustomerStats(CustomerOut):
    orders_count: int
    total_spent: int
    unpaid: int
    last_order_at: datetime | None
    segment: str


# ---- commandes
class ItemIn(BaseModel):
    service_id: int | None = None
    label: str | None = None
    unit_price: int | None = Field(default=None, ge=0)
    quantity: int = Field(default=1, ge=1, le=500)


class PaymentIn(BaseModel):
    amount: int = Field(gt=0)
    method: Method
    client_uuid: str | None = Field(default=None, max_length=64)


class OrderIn(BaseModel):
    customer_id: int | None = None
    customer: CustomerIn | None = None  # création à la volée au comptoir
    items: list[ItemIn] = Field(min_length=1)
    discount: int = Field(default=0, ge=0)
    due_date: datetime | None = None
    notes: str | None = None
    initial_payment: PaymentIn | None = None
    client_uuid: str | None = Field(default=None, max_length=64)


class ItemOut(ORM):
    id: int
    service_id: int | None
    label: str
    unit_price: int
    quantity: int
    line_total: int


class PaymentOut(ORM):
    id: int
    order_id: int
    amount: int
    method: str
    kind: str
    reason: str | None
    received_by: int
    created_at: datetime


class OrderOut(ORM):
    id: int
    number: str
    public_token: str
    status: Status
    customer: CustomerOut
    items: list[ItemOut]
    payments: list[PaymentOut]
    subtotal: int
    discount: int
    total: int
    paid_amount: int
    balance: int
    payment_status: str
    notes: str | None
    due_date: datetime | None
    created_at: datetime
    ready_at: datetime | None
    picked_up_at: datetime | None
    cancelled_at: datetime | None
    cancel_reason: str | None
    created_by: int


class StatusIn(BaseModel):
    status: Literal["en_traitement", "pret", "retire"]


class CancelIn(BaseModel):
    reason: str = Field(min_length=3, max_length=255)


class RefundIn(BaseModel):
    amount: int = Field(gt=0)
    method: Method
    reason: str = Field(min_length=3, max_length=255)


# ---- caisse / dépenses
class ExpenseIn(BaseModel):
    label: str = Field(min_length=2, max_length=160)
    amount: int = Field(gt=0)
    method: Method = "especes"


class ExpenseOut(ORM):
    id: int
    label: str
    amount: int
    method: str
    created_by: int
    created_at: datetime


class CashOpenIn(BaseModel):
    opening_float: int = Field(default=0, ge=0)


class CashCloseIn(BaseModel):
    declared: dict[Method, int]


class CashSessionOut(ORM):
    id: int
    branch_id: int
    opened_by: int
    closed_by: int | None
    opened_at: datetime
    closed_at: datetime | None
    opening_float: int
    expected: dict | None
    declared: dict | None
    gap: int | None
