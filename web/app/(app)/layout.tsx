"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Logo } from "@/components/ui";
import { logout, useUser } from "@/lib/api";
import { ROLE } from "@/lib/format";

const ALL = ["owner", "manager", "employee", "cashier"];
const NAV = [
  { href: "/tableau-de-bord", label: "Tableau de bord", short: "Patron", roles: ["owner", "manager"] },
  { href: "/depot", label: "Nouveau dépôt", short: "Dépôt", roles: ["owner", "manager", "employee"] },
  { href: "/commandes", label: "Commandes", short: "Commandes", roles: ALL },
  { href: "/caisse", label: "Caisse", short: "Caisse", roles: ["owner", "manager", "cashier"] },
  { href: "/clients", label: "Clients", short: "Clients", roles: ALL },
  { href: "/equipe", label: "Équipe", short: "Équipe", roles: ["owner"] },
  { href: "/journal", label: "Journal d’audit", short: "Journal", roles: ["owner"] },
];

export default function AppLayout({ children }: { children: ReactNode }) {
  const user = useUser();
  const router = useRouter();
  const path = usePathname();

  useEffect(() => {
    if (user === null) router.replace("/login");
  }, [user, router]);

  if (!user) return null;
  const items = NAV.filter((n) => n.roles.includes(user.role));
  const active = (href: string) => path === href || path.startsWith(`${href}/`);

  return (
    <div className="min-h-screen lg:pl-60">
      {/* Barre latérale (ordinateur) */}
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col bg-brand-900 p-4 text-white lg:flex print:hidden">
        <div className="px-2 py-3">
          <Logo light />
        </div>
        <nav className="mt-6 flex-1 space-y-1">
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
      <header className="flex items-center justify-between bg-white px-4 py-3 shadow-sm lg:hidden print:hidden">
        <Logo />
        <button onClick={logout} className="text-sm font-medium text-slate-600">
          {user.full_name.split(" ")[0]} · Quitter
        </button>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-28 pt-5 sm:px-6 lg:pb-10 lg:pt-8">{children}</main>

      {/* Navigation basse (téléphone) */}
      <nav className="fixed inset-x-0 bottom-0 flex overflow-x-auto border-t border-slate-200 bg-white lg:hidden print:hidden">
        {items.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className={`min-w-20 flex-1 px-2 py-3.5 text-center text-sm font-semibold ${active(n.href) ? "text-brand-600" : "text-slate-500"}`}
          >
            {n.short}
          </Link>
        ))}
      </nav>
    </div>
  );
}
