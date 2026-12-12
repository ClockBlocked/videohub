/**
 * core/dom.js
 * DOM helpers used by every module: query, create, delegate, escape.
 */

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

/**
 * Create an element.
 * el('button', { class: 'btn', text: 'Play', on: { click: fn }, attrs: { type: 'button' } })
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  const { class: className, text, html, attrs, dataset, on, style, ...rest } = props;

  if (className) node.className = className;
  if (text != null) node.textContent = text;
  if (html != null) node.innerHTML = html;
  if (attrs) for (const [name, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    node.setAttribute(name, value === true ? '' : String(value));
  }
  if (dataset) for (const [name, value] of Object.entries(dataset)) node.dataset[name] = value;
  if (on) for (const [type, handler] of Object.entries(on)) node.addEventListener(type, handler);
  if (style) Object.assign(node.style, style);

  for (const [key, value] of Object.entries(rest)) {
    if (key in node) node[key] = value;
  }

  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

/** Escape text that goes into an HTML string. */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Delegate: on(root, 'click', '[data-id]', handler). Handlers may omit selector. */
export function on(root, type, selectorOrHandler, maybeHandler, options) {
  const hasSelector = typeof selectorOrHandler === 'string';
  const handler = hasSelector ? maybeHandler : selectorOrHandler;
  const listener = (event) => {
    if (!hasSelector) return handler(event);
    const target = event.target.closest(selectorOrHandler);
    if (!target || !root.contains(target)) return;
    handler(event, target);
  };
  root.addEventListener(type, listener, options);
  return () => root.removeEventListener(type, listener, options);
}

export function show(node, visible = true) {
  if (!node) return;
  node.hidden = !visible;
}

export function clear(node) {
  while (node && node.firstChild) node.firstChild.remove();
}

/** Deterministic hue pair from an id, used for poster placeholders. */
export function huePair(seed) {
  let hash = 0;
  const text = String(seed ?? '');
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) % 360;
  return { h1: hash, h2: (hash + 46) % 360 };
}
