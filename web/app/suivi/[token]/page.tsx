"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { day, fcfa } from "@/lib/format";
import type { Status, Tracking } from "@/lib/types";

const STEPS: { key: Status; label: string }[] = [
  { key: "recu", label: "Reçue" },
  { key: "en_traitement", label: "En traitement" },
  { key: "pret", label: "Prête" },
  { key: "retire", label: "Retirée" },
];

/** Page publique ouverte depuis le lien WhatsApp : aucun compte nécessaire. */
export default function TrackingPage() {
  const { token } = useParams<{ token: string }>();
  const [order, setOrder] = useState<Tracking | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Tracking>(`/public/orders/${token}`)
      .then(setOrder)
      .catch((e: ApiError) => setError(e.status === 404 ? "Cette commande est introuvable. Vérifiez le lien reçu." : e.message));
  }, [token]);

  const step = order ? STEPS.findIndex((s) => s.key === order.status) : -1;

  return (
    <main className="mx-auto min-h-screen max-w-md px-4 py-8">
      {error && <p className="rounded-2xl bg-white p-6 text-center font-medium ring-1 ring-slate-200/70">{error}</p>}
      {!order && !error && <p className="py-10 text-center text-slate-500">Chargement…</p>}
      {order && (
        <div className="space-y-4">
          <div className="text-center">
            <p className="text-xl font-extrabold">{order.pressing}</p>
            <p className="text-sm text-slate-600">
              Commande {order.number} · déposée le {day(order.created_at)}
            </p>
          </div>

          <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
            {order.status === "annule" ? (
              <p className="text-center font-semibold text-red-700">Cette commande a été annulée.</p>
            ) : (
              <>
                <p className="text-center text-lg font-bold">
                  {order.status === "pret" ? "Votre commande est prête !" : order.status === "retire" ? "Commande retirée. Merci !" : "Votre commande est en cours."}
                </p>
                {order.due_date && step < 2 && <p className="mt-1 text-center text-sm text-slate-600">Prévue pour le {day(order.due_date)}</p>}
                <ol className="mt-5 flex">
                  {STEPS.map((s, i) => (
                    <li key={s.key} className="flex-1 text-center" aria-current={i === step ? "step" : undefined}>
                      <div className="flex items-center">
                        <span className={`h-1 flex-1 ${i === 0 ? "invisible" : i <= step ? "bg-brand-600" : "bg-slate-200"}`} />
                        <span className={`grid h-7 w-7 place-items-center rounded-full text-xs font-bold ${i <= step ? "bg-brand-600 text-white" : "bg-slate-200 text-slate-500"}`}>
                          {i < step ? "✓" : i + 1}
                        </span>
                        <span className={`h-1 flex-1 ${i === STEPS.length - 1 ? "invisible" : i < step ? "bg-brand-600" : "bg-slate-200"}`} />
                      </div>
                      <span className={`mt-1.5 block text-xs ${i === step ? "font-bold text-slate-900" : "text-slate-500"}`}>{s.label}</span>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </section>

          <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200/70">
            <ul className="space-y-1.5">
              {order.items.map((i, k) => (
                <li key={k} className="flex justify-between gap-2">
                  <span>
                    {i.quantity} × {i.label}
                  </span>
                  <span className="shrink-0 whitespace-nowrap tabular-nums">{fcfa(i.line_total)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-3 space-y-1 border-t border-slate-200 pt-3 text-sm">
              <div className="flex justify-between font-bold">
                <dt>Total</dt>
                <dd className="tabular-nums">{fcfa(order.total)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Payé</dt>
                <dd className="tabular-nums">{fcfa(order.paid_amount)}</dd>
              </div>
              <div className={`flex justify-between text-base font-bold ${order.balance > 0 ? "text-red-600" : "text-emerald-700"}`}>
                <dt>Reste à payer</dt>
                <dd className="tabular-nums">{fcfa(order.balance)}</dd>
              </div>
            </dl>
          </section>

          {order.pressing_phone && (
            <a href={`tel:${order.pressing_phone}`} className="flex min-h-11 items-center justify-center rounded-xl bg-white font-semibold text-brand-600 ring-1 ring-inset ring-slate-300">
              Appeler le pressing
            </a>
          )}
        </div>
      )}
      <p className="mt-8 text-center opacity-70">
        <Logo />
      </p>
    </main>
  );
}
