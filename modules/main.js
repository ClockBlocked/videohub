/**
 * modules/main.js
 * Boot order: settings and theme first, then features, then data, then the
 * router. Every feature registers its own listeners during init.
 */

import { $, el } from './core/dom.js';
import { emit, on, state } from './core/state.js';
import { loadVideos } from './data/videos.js';
import { initSettings } from './features/settings.js';
import { initFilters } from './features/filters.js';
import { initHistory } from './features/history.js';
import { initLibrary } from './features/library.js';
import { initPlaylists } from './features/playlists.js';
import { initQueue } from './features/queue.js';
import { initComments } from './features/comments.js';
import { initShare } from './features/share.js';
import { initOfflineMedia } from './features/offline-media.js';
import { initMiniPlayer } from './features/mini-player.js';
import { initPlayer } from './features/player.js';
import { initKeyboard, openShortcuts } from './features/keyboard.js';
import { initPalette } from './ui/palette.js';
import { initPwa } from './features/pwa.js';
import { initGallery } from './features/gallery.js';
import { startRouter, go } from './app/router.js';
import { toast } from './ui/toast.js';
import { openModal } from './ui/modal.js';
import { icon } from './ui/icons.js';
import { CONFIG } from './core/config.js';

function initSidebar() {
  const sidebar = $('#sidebar');
  const toggle = $('#sidebarToggle');
  if (!sidebar || !toggle) return;

  const setOpen = (open) => {
    sidebar.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
  };

  toggle.addEventListener('click', () => setOpen(!sidebar.classList.contains('is-open')));
  sidebar.addEventListener('click', (event) => {
    if (event.target.closest('a[href^="#/"]')) setOpen(false);
  });
  document.addEventListener('click', (event) => {
    if (window.innerWidth > 820) return;
    if (sidebar.contains(event.target) || toggle.contains(event.target)) return;
    setOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && sidebar.classList.contains('is-open')) setOpen(false);
  });
}

function initScrollTop() {
  const button = $('#scrollTop');
  if (!button) return;
  const update = () => {
    button.classList.toggle('is-visible', window.scrollY > 600);
  };
  window.addEventListener('scroll', update, { passive: true });
  update();
  button.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
}

function initAbout() {
  $('#aboutBtn')?.addEventListener('click', () => {
    openModal({
      title: 'About VideoHub',
      body: el('div', {
        class: 'about-list',
        innerHTML: `
          <div class="about-brand">
            <span class="brand-mark">${icon('play')}</span>
            <div><strong>VideoHub</strong><br><span class="small muted">Gallery + Player · v${CONFIG.version}</span></div>
          </div>
          <p>A small, installable video gallery. It works offline after the first visit.</p>
          <ul>
            <li>${icon('check')} Library lives in <code>data/videos.json</code></li>
            <li>${icon('check')} Styles in <code>styles/</code>, logic in <code>modules/</code></li>
            <li>${icon('check')} Likes, playlists and history stay on your device</li>
            <li>${icon('check')} Keyboard: press <kbd>?</kbd> at any time</li>
          </ul>
          <p class="modal-note">Shortcuts: <kbd>?</kbd> · Settings: <kbd>S</kbd> · Palette: <kbd>Ctrl</kbd> <kbd>K</kbd></p>`
      }),
      footer: el('button', {
        class: 'btn btn-primary',
        text: 'Close',
        attrs: { type: 'button' },
        on: { click: () => document.querySelector('.modal-backdrop')?.querySelector('button.icon-btn')?.click() }
      })
    });
  });
  $('#shortcutsBtn')?.addEventListener('click', openShortcuts);
  $('#paletteBtn')?.addEventListener('click', () => emit('palette:open'));
}

function showLoadError(message) {
  const grid = $('#videoGrid');
  const empty = $('#emptyState');
  if (!grid || !empty) return;
  grid.textContent = '';
  empty.hidden = false;
  $('#emptyTitle').textContent = 'The library did not load';
  $('#emptyText').textContent = `${message}. Check your connection, then try again.`;
  const action = $('#emptyAction');
  action.hidden = false;
  action.textContent = 'Try again';
  action.onclick = () => window.location.reload();
}

async function boot() {
  initSettings();
  initPwa();

  initMiniPlayer();
  initPlayer();
  initQueue();
  initComments();
  initShare();
  initPlaylists();
  initOfflineMedia();
  initLibrary();
  initFilters();
  initHistory();
  initGallery();
  initKeyboard();
  initPalette();

  initSidebar();
  initScrollTop();
  initAbout();

  on('settings:change', ({ key }) => {
    if (key === 'theme') document.dispatchEvent(new CustomEvent('videohub:theme'));
  });

  try {
    await loadVideos();
    emit('data:ready');
  } catch (error) {
    showLoadError(error.message || 'Request failed');
    toast('Could not load the video library.', { type: 'error' });
  }

  startRouter();

  if (!state.videos.length) go('home');

  console.info(`[VideoHub] v${CONFIG.version} ready · ${state.videos.length} videos`);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
