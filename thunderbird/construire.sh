#!/bin/sh
# Construit le paquet du module : copie les règles communes (../regles.js) puis crée ../suivi-apprentissage-thunderbird.xpi
set -e
cd "$(dirname "$0")"
cp ../regles.js regles.js
rm -f ../suivi-apprentissage-thunderbird.xpi
zip -q -X -r ../suivi-apprentissage-thunderbird.xpi manifest.json background.js popup.html popup.js regles.js analyse.js grist.js reosup.js options.html options.js commun.css icone.svg
echo "Paquet créé : suivi-apprentissage-thunderbird.xpi"
