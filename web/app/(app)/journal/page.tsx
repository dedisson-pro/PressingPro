"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui";
import { api } from "@/lib/api";
import { dayTime, fcfa, METHODS, STATUS } from "@/lib/format";
import type { AuditEntry, Status } from "@/lib/types";

const ACTIONS: Record<string, { label: string; sensitive?: boolean }> = {
  commande_creee: { label: "Commande créée" },
  paiement_enregistre: { label: "Paiement enregistré" },
  statut_change: { label: "Statut modifié" },
  reduction: { label: "Réduction accordée", sensitive: true },
  prix_hors_tarif: { label: "Prix différent du tarif", sensitive: true },
  commande_annulee: { label: "Commande annulée", sensitive: true },
  remboursement: { label: "Remboursement", sensitive: true },
  retrait_avec_impaye: { label: "Retrait sans paiement complet", sensitive: true },
  caisse_ouverte: { label: "Caisse ouverte" },
  caisse_fermee: { label: "Caisse fermée" },
  depense: { label: "Dépense" },
  whatsapp_prepare: { label: "Message WhatsApp préparé" },
  employe_cree: { label: "Compte créé" },
  employe_modifie: { label: "Compte modifié" },
  tarif_cree: { label: "Tarif créé" },
  tarif_modifie: { label: "Tarif modifié", sensitive: true },
  mot_de_passe_change: { label: "Mot de passe changé" },
  mot_de_passe_reinitialise: { label: "Mot de passe réinitialisé", sensitive: true },
  code_secours_genere: { label: "Code de secours créé" },
};

// Les valeurs techniques de l'API sont traduites avant affichage
const human = (v: unknown) => {
  const s = String(v);
  return STATUS[s as Status]?.label ?? METHODS.find((m) => m.value === s)?.label ?? s;
};

function detail(e: AuditEntry): string {
  const d = e.details ?? {};
  const parts = [
    d.numero,
    d.client,
    d.methode && human(d.methode),
    d.libelle,
    d.nom,
    d.motif && `motif : ${d.motif}`,
    d.avant && d.apres && typeof d.avant === "string" && `${human(d.avant)} → ${human(d.apres)}`,
  ];
  return parts.filter(Boolean).join(" · ");
}

export default function AuditPage() {
  const [onlySensitive, setOnlySensitive] = useState(false);
  const [rows, setRows] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<AuditEntry[]>("/audit-logs?limit=300")
      .then(setRows)
      .catch((e: Error) => setError(e.message));
  }, []);

  const shown = rows?.filter((r) => !onlySensitive || ACTIONS[r.action]?.sensitive || (r.action === "caisse_fermee" && r.amount));

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Journal d’audit</h1>
          <p className="text-sm text-slate-600">Qui a fait quoi, et quand. Ce journal ne peut pas être modifié.</p>
        </div>
        <button
          aria-pressed={onlySensitive}
          onClick={() => setOnlySensitive(!onlySensitive)}
          className={`min-h-10 rounded-full px-4 text-sm font-medium ring-1 ring-inset ${onlySensitive ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-700 ring-slate-300"}`}
        >
          Actions sensibles seulement
        </button>
      </div>
      {error && <Alert>{error}</Alert>}
      {rows === null && !error && <p className="py-10 text-center text-slate-500">Chargement…</p>}
      {shown?.length === 0 && <p className="rounded-2xl bg-white p-10 text-center ring-1 ring-slate-200/70">Aucune action.</p>}
      <ul className="divide-y divide-slate-100 rounded-2xl bg-white shadow-sm ring-1 ring-slate-200/70">
        {shown?.map((r) => {
          const a = ACTIONS[r.action] ?? { label: r.action };
          const flagged = a.sensitive || (r.action === "caisse_fermee" && !!r.amount);
          const body = (
            <div className="flex items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="font-medium">
                  {flagged && <span className="mr-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">Sensible</span>}
                  {a.label}
                </p>
                <p className="truncate text-sm text-slate-600">
                  {dayTime(r.at)} · {r.user}
                  {detail(r) && ` · ${detail(r)}`}
                </p>
              </div>
              {r.amount !== null && r.amount !== 0 && (
                <span className={`shrink-0 whitespace-nowrap font-semibold tabular-nums ${r.amount < 0 ? "text-red-600" : ""}`}>{r.amount < 0 ? `− ${fcfa(-r.amount)}` : fcfa(r.amount)}</span>
              )}
            </div>
          );
          return (
            <li key={r.id}>
              {r.entity === "order" && r.entity_id ? (
                <Link href={`/commandes/${r.entity_id}`} className="block hover:bg-slate-50">
                  {body}
                </Link>
              ) : (
                body
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
