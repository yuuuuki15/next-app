import { ACCOUNTS } from "./accounts";
import { NUMERIC_FIELDS, type EditableField } from "./schema";

/** Normalise une saisie du formulaire de vérification (partagé client / serveur). */
export function parseFieldValue(field: EditableField, raw: unknown): string | number | null {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) return null;
  if (NUMERIC_FIELDS.has(field)) {
    const n = Number(value.replace(/['’\s]/g, "").replace(",", "."));
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
  }
  if (field === "iban" || field === "payment_reference") return value.replace(/[\s\u200B-\u200D\u2060\uFEFF]+/g, "").toUpperCase();
  if (field === "currency") return value.toUpperCase();
  if (field === "suggested_account" && !(value in ACCOUNTS)) return null;
  return value;
}

export function toInputValue(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  return typeof v === "number" ? v.toFixed(2) : v;
}
