import "server-only";
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { DATA_DIR } from "./runtime";
import type { DocumentRecord, HistoryEvent } from "./schema";

/**
 * Stockage de travail (file d'attente des documents) dans un fichier JSON local.
 * Pour la démo et un pilote sur une seule instance ; au-delà : Dataverse,
 * une liste SharePoint ou une base SQL.
 */
const DB_FILE = path.join(DATA_DIR, "documents.json");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");

let queue: Promise<unknown> = Promise.resolve();

/** Sérialise les écritures pour éviter les conflits entre requêtes concurrentes. */
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

async function readAll(): Promise<DocumentRecord[]> {
  try {
    return JSON.parse(await readFile(DB_FILE, "utf8")) as DocumentRecord[];
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
}

async function writeAll(docs: DocumentRecord[]) {
  await mkdir(DATA_DIR, { recursive: true });
  const tmp = `${DB_FILE}.tmp`;
  await writeFile(tmp, JSON.stringify(docs, null, 2));
  await rename(tmp, DB_FILE);
}

export async function listDocuments(): Promise<DocumentRecord[]> {
  const docs = await readAll();
  return docs.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
}

export async function getDocument(id: string): Promise<DocumentRecord | undefined> {
  return (await readAll()).find((d) => d.id === id);
}

export function insertDocument(doc: DocumentRecord) {
  return exclusive(async () => {
    const docs = await readAll();
    docs.push(doc);
    await writeAll(docs);
    return doc;
  });
}

export function updateDocument(
  id: string,
  patch: (doc: DocumentRecord) => Partial<DocumentRecord>,
  event?: Omit<HistoryEvent, "at">,
) {
  return exclusive(async () => {
    const docs = await readAll();
    const i = docs.findIndex((d) => d.id === id);
    if (i === -1) throw new Error(`Document ${id} introuvable`);
    const now = new Date().toISOString();
    const next = { ...docs[i], ...patch(docs[i]), updatedAt: now };
    if (event) next.history = [...next.history, { at: now, ...event }];
    docs[i] = next;
    await writeAll(docs);
    return next;
  });
}

export function deleteAll() {
  return exclusive(() => writeAll([]));
}
