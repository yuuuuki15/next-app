/**
 * Contrôles déterministes appliqués après l'extraction IA.
 * Principe : l'IA propose, le code vérifie, l'humain décide.
 */
import type { DocumentRecord, EditableField, InvoiceExtraction } from "./schema";

export type CheckLevel = "ok" | "warn" | "error";
export type Check = { level: CheckLevel; label: string; detail: string; fields?: EditableField[] };

export const SWISS_VAT_RATES = [8.1, 2.6, 3.8] as const;

const clean = (s: string) => s.replace(/[\s\u200B-\u200D\u2060\uFEFF]+/g, "").toUpperCase();

/** Modulo 97 sur une chaîne numérique arbitrairement longue (ISO 7064). */
function mod97(numeric: string): number {
  let rest = 0;
  for (const ch of numeric) rest = (rest * 10 + Number(ch)) % 97;
  return rest;
}

/** Convertit les lettres en nombres (A=10 … Z=35) comme pour l'IBAN et la référence RF. */
function lettersToDigits(s: string): string {
  return s.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
}

export function isValidIban(raw: string): boolean {
  const iban = clean(raw);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  if ((iban.startsWith("CH") || iban.startsWith("LI")) && iban.length !== 21) return false;
  return mod97(lettersToDigits(iban.slice(4) + iban.slice(0, 4))) === 1;
}

/** QR-IBAN : IBAN CH/LI dont l'identifiant de banque (QR-IID) est entre 30000 et 31999. */
export function isQrIban(raw: string): boolean {
  const iban = clean(raw);
  if (!/^(CH|LI)\d{19}$/.test(iban)) return false;
  const iid = Number(iban.slice(4, 9));
  return iid >= 30000 && iid <= 31999;
}

/** Référence QR (QRR) : 27 chiffres, contrôle modulo 10 récursif. */
export function isValidQrReference(raw: string): boolean {
  const ref = clean(raw);
  if (!/^\d{27}$/.test(ref)) return false;
  const table = [0, 9, 4, 6, 8, 2, 7, 1, 3, 5];
  let carry = 0;
  for (const ch of ref.slice(0, 26)) carry = table[(carry + Number(ch)) % 10];
  return (10 - carry) % 10 === Number(ref[26]);
}

/** Référence créancier ISO 11649 (SCOR), commence par RF. */
export function isValidScorReference(raw: string): boolean {
  const ref = clean(raw);
  if (!/^RF\d{2}[A-Z0-9]{1,21}$/.test(ref)) return false;
  return mod97(lettersToDigits(ref.slice(4) + ref.slice(0, 4))) === 1;
}

/** Numéro IDE suisse (CHE-123.456.789) : chiffre de contrôle modulo 11. */
export function isValidSwissUid(raw: string): boolean {
  const m = clean(raw).match(/^CHE-?(\d{3})\.?(\d{3})\.?(\d{3})/);
  if (!m) return false;
  const digits = (m[1] + m[2] + m[3]).split("").map(Number);
  const weights = [5, 4, 3, 2, 7, 6, 5, 4];
  const sum = weights.reduce((acc, w, i) => acc + w * digits[i], 0);
  const check = 11 - (sum % 11);
  if (check === 10) return false;
  return (check === 11 ? 0 : check) === digits[8];
}

const close = (a: number, b: number, tolerance = 0.05) => Math.abs(a - b) <= tolerance + 1e-9;
const chf = (n: number) => n.toLocaleString("fr-CH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Values = Partial<Record<EditableField, string | number | null>>;

/** Valeurs courantes : corrections humaines si présentes, sinon extraction IA. */
export function currentValues(doc: DocumentRecord): Values {
  const ex = doc.extraction;
  const base: Values = ex
    ? {
        supplier_name: ex.supplier_name,
        supplier_uid: ex.supplier_uid,
        invoice_number: ex.invoice_number,
        invoice_date: ex.invoice_date,
        due_date: ex.due_date,
        currency: ex.currency,
        total_excl_vat: ex.total_excl_vat,
        total_vat: ex.total_vat,
        total_incl_vat: ex.total_incl_vat,
        iban: ex.iban,
        payment_reference: ex.payment_reference,
        suggested_account: ex.suggested_account,
      }
    : {};
  return { ...base, ...doc.reviewed };
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export function runChecks(doc: DocumentRecord, others: DocumentRecord[], today = new Date()): Check[] {
  const ex: InvoiceExtraction | undefined = doc.extraction;
  if (!ex) return [];
  const v = currentValues(doc);
  const checks: Check[] = [];

  // Type de document
  if (ex.document_type !== "facture") {
    checks.push({
      level: "warn",
      label: "Type de document",
      detail: `Document détecté comme « ${ex.document_type.replaceAll("_", " ")} » et non comme facture.`,
    });
  }

  // Champs obligatoires
  const required: EditableField[] = ["supplier_name", "invoice_number", "invoice_date", "total_incl_vat", "currency"];
  const missing = required.filter((f) => v[f] === null || v[f] === undefined || v[f] === "");
  checks.push(
    missing.length
      ? { level: "error", label: "Champs obligatoires", detail: `${missing.length} champ(s) manquant(s).`, fields: missing }
      : { level: "ok", label: "Champs obligatoires", detail: "Tous les champs obligatoires sont renseignés." },
  );

  // Cohérence HT + TVA = TTC
  const ht = num(v.total_excl_vat);
  const tva = num(v.total_vat);
  const ttc = num(v.total_incl_vat);
  if (ht !== null && tva !== null && ttc !== null) {
    checks.push(
      close(ht + tva, ttc)
        ? { level: "ok", label: "Calcul des totaux", detail: `${chf(ht)} + ${chf(tva)} = ${chf(ttc)}` }
        : {
            level: "error",
            label: "Calcul des totaux",
            detail: `HT + TVA = ${chf(ht + tva)}, mais le total TTC indiqué est ${chf(ttc)}.`,
            fields: ["total_excl_vat", "total_vat", "total_incl_vat"],
          },
    );
  }

  // Taux de TVA suisses et calcul par taux
  const currency = str(v.currency)?.toUpperCase();
  for (const line of ex.vat_lines) {
    if (currency === "CHF" && !SWISS_VAT_RATES.some((r) => close(r, line.rate, 0.001)) && line.rate !== 0) {
      checks.push({
        level: "warn",
        label: "Taux de TVA",
        detail: `Taux ${line.rate} % inhabituel en Suisse (taux en vigueur : 8,1 % / 3,8 % / 2,6 %). Ancien taux ?`,
        fields: ["total_vat"],
      });
    } else if (!close((line.base * line.rate) / 100, line.amount)) {
      checks.push({
        level: "warn",
        label: "Taux de TVA",
        detail: `${line.rate} % de ${chf(line.base)} = ${chf((line.base * line.rate) / 100)}, la facture indique ${chf(line.amount)}.`,
        fields: ["total_vat"],
      });
    } else {
      checks.push({ level: "ok", label: "Taux de TVA", detail: `Taux ${line.rate} % conforme.` });
    }
  }

  // Numéro IDE
  const uid = str(v.supplier_uid);
  if (uid) {
    checks.push(
      isValidSwissUid(uid)
        ? { level: "ok", label: "N° IDE", detail: `${uid} : chiffre de contrôle valide.` }
        : clean(uid).startsWith("CHE")
          ? { level: "error", label: "N° IDE", detail: `${uid} : chiffre de contrôle invalide.`, fields: ["supplier_uid"] }
          : { level: "warn", label: "N° IDE", detail: `${uid} : format non suisse, non vérifié.`, fields: ["supplier_uid"] },
    );
  } else if ((num(v.total_vat) ?? 0) > 0) {
    checks.push({
      level: "warn",
      label: "N° IDE",
      detail: "TVA facturée sans numéro IDE/TVA du fournisseur : déduction de l'impôt préalable à vérifier.",
      fields: ["supplier_uid"],
    });
  }

  // IBAN / QR-IBAN et référence
  const iban = str(v.iban);
  const ref = str(v.payment_reference);
  if (iban) {
    if (!isValidIban(iban)) {
      checks.push({ level: "error", label: "IBAN", detail: "Clé de contrôle IBAN invalide.", fields: ["iban"] });
    } else if (isQrIban(iban)) {
      if (!ref) {
        checks.push({ level: "error", label: "QR-IBAN", detail: "Un QR-IBAN exige une référence QR.", fields: ["payment_reference"] });
      } else if (!isValidQrReference(ref)) {
        checks.push({ level: "error", label: "Référence QR", detail: "Référence QR invalide (contrôle modulo 10).", fields: ["payment_reference"] });
      } else {
        checks.push({ level: "ok", label: "QR-IBAN + référence QR", detail: "QR-IBAN et référence QR valides." });
      }
    } else {
      const refOk = !ref || isValidScorReference(ref);
      checks.push(
        refOk
          ? { level: "ok", label: "IBAN", detail: ref ? "IBAN et référence SCOR valides." : "IBAN valide (sans référence)." }
          : {
              level: "error",
              label: "Référence de paiement",
              detail: /^\d{27}$/.test(clean(ref!))
                ? "Référence QR utilisée avec un IBAN classique : il faut un QR-IBAN."
                : "Référence SCOR (RF) invalide.",
              fields: ["payment_reference"],
            },
      );
    }
  } else {
    checks.push({ level: "warn", label: "IBAN", detail: "Aucun IBAN détecté : paiement à saisir manuellement.", fields: ["iban"] });
  }

  // Dates
  const invDate = str(v.invoice_date);
  const dueDate = str(v.due_date);
  if (invDate && dueDate && dueDate < invDate) {
    checks.push({ level: "error", label: "Échéance", detail: "L'échéance précède la date de facture.", fields: ["due_date"] });
  } else if (dueDate) {
    const days = Math.round((Date.parse(dueDate) - today.getTime()) / 86_400_000);
    checks.push(
      days < 0
        ? { level: "warn", label: "Échéance", detail: `Échue depuis ${-days} jour(s) : à payer en priorité.`, fields: ["due_date"] }
        : { level: "ok", label: "Échéance", detail: `Payable dans ${days} jour(s).` },
    );
  }

  // Doublons
  const supplier = str(v.supplier_name)?.toLowerCase();
  const number = str(v.invoice_number);
  // Seul le document arrivé en second est signalé (l'original reste traitable).
  const dup = others.find((o) => {
    if (o.id === doc.id || o.status === "rejete") return false;
    if (o.receivedAt > doc.receivedAt && o.status !== "archive") return false;
    if (o.sha256 === doc.sha256) return true;
    const ov = currentValues(o);
    return !!number && !!supplier && str(ov.invoice_number) === number && str(ov.supplier_name)?.toLowerCase() === supplier;
  });
  checks.push(
    dup
      ? {
          level: "error",
          label: "Doublon",
          detail: `Même facture que « ${dup.fileName} » (${dup.sha256 === doc.sha256 ? "fichier identique" : "même fournisseur et numéro"}).`,
          fields: ["invoice_number"],
        }
      : { level: "ok", label: "Doublon", detail: "Aucun doublon détecté." },
  );

  return checks;
}

export function checkSummary(checks: Check[]) {
  return {
    errors: checks.filter((c) => c.level === "error").length,
    warnings: checks.filter((c) => c.level === "warn").length,
  };
}
