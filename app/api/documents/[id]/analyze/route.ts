import type { NextRequest } from "next/server";
import { markAnalyzing, runAnalysis } from "@/lib/pipeline";
import { getDocument } from "@/lib/store";

/**
 * Lancement de l'analyse IA depuis la zone de dépôt.
 * Route HTTP plutôt que Server Action : la liste peut ainsi se rafraîchir
 * entre chaque document (les Server Actions sont traitées en file).
 *   POST ?phase=start → statut « Analyse IA »
 *   POST ?phase=run   → lecture par l'IA
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/documents/[id]/analyze">) {
  const { id } = await ctx.params;
  if (!(await getDocument(id))) return Response.json({ error: "Document introuvable" }, { status: 404 });
  if (req.nextUrl.searchParams.get("phase") === "start") await markAnalyzing(id);
  else await runAnalysis(id);
  const doc = await getDocument(id);
  return Response.json({ status: doc?.status, error: doc?.error });
}
