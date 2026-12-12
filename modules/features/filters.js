/**
 * features/filters.js
 * Search box, category chips, sort menu and the grid/list switch.
 * Owns only the filter state; the gallery renders the result.
 */

import { SORTS, STORAGE_KEYS } from '../core/config.js';
import { $, el, clear } from '../core/dom.js';
import { store } from '../core/store.js';
import { emit, on, state } from '../core/state.js';
import { createMenu, fillMenu } from '../ui/menus.js';
import { icon } from '../ui/icons.js';
import { debounce, formatKey } from '../core/utils.js';
import { go } from '../app/router.js';

const filters = {
  query: '',
  category: 'all',
  sort: store.get(STORAGE_KEYS.sort, 'newest') || 'newest',
  layout: store.get(STORAGE_KEYS.view, 'grid') || 'grid'
};

export const getFilters = () => ({ ...filters });

export function setQuery(value) {
  filters.query = String(value || '');
  const input = $('#searchInput');
  if (input && input.value !== filters.query) input.value = filters.query;
  const clearBtn = $('#searchClear');
  if (clearBtn) clearBtn.hidden = filters.query.length === 0;
  emit('filters:change', getFilters());
}

export function setCategory(category) {
  filters.category = category;
  renderChips();
  emit('filters:change', getFilters());
}

export function setSort(sort) {
  filters.sort = sort;
  store.set(STORAGE_KEYS.sort, sort);
  const label = $('#sortLabel');
  const found = SORTS.find((item) => item.value === sort);
  if (label) label.textContent = found?.label || 'Newest';
  emit('filters:change', getFilters());
}

export function setLayout(layout) {
  filters.layout = layout === 'list' ? 'list' : 'grid';
  store.set(STORAGE_KEYS.view, filters.layout);
  const button = $('#viewToggle');
  if (button) {
    button.setAttribute('aria-label', filters.layout === 'grid' ? 'Switch to list view' : 'Switch to grid view');
    button.innerHTML = icon(filters.layout === 'grid' ? 'list' : 'grid');
  }
  emit('filters:change', getFilters());
}

function renderChips() {
  const container = $('#filterChips');
  if (!container) return;
  clear(container);

  const options = [{ name: 'all', label: 'All' }];
  for (const category of state.categories) options.push({ name: category, label: category });

  for (const option of options) {
    const chip = el('button', {
      class: `chip ${filters.category === option.name ? 'is-active' : ''}`.trim(),
      attrs: { type: 'button', 'aria-pressed': String(filters.category === option.name) },
      text: option.label
    });
    chip.addEventListener('click', () => setCategory(option.name));
    container.append(chip);
  }
  container.scrollLeft = 0;
}

export function initFilters() {
  const input = $('#searchInput');
  const form = $('#searchForm');
  const clearBtn = $('#searchClear');

  const runSearch = debounce((value) => {
    setQuery(value);
    if (state.view !== 'home' && value) go('home');
  }, 220);

  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    runSearch.cancel?.();
    setQuery(input?.value ?? '');
  });

  input?.addEventListener('input', () => {
    if (clearBtn) clearBtn.hidden = !input.value;
    runSearch(input.value);
  });

  input?.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      input.value = '';
      setQuery('');
      input.blur();
    }
  });

  clearBtn?.addEventListener('click', () => {
    if (input) input.value = '';
    setQuery('');
    input?.focus();
  });

  // Sort menu
  const sortMenu = $('#sortMenu');
  const sortBtn = $('#sortBtn');
  if (sortMenu && sortBtn) {
    createMenu(sortBtn, sortMenu, {
      onOpen: (panel) => fillMenu(panel, SORTS.map((sort) => ({
        label: sort.label,
        active: filters.sort === sort.value,
        icon: sort.value === filters.sort ? 'check' : null,
        onClick: () => setSort(sort.value)
      })))
    });
  }

  // Layout switch
  $('#viewToggle')?.addEventListener('click', () => {
    setLayout(filters.layout === 'grid' ? 'list' : 'grid');
  });

  on('filters:layout', (value) => setLayout(value));
  on('data:ready', () => {
    renderChips();
    setLayout(filters.layout);
    setSort(filters.sort);
  });
  on('route:change', () => {
    // Chips belong to the browse view only.
    const toolbar = document.querySelector('.toolbar');
    if (toolbar) toolbar.style.display = state.view === 'home' ? '' : 'none';
  });

  setSort(filters.sort);
  setLayout(filters.layout);
  renderChips();
  emit('filters:ready', getFilters());
  return getFilters;
}

export const searchHint = `Search videos by title, tag or author (${formatKey('Ctrl+K')} for the palette)`;
