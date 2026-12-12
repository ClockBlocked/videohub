/**
 * core/state.js
 * App state plus a tiny event bus. Modules talk through the bus so they do
 * not need to import each other.
 */

const listeners = new Map();

export const state = {
  videos: [],
  byId: new Map(),
  categories: [],
  authors: [],
  loading: true,
  error: null,
  view: 'home',
  current: null
};

/** Subscribe to a named event. Returns an unsubscribe function. */
export function on(name, handler) {
  if (!listeners.has(name)) listeners.set(name, new Set());
  listeners.get(name).add(handler);
  return () => listeners.get(name)?.delete(handler);
}

/** Publish an event. Handler errors are reported, never swallowed silently. */
export function emit(name, detail) {
  const set = listeners.get(name);
  if (!set) return;
  for (const handler of [...set]) {
    try {
      handler(detail);
    } catch (error) {
      console.error(`[VideoHub] handler for "${name}" failed`, error);
    }
  }
}

export function setVideos(videos) {
  state.videos = videos;
  state.byId = new Map(videos.map((video) => [video.id, video]));
  state.categories = [...new Set(videos.map((video) => video.category).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
  state.authors = [...new Map(videos.map((video) => [video.author.name, video.author])).values()]
    .sort((a, b) => b.subscribers - a.subscribers);
  state.loading = false;
  state.error = null;
}
