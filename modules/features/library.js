/**
 * features/library.js
 * Like, watch later, hide and the card context menu.
 */

import { STORAGE_KEYS, CONFIG } from '../core/config.js';
import { toggleList, isListed, getList, addToList, setList } from '../core/store.js';
import { emit, state } from '../core/state.js';
import { toast } from '../ui/toast.js';
import { openContextMenu } from '../ui/menus.js';
import { shareVideo } from './share.js';
import { addToQueue } from './queue.js';
import { openPlaylistPicker } from './playlists.js';

export const isLiked = (id) => isListed(STORAGE_KEYS.liked, id);
export const isSaved = (id) => isListed(STORAGE_KEYS.saved, id);
export const isHidden = (id) => isListed(STORAGE_KEYS.hidden, id);

export function likedIds() {
  return getList(STORAGE_KEYS.liked);
}

export function savedIds() {
  return getList(STORAGE_KEYS.saved);
}

export function likeCount(video) {
  return video.likes + (isLiked(video.id) ? 1 : 0);
}

export function toggleLike(video) {
  if (!video) return false;
  const liked = toggleList(STORAGE_KEYS.liked, video.id);
  emit('library:change', { type: 'like', id: video.id, active: liked });
  toast(liked ? 'Added to Liked.' : 'Removed from Liked.', { type: liked ? 'ok' : 'info', icon: 'heart' });
  return liked;
}

export function toggleSave(video) {
  if (!video) return false;
  const saved = toggleList(STORAGE_KEYS.saved, video.id);
  emit('library:change', { type: 'save', id: video.id, active: saved });
  toast(saved ? 'Saved to Watch later.' : 'Removed from Watch later.', {
    type: saved ? 'ok' : 'info',
    icon: 'bookmark'
  });
  return saved;
}

export function hideVideo(video) {
  if (!video) return;
  addToList(STORAGE_KEYS.hidden, video.id);
  emit('library:change', { type: 'hide', id: video.id, active: true });
  toast('Video hidden from your gallery.', {
    type: 'info',
    action: {
      label: 'Undo',
      run: () => {
        setList(STORAGE_KEYS.hidden, getList(STORAGE_KEYS.hidden).filter((id) => id !== video.id));
        emit('library:change', { type: 'hide', id: video.id, active: false });
      }
    }
  });
}

/** Card-level context menu (right click, long press or the ⋯ button). */
export function openCardMenu(video, x, y) {
  if (!video) return;
  const related = state.videos.filter((item) => item.id !== video.id).slice(0, 6);
  openContextMenu(x, y, [
    { label: 'Play', icon: 'play', onClick: () => emit('player:open', { id: video.id }) },
    {
      label: isLiked(video.id) ? 'Remove like' : 'Like',
      icon: 'heart',
      onClick: () => toggleLike(video)
    },
    {
      label: isSaved(video.id) ? 'Remove from Watch later' : 'Save to Watch later',
      icon: 'bookmark',
      onClick: () => toggleSave(video)
    },
    { label: 'Add to queue', icon: 'plus', onClick: () => addToQueue(video.id) },
    { label: 'Add to playlist', icon: 'playlist', onClick: () => openPlaylistPicker(video) },
    { label: 'Save offline', icon: 'download', onClick: () => emit('offline:save', { id: video.id }) },
    { separator: true },
    { label: 'Share', icon: 'share', onClick: () => shareVideo(video) },
    { label: 'Copy link', icon: 'link', onClick: () => emit('share:copy', { id: video.id }) },
    { separator: true },
    { label: 'Hide from gallery', icon: 'x', danger: true, onClick: () => hideVideo(video) },
    { label: 'Play next', icon: 'skip-fwd', onClick: () => addToQueue(related[0]?.id, { next: true }) }
  ]);
}

/** Delegated card interactions used by the gallery. */
export function initLibrary() {
  const grid = document.querySelector('#videoGrid');
  if (grid) {
    grid.addEventListener('click', (event) => {
      const more = event.target.closest('[data-more]');
      if (!more) return;
      event.preventDefault();
      event.stopPropagation();
      const card = more.closest('[data-id]');
      const video = card ? state.byId.get(card.dataset.id) : null;
      if (!video) return;
      const rect = more.getBoundingClientRect();
      openCardMenu(video, rect.right - 10, rect.bottom + 6);
    });

    grid.addEventListener('contextmenu', (event) => {
      const card = event.target.closest('[data-id]');
      if (!card) return;
      event.preventDefault();
      const video = state.byId.get(card.dataset.id);
      openCardMenu(video, event.clientX, event.clientY);
    });

    // Long press on touch devices.
    let pressTimer = null;
    let pressPoint = null;
    grid.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'touch') return;
      const card = event.target.closest('[data-id]');
      if (!card) return;
      pressPoint = { x: event.clientX, y: event.clientY };
      pressTimer = window.setTimeout(() => {
        const video = state.byId.get(card.dataset.id);
        if (video) openCardMenu(video, pressPoint.x, pressPoint.y);
        pressTimer = null;
      }, CONFIG.hoverDelay);
    });
    const cancelPress = () => {
      if (pressTimer) window.clearTimeout(pressTimer);
      pressTimer = null;
    };
    grid.addEventListener('pointerup', cancelPress);
    grid.addEventListener('pointermove', (event) => {
      if (!pressTimer || !pressPoint) return;
      if (Math.abs(event.clientX - pressPoint.x) > 8 || Math.abs(event.clientY - pressPoint.y) > 8) cancelPress();
    });
    grid.addEventListener('pointercancel', cancelPress);
    grid.addEventListener('pointerleave', cancelPress);
  }

  // Keep counts in the sidebar current.
  const refreshCounts = () => {
    const liked = document.querySelector('#likedCount');
    const saved = document.querySelector('#savedCount');
    if (liked) liked.textContent = getList(STORAGE_KEYS.liked).length || '';
    if (saved) saved.textContent = getList(STORAGE_KEYS.saved).length || '';
    if (liked) liked.title = `${getList(STORAGE_KEYS.liked).length} liked videos`;
    if (saved) saved.title = `${getList(STORAGE_KEYS.saved).length} saved videos`;
  };
  refreshCounts();
  window.setInterval(refreshCounts, 1500);

  emit('library:ready');
}
