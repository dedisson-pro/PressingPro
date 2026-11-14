"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthShell } from "@/components/AuthShell";
import { Alert, Button, Field } from "@/components/ui";
import { api, saveSession, type Session } from "@/lib/api";

export default function RegisterPage() {
  const router = useRouter();
  const [f, setF] = useState({ pressing_name: "", pressing_address: "", owner_name: "", phone: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      saveSession(await api<Session>("/auth/register", { body: { ...f, pressing_address: f.pressing_address || null } }));
      router.replace("/depot");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Inscrire mon pressing" subtitle="Deux minutes, et vous enregistrez votre premier dépôt.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nom du pressing" placeholder="Pressing Cocody" value={f.pressing_name} onChange={set("pressing_name")} required minLength={2} />
        <Field label="Adresse (facultatif)" placeholder="Cocody, Riviera 2" value={f.pressing_address} onChange={set("pressing_address")} />
        <Field label="Votre nom" autoComplete="name" value={f.owner_name} onChange={set("owner_name")} required minLength={2} />
        <Field label="Votre numéro de téléphone" type="tel" inputMode="tel" autoComplete="tel" placeholder="07 00 00 00 00" value={f.phone} onChange={set("phone")} required />
        <Field label="Mot de passe (6 caractères minimum)" type="password" autoComplete="new-password" value={f.password} onChange={set("password")} required minLength={6} />
        {error && <Alert>{error}</Alert>}
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Création…" : "Créer mon pressing"}
        </Button>
      </form>
      <p className="mt-5 text-center text-sm text-slate-600">
        Déjà inscrit ?{" "}
        <Link href="/login" className="font-semibold text-brand-600 hover:underline">
          Se connecter
        </Link>
      </p>
    </AuthShell>
  );
}
