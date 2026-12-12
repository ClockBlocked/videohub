/**
 * ui/menus.js
 * Dropdown menus and the right-click / long-press context menu.
 * Only one menu is open at a time.
 */

import { $, el } from '../core/dom.js';
import { icon } from './icons.js';

const openMenus = new Set();
let contextCleanup = null;

export function closeAllMenus() {
  for (const entry of [...openMenus]) entry.close();
  closeContextMenu();
}

/** Wire a button to a panel. Returns the controller. */
export function createMenu(button, panel, { onOpen } = {}) {
  if (!button || !panel) return null;

  const controller = {
    button,
    panel,
    isOpen: false,
    open() {
      closeAllMenus();
      if (typeof onOpen === 'function') onOpen(panel);
      panel.hidden = false;
      button.setAttribute('aria-expanded', 'true');
      controller.isOpen = true;
      openMenus.add(controller);
      document.addEventListener('pointerdown', onOutside, true);
      document.addEventListener('keydown', onKey, true);
    },
    close() {
      panel.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      controller.isOpen = false;
      openMenus.delete(controller);
      document.removeEventListener('pointerdown', onOutside, true);
      document.removeEventListener('keydown', onKey, true);
    },
    toggle() {
      if (controller.isOpen) controller.close();
      else controller.open();
    }
  };

  function onOutside(event) {
    if (panel.contains(event.target) || button.contains(event.target)) return;
    controller.close();
  }

  function onKey(event) {
    if (event.key === 'Escape') {
      controller.close();
      button.focus();
    }
  }

  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    controller.toggle();
  });

  return controller;
}

/** Fill a panel with items: {label, icon, active, danger, onClick, separator}. */
export function fillMenu(panel, items) {
  panel.textContent = '';
  for (const item of items) {
    if (item.separator) {
      panel.append(el('div', { class: 'menu-sep' }));
      continue;
    }
    const button = el('button', {
      class: `menu-item ${item.active ? 'is-active' : ''} ${item.danger ? 'danger' : ''}`.trim(),
      attrs: { type: 'button', role: 'menuitem' },
      html: `${item.icon ? icon(item.icon) : ''}<span>${item.label}</span>` +
        `<span class="menu-check">${icon('check')}</span>`
    });
    button.addEventListener('click', () => {
      closeAllMenus();
      item.onClick?.();
    });
    panel.append(button);
  }
}

/** Context menu at pointer position. Items as in fillMenu. */
export function openContextMenu(x, y, items) {
  const menu = $('#ctxMenu');
  if (!menu) return;
  menu.textContent = '';

  for (const item of items) {
    if (item.separator) {
      menu.append(el('div', { class: 'menu-sep' }));
      continue;
    }
    const button = el('button', {
      class: `menu-item ${item.danger ? 'danger' : ''}`.trim(),
      attrs: { type: 'button', role: 'menuitem' },
      html: `${item.icon ? icon(item.icon) : ''}<span>${item.label}</span>`
    });
    button.addEventListener('click', () => {
      closeContextMenu();
      item.onClick?.();
    });
    menu.append(button);
  }

  menu.hidden = false;
  const rect = menu.getBoundingClientRect();
  const left = Math.min(x, window.innerWidth - rect.width - 8);
  const top = Math.min(y, window.innerHeight - rect.height - 8);
  menu.style.left = `${Math.max(8, left)}px`;
  menu.style.top = `${Math.max(8, top)}px`;

  contextCleanup?.();
  const onPointer = (event) => {
    if (menu.contains(event.target)) return;
    closeContextMenu();
  };
  const onKey = (event) => {
    if (event.key === 'Escape') closeContextMenu();
  };
  const onScroll = () => closeContextMenu();
  document.addEventListener('pointerdown', onPointer, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('scroll', onScroll, true);
  contextCleanup = () => {
    document.removeEventListener('pointerdown', onPointer, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('scroll', onScroll, true);
  };

  menu.querySelector('.menu-item')?.focus({ preventScroll: true });
}

export function closeContextMenu() {
  const menu = $('#ctxMenu');
  if (menu) menu.hidden = true;
  contextCleanup?.();
  contextCleanup = null;
}
