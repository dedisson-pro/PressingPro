"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui";
import { api } from "@/lib/api";
import { day, fcfa } from "@/lib/format";
import type { CustomerStats } from "@/lib/types";

const SEGMENT: Record<string, { label: string; tone: string }> = {
  vip: { label: "VIP", tone: "bg-brand-100 text-brand-700" },
  fidele: { label: "Fidèle", tone: "bg-emerald-100 text-emerald-800" },
  nouveau: { label: "Nouveau", tone: "bg-slate-100 text-slate-700" },
  inactif: { label: "Inactif", tone: "bg-amber-100 text-amber-800" },
};

export default function CustomersPage() {
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<CustomerStats[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let on = true;
    const t = setTimeout(
      () => {
        api<CustomerStats[]>(`/customers?limit=200${query.trim() ? `&q=${encodeURIComponent(query.trim())}` : ""}`)
          .then((r) => on && setRows(r))
          .catch((e: Error) => on && setError(e.message));
      },
      query ? 250 : 0,
    );
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [query]);

  const owed = rows?.reduce((s, c) => s + c.unpaid, 0) ?? 0;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Clients</h1>
          {rows && (
            <p className="text-sm text-slate-600">
              {rows.length} client(s){owed > 0 && <span className="font-semibold text-red-600"> · {fcfa(owed)} dus</span>}
            </p>
          )}
        </div>
        <input
          type="search"
          aria-label="Rechercher un client"
          placeholder="Nom ou téléphone"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 sm:w-72"
        />
      </div>
      {error && <Alert>{error}</Alert>}
      {rows === null && !error && <p className="py-10 text-center text-slate-500">Chargement…</p>}
      {rows?.length === 0 && <p className="rounded-2xl bg-white p-10 text-center ring-1 ring-slate-200/70">Aucun client.</p>}
      <ul className="space-y-2.5">
        {rows?.map((c) => (
          <li key={c.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-semibold">{c.full_name}</p>
                <a href={`tel:${c.phone}`} className="text-sm text-brand-600 hover:underline">
                  {c.phone}
                </a>
              </div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${SEGMENT[c.segment]?.tone}`}>{SEGMENT[c.segment]?.label ?? c.segment}</span>
            </div>
            <p className="mt-2 text-sm text-slate-600">
              {c.orders_count} commande(s) · {fcfa(c.total_spent)}
              {c.last_order_at && ` · dernière le ${day(c.last_order_at)}`}
            </p>
            {c.unpaid > 0 && <p className="mt-1 text-sm font-semibold text-red-600">Doit {fcfa(c.unpaid)}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
