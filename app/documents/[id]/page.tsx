import { ArrowLeft, Ban, ExternalLink, History, Loader, Receipt, RotateCcw, Sparkles } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { analyzeDocument, rejectDocument, retryArchive } from "@/app/actions";
import { accountLabel } from "@/lib/accounts";
import type { DocumentRecord } from "@/lib/schema";
import { getDocument, listDocuments } from "@/lib/store";
import { currentValues, runChecks } from "@/lib/validation";
import { formatAmount, formatDate, StatusBadge, SupplierAvatar } from "@/app/ui/status";
import { ChecksList } from "./checks-list";
import { ReviewForm } from "./review-form";

/** Tarifs publics en USD par million de tokens (entrée, sortie), pour estimer le coût affiché. */
const PRICES: Record<string, [number, number]> = {
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
};

export default function DocumentPage(props: PageProps<"/documents/[id]">) {
  return (
    <Suspense fallback={<div className="h-[70vh] animate-pulse rounded-2xl bg-line/50" />}>
      <DocumentView params={props.params} />
    </Suspense>
  );
}

function AnalysisMeta({ doc }: { doc: DocumentRecord }) {
  const a = doc.analysis;
  if (!a) return null;
  const price = a.model ? PRICES[Object.keys(PRICES).find((k) => a.model!.startsWith(k)) ?? ""] : undefined;
  const cost =
    price && a.inputTokens !== undefined ? (a.inputTokens * price[0] + (a.outputTokens ?? 0) * price[1]) / 1e6 : null;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 rounded-full bg-brand-900 px-3 py-1 text-xs text-white/80">
      <Sparkles className="size-3.5 text-lime" />
      <span className="font-medium text-white">{a.mode === "claude" ? a.model : "Mode démo"}</span>
      <span>· {(a.durationMs / 1000).toFixed(1)} s</span>
      {a.inputTokens !== undefined && <span>· {(a.inputTokens + (a.outputTokens ?? 0)).toLocaleString("fr-CH")} tokens</span>}
      {cost !== null && <span>· ≈ ${cost.toFixed(3)}</span>}
    </span>
  );
}

async function DocumentView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [doc, all] = await Promise.all([getDocument(id), listDocuments()]);
  if (!doc) notFound();
  const others = all.filter((d) => d.id !== doc.id);
  const values = currentValues(doc);
  const editable = doc.status === "a_verifier";
  const fileUrl = `/api/documents/${doc.id}/file`;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-soft transition hover:text-brand-700"
        >
          <ArrowLeft className="size-4" /> Boîte de réception
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <SupplierAvatar name={(values.supplier_name as string) ?? doc.fileName} />
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-3 font-display text-3xl font-semibold tracking-tight text-ink">
              {(values.supplier_name as string) ?? doc.fileName}
              <StatusBadge status={doc.status} />
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-faint">
              <span>
                {doc.fileName} · {(doc.size / 1024).toFixed(0)} Ko
              </span>
              <AnalysisMeta doc={doc} />
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <section className="overflow-hidden rounded-2xl bg-surface ring-1 ring-line lg:sticky lg:top-6 lg:self-start">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <span className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Receipt className="size-4 text-brand-600" /> Document original
            </span>
            <a
              href={fileUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-ink-soft hover:text-brand-700"
            >
              Ouvrir <ExternalLink className="size-3.5" />
            </a>
          </div>
          {doc.mimeType === "application/pdf" ? (
            <iframe src={`${fileUrl}#view=FitH&toolbar=0`} title={doc.fileName} className="h-[60vh] w-full bg-stone-100 lg:h-[78vh]" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileUrl} alt={doc.fileName} className="w-full" />
          )}
        </section>

        <div className="space-y-5">
          {doc.error && (
            <div className="rounded-2xl bg-red-50 px-5 py-4 text-sm text-red-900 ring-1 ring-red-200">
              <p className="font-semibold">{doc.error}</p>
              <div className="mt-3 flex gap-2">
                {doc.status === "erreur" && (
                  <form action={analyzeDocument.bind(null, doc.id)}>
                    <button className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800">
                      <RotateCcw className="size-3.5" /> Relancer l&apos;analyse
                    </button>
                  </form>
                )}
                {doc.status === "valide" && (
                  <form action={retryArchive.bind(null, doc.id)}>
                    <button className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800">
                      <RotateCcw className="size-3.5" /> Réessayer l&apos;archivage
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}

          {(doc.status === "recu" || doc.status === "en_analyse") && (
            <div className="rounded-2xl bg-surface px-5 py-12 text-center ring-1 ring-line">
              <Loader className="mx-auto mb-3 size-6 animate-spin text-brand-600" />
              <p className="font-medium text-ink">Lecture par l&apos;IA en cours…</p>
            </div>
          )}

          {doc.status === "archive" && (
            <div className="rise flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand-800 px-5 py-4 text-white">
              <div>
                <p className="font-display text-lg font-semibold">
                  Archivé {doc.archive?.target === "notion" ? "dans Notion" : "localement"}
                </p>
                <p className="text-sm text-white/75">{doc.archive && new Date(doc.archive.at).toLocaleString("fr-CH")}</p>
              </div>
              {doc.archive?.url && (
                <a
                  href={doc.archive.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-lime px-3.5 py-2 text-sm font-semibold text-brand-950 hover:bg-white"
                >
                  Ouvrir la fiche Notion <ExternalLink className="size-4" />
                </a>
              )}
            </div>
          )}

          {doc.status === "rejete" && (
            <div className="flex items-start gap-3 rounded-2xl bg-stone-100 px-5 py-4 text-sm text-stone-800 ring-1 ring-stone-200">
              <Ban className="mt-0.5 size-4 shrink-0" />
              <span>
                <span className="font-semibold">Rejeté</span> — {doc.rejectReason}
              </span>
            </div>
          )}

          {doc.extraction && editable && <ReviewForm doc={doc} others={others} />}

          {doc.extraction && !editable && (
            <section className="rounded-2xl bg-surface p-5 ring-1 ring-line">
              <h2 className="mb-4 font-display text-lg font-semibold">Données retenues</h2>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
                <Field label="N° de facture" value={values.invoice_number} />
                <Field label="Date" value={formatDate(values.invoice_date)} />
                <Field label="Total TTC" value={formatAmount(values.total_incl_vat, values.currency)} />
                <Field label="TVA" value={formatAmount(values.total_vat, values.currency)} />
                <Field label="IBAN" value={values.iban} mono />
                <Field label="Compte" value={accountLabel(values.suggested_account as string)} />
              </dl>
              <div className="mt-5 border-t border-line pt-4">
                <ChecksList checks={runChecks(doc, others)} />
              </div>
            </section>
          )}

          {doc.extraction && doc.extraction.line_items.length > 0 && (
            <details className="group rounded-2xl bg-surface ring-1 ring-line">
              <summary className="cursor-pointer list-none px-5 py-4 font-semibold text-ink marker:hidden">
                <span className="mr-2 inline-block text-ink-faint transition group-open:rotate-90">›</span>
                Lignes de la facture ({doc.extraction.line_items.length})
              </summary>
              <div className="overflow-x-auto px-5 pb-4">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-ink-soft uppercase">
                    <tr>
                      <th className="py-1.5 font-semibold">Description</th>
                      <th className="py-1.5 text-right font-semibold">Qté</th>
                      <th className="py-1.5 text-right font-semibold">Prix unit.</th>
                      <th className="py-1.5 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="tabular divide-y divide-line text-ink">
                    {doc.extraction.line_items.map((l, i) => (
                      <tr key={i}>
                        <td className="py-2 pr-3">{l.description}</td>
                        <td className="py-2 text-right">{l.quantity ?? "—"}</td>
                        <td className="py-2 text-right">{formatAmount(l.unit_price)}</td>
                        <td className="py-2 text-right font-medium">{formatAmount(l.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}

          {editable && (
            <details className="group rounded-2xl bg-surface ring-1 ring-line">
              <summary className="cursor-pointer list-none px-5 py-4 font-semibold text-ink marker:hidden">
                <span className="mr-2 inline-block text-ink-faint transition group-open:rotate-90">›</span>
                Rejeter le document
              </summary>
              <form action={rejectDocument.bind(null, doc.id)} className="flex flex-wrap gap-2 px-5 pb-5">
                <input
                  name="reason"
                  required
                  placeholder="Motif (ex. doublon, document privé, illisible…)"
                  className="min-w-0 flex-1 rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-faint focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 focus:outline-none"
                />
                <button className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800">
                  <Ban className="size-4" /> Rejeter
                </button>
              </form>
            </details>
          )}

          <section className="rounded-2xl bg-surface p-5 ring-1 ring-line">
            <h2 className="mb-4 flex items-center gap-2 font-display text-lg font-semibold">
              <History className="size-4 text-brand-600" /> Historique
            </h2>
            <ol className="relative space-y-4 border-l-2 border-line pl-5">
              {[...doc.history].reverse().map((h, i) => (
                <li key={i} className="relative">
                  <span
                    className={`absolute top-1 -left-[27px] size-3 rounded-full ring-4 ring-surface ${
                      i === 0 ? "bg-brand-500" : "bg-line-strong"
                    }`}
                  />
                  <p className="text-sm">
                    <span className="font-semibold text-ink">{h.action}</span>
                    {h.detail && <span className="text-ink-soft"> — {h.detail}</span>}
                  </p>
                  <p className="text-xs text-ink-faint">
                    {h.actor} · {new Date(h.at).toLocaleString("fr-CH")}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}

function Field({ label, value, mono }: { label: string; value: unknown; mono?: boolean }) {
  return (
    <div>
      <dt className="text-xs font-medium text-ink-soft">{label}</dt>
      <dd className={`font-medium break-all text-ink ${mono ? "font-mono text-[13px]" : ""}`}>
        {value === null || value === undefined || value === "" ? "—" : String(value)}
      </dd>
    </div>
  );
}
