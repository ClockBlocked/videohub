/**
 * ui/icons.js
 * The icon sprite lives in index.html. These helpers reference it so the
 * markup stays short and accessible.
 */

export function icon(name, className = 'icon') {
  return `<svg class="${className}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

export function iconNode(name, className = 'icon') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

/** Swap the icon inside an existing button. */
export function setIcon(button, name) {
  const use = button?.querySelector('use');
  if (use) use.setAttribute('href', `#i-${name}`);
}

const CATEGORY_ICONS = {
  Tutorial: 'info',
  Street: 'activity',
  Park: 'tv',
  Gear: 'settings',
  Longboard: 'clock',
  Community: 'share',
  Music: 'volume',
  Other: 'grid'
};

export function categoryIcon(category) {
  return CATEGORY_ICONS[category] || 'grid';
}
