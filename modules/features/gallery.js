/**
 * features/gallery.js
 * Renders the hero, the card grid, the collection views and pagination.
 */

import { CONFIG } from '../core/config.js';
import { $, el, clear, huePair } from '../core/dom.js';
import { emit, on, state } from '../core/state.js';
import { formatDate, formatDuration, formatRelative, formatViews, initials } from '../core/format.js';
import { allVideos, posterUrl, relatedTo } from '../data/videos.js';
import { getFilters } from './filters.js';
import { continueWatching, historyEntries, progressOf, removeFromHistory } from './history.js';
import { isHidden, isLiked, isSaved } from './library.js';
import { getPlaylist, playlistVideos } from './playlists.js';
import { getOfflineIds } from './offline-media.js';
import { getSettings } from './settings.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';

let page = 1;
let observer = null;
let lastItems = [];

/* ---------------- data for the active view ---------------- */

function sortVideos(list, sort) {
  const sorted = [...list];
  switch (sort) {
    case 'oldest': return sorted.sort((a, b) => new Date(a.publishedAt) - new Date(b.publishedAt));
    case 'popular': return sorted.sort((a, b) => b.views - a.views);
    case 'liked': return sorted.sort((a, b) => b.likes - a.likes);
    case 'shortest': return sorted.sort((a, b) => a.duration - b.duration);
    case 'longest': return sorted.sort((a, b) => b.duration - a.duration);
    case 'title': return sorted.sort((a, b) => a.title.localeCompare(b.title));
    case 'newest':
    default: return sorted.sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt));
  }
}

function matchesQuery(video, query) {
  if (!query) return true;
  const needle = query.toLowerCase();
  return [video.title, video.description, video.category, video.author.name, ...video.tags]
    .join(' ').toLowerCase().includes(needle);
}

function viewData() {
  const { query, category, sort } = getFilters();
  const visible = allVideos().filter((video) => !isHidden(video.id));
  const applyQuery = (list) => list.filter((video) => matchesQuery(video, query));

  switch (state.view) {
    case 'continue': {
      const items = continueWatching(24).map((entry) => entry.video);
      return { title: 'Continue watching', items: applyQuery(items), sortable: false, progress: true };
    }
    case 'liked':
      return {
        title: 'Liked videos',
        items: applyQuery(visible.filter((video) => isLiked(video.id))),
        sortable: true
      };
    case 'saved':
      return {
        title: 'Watch later',
        items: applyQuery(visible.filter((video) => isSaved(video.id))),
        sortable: true
      };
    case 'offline': {
      const ids = getOfflineIds();
      return {
        title: 'Saved offline',
        items: visible.filter((video) => ids.includes(video.id)),
        sortable: false
      };
    }
    case 'playlist': {
      const playlist = getPlaylist(state.playlistId);
      return {
        title: playlist ? playlist.name : 'Playlist',
        items: playlist ? playlistVideos(playlist) : [],
        sortable: false,
        playlist
      };
    }
    case 'history':
      return { title: 'Watch history', items: [], sortable: false, history: true };
    case 'home':
    default: {
      const filtered = visible
        .filter((video) => category === 'all' || video.category === category)
        .filter((video) => matchesQuery(video, query));
      return { title: category === 'all' ? 'All videos' : category, items: sortVideos(filtered, sort), sortable: true };
    }
  }
}

/* ---------------- markup ---------------- */

function posterMarkup(video, className = '') {
  const { h1, h2 } = video.colors || huePair(video.id);
  return `<img ${className ? `class="${className}"` : ''} src="${posterUrl(video)}" alt="" loading="lazy" decoding="async"` +
    ` style="--h1:${h1};--h2:${h2}" onerror="this.remove()">`;
}

function fallbackPoster(video, label = true) {
  const { h1, h2 } = video.colors || huePair(video.id);
  return el('div', {
    class: 'card-poster-fallback',
    style: { '--h1': h1, '--h2': h2 },
    html: `${icon('play')}${label ? `<span>${video.category}</span>` : ''}`
  });
}

function card(video) {
  const node = el('article', {
    class: `card ${state.current?.id === video.id ? 'is-playing' : ''}`.trim(),
    dataset: { id: video.id },
    attrs: { tabindex: '0', role: 'button', 'aria-label': `Play ${video.title}` }
  });

  const progress = progressOf(video.id);
  const thumb = el('div', { class: 'card-thumb' });
  thumb.innerHTML =
    fallbackPoster(video, false).outerHTML +
    posterMarkup(video) +
    (progress > 0.02 ? `<div class="card-progress"><span style="width:${(progress * 100).toFixed(1)}%"></span></div>` : '') +
    `<span class="card-duration">${formatDuration(video.duration)}</span>` +
    `<div class="card-play"><span>${icon('play')}</span></div>`;

  const more = el('button', {
    class: 'card-more',
    html: icon('list'),
    dataset: { more: video.id },
    attrs: { type: 'button', 'aria-label': `Actions for ${video.title}` }
  });
  thumb.append(more);

  const body = el('div', { class: 'card-body' });
  body.append(
    el('span', { class: 'avatar sm', text: initials(video.author.name) }),
    el('div', {
      class: 'card-text',
      html: `<h3 class="card-title">${video.title}</h3>` +
        `<p class="card-owner">${video.author.name}${video.author.verified ? ` <span class="verified">✔</span>` : ''}</p>` +
        `<p class="card-meta">${formatViews(video.views)}<span class="dot"></span>${formatRelative(video.publishedAt)}</p>`
    })
  );

  node.append(thumb, body);

  node.addEventListener('click', (event) => {
    if (event.target.closest('[data-more]')) return;
    emit('player:open', { id: video.id });
  });
  node.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      emit('player:open', { id: video.id });
    }
  });

  attachHoverPreview(node, thumb, video);
  return node;
}

/* ---------------- hover preview ---------------- */

const previewTimers = new WeakMap();

function attachHoverPreview(cardNode, thumb, video) {
  let preview = null;

  const stop = () => {
    const timer = previewTimers.get(cardNode);
    if (timer) window.clearTimeout(timer);
    previewTimers.delete(cardNode);
    if (preview) {
      preview.pause();
      preview.removeAttribute('src');
      preview.remove();
      preview = null;
    }
  };

  cardNode.addEventListener('mouseenter', () => {
    if (!getSettings().hoverPreview) return;
    if (window.matchMedia('(hover: none)').matches) return;
    const timer = window.setTimeout(() => {
      if (!video.sources?.[0]?.src) return;
      preview = document.createElement('video');
      preview.muted = true;
      preview.playsInline = true;
      preview.preload = 'metadata';
      preview.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:#000';
      preview.src = video.sources[0].src;
      preview.addEventListener('error', () => {
        preview?.remove();
        preview = null;
      });
      preview.play().catch(() => { /* autoplay blocked: keep the poster */ });
      thumb.append(preview);
    }, CONFIG.hoverDelay);
    previewTimers.set(cardNode, timer);
  });

  cardNode.addEventListener('mouseleave', stop);
  cardNode.addEventListener('blur', stop);
}

/* ---------------- hero ---------------- */

function renderHero() {
  const hero = $('#hero');
  if (!hero) return;
  const featured = allVideos().find((video) => video.featured) || allVideos()[0];
  const show = state.view === 'home' && featured;
  hero.hidden = !show;
  if (!show) return;

  hero.innerHTML = '';
  const copy = el('div', { class: 'hero-copy' });
  copy.innerHTML =
    `<span class="hero-eyebrow">${icon('star')} Featured</span>` +
    `<h2>${featured.title}</h2>` +
    `<p class="hero-desc">${featured.description}</p>` +
    `<div class="hero-meta">${formatViews(featured.views)}<span class="dot"></span>` +
    `${formatDate(featured.publishedAt)}<span class="dot"></span>${formatDuration(featured.duration)}` +
    `<span class="pill">${featured.category}</span></div>`;

  const actions = el('div', { class: 'hero-actions' });
  const play = el('button', {
    class: 'btn btn-primary',
    html: `${icon('play')}<span>Play now</span>`,
    attrs: { type: 'button' }
  });
  play.addEventListener('click', () => emit('player:open', { id: featured.id }));
  const queue = el('button', {
    class: 'btn btn-ghost',
    html: `${icon('plus')}<span>Add to queue</span>`,
    attrs: { type: 'button' }
  });
  queue.addEventListener('click', () => emit('queue:add', { id: featured.id }));
  const save = el('button', {
    class: `btn btn-ghost ${isSaved(featured.id) ? 'is-on' : ''}`.trim(),
    html: `${icon('bookmark')}<span>${isSaved(featured.id) ? 'Saved' : 'Watch later'}</span>`,
    attrs: { type: 'button' }
  });
  save.addEventListener('click', () => {
    emit('library:save', { id: featured.id });
    save.innerHTML = `${icon('bookmark')}<span>${isSaved(featured.id) ? 'Saved' : 'Watch later'}</span>`;
  });
  actions.append(play, queue, save);
  copy.append(actions);

  const art = el('div', { class: 'hero-art' });
  art.innerHTML = fallbackPoster(featured, false).outerHTML + posterMarkup(featured) +
    `<span class="pill-float">${icon('play')} ${formatDuration(featured.duration)}</span>`;
  art.style.cursor = 'pointer';
  art.addEventListener('click', () => emit('player:open', { id: featured.id }));

  hero.append(copy, art);
}

/* ---------------- history view ---------------- */

function renderHistory() {
  const grid = $('#videoGrid');
  clear(grid);
  grid.classList.remove('is-list');

  const entries = historyEntries();
  if (entries.length === 0) {
    showEmpty('Nothing watched yet', 'Videos you open appear here with your position.', 'Browse videos', 'home');
    return;
  }
  hideEmpty();

  const groups = new Map();
  for (const entry of entries) {
    const date = new Date(entry.at);
    const key = date.toDateString();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }

  for (const [day, list] of groups) {
    const section = el('section', { class: 'history-day', style: { gridColumn: '1 / -1' } });
    section.append(el('h2', { text: day === new Date().toDateString() ? 'Today' : formatDate(day) }));

    for (const entry of list) {
      const video = state.byId.get(entry.id);
      if (!video) continue;
      const row = el('div', { class: 'history-row' });
      row.innerHTML =
        `<span class="mini-thumb">${posterMarkup(video)}<span class="mini-dur">${formatDuration(video.duration)}</span></span>` +
        `<span class="history-text"><strong>${video.title}</strong>` +
        `<span class="muted small">${formatViews(video.views)} · ${video.category}</span>` +
        `<time datetime="${new Date(entry.at).toISOString()}">${formatRelative(entry.at)}</time></span>`;

      const play = el('button', {
        class: 'btn btn-ghost tiny-btn',
        html: `${icon('play')}<span>Resume</span>`,
        attrs: { type: 'button' }
      });
      play.addEventListener('click', () => emit('player:open', { id: video.id }));

      const remove = el('button', {
        class: 'icon-btn tiny',
        html: icon('x'),
        attrs: { type: 'button', 'aria-label': `Remove ${video.title} from history` }
      });
      remove.addEventListener('click', () => removeFromHistory(video.id));

      row.append(play, remove);
      section.append(row);
    }
    grid.append(section);
  }
}

/* ---------------- empty state ---------------- */

function showEmpty(title, text, actionLabel, actionView) {
  const empty = $('#emptyState');
  if (!empty) return;
  empty.hidden = false;
  $('#emptyTitle').textContent = title;
  $('#emptyText').textContent = text;
  const action = $('#emptyAction');
  if (actionLabel && actionView) {
    action.hidden = false;
    action.textContent = actionLabel;
    action.onclick = () => {
      window.location.hash = `#/${actionView}`;
    };
  } else {
    action.hidden = true;
  }
}

function hideEmpty() {
  const empty = $('#emptyState');
  if (empty) empty.hidden = true;
}

/* ---------------- main render ---------------- */

function renderCollection(playlist) {
  const actions = $('#collectionActions');
  if (!actions) return;
  clear(actions);
  actions.hidden = !playlist;
  if (!playlist) return;

  const playAll = el('button', {
    class: 'btn btn-primary tiny-btn',
    html: `${icon('play')}<span>Play all</span>`,
    attrs: { type: 'button' }
  });
  playAll.addEventListener('click', () => {
    const first = playlistVideos(playlist)[0];
    if (first) emit('player:open', { id: first.id });
    else toast('This playlist is empty.', { type: 'info' });
  });
  actions.append(playAll);
}

export function render({ resetPage = true } = {}) {
  if (state.loading && allVideos().length === 0) return;
  const grid = $('#videoGrid');
  if (!grid) return;

  renderHero();

  if (state.view === 'history') {
    $('#collectionTitle').textContent = 'Watch history';
    $('#collectionMeta').textContent = `${historyEntries().length} entries`;
    $('#loadMoreWrap').hidden = true;
    renderCollection(null);
    renderHistory();
    return;
  }

  const data = viewData();
  if (resetPage) page = 1;
  lastItems = data.items;

  $('#collectionTitle').textContent = data.title;
  const total = data.items.length;
  $('#collectionMeta').textContent = total === 1 ? '1 video' : `${total} videos`;
  renderCollection(data.playlist || null);

  const layout = getFilters().layout;
  grid.classList.toggle('is-list', layout === 'list');

  clear(grid);
  if (total === 0) {
    const messages = {
      continue: ['Nothing to continue', 'Open a video and it will show up here.', 'Browse videos', 'home'],
      liked: ['No liked videos', 'Tap the heart on a video to keep it here.', 'Browse videos', 'home'],
      saved: ['Watch later is empty', 'Save a video to watch it later.', 'Browse videos', 'home'],
      offline: ['No videos saved offline', 'Use "Save offline" on a video to keep it on this device.', 'Browse videos', 'home'],
      playlist: ['This playlist is empty', 'Add videos from any card menu.', 'Browse videos', 'home'],
      home: ['No videos found', 'Try a different search or category.', null, null]
    };
    const [title, text, label, view] = messages[state.view] || messages.home;
    showEmpty(title, text, label, view);
    $('#loadMoreWrap').hidden = true;
    return;
  }
  hideEmpty();

  const visible = data.items.slice(0, page * CONFIG.pageSize);
  const fragment = document.createDocumentFragment();
  for (const video of visible) fragment.append(card(video));
  grid.append(fragment);

  $('#loadMoreWrap').hidden = visible.length >= total;
  observeSentinel();
}

function observeSentinel() {
  const sentinel = $('#gridSentinel');
  if (!sentinel) return;
  observer?.disconnect();
  observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    const shown = page * CONFIG.pageSize;
    if (shown < lastItems.length) {
      page += 1;
      render({ resetPage: false });
    }
  }, { rootMargin: '400px' });
  observer.observe(sentinel);
}

export function initGallery() {
  $('#loadMoreBtn')?.addEventListener('click', () => {
    page += 1;
    render({ resetPage: false });
  });

  on('data:ready', () => render());
  on('filters:change', () => render());
  on('route:change', () => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    render();
  });
  on('history:change', () => {
    if (state.view === 'history' || state.view === 'continue') render();
  });
  on('library:change', () => render());
  on('playlists:change', () => {
    if (state.view === 'playlist') render();
  });
  on('offline:change', () => {
    if (state.view === 'offline') render();
  });
  on('player:loaded', () => {
    document.querySelectorAll('.card').forEach((node) => {
      node.classList.toggle('is-playing', node.dataset.id === state.current?.id);
    });
  });

  emit('gallery:ready');
  return { render };
}

export function relatedMarkup(video) {
  return relatedTo(video, 8).map((item) => `
    <li><button class="mini-row" type="button" data-related="${item.id}">
      <span class="mini-thumb">${posterMarkup(item)}<span class="mini-dur">${formatDuration(item.duration)}</span></span>
      <span class="mini-text"><strong>${item.title}</strong><span>${item.author.name}</span></span>
    </button></li>`).join('');
}
