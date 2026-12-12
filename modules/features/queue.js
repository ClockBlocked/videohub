/**
 * features/queue.js
 * The "Up next" queue: add, remove, reorder by removal, and play next.
 */

import { CONFIG, STORAGE_KEYS } from '../core/config.js';
import { $, el, clear } from '../core/dom.js';
import { store } from '../core/store.js';
import { emit, on, state } from '../core/state.js';
import { toast } from '../ui/toast.js';
import { icon } from '../ui/icons.js';
import { formatDuration } from '../core/format.js';
import { posterUrl } from '../data/videos.js';

function load() {
  const value = store.get(STORAGE_KEYS.queue, []);
  return Array.isArray(value) ? value.filter((id) => state.byId.has(id)) : [];
}

function save(ids) {
  store.set(STORAGE_KEYS.queue, ids);
  emit('queue:change', ids);
  render();
}

export const getQueue = () => load();

export function addToQueue(id, { next = false } = {}) {
  if (!id || !state.byId.has(id)) return;
  const queue = load().filter((item) => item !== id);
  if (next) queue.unshift(id);
  else queue.push(id);
  save(queue.slice(0, CONFIG.maxQueue));
  const video = state.byId.get(id);
  toast(next ? `Playing next: ${video.title}` : `Added to queue: ${video.title}`, { type: 'ok', icon: 'plus' });
}

export function removeFromQueue(id) {
  save(load().filter((item) => item !== id));
}

export function clearQueue() {
  save([]);
  toast('Queue cleared.', { type: 'info' });
}

export function queueLength() {
  return load().length;
}

/** Remove the head of the queue and return its id. */
export function takeNext() {
  const queue = load();
  const [next, ...rest] = queue;
  if (!next) return null;
  save(rest);
  return next;
}

export function peekNext(currentId) {
  return load().find((id) => id !== currentId) || null;
}

function row(video, currentId) {
  const item = el('li');
  const button = el('button', {
    class: `mini-row ${video.id === currentId ? 'is-active' : ''}`.trim(),
    attrs: { type: 'button', title: video.title }
  });
  button.append(
    el('span', {
      class: 'mini-thumb',
      html: `<img src="${posterUrl(video)}" alt="" loading="lazy" onerror="this.style.display='none'">` +
        `<span class="mini-dur">${formatDuration(video.duration)}</span>`
    }),
    el('span', {
      class: 'mini-text',
      html: `<strong>${video.title}</strong><span>${video.author.name}</span>`
    })
  );
  button.addEventListener('click', () => emit('player:open', { id: video.id }));

  const remove = el('button', {
    class: 'icon-btn tiny mini-remove',
    html: icon('x'),
    attrs: { type: 'button', 'aria-label': `Remove ${video.title} from queue` }
  });
  remove.addEventListener('click', (event) => {
    event.stopPropagation();
    removeFromQueue(video.id);
  });

  item.append(el('div', { class: 'mini-row-wrap' }, button, remove));
  return item;
}

export function render(currentId = state.current?.id ?? null) {
  const list = $('#queueList');
  if (!list) return;
  clear(list);
  const ids = load();
  if (ids.length === 0) {
    list.append(el('li', { class: 'queue-empty', text: 'Queue is empty. Use "Add to queue" on a video.' }));
    return;
  }
  for (const id of ids) {
    const video = state.byId.get(id);
    if (video) list.append(row(video, currentId));
  }
}

export function initQueue() {
  render();
  $('#clearQueueBtn')?.addEventListener('click', clearQueue);
  on('queue:change', () => render());
  on('player:loaded', ({ video }) => render(video.id));
  on('data:ready', () => render());
  return { render };
}
