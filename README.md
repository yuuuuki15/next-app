# Pièces — réception, extraction IA et vérification des factures

Prototype d'un flux documentaire pour fiduciaire, réalisé en une semaine et déployé sur Microsoft Azure. Un client dépose ses factures fournisseurs, **Claude** en extrait les données comptables, des **contrôles déterministes** vérifient le résultat, un·e **conseiller·ère valide** (ou corrige / rejette), puis la pièce est **archivée dans Notion**.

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
| Connexion | Compte Microsoft (Entra ID) via l'authentification intégrée d'Azure App Service ; le nom de la personne connectée est inscrit dans l'historique |
| Réception | Glisser-déposer multi-fichiers (PDF, PNG, JPG, WebP), empreinte SHA-256, historique horodaté |
| Extraction IA | API Anthropic, sortie JSON validée par schéma Zod (fournisseur, IDE, n°, dates, HT/TVA/TTC par taux, IBAN, référence, lignes, compte de charge proposé, **niveau de confiance par champ**, remarques) |
| Contrôles | IBAN (mod 97), **QR-IBAN + référence QR** (mod 10 récursif), référence SCOR (ISO 11649), **n° IDE suisse** (mod 11), taux de TVA en vigueur (8,1 / 3,8 / 2,6 %) et calcul base × taux, HT + TVA = TTC, échéance, **doublons** (fichier identique ou même fournisseur + n°) |
| Vérification | Écran côte à côte document / formulaire, champs à faible confiance ou en erreur surlignés, contrôles **recalculés en direct** pendant la saisie, chaque correction tracée (valeur IA → valeur humaine) |
| Validation | Bloquée tant qu'un contrôle est en erreur, sauf justification écrite (consignée dans l'historique) |
| Archivage | Fiche dans une base Notion (propriétés + PDF joint via l'API d'upload + détail des contrôles et corrections). Repli local si Notion n'est pas configuré ou indisponible, avec bouton « Réessayer » |
| Pilotage | Compteurs par étape, temps moyen d'analyse, taux d'acceptation sans correction |
| Transparence | Page **Paramètres IA** (`/parametres`) : prompt exact envoyé à Claude, champs demandés, liste des contrôles, et **coût réel** des analyses (environ 2 à 4 centimes USD par facture d'une page) |

## Démarrage en local

```bash
npm install
npm run dev
```

Ouvrir http://localhost:3000 et déposer les factures du dossier `samples/`.

**Sans aucune clé**, l'application tourne en **mode démo** : les factures d'exemple renvoient des extractions pré-calculées (`samples/demo-extractions.json`), dont une erreur de lecture d'IBAN volontaire pour montrer le rôle du contrôle humain. L'archivage se fait alors dans `data/archive/`.

### Activer Claude

1. Créer une clé sur https://console.anthropic.com (facturation à l'usage).
2. `.env.local` : `ANTHROPIC_API_KEY=...` (optionnel : `ANTHROPIC_MODEL`, `ANTHROPIC_EFFORT`).

### Activer Notion

1. Créer une intégration interne sur https://www.notion.so/profile/integrations et copier son jeton.
2. Dans Notion, sur la page qui accueillera la base : `•••` → Connexions → ajouter l'intégration.
3. `.env` ou `.env.local` : `NOTION_API_KEY=...` et `NOTION_PARENT_PAGE_ID=...` (les 32 caractères à la fin de l'URL de la page).
4. `npm run setup:notion` crée la base « Factures fournisseurs » et affiche `NOTION_DATABASE_ID` à ajouter.
5. Redémarrer `npm run dev`.

### Variables d'environnement

| Variable | Rôle |
|---|---|
| `ANTHROPIC_API_KEY` | Clé API Claude ; sans elle, mode démo |
| `ANTHROPIC_MODEL`, `ANTHROPIC_EFFORT` | Modèle et effort (défaut : `claude-opus-5-5` / `medium`) |
| `NOTION_API_KEY`, `NOTION_PARENT_PAGE_ID`, `NOTION_DATABASE_ID` | Archivage Notion ; sans elles, archivage local |
| `REVIEWER_NAME` | Nom affiché dans l'historique en local |
| `AUTH_MODE=azure` | Lit l'identité transmise par l'authentification d'App Service (à n'activer que derrière elle) |
| `DATA_DIR` | Dossier des données de travail (sur Azure : `/home/data`, conservé entre les déploiements) |
| `ALLOW_DEMO_RESET` | `true` pour garder le bouton « Réinitialiser la démo » en production |

Voir `.env.example`. Sur Azure, ces valeurs sont définies dans les paramètres de l'application, jamais dans le dépôt.

## Factures d'exemple

Le dossier `samples/` contient quatre QR-factures suisses (entreprises et numéros fictifs) :

| Fichier | Ce qu'il démontre |
|---|---|
| `01-leman-informatique-facture.pdf` | QR-IBAN + référence QR, tout est conforme → validation en un clic |
| `02-imprimerie-du-flon-facture.pdf` | Ancien taux de TVA 7,7 % → alerte |
| `03-garage-des-alpes-facture.pdf` | IBAN mal lu par l'IA (mode démo) → contrôle bloquant, correction humaine ; facture échue |
| `04-leman-informatique-rappel.pdf` | Rappel de la facture 01 → type « rappel » + doublon → rejet |

`npm run samples` régénère ces PDF et `samples/demo-extractions.json`, ainsi que quatre factures supplémentaires (05 à 08 : une TVA mal calculée par le fournisseur et trois factures conformes). `npm run samples -- 05` ne régénère que les fichiers dont le nom contient « 05 ».

## Architecture

- **Next.js 16** (App Router, Cache Components, Server Actions), React 19, Tailwind CSS 4, TypeScript
- `lib/extract.ts` : appel Claude (`messages.parse` + schéma Zod, repli serveur en cas de refus, gestion `max_tokens`) ou mode démo
- `lib/validation.ts` : contrôles purs, exécutés côté serveur **et** dans le navigateur (retour instantané)
- `lib/pipeline.ts` : enchaînement des étapes (réception → analyse → contrôles)
- `lib/notion.ts` : client REST Notion (réessais sur 429/5xx, upload de fichier, repli local)
- `lib/store.ts` : file de travail JSON avec écritures sérialisées (remplaçable par Dataverse / SharePoint / SQL)
- `lib/auth.ts` : identité de la personne connectée (Entra ID sur Azure, nom local sinon)
- `lib/runtime.ts` : emplacement des données et autorisation de la réinitialisation de démo
- `lib/pricing.ts` : estimation du coût de chaque analyse à partir des tokens consommés
- `app/actions.ts` : Server Actions (réception, analyse, vérification, validation, rejet)

## Déploiement sur Azure

```mermaid
flowchart LR
  A[git push sur main] --> B[GitHub Actions<br/>lint · build · paquet]
  B --> C[Azure App Service<br/>Linux · Node.js]
  U[Utilisateur·rice] --> D[Connexion Microsoft<br/>Entra ID] --> C
```

- **Intégration continue** : chaque push sur `main` lance `.github/workflows/main_next-app-08010be1.yml` (lint, puis `scripts/azure/package.sh`), qui déploie sur App Service avec une identité fédérée (aucun mot de passe stocké dans GitHub).
- **Paquet** : `scripts/azure/package.sh` assemble le serveur autonome de Next.js (`output: "standalone"`) dans `deploy.zip`, sans `.env` ni données locales. Démarrage : `node server.js`.
- **Connexion** : authentification intégrée d'App Service avec Microsoft Entra ID ; seuls les comptes explicitement autorisés accèdent à l'application.
- **Données** : `DATA_DIR=/home/data`, le seul disque d'App Service conservé entre redémarrages et déploiements.
- **Diagnostic** : flux de journaux d'App Service.

## Pistes pour la production

- Hébergement en région **Suisse Nord** (le prototype tourne en West US 3, faute de quota disponible en Suisse sur l'abonnement d'essai) et rôles par utilisateur·rice
- Stockage des pièces sur **SharePoint** / données dans **Dataverse**, ou déclenchement par **Power Automate** (boîte mail, dossier OneDrive)
- Export des écritures validées vers **Abaninja** (API REST) et rapprochement avec les paiements (Open Banking)
- Traitement par lots via la Batch API d'Anthropic (−50 %) et mise en cache du prompt système
- Jeu d'évaluation (factures réelles anonymisées) pour mesurer la précision par champ avant chaque changement de modèle ou de prompt
