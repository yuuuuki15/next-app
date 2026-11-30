/**
 * Crée la base Notion « Factures fournisseurs » avec les propriétés attendues par l'application.
 *
 * Prérequis :
 *  1. https://www.notion.so/profile/integrations → nouvelle intégration interne → copier le jeton
 *  2. Dans Notion, ouvrir la page parente → ••• → Connexions → ajouter l'intégration
 *  3. .env ou .env.local : NOTION_API_KEY=... et NOTION_PARENT_PAGE_ID=<id de la page (32 caractères dans l'URL)>
 *
 * Usage : npm run setup:notion  → affiche NOTION_DATABASE_ID à ajouter dans .env.local
 */
const token = process.env.NOTION_TOKEN || process.env.NOTION_API_KEY;
const parent = process.env.NOTION_PARENT_PAGE_ID;
if (!token || !parent) {
  console.error("NOTION_API_KEY (ou NOTION_TOKEN) et NOTION_PARENT_PAGE_ID doivent être définis dans .env ou .env.local");
  process.exit(1);
}

const rich = { rich_text: {} };
const res = await fetch("https://api.notion.com/v1/databases", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Notion-Version": "2022-06-28",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    parent: { type: "page_id", page_id: parent },
    title: [{ type: "text", text: { content: "Factures fournisseurs" } }],
    properties: {
      Fournisseur: { title: {} },
      "N° facture": rich,
      "Date facture": { date: {} },
      Échéance: { date: {} },
      "Montant HT": { number: { format: "number_with_commas" } },
      TVA: { number: { format: "number_with_commas" } },
      "Montant TTC": { number: { format: "number_with_commas" } },
      Devise: { select: { options: [{ name: "CHF", color: "red" }, { name: "EUR", color: "blue" }] } },
      Compte: { select: {} },
      IBAN: rich,
      Référence: rich,
      IDE: rich,
      "Statut paiement": {
        select: { options: [{ name: "À payer", color: "yellow" }, { name: "Payé", color: "green" }] },
      },
      "Corrections humaines": { number: {} },
      "Validé par": rich,
      "Validé le": { date: {} },
      Pièce: { files: {} },
    },
  }),
});

const body = (await res.json()) as { id?: string; url?: string; message?: string };
if (!res.ok) {
  console.error(`Erreur Notion (${res.status}) : ${body.message}`);
  process.exit(1);
}
console.log(`✓ Base créée : ${body.url}`);
console.log(`\nAjoutez dans .env.local :\nNOTION_DATABASE_ID=${body.id}`);
