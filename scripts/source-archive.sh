#!/usr/bin/env bash
#
#  Telepop - extension Firefox : archive des sources pour addons.mozilla.org
#
#  Auteur : Laurent Abbal et Fabrice Lallemand (© 2026)
#  Site : https://fabricelallemand15.github.io/telepop-firefox/
#  Code source : https://github.com/fabricelallemand15/telepop-firefox
#
#  Licence(s) :
#  - Code : AGPL-3.0
#
#  Produit l'archive à déposer dans le champ « code source » d'AMO : tout le dépôt
#  (hors .git, node_modules et artefacts), avec BUILD.md et setup.sh à la racine.
#
set -euo pipefail

cd "$(dirname "$0")/.."

version="$(node -p 'require("./extension/manifest.json").version')"
out="${1:-artifacts/telepop-firefox-$version-source.zip}"

mkdir -p "$(dirname "$out")"
rm -f "$out"

# git archive embarque exactement le contenu versionné : ni .git, ni node_modules,
# ni artefacts (ils sont ignorés).
if git rev-parse --git-dir >/dev/null 2>&1; then
  git archive --format=zip --prefix="telepop-firefox-$version/" -o "$out" HEAD
else
  echo "Dépôt git introuvable : impossible de produire une archive propre." >&2
  exit 1
fi

ls -lh "$out"
echo "Archive des sources prête : $out"
