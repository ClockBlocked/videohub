/**
 * features/history.js
 * Watch history and resume positions. Written by the player, read by the
 * gallery and the "Continue watching" view.
 */

import { STORAGE_KEYS } from '../core/config.js';
import { store, getList, setList } from '../core/store.js';
import { emit, on } from '../core/state.js';
import { getVideo } from '../data/videos.js';

const MAX_ENTRIES = 120;

function readPositions() {
  const value = store.get(STORAGE_KEYS.positions, {});
  return value && typeof value === 'object' ? value : {};
}

export function getPosition(id) {
  const entry = readPositions()[id];
  return entry && Number.isFinite(entry.seconds) ? entry : null;
}

export function progressOf(id) {
  const entry = getPosition(id);
  if (!entry || !entry.duration) return 0;
  return Math.min(1, entry.seconds / entry.duration);
}

/** Called by the player on timeupdate (throttled) and on pause. */
export function recordWatch(video, seconds, duration) {
  if (!video) return;
  const positions = readPositions();
  positions[video.id] = {
    seconds: Math.max(0, Math.round(seconds)),
    duration: Math.max(0, Math.round(duration || video.duration || 0)),
    at: Date.now()
  };
  store.set(STORAGE_KEYS.positions, positions);

  const list = getList(STORAGE_KEYS.history).filter((entry) => entry.id !== video.id);
  list.unshift({
    id: video.id,
    at: Date.now(),
    seconds: positions[video.id].seconds,
    duration: positions[video.id].duration
  });
  setList(STORAGE_KEYS.history, list.slice(0, MAX_ENTRIES));
  emit('history:tick', { id: video.id, seconds });
}

export function historyEntries() {
  return getList(STORAGE_KEYS.history)
    .filter((entry) => getVideo(entry.id))
    .sort((a, b) => b.at - a.at);
}

export function continueWatching(limit = 12) {
  return historyEntries()
    .filter((entry) => entry.duration > 0 && entry.seconds > 5 && entry.seconds / entry.duration < 0.95)
    .slice(0, limit)
    .map((entry) => ({ ...entry, video: getVideo(entry.id) }));
}

export function removeFromHistory(id) {
  setList(STORAGE_KEYS.history, getList(STORAGE_KEYS.history).filter((entry) => entry.id !== id));
  const positions = readPositions();
  delete positions[id];
  store.set(STORAGE_KEYS.positions, positions);
  emit('history:change');
}

export function clearHistory() {
  store.remove(STORAGE_KEYS.history);
  store.remove(STORAGE_KEYS.positions);
  emit('history:change');
}

export function historyCount() {
  return historyEntries().length;
}

export function initHistory() {
  // Keep the sidebar count fresh.
  const update = () => {
    const node = document.querySelector('#continueCount');
    if (node) {
      const count = continueWatching(99).length;
      node.textContent = count ? String(count) : '';
    }
  };
  update();
  on('history:tick', update);
  on('history:change', update);
  on('data:ready', update);
  return update;
}
