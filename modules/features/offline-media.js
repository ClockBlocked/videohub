/**
 * features/offline-media.js
 * Keep chosen videos on the device with Cache Storage.
 * Needs CORS on the video host; failures are reported, never hidden.
 */

import { STORAGE_KEYS } from '../core/config.js';
import { store, getList } from '../core/store.js';
import { emit, on } from '../core/state.js';
import { toast } from '../ui/toast.js';
import { getVideo, videoUrl } from '../data/videos.js';
import { formatBytes } from '../core/format.js';

const CACHE_NAME = 'videohub-media-v1';
const inFlight = new Map();

export function getOfflineIds() {
  const value = store.get(STORAGE_KEYS.offline, []);
  return Array.isArray(value) ? value.map((entry) => entry.id ?? entry) : [];
}

export function getOfflineEntries() {
  const value = store.get(STORAGE_KEYS.offline, []);
  return Array.isArray(value) ? value : [];
}

export function offlineSize(videoId) {
  const entry = getOfflineEntries().find((item) => (item.id ?? item) === videoId);
  return entry?.size || 0;
}

export function isOffline(videoId) {
  return getOfflineIds().includes(videoId);
}

function saveMeta(entries) {
  store.set(STORAGE_KEYS.offline, entries);
  emit('offline:change', entries);
  const count = document.querySelector('#offlineCount');
  if (count) count.textContent = entries.length ? String(entries.length) : '';
}

async function cacheSupported() {
  return typeof caches !== 'undefined' && Boolean(window.isSecureContext);
}

/** Download one video into the media cache with progress feedback. */
export async function saveOffline(videoId) {
  const video = getVideo(videoId);
  if (!video) return false;
  const url = videoUrl(video);
  if (!url) {
    toast('This video has no file URL.', { type: 'error' });
    return false;
  }
  if (isOffline(videoId)) {
    await removeOffline(videoId);
    return false;
  }
  if (!(await cacheSupported())) {
    toast('Offline saving needs HTTPS and Cache Storage.', { type: 'error' });
    return false;
  }

  const note = toast(`Saving "${video.title}" for offline use…`, { type: 'info', icon: 'download', duration: 12000 });

  try {
    const response = await fetch(url, { mode: 'cors' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const total = Number(response.headers.get('content-length')) || 0;
    const reader = response.body?.getReader?.();
    let received = 0;
    const chunks = [];

    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.length;
        if (total) {
          const percent = Math.round((received / total) * 100);
          note.node.querySelector('span:last-of-type')?.replaceChildren(
            document.createTextNode(`Saving offline… ${percent}%`)
          );
        }
      }
    }

    const blob = new Blob(chunks, { type: response.headers.get('content-type') || 'video/mp4' });
    const cache = await caches.open(CACHE_NAME);
    await cache.put(url, new Response(blob, {
      headers: {
        'Content-Type': blob.type,
        'Content-Length': String(blob.size)
      }
    }));

    const entries = getOfflineEntries().filter((entry) => (entry.id ?? entry) !== videoId);
    entries.unshift({ id: videoId, size: blob.size, at: Date.now(), url });
    saveMeta(entries);
    note.close();
    toast(`"${video.title}" is available offline (${formatBytes(blob.size)}).`, { type: 'ok', icon: 'download' });
    return true;
  } catch (error) {
    note.close();
    toast(`Could not save the video: ${error.message}. The host may block cross-origin downloads.`, {
      type: 'error',
      duration: 5200
    });
    return false;
  }
}

export async function removeOffline(videoId) {
  if (!(await cacheSupported())) return;
  const entry = getOfflineEntries().find((item) => (item.id ?? item) === videoId);
  const url = entry?.url || videoUrl(getVideo(videoId));
  try {
    const cache = await caches.open(CACHE_NAME);
    if (url) await cache.delete(url);
  } catch { /* cache may be gone */ }
  saveMeta(getOfflineEntries().filter((item) => (item.id ?? item) !== videoId));
  toast('Removed from offline videos.', { type: 'info' });
}

export async function clearOffline() {
  if (await cacheSupported()) await caches.delete(CACHE_NAME);
  saveMeta([]);
}

export async function offlineTotalSize() {
  const entries = getOfflineEntries();
  return entries.reduce((sum, entry) => sum + (entry.size || 0), 0);
}

export function initOfflineMedia() {
  saveMeta(getOfflineEntries());
  on('offline:save', ({ id }) => {
    if (inFlight.get(id)) return;
    inFlight.set(id, true);
    saveOffline(id).finally(() => inFlight.delete(id));
  });
  on('offline:remove', ({ id }) => removeOffline(id));
  return { saveOffline, removeOffline };
}

export const offlineIds = () => getOfflineIds().slice();
export const offlineEntries = () => getList(STORAGE_KEYS.offline);
