"use server";

import { createHash, randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { refresh } from "next/cache";
import { currentUser } from "@/lib/auth";
import { parseFieldValue } from "@/lib/fields";
import { archiveLocally, archiveTarget, archiveToNotion } from "@/lib/notion";
import {
  EDITABLE_FIELDS,
  type Correction,
  type DocumentRecord,
  type EditableField,
} from "@/lib/schema";
import { runAnalysis } from "@/lib/pipeline";
import { DATA_DIR, demoResetAllowed } from "@/lib/runtime";
import { deleteAll, getDocument, insertDocument, listDocuments, updateDocument, UPLOAD_DIR } from "@/lib/store";
import { checkSummary, currentValues, runChecks } from "@/lib/validation";

/*
 * Identité : sur Azure, l'utilisateur·rice connecté·e via Microsoft Entra ID
 * (voir lib/auth.ts) ; en local, REVIEWER_NAME. Son nom est inscrit dans
 * l'historique et dans la fiche archivée.
 */
const reviewerName = async () => (await currentUser()).name;

const ACCEPTED = new Map([
  ["application/pdf", ".pdf"],
  ["image/png", ".png"],
  ["image/jpeg", ".jpg"],
  ["image/webp", ".webp"],
]);
const MAX_SIZE = 10 * 1024 * 1024;

export type UploadResult = { ids: string[]; errors: string[] };

export async function uploadDocuments(formData: FormData): Promise<UploadResult> {
  const files = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  const ids: string[] = [];
  const errors: string[] = [];
  await mkdir(UPLOAD_DIR, { recursive: true });

  for (const file of files) {
    const ext = ACCEPTED.get(file.type);
    if (!ext) {
      errors.push(`${file.name} : format non accepté (PDF, PNG, JPG ou WebP).`);
      continue;
    }
    if (file.size > MAX_SIZE) {
      errors.push(`${file.name} : fichier trop volumineux (max. 10 Mo).`);
      continue;
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    const id = randomUUID();
    const storedName = `${id}${ext}`;
    await writeFile(path.join(UPLOAD_DIR, storedName), bytes);
    const now = new Date().toISOString();
    await insertDocument({
      id,
      fileName: file.name,
      storedName,
      mimeType: file.type,
      size: file.size,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      status: "recu",
      receivedAt: now,
      updatedAt: now,
      history: [{ at: now, actor: "Portail client", action: "Document reçu", detail: file.name }],
    });
    ids.push(id);
  }
  refresh();
  return { ids, errors };
}

/** Relance l'analyse IA (bouton « Relancer l'analyse » de l'écran de vérification). */
export async function analyzeDocument(id: string) {
  await runAnalysis(id);
  refresh();
}

function aiValue(doc: DocumentRecord, field: EditableField) {
  return (doc.extraction?.[field] ?? null) as string | number | null;
}

/** Enregistre les corrections sans valider (recalcule les contrôles). */
export async function saveReview(id: string, formData: FormData) {
  const doc = await getDocument(id);
  if (!doc?.extraction) throw new Error("Document introuvable");
  const reviewed = Object.fromEntries(EDITABLE_FIELDS.map((f) => [f, parseFieldValue(f, formData.get(f))])) as Record<
    EditableField,
    string | number | null
  >;
  const corrections: Correction[] = EDITABLE_FIELDS.filter((f) => reviewed[f] !== aiValue(doc, f)).map((f) => ({
    field: f,
    ai: aiValue(doc, f),
    human: reviewed[f],
  }));
  const changedNow = EDITABLE_FIELDS.filter((f) => reviewed[f] !== currentValues(doc)[f]);
  const reviewer = await reviewerName();
  return updateDocument(
    id,
    () => ({ reviewed, corrections }),
    changedNow.length ? { actor: reviewer, action: "Corrections enregistrées", detail: changedNow.join(", ") } : undefined,
  );
}

export type ReviewState = { error?: string; saved?: boolean } | null;

export async function submitReview(id: string, _prev: ReviewState, formData: FormData): Promise<ReviewState> {
  const intent = formData.get("intent");
  const doc = await saveReview(id, formData);

  if (intent === "save") {
    refresh();
    return { saved: true };
  }

  const all = await listDocuments();
  const checks = runChecks(doc, all);
  const { errors } = checkSummary(checks);
  const override = String(formData.get("override") ?? "").trim();
  if (errors > 0 && !override) {
    refresh();
    return {
      error: `${errors} contrôle(s) bloquant(s). Corrigez les champs signalés ou indiquez une justification pour valider quand même.`,
    };
  }

  await updateDocument(id, () => ({ status: "valide" }), {
    actor: await reviewerName(),
    action: "Validé",
    detail: override ? `Malgré ${errors} alerte(s) : ${override}` : `${doc.corrections?.length ?? 0} correction(s)`,
  });
  await archive(id);
  refresh();
  return null;
}

async function archive(id: string) {
  const doc = await getDocument(id);
  if (!doc) return;
  const checks = runChecks(doc, await listDocuments());
  const target = archiveTarget();
  const reviewer = await reviewerName();
  try {
    const res =
      target === "notion" ? await archiveToNotion(doc, reviewer, checks) : await archiveLocally(doc, reviewer, checks);
    await updateDocument(
      id,
      () => ({ status: "archive", error: undefined, archive: { target, url: res.url, at: new Date().toISOString() } }),
      {
        actor: "Système",
        action: target === "notion" ? "Archivé dans Notion" : "Archivé localement",
        detail: target === "notion" && !res.attached ? "pièce jointe non envoyée" : undefined,
      },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await updateDocument(id, () => ({ error: `Archivage échoué : ${message}` }), {
      actor: "Système",
      action: "Échec de l'archivage",
      detail: message,
    });
  }
}

export async function retryArchive(id: string) {
  await archive(id);
  refresh();
}

export async function rejectDocument(id: string, formData: FormData) {
  const reason = String(formData.get("reason") ?? "").trim() || "Sans motif";
  await updateDocument(id, () => ({ status: "rejete", rejectReason: reason }), {
    actor: await reviewerName(),
    action: "Rejeté",
    detail: reason,
  });
  refresh();
}

export async function resetDemo() {
  if (!demoResetAllowed()) throw new Error("Réinitialisation désactivée sur cet environnement.");
  await deleteAll();
  await rm(UPLOAD_DIR, { recursive: true, force: true });
  await rm(path.join(DATA_DIR, "archive"), { recursive: true, force: true });
  refresh();
}
