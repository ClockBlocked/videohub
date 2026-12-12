/**
 * features/comments.js
 * Per-video comments. Seed comments come from the library, new comments
 * are stored on the device.
 */

import { STORAGE_KEYS } from '../core/config.js';
import { $, el, clear } from '../core/dom.js';
import { store } from '../core/store.js';
import { emit, on } from '../core/state.js';
import { toast } from '../ui/toast.js';
import { icon } from '../ui/icons.js';
import { formatRelative, initials } from '../core/format.js';
import { uid } from '../core/utils.js';

function allComments() {
  const value = store.get(STORAGE_KEYS.comments, {});
  return value && typeof value === 'object' ? value : {};
}

export function commentsFor(video) {
  if (!video) return [];
  const local = allComments()[video.id] || [];
  return [...local, ...video.comments];
}

export function commentCount(video) {
  return commentsFor(video).length;
}

export function addComment(video, text) {
  const clean = String(text || '').trim();
  if (!video || !clean) return null;
  const storeValue = allComments();
  const comment = { id: uid('c'), author: 'You', text: clean.slice(0, 240), createdAt: new Date().toISOString(), mine: true };
  storeValue[video.id] = [comment, ...(storeValue[video.id] || [])];
  store.set(STORAGE_KEYS.comments, storeValue);
  emit('comments:change', { id: video.id });
  return comment;
}

export function deleteComment(video, commentId) {
  if (!video) return;
  const storeValue = allComments();
  storeValue[video.id] = (storeValue[video.id] || []).filter((comment) => comment.id !== commentId);
  store.set(STORAGE_KEYS.comments, storeValue);
  emit('comments:change', { id: video.id });
}

export function render(video) {
  const list = $('#commentsList');
  const count = $('#commentCount');
  if (!list) return;
  clear(list);

  const comments = commentsFor(video);
  if (count) count.textContent = String(comments.length);

  if (comments.length === 0) {
    list.append(el('li', { class: 'queue-empty', text: 'No comments yet. Start the conversation.' }));
    return;
  }

  for (const comment of comments) {
    const item = el('li', { class: 'comment' });
    item.append(
      el('span', { class: 'avatar sm', text: initials(comment.author) }),
      el('div', {
        class: 'comment-body',
        html: `<div class="comment-head"><span class="comment-author">${comment.author}</span>` +
          `<span class="comment-time">${formatRelative(comment.createdAt)}</span></div>` +
          `<p class="comment-text">${comment.text}</p>`
      })
    );

    if (comment.mine) {
      const del = el('button', {
        class: 'icon-btn tiny comment-del',
        html: icon('trash'),
        attrs: { type: 'button', 'aria-label': 'Delete comment' }
      });
      del.addEventListener('click', () => {
        deleteComment(video, comment.id);
        toast('Comment deleted.', { type: 'info' });
      });
      item.append(del);
    }
    list.append(item);
  }
}

export function initComments() {
  const form = $('#commentForm');
  const input = $('#commentInput');
  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    const video = currentVideo();
    if (!video) return;
    if (!addComment(video, input.value)) {
      toast('Write something first.', { type: 'warn' });
      return;
    }
    input.value = '';
    toast('Comment posted.', { type: 'ok' });
  });

  on('comments:change', () => render(currentVideo()));
  on('player:loaded', ({ video }) => render(video));
  return { render };
}

let current = null;
on('player:loaded', ({ video }) => { current = video; });
on('player:closed', () => { current = null; });
const currentVideo = () => current;
