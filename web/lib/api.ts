"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { User } from "./types";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";
const K = { access: "pp_access", refresh: "pp_refresh", user: "pp_user" };

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

// ------------------------------------------------------------ session
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export type Session = { access_token: string; refresh_token: string; user: User };

export function saveSession(t: Session) {
  localStorage.setItem(K.access, t.access_token);
  localStorage.setItem(K.refresh, t.refresh_token);
  localStorage.setItem(K.user, JSON.stringify(t.user));
  notify();
}

/** Met à jour l'utilisateur mémorisé (ex. après la création d'un code de secours). */
export function patchUser(patch: Partial<User>) {
  const raw = localStorage.getItem(K.user);
  if (!raw) return;
  localStorage.setItem(K.user, JSON.stringify({ ...JSON.parse(raw), ...patch }));
  notify();
}

export function logout() {
  Object.values(K).forEach((k) => localStorage.removeItem(k));
  notify();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

/** undefined = chargement (rendu serveur), null = déconnecté. */
export function useUser(): User | null | undefined {
  const raw = useSyncExternalStore<string | null | undefined>(
    subscribe,
    () => localStorage.getItem(K.user),
    () => undefined,
  );
  return useMemo(() => (raw === undefined ? undefined : raw ? (JSON.parse(raw) as User) : null), [raw]);
}

// ------------------------------------------------------------ requêtes
function message(body: unknown, status: number): string {
  const detail = (body as { detail?: unknown })?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) return "Vérifiez les champs saisis.";
  return status >= 500 ? "Erreur du serveur. Réessayez." : "Une erreur est survenue.";
}

let refreshing: Promise<boolean> | null = null;

async function tryRefresh(): Promise<boolean> {
  const refresh_token = localStorage.getItem(K.refresh);
  if (!refresh_token) return false;
  refreshing ??= fetch(`${API}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token }),
  })
    .then(async (r) => {
      if (!r.ok) return false;
      saveSession(await r.json());
      return true;
    })
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}, retry = true): Promise<T> {
  const token = localStorage.getItem(K.access);
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      method: init.method ?? (init.body ? "POST" : "GET"),
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError("Pas de connexion au serveur. Vérifiez Internet puis réessayez.", 0);
  }
  if (res.status === 401 && retry && token) {
    if (await tryRefresh()) return api<T>(path, init, false);
    logout();
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(message(body, res.status), res.status);
  return body as T;
}
