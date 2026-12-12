/**
 * data/videos.js
 * Loads the library once, keeps it in memory and exposes read helpers.
 * The library lives in data/videos.json: to add a video, add one object there.
 */

import { CONFIG, STORAGE_KEYS } from '../core/config.js';
import { setVideos, state } from '../core/state.js';
import { normalizeVideo } from './video-model.js';
import { store } from '../core/store.js';

let sourceBase = CONFIG.defaultSourceBase;
let lastError = null;

export async function loadVideos() {
  try {
    const response = await fetch(CONFIG.dataUrl, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`Library request failed (${response.status})`);
    const data = await response.json();
    const defaults = data.defaults || {};
    const settings = store.get(STORAGE_KEYS.settings, {});
    sourceBase = settings.sourceBase || defaults.sourceBase || CONFIG.defaultSourceBase;

    const list = (Array.isArray(data.videos) ? data.videos : [])
      .filter((item) => item && item.id && !item.hidden)
      .map((item) => normalizeVideo(item, { ...defaults, sourceBase }));

    setVideos(list);
    lastError = null;
    return list;
  } catch (error) {
    state.loading = false;
    state.error = error instanceof Error ? error.message : String(error);
    lastError = state.error;
    throw error;
  }
}

export function reloadWithSettings() {
  const settings = store.get(STORAGE_KEYS.settings, {});
  const nextBase = settings.sourceBase || CONFIG.defaultSourceBase;
  if (nextBase === sourceBase) return false;
  sourceBase = nextBase;
  const list = state.videos.map((video) =>
    normalizeVideo(video, {
      sourceBase,
      videoExtension: CONFIG.videoExtension,
      posterExtension: video.posterExtension
    })
  );
  setVideos(list);
  return true;
}

export const getError = () => lastError;
export const allVideos = () => state.videos;
export const getVideo = (id) => state.byId.get(String(id)) || null;
export const isReady = () => state.videos.length > 0 && !state.error;

export function videoUrl(video) {
  return video?.sources?.[0]?.src || '';
}

export function posterUrl(video) {
  return video?.poster || '';
}

/** Every category with a count, sorted by count then name. */
export function categoryCounts() {
  const counts = new Map();
  for (const video of state.videos) {
    counts.set(video.category, (counts.get(video.category) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Related videos: same category first, then shared tags, then anything. */
export function relatedTo(video, limit = 8) {
  if (!video) return [];
  const scored = state.videos
    .filter((item) => item.id !== video.id)
    .map((item) => {
      let score = 0;
      if (item.category === video.category) score += 4;
      if (item.author.name === video.author.name) score += 2;
      score += item.tags.filter((tag) => video.tags.includes(tag)).length;
      return { item, score };
    })
    .sort((a, b) => b.score - a.score || b.item.views - a.item.views);
  return scored.slice(0, limit).map((entry) => entry.item);
}

/** Simple full-text search over title, tags, author, category and description. */
export function searchLibrary(query) {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const terms = needle.split(/\s+/);
  return state.videos
    .map((video) => {
      const haystack = [
        video.title,
        video.description,
        video.category,
        video.author.name,
        ...video.tags
      ].join(' ').toLowerCase();
      const hits = terms.filter((term) => haystack.includes(term)).length;
      return { video, hits };
    })
    .filter((entry) => entry.hits > 0)
    .sort((a, b) => b.hits - a.hits || b.video.views - a.video.views)
    .map((entry) => entry.video);
}
