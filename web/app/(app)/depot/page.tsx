"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Card, Field, MethodPicker } from "@/components/ui";
import { api } from "@/lib/api";
import { fcfa } from "@/lib/format";
import type { CustomerStats, Method, Order, Service } from "@/lib/types";

const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;

const inDays = (n: number) => {
  const d = new Date(Date.now() + n * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export default function DepotPage() {
  const router = useRouter();
  const [services, setServices] = useState<Service[]>([]);
  const [cart, setCart] = useState<Record<number, number>>({});

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CustomerStats[]>([]);
  const [customer, setCustomer] = useState<CustomerStats | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");

  const [discount, setDiscount] = useState("");
  const [due, setDue] = useState(() => inDays(3));
  const [paid, setPaid] = useState("");
  const [method, setMethod] = useState<Method>("especes");

  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Un seul identifiant par dépôt : si l'envoi est relancé après une coupure, aucun doublon n'est créé.
  const clientUuid = useRef<string | null>(null);

  useEffect(() => {
    api<Service[]>("/services")
      .then(setServices)
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    let on = true;
    const t = setTimeout(() => {
      api<CustomerStats[]>(`/customers?q=${encodeURIComponent(q)}&limit=6`)
        .then((r) => on && setResults(r))
        .catch(() => on && setResults([]));
    }, 250);
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [query]);

  const lines = useMemo(
    () => services.filter((s) => cart[s.id]).map((s) => ({ ...s, quantity: cart[s.id], total: s.price * cart[s.id] })),
    [services, cart],
  );
  const subtotal = lines.reduce((sum, l) => sum + l.total, 0);
  const discountN = Math.max(0, Number(discount) || 0);
  const total = Math.max(0, subtotal - discountN);
  const paidN = Math.max(0, Number(paid) || 0);
  const pieces = lines.reduce((n, l) => n + l.quantity, 0);

  const bump = (id: number, delta: number) =>
    setCart((c) => {
      const q = Math.max(0, (c[id] ?? 0) + delta);
      const next = { ...c };
      if (q) next[id] = q;
      else delete next[id];
      return next;
    });

  function startNew() {
    const digits = query.replace(/\D/g, "");
    setIsNew(true);
    setCustomer(null);
    if (digits.length >= 8) setNewPhone(query.trim());
    else setNewName(query.trim());
  }

  async function submit() {
    setError("");
    if (!customer && !(isNew && newName.trim() && newPhone.trim())) return setError("Choisissez un client ou saisissez son nom et son numéro.");
    if (!lines.length) return setError("Ajoutez au moins un article.");
    if (discountN > subtotal) return setError("La réduction dépasse le montant de la commande.");
    if (paidN > total) return setError("Le montant payé dépasse le total.");

    clientUuid.current ??= uid();
    setBusy(true);
    try {
      const order = await api<Order>("/orders", {
        body: {
          ...(customer ? { customer_id: customer.id } : { customer: { full_name: newName.trim(), phone: newPhone.trim() } }),
          items: lines.map((l) => ({ service_id: l.id, quantity: l.quantity })),
          discount: discountN,
          due_date: due ? `${due}T18:00:00` : null,
          initial_payment: paidN > 0 ? { amount: paidN, method, client_uuid: `${clientUuid.current}-p` } : null,
          client_uuid: clientUuid.current,
        },
      });
      router.push(`/commandes/${order.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div>
      <h1 className="mb-5 text-2xl font-bold">Nouveau dépôt</h1>
      <div className="grid gap-4 lg:grid-cols-[1fr_340px] lg:items-start">
        <div className="space-y-4">
          {/* 1 — Client */}
          <Card title="1 · Client">
            {customer ? (
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold">{customer.full_name}</p>
                  <p className="text-sm text-slate-600">
                    {customer.phone} · {customer.orders_count} commande(s)
                    {customer.unpaid > 0 && <span className="font-semibold text-red-600"> · doit {fcfa(customer.unpaid)}</span>}
                  </p>
                </div>
                <Button variant="secondary" onClick={() => setCustomer(null)}>
                  Changer
                </Button>
              </div>
            ) : isNew ? (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Nom du client" value={newName} onChange={(e) => setNewName(e.target.value)} autoFocus />
                  <Field label="Téléphone (WhatsApp)" type="tel" inputMode="tel" placeholder="07 00 00 00 00" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} />
                </div>
                <button className="text-sm font-medium text-brand-600 hover:underline" onClick={() => setIsNew(false)}>
                  ← Chercher un client existant
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <Field label="Chercher par nom ou téléphone" placeholder="Amadou ou 0712…" value={query} onChange={(e) => setQuery(e.target.value)} />
                {query.trim().length >= 2 && (
                  <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl ring-1 ring-slate-200">
                    {results.map((c) => (
                      <li key={c.id}>
                        <button className="flex w-full items-center justify-between px-3 py-2.5 text-left hover:bg-brand-50" onClick={() => setCustomer(c)}>
                          <span className="font-medium">{c.full_name}</span>
                          <span className="text-sm text-slate-500">{c.phone}</span>
                        </button>
                      </li>
                    ))}
                    {!results.length && <li className="px-3 py-2.5 text-sm text-slate-500">Aucun client trouvé.</li>}
                  </ul>
                )}
                <Button variant="secondary" onClick={startNew}>
                  + Nouveau client
                </Button>
              </div>
            )}
          </Card>

          {/* 2 — Articles */}
          <Card title="2 · Articles">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {services.map((s) => {
                const q = cart[s.id] ?? 0;
                return (
                  <div key={s.id} className={`rounded-xl p-3 ring-1 ring-inset transition ${q ? "bg-brand-50 ring-brand-500" : "bg-white ring-slate-200"}`}>
                    <button className="block w-full text-left" onClick={() => bump(s.id, 1)} aria-label={`Ajouter ${s.name}`}>
                      <span className="block font-semibold leading-tight">{s.name}</span>
                      <span className="text-sm text-slate-600">{fcfa(s.price)}</span>
                    </button>
                    {q > 0 && (
                      <div className="mt-2 flex items-center justify-between">
                        <button className="h-9 w-9 rounded-lg bg-white text-lg font-bold ring-1 ring-slate-300" onClick={() => bump(s.id, -1)} aria-label={`Retirer ${s.name}`}>
                          −
                        </button>
                        <span className="text-lg font-bold tabular-nums">{q}</span>
                        <button className="h-9 w-9 rounded-lg bg-brand-600 text-lg font-bold text-white" onClick={() => bump(s.id, 1)} aria-label={`Ajouter ${s.name}`}>
                          +
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        </div>

        {/* 3 — Récapitulatif et paiement */}
        <Card title="3 · Paiement" className="lg:sticky lg:top-6">
          {lines.length ? (
            <ul className="mb-3 space-y-1.5 text-sm">
              {lines.map((l) => (
                <li key={l.id} className="flex justify-between gap-2">
                  <span>
                    {l.quantity} × {l.name}
                  </span>
                  <span className="shrink-0 whitespace-nowrap tabular-nums">{fcfa(l.total)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-3 text-sm text-slate-500">Touchez un article pour l’ajouter.</p>
          )}

          <div className="space-y-3 border-t border-slate-200 pt-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Réduction (FCFA)" type="number" inputMode="numeric" min={0} placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} />
              <Field label="Prêt le" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            </div>
            {discountN > 0 && <p className="text-xs text-amber-700">La réduction sera visible par le propriétaire.</p>}

            <div className="flex items-baseline justify-between">
              <span className="text-sm text-slate-600">Total · {pieces} pièce(s)</span>
              <span className="text-2xl font-extrabold tabular-nums">{fcfa(total)}</span>
            </div>

            <Field label="Payé maintenant (FCFA)" type="number" inputMode="numeric" min={0} placeholder="0" value={paid} onChange={(e) => setPaid(e.target.value)} />
            <div className="flex gap-2">
              {[
                ["Tout", total],
                ["Moitié", Math.round(total / 2)],
                ["Rien", 0],
              ].map(([label, v]) => (
                <button key={label} type="button" className="min-h-9 flex-1 rounded-lg bg-slate-100 text-sm font-medium hover:bg-slate-200" onClick={() => setPaid(v ? String(v) : "")}>
                  {label}
                </button>
              ))}
            </div>
            {paidN > 0 && <MethodPicker value={method} onChange={setMethod} />}

            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Reste à payer</span>
              <span className={`font-bold tabular-nums ${total - paidN > 0 ? "text-red-600" : "text-emerald-700"}`}>{fcfa(Math.max(0, total - paidN))}</span>
            </div>

            {error && <Alert>{error}</Alert>}
            <Button className="w-full" disabled={busy} onClick={submit}>
              {busy ? "Enregistrement…" : "Enregistrer le dépôt"}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
