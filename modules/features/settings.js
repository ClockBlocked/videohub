/**
 * features/settings.js
 * Player and app preferences. Stored under "videohub.settings".
 */

import { CONFIG, STORAGE_KEYS } from '../core/config.js';
import { $, el } from '../core/dom.js';
import { store } from '../core/store.js';
import { emit } from '../core/state.js';
import { toast } from '../ui/toast.js';
import { openModal, openConfirm } from '../ui/modal.js';
import { reloadWithSettings } from '../data/videos.js';
import { icon } from '../ui/icons.js';
import { formatBytes } from '../core/format.js';

let cache = null;

const THEME_COLORS = { dark: '#0f0e17', light: '#f7f7fb' };

export function getSettings() {
  if (cache) return cache;
  const stored = store.get(STORAGE_KEYS.settings, {}) || {};
  const prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
  cache = {
    ...CONFIG.defaultSettings,
    theme: prefersLight ? 'light' : 'dark',
    ...stored
  };
  return cache;
}

export function setSetting(key, value) {
  cache = { ...getSettings(), [key]: value };
  store.set(STORAGE_KEYS.settings, cache);
  emit('settings:change', { key, value });
  return value;
}

export function applyTheme(theme = getSettings().theme) {
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_COLORS[theme] || THEME_COLORS.dark);
  const toggle = $('#themeToggle');
  toggle?.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
}

export function toggleTheme() {
  const next = getSettings().theme === 'dark' ? 'light' : 'dark';
  setSetting('theme', next);
  applyTheme(next);
  return next;
}

export function applyCaptionSize(size = getSettings().captionSize) {
  document.documentElement.style.setProperty('--caption-size', `${size}%`);
}

function switchRow(key, title, description) {
  const button = el('button', {
    class: 'switch',
    attrs: {
      type: 'button',
      role: 'switch',
      'aria-checked': String(Boolean(getSettings()[key])),
      'aria-label': title
    }
  });
  button.addEventListener('click', () => {
    const next = !getSettings()[key];
    setSetting(key, next);
    button.setAttribute('aria-checked', String(next));
    if (key === 'ambient') emit('player:ambient', next);
  });
  return row(title, description, button);
}

function row(title, description, control) {
  const text = el('div', { class: 'setting-text', html: `<span class="setting-title">${title}</span><span class="setting-desc">${description}</span>` });
  return el('div', { class: 'setting' }, text, el('div', { class: 'setting-control' }, control));
}

function selectRow(key, title, description, options, onChange) {
  const select = el('select', { class: 'select-sm', attrs: { 'aria-label': title } });
  for (const option of options) {
    select.append(el('option', {
      value: option.value,
      text: option.label,
      attrs: { selected: String(getSettings()[key]) === String(option.value) }
    }));
  }
  select.addEventListener('change', () => {
    setSetting(key, select.value);
    onChange?.(select.value);
  });
  return row(title, description, select);
}

export function openSettings() {
  const body = el('div');

  /* --- Playback --- */
  body.append(el('h3', { class: 'section-title', text: 'Playback' }));
  body.append(switchRow('autoplay', 'Autoplay', 'Start playing as soon as a video opens.'));
  body.append(switchRow('resume', 'Resume where you stopped', 'Continue from your last position.'));
  body.append(switchRow('loop', 'Loop video', 'Repeat the current video.'));
  body.append(switchRow('upNext', 'Up next countdown', 'Play the next queued video automatically.'));

  /* --- Display --- */
  body.append(el('h3', { class: 'section-title', text: 'Display' }));
  body.append(selectRow('theme', 'Theme', 'Dark or light interface.', [
    { value: 'dark', label: 'Dark' },
    { value: 'light', label: 'Light' }
  ], (value) => applyTheme(value)));
  body.append(selectRow('layout', 'Gallery layout', 'Cards in a grid, or one row per video.', [
    { value: 'grid', label: 'Grid' },
    { value: 'list', label: 'List' }
  ], (value) => emit('filters:layout', value)));
  body.append(switchRow('ambient', 'Ambient glow', 'Light the player background from the poster.'));
  body.append(switchRow('hoverPreview', 'Hover preview', 'Play a silent preview on hover.'));

  /* --- Captions --- */
  body.append(el('h3', { class: 'section-title', text: 'Captions' }));
  body.append(switchRow('captionsOn', 'Captions on by default', 'Show subtitle tracks when a video has them.'));
  body.append(selectRow('captionSize', 'Caption size', 'Text size of the captions.', CONFIG.captionSizes, (value) =>
    applyCaptionSize(Number(value))));

  /* --- Source --- */
  body.append(el('h3', { class: 'section-title', text: 'Video source' }));
  const baseInput = el('input', {
    class: 'text-input',
    attrs: { type: 'url', id: 'setR2Base', placeholder: CONFIG.defaultSourceBase, spellcheck: 'false' }
  });
  baseInput.value = getSettings().sourceBase || '';
  const baseRow = el('div', { class: 'field' },
    el('label', { text: 'Video base URL', attrs: { for: 'setR2Base' } }),
    baseInput,
    el('p', { class: 'modal-note', text: 'Leave empty to use the library default. Files are read as base + id + extension.' })
  );
  const saveBase = el('button', {
    class: 'btn btn-ghost', text: 'Apply', attrs: { type: 'button' }
  });
  saveBase.addEventListener('click', () => {
    const value = baseInput.value.trim();
    setSetting('sourceBase', value);
    const changed = reloadWithSettings();
    if (changed) emit('data:ready');
    toast(value ? 'Video source updated.' : 'Using the library default source.', { type: 'ok' });
  });
  body.append(baseRow, el('div', { class: 'row-end' }, saveBase));

  /* --- Data --- */
  body.append(el('h3', { class: 'section-title', text: 'Your data' }));
  const clearHistory = el('button', { class: 'btn btn-ghost', text: 'Clear history', attrs: { type: 'button' } });
  clearHistory.addEventListener('click', async () => {
    const yes = await openConfirm({
      title: 'Clear watch history?',
      message: 'This removes your positions, progress and history. Likes and playlists are kept.',
      confirmLabel: 'Clear history',
      danger: true
    });
    if (!yes) return;
    store.remove(STORAGE_KEYS.history);
    store.remove(STORAGE_KEYS.positions);
    emit('history:change');
    toast('History cleared.', { type: 'ok' });
  });

  const resetAll = el('button', { class: 'btn btn-ghost', text: 'Reset everything', attrs: { type: 'button' } });
  resetAll.addEventListener('click', async () => {
    const yes = await openConfirm({
      title: 'Reset all local data?',
      message: 'Likes, playlists, history, settings and saved videos are removed from this device.',
      confirmLabel: 'Reset',
      danger: true
    });
    if (!yes) return;
    for (const key of Object.values(STORAGE_KEYS)) store.remove(key);
    window.location.hash = '#/home';
    window.location.reload();
  });

  body.append(row('Watch history', 'Positions and videos you have opened.', el('div', { class: 'setting-control' }, clearHistory)));
  body.append(row('Local data', 'Everything VideoHub stores on this device.', el('div', { class: 'setting-control' }, resetAll)));

  /* --- Storage --- */
  body.append(el('h3', { class: 'section-title', text: 'Storage' }));
  const storageInfo = el('p', { class: 'modal-note', text: 'Checking storage…' });
  body.append(storageInfo);

  const persistBtn = el('button', { class: 'btn btn-ghost', text: 'Keep data on this device', attrs: { type: 'button' } });
  persistBtn.addEventListener('click', async () => {
    if (!navigator.storage?.persist) {
      toast('This browser cannot request persistent storage.', { type: 'warn' });
      return;
    }
    const granted = await navigator.storage.persist();
    toast(granted ? 'Storage is now persistent.' : 'The browser kept normal storage.', { type: granted ? 'ok' : 'warn' });
  });
  body.append(el('div', { class: 'row-end' }, persistBtn));

  (async () => {
    if (!navigator.storage?.estimate) {
      storageInfo.textContent = 'This browser does not report storage use.';
      return;
    }
    try {
      const { usage = 0, quota = 0 } = await navigator.storage.estimate();
      const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
      storageInfo.textContent = `${formatBytes(usage)} used of about ${formatBytes(quota)} available.` +
        (persisted ? ' Storage is persistent.' : ' Storage can be cleared by the browser.');
    } catch {
      storageInfo.textContent = 'Storage use is not available.';
    }
  })();

  const pwaNote = el('div', {
    class: 'about-list',
    html: `<p class="modal-note">${icon('download')} Install VideoHub from the browser menu or the Install button for offline use.</p>`
  });
  body.append(pwaNote);

  const modal = openModal({
    title: 'Settings',
    body,
    size: 'is-wide',
    footer: el('button', {
      class: 'btn btn-primary',
      text: 'Done',
      attrs: { type: 'button' },
      on: { click: () => modal.close() }
    })
  });
}

export function initSettings() {
  applyTheme();
  applyCaptionSize();
  $('#themeToggle')?.addEventListener('click', toggleTheme);
  $('#settingsBtn')?.addEventListener('click', openSettings);

  const saved = getSettings().layout;
  if (saved) emit('filters:layout', saved);

  emit('settings:ready');
}
