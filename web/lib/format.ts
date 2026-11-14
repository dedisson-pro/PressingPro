import type { Method, Role, Status } from "./types";

export const fcfa = (n: number) => `${n.toLocaleString("fr-FR").replace(/ | /g, " ")} FCFA`;

// L'API renvoie des dates UTC sans fuseau ; Abidjan est en UTC+0.
const parse = (iso: string) => new Date(iso.endsWith("Z") ? iso : `${iso}Z`);

export const day = (iso: string) =>
  parse(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", timeZone: "Africa/Abidjan" });

export const dayTime = (iso: string) =>
  parse(iso).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Abidjan",
  });

export const isLate = (due: string | null, status: Status) =>
  !!due && (status === "recu" || status === "en_traitement") && parse(due).getTime() < Date.now();

export const STATUS: Record<Status, { label: string; tone: string }> = {
  recu: { label: "Reçu", tone: "bg-slate-100 text-slate-700" },
  en_traitement: { label: "En traitement", tone: "bg-amber-100 text-amber-800" },
  pret: { label: "Prêt", tone: "bg-emerald-100 text-emerald-800" },
  retire: { label: "Retiré", tone: "bg-brand-100 text-brand-700" },
  annule: { label: "Annulé", tone: "bg-red-100 text-red-700" },
};

export const NEXT_STEP: Partial<Record<Status, { to: Status; label: string }>> = {
  recu: { to: "en_traitement", label: "Passer en traitement" },
  en_traitement: { to: "pret", label: "Marquer comme prêt" },
  pret: { to: "retire", label: "Marquer comme retiré" },
};

export const METHODS: { value: Method; label: string }[] = [
  { value: "especes", label: "Espèces" },
  { value: "wave", label: "Wave" },
  { value: "orange_money", label: "Orange Money" },
  { value: "mtn_momo", label: "MTN MoMo" },
  { value: "moov_money", label: "Moov Money" },
];

export const methodLabel = (m: Method) => METHODS.find((x) => x.value === m)?.label ?? m;

export const ROLE: Record<Role, string> = {
  owner: "Propriétaire",
  manager: "Gérant",
  employee: "Employé",
  cashier: "Caissier",
};

/** Première page après connexion, selon le rôle. */
export const homeFor = (role: Role) =>
  role === "owner" || role === "manager" ? "/tableau-de-bord" : role === "cashier" ? "/commandes" : "/depot";
