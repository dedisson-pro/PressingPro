"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Card, Field } from "@/components/ui";
import { api, useUser } from "@/lib/api";
import { dayTime, fcfa, METHODS } from "@/lib/format";
import type { CashCurrent, CashSession, Method } from "@/lib/types";

const signed = (n: number) => (n > 0 ? `+ ${fcfa(n)}` : n < 0 ? `− ${fcfa(-n)}` : fcfa(0));
const gapTone = (n: number) => (n === 0 ? "text-emerald-700" : "text-red-600");

export default function CashPage() {
  const user = useUser();
  const boss = user?.role === "owner" || user?.role === "manager";
  const [current, setCurrent] = useState<CashCurrent | null>(null);
  const [history, setHistory] = useState<CashSession[]>([]);
  const [closed, setClosed] = useState<CashSession | null>(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const [float, setFloat] = useState("");
  const [declared, setDeclared] = useState<Partial<Record<Method, string>>>({});
  const [confirming, setConfirming] = useState(false);
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");

  const load = useCallback(async () => {
    try {
      setCurrent(await api<CashCurrent>("/cash/current"));
      if (boss) setHistory(await api<CashSession[]>("/cash/sessions?limit=10"));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [boss]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- chargement initial depuis l'API
    load();
  }, [load]);

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setInfo("");
    try {
      await fn();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const open = () =>
    act(async () => {
      await api("/cash/open", { body: { opening_float: Number(float) || 0 } });
      setClosed(null);
      setFloat("");
    });

  const close = () =>
    act(async () => {
      const body = Object.fromEntries(METHODS.map((m) => [m.value, Number(declared[m.value]) || 0]));
      setClosed(await api<CashSession>("/cash/close", { body: { declared: body } }));
      setDeclared({});
      setConfirming(false);
    });

  const expense = () =>
    act(async () => {
      await api("/expenses", { body: { label: label.trim(), amount: Number(amount) } });
      setInfo(`Dépense enregistrée : ${label.trim()} — ${fcfa(Number(amount))}`);
      setLabel("");
      setAmount("");
    });

  if (!current) return error ? <Alert>{error}</Alert> : <p className="py-10 text-center text-slate-500">Chargement…</p>;
  const declaredTotal = METHODS.reduce((s, m) => s + (Number(declared[m.value]) || 0), 0);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">Caisse</h1>
      {error && <Alert>{error}</Alert>}
      {info && <Alert tone="success">{info}</Alert>}

      {closed && <Result session={closed} title="Caisse fermée — rapprochement" />}

      {!current.open ? (
        <Card title="Ouvrir la caisse">
          <div className="space-y-3">
            <Field label="Fond de caisse en espèces (FCFA)" type="number" inputMode="numeric" min={0} placeholder="0" value={float} onChange={(e) => setFloat(e.target.value)} />
            <Button className="w-full" disabled={busy} onClick={open}>
              Ouvrir la caisse
            </Button>
          </div>
        </Card>
      ) : (
        <>
          <Card title="Caisse ouverte">
            <p className="text-sm text-slate-600">
              Depuis le {dayTime(current.session!.opened_at)} · fond de caisse {fcfa(current.session!.opening_float)}
            </p>
            {current.expected && (
              <ul className="mt-3 space-y-1.5 border-t border-slate-200 pt-3 text-sm">
                <li className="font-medium text-slate-500">Montants attendus à cet instant</li>
                {METHODS.filter((m) => current.expected![m.value]).map((m) => (
                  <li key={m.value} className="flex justify-between">
                    <span>{m.label}</span>
                    <span className="font-semibold tabular-nums">{fcfa(current.expected![m.value])}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Enregistrer une dépense (espèces)">
            <div className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
              <Field label="Motif" placeholder="Lessive, électricité…" value={label} onChange={(e) => setLabel(e.target.value)} />
              <Field label="Montant (FCFA)" type="number" inputMode="numeric" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
              <Button variant="secondary" disabled={busy || label.trim().length < 2 || !(Number(amount) > 0)} onClick={expense}>
                Ajouter
              </Button>
            </div>
          </Card>

          <Card title="Fermer la caisse">
            <p className="mb-3 text-sm text-slate-600">Comptez ce que vous avez réellement, moyen par moyen. Le rapprochement est envoyé au propriétaire.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {METHODS.map((m) => (
                <Field
                  key={m.value}
                  label={`${m.label} (FCFA)`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  placeholder="0"
                  value={declared[m.value] ?? ""}
                  onChange={(e) => setDeclared({ ...declared, [m.value]: e.target.value })}
                />
              ))}
            </div>
            <div className="mt-3 flex justify-between text-sm">
              <span className="text-slate-600">Total déclaré</span>
              <span className="font-bold tabular-nums">{fcfa(declaredTotal)}</span>
            </div>
            {confirming ? (
              <div className="mt-3 flex gap-2">
                <Button className="flex-1" disabled={busy} onClick={close}>
                  Confirmer : {fcfa(declaredTotal)}
                </Button>
                <Button variant="secondary" onClick={() => setConfirming(false)}>
                  Retour
                </Button>
              </div>
            ) : (
              <Button className="mt-3 w-full" variant="secondary" onClick={() => setConfirming(true)}>
                Fermer la caisse
              </Button>
            )}
          </Card>
        </>
      )}

      {boss && history.filter((s) => s.closed_at && s.id !== closed?.id).length > 0 && (
        <Card title="Dernières fermetures">
          <ul className="divide-y divide-slate-100 text-sm">
            {history
              .filter((s) => s.closed_at && s.id !== closed?.id)
              .map((s) => (
                <li key={s.id} className="flex justify-between py-2">
                  <span>{dayTime(s.closed_at!)}</span>
                  <span className={`font-semibold tabular-nums ${gapTone(s.gap ?? 0)}`}>{s.gap ? `Écart ${signed(s.gap)}` : "Aucun écart"}</span>
                </li>
              ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function Result({ session, title }: { session: CashSession; title: string }) {
  const rows = METHODS.filter((m) => session.expected?.[m.value] || session.declared?.[m.value]);
  const gap = session.gap ?? 0;
  return (
    <Card title={title}>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-slate-500">
            <th className="pb-2 font-medium">Moyen</th>
            <th className="pb-2 pl-3 text-right font-medium">Attendu</th>
            <th className="pb-2 pl-3 text-right font-medium">Déclaré</th>
            <th className="pb-2 pl-3 text-right font-medium">Écart</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((m) => {
            const e = session.expected?.[m.value] ?? 0;
            const d = session.declared?.[m.value] ?? 0;
            return (
              <tr key={m.value}>
                <td className="py-2">{m.label}</td>
                <td className="py-2 pl-3 text-right tabular-nums">{fcfa(e)}</td>
                <td className="py-2 pl-3 text-right tabular-nums">{fcfa(d)}</td>
                <td className={`py-2 pl-3 text-right font-semibold tabular-nums ${gapTone(d - e)}`}>{signed(d - e)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className={`mt-3 border-t border-slate-200 pt-3 text-base font-bold ${gapTone(gap)}`}>
        {gap === 0 ? "Caisse juste : aucun écart." : gap < 0 ? `Il manque ${fcfa(-gap)}.` : `Excédent de ${fcfa(gap)}.`}
      </p>
    </Card>
  );
}
