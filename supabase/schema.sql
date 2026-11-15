-- Schéma PRESSING PRO appliqué au projet Supabase (migration pressingpro_initial_schema).
-- RLS activé sans règle : les tables sont fermées à l'API publique de Supabase ;
-- seule l'API FastAPI, connectée en tant que propriétaire, y accède.

CREATE TABLE organizations (
	id SERIAL NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	phone VARCHAR(20), 
	address VARCHAR(255), 
	order_seq INTEGER NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE TABLE branches (
	id SERIAL NOT NULL, 
	organization_id INTEGER NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	address VARCHAR(255), 
	PRIMARY KEY (id), 
	FOREIGN KEY(organization_id) REFERENCES organizations (id)
);

CREATE INDEX ix_branches_organization_id ON branches (organization_id);

CREATE TABLE customers (
	id SERIAL NOT NULL, 
	organization_id INTEGER NOT NULL, 
	full_name VARCHAR(120) NOT NULL, 
	phone VARCHAR(20) NOT NULL, 
	notes VARCHAR(500), 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_customer_org_phone UNIQUE (organization_id, phone), 
	FOREIGN KEY(organization_id) REFERENCES organizations (id)
);

CREATE INDEX ix_customers_organization_id ON customers (organization_id);

CREATE TABLE services (
	id SERIAL NOT NULL, 
	organization_id INTEGER NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	price INTEGER NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(organization_id) REFERENCES organizations (id)
);

CREATE INDEX ix_services_organization_id ON services (organization_id);

CREATE TABLE users (
	id SERIAL NOT NULL, 
	organization_id INTEGER NOT NULL, 
	branch_id INTEGER, 
	full_name VARCHAR(120) NOT NULL, 
	phone VARCHAR(20) NOT NULL, 
	password_hash VARCHAR(100) NOT NULL, 
	recovery_hash VARCHAR(100), 
	role VARCHAR(20) NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(organization_id) REFERENCES organizations (id), 
	FOREIGN KEY(branch_id) REFERENCES branches (id)
);

CREATE INDEX ix_users_organization_id ON users (organization_id);

CREATE UNIQUE INDEX ix_users_phone ON users (phone);

CREATE TABLE audit_logs (
	id SERIAL NOT NULL, 
	organization_id INTEGER NOT NULL, 
	branch_id INTEGER, 
	user_id INTEGER NOT NULL, 
	action VARCHAR(40) NOT NULL, 
	entity VARCHAR(30) NOT NULL, 
	entity_id INTEGER, 
	amount INTEGER, 
	details JSON, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(organization_id) REFERENCES organizations (id), 
	FOREIGN KEY(branch_id) REFERENCES branches (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE INDEX ix_audit_org_created ON audit_logs (organization_id, created_at);

CREATE TABLE cash_sessions (
	id SERIAL NOT NULL, 
	organization_id INTEGER NOT NULL, 
	branch_id INTEGER NOT NULL, 
	opened_by INTEGER NOT NULL, 
	closed_by INTEGER, 
	opened_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	closed_at TIMESTAMP WITHOUT TIME ZONE, 
	opening_float INTEGER NOT NULL, 
	expected JSON, 
	declared JSON, 
	gap INTEGER, 
	PRIMARY KEY (id), 
	FOREIGN KEY(organization_id) REFERENCES organizations (id), 
	FOREIGN KEY(branch_id) REFERENCES branches (id), 
	FOREIGN KEY(opened_by) REFERENCES users (id), 
	FOREIGN KEY(closed_by) REFERENCES users (id)
);

CREATE INDEX ix_cash_sessions_organization_id ON cash_sessions (organization_id);

CREATE TABLE orders (
	id SERIAL NOT NULL, 
	organization_id INTEGER NOT NULL, 
	branch_id INTEGER NOT NULL, 
	customer_id INTEGER NOT NULL, 
	created_by INTEGER NOT NULL, 
	number VARCHAR(30) NOT NULL, 
	public_token VARCHAR(32) NOT NULL, 
	client_uuid VARCHAR(64), 
	status VARCHAR(20) NOT NULL, 
	subtotal INTEGER NOT NULL, 
	discount INTEGER NOT NULL, 
	total INTEGER NOT NULL, 
	paid_amount INTEGER NOT NULL, 
	notes VARCHAR(500), 
	due_date TIMESTAMP WITHOUT TIME ZONE, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	ready_at TIMESTAMP WITHOUT TIME ZONE, 
	picked_up_at TIMESTAMP WITHOUT TIME ZONE, 
	cancelled_at TIMESTAMP WITHOUT TIME ZONE, 
	cancel_reason VARCHAR(255), 
	PRIMARY KEY (id), 
	CONSTRAINT uq_order_org_number UNIQUE (organization_id, number), 
	CONSTRAINT uq_order_org_client_uuid UNIQUE (organization_id, client_uuid), 
	FOREIGN KEY(organization_id) REFERENCES organizations (id), 
	FOREIGN KEY(branch_id) REFERENCES branches (id), 
	FOREIGN KEY(customer_id) REFERENCES customers (id), 
	FOREIGN KEY(created_by) REFERENCES users (id), 
	UNIQUE (public_token)
);

CREATE INDEX ix_orders_customer_id ON orders (customer_id);

CREATE INDEX ix_orders_org_created ON orders (organization_id, created_at);

CREATE INDEX ix_orders_org_status ON orders (organization_id, status);

CREATE TABLE expenses (
	id SERIAL NOT NULL, 
	organization_id INTEGER NOT NULL, 
	branch_id INTEGER NOT NULL, 
	cash_session_id INTEGER, 
	created_by INTEGER NOT NULL, 
	label VARCHAR(160) NOT NULL, 
	amount INTEGER NOT NULL, 
	method VARCHAR(20) NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(organization_id) REFERENCES organizations (id), 
	FOREIGN KEY(branch_id) REFERENCES branches (id), 
	FOREIGN KEY(cash_session_id) REFERENCES cash_sessions (id), 
	FOREIGN KEY(created_by) REFERENCES users (id)
);

CREATE INDEX ix_expenses_organization_id ON expenses (organization_id);

CREATE TABLE order_items (
	id SERIAL NOT NULL, 
	organization_id INTEGER NOT NULL, 
	order_id INTEGER NOT NULL, 
	service_id INTEGER, 
	label VARCHAR(120) NOT NULL, 
	unit_price INTEGER NOT NULL, 
	quantity INTEGER NOT NULL, 
	line_total INTEGER NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(organization_id) REFERENCES organizations (id), 
	FOREIGN KEY(order_id) REFERENCES orders (id), 
	FOREIGN KEY(service_id) REFERENCES services (id)
);

CREATE INDEX ix_order_items_order_id ON order_items (order_id);

CREATE TABLE payments (
	id SERIAL NOT NULL, 
	organization_id INTEGER NOT NULL, 
	branch_id INTEGER NOT NULL, 
	order_id INTEGER NOT NULL, 
	cash_session_id INTEGER, 
	received_by INTEGER NOT NULL, 
	amount INTEGER NOT NULL, 
	method VARCHAR(20) NOT NULL, 
	kind VARCHAR(20) NOT NULL, 
	reason VARCHAR(255), 
	client_uuid VARCHAR(64), 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_payment_org_client_uuid UNIQUE (organization_id, client_uuid), 
	FOREIGN KEY(organization_id) REFERENCES organizations (id), 
	FOREIGN KEY(branch_id) REFERENCES branches (id), 
	FOREIGN KEY(order_id) REFERENCES orders (id), 
	FOREIGN KEY(cash_session_id) REFERENCES cash_sessions (id), 
	FOREIGN KEY(received_by) REFERENCES users (id)
);

CREATE INDEX ix_payments_cash_session_id ON payments (cash_session_id);

CREATE INDEX ix_payments_order_id ON payments (order_id);

CREATE INDEX ix_payments_org_created ON payments (organization_id, created_at);

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.cash_sessions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
