/**
 * features/mini-player.js
 * A floating player that keeps playing while you browse. The <video>
 * element itself is moved, so playback never restarts.
 */

import { $ } from '../core/dom.js';
import { CONFIG } from '../core/config.js';
import { emit, on, state } from '../core/state.js';
import { setIcon } from '../ui/icons.js';

let active = false;
let dragging = null;
let position = null;

const node = () => $('#miniPlayer');
const stage = () => $('#miniStage');

function viewportPadding() {
  return CONFIG.miniSnapMargin;
}

function setPosition(left, top) {
  const el = node();
  if (!el) return;
  const width = el.offsetWidth;
  const height = el.offsetHeight;
  const maxLeft = window.innerWidth - width - viewportPadding();
  const maxTop = window.innerHeight - height - viewportPadding();
  const x = Math.min(Math.max(viewportPadding(), left), Math.max(viewportPadding(), maxLeft));
  const y = Math.min(Math.max(viewportPadding(), top), Math.max(viewportPadding(), maxTop));
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.right = 'auto';
  el.style.bottom = 'auto';
  position = { left: x, top: y };
}

function snapToCorner() {
  const el = node();
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const pad = viewportPadding();
  const left = rect.left + rect.width / 2 < window.innerWidth / 2
    ? pad
    : window.innerWidth - rect.width - pad;
  const top = rect.top + rect.height / 2 < window.innerHeight / 2
    ? pad
    : window.innerHeight - rect.height - pad;
  setPosition(left, top);
}

function startDrag(event) {
  if (event.target.closest('button')) return;
  const el = node();
  if (!el) return;
  if (window.innerWidth <= 640) return;
  const rect = el.getBoundingClientRect();
  dragging = { offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top };
  el.classList.add('is-dragging');
  el.setPointerCapture?.(event.pointerId);
}

function onDrag(event) {
  if (!dragging) return;
  setPosition(event.clientX - dragging.offsetX, event.clientY - dragging.offsetY);
}

function endDrag() {
  if (!dragging) return;
  dragging = null;
  node()?.classList.remove('is-dragging');
  snapToCorner();
  position = null;
}

export function isMini() {
  return active;
}

export function enterMini() {
  const video = $('#player');
  const target = stage();
  const shell = $('#theater');
  if (!video || !target || !shell) return;
  target.append(video);
  shell.hidden = true;
  shell.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('is-locked');
  document.body.classList.add('has-mini');
  node().hidden = false;
  active = true;
  const current = state.current;
  const title = $('#miniTitle');
  if (title && current) title.textContent = current.title;
  updatePlayIcon(!video.paused);
  emit('mini:enter');
}

export function exitMini() {
  const video = $('#player');
  const target = $('#playerStage');
  if (video && target) target.insertBefore(video, target.querySelector('.stage-big'));
  node().hidden = true;
  document.body.classList.remove('has-mini');
  active = false;
  emit('mini:exit');
}

export function destroyMini() {
  const video = $('#player');
  const target = $('#playerStage');
  if (video && target && active) target.insertBefore(video, target.querySelector('.stage-big'));
  node().hidden = true;
  document.body.classList.remove('has-mini');
  active = false;
}

function updatePlayIcon(playing) {
  setIcon($('#mini-play'), playing ? 'pause' : 'play');
  $('#mini-play')?.setAttribute('aria-label', playing ? 'Pause' : 'Play');
}

function setProgress(percent) {
  const fill = $('#miniProgressFill');
  if (fill) fill.style.width = `${Math.min(100, Math.max(0, percent))}%`;
}

export function initMiniPlayer() {
  $('#mini-play')?.addEventListener('click', () => emit('player:toggle'));
  $('#mini-expand')?.addEventListener('click', () => emit('mini:expand'));
  $('#mini-close')?.addEventListener('click', () => emit('player:close'));

  const shell = node();
  shell?.addEventListener('pointerdown', startDrag);
  shell?.addEventListener('pointermove', onDrag);
  shell?.addEventListener('pointerup', endDrag);
  shell?.addEventListener('pointercancel', endDrag);

  window.addEventListener('resize', () => {
    if (position) setPosition(position.left, position.top);
  });

  on('player:time', ({ percent }) => setProgress(percent));
  on('player:state', ({ playing }) => updatePlayIcon(playing));
  on('player:loaded', ({ video }) => {
    const title = $('#miniTitle');
    if (title) title.textContent = video.title;
    setProgress(0);
  });
  on('player:closed', () => destroyMini());

  return { enterMini, exitMini, destroyMini, isMini };
}
