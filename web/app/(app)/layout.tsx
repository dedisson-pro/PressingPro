"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Logo } from "@/components/ui";
import { logout, useUser } from "@/lib/api";
import { ROLE } from "@/lib/format";

const ALL = ["owner", "manager", "employee", "cashier"];
// L'ordre compte : sur téléphone, les 4 premières entrées autorisées sont dans la barre, le reste sous « Plus ».
const NAV = [
  { href: "/tableau-de-bord", label: "Tableau de bord", short: "Patron", roles: ["owner", "manager"] },
  { href: "/depot", label: "Nouveau dépôt", short: "Dépôt", roles: ["owner", "manager", "employee"] },
  { href: "/commandes", label: "Commandes", short: "Commandes", roles: ALL },
  { href: "/caisse", label: "Caisse", short: "Caisse", roles: ["owner", "manager", "cashier"] },
  { href: "/clients", label: "Clients", short: "Clients", roles: ALL },
  { href: "/tarifs", label: "Tarifs", short: "Tarifs", roles: ["owner", "manager"] },
  { href: "/equipe", label: "Équipe", short: "Équipe", roles: ["owner"] },
  { href: "/journal", label: "Journal d’audit", short: "Journal", roles: ["owner"] },
  { href: "/compte", label: "Mon compte", short: "Compte", roles: ALL },
];

export default function AppLayout({ children }: { children: ReactNode }) {
  const user = useUser();
  const router = useRouter();
  const path = usePathname();
  const [more, setMore] = useState(false);

  useEffect(() => {
    if (user === null) router.replace("/login");
  }, [user, router]);

  useEffect(() => {
    if (!more) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMore(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [more]);

  if (!user) return null;
  const items = NAV.filter((n) => n.roles.includes(user.role));
  const primary = items.slice(0, 4);
  const secondary = items.slice(4);
  const active = (href: string) => path === href || path.startsWith(`${href}/`);
  const tab = (on: boolean) => `flex-1 py-3.5 text-center text-sm font-semibold ${on ? "text-brand-600" : "text-slate-500"}`;

  return (
    <div className="min-h-screen lg:pl-60">
      {/* Barre latérale (ordinateur) */}
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col bg-brand-900 p-4 text-white lg:flex print:hidden">
        <div className="px-2 py-3">
          <Logo light />
        </div>
        <nav className="mt-6 flex-1 space-y-1 overflow-y-auto">
          {items.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={`block rounded-xl px-3 py-2.5 text-sm font-medium ${active(n.href) ? "bg-brand-600 text-white" : "text-brand-100 hover:bg-white/10"}`}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-white/15 px-2 pt-4 text-sm">
          <p className="font-semibold">{user.full_name}</p>
          <p className="text-brand-100">{ROLE[user.role]}</p>
          <button onClick={logout} className="mt-3 text-brand-100 underline-offset-2 hover:underline">
            Se déconnecter
          </button>
        </div>
      </aside>

      {/* En-tête (téléphone) */}
      <header className="flex items-center justify-between gap-3 bg-white px-4 py-3 shadow-sm lg:hidden print:hidden">
        <Logo />
        <span className="truncate text-sm font-medium text-slate-600">{user.organization_name}</span>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-28 pt-5 sm:px-6 lg:pb-10 lg:pt-8">{children}</main>

      {/* Menu « Plus » (téléphone) */}
      {more && (
        <div className="fixed inset-0 z-20 lg:hidden print:hidden">
          <button aria-label="Fermer le menu" className="absolute inset-0 bg-slate-900/40" onClick={() => setMore(false)} />
          <div role="dialog" aria-label="Autres pages" className="absolute inset-x-0 bottom-0 rounded-t-3xl bg-white p-4 pb-6 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="font-semibold">{user.full_name}</p>
                <p className="text-sm text-slate-600">{ROLE[user.role]}</p>
              </div>
              <button className="min-h-10 rounded-full bg-slate-100 px-4 text-sm font-medium" onClick={() => setMore(false)}>
                Fermer
              </button>
            </div>
            <nav className="divide-y divide-slate-100">
              {secondary.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  onClick={() => setMore(false)}
                  className={`flex items-center justify-between py-3.5 font-medium ${active(n.href) ? "text-brand-600" : "text-slate-800"}`}
                >
                  {n.label}
                  <span className="text-slate-400" aria-hidden>
                    ›
                  </span>
                </Link>
              ))}
              <button onClick={logout} className="w-full py-3.5 text-left font-medium text-red-700">
                Se déconnecter
              </button>
            </nav>
          </div>
        </div>
      )}

      {/* Navigation basse (téléphone) */}
      <nav className="fixed inset-x-0 bottom-0 z-10 flex border-t border-slate-200 bg-white lg:hidden print:hidden">
        {primary.map((n) => (
          <Link key={n.href} href={n.href} className={tab(active(n.href))}>
            {n.short}
          </Link>
        ))}
        <button className={tab(more || secondary.some((n) => active(n.href)))} aria-expanded={more} onClick={() => setMore(true)}>
          Plus
        </button>
      </nav>
    </div>
  );
}
