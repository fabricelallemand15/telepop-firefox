#!/usr/bin/env bash
#
#  Telepop - extension Firefox : préparation de l'environnement et construction
#
#  Auteur : Laurent Abbal et Fabrice Lallemand (© 2026)
#  Site : https://fabricelallemand15.github.io/telepop-firefox/
#  Code source : https://github.com/fabricelallemand15/telepop-firefox
#
#  Licence(s) :
#  - Code : AGPL-3.0
#
#  Ce script exécute toutes les étapes techniques préalables à la construction :
#    1. vérification de Node.js et npm (versions minimales) ;
#    2. installation des outils de construction (web-ext, version épinglée) ;
#    3. téléchargement des bibliothèques tierces officielles et vérification
#       qu'elles sont identiques, octet pour octet, à celles livrées ;
#    4. analyse du code (web-ext lint) et construction de l'archive (web-ext build).
#
#  Usage : bash setup.sh            (tout)
#          bash setup.sh --no-build (préparation seule)
#
set -euo pipefail

cd "$(dirname "$0")"

NODE_MIN_MAJOR=20
PEERJS_VERSION=1.5.4
PEERJS_TGZ_SHA256=dfec50694d5097c404e122d9d20171c28573cd060edd637d0fd16375f83f0361
PEERJS_FILE_SHA256=ad5d8870d1e389914f9cba8d35be313c4327c69ee0a221e482e9bf7621136fe5
QRCODE_VERSION=1.4.4
QRCODE_TGZ_SHA256=ab6ed47d378877441deae95972e07b2716c26545a735a23aa6b9d442b33026ed
QRCODE_FILE_SHA256=18ae399f81182bc9de916e9c77b195df20cc58d6f2d55a62b085a299f1bf1780

say() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
die() { printf '\033[31mErreur : %s\033[0m\n' "$*" >&2; exit 1; }

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
  else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

say "1/4  Environnement"
command -v node >/dev/null 2>&1 || die "Node.js est absent. Installez Node.js ${NODE_MIN_MAJOR} ou plus récent : https://nodejs.org/fr/download (ou 'nvm install 22')."
command -v npm >/dev/null 2>&1 || die "npm est absent. Il est fourni avec Node.js : https://nodejs.org/"
node_major="$(node -p 'process.versions.node.split(".")[0]')"
[ "$node_major" -ge "$NODE_MIN_MAJOR" ] || die "Node.js ${node_major} détecté, ${NODE_MIN_MAJOR} ou plus est requis."
printf 'Node.js %s / npm %s\n' "$(node -v)" "$(npm -v)"

say "2/4  Outils de construction (web-ext, version épinglée dans package-lock.json)"
npm ci --no-audit --no-fund

say "3/4  Bibliothèques tierces : vérification octet pour octet"
workdir="$(mktemp -d)"
trap 'rm -rf "$workdir"' EXIT

verify_lib() {
  local name="$1" version="$2" tgz="$3" tgz_sha="$4" inner="$5" shipped="$6" file_sha="$7"
  curl -fsSL -o "$workdir/$tgz" "https://registry.npmjs.org/$name/-/$tgz"
  local got
  got="$(sha256_of "$workdir/$tgz")"
  [ "$got" = "$tgz_sha" ] || die "$tgz : empreinte inattendue ($got)"
  mkdir -p "$workdir/$name"
  tar -xzf "$workdir/$tgz" -C "$workdir/$name"
  diff -q "$workdir/$name/package/$inner" "$shipped" >/dev/null \
    || die "$shipped diffère de $name@$version ($inner)"
  [ "$(sha256_of "$shipped")" = "$file_sha" ] || die "$shipped : empreinte inattendue"
  printf '  %-24s %s  identique à %s@%s\n' "$(basename "$shipped")" "${file_sha:0:16}…" "$name" "$version"
}

verify_lib peerjs "$PEERJS_VERSION" "peerjs-$PEERJS_VERSION.tgz" "$PEERJS_TGZ_SHA256" \
  "dist/peerjs.min.js" "extension/vendor/peerjs.min.js" "$PEERJS_FILE_SHA256"
verify_lib qrcode-generator "$QRCODE_VERSION" "qrcode-generator-$QRCODE_VERSION.tgz" "$QRCODE_TGZ_SHA256" \
  "qrcode.js" "extension/vendor/qrcode.js" "$QRCODE_FILE_SHA256"
echo "  Les deux bibliothèques sont les versions officielles, non modifiées."

[ "${1:-}" = "--no-build" ] && { say "Terminé (préparation seule)"; exit 0; }

say "4/4  Analyse et construction"
npx web-ext lint --source-dir extension
npx web-ext build --source-dir extension --artifacts-dir artifacts --overwrite-dest

say "Résultat"
ls -1 artifacts/*.zip
cat <<'EOF'

L'archive produite contient exactement les fichiers du dossier extension/.
Pour vérifier qu'elle correspond au paquet envoyé à addons.mozilla.org :

  rm -rf /tmp/xpi && mkdir -p /tmp/xpi && unzip -q artifacts/*.zip -d /tmp/xpi
  diff -r /tmp/xpi extension && echo "contenus identiques"

Pour charger l'extension dans Firefox : ouvrir about:debugging#/runtime/this-firefox,
« Charger un module temporaire… », choisir extension/manifest.json.
EOF
