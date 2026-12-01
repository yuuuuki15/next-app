import "server-only";
import path from "node:path";

/**
 * Dossier des données de travail (documents.json, uploads, archive locale).
 * En local : ./data. Sur Azure App Service : DATA_DIR=/home/data, car /home est
 * le seul disque conservé entre les redémarrages et les déploiements.
 */
export const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");

/**
 * Le bouton « Réinitialiser la démo » efface toutes les données : autorisé en
 * développement, et en production seulement si ALLOW_DEMO_RESET=true.
 */
export function demoResetAllowed() {
  return process.env.NODE_ENV !== "production" || process.env.ALLOW_DEMO_RESET === "true";
}
