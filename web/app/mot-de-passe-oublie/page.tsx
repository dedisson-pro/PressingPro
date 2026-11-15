"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AuthShell } from "@/components/AuthShell";
import { Alert, Button, Field } from "@/components/ui";
import { api } from "@/lib/api";

const SUPPORT = process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP; // ex. 2250700000000

export default function ForgotPage() {
  const [f, setF] = useState({ phone: "", recovery_code: "", new_password: "" });
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/auth/reset-password", { body: f });
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Mot de passe oublié" subtitle="Deux cas, selon votre rôle.">
      {done ? (
        <div className="space-y-4">
          <Alert tone="success">Mot de passe modifié. Votre code de secours a été utilisé : pensez à en créer un nouveau dans « Mon compte ».</Alert>
          <Link href="/login" className="flex min-h-11 items-center justify-center rounded-xl bg-brand-600 font-semibold text-white hover:bg-brand-700">
            Se connecter
          </Link>
        </div>
      ) : (
        <>
          <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
            <span className="font-semibold">Employé, caissier ou gérant :</span> demandez au propriétaire. Il change votre mot de passe depuis le menu « Équipe ».
          </p>
          <p className="mb-3 mt-4 text-sm text-slate-700">
            <span className="font-semibold">Propriétaire :</span> utilisez le code de secours créé dans « Mon compte ».
          </p>
          <form onSubmit={submit} className="space-y-4">
            <Field label="Numéro de téléphone" type="tel" inputMode="tel" placeholder="07 00 00 00 00" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required />
            <Field label="Code de secours" placeholder="XXXX-XXXX-XXXX" autoCapitalize="characters" value={f.recovery_code} onChange={(e) => setF({ ...f, recovery_code: e.target.value })} required minLength={8} />
            <Field label="Nouveau mot de passe (6 caractères minimum)" type="password" autoComplete="new-password" value={f.new_password} onChange={(e) => setF({ ...f, new_password: e.target.value })} required minLength={6} />
            {error && <Alert>{error}</Alert>}
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? "Vérification…" : "Changer mon mot de passe"}
            </Button>
          </form>
          {SUPPORT && (
            <p className="mt-4 text-center text-sm text-slate-600">
              Pas de code de secours ?{" "}
              <a href={`https://wa.me/${SUPPORT}`} className="font-semibold text-brand-600 hover:underline">
                Contacter l’assistance
              </a>
            </p>
          )}
          <p className="mt-4 text-center text-sm">
            <Link href="/login" className="font-medium text-slate-600 hover:underline">
              ← Retour à la connexion
            </Link>
          </p>
        </>
      )}
    </AuthShell>
  );
}
