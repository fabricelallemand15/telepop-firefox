/*
  Telepop - extension Firefox : script d'arrière-plan

  Auteur : Laurent Abbal (© 2026)
  Site : https://fabricelallemand15.github.io/telepop-firefox
  Code source : https://github.com/fabricelallemand15/telepop-firefox

  Licence(s) :
  - Code : AGPL-3.0
  - PeerJS : MIT
  - qrcode-generator : MIT
*/

// Script d'arrière-plan (event page) : gère l'onglet hôte qui porte la connexion
// WebRTC, et exécute les commandes reçues du téléphone.

const DEFAULT_REMOTE_URL = 'https://fabricelallemand15.github.io/telepop-firefox/telecommande/';

// Firefox borne le zoom d'un onglet entre 30 % et 500 % : le premier palier
// de Chrome (25 %) est hors limites et déclencherait une erreur.
const ZOOM_STEPS = [0.3, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];

const HIDDEN_PAGE = 'hidden/hidden.html';
const WATCHDOG = 'telepop-surveillance';

// ---------- Configuration ----------

function randomString(len) {
  const alphabet = 'abcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

async function getConfig() {
  let cfg = await browser.storage.local.get(['peerId', 'key', 'enabled', 'remoteUrl']);
  const patch = {};
  if (!cfg.peerId) patch.peerId = 'telepop-' + randomString(16);
  if (!cfg.key) patch.key = randomString(24);
  if (!cfg.remoteUrl) patch.remoteUrl = DEFAULT_REMOTE_URL;
  if (cfg.enabled === undefined) patch.enabled = false;
  if (Object.keys(patch).length) {
    await browser.storage.local.set(patch);
    cfg = { ...cfg, ...patch };
  }
  return cfg;
}

// storage.session n'existe que depuis Firefox 115 : on garde un repli.
const session = {
  async set(obj) {
    try {
      await browser.storage.session.set(obj);
    } catch (_) {
      await browser.storage.local.set(obj);
    }
  },
};

async function setStatus(status) {
  await session.set({ status });
}

// ---------- Page hôte ----------

function hiddenUrl() {
  return browser.runtime.getURL(HIDDEN_PAGE);
}

function isHiddenTab(tab) {
  return !!tab?.url && tab.url.startsWith(hiddenUrl());
}

// La page hôte vit dans un onglet en arrière-plan : c'est le seul contexte
// persistant et invisible de Firefox (une fenêtre popup ne peut pas être
// réduite par programme sous Wayland, et la page d'arrière-plan est suspendue).
async function findHiddenTab() {
  const tabs = await browser.tabs.query({});
  return tabs.find(isHiddenTab) || null;
}

let creating = null;

async function startHiddenPage() {
  const existing = await findHiddenTab();
  if (existing) return existing;
  if (creating) return creating;

  creating = (async () => {
    const windows = await browser.windows.getAll({ windowTypes: ['normal'] });
    const win = windows.find((w) => w.focused) || windows.at(-1);
    const props = { url: hiddenUrl(), active: false };
    if (win) props.windowId = win.id;
    return browser.tabs.create(props);
  })().finally(() => {
    creating = null;
  });

  return creating;
}

async function stopHiddenPage() {
  const tab = await findHiddenTab();
  if (tab) await browser.tabs.remove(tab.id).catch(() => {});
  await setStatus({ state: 'off', clients: 0 });
}

// La page hôte doit rester vivante : on la relance si elle a été fermée,
// déchargée par le navigateur, ou si elle n'a jamais démarré.
let reloadAttempts = 0;

async function checkHiddenPage() {
  const cfg = await getConfig();
  if (!cfg.enabled) return;

  const tab = await findHiddenTab();
  if (!tab) {
    await startHiddenPage();
    return;
  }
  if (tab.discarded || tab.status === 'unloaded') {
    // Onglet déchargé par Firefox (pression mémoire) : la connexion est morte.
    if (reloadAttempts++ < 3) await browser.tabs.reload(tab.id).catch(() => {});
  } else {
    reloadAttempts = 0;
  }
}

async function syncWithSettings() {
  const cfg = await getConfig();
  if (cfg.enabled) {
    try {
      await startHiddenPage();
      await browser.alarms.create(WATCHDOG, { periodInMinutes: 1 });
    } catch (err) {
      // Ouverture de l'onglet hôte refusée (navigation privée sans autorisation, par exemple).
      await setStatus({ state: 'error', clients: 0, error: String(err?.message || err) });
    }
  } else {
    await browser.alarms.clear(WATCHDOG);
    await stopHiddenPage();
  }
}

browser.runtime.onStartup.addListener(async () => {
  await setStatus({ state: 'off', clients: 0 });
  await syncWithSettings();
});

browser.runtime.onInstalled.addListener(syncWithSettings);

browser.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === WATCHDOG) checkHiddenPage();
});

browser.storage.onChanged.addListener(async (changes, area) => {
  if (area !== 'local') return;
  if (changes.enabled) await syncWithSettings();
  // Nouvelle clé / nouvel identifiant : on redémarre la connexion pour révoquer les anciens accès.
  if ((changes.key || changes.peerId) && (await getConfig()).enabled) {
    await stopHiddenPage();
    await startHiddenPage().catch(() => {});
  }
});

// Page hôte fermée (par l'utilisateur ou par le navigateur) : on la relance.
// tabs.onRemoved ne donne que l'identifiant : on vérifie donc après coup.
browser.tabs.onRemoved.addListener(() => {
  setTimeout(async () => {
    const cfg = await getConfig();
    if (!cfg.enabled) return;
    if (await findHiddenTab()) return;
    await setStatus({ state: 'off', clients: 0 });
    await startHiddenPage().catch(() => {});
  }, 1500);
});

// ---------- Commandes ----------

async function activeTab() {
  const windows = await browser.windows.getAll({ populate: true, windowTypes: ['normal'] });
  const ordered = [windows.find((w) => w.focused), ...windows].filter(Boolean);

  // La page hôte ne doit jamais recevoir les commandes.
  for (const win of ordered) {
    const tab = (win.tabs || []).find((t) => t.active && !isHiddenTab(t));
    if (tab) return tab;
  }

  // Elle a pu prendre le focus (fermeture de l'onglet courant, restauration de
  // session) : on rend la main à un vrai onglet de la fenêtre concernée.
  const visible = (await browser.tabs.query({})).filter((t) => !isHiddenTab(t));
  const target = visible.find((t) => t.windowId === ordered[0]?.id) || visible[0];
  if (target) {
    await browser.tabs.update(target.id, { active: true }).catch(() => {});
    return target;
  }
  return null;
}

async function getState() {
  const tab = await activeTab();
  if (!tab) return { type: 'state' };
  // L'onglet hôte ne fait pas partie des onglets proposés au téléphone.
  const tabs = (await browser.tabs.query({ windowId: tab.windowId })).filter(
    (t) => !isHiddenTab(t)
  );
  let zoom = 1;
  try {
    zoom = await browser.tabs.getZoom(tab.id);
  } catch (_) {}
  const win = await browser.windows.get(tab.windowId);
  return {
    type: 'state',
    title: tab.title,
    url: tab.url,
    index: Math.max(
      0,
      tabs.findIndex((t) => t.id === tab.id)
    ),
    count: tabs.length,
    zoom,
    fullscreen: win.state === 'fullscreen',
    tabs: tabs.map((t) => ({ id: t.id, title: t.title, active: t.active })),
  };
}

async function switchTab(offset) {
  const tab = await activeTab();
  if (!tab) return;
  const tabs = (await browser.tabs.query({ windowId: tab.windowId })).filter(
    (t) => !isHiddenTab(t)
  );
  if (!tabs.length) return;
  const current = Math.max(
    0,
    tabs.findIndex((t) => t.id === tab.id)
  );
  const next = tabs[(current + offset + tabs.length) % tabs.length];
  await browser.tabs.update(next.id, { active: true });
}

async function changeZoom(direction) {
  const tab = await activeTab();
  if (!tab) return;
  if (direction === 0) {
    // tabs.resetZoom() n'existe pas dans Firefox : on repart du zoom par défaut du site.
    const settings = await browser.tabs.getZoomSettings(tab.id).catch(() => ({}));
    const factor = settings.defaultZoomFactor;
    return browser.tabs.setZoom(tab.id, factor >= 0.3 ? factor : 1);
  }
  const current = await browser.tabs.getZoom(tab.id);
  let target;
  if (direction > 0) target = ZOOM_STEPS.find((z) => z > current + 0.001) ?? ZOOM_STEPS.at(-1);
  else target = [...ZOOM_STEPS].reverse().find((z) => z < current - 0.001) ?? ZOOM_STEPS[0];
  await browser.tabs.setZoom(tab.id, target);
}

// Exécutée dans la page : défile la fenêtre, ou l'élément défilable sous le centre de l'écran.
function pageScroll(mode, dx, dy) {
  const canScroll = (el) => {
    const s = getComputedStyle(el);
    const y = /(auto|scroll|overlay)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 1;
    const x = /(auto|scroll|overlay)/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 1;
    return x || y;
  };
  let target = document.scrollingElement || document.documentElement;
  if (target.scrollHeight <= window.innerHeight + 1) {
    let el = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
    while (el && el !== document.body && !canScroll(el)) el = el.parentElement;
    if (el && el !== document.body) target = el;
  }
  const page = target === document.scrollingElement ? window.innerHeight : target.clientHeight;
  const behavior = mode === 'delta' ? 'instant' : 'smooth';
  switch (mode) {
    case 'delta':
      target.scrollBy({ left: dx, top: dy, behavior });
      break;
    case 'pageDown':
      target.scrollBy({ top: page * 0.85, behavior });
      break;
    case 'pageUp':
      target.scrollBy({ top: -page * 0.85, behavior });
      break;
    case 'top':
      target.scrollTo({ top: 0, behavior });
      break;
    case 'bottom':
      target.scrollTo({ top: target.scrollHeight, behavior });
      break;
  }
}

// Les pages protégées (about:, moz-extension:, PDF viewer…) refusent l'injection :
// on renvoie un message clair à la télécommande au lieu d'une erreur brute.
function injectionError(err, tab) {
  const text = String(err?.message || err);
  const url = tab?.url || '';
  if (/^(about|moz-extension|chrome|resource|view-source):/i.test(url)) {
    return new Error(
      "Cette page interne du navigateur ne peut pas être pilotée : ouvrez un site web, puis réessayez."
    );
  }
  if (/Missing host permission/i.test(text)) {
    return new Error(
      "Accès au site non autorisé : ouvrez la popup Telepop et cliquez sur « Autoriser l'accès aux sites »."
    );
  }
  return new Error(text);
}

async function inject(tab, injection) {
  try {
    return await browser.scripting.executeScript({ target: { tabId: tab.id }, ...injection });
  } catch (err) {
    throw injectionError(err, tab);
  }
}

async function scroll(mode, dx = 0, dy = 0) {
  const tab = await activeTab();
  if (!tab) return;
  await inject(tab, { func: pageScroll, args: [mode, dx, dy] });
}

// Envoie une action au curseur virtuel de la page (pointer.js), en l'injectant si besoin.
async function pointer(action, args) {
  const tab = await activeTab();
  if (!tab) return null;
  const call = () => {
    const probe = (a, p) => (window.__telepop ? window.__telepop.handle(a, p) : '__telepop_missing__');
    return inject(tab, { func: probe, args: [action, args || {}] });
  };
  let [{ result }] = await call();
  if (result === '__telepop_missing__') {
    if (action === 'hide') return null;
    await inject(tab, { files: ['content/pointer.js'] });
    [{ result }] = await call();
  }
  return result;
}

async function copySelection() {
  const text = (await pointer('getSelection')) || '';
  if (text) {
    await browser.runtime
      .sendMessage({ target: 'hidden', type: 'copy', text })
      .catch(() => {});
  }
  return { type: 'text', text };
}

async function toggleFullscreen() {
  const tab = await activeTab();
  if (!tab) return;
  const win = await browser.windows.get(tab.windowId);
  await browser.windows.update(win.id, {
    state: win.state === 'fullscreen' ? 'maximized' : 'fullscreen',
  });
}

async function runCommand(msg) {
  const tab = await activeTab();
  switch (msg.cmd) {
    case 'getState':
      break;
    case 'nextTab':
      await switchTab(1);
      break;
    case 'prevTab':
      await switchTab(-1);
      break;
    case 'activateTab':
      await browser.tabs.update(msg.tabId, { active: true });
      break;
    case 'newTab':
      await browser.tabs.create({ url: msg.url || undefined });
      break;
    case 'closeTab':
      if (tab) await browser.tabs.remove(tab.id);
      break;
    case 'reload':
      if (tab) await browser.tabs.reload(tab.id);
      break;
    case 'back':
      if (tab) await browser.tabs.goBack(tab.id);
      break;
    case 'forward':
      if (tab) await browser.tabs.goForward(tab.id);
      break;
    case 'scroll':
      await scroll(msg.mode, msg.dx, msg.dy);
      break;
    case 'zoomIn':
      await changeZoom(1);
      break;
    case 'zoomOut':
      await changeZoom(-1);
      break;
    case 'zoomReset':
      await changeZoom(0);
      break;
    case 'fullscreen':
      await toggleFullscreen();
      break;
    case 'pointer':
      await pointer(msg.action, { dx: msg.dx, dy: msg.dy });
      // Mouvements très fréquents : on ne renvoie l'état qu'après un clic (qui peut changer de page).
      return msg.action === 'click' ? { state: await getState() } : {};
    case 'copy':
      return { reply: await copySelection() };
    default:
      throw new Error('Commande inconnue : ' + msg.cmd);
  }
  // Le défilement continu est très fréquent : inutile de renvoyer l'état à chaque fois.
  if (msg.cmd === 'scroll' && msg.mode === 'delta') return {};
  return { state: await getState() };
}

// ---------- Messages ----------

browser.runtime.onMessage.addListener((msg) => {
  if (msg.target !== 'background') return;

  if (msg.type === 'getConfig') return getConfig();

  if (msg.type === 'status') return setStatus(msg.status).then(() => true);

  if (msg.type === 'command') {
    return runCommand(msg.payload)
      .then((res) => ({ ok: true, ...res }))
      .catch((err) => ({ ok: false, error: String(err?.message || err) }));
  }
});

// Pousse l'état vers le téléphone quand l'utilisateur agit directement sur le PC.
let pushTimer = null;

function schedulePush() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(async () => {
    if (!(await findHiddenTab())) return;
    const state = await getState();
    browser.runtime.sendMessage({ target: 'hidden', type: 'broadcast', data: state }).catch(() => {});
  }, 150);
}

browser.tabs.onActivated.addListener(schedulePush);
browser.tabs.onUpdated.addListener((_id, info) => {
  if (info.title || info.status === 'complete') schedulePush();
});
browser.tabs.onRemoved.addListener(schedulePush);
browser.tabs.onCreated.addListener(schedulePush);
browser.tabs.onZoomChange.addListener(schedulePush);
browser.windows.onFocusChanged.addListener(schedulePush);
