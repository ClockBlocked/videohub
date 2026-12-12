/**
 * ui/toast.js
 * Short messages in the bottom-right corner. One action per toast.
 */

import { $, el } from '../core/dom.js';
import { iconNode } from './icons.js';

const MAX_TOASTS = 3;

export function toast(message, options = {}) {
  const { type = 'info', action, duration = 3200, icon } = options;
  const stack = $('#toastStack');
  if (!stack) return null;

  while (stack.children.length >= MAX_TOASTS) stack.firstElementChild?.remove();

  const node = el('div', { class: `toast ${type}`, attrs: { role: 'status' } });
  node.append(iconNode(icon || (type === 'ok' ? 'check' : type === 'error' ? 'x' : type === 'warn' ? 'info' : 'info')));
  node.append(el('span', { text: message }));

  if (action?.label && typeof action.run === 'function') {
    node.append(el('button', {
      attrs: { type: 'button' },
      text: action.label,
      on: { click: () => { action.run(); close(); } }
    }));
  }

  stack.append(node);

  let timer = window.setTimeout(close, duration);
  node.addEventListener('mouseenter', () => window.clearTimeout(timer));
  node.addEventListener('mouseleave', () => { timer = window.setTimeout(close, 1200); });

  function close() {
    window.clearTimeout(timer);
    if (!node.isConnected) return;
    node.classList.add('is-out');
    window.setTimeout(() => node.remove(), 200);
  }

  return { close, node };
}

export const toastOk = (message, action) => toast(message, { type: 'ok', action });
export const toastWarn = (message, action) => toast(message, { type: 'warn', action });
export const toastError = (message, action) => toast(message, { type: 'error', action });
