export type Role = "owner" | "manager" | "employee" | "cashier";
export type Method = "especes" | "orange_money" | "mtn_momo" | "moov_money" | "wave";
export type Status = "recu" | "en_traitement" | "pret" | "retire" | "annule";

export type User = {
  id: number;
  organization_id: number;
  organization_name: string;
  full_name: string;
  phone: string;
  role: Role;
  has_recovery_code?: boolean;
};

export type Service = { id: number; name: string; price: number; is_active: boolean };

export type Customer = { id: number; full_name: string; phone: string };

export type CustomerStats = Customer & {
  last_order_at: string | null;
  orders_count: number;
  total_spent: number;
  unpaid: number;
  segment: string;
};

export type OrderItem = { id: number; label: string; unit_price: number; quantity: number; line_total: number };

export type Payment = {
  id: number;
  amount: number;
  method: Method;
  kind: "paiement" | "remboursement";
  reason: string | null;
  created_at: string;
};

export type Order = {
  id: number;
  number: string;
  public_token: string;
  status: Status;
  customer: Customer;
  items: OrderItem[];
  payments: Payment[];
  subtotal: number;
  discount: number;
  total: number;
  paid_amount: number;
  balance: number;
  payment_status: "impaye" | "partiel" | "paye";
  notes: string | null;
  due_date: string | null;
  created_at: string;
  cancel_reason: string | null;
};

export type Alert = { type: string; severity: "high" | "medium" | "low"; count: number; amount: number | null; message: string };

export type Today = {
  date: string;
  revenue: number;
  orders: number;
  average_basket: number;
  collected: number;
  collected_by_method: Record<Method, number>;
  expenses: number;
  estimated_profit: number;
  unpaid_total: number;
  orders_by_status: Partial<Record<Status, number>>;
  alerts: Alert[];
};

export type DayPoint = { date: string; revenue: number; collected: number; orders: number };

export type TeamRow = { user_id: number; name: string; role: Role; orders: number; revenue: number; collected: number; sensitive_actions: number };

export type CashSession = {
  id: number;
  opened_at: string;
  closed_at: string | null;
  opening_float: number;
  expected: Record<Method, number> | null;
  declared: Record<Method, number> | null;
  gap: number | null;
};

export type CashCurrent = { open: boolean; session?: CashSession; expected?: Record<Method, number> };

export type StaffUser = User & { is_active: boolean };

export type AuditEntry = {
  id: number;
  at: string;
  user: string;
  action: string;
  entity: string;
  entity_id: number | null;
  amount: number | null;
  details: Record<string, unknown> | null;
};

export type Tracking = {
  pressing: string;
  pressing_phone: string | null;
  number: string;
  status: Status;
  items: { label: string; quantity: number; line_total: number }[];
  total: number;
  paid_amount: number;
  balance: number;
  created_at: string;
  due_date: string | null;
};
