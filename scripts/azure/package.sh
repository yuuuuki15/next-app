#!/usr/bin/env bash
# Construit le paquet à déployer sur Azure App Service (Linux, Node.js) : deploy.zip
# Démarrage sur Azure : « node server.js » (le port est fourni par App Service via PORT).
set -euo pipefail
cd "$(dirname "$0")/../.."

npm run build

rm -rf .deploy deploy.zip
mkdir .deploy
cp -r .next/standalone/. .deploy/
# Fichiers statiques non copiés par Next.js dans le mode standalone
mkdir -p .deploy/.next
cp -r .next/static .deploy/.next/static
cp -r public .deploy/public
# Résultats pré-calculés du mode démo (lus à l'exécution, donc non détectés par le traçage)
mkdir -p .deploy/samples
cp samples/demo-extractions.json .deploy/samples/

# Jamais de secrets ni de données locales dans le paquet : sur Azure, tout passe par les App Settings.
rm -f .deploy/.env .deploy/.env.*
rm -rf .deploy/data

(cd .deploy && zip -qr ../deploy.zip .)
echo "deploy.zip prêt ($(du -h deploy.zip | cut -f1))"
