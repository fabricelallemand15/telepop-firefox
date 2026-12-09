/*
  Telepop - extension Firefox : pointeur injecté dans la page

  Auteur : Laurent Abbal (© 2026)
  Site : https://fabricelallemand15.github.io/telepop-firefox
  Code source : https://github.com/fabricelallemand15/telepop-firefox

  Licence(s) :
  - Code : AGPL-3.0
  - PeerJS : MIT
  - qrcode-generator : MIT
*/

// Injecté dans la page à la demande : curseur virtuel, clic et sélection de texte.
(() => {
  if (window.__telepop) return;

  const HIDE_DELAY = 15000;
  const EDGE = 40; // zone (px) près des bords qui fait défiler pendant une sélection

  let x = window.innerWidth / 2;
  let y = window.innerHeight / 2;
  let anchor = null; // début de la sélection en cours
  let hideTimer = null;

  // Curseur dans un Shadow DOM pour ne pas être affecté par le CSS de la page.
  const host = document.createElement('telepop-pointer');
  const shadow = host.attachShadow({ mode: 'closed' });
  shadow.innerHTML = `
    <style>
      :host { all: initial; }
      .cursor {
        position: fixed; left: 0; top: 0; z-index: 2147483647;
        width: 24px; height: 24px; pointer-events: none;
        filter: drop-shadow(0 1px 2px rgb(0 0 0 / .5));
        transition: opacity .2s;
      }
      .cursor.selecting path { fill: #5b5bd6; }
      .cursor.hidden { opacity: 0; }
    </style>
    <svg class="cursor hidden" viewBox="0 0 24 24">
      <path d="M4 2 L4 20 L9 15.5 L12.5 22 L15.5 20.5 L12 14 L19 14 Z" fill="#fff" stroke="#000" stroke-width="1.5" stroke-linejoin="round"/>
    </svg>`;
  const cursor = shadow.querySelector('.cursor');
  document.documentElement.appendChild(host);

  function render() {
    cursor.style.transform = `translate(${x - 4}px, ${y - 2}px)`;
    cursor.classList.remove('hidden');
    cursor.classList.toggle('selecting', !!anchor);
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => cursor.classList.add('hidden'), HIDE_DELAY);
  }

  function caretAt(px, py) {
    if (document.caretPositionFromPoint) {
      const pos = document.caretPositionFromPoint(px, py);
      if (pos) return { node: pos.offsetNode, offset: pos.offset };
    } else if (document.caretRangeFromPoint) {
      const range = document.caretRangeFromPoint(px, py);
      if (range) return { node: range.startContainer, offset: range.startOffset };
    }
    return null;
  }

  function extendSelection() {
    const focus = caretAt(x, y);
    if (!anchor || !focus) return;
    window.getSelection().setBaseAndExtent(anchor.node, anchor.offset, focus.node, focus.offset);
  }

  function move(dx, dy) {
    x = Math.min(Math.max(x + dx, 0), window.innerWidth - 1);
    y = Math.min(Math.max(y + dy, 0), window.innerHeight - 1);
    if (anchor) {
      // Défilement automatique quand on sélectionne près du haut ou du bas.
      if (y < EDGE) window.scrollBy(0, -(EDGE - y));
      else if (y > window.innerHeight - EDGE) window.scrollBy(0, y - (window.innerHeight - EDGE));
      extendSelection();
    }
    render();
  }

  function click() {
    const el = document.elementFromPoint(x, y);
    if (!el) return;
    const opts = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0, view: window };
    el.dispatchEvent(new PointerEvent('pointerdown', { ...opts, pointerType: 'mouse', isPrimary: true }));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    if (typeof el.focus === 'function') el.focus({ preventScroll: true });
    el.dispatchEvent(new PointerEvent('pointerup', { ...opts, pointerType: 'mouse', isPrimary: true }));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.dispatchEvent(new MouseEvent('click', opts));
    // Place le curseur de texte là où l'on a cliqué (sauf dans un champ de saisie).
    if (!/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) {
      const caret = caretAt(x, y);
      if (caret) window.getSelection().collapse(caret.node, caret.offset);
    }
    render();
  }

  function selectWord() {
    const caret = caretAt(x, y);
    if (!caret || caret.node.nodeType !== Node.TEXT_NODE) return;
    const text = caret.node.data;
    const segmenter = new Intl.Segmenter(document.documentElement.lang || undefined, { granularity: 'word' });
    for (const seg of segmenter.segment(text)) {
      const end = seg.index + seg.segment.length;
      if (caret.offset >= seg.index && caret.offset <= end && seg.isWordLike) {
        window.getSelection().setBaseAndExtent(caret.node, seg.index, caret.node, end);
        return;
      }
    }
  }

  window.__telepop = {
    handle(action, args = {}) {
      switch (action) {
        case 'move':
          move(args.dx || 0, args.dy || 0);
          return null;
        case 'show':
          render();
          return null;
        case 'hide':
          anchor = null;
          cursor.classList.add('hidden');
          return null;
        case 'click':
          click();
          return null;
        case 'selectStart':
          anchor = caretAt(x, y);
          if (anchor) window.getSelection().collapse(anchor.node, anchor.offset);
          render();
          return null;
        case 'selectEnd':
          anchor = null;
          render();
          return null;
        case 'selectWord':
          selectWord();
          render();
          return null;
        case 'getSelection': {
          const el = document.activeElement;
          if (el && /^(INPUT|TEXTAREA)$/.test(el.tagName) && el.selectionEnd > el.selectionStart) {
            return el.value.substring(el.selectionStart, el.selectionEnd);
          }
          return window.getSelection().toString();
        }
      }
    },
  };
})();
