import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { aiMode, extractInvoice, MODEL } from "./extract";
import { getDocument, updateDocument, UPLOAD_DIR } from "./store";

/** Étape 2 du flux : passe le document en « Analyse IA ». */
export async function markAnalyzing(id: string) {
  await updateDocument(id, () => ({ status: "en_analyse", error: undefined }), {
    actor: "IA",
    action: "Analyse démarrée",
    detail: aiMode() === "claude" ? MODEL : "mode démo",
  });
}

/** Lit le document avec l'IA et enregistre le résultat (« À vérifier » ou « Erreur »). */
export async function runAnalysis(id: string) {
  let doc = await getDocument(id);
  if (!doc) throw new Error("Document introuvable");
  if (doc.status !== "en_analyse") {
    await markAnalyzing(id);
    doc = (await getDocument(id))!;
  }

  const started = Date.now();
  try {
    const bytes = await readFile(path.join(UPLOAD_DIR, doc.storedName));
    const result = await extractInvoice(bytes, doc.mimeType, doc.sha256, doc.fileName);
    const durationMs = Date.now() - started;
    await updateDocument(
      id,
      () => ({
        status: "a_verifier",
        extraction: result.data,
        reviewed: undefined,
        corrections: undefined,
        analysis: {
          mode: result.mode,
          model: result.model,
          durationMs,
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
        },
      }),
      { actor: "IA", action: "Données extraites", detail: `${(durationMs / 1000).toFixed(1)} s` },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await updateDocument(id, () => ({ status: "erreur", error: message }), {
      actor: "IA",
      action: "Échec de l'analyse",
      detail: message,
    });
  }
}
