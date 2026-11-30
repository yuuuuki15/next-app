import { readFile } from "node:fs/promises";
import path from "node:path";
import type { NextRequest } from "next/server";
import { getDocument, UPLOAD_DIR } from "@/lib/store";

export async function GET(_req: NextRequest, ctx: RouteContext<"/api/documents/[id]/file">) {
  const { id } = await ctx.params;
  const doc = await getDocument(id);
  if (!doc) return new Response("Introuvable", { status: 404 });
  const bytes = await readFile(path.join(UPLOAD_DIR, doc.storedName));
  return new Response(bytes, {
    headers: {
      "Content-Type": doc.mimeType,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
