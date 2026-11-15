"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BarChart } from "@/components/BarChart";
import { Alert, Card } from "@/components/ui";
import { api, useUser } from "@/lib/api";
import { fcfa, METHODS, ROLE, STATUS } from "@/lib/format";
import type { Alert as AlertT, DayPoint, Status, TeamRow, Today } from "@/lib/types";

const SEVERITY: Record<AlertT["severity"], { label: string; tone: string }> = {
  high: { label: "Urgent", tone: "bg-red-100 text-red-700" },
  medium: { label: "À vérifier", tone: "bg-amber-100 text-amber-800" },
  low: { label: "Info", tone: "bg-slate-100 text-slate-700" },
};

// Où aller pour comprendre une alerte
const ALERT_LINK: Record<string, string> = {
  ecart_caisse: "/caisse",
  annulations: "/journal",
  remboursements: "/journal",
  reductions: "/journal",
  prix_hors_tarif: "/journal",
  retraits_impayes: "/journal",
  retard: "/commandes",
  non_retirees: "/commandes",
  impayes: "/clients",
};

const utcDate = (iso: string) => new Date(`${iso}T12:00:00Z`);

export default function DashboardPage() {
  const user = useUser();
  const [today, setToday] = useState<Today | null>(null);
  const [series, setSeries] = useState<DayPoint[]>([]);
  const [team, setTeam] = useState<TeamRow[]>([]);
  const [error, setError] = useState("");
  const isOwner = user?.role === "owner";

  useEffect(() => {
    let on = true;
    const load = () => {
      Promise.all([
        api<Today>("/dashboard/today"),
        api<DayPoint[]>("/dashboard/revenue?days=7"),
        isOwner ? api<TeamRow[]>("/dashboard/team") : Promise.resolve([]),
      ])
        .then(([t, s, tm]) => {
          if (!on) return;
          setToday(t);
          setSeries(s);
          setTeam(tm);
          setError("");
        })
        .catch((e: Error) => on && setError(e.message));
    };
    load();
    const timer = setInterval(load, 60_000); // le patron laisse la page ouverte : rafraîchie chaque minute
    return () => {
      on = false;
      clearInterval(timer);
    };
  }, [isOwner]);

  if (!today) return error ? <Alert>{error}</Alert> : <p className="py-10 text-center text-slate-500">Chargement…</p>;

  const tiles = [
    { label: "Chiffre d’affaires", value: fcfa(today.revenue), hint: `${today.orders} commande(s)` },
    { label: "Encaissé", value: fcfa(today.collected), hint: "argent réellement entré" },
    { label: "Reste dû", value: fcfa(today.unpaid_total), hint: "toutes commandes confondues", tone: today.unpaid_total > 0 ? "text-red-600" : "" },
    { label: "Panier moyen", value: fcfa(today.average_basket) },
    { label: "Dépenses", value: fcfa(today.expenses) },
    { label: "Encaissé − dépenses", value: fcfa(today.estimated_profit) },
  ];
  const methods = METHODS.filter((m) => today.collected_by_method[m.value]);
  const active = (["recu", "en_traitement", "pret"] as Status[]).map((s) => ({ s, n: today.orders_by_status[s] ?? 0 }));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Votre pressing aujourd’hui</h1>
        <p className="text-sm text-slate-600">
          {user?.organization_name} · {utcDate(today.date).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}
        </p>
      </div>
      {error && <Alert>{error}</Alert>}
      {isOwner && user?.has_recovery_code === false && (
        <Link href="/compte" className="block rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100">
          <span className="font-semibold">Créez votre code de secours.</span> Sans lui, vous ne pourrez pas récupérer votre compte si vous oubliez votre mot de passe. ›
        </Link>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70">
            <p className="text-sm text-slate-600">{t.label}</p>
            <p className={`mt-1 text-xl font-extrabold tabular-nums sm:text-2xl ${t.tone ?? ""}`}>{t.value}</p>
            {t.hint && <p className="mt-0.5 text-xs text-slate-500">{t.hint}</p>}
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <Card title={`Alertes (${today.alerts.length})`}>
          {today.alerts.length === 0 ? (
            <p className="text-sm text-slate-600">Rien à signaler aujourd’hui.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {today.alerts.map((a) => (
                <li key={a.type}>
                  <Link href={ALERT_LINK[a.type] ?? "/journal"} className="flex items-center gap-3 py-2.5 hover:bg-slate-50">
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${SEVERITY[a.severity].tone}`}>{SEVERITY[a.severity].label}</span>
                    <span className="text-sm">{a.message}</span>
                    <span className="ml-auto text-slate-400" aria-hidden>
                      ›
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Chiffre d’affaires — 7 derniers jours">
          <BarChart
            caption="Chiffre d’affaires par jour sur 7 jours"
            points={series.map((p) => ({
              label: utcDate(p.date).toLocaleDateString("fr-FR", { weekday: "short", timeZone: "UTC" }).replace(".", ""),
              longLabel: utcDate(p.date).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }),
              value: p.revenue,
              note: `${p.orders} commande(s) · ${fcfa(p.collected)} encaissés`,
            }))}
          />
        </Card>

        <Card title="Encaissé par moyen de paiement">
          {methods.length === 0 ? (
            <p className="text-sm text-slate-600">Aucun encaissement aujourd’hui.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {methods.map((m) => (
                <li key={m.value} className="flex justify-between">
                  <span>{m.label}</span>
                  <span className="font-semibold tabular-nums">{fcfa(today.collected_by_method[m.value])}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Commandes en cours">
          <ul className="grid grid-cols-3 gap-2 text-center">
            {active.map(({ s, n }) => (
              <li key={s} className="rounded-xl bg-slate-50 p-3">
                <p className="text-2xl font-extrabold tabular-nums">{n}</p>
                <p className="text-xs text-slate-600">{STATUS[s].label}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {isOwner && team.length > 0 && (
        <Card title="Équipe aujourd’hui">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[30rem] text-sm">
              <thead>
                <tr className="text-left text-slate-500">
                  <th className="pb-2 font-medium">Nom</th>
                  <th className="pb-2 text-right font-medium">Commandes</th>
                  <th className="pb-2 text-right font-medium">Vendu</th>
                  <th className="pb-2 text-right font-medium">Encaissé</th>
                  <th className="pb-2 text-right font-medium">Actions sensibles</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {team.map((t) => (
                  <tr key={t.user_id}>
                    <td className="py-2">
                      <span className="font-medium">{t.name}</span> <span className="text-slate-500">· {ROLE[t.role]}</span>
                    </td>
                    <td className="py-2 text-right tabular-nums">{t.orders}</td>
                    <td className="py-2 text-right tabular-nums">{fcfa(t.revenue)}</td>
                    <td className="py-2 text-right tabular-nums">{fcfa(t.collected)}</td>
                    <td className={`py-2 text-right tabular-nums ${t.sensitive_actions ? "font-bold text-amber-700" : ""}`}>{t.sensitive_actions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
