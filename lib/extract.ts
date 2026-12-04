import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ACCOUNTS } from "./accounts";
import { parseFieldValue } from "./fields";
import { InvoiceExtraction } from "./schema";

export type ExtractionResult = {
  data: InvoiceExtraction;
  mode: "claude" | "demo";
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
};

export const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
const EFFORT = (process.env.ANTHROPIC_EFFORT || "medium") as "low" | "medium" | "high" | "xhigh" | "max";

/**
 * Paramètres de la requête envoyée à Claude. Source unique : utilisée par
 * extractWithClaude() et affichée telle quelle sur la page « Paramètres IA ».
 */
export const AI_CONFIG = {
  model: MODEL,
  effort: EFFORT,
  maxTokens: 16000,
  betas: ["server-side-fallback-2026-07-01"] as Anthropic.AnthropicBeta[],
  fallbacks: "default" as const,
};

export function aiMode(): "claude" | "demo" {
  return process.env.ANTHROPIC_API_KEY ? "claude" : "demo";
}

/** Consigne textuelle envoyée avec le document (après le PDF ou l'image). */
export function userInstruction(today: string) {
  return `Date du jour : ${today}. Extrayez les données de ce document.`;
}

/** Schéma JSON exact envoyé dans output_config.format (généré depuis le schéma Zod). */
export const OUTPUT_FORMAT = betaZodOutputFormat(InvoiceExtraction);

export const SYSTEM_PROMPT = `Vous êtes l'assistant·e de saisie d'une fiduciaire en Suisse romande.
Vous recevez un document envoyé par un client (en principe une facture fournisseur) et vous en extrayez les données comptables.

Règles :
- Recopiez les valeurs telles qu'elles figurent sur le document. N'inventez rien : si une information est absente ou illisible, mettez null et une confiance "basse".
- Les montants sont des nombres (ex. 1234.5), sans séparateur de milliers ni devise.
- Les dates sont au format AAAA-MM-JJ.
- Rappel : si la date de la facture d'origine figure sur le document, utilisez-la comme invoice_date (et non la date du rappel).
- IBAN et références de paiement : recopiez-les chiffre par chiffre exactement comme imprimés, espaces compris (ils sont supprimés ensuite automatiquement). Sur une QR-facture, lisez la section paiement (« Compte / Payable à », « Référence »).
- vat_lines : une ligne par taux de TVA présent sur la facture.
- Proposez le compte de charge le plus plausible parmi la liste fournie et justifiez-le en une phrase.
- confidence : "haute" si la valeur est clairement imprimée, "moyenne" si vous avez dû l'interpréter ou la calculer, "basse" si elle est incertaine ou absente. Exception : une facture sans référence de paiement (IBAN classique, sans ligne « Référence » dans la section paiement) est normale : payment_reference = null avec la confiance "haute".
- Vérifiez la TVA : taux appliqué (taux suisses en vigueur : 8.1 %, 2.6 %, 3.8 %) et calcul base × taux. Recopiez quand même les montants imprimés.
- notes : uniquement les anomalies qui demandent une vérification ou une action du/de la conseiller·ère, en français, une phrase par anomalie. Par exemple : taux ou calcul de TVA erroné, devise ou TVA étrangère, rappel ou doublon possible, document peu lisible, ligne inhabituelle. Ne signalez pas ce qui est normal ou déjà visible dans les champs : format des dates, type d'IBAN, absence de référence de paiement, échéance proche ou dépassée, écart d'arrondi de quelques centimes, montants vérifiés et cohérents. Liste vide si rien à signaler, ce qui est le cas le plus fréquent.

Plan comptable (comptes de charge autorisés) :
${Object.entries(ACCOUNTS)
  .map(([code, label]) => `${code} ${label}`)
  .join("\n")}`;

let client: Anthropic | undefined;

/** Message lisible pour l'interface ; le détail technique reste dans les logs serveur. */
function friendlyApiError(err: unknown): string {
  console.error("[Claude]", err);
  if (err instanceof Anthropic.AuthenticationError) return "Clé API Anthropic invalide : vérifiez ANTHROPIC_API_KEY.";
  if (err instanceof Anthropic.PermissionDeniedError) return "Accès refusé par l'API Anthropic (crédits ou droits insuffisants).";
  if (err instanceof Anthropic.RateLimitError) return "Trop de requêtes vers l'IA : réessayez dans un instant.";
  if (err instanceof Anthropic.BadRequestError) return `Requête refusée par l'API : ${err.message}`;
  if (err instanceof Anthropic.APIConnectionError) return "Impossible de joindre l'API Anthropic (réseau).";
  if (err instanceof Anthropic.APIError) return `Erreur de l'API Anthropic (${err.status ?? "?"}).`;
  return err instanceof Error ? err.message : String(err);
}

async function extractWithClaude(file: Buffer, mimeType: string): Promise<ExtractionResult> {
  client ??= new Anthropic();
  const data = file.toString("base64");
  const source: Anthropic.Beta.BetaContentBlockParam =
    mimeType === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
      : {
          type: "image",
          source: { type: "base64", media_type: mimeType as "image/png" | "image/jpeg" | "image/webp", data },
        };

  const response = await client.beta.messages
    .parse({
    model: AI_CONFIG.model,
    max_tokens: AI_CONFIG.maxTokens,
    betas: AI_CONFIG.betas,
    fallbacks: AI_CONFIG.fallbacks,
    output_config: { effort: AI_CONFIG.effort, format: OUTPUT_FORMAT },
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: [source, { type: "text", text: userInstruction(new Date().toISOString().slice(0, 10)) }],
      },
    ],
  })
    .catch((err: unknown) => {
      throw new Error(friendlyApiError(err));
    });

  if (response.stop_reason === "refusal") {
    throw new Error("L'IA a refusé d'analyser ce document.");
  }
  if (response.stop_reason === "max_tokens") {
    throw new Error("Réponse de l'IA tronquée (document trop long).");
  }
  if (!response.parsed_output) {
    throw new Error("Réponse de l'IA illisible : le format attendu n'a pas été respecté.");
  }
  // Les modèles recopient parfois les espaces imprimés malgré la consigne : on normalise ici,
  // comme pour une saisie humaine dans le formulaire de vérification.
  const parsed = response.parsed_output;
  const extracted: InvoiceExtraction = {
    ...parsed,
    iban: parseFieldValue("iban", parsed.iban) as string | null,
    payment_reference: parseFieldValue("payment_reference", parsed.payment_reference) as string | null,
  };
  return {
    data: extracted,
    mode: "claude",
    model: response.model,
    inputTokens: response.usage.input_tokens,
    outputTokens: response.usage.output_tokens,
  };
}

/**
 * Mode démo (sans clé API) : renvoie des résultats pré-calculés pour les factures
 * d'exemple du dossier samples/, pour pouvoir présenter le flux sans frais.
 */
async function extractDemo(sha256: string, fileName: string): Promise<ExtractionResult> {
  await new Promise((r) => setTimeout(r, 2200));
  const fixtures = JSON.parse(
    await readFile(path.join(process.cwd(), "samples", "demo-extractions.json"), "utf8").catch(() => "{}"),
  ) as Record<string, unknown>;
  const known = fixtures[sha256];
  if (known) return { data: InvoiceExtraction.parse(known), mode: "demo" };

  return {
    mode: "demo",
    data: {
      document_type: "autre",
      supplier_name: null,
      supplier_address: null,
      supplier_uid: null,
      customer_name: null,
      invoice_number: null,
      invoice_date: null,
      due_date: null,
      currency: "CHF",
      total_excl_vat: null,
      total_vat: null,
      total_incl_vat: null,
      vat_lines: [],
      iban: null,
      payment_reference: null,
      line_items: [],
      suggested_account: "6700",
      account_reason: "Mode démo : document inconnu, aucune analyse réelle.",
      confidence: {
        supplier_name: "basse",
        invoice_number: "basse",
        invoice_date: "basse",
        due_date: "basse",
        total_incl_vat: "basse",
        total_vat: "basse",
        iban: "basse",
        payment_reference: "basse",
        suggested_account: "basse",
      },
      notes: [
        `Mode démo : « ${fileName} » ne fait pas partie des exemples. Ajoutez ANTHROPIC_API_KEY dans .env.local pour une analyse réelle par Claude.`,
      ],
    },
  };
}

export function extractInvoice(file: Buffer, mimeType: string, sha256: string, fileName: string) {
  return aiMode() === "claude" ? extractWithClaude(file, mimeType) : extractDemo(sha256, fileName);
}
