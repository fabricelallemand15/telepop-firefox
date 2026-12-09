/*
  Telepop - extension Firefox : onglet hôte (WebRTC)

  Auteur : Laurent Abbal (© 2026)
  Site : https://fabricelallemand15.github.io/telepop-firefox
  Code source : https://github.com/fabricelallemand15/telepop-firefox

  Licence(s) :
  - Code : AGPL-3.0
  - PeerJS : MIT
  - qrcode-generator : MIT
*/

// Onglet hôte : héberge la connexion WebRTC (PeerJS) avec le téléphone.
//
// Chrome utilise un document offscreen pour cela. Firefox n'a pas cette API et sa
// page d'arrière-plan (event page) est suspendue après une trentaine de secondes
// d'inactivité : la connexion durerait moins d'une minute. Une fenêtre popup ne
// convient pas non plus (impossible de la réduire par programme sous Wayland : elle
// resterait visible). On utilise donc un onglet en arrière-plan, ouvert et
// surveillé par le script d'arrière-plan, qui reste vivant tant que
// l'interrupteur est activé.

const connections = new Set();
let peer = null;
let config = null;
let retryDelay = 1000;

const LABELS = {
  starting: 'Démarrage…',
  ready: 'En attente du téléphone',
  connected: 'Téléphone connecté',
  reconnecting: 'Reconnexion…',
  error: 'Erreur',
};

function report(state, extra = {}) {
  const el = document.getElementById('state');
  if (el) {
    let text = LABELS[state] || state;
    if (state === 'connected' && connections.size > 1) text += ` (${connections.size})`;
    if (extra.error) text += ' - ' + extra.error;
    el.textContent = text;
  }
  browser.runtime
    .sendMessage({
      target: 'background',
      type: 'status',
      status: { state, clients: connections.size, ...extra },
    })
    .catch(() => {});
}

function send(conn, data) {
  if (conn.open) conn.send(data);
}

function broadcast(data) {
  for (const conn of connections) send(conn, data);
}

function handleConnection(conn) {
  let authorized = false;

  // Le téléphone doit s'authentifier avec la clé secrète (transmise via le QR code).
  const authTimeout = setTimeout(() => {
    if (!authorized) conn.close();
  }, 5000);

  conn.on('data', async (msg) => {
    if (!msg || typeof msg !== 'object') return;
    conn.lastSeen = Date.now();
    if (msg.type === 'ping') {
      // Seules les télécommandes récentes envoient des pings : on ne coupe que celles-là.
      conn.heartbeat = true;
      return;
    }

    if (!authorized) {
      if (msg.type === 'auth' && msg.key === config.key) {
        authorized = true;
        clearTimeout(authTimeout);
        connections.add(conn);
        report('connected');
        send(conn, { type: 'auth', ok: true });
        const res = await browser.runtime.sendMessage({
          target: 'background',
          type: 'command',
          payload: { cmd: 'getState' },
        });
        if (res?.state) send(conn, res.state);
      } else {
        send(conn, { type: 'auth', ok: false });
        setTimeout(() => conn.close(), 200);
      }
      return;
    }

    if (msg.type === 'command') {
      const res = await browser.runtime.sendMessage({
        target: 'background',
        type: 'command',
        payload: msg,
      });
      if (!res) return;
      if (!res.ok) send(conn, { type: 'error', error: res.error });
      if (res.state) broadcast(res.state);
      if (res.reply) send(conn, res.reply);
    }
  });

  const cleanup = () => {
    clearTimeout(authTimeout);
    if (connections.delete(conn)) report(connections.size ? 'connected' : 'ready');
  };
  conn.on('close', cleanup);
  conn.on('error', cleanup);
}

// Battement de cœur : un téléphone en veille disparaît sans fermer la connexion.
// Le ping permet à la télécommande de détecter une connexion morte, et on retire
// ici celles qui ne répondent plus (le compteur de la popup reste juste).
const PING_INTERVAL = 5000;
const SILENCE_LIMIT = 20000;

setInterval(() => {
  const now = Date.now();
  let dropped = false;
  for (const conn of connections) {
    if (conn.heartbeat && now - conn.lastSeen > SILENCE_LIMIT) {
      connections.delete(conn);
      conn.close();
      dropped = true;
    } else {
      send(conn, { type: 'ping' });
    }
  }
  if (dropped) report(connections.size ? 'connected' : 'ready');
}, PING_INTERVAL);

function startPeer() {
  peer = new Peer(config.peerId, { debug: 1 });

  peer.on('open', () => {
    retryDelay = 1000;
    report('ready');
  });

  peer.on('connection', handleConnection);

  peer.on('disconnected', () => {
    // Perte du serveur de signalisation : les connexions établies restent actives.
    report('reconnecting');
    setTimeout(() => !peer.destroyed && peer.reconnect(), retryDelay);
    retryDelay = Math.min(retryDelay * 2, 30000);
  });

  peer.on('error', (err) => {
    if (err.type === 'unavailable-id') {
      // L'ID est encore réservé par une ancienne session : on réessaie un peu plus tard.
      report('reconnecting', { error: 'Identifiant encore occupé, nouvel essai…' });
      peer.destroy();
      setTimeout(startPeer, 5000);
    } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) {
      report('reconnecting', { error: err.message });
    } else if (err.type !== 'peer-unavailable') {
      report('error', { error: err.message });
    }
  });
}

browser.runtime.onMessage.addListener((msg) => {
  if (msg.target !== 'hidden') return;
  if (msg.type === 'broadcast') broadcast(msg.data);
  if (msg.type === 'copy') return copyToClipboard(msg.text);
});

// Écriture dans le presse-papiers de l'ordinateur.
// La permission « clipboardWrite » autorise navigator.clipboard sans geste utilisateur
// (l'onglet hôte est en arrière-plan, sans focus). execCommand reste en secours.
async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (_) {
    /* on essaie la méthode historique */
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (_) {
    ok = false;
  }
  area.remove();
  return ok;
}

// Onglet déchargé ou fermé : on coupe proprement la connexion.
window.addEventListener('pagehide', () => {
  try {
    peer?.destroy();
  } catch (_) {
    /* déjà détruit */
  }
});

(async () => {
  report('starting');
  try {
    config = await browser.runtime.sendMessage({ target: 'background', type: 'getConfig' });
    startPeer();
  } catch (err) {
    report('error', { error: String(err?.message || err) });
  }
})();
