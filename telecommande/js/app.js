/*
  Telepop - télécommande (page web pour le téléphone)

  Auteur : Laurent Abbal (© 2026)
  Site : https://fabricelallemand15.github.io/telepop-firefox/telecommande/
  Code source : https://github.com/fabricelallemand15/telepop-firefox

  Licence(s) :
  - Code : AGPL-3.0
  - PeerJS : MIT
*/

// Télécommande Telepop (page web pour le téléphone).

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = 'telepop-pairing';

// ---------- Appairage ----------

function readPairing() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (params.get('id') && params.get('k')) {
    const pairing = { id: params.get('id'), key: params.get('k') };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(pairing));
    } catch {}
    // On retire les identifiants de la barre d'adresse.
    history.replaceState(null, '', location.pathname + location.search);
    return pairing;
  }
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

const pairing = readPairing();

// ---------- Connexion ----------

let peer = null;
let conn = null;
let connected = false;
let denied = false;
let reconnectTimer = null;
let openTimer = null;
let lastSeen = 0; // dernier message reçu de l'extension
let heartbeat = false; // l'extension envoie des pings (versions récentes)
let hiddenAt = 0;

const PING_INTERVAL = 5000;
const SILENCE_LIMIT = 15000; // sans nouvelles de l'extension : connexion morte
const OPEN_TIMEOUT = 10000; // délai maximal pour établir la connexion
const HIDDEN_LIMIT = 5000; // au-delà, la connexion ne survit pas à la veille

function setStatus(state, text) {
  $('dot').className = 'dot ' + state;
  if (text !== undefined) $('tabTitle').textContent = text;
  document.querySelectorAll('button[data-cmd]').forEach((b) => (b.disabled = state !== 'connected'));
}

function showMessage(text) {
  const el = $('message');
  el.hidden = !text;
  el.textContent = text || '';
}

function scheduleReconnect(delay = 2000) {
  clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(connect, delay);
}

// Repart de zéro : après une veille, la connexion et le lien avec le serveur
// de signalisation sont souvent morts sans qu'aucun événement ne l'ait signalé.
function restart(delay = 0) {
  clearTimeout(openTimer);
  connected = false;
  const oldConn = conn;
  const oldPeer = peer;
  conn = null;
  peer = null;
  // Les gestionnaires des anciens objets ignorent leurs événements (voir les gardes).
  try {
    oldConn?.close();
  } catch {}
  try {
    oldPeer?.destroy();
  } catch {}
  if (delay) {
    setStatus('connecting', 'Connexion…');
    scheduleReconnect(delay);
  } else {
    connect();
  }
}

function connect() {
  clearTimeout(reconnectTimer);
  if (!pairing || denied) return;
  if (conn?.open && connected) return;
  setStatus('connecting', 'Connexion…');

  if (!peer || peer.destroyed) {
    const p = (peer = new Peer({ debug: 1 }));
    p.on('open', () => p === peer && openConnection());
    p.on('error', (err) => {
      if (p !== peer) return;
      if (err.type === 'peer-unavailable') {
        setStatus('error', 'Navigateur introuvable');
        showMessage("Vérifiez que Telepop est activée dans le navigateur. Nouvel essai…");
        scheduleReconnect(4000);
      } else {
        setStatus('error', 'Erreur de connexion');
        showMessage(err.message);
        restart(4000);
      }
    });
    p.on('disconnected', () => {
      if (p === peer && !p.destroyed) p.reconnect();
    });
  } else if (peer.open) {
    openConnection();
  } else if (peer.disconnected) {
    peer.reconnect();
  } else {
    // Pair en cours d'ouverture ou dans un état incertain : on repart de zéro.
    restart();
  }
}

function openConnection() {
  if (conn?.open && connected) return;
  try {
    conn?.close();
  } catch {}
  const c = (conn = peer.connect(pairing.id, { reliable: true }));

  // Si la connexion ne s'établit pas (ICE bloqué), on réessaie.
  clearTimeout(openTimer);
  openTimer = setTimeout(() => c === conn && !connected && restart(), OPEN_TIMEOUT);

  c.on('open', () => c === conn && c.send({ type: 'auth', key: pairing.key }));

  c.on('data', (msg) => {
    if (c !== conn || !msg || typeof msg !== 'object') return;
    lastSeen = Date.now();
    if (msg.type === 'ping') {
      heartbeat = true;
    } else if (msg.type === 'auth') {
      if (msg.ok) {
        clearTimeout(openTimer);
        connected = true;
        setStatus('connected');
        showMessage('');
      } else {
        connected = false;
        denied = true;
        setStatus('error', 'Accès refusé');
        showMessage('La clé a été révoquée. Rescannez le QR code affiché par l’extension.');
        try {
          localStorage.removeItem(STORAGE_KEY);
        } catch {}
      }
    } else if (msg.type === 'state') {
      renderState(msg);
    } else if (msg.type === 'text') {
      showSelectedText(msg.text);
    } else if (msg.type === 'error') {
      showMessage(msg.error);
      setTimeout(() => showMessage(''), 3000);
    }
  });

  const lost = () => {
    if (c !== conn) return; // ancienne connexion : déjà remplacée
    connected = false;
    if (denied) return; // accès refusé : inutile de réessayer
    setStatus('connecting', 'Connexion perdue…');
    scheduleReconnect();
  };
  c.on('close', lost);
  c.on('error', lost);
}

// Battement de cœur : signale au navigateur que le téléphone est toujours là et
// détecte une connexion morte (aucun événement « close » n'arrive dans ce cas).
setInterval(() => {
  if (document.visibilityState !== 'visible' || !connected) return;
  if (heartbeat && Date.now() - lastSeen > SILENCE_LIMIT) {
    setStatus('connecting', 'Connexion perdue…');
    restart();
    return;
  }
  if (conn?.open) conn.send({ type: 'ping' });
}, PING_INTERVAL);

// L'écran du téléphone en veille gèle la page et coupe la connexion sans prévenir :
// au retour, on reconnecte tout de suite plutôt que de faire confiance à conn.open.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    hiddenAt = Date.now();
    return;
  }
  if (!pairing || denied) return;
  if (!connected || Date.now() - hiddenAt > HIDDEN_LIMIT) restart();
});

// Retour depuis le cache de navigation (iOS) ou retour du réseau.
window.addEventListener('pageshow', (e) => {
  if (e.persisted && pairing && !denied) restart();
});
window.addEventListener('online', () => {
  if (pairing && !denied && !connected) restart();
});

function send(cmd, extra = {}) {
  if (conn?.open && connected) conn.send({ type: 'command', cmd, ...extra });
}

// ---------- Affichage de l'état ----------

let lastState = null;

function renderState(state) {
  lastState = state;
  $('tabTitle').textContent = state.title || 'Sans titre';
  $('tabPos').textContent = state.count ? `Onglet ${state.index + 1}/${state.count}` : '';
  $('zoom').textContent = state.zoom ? `· Zoom ${Math.round(state.zoom * 100)} %` : '';
  if ($('tabsDialog').open) renderTabList();
}

function renderTabList() {
  const list = $('tabList');
  list.innerHTML = '';
  for (const tab of lastState?.tabs || []) {
    const li = document.createElement('li');
    li.textContent = tab.title || 'Sans titre';
    if (tab.active) li.className = 'active';
    li.addEventListener('click', () => {
      send('activateTab', { tabId: tab.id });
      $('tabsDialog').close();
    });
    list.appendChild(li);
  }
}

// ---------- Boutons ----------

document.querySelectorAll('button[data-cmd]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const extra = {};
    if (btn.dataset.mode) extra.mode = btn.dataset.mode;
    if (btn.dataset.action) extra.action = btn.dataset.action;
    send(btn.dataset.cmd, extra);
    navigator.vibrate?.(10);
  });
});

$('showTabs').addEventListener('click', () => {
  renderTabList();
  $('tabsDialog').showModal();
});
$('closeTabs').addEventListener('click', () => $('tabsDialog').close());

// ---------- Texte sélectionné ----------

function showSelectedText(text) {
  if (!text) {
    showMessage('Aucun texte sélectionné.');
    setTimeout(() => showMessage(''), 2500);
    return;
  }
  $('selectedText').value = text;
  $('textDialog').showModal();
}

$('copyPhone').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('selectedText').value);
  } catch {
    $('selectedText').select();
    document.execCommand('copy');
  }
  $('copyPhone').textContent = 'Copié !';
  setTimeout(() => ($('copyPhone').textContent = 'Copier sur le téléphone'), 1500);
});
$('closeText').addEventListener('click', () => $('textDialog').close());

// ---------- Pavé tactile ----------
// Mode « Défiler » : glisser = défiler (avec inertie).
// Mode « Pointeur » : glisser = déplacer le curseur, tap = clic,
// appui long puis glisser = sélectionner, deux doigts = défiler.

const pad = $('pad');
const SCROLL_SPEED = 2.5; // pixels de page par pixel de doigt
const TAP_MAX_MS = 300;
const TAP_MAX_MOVE = 8;
const LONG_PRESS_MS = 450;

let mode = 'scroll';
const touches = new Map(); // pointerId -> {x, y}
let gesture = null; // geste en cours
let inertiaFrame = null;

function setMode(next) {
  mode = next;
  $('modeScroll').classList.toggle('selected', mode === 'scroll');
  $('modePointer').classList.toggle('selected', mode === 'pointer');
  $('pointerTools').hidden = mode !== 'pointer';
  $('padHint').textContent =
    mode === 'scroll'
      ? 'Glissez pour défiler'
      : 'Glissez pour déplacer · touchez pour cliquer\nAppui long + glisser pour sélectionner · 2 doigts pour défiler';
  send('pointer', { action: mode === 'pointer' ? 'show' : 'hide' });
}
$('modeScroll').addEventListener('click', () => setMode('scroll'));
$('modePointer').addEventListener('click', () => setMode('pointer'));
$('padHint').style.whiteSpace = 'pre-line';

// Regroupe les mouvements : au plus un message toutes les ~33 ms par type.
const queues = {};
function queue(kind, dx, dy) {
  const q = (queues[kind] ||= { dx: 0, dy: 0, scheduled: false });
  q.dx += dx;
  q.dy += dy;
  if (q.scheduled) return;
  q.scheduled = true;
  setTimeout(() => {
    q.scheduled = false;
    const dx = Math.round(q.dx);
    const dy = Math.round(q.dy);
    q.dx -= dx;
    q.dy -= dy;
    if (!dx && !dy) return;
    if (kind === 'scroll') send('scroll', { mode: 'delta', dx, dy });
    else send('pointer', { action: 'move', dx, dy });
  }, 33);
}

function setSelecting(on) {
  if (!gesture || gesture.selecting === on) return;
  gesture.selecting = on;
  pad.classList.toggle('selecting', on);
  send('pointer', { action: on ? 'selectStart' : 'selectEnd' });
  if (on) navigator.vibrate?.(30);
}

pad.addEventListener('pointerdown', (e) => {
  cancelAnimationFrame(inertiaFrame);
  pad.setPointerCapture(e.pointerId);
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  pad.classList.add('active');

  if (touches.size === 1) {
    gesture = {
      start: { x: e.clientX, y: e.clientY },
      startTime: performance.now(),
      lastTime: performance.now(),
      moved: false,
      multi: false,
      selecting: false,
      velocity: { x: 0, y: 0 },
    };
    if (mode === 'pointer') {
      gesture.longPress = setTimeout(() => {
        if (gesture && !gesture.moved && !gesture.multi) setSelecting(true);
      }, LONG_PRESS_MS);
    }
  } else if (gesture) {
    gesture.multi = true;
    clearTimeout(gesture.longPress);
  }
});

pad.addEventListener('pointermove', (e) => {
  const prev = touches.get(e.pointerId);
  if (!prev || !gesture) return;
  const fx = prev.x - e.clientX; // déplacement inversé (défilement « naturel »)
  const fy = prev.y - e.clientY;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (Math.hypot(e.clientX - gesture.start.x, e.clientY - gesture.start.y) > TAP_MAX_MOVE) {
    gesture.moved = true;
    clearTimeout(gesture.longPress);
  }

  const now = performance.now();
  const dt = Math.max(now - gesture.lastTime, 1);
  gesture.lastTime = now;

  if (mode === 'scroll' || touches.size >= 2) {
    // À deux doigts, chaque doigt envoie la moitié du mouvement.
    const dx = (fx * SCROLL_SPEED) / touches.size;
    const dy = (fy * SCROLL_SPEED) / touches.size;
    gesture.velocity = { x: dx / dt, y: dy / dt };
    queue('scroll', dx, dy);
  } else {
    // Pointeur : accélération selon la vitesse du doigt.
    const speed = Math.hypot(fx, fy) / dt;
    const factor = 1.2 + Math.min(speed * 1.5, 3);
    queue('pointer', -fx * factor, -fy * factor);
  }
});

function startInertia(velocity) {
  let v = { ...velocity };
  let prev = performance.now();
  const step = (now) => {
    const dt = now - prev;
    prev = now;
    v.x *= Math.pow(0.95, dt / 16);
    v.y *= Math.pow(0.95, dt / 16);
    if (Math.abs(v.x) < 0.05 && Math.abs(v.y) < 0.05) return;
    queue('scroll', v.x * dt, v.y * dt);
    inertiaFrame = requestAnimationFrame(step);
  };
  inertiaFrame = requestAnimationFrame(step);
}

function endTouch(e) {
  if (!touches.delete(e.pointerId) || !gesture) return;
  if (touches.size > 0) return; // il reste un doigt posé

  pad.classList.remove('active');
  clearTimeout(gesture.longPress);
  const g = gesture;
  gesture = null;

  if (g.selecting) {
    pad.classList.remove('selecting');
    send('pointer', { action: 'selectEnd' });
    return;
  }

  const isTap = !g.moved && !g.multi && performance.now() - g.startTime < TAP_MAX_MS;
  if (mode === 'pointer' && isTap) {
    send('pointer', { action: 'click' });
    navigator.vibrate?.(10);
  } else if ((mode === 'scroll' || g.multi) && performance.now() - g.lastTime < 80) {
    startInertia(g.velocity);
  }
}
pad.addEventListener('pointerup', endTouch);
pad.addEventListener('pointercancel', endTouch);

// ---------- Démarrage ----------

if (pairing) {
  connect();
} else {
  setStatus('error', 'Non appairé');
  showMessage('Ouvrez l’extension Telepop sur l’ordinateur et scannez le QR code.');
}
