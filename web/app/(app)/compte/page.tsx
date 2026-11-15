"use client";

import { useState, type FormEvent } from "react";
import { Alert, Button, Card, Field } from "@/components/ui";
import { api, logout, patchUser, useUser } from "@/lib/api";
import { ROLE } from "@/lib/format";

export default function AccountPage() {
  const user = useUser();
  const [f, setF] = useState({ current_password: "", new_password: "", confirm: "" });
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const [confirming, setConfirming] = useState(false);

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setError("");
    setInfo("");
    if (f.new_password !== f.confirm) return setError("Les deux nouveaux mots de passe ne sont pas identiques.");
    setBusy(true);
    try {
      await api("/auth/change-password", { body: { current_password: f.current_password, new_password: f.new_password } });
      setInfo("Mot de passe modifié.");
      setF({ current_password: "", new_password: "", confirm: "" });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function createCode() {
    setBusy(true);
    setCodeError("");
    try {
      const r = await api<{ recovery_code: string }>("/auth/recovery-code", { method: "POST" });
      setCode(r.recovery_code);
      patchUser({ has_recovery_code: true });
      setConfirming(false);
    } catch (err) {
      setCodeError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!user) return null;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">Mon compte</h1>

      <Card title="Profil">
        <p className="font-semibold">{user.full_name}</p>
        <p className="text-sm text-slate-600">
          {ROLE[user.role]} · {user.phone}
        </p>
        <p className="text-sm text-slate-600">{user.organization_name}</p>
      </Card>

      <Card title="Changer mon mot de passe">
        <form onSubmit={changePassword} className="space-y-3">
          <Field label="Mot de passe actuel" type="password" autoComplete="current-password" value={f.current_password} onChange={(e) => setF({ ...f, current_password: e.target.value })} required />
          <Field label="Nouveau mot de passe (6 caractères minimum)" type="password" autoComplete="new-password" value={f.new_password} onChange={(e) => setF({ ...f, new_password: e.target.value })} required minLength={6} />
          <Field label="Confirmer le nouveau mot de passe" type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} required minLength={6} />
          {error && <Alert>{error}</Alert>}
          {info && <Alert tone="success">{info}</Alert>}
          <Button type="submit" disabled={busy} className="w-full">
            Enregistrer
          </Button>
        </form>
      </Card>

      {user.role === "owner" && (
        <Card title="Code de secours">
          <p className="text-sm text-slate-700">Ce code permet de récupérer votre compte si vous oubliez votre mot de passe. Il s’affiche une seule fois : notez-le sur papier et rangez-le hors du pressing.</p>
          {codeError && (
            <div className="mt-3">
              <Alert>{codeError}</Alert>
            </div>
          )}
          {code ? (
            <div className="mt-3 rounded-xl bg-amber-50 p-4 text-center ring-1 ring-amber-200">
              <p className="select-all font-mono text-2xl font-bold tracking-wider">{code}</p>
              <p className="mt-2 text-sm text-amber-900">Notez-le maintenant. Il ne sera plus affiché.</p>
            </div>
          ) : confirming ? (
            <div className="mt-3 space-y-2">
              <p className="text-sm font-medium text-amber-800">Un nouveau code annule l’ancien.</p>
              <div className="flex gap-2">
                <Button disabled={busy} onClick={createCode}>
                  Créer un nouveau code
                </Button>
                <Button variant="secondary" onClick={() => setConfirming(false)}>
                  Retour
                </Button>
              </div>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button variant="secondary" disabled={busy} onClick={user.has_recovery_code ? () => setConfirming(true) : createCode}>
                {user.has_recovery_code ? "Remplacer mon code" : "Créer mon code de secours"}
              </Button>
              <span className={`text-sm font-medium ${user.has_recovery_code ? "text-emerald-700" : "text-red-600"}`}>{user.has_recovery_code ? "Un code existe déjà." : "Aucun code pour l’instant."}</span>
            </div>
          )}
        </Card>
      )}

      <Button variant="danger" className="w-full" onClick={logout}>
        Se déconnecter
      </Button>
    </div>
  );
}
