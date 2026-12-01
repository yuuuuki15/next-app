import { Archive, ChevronRight, FileText, Inbox, PenLine, ScanLine, ShieldCheck, Timer, UserCheck } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { resetDemo } from "@/app/actions";
import { demoResetAllowed } from "@/lib/runtime";
import { STATUS_LABELS, type Status } from "@/lib/schema";
import { listDocuments } from "@/lib/store";
import { checkSummary, currentValues, runChecks } from "@/lib/validation";
import { formatAmount, formatDate, StatusBadge, SupplierAvatar } from "./ui/status";
import { UploadZone } from "./ui/upload-zone";

export default function Home() {
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="mb-1 text-xs font-semibold tracking-[0.14em] text-brand-600 uppercase">Factures fournisseurs</p>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-ink">Boîte de réception</h1>
          <p className="mt-2 text-ink-soft">
            Chaque pièce est lue par l&apos;IA, contrôlée automatiquement, puis validée par un·e conseiller·ère avant
            d&apos;être archivée.
          </p>
        </div>
        <Suspense fallback={null}>
          <ResetButton />
        </Suspense>
      </div>
      <UploadZone />
      <Suspense fallback={<div className="h-80 animate-pulse rounded-2xl bg-line/50" />}>
        <Inbox_ />
      </Suspense>
    </div>
  );
}

/** Lu à chaque requête : ALLOW_DEMO_RESET est un réglage d'exécution (App Settings). */
async function ResetButton() {
  await connection();
  if (!demoResetAllowed()) return null;
  return (
    <form action={resetDemo}>
      <button className="rounded-lg px-3 py-1.5 text-xs font-medium text-ink-faint ring-1 ring-line transition hover:bg-surface hover:text-ink">
        Réinitialiser la démo
      </button>
    </form>
  );
}

const PIPELINE: { status: Status; icon: typeof Inbox; hint: string }[] = [
  { status: "recu", icon: Inbox, hint: "en attente" },
  { status: "en_analyse", icon: ScanLine, hint: "lecture IA" },
  { status: "a_verifier", icon: UserCheck, hint: "action requise" },
  { status: "archive", icon: Archive, hint: "dans Notion" },
];

async function Inbox_() {
  const docs = await listDocuments();
  const count = (s: Status) => docs.filter((d) => d.status === s).length;
  const analysed = docs.filter((d) => d.analysis);
  const archived = docs.filter((d) => d.status === "archive");
  const untouched = archived.filter((d) => !d.corrections?.length).length;
  const avgSeconds = analysed.length
    ? analysed.reduce((s, d) => s + (d.analysis?.durationMs ?? 0), 0) / analysed.length / 1000
    : null;
  const correctedFields = archived.reduce((s, d) => s + (d.corrections?.length ?? 0), 0);

  return (
    <>
      <section className="grid overflow-hidden rounded-2xl bg-surface ring-1 ring-line sm:grid-cols-2 lg:grid-cols-4">
        {PIPELINE.map(({ status, icon: Icon, hint }, i) => {
          const n = count(status);
          const attention = status === "a_verifier" && n > 0;
          return (
            <div
              key={status}
              className={`relative flex items-center gap-4 px-5 py-5 ${i > 0 ? "border-t border-line sm:border-t-0 sm:border-l" : ""} ${
                attention ? "bg-amber-50" : ""
              }`}
            >
              <span
                className={`grid size-11 shrink-0 place-items-center rounded-xl ${
                  attention
                    ? "bg-amber-400 text-amber-950"
                    : status === "archive"
                      ? "bg-brand-700 text-lime"
                      : "bg-brand-50 text-brand-700"
                }`}
              >
                <Icon className="size-5" />
              </span>
              <div>
                <div className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
                  {i + 1}. {STATUS_LABELS[status]}
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="tabular font-display text-3xl font-semibold text-ink">{n}</span>
                  <span className={`text-xs ${attention ? "font-medium text-amber-800" : "text-ink-faint"}`}>{hint}</span>
                </div>
                {status === "archive" && count("rejete") > 0 && (
                  <div className="text-xs text-ink-faint">+ {count("rejete")} rejeté(s)</div>
                )}
                {status === "en_analyse" && count("erreur") > 0 && (
                  <div className="text-xs font-medium text-red-700">+ {count("erreur")} en erreur</div>
                )}
              </div>
              {i < PIPELINE.length - 1 && (
                <ChevronRight className="absolute top-1/2 -right-2.5 z-10 hidden size-5 -translate-y-1/2 rounded-full bg-surface text-line-strong ring-1 ring-line lg:block" />
              )}
            </div>
          );
        })}
      </section>

      <section className="overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
            <FileText className="size-4 text-brand-600" /> Documents
          </h2>
          <span className="text-xs text-ink-faint">{docs.length} au total</span>
        </div>
        {docs.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <Inbox className="mx-auto mb-3 size-10 text-line-strong" />
            <p className="font-medium text-ink">Aucun document pour l&apos;instant</p>
            <p className="text-sm text-ink-soft">
              Déposez les factures d&apos;exemple du dossier <code className="rounded bg-paper px-1">samples/</code>.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-paper/60 text-left text-xs tracking-wide text-ink-soft uppercase">
                <tr>
                  <th className="px-5 py-3 font-semibold">Fournisseur</th>
                  <th className="px-4 py-3 font-semibold">Statut</th>
                  <th className="px-4 py-3 text-right font-semibold">Montant TTC</th>
                  <th className="px-4 py-3 font-semibold">Échéance</th>
                  <th className="px-4 py-3 font-semibold">Contrôles</th>
                  <th className="w-8 px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {docs.map((d) => {
                  const v = currentValues(d);
                  const { errors, warnings } = checkSummary(runChecks(d, docs));
                  const name = (v.supplier_name as string | null) ?? null;
                  return (
                    <tr key={d.id} className="group relative transition-colors hover:bg-brand-50/50">
                      <td className="px-5 py-3.5">
                        <Link href={`/documents/${d.id}`} className="flex items-center gap-3 after:absolute after:inset-0">
                          {d.extraction ? (
                            <SupplierAvatar name={name} />
                          ) : (
                            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-paper text-ink-faint">
                              <FileText className="size-4" />
                            </span>
                          )}
                          <span className="min-w-0">
                            <span className="block font-medium text-ink group-hover:text-brand-700">
                              {name ??
                                (d.status === "en_analyse"
                                  ? "Lecture en cours…"
                                  : d.status === "recu"
                                    ? "En attente de lecture"
                                    : "Fournisseur inconnu")}
                            </span>
                            <span className="block truncate text-xs text-ink-faint">{d.fileName}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={d.status} />
                      </td>
                      <td className="tabular px-4 py-3.5 text-right font-medium text-ink">
                        {formatAmount(v.total_incl_vat, v.currency)}
                      </td>
                      <td className="tabular px-4 py-3.5 text-ink-soft">{formatDate(v.due_date)}</td>
                      <td className="px-4 py-3.5 text-xs">
                        {!d.extraction ? (
                          <span className="text-ink-faint">—</span>
                        ) : errors + warnings === 0 ? (
                          <span className="inline-flex items-center gap-1 font-medium text-brand-700">
                            <ShieldCheck className="size-3.5" /> Conforme
                          </span>
                        ) : (
                          <span className="flex flex-wrap gap-1.5">
                            {errors > 0 && (
                              <span className="rounded-md bg-red-50 px-1.5 py-0.5 font-medium text-red-800 ring-1 ring-red-200">
                                {errors} bloquant{errors > 1 ? "s" : ""}
                              </span>
                            )}
                            {warnings > 0 && (
                              <span className="rounded-md bg-amber-50 px-1.5 py-0.5 font-medium text-amber-900 ring-1 ring-amber-200">
                                {warnings} alerte{warnings > 1 ? "s" : ""}
                              </span>
                            )}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-line-strong group-hover:text-brand-600">
                        <ChevronRight className="size-4" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {analysed.length > 0 && (
        <section className="grid gap-4 sm:grid-cols-3">
          <Kpi icon={Timer} label="Temps moyen de lecture IA" value={avgSeconds !== null ? `${avgSeconds.toFixed(1)} s` : "—"} />
          <Kpi
            icon={ShieldCheck}
            label="Acceptées sans correction"
            value={archived.length ? `${untouched} / ${archived.length}` : "—"}
          />
          <Kpi icon={PenLine} label="Champs corrigés par un humain" value={String(correctedFields)} />
        </section>
      )}
    </>
  );
}

function Kpi({ icon: Icon, label, value }: { icon: typeof Timer; label: string; value: string }) {
  return (
    <div className="flex items-center gap-4 rounded-2xl bg-brand-900 px-5 py-4 text-white">
      <span className="grid size-10 place-items-center rounded-xl bg-white/10 text-lime">
        <Icon className="size-5" />
      </span>
      <div>
        <div className="text-xs text-white/70">{label}</div>
        <div className="tabular font-display text-2xl font-semibold">{value}</div>
      </div>
    </div>
  );
}
