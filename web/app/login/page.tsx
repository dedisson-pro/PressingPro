"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthShell } from "@/components/AuthShell";
import { Alert, Button, Field } from "@/components/ui";
import { api, saveSession, type Session } from "@/lib/api";
import { homeFor } from "@/lib/format";

export default function LoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const session = await api<Session>("/auth/login", { body: { phone, password } });
      saveSession(session);
      router.replace(homeFor(session.user.role));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Connexion" subtitle="Votre pressing, partout, tout le temps.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Numéro de téléphone" type="tel" inputMode="tel" autoComplete="tel" placeholder="07 00 00 00 00" value={phone} onChange={(e) => setPhone(e.target.value)} required />
        <Field label="Mot de passe" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <Alert>{error}</Alert>}
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Connexion…" : "Se connecter"}
        </Button>
        <p className="text-center text-sm">
          <Link href="/mot-de-passe-oublie" className="font-medium text-slate-600 hover:underline">
            Mot de passe oublié ?
          </Link>
        </p>
      </form>
      <p className="mt-5 text-center text-sm text-slate-600">
        Pas encore de compte ?{" "}
        <Link href="/inscription" className="font-semibold text-brand-600 hover:underline">
          Inscrire mon pressing
        </Link>
      </p>
    </AuthShell>
  );
}
