**Site : https://telepop.codeberg.page**

# Telepop - extension Firefox

Pilotez votre navigateur depuis votre téléphone : changer d'onglet, défiler, pointer, zoomer, naviguer, plein écran...

Extension Firefox (Manifest V3) : version Firefox de l'extension Chromium [telepop/extension-chrome](https://codeberg.org/telepop/extension-chrome).
Les deux versions partagent le **même protocole** et la **même télécommande** : seule la partie
embarquée dans le navigateur change. Elles sont numérotées séparément (Firefox : `0.1.0`,
Chrome : `0.3.1`).

- Code source : https://github.com/fabricelallemand15/telepop-firefox
- Présentation et installation : https://telepop.codeberg.page
- Télécommande (ouverte par le QR code) : https://telepop.codeberg.page/telecommande/ (dépôt [telepop/telecommande](https://codeberg.org/telepop/telecommande))

## Fonctionnement

```
Téléphone (dépôt telecommande)  ⇄  WebRTC pair-à-pair  ⇄  Onglet hôte (extension/hidden/)
                 ↘                ⇅ messages                ⇅
               serveur de signalisation PeerJS        Script d'arrière-plan
                  (0.peerjs.com)                    (onglets, zoom, injection)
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
├── .github/workflows/build.yml    Analyse web-ext, archive et release GitHub
├── extension/                     Extension Firefox (Manifest V3)
│   ├── manifest.json
│   ├── background/                Script d'arrière-plan : commandes, onglets, zoom, surveillance
│   ├── hidden/                    Onglet hôte qui héberge la connexion WebRTC
│   ├── popup/                     Popup : interrupteur, QR code, réglages
│   ├── content/                   Pointeur injecté dans la page à la demande
│   ├── icons/                     Icônes 16, 32, 48 et 128 px
│   └── vendor/                    PeerJS, qrcode-generator
├── LICENSE
└── README.md
```

Bibliothèques incluses : [PeerJS](https://peerjs.com) 1.5.4 et [qrcode-generator](https://github.com/kazuhikoarai/qrcode-generator) 1.4.4 (le code distant est interdit en MV3).

## Installation

### Temporaire (développement)

1. Cloner ce dépôt.
2. Ouvrir `about:debugging#/runtime/this-firefox`.
3. *Charger un module temporaire…* et choisir `extension/manifest.json`.
4. Cliquer sur l'icône Telepop, activer l'interrupteur, puis scanner le QR code avec le téléphone.

Le module temporaire disparaît au redémarrage de Firefox.

### Avec web-ext (rechargement automatique)

```sh
npx web-ext run --source-dir extension
npx web-ext lint --source-dir extension   # même analyse que addons.mozilla.org
```

### Depuis une release GitHub

Télécharger `telepop-0.1.0.zip` dans l'onglet *Releases*, le décompresser, puis charger
`manifest.json` depuis `about:debugging`. C'est aussi le fichier à déposer sur
[addons.mozilla.org](https://addons.mozilla.org/firefox/) pour une publication permanente
(identifiant `{a3ecd445-3442-4ad5-807e-aef900fdda92}`, figé après la première soumission).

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
il lance `web-ext lint` (les règles exactes d'addons.mozilla.org) puis construit l'archive.
Sur un tag `v*`, l'archive est attachée à une release GitHub :

```sh
git tag v0.1.0 && git push origin v0.1.0
```

Publier sur addons.mozilla.org : soit déposer l'archive de la release, soit `web-ext sign`
(jeton API AMO), puis mettre à jour le numéro de version dans `manifest.json`.

L'adresse de la télécommande (`https://telepop.codeberg.page/telecommande/` par défaut) est modifiable dans la popup > *Réglages*. La télécommande et l'extension partagent le même format de messages : toute modification du protocole doit être faite dans les trois dépôts (télécommande, extension Chrome, extension Firefox).

---

**Auteur**\
© 2026 Laurent Abbal

Mastodon : @laurentabbal@mastodon.social\
ForgeEdu : laurentabbal.forge.apps.education.fr/\
LinkedIn : linkedin.com/in/laurentabbal

**Licence**\
Ce projet est partagé sous licence libre AGPL-3.0. Veuillez consulter le fichier [LICENSE](LICENSE) pour connaître les termes précis de distribution et de réutilisation.

Bibliothèques tierces sous licence MIT : PeerJS, qrcode-generator.
