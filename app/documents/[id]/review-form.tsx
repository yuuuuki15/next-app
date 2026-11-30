"use client";

import { Check, Save, ShieldCheck, Sparkles } from "lucide-react";
import { useActionState, useMemo, useState } from "react";
import { submitReview, type ReviewState } from "@/app/actions";
import { ACCOUNTS } from "@/lib/accounts";
import { parseFieldValue, toInputValue } from "@/lib/fields";
import { EDITABLE_FIELDS, FIELD_LABELS, type DocumentRecord, type EditableField } from "@/lib/schema";
import { checkSummary, currentValues, runChecks } from "@/lib/validation";
import { CONFIDENCE_STYLES } from "@/app/ui/status";
import { ChecksList } from "./checks-list";

const GROUPS: { title: string; fields: EditableField[] }[] = [
  { title: "Fournisseur", fields: ["supplier_name", "supplier_uid"] },
  { title: "Facture", fields: ["invoice_number", "invoice_date", "due_date"] },
  { title: "Montants", fields: ["currency", "total_excl_vat", "total_vat", "total_incl_vat"] },
  { title: "Paiement", fields: ["iban", "payment_reference"] },
  { title: "Comptabilisation", fields: ["suggested_account"] },
];

const INPUT_TYPES: Partial<Record<EditableField, string>> = { invoice_date: "date", due_date: "date" };
const WIDE = new Set<EditableField>(["supplier_name", "payment_reference", "suggested_account", "iban"]);
const MONO = new Set<EditableField>(["total_excl_vat", "total_vat", "total_incl_vat", "iban", "payment_reference"]);

const inputBase =
  "w-full rounded-lg border bg-surface px-3 py-2 text-sm text-ink transition placeholder:text-ink-faint focus:outline-none focus:ring-2";

export function ReviewForm({ doc, others }: { doc: DocumentRecord; others: DocumentRecord[] }) {
  const ex = doc.extraction!;
  const initial = useMemo(() => {
    const v = currentValues(doc);
    return Object.fromEntries(EDITABLE_FIELDS.map((f) => [f, toInputValue(v[f])])) as Record<EditableField, string>;
  }, [doc]);
  const [form, setForm] = useState(initial);
  const [state, action, pending] = useActionState<ReviewState, FormData>(submitReview.bind(null, doc.id), null);

  // Contrôles recalculés en direct pendant la saisie
  const checks = useMemo(() => {
    const reviewed = Object.fromEntries(EDITABLE_FIELDS.map((f) => [f, parseFieldValue(f, form[f])]));
    return runChecks({ ...doc, reviewed }, others);
  }, [form, doc, others]);
  const { errors, warnings } = checkSummary(checks);
  const errorFields = new Set(checks.filter((c) => c.level === "error").flatMap((c) => c.fields ?? []));
  const warnFields = new Set(checks.filter((c) => c.level === "warn").flatMap((c) => c.fields ?? []));

  const aiInput = (f: EditableField) => toInputValue(ex[f] as string | number | null);
  const confidence = (f: EditableField) =>
    (ex.confidence as Partial<Record<EditableField, keyof typeof CONFIDENCE_STYLES>>)[f];

  const summary =
    errors > 0
      ? { cls: "bg-red-100 text-red-800", text: `${errors} bloquant${errors > 1 ? "s" : ""} · ${warnings} alerte${warnings > 1 ? "s" : ""}` }
      : warnings > 0
        ? { cls: "bg-amber-100 text-amber-900", text: `${warnings} alerte${warnings > 1 ? "s" : ""}` }
        : { cls: "bg-brand-100 text-brand-800", text: "Tout est conforme" };

  return (
    <form action={action} className="space-y-5">
      <section className="rounded-2xl bg-surface p-5 ring-1 ring-line">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
            <ShieldCheck className="size-4 text-brand-600" /> Contrôles automatiques
          </h2>
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${summary.cls}`}>{summary.text}</span>
        </div>
        <ChecksList checks={checks} />
      </section>

      {ex.notes.length > 0 && (
        <section className="rounded-2xl bg-brand-900 p-5 text-white">
          <h2 className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-[0.12em] text-lime uppercase">
            <Sparkles className="size-4" /> Remarques de l&apos;IA
          </h2>
          <ul className="space-y-1.5 text-sm text-white/90">
            {ex.notes.map((n, i) => (
              <li key={i} className="flex gap-2">
                <span className="mt-2 size-1 shrink-0 rounded-full bg-lime" />
                {n}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-2xl bg-surface ring-1 ring-line">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
          <h2 className="font-display text-lg font-semibold">Données extraites</h2>
          <div className="flex gap-3 text-xs text-ink-soft">
            {Object.entries(CONFIDENCE_STYLES).map(([k, s]) => (
              <span key={k} className="flex items-center gap-1.5">
                <span className={`size-2 rounded-full ${s.dot}`} />
                {k}
              </span>
            ))}
          </div>
        </div>

        <div className="space-y-6 p-5">
          {GROUPS.map((g) => (
            <fieldset key={g.title}>
              <legend className="mb-2 text-xs font-semibold tracking-[0.12em] text-brand-700 uppercase">{g.title}</legend>
              <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                {g.fields.map((f) => {
                  const conf = confidence(f);
                  const modified = form[f] !== aiInput(f);
                  const tone = errorFields.has(f)
                    ? "border-red-400 bg-red-50/60 focus:ring-red-500/20"
                    : warnFields.has(f) || conf === "basse"
                      ? "border-amber-400 bg-amber-50/60 focus:ring-amber-500/20"
                      : "border-line-strong focus:border-brand-500 focus:ring-brand-500/20";
                  return (
                    <label key={f} className={`block ${WIDE.has(f) ? "sm:col-span-2" : ""}`}>
                      <span className="mb-1 flex flex-wrap items-center gap-1.5 text-xs font-medium text-ink-soft">
                        {conf && (
                          <span className={`size-2 rounded-full ${CONFIDENCE_STYLES[conf].dot}`} title={CONFIDENCE_STYLES[conf].label} />
                        )}
                        {FIELD_LABELS[f]}
                        {modified && (
                          <span className="rounded-md bg-violet-100 px-1.5 py-px text-[11px] font-medium text-violet-800">
                            corrigé · IA : {aiInput(f) || "vide"}
                          </span>
                        )}
                      </span>
                      {f === "suggested_account" ? (
                        <select
                          name={f}
                          value={form[f]}
                          onChange={(e) => setForm({ ...form, [f]: e.target.value })}
                          className={`${inputBase} ${tone}`}
                        >
                          {Object.entries(ACCOUNTS).map(([code, label]) => (
                            <option key={code} value={code}>
                              {code} · {label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          name={f}
                          type={INPUT_TYPES[f] ?? "text"}
                          inputMode={f.startsWith("total") ? "decimal" : undefined}
                          value={form[f]}
                          onChange={(e) => setForm({ ...form, [f]: e.target.value })}
                          className={`${inputBase} ${tone} ${MONO.has(f) ? "tabular font-mono" : ""}`}
                        />
                      )}
                      {f === "suggested_account" && (
                        <span className="mt-1.5 flex items-start gap-1.5 text-xs text-ink-soft">
                          <Sparkles className="mt-px size-3.5 shrink-0 text-brand-600" />
                          {ex.account_reason}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>

        <div className="space-y-3 rounded-b-2xl border-t border-line bg-paper/60 px-5 py-4">
          {errors > 0 && (
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-medium text-ink-soft">
                Justification pour valider malgré les contrôles bloquants (facultatif)
              </span>
              <input
                name="override"
                placeholder="ex. IBAN vérifié par téléphone avec le fournisseur"
                className={`${inputBase} border-line-strong focus:border-brand-500 focus:ring-brand-500/20`}
              />
            </label>
          )}
          {state?.error && <p className="text-sm font-medium text-red-700">{state.error}</p>}
          {state?.saved && !pending && (
            <p className="flex items-center gap-1.5 text-sm font-medium text-brand-700">
              <Check className="size-4" /> Corrections enregistrées.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              name="intent"
              value="save"
              disabled={pending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-surface px-4 py-2.5 text-sm font-semibold text-ink ring-1 ring-line-strong transition hover:bg-paper disabled:opacity-50"
            >
              <Save className="size-4" /> Enregistrer
            </button>
            <button
              name="intent"
              value="validate"
              disabled={pending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-800 disabled:opacity-60"
            >
              <ShieldCheck className="size-4" />
              {pending ? "Archivage…" : "Valider et archiver"}
            </button>
          </div>
        </div>
      </section>
    </form>
  );
}
