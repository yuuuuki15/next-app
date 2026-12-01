import {
  ArrowLeft,
  Braces,
  Brain,
  Coins,
  Cpu,
  FileCode,
  FileText,
  FolderTree,
  Gauge,
  LifeBuoy,
  MessageSquareText,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AI_CONFIG, aiMode, OUTPUT_FORMAT, SYSTEM_PROMPT, userInstruction } from "@/lib/extract";
import { estimateCost, priceFor } from "@/lib/pricing";
import { EDITABLE_FIELDS, FIELD_LABELS, type EditableField } from "@/lib/schema";
import { listDocuments } from "@/lib/store";

export const metadata: Metadata = { title: "Paramètres IA — Pièces" };

const EFFORT_LEVELS = ["low", "medium", "high", "xhigh", "max"] as const;

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="h-[70vh] animate-pulse rounded-2xl bg-line/50" />}>
      <Settings />
    </Suspense>
  );
}

/** Rendu à chaque requête : modèle et effort viennent des variables d'environnement d'exécution. */
async function Settings() {
  await connection();
  const mode = aiMode();
  const price = priceFor(AI_CONFIG.model);

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-soft transition hover:text-brand-700"
        >
          <ArrowLeft className="size-4" /> Boîte de réception
        </Link>
        <p className="mt-4 mb-1 text-xs font-semibold tracking-[0.14em] text-brand-600 uppercase">Transparence</p>
        <h1 className="font-display text-4xl font-semibold tracking-tight text-ink">Paramètres IA</h1>
        <p className="mt-2 max-w-3xl text-ink-soft">
          Ce qui est réellement envoyé à Claude pour chaque document : modèle, niveau de réflexion, consignes et format
          de réponse imposé. Ces valeurs sont lues directement dans le code ; elles se modifient via{" "}
          <code className="rounded bg-surface px-1 text-sm ring-1 ring-line">.env.local</code>.
        </p>
      </div>

      {mode === "demo" && (
        <div className="rounded-2xl bg-amber-50 px-5 py-4 text-sm text-amber-900 ring-1 ring-amber-200">
          <strong>Mode démo actif</strong> : aucune clé <code>ANTHROPIC_API_KEY</code>. Les réglages ci-dessous sont
          ceux qui seraient utilisés ; les exemples renvoient des résultats pré-enregistrés.
        </div>
      )}

      {/* 1. Réglages du modèle */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <SettingCard icon={Cpu} label="Modèle" env="ANTHROPIC_MODEL">
          <code className="font-mono text-lg font-semibold text-ink">{AI_CONFIG.model}</code>
          {price && (
            <p className="mt-1 text-xs text-ink-soft">
              ${price[0]} / ${price[1]} par million de tokens (entrée / sortie)
            </p>
          )}
        </SettingCard>

        <SettingCard icon={Gauge} label="Effort" env="ANTHROPIC_EFFORT">
          <div className="flex gap-1">
            {EFFORT_LEVELS.map((lvl) => (
              <span
                key={lvl}
                className={`flex-1 rounded-md py-1 text-center font-mono text-xs ${
                  lvl === AI_CONFIG.effort
                    ? "bg-brand-700 font-semibold text-lime"
                    : "bg-paper text-ink-faint ring-1 ring-line"
                }`}
              >
                {lvl}
              </span>
            ))}
          </div>
          <p className="mt-2 text-xs text-ink-soft">
            Règle la profondeur de réflexion et le volume de tokens. « medium » suffit pour une extraction ;
            « high » ou plus pour des documents difficiles.
          </p>
        </SettingCard>

        <SettingCard icon={Brain} label="Réflexion (thinking)" source="lib/extract.ts · AI_CONFIG">
          <p className="font-semibold text-ink">Adaptative (par défaut)</p>
          <p className="mt-1 text-xs text-ink-soft">
            Les modèles Claude actuels n&apos;acceptent plus de budget fixe (<code>budget_tokens</code>) : Claude
            décide lui-même combien réfléchir, et l&apos;effort sert de curseur. Le raisonnement n&apos;est pas
            renvoyé, seule la réponse structurée l&apos;est.
          </p>
        </SettingCard>

        <SettingCard icon={FileText} label="Sortie maximale" source="lib/extract.ts · AI_CONFIG">
          <p className="tabular font-mono text-lg font-semibold text-ink">
            {AI_CONFIG.maxTokens.toLocaleString("fr-CH")} tokens
          </p>
          <p className="mt-1 text-xs text-ink-soft">
            Plafond de sécurité (réflexion + réponse). Une facture en consomme environ 1 000.
          </p>
        </SettingCard>

        <SettingCard icon={LifeBuoy} label="Repli en cas de refus" source="lib/extract.ts · AI_CONFIG">
          <p className="font-semibold text-ink">
            fallbacks : <code className="font-mono">&quot;{AI_CONFIG.fallbacks}&quot;</code>
          </p>
          <p className="mt-1 text-xs text-ink-soft">
            Si un filtre de sécurité refuse la requête, l&apos;API la rejoue automatiquement sur un modèle de repli.
            Bêta : <code className="font-mono">{AI_CONFIG.betas.join(", ")}</code>
          </p>
        </SettingCard>

        <SettingCard icon={Braces} label="Format de réponse" source="lib/schema.ts">
          <p className="font-semibold text-ink">Sortie structurée (JSON Schema)</p>
          <p className="mt-1 text-xs text-ink-soft">
            La réponse est contrainte au schéma ci-dessous puis validée par Zod. Pas de texte libre à interpréter.
          </p>
        </SettingCard>
      </section>

      {/* 2. Anatomie de la requête */}
      <Card icon={MessageSquareText} title="Requête envoyée pour chaque document" source="lib/extract.ts · extractWithClaude()">
        <div className="grid gap-3 lg:grid-cols-3">
          <RequestPart role="system" title="Consignes (prompt système)">
            Rôle, règles d&apos;extraction et plan comptable autorisé. Identique pour tous les documents.
          </RequestPart>
          <RequestPart role="user" title="Message utilisateur">
            <span className="block">
              ① le fichier en base64 — bloc <code>document</code> (PDF) ou <code>image</code> (PNG/JPG/WebP)
            </span>
            <span className="mt-1 block">
              ② <q className="italic">{userInstruction("AAAA-MM-JJ")}</q>
            </span>
          </RequestPart>
          <RequestPart role="output_config" title="Contraintes de sortie">
            <code>effort: &quot;{AI_CONFIG.effort}&quot;</code> et <code>format</code> = schéma JSON de la facture.
          </RequestPart>
        </div>
        <p className="mt-3 text-xs text-ink-faint">
          La date du jour est transmise pour que l&apos;IA puisse calculer une échéance exprimée en délai (« 30 jours
          net »). Aucune donnée d&apos;autres clients n&apos;est envoyée.
        </p>
      </Card>

      {/* 3. Prompt système */}
      <Card icon={MessageSquareText} title="Prompt système (texte exact)" source="lib/extract.ts · SYSTEM_PROMPT">
        <pre className="max-h-[480px] overflow-auto rounded-xl bg-brand-950 p-5 font-mono text-[13px] leading-relaxed whitespace-pre-wrap text-white/90">
          {SYSTEM_PROMPT}
        </pre>
        <p className="mt-3 text-xs text-ink-soft">
          La liste « Plan comptable » en fin de prompt n&apos;est pas écrite à la main : elle est générée depuis{" "}
          <code className="font-mono">lib/accounts.ts</code>. Ajouter un compte là-bas l&apos;ajoute à la fois au
          prompt, au schéma (valeurs autorisées) et à la liste déroulante de vérification.
        </p>
      </Card>

      {/* 4. Schéma de sortie */}
      <Card icon={Braces} title="Sortie structurée : champs demandés à l'IA" source="lib/schema.ts · InvoiceExtraction">
        <SchemaTable />
        <details className="mt-4 group">
          <summary className="cursor-pointer text-sm font-medium text-brand-700 hover:text-brand-800">
            Voir le JSON Schema brut envoyé à l&apos;API
          </summary>
          <pre className="mt-3 max-h-[480px] overflow-auto rounded-xl bg-brand-950 p-5 font-mono text-xs leading-relaxed text-white/90">
            {JSON.stringify(OUTPUT_FORMAT.schema, null, 2)}
          </pre>
        </details>
      </Card>

      {/* 5. Contrôles après l'IA */}
      <Card icon={ShieldCheck} title="Contrôles automatiques après l'IA (code, sans IA)" source="lib/validation.ts · runChecks()">
        <p className="mb-4 text-sm text-ink-soft">
          L&apos;IA lit, le code vérifie. Ces règles sont déterministes et recalculées en direct pendant la
          vérification humaine.
        </p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {CHECK_RULES.map(([label, detail]) => (
            <li key={label} className="rounded-xl bg-paper px-4 py-3 ring-1 ring-line">
              <div className="text-sm font-semibold text-ink">{label}</div>
              <div className="text-xs text-ink-soft">{detail}</div>
            </li>
          ))}
        </ul>
      </Card>

      {/* 6. Consommation */}
      <Suspense fallback={<div className="h-32 animate-pulse rounded-2xl bg-line/50" />}>
        <Usage />
      </Suspense>
    </div>
  );
}

const WHERE_TO_EDIT: [string, string][] = [
  ["Modèle, effort", ".env.local"],
  ["Prompt système (consignes)", "lib/extract.ts"],
  ["Sortie max., repli, bêta", "lib/extract.ts"],
  ["Champs extraits et leurs consignes", "lib/schema.ts"],
  ["Plan comptable (comptes proposés)", "lib/accounts.ts"],
  ["Contrôles automatiques", "lib/validation.ts"],
  ["Tarifs pour l'estimation de coût", "lib/pricing.ts"],
  ["Propriétés envoyées à Notion", "lib/notion.ts"],
];

const CHECK_RULES: [string, string][] = [
  ["Type de document", "Alerte si ce n'est pas une facture (rappel, note de crédit, reçu…)."],
  ["Champs obligatoires", "Fournisseur, n° de facture, date, total TTC et devise doivent être présents."],
  ["Calcul des totaux", "HT + TVA = TTC, à 5 centimes près."],
  ["Taux de TVA", "Taux suisses en vigueur : 8,1 %, 3,8 %, 2,6 % (alerte sur 7,7 % etc.)."],
  ["N° IDE", "Format CHE et chiffre de contrôle modulo 11."],
  ["IBAN / QR-IBAN", "Clé modulo 97 ; un QR-IBAN exige une référence QR valide (modulo 10 récursif)."],
  ["Référence SCOR", "Référence RF conforme ISO 11649."],
  ["Échéance", "Échéance après la date de facture ; alerte si déjà échue."],
  ["Doublon", "Même fichier (empreinte SHA-256) ou même fournisseur + n° de facture."],
];

/* ---------- Schéma ---------- */

type JsonNode = {
  type?: string | string[];
  enum?: string[];
  anyOf?: JsonNode[];
  $ref?: string;
  items?: JsonNode;
  properties?: Record<string, JsonNode>;
  description?: string;
};

const SCHEMA = OUTPUT_FORMAT.schema as JsonNode & { $defs?: Record<string, JsonNode> };

function resolve(node: JsonNode): JsonNode {
  if (node.$ref) return SCHEMA.$defs?.[node.$ref.split("/").pop()!] ?? node;
  return node;
}

function describe(raw: JsonNode): { type: string; nullable: boolean; node: JsonNode } {
  let node = resolve(raw);
  let nullable = false;
  if (node.anyOf) {
    const nonNull = node.anyOf.filter((n) => n.type !== "null");
    nullable = nonNull.length < node.anyOf.length;
    node = { ...resolve(nonNull[0] ?? {}), description: raw.description };
  }
  if (Array.isArray(node.type)) {
    nullable ||= node.type.includes("null");
    node = { ...node, type: node.type.find((t) => t !== "null") };
  }
  let type = String(node.type ?? "");
  if (node.enum) type = "enum";
  if (node.type === "array") type = `liste de ${node.items && resolve(node.items).type === "object" ? "objets" : String(resolve(node.items ?? {}).type)}`;
  return { type, nullable, node: { ...node, description: raw.description ?? node.description } };
}

function SchemaTable() {
  const props = SCHEMA.properties ?? {};
  const confidenceKeys = Object.keys(resolve(props.confidence ?? {}).properties ?? {});
  const editable = new Set<string>(EDITABLE_FIELDS);

  const rows: { name: string; depth: number; type: string; nullable: boolean; enumValues?: string[]; description?: string }[] = [];
  for (const [name, raw] of Object.entries(props)) {
    if (name === "confidence") continue;
    const d = describe(raw);
    rows.push({ name, depth: 0, type: d.type, nullable: d.nullable, enumValues: d.node.enum, description: d.node.description });
    const child = d.node.items ? resolve(d.node.items) : undefined;
    for (const [sub, subRaw] of Object.entries(child?.properties ?? {})) {
      const s = describe(subRaw);
      rows.push({ name: sub, depth: 1, type: s.type, nullable: s.nullable, description: s.node.description });
    }
  }

  return (
    <>
      <div className="overflow-x-auto rounded-xl ring-1 ring-line">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-paper text-left text-xs tracking-wide text-ink-soft uppercase">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Champ</th>
              <th className="px-4 py-2.5 font-semibold">Type</th>
              <th className="px-4 py-2.5 font-semibold">Consigne / valeurs</th>
              <th className="px-4 py-2.5 font-semibold">Vérifié par l&apos;humain</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r, i) => (
              <tr key={`${r.name}-${i}`} className={r.depth ? "bg-paper/40" : ""}>
                <td className={`px-4 py-2.5 align-top font-mono text-[13px] text-ink ${r.depth ? "pl-9 text-ink-soft" : ""}`}>
                  {r.depth ? "↳ " : ""}
                  {r.name}
                  {confidenceKeys.includes(r.name) && (
                    <span
                      title="L'IA indique aussi sa confiance pour ce champ"
                      className="ml-2 rounded bg-violet-100 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-violet-800"
                    >
                      confiance
                    </span>
                  )}
                </td>
                <td className="px-4 py-2.5 align-top whitespace-nowrap">
                  <span className="font-mono text-xs text-brand-800">{r.type}</span>
                  {r.nullable && <span className="ml-1.5 font-mono text-xs text-ink-faint">| null</span>}
                </td>
                <td className="px-4 py-2.5 align-top text-xs text-ink-soft">
                  {r.enumValues ? (
                    <span className="flex flex-wrap gap-1">
                      {r.enumValues.map((v) => (
                        <code key={v} className="rounded bg-paper px-1.5 py-0.5 text-ink ring-1 ring-line">
                          {v}
                        </code>
                      ))}
                    </span>
                  ) : (
                    (r.description ?? <span className="text-ink-faint">—</span>)
                  )}
                </td>
                <td className="px-4 py-2.5 align-top text-xs">
                  {editable.has(r.name) && !r.depth ? (
                    <span className="font-medium text-brand-700">{FIELD_LABELS[r.name as EditableField]}</span>
                  ) : (
                    <span className="text-ink-faint">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-ink-soft">
        <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-800">confiance</span>{" "}
        L&apos;objet <code>confidence</code> demande en plus un niveau <code>haute | moyenne | basse</code> pour{" "}
        {confidenceKeys.length} champs ; une confiance basse surligne le champ en orange à l&apos;écran de vérification.
        <code className="ml-1">| null</code> = l&apos;IA doit répondre <code>null</code> plutôt qu&apos;inventer une
        valeur absente.
      </p>
    </>
  );
}

/* ---------- Consommation ---------- */

async function Usage() {
  const docs = (await listDocuments()).filter((d) => d.analysis?.mode === "claude" && d.analysis.inputTokens !== undefined);
  const input = docs.reduce((s, d) => s + (d.analysis?.inputTokens ?? 0), 0);
  const output = docs.reduce((s, d) => s + (d.analysis?.outputTokens ?? 0), 0);
  const cost = docs.reduce(
    (s, d) => s + (estimateCost(d.analysis?.model, d.analysis?.inputTokens, d.analysis?.outputTokens) ?? 0),
    0,
  );
  const avgMs = docs.length ? docs.reduce((s, d) => s + (d.analysis?.durationMs ?? 0), 0) / docs.length : 0;

  return (
    <Card icon={Coins} title="Consommation réelle (analyses Claude enregistrées)" source="lib/pricing.ts · PRICES">
      {docs.length === 0 ? (
        <p className="text-sm text-ink-soft">Aucune analyse Claude enregistrée pour l&apos;instant.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Documents analysés" value={String(docs.length)} />
          <Stat
            label="Tokens moyens / document"
            value={`${Math.round(input / docs.length).toLocaleString("fr-CH")} + ${Math.round(output / docs.length).toLocaleString("fr-CH")}`}
            hint="entrée + sortie"
          />
          <Stat label="Durée moyenne" value={`${(avgMs / 1000).toFixed(1)} s`} />
          <Stat
            label="Coût estimé"
            value={`$${cost.toFixed(3)}`}
            hint={`≈ $${(cost / docs.length).toFixed(3)} par document`}
          />
        </div>
      )}
      <p className="mt-3 text-xs text-ink-faint">
        Calculé à partir des compteurs <code>usage</code> renvoyés par l&apos;API et enregistrés dans{" "}
        <code>data/documents.json</code>, au tarif public du modèle.
      </p>
    </Card>
  );
}

/* ---------- Briques d'interface ---------- */

/** Emplacement dans le code de ce qui est affiché, pour savoir quoi modifier. */
function SourceTag({ path }: { path: string }) {
  return (
    <span
      title="Fichier à modifier"
      className="inline-flex items-center gap-1.5 rounded-md bg-paper px-2 py-1 font-mono text-[11px] text-ink-soft ring-1 ring-line"
    >
      <FileCode className="size-3.5 text-brand-600" />
      {path}
    </span>
  );
}

function Card({
  icon: Icon,
  title,
  source,
  children,
}: {
  icon: LucideIcon;
  title: string;
  source?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl bg-surface p-5 ring-1 ring-line sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
          <Icon className="size-4 text-brand-600" /> {title}
        </h2>
        {source && <SourceTag path={source} />}
      </div>
      {children}
    </section>
  );
}

function SettingCard({
  icon: Icon,
  label,
  env,
  source,
  children,
}: {
  icon: LucideIcon;
  label: string;
  env?: string;
  source?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col rounded-2xl bg-surface p-5 ring-1 ring-line">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-xs font-semibold tracking-wide text-ink-soft uppercase">
          <span className="grid size-7 place-items-center rounded-lg bg-brand-50 text-brand-700">
            <Icon className="size-4" />
          </span>
          {label}
        </span>
      </div>
      {children}
      <div className="mt-auto pt-3">
        <div className="border-t border-line pt-3">
          <SourceTag path={env ? `.env.local · ${env}` : (source ?? "")} />
        </div>
      </div>
    </div>
  );
}

function RequestPart({ role, title, children }: { role: string; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-paper p-4 ring-1 ring-line">
      <code className="rounded bg-brand-700 px-1.5 py-0.5 text-[11px] font-semibold text-lime">{role}</code>
      <div className="mt-2 text-sm font-semibold text-ink">{title}</div>
      <div className="mt-1 text-xs leading-relaxed text-ink-soft">{children}</div>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl bg-brand-900 px-4 py-3 text-white">
      <div className="text-xs text-white/70">{label}</div>
      <div className="tabular font-display text-2xl font-semibold">{value}</div>
      {hint && <div className="text-xs text-white/60">{hint}</div>}
    </div>
  );
}
