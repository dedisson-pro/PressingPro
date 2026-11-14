"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert, StatusBadge } from "@/components/ui";
import { api } from "@/lib/api";
import { day, fcfa, isLate } from "@/lib/format";
import type { Order } from "@/lib/types";

const FILTERS = [
  { key: "", label: "Toutes" },
  { key: "status=recu", label: "Reçues" },
  { key: "status=en_traitement", label: "En traitement" },
  { key: "status=pret", label: "Prêtes" },
  { key: "status=retire", label: "Retirées" },
  { key: "unpaid=true", label: "Impayées" },
  { key: "late=true", label: "En retard" },
];

export default function OrdersPage() {
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let on = true;
    const t = setTimeout(
      () => {
        const params = [filter, query.trim() && `q=${encodeURIComponent(query.trim())}`].filter(Boolean).join("&");
        api<Order[]>(`/orders${params ? `?${params}` : ""}`)
          .then((r) => {
            if (!on) return;
            setOrders(r);
            setError("");
          })
          .catch((e: Error) => on && setError(e.message));
      },
      query ? 250 : 0,
    );
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [filter, query]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Commandes</h1>
        <input
          type="search"
          aria-label="Rechercher une commande"
          placeholder="N° de commande, nom ou téléphone"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 sm:w-80"
        />
      </div>

      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            aria-pressed={filter === f.key}
            className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-medium ring-1 ring-inset ${
              filter === f.key ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <Alert>{error}</Alert>}
      {orders === null && !error && <p className="py-10 text-center text-slate-500">Chargement…</p>}
      {orders?.length === 0 && (
        <div className="rounded-2xl bg-white p-10 text-center ring-1 ring-slate-200/70">
          <p className="font-semibold">Aucune commande ici.</p>
          <Link href="/depot" className="mt-2 inline-block font-semibold text-brand-600 hover:underline">
            Enregistrer un dépôt
          </Link>
        </div>
      )}

      <ul className="space-y-2.5">
        {orders?.map((o) => (
          <li key={o.id}>
            <Link href={`/commandes/${o.id}`} className="block rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 transition hover:ring-brand-500">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{o.customer.full_name}</p>
                  <p className="text-sm text-slate-500">
                    {o.number} · {day(o.created_at)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <StatusBadge status={o.status} />
                  {isLate(o.due_date, o.status) && <span className="text-xs font-semibold text-red-600">En retard</span>}
                </div>
              </div>
              <p className="mt-2 truncate text-sm text-slate-600">{o.items.map((i) => `${i.quantity} × ${i.label}`).join(", ")}</p>
              <div className="mt-2 flex items-center justify-between">
                <span className="font-bold tabular-nums">{fcfa(o.total)}</span>
                {o.status !== "annule" &&
                  (o.balance > 0 ? (
                    <span className="text-sm font-semibold text-red-600">Reste {fcfa(o.balance)}</span>
                  ) : (
                    <span className="text-sm font-semibold text-emerald-700">Payé</span>
                  ))}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
