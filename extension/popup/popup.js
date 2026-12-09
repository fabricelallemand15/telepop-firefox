/*
  Telepop - extension Firefox : popup

  Auteur : Laurent Abbal (© 2026)
  Site : https://fabricelallemand15.github.io/telepop-firefox
  Code source : https://github.com/fabricelallemand15/telepop-firefox

  Licence(s) :
  - Code : AGPL-3.0
  - PeerJS : MIT
  - qrcode-generator : MIT
*/

const $ = (id) => document.getElementById(id);

const LABELS = {
  off: 'Désactivée',
  starting: 'Démarrage…',
  ready: 'En attente du téléphone',
  connected: 'Téléphone connecté',
  reconnecting: 'Reconnexion…',
  error: 'Erreur',
};

function pairingUrl(cfg) {
  const url = new URL(cfg.remoteUrl);
  // Les identifiants passent dans le fragment (#) : il n'est jamais envoyé au serveur web.
  url.hash = new URLSearchParams({ id: cfg.peerId, k: cfg.key }).toString();
  return url.toString();
}

function renderQr(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  // margin: 4 = zone de silence normalisée (2 modules suffisent à OpenCV, pas à un
  // appareil photo qui vise de travers).
  const svg = qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
  // Analyse explicite plutôt qu'un innerHTML : le linter AMO le vérifie.
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  $('qr').replaceChildren(document.importNode(doc.documentElement, true));
}

function renderStatus(status = { state: 'off' }) {
  const el = $('status');
  let text = LABELS[status.state] || status.state;
  if (status.state === 'connected' && status.clients > 1) text += ` (${status.clients})`;
  if (status.error) text += ' - ' + status.error;
  el.textContent = text;
  el.className = 'status ' + status.state;
}

// En manifeste V3, Firefox traite les permissions de site comme optionnelles :
// elles ne sont accordées qu'après validation par l'utilisateur.
async function hasHostPermission() {
  try {
    return await browser.permissions.contains({ origins: ['<all_urls>'] });
  } catch (_) {
    return true;
  }
}

async function render() {
  const cfg = await browser.storage.local.get(['peerId', 'key', 'enabled', 'remoteUrl']);
  const { status } = await browser.storage.session.get('status').catch(() => ({}));
  $('enabled').checked = !!cfg.enabled;
  $('remoteUrl').value = cfg.remoteUrl || '';
  $('pairing').hidden = !cfg.enabled || !cfg.peerId;
  $('permissions').hidden = await hasHostPermission();
  if (cfg.enabled && cfg.peerId) {
    const url = pairingUrl(cfg);
    $('link').value = url;
    renderQr(url);
  }
  renderStatus(cfg.enabled ? status : { state: 'off' });
}

$('enabled').addEventListener('change', (e) => {
  browser.storage.local.set({ enabled: e.target.checked });
});

$('grant').addEventListener('click', async () => {
  // Doit être appelé depuis un clic : Firefox exige un geste utilisateur.
  try {
    await browser.permissions.request({ origins: ['<all_urls>'] });
  } catch (_) {
    /* refusé : on laisse la section visible */
  }
  render();
});

$('copy').addEventListener('click', async () => {
  await navigator.clipboard.writeText($('link').value);
  $('copy').textContent = 'Copié !';
  setTimeout(() => ($('copy').textContent = 'Copier'), 1500);
});

$('saveUrl').addEventListener('click', async () => {
  try {
    const url = new URL($('remoteUrl').value.trim());
    await browser.storage.local.set({ remoteUrl: url.toString() });
  } catch {
    alert('Adresse invalide');
  }
});

$('regen').addEventListener('click', async () => {
  if (!confirm('Les téléphones déjà appairés devront rescanner le QR code. Continuer ?')) return;
  const alphabet = 'abcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  await browser.storage.local.set({
    key: Array.from(bytes, (b) => alphabet[b % alphabet.length]).join(''),
  });
});

browser.storage.onChanged.addListener(render);

// Le script d'arrière-plan initialise la configuration au premier lancement.
browser.runtime.sendMessage({ target: 'background', type: 'getConfig' }).then(render, render);
