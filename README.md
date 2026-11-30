# Pièces — réception, extraction IA et vérification des factures

Prototype d'un flux documentaire pour fiduciaire : un client dépose ses factures fournisseurs, **Claude** en extrait les données comptables, des **contrôles déterministes** vérifient le résultat, un·e **conseiller·ère valide** (ou corrige / rejette), puis la pièce est **archivée dans Notion**.

> L'IA propose, le code vérifie, l'humain décide.

```mermaid
flowchart LR
  A[Dépôt PDF / photo] --> B[Reçu]
  B --> C[Analyse IA<br/>Claude · sortie structurée]
  C --> D[Contrôles automatiques<br/>IBAN · QR · IDE · TVA · totaux · doublons]
  D --> E{Vérification humaine}
  E -- corrige / valide --> F[Archivage Notion<br/>+ pièce jointe + piste d'audit]
  E -- rejette --> G[Rejeté avec motif]
```

## Fonctionnalités

| Étape | Détail |
|---|---|
| Réception | Glisser-déposer multi-fichiers (PDF, PNG, JPG, WebP), empreinte SHA-256, historique horodaté |
| Extraction IA | API Anthropic, sortie JSON validée par schéma Zod (fournisseur, IDE, n°, dates, HT/TVA/TTC par taux, IBAN, référence, lignes, compte de charge proposé, **niveau de confiance par champ**, remarques) |
| Contrôles | IBAN (mod 97), **QR-IBAN + référence QR** (mod 10 récursif), référence SCOR (ISO 11649), **n° IDE suisse** (mod 11), taux de TVA en vigueur (8,1 / 3,8 / 2,6 %), HT + TVA = TTC, échéance, **doublons** (fichier identique ou même fournisseur + n°) |
| Vérification | Écran côte à côte document / formulaire, champs à faible confiance ou en erreur surlignés, contrôles **recalculés en direct** pendant la saisie, chaque correction tracée (valeur IA → valeur humaine) |
| Validation | Bloquée tant qu'un contrôle est en erreur, sauf justification écrite (consignée dans l'historique) |
| Archivage | Fiche dans une base Notion (propriétés + PDF joint via l'API d'upload + détail des contrôles et corrections). Repli local si Notion n'est pas configuré ou indisponible, avec bouton « Réessayer » |
| Pilotage | Compteurs par étape, temps moyen d'analyse, taux d'acceptation sans correction |

## Démarrage

```bash
npm install
npm run dev
```

Ouvrir http://localhost:3000 et déposer les factures du dossier `samples/`.

**Sans aucune clé**, l'application tourne en **mode démo** : les 4 factures d'exemple renvoient des extractions pré-calculées (dont une erreur de lecture d'IBAN volontaire, pour montrer le rôle du contrôle humain). L'archivage se fait alors dans `data/archive/`.

### Activer Claude

1. Créer une clé sur https://console.anthropic.com (facturation à l'usage, ~0,02 CHF par facture d'une page avec Claude Opus 5.5).
2. `.env.local` : `ANTHROPIC_API_KEY=...` (optionnel : `ANTHROPIC_MODEL`, `ANTHROPIC_EFFORT`).

### Activer Notion

1. Créer une intégration interne sur https://www.notion.so/profile/integrations et copier son jeton.
2. Dans Notion, sur la page qui accueillera la base : `•••` → Connexions → ajouter l'intégration.
3. `.env` ou `.env.local` : `NOTION_API_KEY=...` et `NOTION_PARENT_PAGE_ID=...` (les 32 caractères à la fin de l'URL de la page).
4. `npm run setup:notion` crée la base « Factures fournisseurs » et affiche `NOTION_DATABASE_ID` à ajouter.
5. Redémarrer `npm run dev`.

### Factures d'exemple

`npm run samples` régénère les PDF de `samples/` (QR-factures conformes, données fictives) :

| Fichier | Ce qu'il démontre |
|---|---|
| `01-leman-informatique-facture.pdf` | QR-IBAN + référence QR, tout est conforme → validation en un clic |
| `02-imprimerie-du-flon-facture.pdf` | Ancien taux de TVA 7,7 % → alerte |
| `03-garage-des-alpes-facture.pdf` | IBAN mal lu par l'IA → contrôle bloquant, correction humaine ; facture échue |
| `04-leman-informatique-rappel.pdf` | Rappel de la facture 01 → type « rappel » + doublon → rejet |

## Architecture

- **Next.js 16** (App Router, Cache Components, Server Actions), React 19, Tailwind CSS 4, TypeScript
- `lib/extract.ts` : appel Claude (`messages.parse` + schéma Zod, repli serveur en cas de refus, gestion `max_tokens`) ou mode démo
- `lib/validation.ts` : contrôles purs, exécutés côté serveur **et** dans le navigateur (retour instantané)
- `lib/notion.ts` : client REST Notion (réessais sur 429/5xx, upload de fichier, repli local)
- `lib/store.ts` : file de travail JSON locale avec écritures sérialisées (remplaçable par Dataverse / SharePoint / SQL)
- `app/actions.ts` : Server Actions (réception, analyse, vérification, validation, rejet)

## Pistes pour la production

- Authentification **Entra ID** (SSO Microsoft 365) et rôles ; nom de l'utilisateur·rice dans la piste d'audit
- Stockage des pièces sur **SharePoint** / données dans **Dataverse**, ou déclenchement par **Power Automate** (boîte mail, dossier OneDrive)
- Export des écritures validées vers **Abaninja** (API REST) et rapprochement avec les paiements (Open Banking)
- Traitement par lots via la Batch API d'Anthropic (−50 %) et mise en cache du prompt système
- Jeu d'évaluation (factures réelles anonymisées) pour mesurer la précision par champ avant chaque changement de modèle ou de prompt
