import { z } from "zod";
import { ACCOUNT_CODES } from "./accounts";

/** Niveau de confiance que l'IA attribue à chaque champ extrait. */
export const Confidence = z.enum(["haute", "moyenne", "basse"]);
export type Confidence = z.infer<typeof Confidence>;

// Pas de champs « nullable » ici : l'API limite à 16 le nombre de paramètres
// optionnels/union dans un schéma de sortie structurée.
const VatLine = z.object({
  rate: z.number().describe("Taux de TVA en pourcent, ex. 8.1"),
  base: z.number().describe("Montant HT soumis à ce taux"),
  amount: z.number().describe("Montant de TVA pour ce taux"),
});

const LineItem = z.object({
  description: z.string(),
  quantity: z.number().describe("1 si non indiquée"),
  unit_price: z.number().describe("Égal au total si non indiqué"),
  total: z.number(),
});

/**
 * Schéma de sortie structurée envoyé à Claude.
 * Les clés sont en anglais (code), les libellés de l'interface sont en français.
 */
export const InvoiceExtraction = z.object({
  document_type: z
    .enum(["facture", "note_de_credit", "rappel", "recu", "autre"])
    .describe("Type de document détecté"),
  supplier_name: z.string().nullable(),
  supplier_address: z.string().nullable().describe("Adresse complète sur une ligne"),
  supplier_uid: z
    .string()
    .nullable()
    .describe("Numéro IDE/UID ou TVA du fournisseur tel qu'imprimé, ex. CHE-123.456.789 TVA"),
  customer_name: z.string().nullable(),
  invoice_number: z.string().nullable(),
  invoice_date: z.string().nullable().describe("Format AAAA-MM-JJ"),
  due_date: z
    .string()
    .nullable()
    .describe("Format AAAA-MM-JJ. Si seul un délai est indiqué (ex. 30 jours), calculez la date."),
  currency: z.string().nullable().describe("Code ISO 4217, ex. CHF ou EUR"),
  total_excl_vat: z.number().nullable(),
  total_vat: z.number().nullable(),
  total_incl_vat: z.number().nullable(),
  vat_lines: z.array(VatLine),
  iban: z.string().nullable().describe("IBAN ou QR-IBAN du créancier, tel qu'imprimé (espaces compris)"),
  payment_reference: z.string().nullable().describe("Référence QR (27 chiffres) ou SCOR (RF...), telle qu'imprimée (espaces compris)"),
  line_items: z.array(LineItem),
  suggested_account: z.enum(ACCOUNT_CODES).describe("Compte de charge proposé (plan comptable PME suisse)"),
  account_reason: z.string().describe("Justification courte du compte proposé, en français"),
  confidence: z.object({
    supplier_name: Confidence,
    invoice_number: Confidence,
    invoice_date: Confidence,
    due_date: Confidence,
    total_incl_vat: Confidence,
    total_vat: Confidence,
    iban: Confidence,
    payment_reference: Confidence,
    suggested_account: Confidence,
  }),
  notes: z
    .array(z.string())
    .describe("Anomalies ou points d'attention pour le/la conseiller·ère, en français"),
});
export type InvoiceExtraction = z.infer<typeof InvoiceExtraction>;

/** Champs que l'humain peut corriger dans l'écran de vérification. */
export const EDITABLE_FIELDS = [
  "supplier_name",
  "supplier_uid",
  "invoice_number",
  "invoice_date",
  "due_date",
  "currency",
  "total_excl_vat",
  "total_vat",
  "total_incl_vat",
  "iban",
  "payment_reference",
  "suggested_account",
] as const;
export type EditableField = (typeof EDITABLE_FIELDS)[number];

export const NUMERIC_FIELDS: ReadonlySet<EditableField> = new Set([
  "total_excl_vat",
  "total_vat",
  "total_incl_vat",
]);

export const FIELD_LABELS: Record<EditableField, string> = {
  supplier_name: "Fournisseur",
  supplier_uid: "N° IDE / TVA",
  invoice_number: "N° de facture",
  invoice_date: "Date de facture",
  due_date: "Échéance",
  currency: "Devise",
  total_excl_vat: "Total HT",
  total_vat: "TVA",
  total_incl_vat: "Total TTC",
  iban: "IBAN / QR-IBAN",
  payment_reference: "Référence de paiement",
  suggested_account: "Compte de charge",
};

export type Status =
  | "recu"
  | "en_analyse"
  | "a_verifier"
  | "valide"
  | "archive"
  | "rejete"
  | "erreur";

export const STATUS_LABELS: Record<Status, string> = {
  recu: "Reçu",
  en_analyse: "Analyse IA",
  a_verifier: "À vérifier",
  valide: "Validé",
  archive: "Archivé",
  rejete: "Rejeté",
  erreur: "Erreur",
};

export type HistoryEvent = {
  at: string;
  actor: string;
  action: string;
  detail?: string;
};

export type Correction = {
  field: EditableField;
  ai: string | number | null;
  human: string | number | null;
};

export type DocumentRecord = {
  id: string;
  fileName: string;
  storedName: string;
  mimeType: string;
  size: number;
  sha256: string;
  status: Status;
  receivedAt: string;
  updatedAt: string;
  extraction?: InvoiceExtraction;
  /** Valeurs finales après vérification humaine. */
  reviewed?: Partial<Record<EditableField, string | number | null>>;
  corrections?: Correction[];
  analysis?: {
    mode: "claude" | "demo";
    model?: string;
    durationMs: number;
    inputTokens?: number;
    outputTokens?: number;
  };
  archive?: { target: "notion" | "local"; url?: string; at: string };
  rejectReason?: string;
  error?: string;
  history: HistoryEvent[];
};
