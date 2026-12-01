import "server-only";
import { headers } from "next/headers";

export type CurrentUser = { name: string; email?: string; source: "entra" | "local" };

/**
 * AUTH_MODE=azure : l'application tourne derrière l'authentification intégrée
 * d'Azure App Service (« Easy Auth ») configurée avec Microsoft Entra ID.
 * App Service vérifie la connexion avant que la requête n'atteigne Next.js et
 * transmet l'identité dans les en-têtes X-MS-CLIENT-PRINCIPAL*, en écrasant
 * ceux qu'un client enverrait lui-même. Ces en-têtes ne sont donc lus que dans
 * ce mode ; sans lui, n'importe qui pourrait les falsifier.
 */
export function azureAuthEnabled() {
  return process.env.AUTH_MODE === "azure";
}

/** Déconnexion Easy Auth, puis retour à l'accueil (qui redemande la connexion). */
export const LOGOUT_URL = "/.auth/logout?post_logout_redirect_uri=/";

type Principal = { claims?: { typ: string; val: string }[] };

export async function currentUser(): Promise<CurrentUser> {
  if (!azureAuthEnabled()) {
    return { name: process.env.REVIEWER_NAME || "Conseiller·ère", source: "local" };
  }
  const h = await headers();
  const email = h.get("x-ms-client-principal-name") ?? undefined;
  let name: string | undefined;
  const raw = h.get("x-ms-client-principal");
  if (raw) {
    try {
      const principal = JSON.parse(Buffer.from(raw, "base64").toString("utf8")) as Principal;
      name = principal.claims?.find((c) => c.typ === "name")?.val;
    } catch {
      // En-tête illisible : on se rabat sur l'adresse e-mail.
    }
  }
  if (!name && !email) {
    // Fermé par défaut : en mode Azure, une requête sans identité est refusée.
    throw new Error("Utilisateur non authentifié.");
  }
  return { name: name ?? email!, email, source: "entra" };
}
