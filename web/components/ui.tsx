import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";
import { METHODS, STATUS } from "@/lib/format";
import type { Method, Status } from "@/lib/types";

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className={cx("inline-flex items-center gap-2 text-lg font-extrabold tracking-tight", light ? "text-white" : "text-brand-700")}>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 7a2 2 0 1 0-2-2" />
        <path d="M12 7v2l8.5 6.2A1.5 1.5 0 0 1 19.6 18H4.4a1.5 1.5 0 0 1-.9-2.8L12 9" />
      </svg>
      PRESSING PRO
    </span>
  );
}

type Variant = "primary" | "secondary" | "danger" | "whatsapp";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-brand-600 text-white hover:bg-brand-700",
  secondary: "bg-white text-slate-800 ring-1 ring-inset ring-slate-300 hover:bg-slate-50",
  danger: "bg-white text-red-700 ring-1 ring-inset ring-red-300 hover:bg-red-50",
  whatsapp: "bg-emerald-600 text-white hover:bg-emerald-700",
};

export function Button({
  variant = "primary",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...props}
      className={cx(
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50",
        VARIANTS[variant],
        className,
      )}
    />
  );
}

export function Field({ label, className, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className={cx("block", className)}>
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      <input
        {...props}
        className="block h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
      />
    </label>
  );
}

export function Card({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cx("rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200/70 sm:p-5", className)}>
      {title && <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h2>}
      {children}
    </section>
  );
}

export function StatusBadge({ status }: { status: Status }) {
  const s = STATUS[status];
  return <span className={cx("rounded-full px-2.5 py-1 text-xs font-semibold", s.tone)}>{s.label}</span>;
}

export function Alert({ children, tone = "error" }: { children: ReactNode; tone?: "error" | "success" }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={cx(
        "rounded-xl px-3 py-2 text-sm font-medium",
        tone === "error" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800",
      )}
    >
      {children}
    </p>
  );
}

export function MethodPicker({ value, onChange }: { value: Method; onChange: (m: Method) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Moyen de paiement">
      {METHODS.map((m) => (
        <button
          key={m.value}
          type="button"
          role="radio"
          aria-checked={value === m.value}
          onClick={() => onChange(m.value)}
          className={cx(
            "min-h-10 rounded-full px-3.5 text-sm font-medium ring-1 ring-inset transition",
            value === m.value ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50",
          )}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}
