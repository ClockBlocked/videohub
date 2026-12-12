/**
 * features/playlists.js
 * Create, rename and delete playlists; add or remove videos.
 */

import { STORAGE_KEYS } from '../core/config.js';
import { $, el, clear } from '../core/dom.js';
import { store } from '../core/store.js';
import { emit, on, state } from '../core/state.js';
import { toast } from '../ui/toast.js';
import { openModal, openConfirm } from '../ui/modal.js';
import { icon } from '../ui/icons.js';
import { uid } from '../core/utils.js';

function load() {
  const value = store.get(STORAGE_KEYS.playlists, []);
  return Array.isArray(value) ? value : [];
}

function save(list) {
  store.set(STORAGE_KEYS.playlists, list);
  emit('playlists:change', list);
  renderSidebar();
}

export const getPlaylists = () => load();
export const getPlaylist = (id) => load().find((playlist) => playlist.id === id) || null;
export const playlistCount = () => load().length;

export function createPlaylist(name) {
  const clean = String(name || '').trim().slice(0, 48);
  if (!clean) return null;
  const playlists = load();
  if (playlists.some((item) => item.name.toLowerCase() === clean.toLowerCase())) {
    toast('A playlist with that name exists.', { type: 'warn' });
    return null;
  }
  const playlist = { id: uid('pl'), name: clean, createdAt: Date.now(), ids: [] };
  save([...playlists, playlist]);
  toast(`Playlist "${clean}" created.`, { type: 'ok' });
  return playlist;
}

export function renamePlaylist(id, name) {
  const clean = String(name || '').trim().slice(0, 48);
  if (!clean) return;
  save(load().map((playlist) => playlist.id === id ? { ...playlist, name: clean } : playlist));
}

export function deletePlaylist(id) {
  save(load().filter((playlist) => playlist.id !== id));
  toast('Playlist deleted.', { type: 'info' });
}

export function addToPlaylist(playlistId, videoId) {
  save(load().map((playlist) => {
    if (playlist.id !== playlistId) return playlist;
    if (playlist.ids.includes(videoId)) return playlist;
    return { ...playlist, ids: [...playlist.ids, videoId] };
  }));
}

export function removeFromPlaylist(playlistId, videoId) {
  save(load().map((playlist) => playlist.id === playlistId
    ? { ...playlist, ids: playlist.ids.filter((id) => id !== videoId) }
    : playlist));
}

export function playlistsWithVideo(videoId) {
  return load().filter((playlist) => playlist.ids.includes(videoId));
}

function renderSidebar() {
  const nav = $('#playlistNav');
  if (!nav) return;
  clear(nav);
  const playlists = load();
  if (playlists.length === 0) {
    nav.append(el('p', { class: 'sidebar-note', text: 'No playlists yet. Use + to add one.' }));
    return;
  }
  for (const playlist of playlists) {
    nav.append(el('a', {
      class: 'nav-item',
      href: `#/playlist/${playlist.id}`,
      dataset: { view: 'playlist', playlist: playlist.id },
      html: `${icon('playlist')}<span>${playlist.name}</span><em class="nav-count">${playlist.ids.length}</em>`
    }));
  }
  emit('nav:rendered');
}

export function openPlaylistPicker(video) {
  if (!video) return;
  const list = el('div', { class: 'pick-list' });

  const build = () => {
    clear(list);
    const playlists = load();
    if (playlists.length === 0) {
      list.append(el('p', { class: 'modal-note', text: 'Create your first playlist below.' }));
    }
    for (const playlist of playlists) {
      const has = playlist.ids.includes(video.id);
      const row = el('button', {
        class: `pick-row ${has ? 'is-on' : ''}`.trim(),
        attrs: { type: 'button' },
        html: `${icon(has ? 'check' : 'playlist')}<span>${playlist.name}</span>` +
          `<span class="pick-count">${playlist.ids.length}</span>`
      });
      row.addEventListener('click', () => {
        if (has) removeFromPlaylist(playlist.id, video.id);
        else addToPlaylist(playlist.id, video.id);
        toast(has ? `Removed from "${playlist.name}".` : `Added to "${playlist.name}".`, { type: 'ok' });
        build();
      });
      list.append(row);
    }
  };
  build();

  const input = el('input', {
    class: 'text-input',
    attrs: { type: 'text', placeholder: 'New playlist name', maxlength: 48, 'aria-label': 'New playlist name', 'data-autofocus': true }
  });
  const create = el('button', { class: 'btn btn-primary', text: 'Create', attrs: { type: 'button' } });
  create.addEventListener('click', () => {
    if (createPlaylist(input.value)) {
      input.value = '';
      build();
    }
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      create.click();
    }
  });

  openModal({
    title: 'Save to playlist',
    body: el('div', {}, list, el('h3', { class: 'section-title', text: 'New playlist' }), el('div', { class: 'share-row' }, input, create)),
    size: 'is-narrow'
  });
}

export function openPlaylistManager() {
  const body = el('div');
  const list = el('div', { class: 'pick-list' });

  const build = () => {
    clear(list);
    const playlists = load();
    if (playlists.length === 0) {
      list.append(el('p', { class: 'modal-note', text: 'No playlists yet.' }));
    }
    for (const playlist of playlists) {
      const row = el('div', { class: 'pick-row' });
      row.append(
        el('span', { html: icon('playlist') }),
        el('span', { text: playlist.name }),
        el('span', { class: 'pick-count', text: `${playlist.ids.length} videos` }),
        el('button', {
          class: 'btn btn-ghost tiny-btn',
          html: `${icon('edit')}`,
          attrs: { type: 'button', 'aria-label': `Rename ${playlist.name}` },
          on: {
            click: () => {
              const next = window.prompt('Playlist name', playlist.name);
              if (next) {
                renamePlaylist(playlist.id, next);
                build();
              }
            }
          }
        }),
        el('button', {
          class: 'btn btn-ghost tiny-btn',
          html: `${icon('trash')}`,
          attrs: { type: 'button', 'aria-label': `Delete ${playlist.name}` },
          on: {
            click: async () => {
              const yes = await openConfirm({
                title: 'Delete playlist?',
                message: `"${playlist.name}" will be removed. Videos stay in the gallery.`,
                confirmLabel: 'Delete',
                danger: true
              });
              if (yes) {
                deletePlaylist(playlist.id);
                build();
              }
            }
          }
        })
      );
      list.append(row);
    }
  };
  build();

  const input = el('input', {
    class: 'text-input',
    attrs: { type: 'text', placeholder: 'Playlist name', maxlength: 48, 'aria-label': 'Playlist name' }
  });
  const create = el('button', { class: 'btn btn-primary', text: 'Create', attrs: { type: 'button' } });
  create.addEventListener('click', () => {
    if (createPlaylist(input.value)) {
      input.value = '';
      build();
    }
  });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    create.click();
  });

  body.append(list, el('div', { class: 'share-row' }, input, create));
  openModal({ title: 'Your playlists', body, size: 'is-narrow' });
}

export function initPlaylists() {
  renderSidebar();
  $('#newPlaylistBtn')?.addEventListener('click', openPlaylistManager);
  on('playlists:change', renderSidebar);
  on('data:ready', renderSidebar);
  on('app:refresh', renderSidebar);
  return { render: renderSidebar };
}

export function playlistVideos(playlist) {
  if (!playlist) return [];
  return playlist.ids.map((id) => state.byId.get(id)).filter(Boolean);
}
