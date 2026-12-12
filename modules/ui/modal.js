/**
 * ui/modal.js
 * One modal implementation for the whole app: focus trap, Escape to close,
 * focus restore and a backdrop. Modals can stack (for example a playlist
 * picker on top of settings).
 */

import { $, el, clear } from '../core/dom.js';
import { iconNode } from './icons.js';

const stack = [];

export function openModal({ title, body, footer, size = '', onClose, labelledBy }) {
  const root = $('#modalRoot');
  if (!root) return null;

  const titleId = `modal-title-${stack.length}-${Date.now().toString(36)}`;
  const closeBtn = el('button', {
    class: 'icon-btn',
    attrs: { type: 'button', 'aria-label': 'Close' }
  });
  closeBtn.append(iconNode('x'));

  const dialog = el('div', {
    class: `modal ${size}`.trim(),
    attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': labelledBy || titleId }
  });

  const head = el('div', { class: 'modal-head' });
  head.append(el('h2', { text: title, attrs: { id: titleId } }), closeBtn);

  const bodyNode = el('div', { class: 'modal-body' });
  if (body instanceof Node) bodyNode.append(body);
  else if (typeof body === 'string') bodyNode.innerHTML = body;

  dialog.append(head, bodyNode);

  if (footer) {
    const foot = el('div', { class: 'modal-foot' });
    if (footer instanceof Node) foot.append(footer);
    else if (Array.isArray(footer)) footer.forEach((item) => foot.append(item));
    dialog.append(foot);
  }

  const backdrop = el('div', { class: 'modal-backdrop' }, dialog);
  root.append(backdrop);

  const previousFocus = document.activeElement;
  const previousOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const entry = { backdrop, dialog, close, onClose };
  stack.push(entry);

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
    }
    if (event.key !== 'Tab') return;
    const focusable = dialog.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const onBackdrop = (event) => {
    if (event.target === backdrop) close();
  };

  document.addEventListener('keydown', onKeyDown, true);
  backdrop.addEventListener('mousedown', onBackdrop);
  closeBtn.addEventListener('click', close);

  window.setTimeout(() => {
    const target = dialog.querySelector('[data-autofocus]') ||
      dialog.querySelector('input, select, textarea, button');
    target?.focus({ preventScroll: true });
  }, 30);

  function close() {
    const index = stack.indexOf(entry);
    if (index === -1) return;
    stack.splice(index, 1);
    document.removeEventListener('keydown', onKeyDown, true);
    backdrop.classList.add('is-closing');
    backdrop.remove();
    if (stack.length === 0) {
      document.body.style.overflow = previousOverflow;
    }
    if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
    if (typeof onClose === 'function') onClose();
  }

  return {
    close,
    dialog,
    body: bodyNode,
    setTitle(text) {
      const heading = dialog.querySelector('h2');
      if (heading) heading.textContent = text;
    },
    clear: () => clear(bodyNode)
  };
}

export function closeAllModals() {
  while (stack.length) stack[stack.length - 1].close();
}

export function openConfirm({ title, message, confirmLabel = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
      modal.close();
    };

    const cancel = el('button', {
      class: 'btn btn-ghost',
      text: 'Cancel',
      attrs: { type: 'button' },
      on: { click: () => finish(false) }
    });
    const confirm = el('button', {
      class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`,
      text: confirmLabel,
      attrs: { type: 'button' },
      on: { click: () => finish(true) }
    });

    const modal = openModal({
      title,
      body: el('p', { text: message }),
      footer: [cancel, confirm],
      size: 'is-narrow',
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      }
    });
  });
}
