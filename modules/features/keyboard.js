/**
 * features/keyboard.js
 * Global shortcuts. Player keys only act while the theater or mini player
 * is open; form fields keep their normal typing behaviour.
 */

import { emit, state } from '../core/state.js';
import { el } from '../core/dom.js';
import { isTypingTarget } from '../core/utils.js';
import { openModal } from '../ui/modal.js';
import { toggleTheme, openSettings } from './settings.js';
import {
  closeTheater,
  isOpen,
  seekBy,
  toggleFullscreen,
  toggleMute,
  togglePiP,
  togglePlay
} from './player.js';

const SHORTCUTS = [
  { keys: ['Space', 'K'], label: 'Play or pause' },
  { keys: ['J'], label: 'Back 10 seconds' },
  { keys: ['L'], label: 'Forward 10 seconds' },
  { keys: ['←', '→'], label: 'Seek 5 seconds' },
  { keys: ['M'], label: 'Mute or unmute' },
  { keys: ['F'], label: 'Fullscreen' },
  { keys: ['C'], label: 'Captions on or off' },
  { keys: ['B'], label: 'A-B loop' },
  { keys: ['P'], label: 'Picture in picture' },
  { keys: ['I'], label: 'Mini player' },
  { keys: ['N'], label: 'Play next' },
  { keys: ['- / +'], label: 'Playback speed' },
  { keys: ['0-9'], label: 'Jump to 0-90%' },
  { keys: ['Esc'], label: 'Close player or dialog' },
  { keys: ['Ctrl', 'K'], label: 'Command palette' },
  { keys: ['/'], label: 'Focus search' },
  { keys: ['?'], label: 'This list' },
  { keys: ['T'], label: 'Switch theme' },
  { keys: ['S'], label: 'Open settings' },
  { keys: ['H'], label: 'Go to home' }
];

export function openShortcuts() {
  const list = el('div', { class: 'shortcut-list' });
  for (const shortcut of SHORTCUTS) {
    const row = el('div', { class: 'shortcut-row' });
    row.append(el('span', { text: shortcut.label }));
    const keys = el('span', { class: 'shortcut-keys' });
    for (const key of shortcut.keys) keys.append(el('kbd', { text: key }));
    row.append(keys);
    list.append(row);
  }

  openModal({
    title: 'Keyboard shortcuts',
    body: list,
    size: 'is-narrow'
  });
}

function handlePlayerKey(event) {
  const key = event.key.toLowerCase();
  switch (key) {
    case ' ':
    case 'k':
      event.preventDefault();
      togglePlay();
      return true;
    case 'j':
      seekBy(-10);
      return true;
    case 'l':
      seekBy(10);
      return true;
    case 'arrowleft':
      seekBy(-5);
      return true;
    case 'arrowright':
      seekBy(5);
      return true;
    case 'arrowup':
      emit('player:volume', { delta: 0.05 });
      return true;
    case 'arrowdown':
      emit('player:volume', { delta: -0.05 });
      return true;
    case 'm':
      toggleMute();
      return true;
    case 'f':
      toggleFullscreen();
      return true;
    case 'c':
      emit('player:captions');
      return true;
    case 'b':
      emit('player:ab');
      return true;
    case 'p':
      togglePiP();
      return true;
    case 'i':
      emit('player:mini');
      return true;
    case 'n':
      emit('player:next');
      return true;
    case '-':
      emit('player:slower');
      return true;
    case '+':
    case '=':
      emit('player:faster');
      return true;
    default:
      if (/^[0-9]$/.test(key)) {
        const player = document.querySelector('#player');
        if (player?.duration) player.currentTime = (Number(key) / 10) * player.duration;
        return true;
      }
      return false;
  }
}

export function initKeyboard() {
  document.addEventListener('keydown', (event) => {
    const typing = isTypingTarget(event.target);
    const paletteOpen = !document.querySelector('#palette')?.hidden;

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      emit('palette:toggle');
      return;
    }

    if (event.key === 'Escape') {
      if (event.ctrlKey || isTypingTarget(event.target)) return;
      if (paletteOpen) return;
      if (document.querySelector('.modal-backdrop')) return;
      if (isOpen() && !document.fullscreenElement) closeTheater();
      return;
    }

    if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (paletteOpen || document.querySelector('.modal-backdrop')) return;

    if (isOpen()) {
      if (handlePlayerKey(event)) return;
    }

    const key = event.key.toLowerCase();
    if (key === '/') {
      event.preventDefault();
      document.querySelector('#searchInput')?.focus();
      return;
    }
    if (key === '?') {
      event.preventDefault();
      openShortcuts();
      return;
    }
    if (key === 't') {
      toggleTheme();
      return;
    }
    if (key === 's') {
      openSettings();
      return;
    }
    if (key === 'h') {
      window.location.hash = '#/home';
      return;
    }
    if (key === 'g') {
      emit('palette:open');
    }
  });

  document.querySelectorAll('[data-shortcuts]').forEach((node) => {
    node.addEventListener('click', openShortcuts);
  });
  document.querySelector('#shortcutsBtn')?.addEventListener('click', openShortcuts);

  if (state.videos.length === 0) {
    // Nothing to do before data arrives; shortcuts are global anyway.
  }
  emit('keyboard:ready');
}
