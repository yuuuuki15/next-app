/**
 * Extrait du plan comptable suisse pour PME (Sterchi / Käfer), comptes de charges
 * les plus fréquents sur des factures fournisseurs.
 */
export const ACCOUNTS = {
  "4000": "Achats de marchandises",
  "4400": "Prestations de tiers",
  "6000": "Loyers et charges locatives",
  "6100": "Entretien et réparations",
  "6200": "Frais de véhicules",
  "6300": "Assurances choses",
  "6400": "Énergie et évacuation",
  "6500": "Frais d'administration",
  "6510": "Téléphone, internet, poste",
  "6530": "Honoraires (fiduciaire, avocat, conseil)",
  "6570": "Informatique et logiciels",
  "6600": "Publicité et marketing",
  "6700": "Autres charges d'exploitation",
  "5800": "Autres charges de personnel (formation, frais)",
  "1500": "Machines et appareils (immobilisation)",
} as const;

export type AccountCode = keyof typeof ACCOUNTS;
export const ACCOUNT_CODES = Object.keys(ACCOUNTS) as [AccountCode, ...AccountCode[]];

export function accountLabel(code: string | null | undefined): string {
  if (!code) return "—";
  const label = ACCOUNTS[code as AccountCode];
  return label ? `${code} · ${label}` : code;
}
