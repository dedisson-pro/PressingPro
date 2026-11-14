"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Card, Field, MethodPicker, StatusBadge } from "@/components/ui";
import { api, useUser } from "@/lib/api";
import { day, dayTime, fcfa, isLate, methodLabel, NEXT_STEP } from "@/lib/format";
import type { Method, Order } from "@/lib/types";

type WaEvent = "created" | "ready" | "payment_reminder";

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const user = useUser();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<Method>("especes");
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [refunding, setRefunding] = useState(false);
  const [refund, setRefund] = useState({ amount: "", method: "especes" as Method, reason: "" });

  useEffect(() => {
    let on = true;
    api<Order>(`/orders/${id}`)
      .then((o) => on && setOrder(o))
      .catch((e: Error) => on && setError(e.message));
    return () => {
      on = false;
    };
  }, [id]);

  /** Lance une action, puis affiche la commande à jour renvoyée par l'API. */
  const run = useCallback(async (path: string, body: unknown) => {
    setBusy(true);
    setError("");
    try {
      setOrder(await api<Order>(path, { method: "POST", body }));
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  async function whatsapp(event: WaEvent) {
    // La fenêtre est ouverte tout de suite (sinon le navigateur la bloque), puis dirigée vers WhatsApp.
    const win = window.open("", "_blank");
    try {
      const { url } = await api<{ url: string }>(`/orders/${id}/whatsapp?event=${event}`);
      if (win) win.location.href = url;
      else window.location.href = url;
    } catch (e) {
      win?.close();
      setError((e as Error).message);
    }
  }

  if (!order) return error ? <Alert>{error}</Alert> : <p className="py-10 text-center text-slate-500">Chargement…</p>;

  const closed = order.status === "annule" || order.status === "retire";
  const boss = user?.role === "owner" || user?.role === "manager";
  const canWork = user?.role !== "cashier";
  const next = NEXT_STEP[order.status];
  const amountN = Number(amount) || order.balance;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/commandes" className="text-sm font-medium text-brand-600 hover:underline print:hidden">
        ← Commandes
      </Link>

      {/* En-tête du ticket imprimé */}
      <div className="hidden text-center print:block">
        <p className="text-xl font-extrabold">{user?.organization_name}</p>
        <p className="text-sm">Ticket de dépôt</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">{order.number}</h1>
          <p className="text-sm text-slate-600">
            Déposée le {dayTime(order.created_at)}
            {order.due_date && ` · prête le ${day(order.due_date)}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isLate(order.due_date, order.status) && <span className="text-sm font-semibold text-red-600">En retard</span>}
          <StatusBadge status={order.status} />
        </div>
      </div>

      {order.status === "annule" && <Alert>Commande annulée — motif : {order.cancel_reason}</Alert>}
      {error && <Alert>{error}</Alert>}

      <Card title="Client">
        <p className="font-semibold">{order.customer.full_name}</p>
        <p className="text-sm text-slate-600">{order.customer.phone}</p>
      </Card>

      <Card title="Articles">
        <ul className="space-y-1.5">
          {order.items.map((i) => (
            <li key={i.id} className="flex justify-between gap-2">
              <span>
                {i.quantity} × {i.label} <span className="text-sm text-slate-500">({fcfa(i.unit_price)})</span>
              </span>
              <span className="shrink-0 whitespace-nowrap tabular-nums">{fcfa(i.line_total)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-3 space-y-1 border-t border-slate-200 pt-3 text-sm">
          {order.discount > 0 && (
            <>
              <Row label="Sous-total" value={fcfa(order.subtotal)} />
              <Row label="Réduction" value={`− ${fcfa(order.discount)}`} />
            </>
          )}
          <Row label="Total" value={fcfa(order.total)} strong />
          <Row label="Payé" value={fcfa(order.paid_amount)} />
          <Row label="Reste à payer" value={fcfa(order.balance)} strong tone={order.balance > 0 ? "text-red-600" : "text-emerald-700"} />
        </dl>
      </Card>

      {order.payments.length > 0 && (
        <Card title="Paiements">
          <ul className="space-y-1.5 text-sm">
            {order.payments.map((p) => (
              <li key={p.id} className="flex justify-between gap-2">
                <span>
                  {dayTime(p.created_at)} · {methodLabel(p.method)}
                  {p.kind === "remboursement" && <span className="font-semibold text-red-600"> · remboursement ({p.reason})</span>}
                </span>
                <span className="shrink-0 whitespace-nowrap tabular-nums">{fcfa(p.amount)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Actions — jamais imprimées */}
      <div className="space-y-4 print:hidden">
        {!closed && next && canWork && (
          <Card title="Avancement">
            {next.to === "retire" && order.balance > 0 && (
              <p className="mb-3 text-sm font-medium text-amber-700">
                Il reste {fcfa(order.balance)} à payer. Un retrait sans paiement complet est signalé au propriétaire.
              </p>
            )}
            <Button className="w-full" disabled={busy} onClick={() => run(`/orders/${id}/status`, { status: next.to })}>
              {next.label}
            </Button>
          </Card>
        )}

        {order.status !== "annule" && order.balance > 0 && (
          <Card title="Encaisser">
            <div className="space-y-3">
              <Field
                label="Montant (FCFA)"
                type="number"
                inputMode="numeric"
                min={1}
                max={order.balance}
                placeholder={String(order.balance)}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              <MethodPicker value={method} onChange={setMethod} />
              <Button
                className="w-full"
                disabled={busy || amountN <= 0}
                onClick={async () => {
                  if (await run(`/orders/${id}/payments`, { amount: amountN, method })) setAmount("");
                }}
              >
                Encaisser {fcfa(amountN)}
              </Button>
            </div>
          </Card>
        )}

        <Card title="Client & ticket">
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="whatsapp" onClick={() => whatsapp("created")}>
              Envoyer la facture sur WhatsApp
            </Button>
            {order.status === "pret" && (
              <Button variant="whatsapp" onClick={() => whatsapp("ready")}>
                Prévenir : commande prête
              </Button>
            )}
            {order.status !== "annule" && order.balance > 0 && (
              <Button variant="secondary" onClick={() => whatsapp("payment_reminder")}>
                Rappel de paiement
              </Button>
            )}
            <Button variant="secondary" onClick={() => window.print()}>
              Imprimer le ticket
            </Button>
          </div>
        </Card>

        {boss && order.paid_amount > 0 && (
          <Card title="Remboursement">
            {refunding ? (
              <div className="space-y-3">
                <Field
                  label="Montant à rembourser (FCFA)"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={order.paid_amount}
                  placeholder={String(order.paid_amount)}
                  value={refund.amount}
                  onChange={(e) => setRefund({ ...refund, amount: e.target.value })}
                />
                <MethodPicker value={refund.method} onChange={(m) => setRefund({ ...refund, method: m })} />
                <Field label="Motif (obligatoire, visible dans le journal)" value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })} />
                <div className="flex gap-2">
                  <Button
                    variant="danger"
                    disabled={busy || refund.reason.trim().length < 3}
                    onClick={async () => {
                      const body = { amount: Number(refund.amount) || order.paid_amount, method: refund.method, reason: refund.reason.trim() };
                      if (await run(`/orders/${id}/refund`, body)) {
                        setRefunding(false);
                        setRefund({ amount: "", method: "especes", reason: "" });
                      }
                    }}
                  >
                    Rembourser {fcfa(Number(refund.amount) || order.paid_amount)}
                  </Button>
                  <Button variant="secondary" onClick={() => setRefunding(false)}>
                    Retour
                  </Button>
                </div>
              </div>
            ) : (
              <Button variant="danger" onClick={() => setRefunding(true)}>
                Rembourser le client
              </Button>
            )}
          </Card>
        )}

        {boss && !closed && (
          <Card title="Annulation">
            {cancelling ? (
              <div className="space-y-3">
                <Field label="Motif (obligatoire, visible dans le journal)" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
                <div className="flex gap-2">
                  <Button variant="danger" disabled={busy || reason.trim().length < 3} onClick={() => run(`/orders/${id}/cancel`, { reason: reason.trim() })}>
                    Confirmer l’annulation
                  </Button>
                  <Button variant="secondary" onClick={() => setCancelling(false)}>
                    Retour
                  </Button>
                </div>
              </div>
            ) : order.paid_amount > 0 ? (
              <p className="text-sm text-slate-600">Remboursez d’abord les {fcfa(order.paid_amount)} encaissés pour pouvoir annuler.</p>
            ) : (
              <Button variant="danger" onClick={() => setCancelling(true)}>
                Annuler la commande
              </Button>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}

function Row({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: string }) {
  return (
    <div className={`flex justify-between ${strong ? "text-base font-bold" : ""} ${tone ?? ""}`}>
      <dt>{label}</dt>
      <dd className="shrink-0 whitespace-nowrap tabular-nums">{value}</dd>
    </div>
  );
}
