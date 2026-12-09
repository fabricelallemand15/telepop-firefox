# Fiche addons.mozilla.org - Telepop 0.1.0

Textes prêts à copier dans le formulaire de soumission
(https://addons.mozilla.org/developers/addon/submit/).

Visibilité : **public** (listed).
Identifiant : `telepop@fabricelallemand15.github.io` (figé).
Visuels : `store/screenshots/1-popup-telecommande.png` et `2-deux-modes.png` (1280×800).
Archive : `telepop-firefox.zip` (site GitHub Pages) ou l'archive de la release.

---

## Nom

Telepop

## Résumé (250 caractères max)

Pilotez Firefox depuis votre téléphone : défilement, pointeur, onglets, zoom, plein écran. Connexion directe entre vos appareils (WebRTC), sans compte et sans serveur intermédiaire.

## Catégories

- Principal : **Onglets**
- Secondaire : **Autres**

## Étiquettes

télécommande, smartphone, téléphone, webrtc, qr code, défilement, présentation, pilotage à distance

## Description

**Votre téléphone devient la télécommande de Firefox.**

Ouvrez la popup Telepop, activez l'interrupteur, scannez le QR code : la page de commande
s'ouvre sur le téléphone et la connexion s'établit directement entre les deux appareils,
chiffrée de bout en bout (WebRTC/DTLS). Pas de compte, pas d'appairage par serveur, pas
d'enregistrement.

**Défilement**
Pavé tactile avec inertie, page précédente et suivante, début et fin de page. Le geste à deux
doigts défile aussi pendant que le pointeur est actif.

**Pointeur**
Un curseur apparaît sur la page : toucher clique, un appui long suivi d'un glisser sélectionne
du texte (avec défilement automatique près des bords), le bouton *Mot* sélectionne le mot sous
le curseur et *Copier* envoie la sélection dans le presse-papiers de l'ordinateur et l'affiche
sur le téléphone.

**Onglets**
Onglet précédent, suivant, liste complète pour choisir, nouvel onglet, fermer.

**Zoom**
Agrandir, réduire, revenir à 100 %.

**Navigation**
Précédent, suivant, recharger, plein écran.

**Confidentialité**
Les commandes circulent en pair-à-pair entre le téléphone et le navigateur. Le serveur de
signalisation public (0.peerjs.com) sert uniquement à la mise en relation : il ne voit ni les
commandes, ni les pages consultées, ni les textes copiés. La clé d'appairage reste dans le QR
code (jamais envoyée au serveur de la page de commande, qui est dans le fragment `#` de l'URL).
Aucune donnée n'est collectée, aucun traçage, aucune publicité.

**Bon à savoir**
Firefox n'offre pas d'API de document caché : l'extension garde la connexion dans un onglet
« Telepop » ouvert en arrière-plan, invisible et sans effet sur la navigation, relancé
automatiquement s'il est fermé. Les pages internes du navigateur (`about:…`, addons.mozilla.org)
ne peuvent pas être pilotées, Firefox y interdit l'injection de scripts. Firefox pour Android
n'est pas pris en charge.

## Licence

AGPL-3.0 (le texte est dans le dépôt : `LICENSE`).

## Politique de confidentialité

Telepop ne collecte, ne conserve et ne transmet aucune donnée personnelle.

- L'identifiant de navigateur et la clé d'appairage sont générés localement et stockés dans
  `storage.local` de l'extension. La clé n'est partagée qu'avec le téléphone, via le QR code.
- Les commandes circulent en pair-à-pair (WebRTC, chiffré par DTLS). Elles ne passent par aucun
  serveur.
- Le serveur de signalisation PeerJS (0.peerjs.com) reçoit l'identifiant public de la session
  (`telepop-…`) pour mettre les deux appareils en relation, puis les données passent en direct.
  Ce service tiers ne reçoit ni les commandes, ni le contenu des pages, ni la clé.
- La page de commande est servie par GitHub Pages ; l'extension n'y envoie aucune donnée et
  n'utilise aucun outil d'analyse.
- Les textes copiés ne quittent l'ordinateur que si l'utilisateur appuie sur *Copier* : ils sont
  alors affichés sur son propre téléphone.

Contact : https://github.com/fabricelallemand15/telepop-firefox/issues

## Justification des permissions

| Permission | Usage |
| --- | --- |
| `tabs` | lire le titre, l'URL, l'index et l'état des onglets pour alimenter la liste et les commandes de navigation |
| `storage` | mémoriser la configuration (interrupteur, adresse de la télécommande, identifiant, clé) et le statut de connexion |
| `scripting` | injecter, à la demande, le script de défilement et le curseur dans l'onglet actif |
| `clipboardWrite` | copier la sélection dans le presse-papiers de l'ordinateur (bouton *Copier*) |
| `alarms` | relancer l'onglet hôte s'il a été fermé ou déchargé par le navigateur (une vérification par minute) |
| `host_permissions: <all_urls>` | le défilement et le pointeur doivent fonctionner sur n'importe quel site ; aucune page n'est lue ni modifiée sans commande du téléphone |

## Notes pour les réviseurs

**Code source et compilation** (demande d'AMO pour les fichiers minifiés)

L'archive de sources jointe, `telepop-firefox-source.zip`, contient tout le dépôt.
L'extension n'a **aucune étape de compilation, de transpilation ni de minification** : les
fichiers de `extension/` sont livrés tels quels et `web-ext build` se contente de les zipper.

- Instructions pas à pas : `BUILD.md`, section 2 (ou : `git clone`, `cd`, `bash setup.sh`).
- Script d'installation des prérequis : `setup.sh` — vérifie Node ≥ 20 et npm, installe
  l'outillage épinglé (`npm ci`, web-ext 10.9.0), télécharge les deux bibliothèques tierces
  depuis le registre npm et vérifie qu'elles sont identiques octet pour octet à celles livrées,
  puis lance `web-ext lint` et `web-ext build`.
- Système et environnement utilisés : Ubuntu 24.04 x86_64, Node.js 22.22.0, npm 10.9.2,
  web-ext 10.9.0 (épinglé dans `package-lock.json`).
- Versions et installation des programmes : `BUILD.md`, section 1 (Node.js : https://nodejs.org/
  ou `nvm install 22` ; Firefox 140+ pour exécuter l'extension).
- Comparaison avec le paquet envoyé : `BUILD.md`, section 3 (`diff -r` entre l'archive
  construite et `extension/`).
- Seul fichier minifié : `extension/vendor/peerjs.min.js`, qui est la distribution officielle
  `peerjs@1.5.4` (fichier `dist/peerjs.min.js` du paquet npm), non modifiée : SHA-256
  `ad5d8870…6fe5`, tarball `peerjs-1.5.4.tgz` SHA-256 `dfec5069…f0361`. Même vérification pour
  `qrcode-generator@1.4.4` (`18ae399f…1780`, tarball `ab6ed47d…26ed`). Les commandes exactes
  figurent dans `BUILD.md`, section 4.


- **Aucun code distant.** PeerJS 1.5.4 et qrcode-generator 1.4.4 sont inclus dans `vendor/`
  (MV3 interdit le code distant). Tout le reste est lisible dans le dépôt :
  https://github.com/fabricelallemand15/telepop-firefox
- **Pourquoi un onglet hôte ?** Firefox n'a pas l'API `offscreen` de Chrome et sa page
  d'arrière-plan MV3 est une *event page* suspendue après ~30 s d'inactivité : une connexion
  WebRTC n'y survivrait pas. Une fenêtre popup ne peut pas être réduite par programme (testé
  sous Wayland, Firefox ignore `state: "minimized"`). L'extension ouvre donc
  `hidden/hidden.html` en arrière-plan (`tabs.create({ active: false })`), l'exclut de la liste
  d'onglets envoyée au téléphone et des commandes de navigation, et le surveille avec une alarme
  d'une minute. Il ne s'ouvre que si l'utilisateur active l'interrupteur, et se ferme quand il
  le désactive.
- **Réseau.** Une WebSocket vers `0.peerjs.com` (serveur de signalisation PeerJS public) est
  ouverte pendant que l'interrupteur est actif ; elle ne transporte que la mise en relation.
  Les commandes passent par un canal de données WebRTC direct.
- **Aucune collecte de données** : `browser_specific_settings.gecko.data_collection_permissions`
  déclare `required: ["none"]`.
- **Pages non pilotables** : l'injection échoue volontairement sur `about:…`, `addons.mozilla.org`
  et les pages internes ; l'extension renvoie alors un message explicite au téléphone.
