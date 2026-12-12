/**
 * core/store.js
 * Small, safe wrapper around localStorage with a memory fallback.
 * Also owns the one-time migration from the old "vault." keys.
 */

import { CONFIG, STORAGE_KEYS } from './config.js';

const memory = new Map();
let persistent = true;

try {
  const probe = '__videohub_probe__';
  window.localStorage.setItem(probe, '1');
  window.localStorage.removeItem(probe);
} catch {
  persistent = false;
}

const fullKey = (key) => `${CONFIG.storagePrefix}${key}`;

function read(key, fallback) {
  const name = fullKey(key);
  try {
    const raw = persistent ? window.localStorage.getItem(name) : memory.get(name);
    if (raw == null) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function write(key, value) {
  const name = fullKey(key);
  const raw = JSON.stringify(value);
  try {
    if (persistent) window.localStorage.setItem(name, raw);
    else memory.set(name, raw);
  } catch {
    // Quota or private mode: fall back to memory so the session still works.
    memory.set(name, raw);
  }
}

export const store = {
  get(key, fallback) {
    return read(key, fallback);
  },
  set(key, value) {
    write(key, value);
    return value;
  },
  remove(key) {
    const name = fullKey(key);
    try {
      if (persistent) window.localStorage.removeItem(name);
    } catch { /* ignore */ }
    memory.delete(name);
  },
  has(key) {
    return read(key, undefined) !== undefined;
  },
  get isPersistent() {
    return persistent;
  }
};

/* ---------- list helpers (liked, saved, queue, ...) ---------- */

export function getList(key) {
  const value = store.get(key, []);
  return Array.isArray(value) ? value : [];
}

export function setList(key, list) {
  return store.set(key, list);
}

export function isListed(key, id) {
  return getList(key).includes(id);
}

export function toggleList(key, id) {
  const list = getList(key);
  const index = list.indexOf(id);
  if (index >= 0) list.splice(index, 1);
  else list.unshift(id);
  store.set(key, list);
  return index < 0;
}

export function addToList(key, id, limit = Infinity) {
  const list = getList(key).filter((item) => item !== id);
  list.unshift(id);
  store.set(key, list.slice(0, limit));
  return list;
}

export function removeFromList(key, id) {
  const list = getList(key).filter((item) => item !== id);
  store.set(key, list);
  return list;
}

/** Copy old "vault.*" data once so existing likes and history survive. */
export function migrateLegacyData() {
  if (store.has('migrated')) return false;
  let copied = 0;
  const oldPrefix = 'vault.';
  for (const name of Object.values(STORAGE_KEYS)) {
    if (store.has(name)) continue;
    let raw = null;
    try {
      raw = window.localStorage.getItem(oldPrefix + name);
    } catch { /* ignore */ }
    if (raw == null) continue;
    try {
      store.set(name, JSON.parse(raw));
      copied += 1;
    } catch { /* ignore bad JSON */ }
  }
  store.set('migrated', { at: Date.now(), copied });
  return copied > 0;
}

migrateLegacyData();
