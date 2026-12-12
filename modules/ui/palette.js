/**
 * ui/palette.js
 * Command palette: search every video and run common commands from the
 * keyboard (Ctrl+K or Cmd+K).
 */

import { $, el, clear, escapeHtml } from '../core/dom.js';
import { emit, on, state } from '../core/state.js';
import { searchLibrary } from '../data/videos.js';
import { formatDuration, formatViews } from '../core/format.js';
import { icon } from './icons.js';
import { go } from '../app/router.js';
import { openSettings, toggleTheme } from '../features/settings.js';

const VIEW_COMMANDS = [
  { id: 'view-home', label: 'Browse all videos', hint: 'View', icon: 'grid', run: () => go('home') },
  { id: 'view-continue', label: 'Continue watching', hint: 'View', icon: 'clock', run: () => go('continue') },
  { id: 'view-liked', label: 'Liked videos', hint: 'View', icon: 'heart', run: () => go('liked') },
  { id: 'view-saved', label: 'Watch later', hint: 'View', icon: 'bookmark', run: () => go('saved') },
  { id: 'view-offline', label: 'Saved offline', hint: 'View', icon: 'download', run: () => go('offline') },
  { id: 'view-history', label: 'Watch history', hint: 'View', icon: 'history', run: () => go('history') },
  { id: 'theme', label: 'Switch theme', hint: 'Appearance', icon: 'moon', run: () => toggleTheme() },
  { id: 'settings', label: 'Open settings', hint: 'App', icon: 'settings', run: () => openSettings() },
  { id: 'shortcuts', label: 'Keyboard shortcuts', hint: 'Help', icon: 'command', run: () => emit('shortcuts:open') },
  {
    id: 'random',
    label: 'Play a random video',
    hint: 'Fun',
    icon: 'refresh',
    run: () => {
      const pool = state.videos;
      if (!pool.length) return;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      emit('player:open', { id: pick.id });
    }
  }
];

let items = [];
let activeIndex = 0;
let visible = false;

function buildItems(query) {
  const needle = query.trim().toLowerCase();
  const commands = VIEW_COMMANDS.filter((command) =>
    !needle || command.label.toLowerCase().includes(needle) || command.hint.toLowerCase().includes(needle));

  const videos = (needle ? searchLibrary(query) : state.videos.slice(0, 8)).slice(0, 24)
    .map((video) => ({
      id: `video-${video.id}`,
      label: video.title,
      hint: `${video.author.name} · ${formatDuration(video.duration)}`,
      icon: 'play',
      video,
      run: () => emit('player:open', { id: video.id })
    }));

  return [...commands, ...videos];
}

function renderList() {
  const list = $('#paletteList');
  if (!list) return;
  clear(list);

  if (items.length === 0) {
    list.append(el('li', { class: 'palette-empty', text: 'No results. Try another word.' }));
    return;
  }

  items.forEach((item, index) => {
    const node = el('li', { attrs: { role: 'option', 'aria-selected': String(index === activeIndex) } });
    const button = el('button', {
      class: 'palette-item',
      attrs: { type: 'button', 'aria-selected': String(index === activeIndex) },
      html: `${icon(item.video ? 'play' : item.icon)}<span>${escapeHtml(item.label)}</span>` +
        `<small>${escapeHtml(item.video ? formatViews(item.video.views) : item.hint)}</small>`
    });
    button.addEventListener('click', () => runItem(item));
    button.addEventListener('mousemove', () => {
      if (activeIndex === index) return;
      activeIndex = index;
      renderList();
    });
    node.append(button);
    list.append(node);
  });

  list.children[activeIndex]?.scrollIntoView({ block: 'nearest' });
}

function runItem(item) {
  close();
  item?.run?.();
}

function open() {
  const root = $('#palette');
  const input = $('#paletteInput');
  if (!root || !input) return;
  visible = true;
  root.hidden = false;
  root.setAttribute('aria-hidden', 'false');
  document.body.classList.add('is-locked');
  input.value = '';
  activeIndex = 0;
  items = buildItems('');
  renderList();
  window.setTimeout(() => input.focus(), 20);
}

function close() {
  const root = $('#palette');
  if (!root || !visible) return;
  visible = false;
  root.hidden = true;
  root.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('is-locked');
}

function move(delta) {
  if (items.length === 0) return;
  activeIndex = (activeIndex + delta + items.length) % items.length;
  renderList();
}

export function initPalette() {
  const root = $('#palette');
  const input = $('#paletteInput');
  if (!root || !input) return;

  input.addEventListener('input', () => {
    items = buildItems(input.value);
    activeIndex = 0;
    renderList();
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      move(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      move(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      runItem(items[activeIndex]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  });

  root.addEventListener('click', (event) => {
    if (event.target === root) close();
  });

  $('#paletteBtn')?.addEventListener('click', open);
  on('palette:open', open);
  on('palette:toggle', () => (visible ? close() : open()));
  on('shortcuts:open', () => import('../features/keyboard.js').then(({ openShortcuts }) => openShortcuts()));

  emit('palette:ready');
}
