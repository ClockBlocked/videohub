/**
 * app/router.js
 * Hash routing, so deep links work on GitHub Pages without server rules.
 *   #/home  #/continue  #/liked  #/saved  #/offline  #/history
 *   #/playlist/<id>  #/watch/<videoId>
 */

import { emit, state } from '../core/state.js';

const VIEWS = ['home', 'continue', 'liked', 'saved', 'offline', 'history', 'playlist'];
let expectedHash = null;
let started = false;
let lastView = 'home';

export function parseHash(hash = window.location.hash) {
  const clean = String(hash || '').replace(/^#\/?/, '');
  if (!clean) return { name: 'home', param: null };
  const [name, ...rest] = clean.split('/');
  return { name: decodeURIComponent(name), param: rest.length ? decodeURIComponent(rest.join('/')) : null };
}

export function getRoute() {
  return parseHash();
}

export function go(path) {
  const hash = `#/${String(path).replace(/^#?\/?/, '')}`;
  if (window.location.hash === hash) return;
  expectedHash = hash;
  window.location.hash = hash;
}

export function setWatchHash(id, { replace = false } = {}) {
  const hash = `#/watch/${encodeURIComponent(id)}`;
  if (window.location.hash === hash) return;
  expectedHash = hash;
  if (replace) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${hash}`);
  } else {
    window.location.hash = hash;
  }
}

export function rememberView(view) {
  if (VIEWS.includes(view)) lastView = view;
}

export function lastViewPath() {
  return `#/${lastView}`;
}

function highlightNav(route) {
  document.querySelectorAll('.nav-item[data-view]').forEach((item) => {
    const isActive = item.dataset.view === route.name &&
      (route.name !== 'playlist' || item.dataset.playlist === route.param);
    item.classList.toggle('is-active', isActive);
    if (isActive) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });
}

function applyRoute(route) {
  if (route.name === 'watch') {
    emit('player:open', { id: route.param, fromHash: true });
    return;
  }

  emit('player:close', { fromHash: true });

  if (VIEWS.includes(route.name)) {
    state.view = route.name;
    state.playlistId = route.name === 'playlist' ? route.param : null;
    rememberView(route.name);
  } else {
    state.view = 'home';
    state.playlistId = null;
  }

  highlightNav(route);
  emit('route:change', { ...route, view: state.view, playlistId: state.playlistId });
}

function onHashChange() {
  if (expectedHash && window.location.hash === expectedHash) {
    expectedHash = null;
    return;
  }
  expectedHash = null;
  applyRoute(parseHash());
}

export function startRouter() {
  if (started) return;
  started = true;
  window.addEventListener('hashchange', onHashChange);
  applyRoute(parseHash());
}

export function isPlayerRoute() {
  return parseHash().name === 'watch';
}
