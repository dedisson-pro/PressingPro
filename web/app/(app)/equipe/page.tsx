"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Alert, Button, Card, Field } from "@/components/ui";
import { api } from "@/lib/api";
import { ROLE } from "@/lib/format";
import type { Role, StaffUser } from "@/lib/types";

const STAFF: { value: Role; hint: string }[] = [
  { value: "employee", hint: "crée les dépôts, fait avancer les commandes, encaisse" },
  { value: "cashier", hint: "encaisse et tient la caisse, sans créer de commande" },
  { value: "manager", hint: "tout, sauf l’équipe et le journal d’audit" },
];

export default function TeamPage() {
  const [users, setUsers] = useState<StaffUser[] | null>(null);
  const [f, setF] = useState({ full_name: "", phone: "", password: "", role: "employee" as Role });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [resetId, setResetId] = useState<number | null>(null);
  const [newPass, setNewPass] = useState("");
  const [info, setInfo] = useState("");

  const load = useCallback(
    () =>
      api<StaffUser[]>("/users")
        .then(setUsers)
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

  const add = (e: FormEvent) => {
    e.preventDefault();
    act(async () => {
      await api("/users", { body: f });
      setF({ full_name: "", phone: "", password: "", role: "employee" });
    });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">Équipe</h1>
      {error && <Alert>{error}</Alert>}
      {info && <Alert tone="success">{info}</Alert>}

      <Card title="Comptes">
        {users === null ? (
          <p className="text-sm text-slate-500">Chargement…</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {users.map((u) => (
              <li key={u.id} className="py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className={u.is_active ? "" : "opacity-50"}>
                    <p className="font-medium">{u.full_name}</p>
                    <p className="text-sm text-slate-600">
                      {ROLE[u.role]} · {u.phone}
                      {!u.is_active && " · désactivé"}
                    </p>
                  </div>
                  {u.role !== "owner" && (
                    <Button variant={u.is_active ? "danger" : "secondary"} disabled={busy} onClick={() => act(() => api(`/users/${u.id}`, { method: "PATCH", body: { is_active: !u.is_active } }))}>
                      {u.is_active ? "Désactiver" : "Réactiver"}
                    </Button>
                  )}
                </div>
                {u.role !== "owner" &&
                  (resetId === u.id ? (
                    <div className="mt-2 flex flex-wrap items-end gap-2">
                      <Field label="Nouveau mot de passe (4 caractères minimum)" className="min-w-52 flex-1" value={newPass} onChange={(e) => setNewPass(e.target.value)} autoFocus />
                      <Button
                        disabled={busy || newPass.length < 4}
                        onClick={() =>
                          act(async () => {
                            await api(`/users/${u.id}`, { method: "PATCH", body: { password: newPass } });
                            setInfo(`Mot de passe de ${u.full_name} modifié. Communiquez-le-lui.`);
                            setResetId(null);
                            setNewPass("");
                          })
                        }
                      >
                        Enregistrer
                      </Button>
                      <Button variant="secondary" onClick={() => setResetId(null)}>
                        Retour
                      </Button>
                    </div>
                  ) : (
                    <button
                      className="mt-1 text-sm font-medium text-brand-600 hover:underline"
                      onClick={() => {
                        setResetId(u.id);
                        setNewPass("");
                        setInfo("");
                      }}
                    >
                      Changer son mot de passe
                    </button>
                  ))}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Ajouter un membre">
        <form onSubmit={add} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nom" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} required minLength={2} />
            <Field label="Téléphone (identifiant)" type="tel" inputMode="tel" placeholder="07 00 00 00 00" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required />
          </div>
          <Field label="Mot de passe provisoire (4 caractères minimum)" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required minLength={4} />
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-medium text-slate-700">Rôle</legend>
            {STAFF.map((r) => (
              <label key={r.value} className={`flex cursor-pointer gap-3 rounded-xl p-3 ring-1 ring-inset ${f.role === r.value ? "bg-brand-50 ring-brand-500" : "ring-slate-200"}`}>
                <input type="radio" name="role" className="mt-1" checked={f.role === r.value} onChange={() => setF({ ...f, role: r.value })} />
                <span>
                  <span className="block font-medium">{ROLE[r.value]}</span>
                  <span className="text-sm text-slate-600">{r.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <Button type="submit" disabled={busy} className="w-full">
            Créer le compte
          </Button>
        </form>
      </Card>
    </div>
  );
}
