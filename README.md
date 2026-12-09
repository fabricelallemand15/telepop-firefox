**Site : https://fabricelallemand15.github.io/telepop-firefox/**

# Telepop - extension Firefox

Pilotez votre navigateur depuis votre téléphone : changer d'onglet, défiler, pointer, zoomer, naviguer, plein écran...

Extension Firefox (Manifest V3), version Firefox de l'extension Chromium *Telepop*
(© Laurent Abbal, AGPL-3.0). Elle embarque sa propre télécommande : ce dépôt est autonome,
aucun service tiers ni dépôt externe n'est nécessaire.

- Code source : https://github.com/fabricelallemand15/telepop-firefox
- Télécommande : https://fabricelallemand15.github.io/telepop-firefox/telecommande/
- Archive de l'extension : https://fabricelallemand15.github.io/telepop-firefox/telepop-firefox.zip

## Fonctionnement

```
Téléphone (télécommande)  ⇄  WebRTC pair-à-pair  ⇄  Onglet hôte (extension/hidden/)
            ↘                  ⇅ messages               ⇅
      serveur de signalisation PeerJS           Script d'arrière-plan
         (0.peerjs.com)                       (onglets, zoom, injection)
```

- L'extension ouvre une connexion WebRTC dans un **onglet en arrière-plan** (voir ci-dessous).
- Le téléphone s'y connecte en scannant le QR code de la popup. Le QR contient l'identifiant du navigateur et une **clé secrète** ; sans clé, la connexion est refusée.
- Les commandes passent directement d'un appareil à l'autre (chiffrées par DTLS). Le serveur PeerJS public sert uniquement à la mise en relation.

## Ce qui change par rapport à la version Chrome

| Sujet | Chrome | Firefox |
| --- | --- | --- |
| Hôte de la connexion WebRTC | document *offscreen* (`chrome.offscreen`) | onglet en arrière-plan qui reste vivant |
| Page d'arrière-plan | service worker | event page (`background.scripts`) |
| API | `chrome.*` | `browser.*` (promesses) |
| Presse-papiers | `execCommand` dans le document offscreen | `navigator.clipboard` (permission `clipboardWrite`) |
| Permissions de site | accordées à l'installation | accordées depuis Firefox 127, révocables (bouton dans la popup) |
| Zoom minimum | 25 % | 30 % (borne de Firefox) |

### Pourquoi un onglet en arrière-plan ?

Firefox n'a pas d'API `offscreen`. Sa page d'arrière-plan MV3 est une *event page*,
suspendue après une trentaine de secondes d'inactivité : une connexion WebRTC qui y vivrait
serait coupée en permanence (et les ports `runtime.connect` ne l'empêchent pas, c'est documenté).

Les deux autres pistes ont été testées et écartées :

- une **fenêtre popup réduite** : Firefox ignore `state: "minimized"` pour les fenêtres qu'une
  extension crée (constaté sous Wayland), la fenêtre resterait donc visible en plein écran ;
- un **worker** : il disparaît avec la page qui l'a créé.

L'extension ouvre donc l'onglet `hidden/hidden.html` en arrière-plan, dans la dernière fenêtre
utilisée. Il est invisible, ne dépend d'aucun gestionnaire de fenêtres, et le script d'arrière-plan
le surveille (alarme toutes les minutes) pour le relancer s'il a été fermé ou déchargé. Cet onglet
est exclu de la liste d'onglets envoyée au téléphone et des commandes *onglet suivant/précédent*.

## Structure

```
telepop-firefox/
├── .github/workflows/build.yml   Analyse web-ext, archive, release et site Pages
├── extension/                    Extension Firefox (Manifest V3)
│   ├── manifest.json
│   ├── background/               Script d'arrière-plan : commandes, onglets, zoom, surveillance
│   ├── hidden/                   Onglet hôte qui héberge la connexion WebRTC
│   ├── popup/                    Popup : interrupteur, QR code, réglages
│   ├── content/                  Pointeur injecté dans la page à la demande
│   ├── icons/                    Icônes 16, 32, 48 et 128 px
│   └── vendor/                   PeerJS, qrcode-generator
├── telecommande/                 Page web ouverte sur le téléphone (PWA)
├── site/                         Page d'accueil publiée sur GitHub Pages
├── store/                        Textes et visuels de la fiche addons.mozilla.org
├── scripts/source-archive.sh     Archive des sources à joindre à la soumission AMO
├── BUILD.md                      Compilation pas à pas (pour les réviseurs AMO)
├── setup.sh                      Prérequis + vérification des bibliothèques + build
├── LICENSE
└── README.md
```

Bibliothèques incluses : [PeerJS](https://peerjs.com) 1.5.4 et [qrcode-generator](https://github.com/kazuhikoarai/qrcode-generator) 1.4.4 (le code distant est interdit en MV3).

La télécommande (`telecommande/`) et l'extension partagent le même format de messages :
toute modification du protocole doit être faite des deux côtés.

## Installation

### Temporaire (développement)

1. Cloner ce dépôt.
2. Ouvrir `about:debugging#/runtime/this-firefox`.
3. *Charger un module temporaire…* et choisir `extension/manifest.json`.
4. Cliquer sur l'icône Telepop, activer l'interrupteur, puis scanner le QR code avec le téléphone.

Le module temporaire disparaît au redémarrage de Firefox.

### Compilation (aucune étape de transpilation)

L'extension n'a pas de phase de compilation : les fichiers de `extension/` sont livrés tels
quels, `web-ext build` se contente de les zipper. L'outillage est épinglé dans
`package.json` / `package-lock.json`.

```sh
bash setup.sh     # vérifie Node ≥ 20, installe web-ext, contrôle les bibliothèques, construit
npm run start     # Firefox avec rechargement automatique
npm run lint      # même analyse que addons.mozilla.org
npm run source    # archive des sources à joindre à la soumission AMO
```

La procédure complète (environnement, versions, empreintes des bibliothèques tierces,
comparaison avec le paquet publié) est décrite dans [`BUILD.md`](BUILD.md).

### Depuis le site ou une release

Télécharger [telepop-firefox.zip](https://fabricelallemand15.github.io/telepop-firefox/telepop-firefox.zip)
(ou l'archive versionnée dans l'onglet *Releases*), le décompresser, puis charger
`manifest.json` depuis `about:debugging`. C'est aussi le fichier à déposer sur
[addons.mozilla.org](https://addons.mozilla.org/firefox/) pour une publication permanente
(identifiant `telepop@fabricelallemand15.github.io`, figé après la première soumission).

## Autoriser l'accès aux sites

Depuis Firefox 127, les permissions de site (`host_permissions`) sont accordées à l'installation.
Un utilisateur peut néanmoins les révoquer dans `about:addons` > Telepop > *Autorisations* ;
sans elles, impossible de faire défiler la page ou d'y placer le pointeur. La popup affiche alors
un bouton *Autoriser l'accès aux sites* (Firefox exige un clic pour redemander l'autorisation).

## Commandes disponibles

- **Défilement** : pavé tactile (avec inertie), page précédente/suivante, haut/bas de page
- **Pointeur** : curseur sur la page ; tap = clic, appui long + glisser = sélection de texte, deux doigts = défilement, bouton *Mot* pour sélectionner le mot sous le curseur, *Copier* copie la sélection dans le presse-papiers de l'ordinateur et l'affiche sur le téléphone
- **Onglets** : précédent, suivant, liste pour choisir, nouveau, fermer
- **Zoom** : +, −, 100 %
- **Navigation** : précédent, suivant, recharger, plein écran

## Limites

- Le défilement ne fonctionne pas sur les pages internes (`about:...`, `addons.mozilla.org`) : le navigateur interdit d'y injecter du script.
- L'onglet hôte « Telepop » est visible dans la barre d'onglets (en arrière-plan). C'est le prix de l'absence d'API `offscreen` dans Firefox : ne le fermez pas pendant l'utilisation.
- Certains réseaux (entreprise, 4G avec NAT symétrique) bloquent le WebRTC direct ; il faudrait alors ajouter un serveur TURN.
- Firefox pour Android n'est pas pris en charge (API `scripting` et onglets limités sur mobile).
- Pour révoquer un téléphone : popup > *Réglages* > *Révoquer les accès*.

## Publication

Le workflow [`.github/workflows/build.yml`](.github/workflows/build.yml) s'exécute à chaque push :

1. `web-ext lint` (les règles exactes d'addons.mozilla.org) ;
2. construction de l'archive de l'extension ;
3. publication du site GitHub Pages : page d'accueil, télécommande et archive.

Sur un tag `v*`, l'archive est en outre attachée à une release GitHub :

```sh
git tag v0.1.0 && git push origin v0.1.0
```

### Publier sur addons.mozilla.org

Tous les textes de la fiche (nom, résumé, description, justification des permissions et notes
pour les réviseurs) sont prêts dans [`store/amo-listing.md`](store/amo-listing.md), avec deux
visuels 1280×800 dans [`store/screenshots/`](store/screenshots). Identifiant figé :
`telepop@fabricelallemand15.github.io`.

1. **Première soumission, à la main** : l'API d'AMO ne crée pas d'add-on, il faut passer par
   https://addons.mozilla.org/developers/addon/submit/ et déposer l'archive. Choisir
   *Publié sur AMO* (canal « listed ») pour une fiche publique après revue.
   Comme `vendor/peerjs.min.js` est un fichier minifié, AMO demande aussi le **code source** :
   joindre [telepop-firefox-source.zip](https://fabricelallemand15.github.io/telepop-firefox/telepop-firefox-source.zip)
   (généré par `npm run source`), qui contient `BUILD.md` et `setup.sh`.
2. **Versions suivantes, automatiques** : créer les secrets de dépôt `AMO_API_KEY` et
   `AMO_API_SECRET` (clé générée sur https://addons.mozilla.org/developers/addon/api/key/),
   puis lancer le workflow [`.github/workflows/publish-amo.yml`](.github/workflows/publish-amo.yml)
   (manuellement ou via un tag `v*`). Il soumet la version courante en canal « listed » et
   récupère le `.xpi` signé.

Penser à incrémenter `version` dans `manifest.json` avant chaque envoi.

L'adresse de la télécommande (celle du site GitHub Pages par défaut) est modifiable dans la
popup > *Réglages* : utile pour héberger la télécommande ailleurs.

---

**Auteurs**\
© 2026 Laurent Abbal et Fabrice Lallemand

Laurent Abbal — Mastodon : @laurentabbal@mastodon.social\
ForgeEdu : laurentabbal.forge.apps.education.fr/\
LinkedIn : linkedin.com/in/laurentabbal

**Licence**\
Ce projet est partagé sous licence libre AGPL-3.0. Veuillez consulter le fichier [LICENSE](LICENSE) pour connaître les termes précis de distribution et de réutilisation.

Bibliothèques tierces sous licence MIT : PeerJS, qrcode-generator.
