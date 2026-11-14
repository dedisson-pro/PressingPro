"use client";

import { useState } from "react";
import { fcfa } from "@/lib/format";

type Point = { label: string; longLabel: string; value: number; note?: string };

/** Barres simples, une seule série : la valeur du jour survolé s'affiche au-dessus, un tableau reste lisible par lecteur d'écran. */
export function BarChart({ points, caption }: { points: Point[]; caption: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...points.map((p) => p.value));
  const shown = hover ?? points.length - 1; // par défaut : aujourd'hui
  const current = points[shown];

  return (
    <figure>
      <div className="mb-3 flex items-baseline justify-between gap-2" aria-hidden>
        <span className="text-sm text-slate-600">{current?.longLabel}</span>
        <span className="text-right">
          <span className="font-bold tabular-nums text-slate-900">{fcfa(current?.value ?? 0)}</span>
          {current?.note && <span className="block text-xs text-slate-500">{current.note}</span>}
        </span>
      </div>
      <div className="flex h-36 items-end gap-0.5 border-b border-slate-300" onMouseLeave={() => setHover(null)} aria-hidden>
        {points.map((p, i) => (
          <button
            key={p.longLabel}
            type="button"
            tabIndex={-1}
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            onClick={() => setHover(i)}
            className="flex h-full flex-1 items-end justify-center px-1"
          >
            <span
              className={`w-full max-w-10 rounded-t transition-colors ${i === shown ? "bg-brand-700" : "bg-brand-500"}`}
              style={{ height: p.value ? `${Math.max(3, (p.value / max) * 100)}%` : "0" }}
            />
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex gap-0.5 text-center text-xs text-slate-500" aria-hidden>
        {points.map((p, i) => (
          <span key={p.longLabel} className={`flex-1 ${i === shown ? "font-semibold text-slate-900" : ""}`}>
            {p.label}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{caption}</caption>
        <tbody>
          {points.map((p) => (
            <tr key={p.longLabel}>
              <th scope="row">{p.longLabel}</th>
              <td>{fcfa(p.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
