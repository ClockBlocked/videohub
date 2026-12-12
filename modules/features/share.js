/**
 * features/share.js
 * Native share sheet where available, otherwise a small dialog with a
 * copyable link.
 */

import { el } from '../core/dom.js';
import { formatDuration, formatViews } from '../core/format.js';
import { copyText } from '../core/utils.js';
import { on, emit } from '../core/state.js';
import { toast } from '../ui/toast.js';
import { openModal } from '../ui/modal.js';
import { icon } from '../ui/icons.js';

export function shareUrl(video) {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#/watch/${encodeURIComponent(video?.id ?? '')}`;
}

export async function copyVideoLink(video) {
  if (!video) return false;
  const ok = await copyText(shareUrl(video));
  toast(ok ? 'Link copied.' : 'Could not copy the link.', { type: ok ? 'ok' : 'error' });
  return ok;
}

export async function shareVideo(video) {
  if (!video) return;
  const data = {
    title: `${video.title} — VideoHub`,
    text: video.description.slice(0, 120),
    url: shareUrl(video)
  };

  if (navigator.share) {
    try {
      await navigator.share(data);
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }
  openShareModal(video);
}

export function openShareModal(video) {
  if (!video) return;
  const url = shareUrl(video);
  const input = el('input', {
    class: 'text-input',
    attrs: { type: 'text', readonly: true, 'aria-label': 'Video link' }
  });
  input.value = url;

  const copyBtn = el('button', {
    class: 'btn btn-primary',
    html: `${icon('copy')}<span>Copy</span>`,
    attrs: { type: 'button' }
  });
  copyBtn.addEventListener('click', () => copyText(url).then((ok) =>
    toast(ok ? 'Link copied.' : 'Could not copy the link.', { type: ok ? 'ok' : 'error' })));

  const grid = el('div', { class: 'share-grid' });
  const option = (iconName, label, handler) => {
    const button = el('button', {
      class: 'share-option',
      attrs: { type: 'button' },
      html: `${icon(iconName)}<span>${label}</span>`
    });
    button.addEventListener('click', () => {
      modal.close();
      handler();
    });
    return button;
  };

  grid.append(
    option('play', 'Play now', () => emit('player:open', { id: video.id })),
    option('bookmark', 'Watch later', () => emit('library:save', { id: video.id })),
    option('download', 'Save offline', () => emit('offline:save', { id: video.id })),
    option('copy', 'Copy link', () => copyText(url).then((ok) =>
      toast(ok ? 'Link copied.' : 'Could not copy the link.', { type: ok ? 'ok' : 'error' })))
  );

  const body = el('div');
  body.append(
    el('p', { class: 'modal-note', text: `${video.title} · ${formatViews(video.views)} · ${formatDuration(video.duration)}` }),
    el('div', { class: 'share-row' }, input, copyBtn),
    el('h3', { class: 'section-title', text: 'More options' }),
    grid
  );

  const modal = openModal({
    title: 'Share this video',
    body,
    size: 'is-narrow',
    footer: el('button', {
      class: 'btn btn-ghost',
      text: 'Close',
      attrs: { type: 'button' },
      on: { click: () => modal.close() }
    })
  });
}

export function initShare() {
  on('share:copy', ({ id }) => {
    import('../core/state.js').then(({ state }) => copyVideoLink(state.byId.get(id)));
  });
  on('share:open', ({ video }) => shareVideo(video));
}
