# Building Telepop (source submission notes)

This repository contains the complete source code of the Telepop Firefox add-on
(`telepop@fabricelallemand15.github.io`). **There is no build, transpilation, concatenation,
minification or code generation step**: the files in `extension/` are shipped verbatim, and
`web-ext build` only zips them.

- Add-on id: `telepop@fabricelallemand15.github.io`
- Version: `0.1.0`
- Licence: AGPL-3.0 (`LICENSE`)

## 1. Required environment

| Component | Version used to build | Notes |
| --- | --- | --- |
| Operating system | Ubuntu 24.04 (x86_64) | any Linux, macOS or Windows with Node.js works; nothing is platform specific |
| Node.js | 22.22.0 | 20 or newer required (`package.json` → `engines.node`) — install from https://nodejs.org/ or `nvm install 22` |
| npm | 10.9.2 | bundled with Node.js; nothing else to install |
| web-ext | 10.9.0 | pinned in `package.json` / `package-lock.json`, installed by `npm ci` |
| Firefox | 140 or newer | only needed to load and run the add-on (`manifest.json` → `strict_min_version`) |

Install Node.js (Debian/Ubuntu example, or use the official installer):

```sh
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
```

## 2. Build, step by step

```sh
git clone https://github.com/fabricelallemand15/telepop-firefox.git
cd telepop-firefox
bash setup.sh
```

`setup.sh` performs every prerequisite and then the build:

1. checks Node.js ≥ 20 and npm;
2. installs the pinned build tooling (`npm ci` → `web-ext@10.9.0`);
3. downloads the two third-party libraries from the npm registry and verifies, byte for byte,
   that they are identical to the files shipped in `extension/vendor/` (see §4);
4. runs `web-ext lint` and `web-ext build`.

The result is `artifacts/telepop-0.1.0.zip`, the exact archive submitted to AMO
(also published as `telepop-firefox.zip` on the project site).

Manual equivalent, if you prefer not to run the script:

```sh
npm ci
npx web-ext lint  --source-dir extension
npx web-ext build --source-dir extension --artifacts-dir artifacts
```

## 3. Comparing the build with the submitted package

`web-ext build` only stores the files, so the archive contents can be compared directly:

```sh
rm -rf /tmp/xpi && mkdir -p /tmp/xpi
unzip -q artifacts/telepop-0.1.0.zip -d /tmp/xpi
diff -r /tmp/xpi extension && echo "identical contents"
```

To run the add-on: open `about:debugging#/runtime/this-firefox`, click *Load Temporary Add-on…*
and pick `extension/manifest.json`.

## 4. Third-party libraries (the only bundled code)

Both libraries are unmodified upstream releases. Their presence in the package is required by
Manifest V3 (remote code is not allowed).

| File in `extension/vendor/` | Package | Upstream file | SHA-256 of the shipped file |
| --- | --- | --- | --- |
| `peerjs.min.js` | `peerjs@1.5.4` | `dist/peerjs.min.js` | `ad5d8870d1e389914f9cba8d35be313c4327c69ee0a221e482e9bf7621136fe5` |
| `qrcode.js` | `qrcode-generator@1.4.4` | `qrcode.js` | `18ae399f81182bc9de916e9c77b195df20cc58d6f2d55a62b085a299f1bf1780` |

Tarballs and their SHA-256 checksums:

| Tarball | URL | SHA-256 |
| --- | --- | --- |
| `peerjs-1.5.4.tgz` | https://registry.npmjs.org/peerjs/-/peerjs-1.5.4.tgz | `dfec50694d5097c404e122d9d20171c28573cd060edd637d0fd16375f83f0361` |
| `qrcode-generator-1.4.4.tgz` | https://registry.npmjs.org/qrcode-generator/-/qrcode-generator-1.4.4.tgz | `ab6ed47d378877441deae95972e07b2716c26545a735a23aa6b9d442b33026ed` |

Verify them yourself (this is what step 3 of `setup.sh` automates):

```sh
curl -fsSLO https://registry.npmjs.org/peerjs/-/peerjs-1.5.4.tgz
curl -fsSLO https://registry.npmjs.org/qrcode-generator/-/qrcode-generator-1.4.4.tgz
sha256sum peerjs-1.5.4.tgz qrcode-generator-1.4.4.tgz
mkdir -p p q
tar -xzf peerjs-1.5.4.tgz -C p
tar -xzf qrcode-generator-1.4.4.tgz -C q
diff -q p/package/dist/peerjs.min.js extension/vendor/peerjs.min.js
diff -q q/package/qrcode.js            extension/vendor/qrcode.js
```

`peerjs.min.js` is a minified **third-party release** (we do not build it ourselves); the
unminified source is available in the same tarball (`peerjs.js`, `bundler.mjs` + `.map` files).
`qrcode.js` is the unminified upstream file.

## 5. Source archive

`telepop-firefox-0.1.0-source.zip` is produced from the git tag by `scripts/source-archive.sh`
(it is the repository content without `.git`, `node_modules` or build output). Regenerate it:

```sh
npm run source        # → artifacts/telepop-firefox-0.1.0-source.zip
```

Nothing in the archive is generated: every file is either hand-written source, the (unmodified)
`telecommande/` PWA, the site page, or the two third-party libraries listed above.

## 6. What the add-on does (short guide for reviewers)

- `extension/background/background.js` — event page: executes the phone commands
  (tabs, scroll, zoom, navigation, clipboard), keeps the host tab alive (1-minute `alarms`
  watchdog), and listens for messages.
- `extension/hidden/hidden.js` — **host tab**: hosts the WebRTC (PeerJS) connection to the phone.
  Firefox has no `offscreen` API and MV3 background pages are suspended after ~30 s of
  inactivity, so the connection lives in a background tab opened with
  `tabs.create({ active: false })`. It is excluded from the tab list sent to the phone and can
  never receive commands.
- `extension/content/pointer.js` — injected on demand in the active tab: draws the cursor in a
  closed shadow root and performs clicks / text selection at the pointer position.
- `extension/popup/popup.js` — switch, QR code (peer id + secret key in the URL fragment),
  settings.
- `telecommande/` — the phone web page (same repository, published on GitHub Pages). It is not
  part of the add-on archive.

Network: while the switch is on, the host tab keeps a WebSocket to `0.peerjs.com` (public PeerJS
signaling server) to let the phone find it. Commands then travel peer-to-peer over a WebRTC data
channel (DTLS). No user data is collected (`data_collection_permissions: required: ["none"]`).
