import { CircleCheck, CircleX, TriangleAlert } from "lucide-react";
import { STATUS_LABELS, type Confidence, type Status } from "@/lib/schema";
import type { CheckLevel } from "@/lib/validation";

const STATUS_STYLES: Record<Status, { pill: string; dot: string }> = {
  recu: { pill: "bg-stone-100 text-stone-700 ring-stone-200", dot: "bg-stone-400" },
  en_analyse: { pill: "bg-sky-50 text-sky-800 ring-sky-200", dot: "bg-sky-500 animate-pulse" },
  a_verifier: { pill: "bg-amber-50 text-amber-900 ring-amber-200", dot: "bg-amber-500" },
  valide: { pill: "bg-brand-50 text-brand-800 ring-brand-200", dot: "bg-brand-500" },
  archive: { pill: "bg-brand-700 text-white ring-brand-700", dot: "bg-lime" },
  rejete: { pill: "bg-stone-100 text-stone-500 ring-stone-200", dot: "bg-stone-400" },
  erreur: { pill: "bg-red-50 text-red-800 ring-red-200", dot: "bg-red-500" },
};

export function StatusBadge({ status }: { status: Status }) {
  const s = STATUS_STYLES[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${s.pill}`}
    >
      <span className={`size-1.5 rounded-full ${s.dot}`} />
      {STATUS_LABELS[status]}
    </span>
  );
}

export const CONFIDENCE_STYLES: Record<Confidence, { dot: string; label: string }> = {
  haute: { dot: "bg-brand-500", label: "Confiance haute" },
  moyenne: { dot: "bg-amber-500", label: "Confiance moyenne" },
  basse: { dot: "bg-red-500", label: "Confiance basse" },
};

export const CHECK_STYLES: Record<CheckLevel, { row: string; icon: string }> = {
  ok: { row: "", icon: "text-brand-600" },
  warn: { row: "bg-amber-50 ring-1 ring-amber-200/70", icon: "text-amber-600" },
  error: { row: "bg-red-50 ring-1 ring-red-200/70", icon: "text-red-600" },
};

export function CheckIcon({ level }: { level: CheckLevel }) {
  const cls = `size-[18px] shrink-0 ${CHECK_STYLES[level].icon}`;
  if (level === "ok") return <CircleCheck className={cls} aria-label="Conforme" />;
  if (level === "warn") return <TriangleAlert className={cls} aria-label="Alerte" />;
  return <CircleX className={cls} aria-label="Bloquant" />;
}

export function formatAmount(value: unknown, currency?: unknown) {
  if (typeof value !== "number") return "—";
  const n = value.toLocaleString("fr-CH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return typeof currency === "string" && currency ? `${currency} ${n}` : n;
}

export function formatDate(value: unknown) {
  if (typeof value !== "string" || !value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("fr-CH", { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** Pastille avec les initiales du fournisseur, couleur stable dérivée du nom. */
export function SupplierAvatar({ name }: { name: string | null | undefined }) {
  const label = (name ?? "?")
    .split(/\s+/)
    .filter((w) => w && !/^(SA|Sàrl|SARL|AG|GmbH|de|des|du|la|le|les|et|&)$/i.test(w))
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  const palette = [
    "bg-brand-100 text-brand-800",
    "bg-amber-100 text-amber-900",
    "bg-sky-100 text-sky-900",
    "bg-rose-100 text-rose-900",
    "bg-violet-100 text-violet-900",
  ];
  const hash = [...(name ?? "")].reduce((h, c) => h + c.charCodeAt(0), 0);
  return (
    <span
      className={`grid size-9 shrink-0 place-items-center rounded-lg text-xs font-semibold ${palette[hash % palette.length]}`}
    >
      {label || "?"}
    </span>
  );
}
