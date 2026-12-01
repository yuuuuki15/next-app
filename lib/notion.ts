import "server-only";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { accountLabel } from "./accounts";
import { DATA_DIR } from "./runtime";
import type { DocumentRecord } from "./schema";
import { UPLOAD_DIR } from "./store";
import { currentValues, type Check } from "./validation";

const NOTION_VERSION = "2022-06-28";
const API = "https://api.notion.com/v1";

const notionToken = () => process.env.NOTION_TOKEN || process.env.NOTION_API_KEY;

export function archiveTarget(): "notion" | "local" {
  return notionToken() && process.env.NOTION_DATABASE_ID ? "notion" : "local";
}

export class NotionError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function notion<T>(endpoint: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${notionToken()}`,
    "Notion-Version": NOTION_VERSION,
  };
  let body = init.body;
  if (init.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.json);
  }

  // Notion limite à ~3 requêtes/s : on réessaie sur 429 et erreurs 5xx.
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}${endpoint}`, { ...init, headers, body });
    if (res.ok) return (await res.json()) as T;
    const retryable = res.status === 429 || res.status >= 500;
    if (retryable && attempt < 3) {
      const wait = Number(res.headers.get("retry-after")) || 2 ** attempt;
      await new Promise((r) => setTimeout(r, wait * 1000));
      continue;
    }
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new NotionError(res.status, err.message ?? res.statusText);
  }
}

const text = (s: string | number | null | undefined) =>
  s === null || s === undefined || s === "" ? [] : [{ type: "text", text: { content: String(s).slice(0, 2000) } }];
const date = (s: unknown) => (typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) ? { start: s } : null);
const number = (n: unknown) => (typeof n === "number" ? n : null);
const paragraph = (s: string) => ({ object: "block", type: "paragraph", paragraph: { rich_text: text(s) } });
const bullet = (s: string) => ({
  object: "block",
  type: "bulleted_list_item",
  bulleted_list_item: { rich_text: text(s) },
});
const heading = (s: string) => ({ object: "block", type: "heading_3", heading_3: { rich_text: text(s) } });

/** Envoie le PDF via l'API d'upload de fichiers Notion (envoi en une partie, < 20 Mo). */
async function uploadFile(doc: DocumentRecord): Promise<string | null> {
  try {
    const upload = await notion<{ id: string }>("/file_uploads", {
      method: "POST",
      json: { filename: doc.fileName, content_type: doc.mimeType },
    });
    const form = new FormData();
    const bytes = await readFile(path.join(UPLOAD_DIR, doc.storedName));
    form.append("file", new Blob([bytes], { type: doc.mimeType }), doc.fileName);
    await notion(`/file_uploads/${upload.id}/send`, { method: "POST", body: form });
    return upload.id;
  } catch {
    return null; // l'archivage continue sans pièce jointe
  }
}

export async function archiveToNotion(doc: DocumentRecord, reviewer: string, checks: Check[]) {
  const v = currentValues(doc);
  const fileUploadId = await uploadFile(doc);

  const properties: Record<string, unknown> = {
    Fournisseur: { title: text(v.supplier_name ?? doc.fileName) },
    "N° facture": { rich_text: text(v.invoice_number) },
    "Date facture": { date: date(v.invoice_date) },
    Échéance: { date: date(v.due_date) },
    "Montant HT": { number: number(v.total_excl_vat) },
    TVA: { number: number(v.total_vat) },
    "Montant TTC": { number: number(v.total_incl_vat) },
    Devise: v.currency ? { select: { name: String(v.currency).toUpperCase() } } : { select: null },
    Compte: v.suggested_account ? { select: { name: accountLabel(String(v.suggested_account)) } } : { select: null },
    IBAN: { rich_text: text(v.iban) },
    Référence: { rich_text: text(v.payment_reference) },
    IDE: { rich_text: text(v.supplier_uid) },
    "Statut paiement": { select: { name: "À payer" } },
    "Corrections humaines": { number: doc.corrections?.length ?? 0 },
    "Validé par": { rich_text: text(reviewer) },
    "Validé le": { date: { start: new Date().toISOString() } },
  };
  if (fileUploadId) {
    properties["Pièce"] = { files: [{ type: "file_upload", file_upload: { id: fileUploadId }, name: doc.fileName }] };
  }

  const children = [
    heading("Contrôles automatiques"),
    ...checks.map((c) => bullet(`${c.level === "ok" ? "✅" : c.level === "warn" ? "⚠️" : "❌"} ${c.label} — ${c.detail}`)),
    heading("Corrections apportées à l'extraction IA"),
    ...(doc.corrections?.length
      ? doc.corrections.map((c) => bullet(`${c.field} : « ${c.ai ?? "vide"} » → « ${c.human ?? "vide"} »`))
      : [paragraph("Aucune correction : extraction IA acceptée telle quelle.")]),
    heading("Remarques de l'IA"),
    ...(doc.extraction?.notes.length ? doc.extraction.notes.map(bullet) : [paragraph("—")]),
    paragraph(
      `Analyse : ${doc.analysis?.mode === "claude" ? `Claude (${doc.analysis.model})` : "mode démo"} · Fichier : ${doc.fileName} · SHA-256 : ${doc.sha256}`,
    ),
  ];

  const page = await notion<{ id: string; url: string }>("/pages", {
    method: "POST",
    json: { parent: { database_id: process.env.NOTION_DATABASE_ID }, properties, children },
  });
  return { url: page.url, attached: !!fileUploadId };
}

/** Repli sans Notion : archive JSON + copie du fichier dans data/archive/. */
export async function archiveLocally(doc: DocumentRecord, reviewer: string, checks: Check[]) {
  const dir = path.join(DATA_DIR, "archive");
  await mkdir(dir, { recursive: true });
  await copyFile(path.join(UPLOAD_DIR, doc.storedName), path.join(dir, doc.storedName));
  await writeFile(
    path.join(dir, `${doc.id}.json`),
    JSON.stringify({ values: currentValues(doc), reviewer, checks, corrections: doc.corrections, doc }, null, 2),
  );
  return { url: undefined, attached: true };
}

export { notion as notionRequest };
