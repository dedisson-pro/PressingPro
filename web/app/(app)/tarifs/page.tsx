"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Alert, Button, Card, Field } from "@/components/ui";
import { api } from "@/lib/api";
import { fcfa } from "@/lib/format";
import type { Service } from "@/lib/types";

export default function PricesPage() {
  const [services, setServices] = useState<Service[] | null>(null);
  const [editId, setEditId] = useState<number | null>(null);
  const [edit, setEdit] = useState({ name: "", price: "" });
  const [add, setAdd] = useState({ name: "", price: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      api<Service[]>("/services?include_inactive=true")
        .then(setServices)
        .catch((e: Error) => setError(e.message)),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await fn();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const create = (e: FormEvent) => {
    e.preventDefault();
    act(async () => {
      await api("/services", { body: { name: add.name.trim(), price: Number(add.price) } });
      setAdd({ name: "", price: "" });
    });
  };

  const save = (id: number) =>
    act(async () => {
      await api(`/services/${id}`, { method: "PATCH", body: { name: edit.name.trim(), price: Number(edit.price) } });
      setEditId(null);
    });

  const validPrice = (v: string) => v !== "" && Number(v) >= 0 && Number.isInteger(Number(v));

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Tarifs</h1>
        <p className="text-sm text-slate-600">Les articles proposés au comptoir et leur prix. Un changement de prix ne modifie pas les commandes déjà enregistrées.</p>
      </div>
      {error && <Alert>{error}</Alert>}

      <Card title="Ajouter un article">
        <form onSubmit={create} className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
          <Field label="Article" placeholder="Chaussures, tapis…" value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} required />
          <Field label="Prix (FCFA)" type="number" inputMode="numeric" min={0} step={1} value={add.price} onChange={(e) => setAdd({ ...add, price: e.target.value })} required />
          <Button type="submit" disabled={busy || !add.name.trim() || !validPrice(add.price)}>
            Ajouter
          </Button>
        </form>
      </Card>

      <Card title={`Articles (${services?.filter((s) => s.is_active).length ?? 0} actifs)`}>
        {services === null ? (
          <p className="text-sm text-slate-500">Chargement…</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {services.map((s) => (
              <li key={s.id} className="py-2.5">
                {editId === s.id ? (
                  <div className="grid gap-2 sm:grid-cols-[1fr_9rem_auto_auto] sm:items-end">
                    <Field label="Article" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus />
                    <Field label="Prix (FCFA)" type="number" inputMode="numeric" min={0} step={1} value={edit.price} onChange={(e) => setEdit({ ...edit, price: e.target.value })} />
                    <Button disabled={busy || !edit.name.trim() || !validPrice(edit.price)} onClick={() => save(s.id)}>
                      Enregistrer
                    </Button>
                    <Button variant="secondary" onClick={() => setEditId(null)}>
                      Retour
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <div className={s.is_active ? "" : "opacity-50"}>
                      <p className="font-medium">{s.name}</p>
                      <p className="text-sm tabular-nums text-slate-600">
                        {fcfa(s.price)}
                        {!s.is_active && " · masqué au comptoir"}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      {s.is_active && (
                        <Button
                          variant="secondary"
                          onClick={() => {
                            setEditId(s.id);
                            setEdit({ name: s.name, price: String(s.price) });
                          }}
                        >
                          Modifier
                        </Button>
                      )}
                      <Button variant="secondary" disabled={busy} onClick={() => act(() => api(`/services/${s.id}`, { method: "PATCH", body: { is_active: !s.is_active } }))}>
                        {s.is_active ? "Masquer" : "Réafficher"}
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
