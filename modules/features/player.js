/**
 * features/player.js
 * The theater: source loading, controls, captions, chapters, stats,
 * sleep timer, A-B loop, snapshot, media session and the up-next countdown.
 */

import { CONFIG } from '../core/config.js';
import { $, $$, el, clear } from '../core/dom.js';
import { formatBytes, formatDate, formatDuration, formatNumber, formatViews, initials } from '../core/format.js';
import { emit, on, state } from '../core/state.js';
import { getVideo, posterUrl, relatedTo } from '../data/videos.js';
import { getSettings, setSetting } from './settings.js';
import { getPosition, recordWatch } from './history.js';
import { chapterAt } from '../data/video-model.js';
import { isLiked, isSaved, likeCount, toggleLike, toggleSave } from './library.js';
import { addToQueue, peekNext, takeNext } from './queue.js';
import { render as renderComments } from './comments.js';
import { shareVideo } from './share.js';
import { enterMini, exitMini, isMini, destroyMini } from './mini-player.js';
import { isOffline, offlineSize } from './offline-media.js';
import { setIcon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';
import { setWatchHash, go, lastViewPath } from '../app/router.js';

let current = null;
let sleeping = null;
let sleepEndsAt = 0;
let abPoint = null;
let statsTimer = null;
let upNextTimer = null;
let upNextTarget = null;
let lastRecorded = 0;
let open = false;
let wakeLock = null;

const videoEl = () => $('#player');
const theater = () => $('#theater');

/* ---------------- open / close ---------------- */

export function isOpen() {
  return open;
}

export const currentVideo = () => current;

export function openVideo(id, { autoplay = null, replaceHash = false } = {}) {
  const video = getVideo(id);
  if (!video) {
    toast('That video is not in the library.', { type: 'error' });
    return;
  }
  if (isMini()) exitMini();
  closeUpNext();

  current = video;
  state.current = video;
  open = true;

  const shell = theater();
  shell.hidden = false;
  shell.setAttribute('aria-hidden', 'false');
  document.body.classList.add('is-locked');
  setWatchHash(video.id, { replace: replaceHash });

  fillMeta(video);
  loadMedia(video);
  renderChapters(video);
  renderComments(video);
  renderRelated(video);
  syncButtons(video);
  applyAmbient(video);
  updateMediaSession(video);

  const shouldPlay = autoplay ?? getSettings().autoplay;
  if (shouldPlay) {
    playMedia();
  } else {
    showStagePaused(true);
  }

  emit('player:loaded', { video });
  $('#theaterClose')?.focus({ preventScroll: true });
  return video;
}

export function closeTheater({ fromHash = false } = {}) {
  if (!open) return;
  const video = current;
  const player = videoEl();
  if (player) {
    recordWatch(video, player.currentTime, player.duration || video.duration);
    player.pause();
  }
  clearSleepTimer();
  clearInterval(statsTimer);
  closeUpNext();
  destroyMini();
  hidePanels();

  const shell = theater();
  shell.hidden = true;
  shell.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('is-locked');

  if (player) {
    player.removeAttribute('src');
    while (player.firstChild) player.firstChild.remove();
    player.load();
  }

  open = false;
  state.current = null;
  emit('player:closed', { video });
  if (!fromHash) go(lastViewPath().replace(/^#\//, ''));
}

/* ---------------- media ---------------- */

function loadMedia(video) {
  const player = videoEl();
  if (!player) return;

  player.pause();
  while (player.firstChild) player.firstChild.remove();
  player.removeAttribute('src');
  player.setAttribute('poster', posterUrl(video));
  player.setAttribute('crossorigin', 'anonymous');

  for (const source of video.sources) {
    const node = document.createElement('source');
    node.src = source.src;
    node.type = source.type || 'video/mp4';
    player.append(node);
  }

  for (const caption of video.captions) {
    const track = document.createElement('track');
    track.kind = 'subtitles';
    track.label = caption.label;
    track.srclang = caption.lang;
    track.src = caption.src;
    if (caption.default) track.default = true;
    player.append(track);
  }

  const badge = $('#stageBadge');
  const resume = getPosition(video.id);
  const settings = getSettings();
  if (badge) {
    badge.hidden = false;
    badge.textContent = isOffline(video.id) ? 'Offline copy' : video.category;
  }

  player.load();
  player.volume = Number(settings.volume ?? 1);
  player.playbackRate = Number(settings.speed ?? 1);
  player.loop = Boolean(settings.loop);
  updateVolumeUI();
  updateTimeUI();

  const seekTo = settings.resume && resume && resume.seconds > CONFIG.resumeThreshold ? resume.seconds : 0;
  player.addEventListener('loadedmetadata', () => {
    if (seekTo && seekTo < player.duration - 4) {
      player.currentTime = seekTo;
      flashStage(`Resumed at ${formatDuration(seekTo)}`);
    }
    updateTimeUI();
    buildTimelineChapters(video);
  }, { once: true });

  const spinner = $('#playerSpinner');
  if (spinner) spinner.hidden = false;

  player.addEventListener('canplay', () => {
    if (spinner) spinner.hidden = true;
  }, { once: true });

  player.addEventListener('error', () => {
    if (spinner) spinner.hidden = true;
    const source = player.currentSrc || video.sources[0]?.src || '';
    toast(`Could not load this video. Check the file at ${source}`, { type: 'error', duration: 6000 });
    showStagePaused(true);
  }, { once: true });

  enableCaptionsByDefault();
}

function playMedia() {
  const player = videoEl();
  if (!player) return;
  const promise = player.play();
  if (promise?.catch) {
    promise.catch(() => {
      showStagePaused(true);
      flashStage('Press play to start');
    });
  }
}

export function togglePlay() {
  const player = videoEl();
  if (!player || !open) return;
  if (player.paused) playMedia();
  else player.pause();
}

export function seekBy(seconds) {
  const player = videoEl();
  if (!player) return;
  player.currentTime = Math.min(Math.max(0, player.currentTime + seconds), player.duration || Infinity);
  flashStage(`${seconds > 0 ? '+' : ''}${Math.round(seconds)} s`);
}

export function seekTo(seconds) {
  const player = videoEl();
  if (!player) return;
  player.currentTime = Math.min(Math.max(0, seconds), player.duration || Infinity);
}

export function setVolume(value) {
  const player = videoEl();
  if (!player) return;
  player.volume = Math.min(1, Math.max(0, Number(value)));
  player.muted = player.volume === 0;
  setSetting('volume', player.volume);
  updateVolumeUI();
}

export function toggleMute() {
  const player = videoEl();
  if (!player) return;
  player.muted = !player.muted;
  updateVolumeUI();
}

export function nudgeVolume(delta) {
  const player = videoEl();
  if (!player) return;
  setVolume(player.volume + delta);
  flashStage(`Volume ${Math.round(player.volume * 100)}%`);
}

export function toggleFullscreen() {
  const stage = $('#playerStage');
  if (!stage) return;
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  } else {
    stage.requestFullscreen?.().catch(() => {
      theater()?.classList.toggle('is-fullscreen');
    });
  }
}

export async function togglePiP() {
  const player = videoEl();
  if (!player || !document.pictureInPictureEnabled) {
    toast('Picture in picture is not available in this browser.', { type: 'warn' });
    return;
  }
  try {
    if (document.pictureInPictureElement) await document.exitPictureInPicture();
    else await player.requestPictureInPicture();
  } catch {
    toast('Picture in picture did not start.', { type: 'warn' });
  }
}

export function toggleMini() {
  if (isMini()) {
    exitMini();
    theater().hidden = false;
    theater().setAttribute('aria-hidden', 'false');
    document.body.classList.add('is-locked');
  } else {
    enterMini();
  }
}

/* ---------------- UI painting ---------------- */

function fillMeta(video) {
  $('#watchTitle').textContent = video.title;
  $('#watchMeta').textContent = `${video.author.name} · ${formatViews(video.views)} · ${formatDuration(video.duration)}`;
  $('#watchTitleFull').textContent = video.title;
  $('#watchViews').textContent = formatViews(video.views);
  $('#watchDate').textContent = formatDate(video.publishedAt);
  $('#watchCategory').textContent = video.category;
  $('#watchDescription').textContent = video.description;

  const tags = $('#watchTags');
  clear(tags);
  for (const tag of video.tags) {
    const button = el('button', { class: 'tag', text: `#${tag}`, attrs: { type: 'button' } });
    button.addEventListener('click', () => {
      const input = $('#searchInput');
      if (input) input.value = tag;
      closeTheater();
      go('home');
      import('./filters.js').then(({ setQuery }) => setQuery(tag));
    });
    tags.append(button);
  }

  const author = $('#authorCard');
  author.innerHTML =
    `<span class="avatar lg">${initials(video.author.name)}</span>` +
    `<div class="author-info"><span class="author-name">${video.author.name}` +
    `${video.author.verified ? '<span class="icon">✔</span>' : ''}</span>` +
    `<span class="author-sub">${formatNumber(video.author.subscribers)} subscribers</span></div>`;

  const more = el('button', { class: 'btn btn-ghost tiny-btn', text: 'More from this creator', attrs: { type: 'button' } });
  more.addEventListener('click', () => {
    const input = $('#searchInput');
    if (input) input.value = video.author.name;
    closeTheater();
    go('home');
    import('./filters.js').then(({ setQuery }) => setQuery(video.author.name));
  });
  author.append(more);

  $('#likeCount').textContent = formatNumber(likeCount(video));
  $('#saveBtn span').textContent = isSaved(video.id) ? 'Saved' : 'Watch later';
}

function syncButtons(video) {
  const liked = isLiked(video.id);
  $('#likeBtn')?.classList.toggle('is-liked', liked);
  $('#likeBtn')?.setAttribute('aria-pressed', String(liked));
  $('#saveBtn')?.classList.toggle('is-on', isSaved(video.id));
  $('#loopBtn')?.classList.toggle('is-on', videoEl()?.loop);
  const offlineBtn = $('#watchOfflineBtn');
  offlineBtn?.classList.toggle('is-on', isOffline(video.id));
  offlineBtn?.setAttribute('aria-label', isOffline(video.id) ? 'Remove offline copy' : 'Save video offline');
}

function showStagePaused(paused) {
  const stage = $('#playerStage');
  if (!stage) return;
  stage.classList.toggle('is-paused', paused);
  const btn = $('#stageBigPlay');
  if (btn) btn.setAttribute('aria-label', paused ? 'Play video' : 'Pause video');
  const play = $('#playBtn');
  setIcon(play, paused ? 'play' : 'pause');
  play?.setAttribute('aria-label', paused ? 'Play' : 'Pause');
  emit('player:state', { playing: !paused });
}

function flashStage(message) {
  const node = $('#stageToast');
  if (!node) return;
  node.hidden = false;
  node.textContent = message;
  window.clearTimeout(flashStage.timer);
  flashStage.timer = window.setTimeout(() => { node.hidden = true; }, 1400);
}

function updateVolumeUI() {
  const player = videoEl();
  const slider = $('#volumeSlider');
  const wrap = document.querySelector('.volume');
  if (!player) return;
  if (slider) {
    slider.value = String(player.muted ? 0 : player.volume);
    slider.style.setProperty('--fill', `${(player.muted ? 0 : player.volume) * 100}%`);
  }
  wrap?.classList.toggle('is-muted', player.muted || player.volume === 0);
}

function updateTimeUI() {
  const player = videoEl();
  if (!player) return;
  const duration = Number.isFinite(player.duration) ? player.duration : (current?.duration || 0);
  const position = player.currentTime || 0;
  const percent = duration ? (position / duration) * 100 : 0;

  const played = $('#timelinePlayed');
  const handle = $('#timelineHandle');
  const label = $('#timeLabel');
  if (played) played.style.width = `${percent}%`;
  if (handle) handle.style.left = `${percent}%`;
  if (label) label.textContent = `${formatDuration(position)} / ${formatDuration(duration)}`;

  const timeline = $('#timeline');
  timeline?.setAttribute('aria-valuemax', String(Math.round(duration)));
  timeline?.setAttribute('aria-valuenow', String(Math.round(position)));
  timeline?.setAttribute('aria-valuetext', `${formatDuration(position)} of ${formatDuration(duration)}`);

  const buffered = player.buffered;
  const bufferedNode = $('#timelineBuffered');
  if (bufferedNode && buffered?.length && duration) {
    const end = buffered.end(buffered.length - 1);
    bufferedNode.style.width = `${(end / duration) * 100}%`;
  }

  highlightChapter(position);
  emit('player:time', { position, duration, percent });

  if (!player.paused && Date.now() - lastRecorded > 5000) {
    lastRecorded = Date.now();
    recordWatch(current, position, duration);
  }
}

/* ---------------- timeline ---------------- */

function timelinePercent(event) {
  const timeline = $('#timeline');
  const rect = timeline.getBoundingClientRect();
  return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
}

function initTimeline() {
  const timeline = $('#timeline');
  if (!timeline) return;
  let scrubbing = false;

  const preview = (event) => {
    const player = videoEl();
    const duration = Number.isFinite(player?.duration) ? player.duration : 0;
    const tip = $('#timelineTip');
    if (!duration || !tip) return;
    const ratio = timelinePercent(event);
    tip.hidden = false;
    tip.style.left = `${ratio * 100}%`;
    tip.textContent = formatDuration(ratio * duration);
  };

  timeline.addEventListener('pointerdown', (event) => {
    scrubbing = true;
    timeline.classList.add('is-scrubbing');
    timeline.setPointerCapture?.(event.pointerId);
    seekTo(timelinePercent(event) * (videoEl()?.duration || 0));
    preview(event);
  });

  timeline.addEventListener('pointermove', (event) => {
    preview(event);
    if (!scrubbing) return;
    seekTo(timelinePercent(event) * (videoEl()?.duration || 0));
  });

  const stop = () => {
    scrubbing = false;
    timeline.classList.remove('is-scrubbing');
    const tip = $('#timelineTip');
    if (tip) tip.hidden = true;
  };
  timeline.addEventListener('pointerup', stop);
  timeline.addEventListener('pointercancel', stop);
  timeline.addEventListener('pointerleave', () => {
    if (scrubbing) return;
    const tip = $('#timelineTip');
    if (tip) tip.hidden = true;
  });

  timeline.addEventListener('keydown', (event) => {
    const player = videoEl();
    if (!player) return;
    if (event.key === 'ArrowRight') { event.preventDefault(); seekBy(5); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); seekBy(-5); }
    if (event.key === 'Home') { event.preventDefault(); seekTo(0); }
    if (event.key === 'End') { event.preventDefault(); seekTo(player.duration || 0); }
  });
}

function buildTimelineChapters(video) {
  const holder = $('#timelineChapters');
  const player = videoEl();
  if (!holder || !player || !player.duration) return;
  clear(holder);
  for (const chapter of video.chapters) {
    if (chapter.time <= 0) continue;
    const tick = document.createElement('i');
    tick.style.left = `${(chapter.time / player.duration) * 100}%`;
    holder.append(tick);
  }
}

function renderChapters(video) {
  const list = $('#chaptersList');
  if (!list) return;
  clear(list);
  if (video.chapters.length === 0) {
    list.append(el('li', { class: 'queue-empty', text: 'No chapters for this video.' }));
    return;
  }
  for (const chapter of video.chapters) {
    const item = el('li');
    const button = el('button', {
      class: 'chapter',
      attrs: { type: 'button' },
      html: `<span class="chapter-time">${formatDuration(chapter.time)}</span><span>${chapter.title}</span>`
    });
    button.dataset.time = String(chapter.time);
    button.addEventListener('click', () => {
      seekTo(chapter.time);
      playMedia();
    });
    item.append(button);
    list.append(item);
  }
}

function highlightChapter(position) {
  const list = $('#chaptersList');
  if (!list || !current) return;
  const active = chapterAt(current, position);
  list.querySelectorAll('.chapter').forEach((button) => {
    const time = Number(button.dataset.time);
    button.classList.toggle('is-active', active ? time === active.time : false);
  });
}

/* ---------------- panels: speed, captions, sleep, stats ---------------- */

function hidePanels() {
  ['#speedPanel', '#captionsPanel', '#statsPanel'].forEach((selector) => {
    const panel = $(selector);
    if (panel) panel.hidden = true;
  });
  clearInterval(statsTimer);
}

function togglePanel(selector) {
  const panel = $(selector);
  if (!panel) return;
  const willShow = panel.hidden;
  hidePanels();
  panel.hidden = !willShow;
  return !panel.hidden;
}

function renderSpeedPanel() {
  const panel = $('#speedPanel');
  if (!panel) return;
  clear(panel);
  const player = videoEl();
  const active = player?.playbackRate ?? 1;
  panel.append(el('span', { class: 'modal-note', text: 'Speed' }));
  for (const speed of CONFIG.speeds) {
    const chip = el('button', {
      class: `chip ${Math.abs(active - speed) < 0.01 ? 'is-active' : ''}`.trim(),
      text: `${speed}×`,
      attrs: { type: 'button' }
    });
    chip.addEventListener('click', () => {
      if (player) player.playbackRate = speed;
      setSetting('speed', speed);
      $('#speedBtn').textContent = `${speed}×`;
      renderSpeedPanel();
      flashStage(`${speed}× speed`);
    });
    panel.append(chip);
  }
}

function enableCaptionsByDefault() {
  const player = videoEl();
  if (!player) return;
  const want = getSettings().captionsOn;
  window.setTimeout(() => {
    for (const track of player.textTracks) {
      track.mode = want ? 'showing' : 'hidden';
    }
    updateCaptionButton();
  }, 50);
}

function renderCaptionsPanel() {
  const panel = $('#captionsPanel');
  const player = videoEl();
  if (!panel || !player) return;
  clear(panel);

  const tracks = player.textTracks;
  panel.append(el('span', { class: 'modal-note', text: tracks.length ? 'Subtitles' : 'This video has no subtitle file.' }));

  const off = el('button', {
    class: `chip ${[...tracks].every((track) => track.mode !== 'showing') ? 'is-active' : ''}`.trim(),
    text: 'Off',
    attrs: { type: 'button' }
  });
  off.addEventListener('click', () => {
    for (const track of tracks) track.mode = 'hidden';
    updateCaptionButton();
    renderCaptionsPanel();
  });
  panel.append(off);

  for (const track of tracks) {
    const chip = el('button', {
      class: `chip ${track.mode === 'showing' ? 'is-active' : ''}`.trim(),
      text: track.label || 'Captions',
      attrs: { type: 'button' }
    });
    chip.addEventListener('click', () => {
      for (const item of tracks) item.mode = item === track ? 'showing' : 'hidden';
      updateCaptionButton();
      renderCaptionsPanel();
    });
    panel.append(chip);
  }

  panel.append(el('span', { class: 'modal-note', text: 'Size' }));
  for (const size of CONFIG.captionSizes) {
    const chip = el('button', {
      class: `chip ${getSettings().captionSize === size.value ? 'is-active' : ''}`.trim(),
      text: size.label,
      attrs: { type: 'button' }
    });
    chip.addEventListener('click', () => {
      setSetting('captionSize', size.value);
      document.documentElement.style.setProperty('--caption-size', `${size.value}%`);
      renderCaptionsPanel();
    });
    panel.append(chip);
  }
}

function updateCaptionButton() {
  const player = videoEl();
  if (!player) return;
  const showing = [...player.textTracks].some((track) => track.mode === 'showing');
  $('#captionsBtn')?.classList.toggle('is-on', showing);
  $('#captionsBtn')?.setAttribute('aria-pressed', String(showing));
}

function renderSleepPanel() {
  const panel = $('#speedPanel');
  if (!panel) return;
  clear(panel);
  panel.append(el('span', { class: 'modal-note', text: sleeping ? 'Sleep timer running' : 'Pause after' }));
  for (const minutes of CONFIG.sleepOptions) {
    const chip = el('button', { class: 'chip', text: `${minutes} min`, attrs: { type: 'button' } });
    chip.addEventListener('click', () => {
      startSleepTimer(minutes);
      hidePanels();
    });
    panel.append(chip);
  }
  if (sleeping) {
    const cancel = el('button', { class: 'chip', text: 'Cancel timer', attrs: { type: 'button' } });
    cancel.addEventListener('click', () => {
      clearSleepTimer();
      hidePanels();
    });
    panel.append(cancel);
  }
}

function startSleepTimer(minutes) {
  clearSleepTimer();
  sleepEndsAt = Date.now() + minutes * 60000;
  sleeping = window.setTimeout(() => {
    const player = videoEl();
    if (player) player.pause();
    clearSleepTimer();
    toast('Sleep timer ended. Playback paused.', { type: 'info', icon: 'moon' });
  }, minutes * 60000);
  $('#sleepBtn')?.classList.add('is-on');
  toast(`Sleep timer set for ${minutes} minutes.`, { type: 'ok', icon: 'moon' });
  return sleepEndsAt;
}

function clearSleepTimer() {
  if (sleeping) window.clearTimeout(sleeping);
  sleeping = null;
  sleepEndsAt = 0;
  $('#sleepBtn')?.classList.remove('is-on');
}

function statsMarkup() {
  const player = videoEl();
  if (!player) return '';
  const quality = player.getVideoPlaybackQuality?.();
  const dropped = quality?.droppedVideoFrames ?? player.webkitDroppedFrames ?? 0;
  const total = quality?.totalVideoFrames ?? player.webkitDecodedFrames ?? 0;
  const buffer = player.buffered.length ? player.buffered.end(player.buffered.length - 1) - player.currentTime : 0;
  const width = player.videoWidth || 0;
  const height = player.videoHeight || 0;

  const cells = [
    ['Resolution', width && height ? `${width}×${height}` : '—'],
    ['Dropped frames', `${formatNumber(dropped)} / ${formatNumber(total)}`],
    ['Buffer', `${buffer.toFixed(1)} s`],
    ['Speed', `${player.playbackRate}×`],
    ['Volume', `${Math.round((player.muted ? 0 : player.volume) * 100)}%`],
    ['Offline copy', isOffline(current?.id) ? formatBytes(offlineSize(current.id)) : 'No']
  ];

  return cells.map(([label, value]) =>
    `<div class="stat-cell"><dt>${label}</dt><dd>${value}</dd></div>`).join('');
}

function updateStats() {
  const html = statsMarkup();
  const panel = $('#statsPanel');
  const tab = $('#watchStats');
  if (panel && !panel.hidden) panel.innerHTML = html;
  if (tab) tab.innerHTML = `<div class="stats-panel">${html}</div>`;
}

/* ---------------- chapters/comments/related/ambient ---------------- */

function renderRelated(video) {
  const list = $('#relatedList');
  if (!list) return;
  const items = relatedTo(video, 8);
  if (items.length === 0) {
    list.innerHTML = '<li class="queue-empty">No related videos.</li>';
    return;
  }
  list.innerHTML = items.map((item) => `
    <li><button class="mini-row" type="button" data-related="${item.id}">
      <span class="mini-thumb">
        <img src="${posterUrl(item)}" alt="" loading="lazy" onerror="this.remove()">
        <span class="mini-dur">${formatDuration(item.duration)}</span>
      </span>
      <span class="mini-text"><strong>${item.title}</strong><span>${item.author.name}</span></span>
    </button></li>`).join('');

  list.querySelectorAll('[data-related]').forEach((button) => {
    button.addEventListener('click', () => openVideo(button.dataset.related));
  });
}

function applyAmbient(video) {
  const shell = theater();
  const ambient = $('#ambient');
  const enabled = getSettings().ambient;
  shell.classList.toggle('has-ambient', Boolean(enabled));
  if (ambient) ambient.style.backgroundImage = `url("${posterUrl(video)}")`;
}

/* ---------------- media session ---------------- */

function updateMediaSession(video) {
  if (!('mediaSession' in navigator)) return;
  const artworkUrl = new URL(posterUrl(video), window.location.href).href;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: video.title,
    artist: video.author.name,
    album: 'VideoHub',
    artwork: [{ src: artworkUrl, sizes: '512x512', type: 'image/jpeg' }]
  });
  navigator.mediaSession.setActionHandler('play', () => playMedia());
  navigator.mediaSession.setActionHandler('pause', () => videoEl()?.pause());
  navigator.mediaSession.setActionHandler('seekbackward', () => seekBy(-10));
  navigator.mediaSession.setActionHandler('seekforward', () => seekBy(10));
  navigator.mediaSession.setActionHandler('seekto', (details) => {
    if (details.seekTime != null) seekTo(details.seekTime);
  });
  navigator.mediaSession.setActionHandler('nexttrack', () => playNext());
  navigator.mediaSession.setActionHandler('previoustrack', () => playNext());
}

/* ---------------- up next ---------------- */

function playNext() {
  const next = takeNext() || relatedTo(current, 1)[0]?.id;
  if (!next) {
    toast('Nothing next in the queue.', { type: 'info' });
    return;
  }
  openVideo(next);
}

function closeUpNext() {
  window.clearInterval(upNextTimer);
  upNextTimer = null;
  upNextTarget = null;
  const panel = $('#upNextToast');
  if (panel) panel.hidden = true;
}

function startUpNext() {
  const nextId = peekNext(current?.id) || relatedTo(current, 1)[0]?.id;
  if (!nextId || !getSettings().upNext) return;
  const video = getVideo(nextId);
  const panel = $('#upNextToast');
  if (!video || !panel) return;

  closeUpNext();
  upNextTarget = nextId;
  let remaining = CONFIG.upNextSeconds;
  panel.hidden = false;
  $('#upNextTitle').textContent = video.title;
  $('#upNextCount').textContent = String(remaining);
  const bar = $('#upNextBar');
  if (bar) {
    bar.style.transition = 'none';
    bar.style.width = '100%';
    requestAnimationFrame(() => {
      bar.style.transition = `width ${remaining}s linear`;
      bar.style.width = '0%';
    });
  }

  upNextTimer = window.setInterval(() => {
    remaining -= 1;
    $('#upNextCount').textContent = String(Math.max(0, remaining));
    if (remaining <= 0) {
      closeUpNext();
      const queued = takeNext() || upNextTarget;
      if (queued) openVideo(queued);
    }
  }, 1000);
}

function changeSpeed(direction) {
  const player = videoEl();
  if (!player) return;
  const speeds = CONFIG.speeds;
  const index = speeds.findIndex((speed) => Math.abs(speed - player.playbackRate) < 0.01);
  const next = speeds[Math.min(speeds.length - 1, Math.max(0, (index === -1 ? 3 : index) + direction))];
  player.playbackRate = next;
  setSetting('speed', next);
  const button = $('#speedBtn');
  if (button) button.textContent = `${next}×`;
  flashStage(`${next}× speed`);
}

/* ---------------- snapshot ---------------- */

function takeSnapshot() {
  const player = videoEl();
  if (!player || !player.videoWidth) {
    toast('The frame is not ready yet.', { type: 'warn' });
    return;
  }
  const canvas = document.createElement('canvas');
  canvas.width = player.videoWidth;
  canvas.height = player.videoHeight;
  const context = canvas.getContext('2d');
  try {
    context.drawImage(player, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) {
        toast('Could not create the image.', { type: 'error' });
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${current?.id || 'videohub'}-${Math.round(player.currentTime)}s.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      toast('Snapshot saved.', { type: 'ok', icon: 'camera' });
    }, 'image/png');
  } catch {
    toast('The video host does not allow image capture (missing CORS headers).', { type: 'error' });
  }
}

/* ---------------- A-B loop ---------------- */

function cycleAbLoop() {
  const player = videoEl();
  if (!player) return;
  if (!abPoint) {
    abPoint = { a: player.currentTime, b: null };
    flashStage(`A set at ${formatDuration(abPoint.a)}`);
    $('#abBtn')?.classList.add('is-on');
  } else if (abPoint.b == null) {
    if (player.currentTime <= abPoint.a + 0.5) {
      flashStage('B must come after A');
      return;
    }
    abPoint.b = player.currentTime;
    flashStage(`Looping ${formatDuration(abPoint.a)} → ${formatDuration(abPoint.b)}`);
    $('#abBtn')?.classList.add('is-on');
  } else {
    abPoint = null;
    $('#abBtn')?.classList.remove('is-on');
    flashStage('A-B loop off');
  }
}

/* ---------------- tabs ---------------- */

function initTabs() {
  const tabs = $$('.tab');
  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      tabs.forEach((item) => {
        const active = item === tab;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-selected', String(active));
      });
      $$('.tab-panel').forEach((panel) => {
        panel.classList.toggle('is-active', panel.dataset.panel === tab.dataset.tab);
      });
      if (tab.dataset.tab === 'stats') updateStats();
    });
  });
}

/* ---------------- screen wake lock ---------------- */

async function acquireWakeLock() {
  if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener?.('release', () => { wakeLock = null; });
  } catch {
    wakeLock = null;
  }
}

function releaseWakeLock() {
  try {
    wakeLock?.release?.();
  } catch { /* already released */ }
  wakeLock = null;
}

/* ---------------- wiring ---------------- */

function wireMediaEvents() {
  const player = videoEl();
  if (!player) return;

  player.addEventListener('timeupdate', () => {
    updateTimeUI();
    if (abPoint?.b != null && player.currentTime >= abPoint.b) player.currentTime = abPoint.a;
  });
  player.addEventListener('durationchange', updateTimeUI);
  player.addEventListener('progress', updateTimeUI);
  player.addEventListener('play', () => {
    showStagePaused(false);
    acquireWakeLock();
  });
  player.addEventListener('pause', () => {
    showStagePaused(true);
    releaseWakeLock();
    if (current) recordWatch(current, player.currentTime, player.duration || current.duration);
  });
  player.addEventListener('volumechange', updateVolumeUI);
  player.addEventListener('ratechange', () => {
    if (statsTimer) updateStats();
  });
  player.addEventListener('waiting', () => {
    const spinner = $('#playerSpinner');
    if (spinner) spinner.hidden = false;
  });
  player.addEventListener('playing', () => {
    const spinner = $('#playerSpinner');
    if (spinner) spinner.hidden = true;
  });
  player.addEventListener('ended', () => {
    if (current) recordWatch(current, player.duration, player.duration);
    startUpNext();
  });
  player.addEventListener('loadedmetadata', () => {
    if (current) recordWatch(current, player.currentTime, player.duration);
  });

  if (player.textTracks) {
    for (const track of player.textTracks) {
      track.addEventListener?.('change', updateCaptionButton);
    }
  }
}

export function initPlayer() {
  wireMediaEvents();
  initTimeline();
  initTabs();

  $('#theaterClose')?.addEventListener('click', () => closeTheater());
  $('#stageBigPlay')?.addEventListener('click', togglePlay);
  $('#playerStage')?.addEventListener('click', (event) => {
    if (event.target.closest('button')) return;
    togglePlay();
  });
  $('#playBtn')?.addEventListener('click', togglePlay);
  $('#backBtn')?.addEventListener('click', () => seekBy(-10));
  $('#fwdBtn')?.addEventListener('click', () => seekBy(10));
  $('#muteBtn')?.addEventListener('click', toggleMute);
  $('#volumeSlider')?.addEventListener('input', (event) => setVolume(event.target.value));

  $('#loopBtn')?.addEventListener('click', () => {
    const player = videoEl();
    if (!player) return;
    player.loop = !player.loop;
    setSetting('loop', player.loop);
    $('#loopBtn').classList.toggle('is-on', player.loop);
  });
  $('#abBtn')?.addEventListener('click', cycleAbLoop);
  $('#captionsBtn')?.addEventListener('click', () => {
    if (!togglePanel('#captionsPanel')) return;
    renderCaptionsPanel();
  });
  $('#speedBtn')?.addEventListener('click', () => {
    if (!togglePanel('#speedPanel')) return;
    renderSpeedPanel();
  });
  $('#sleepBtn')?.addEventListener('click', () => {
    if (!togglePanel('#speedPanel')) return;
    renderSleepPanel();
  });
  $('#statsBtn')?.addEventListener('click', () => {
    const shown = togglePanel('#statsPanel');
    clearInterval(statsTimer);
    if (shown) {
      updateStats();
      statsTimer = window.setInterval(updateStats, 1000);
    }
  });
  $('#snapshotBtn')?.addEventListener('click', takeSnapshot);
  $('#pipBtn')?.addEventListener('click', togglePiP);
  $('#fullscreenBtn')?.addEventListener('click', toggleFullscreen);
  $('#miniBtn')?.addEventListener('click', toggleMini);
  $('#watchMiniBtn')?.addEventListener('click', toggleMini);

  $('#likeBtn')?.addEventListener('click', () => {
    if (!current) return;
    const liked = toggleLike(current);
    $('#likeBtn').classList.toggle('is-liked', liked);
    $('#likeBtn').setAttribute('aria-pressed', String(liked));
    $('#likeCount').textContent = formatNumber(likeCount(current));
  });
  $('#saveBtn')?.addEventListener('click', () => {
    if (!current) return;
    const saved = toggleSave(current);
    $('#saveBtn').classList.toggle('is-on', saved);
    $('#saveBtn span').textContent = saved ? 'Saved' : 'Watch later';
  });
  $('#queueBtn')?.addEventListener('click', () => current && addToQueue(current.id));
  $('#playlistBtn')?.addEventListener('click', async () => {
    if (!current) return;
    const { openPlaylistPicker } = await import('./playlists.js');
    openPlaylistPicker(current);
  });
  $('#shareBtn')?.addEventListener('click', () => current && shareVideo(current));
  $('#watchShareBtn')?.addEventListener('click', () => current && shareVideo(current));
  $('#watchOfflineBtn')?.addEventListener('click', () => {
    if (!current) return;
    emit(isOffline(current.id) ? 'offline:remove' : 'offline:save', { id: current.id });
    window.setTimeout(() => current && syncButtons(current), 800);
  });
  $('#upNextPlay')?.addEventListener('click', () => {
    const id = upNextTarget;
    closeUpNext();
    if (id) openVideo(id);
  });
  $('#upNextCancel')?.addEventListener('click', closeUpNext);

  on('player:open', ({ id, replaceHash }) => openVideo(id, { replaceHash }));
  on('player:close', ({ fromHash }) => closeTheater({ fromHash }));
  on('player:toggle', togglePlay);
  on('player:seek', ({ seconds }) => seekBy(seconds));
  on('player:volume', ({ delta }) => nudgeVolume(delta));
  on('player:mute', toggleMute);
  on('player:fullscreen', toggleFullscreen);
  on('player:pip', togglePiP);
  on('player:mini', toggleMini);
  on('player:nightmode', () => {
    const next = !getSettings().ambient;
    setSetting('ambient', next);
    if (current) applyAmbient(current);
    flashStage(next ? 'Ambient on' : 'Ambient off');
  });
  on('player:ab', cycleAbLoop);
  on('player:next', playNext);
  on('player:slower', () => changeSpeed(-1));
  on('player:faster', () => changeSpeed(1));
  on('player:captions', () => {
    const player = videoEl();
    if (!player) return;
    const tracks = [...player.textTracks];
    if (tracks.length === 0) {
      flashStage('No captions for this video');
      return;
    }
    const anyShowing = tracks.some((track) => track.mode === 'showing');
    for (const track of tracks) track.mode = anyShowing ? 'hidden' : 'showing';
    updateCaptionButton();
    flashStage(anyShowing ? 'Captions off' : 'Captions on');
  });
  on('library:save', ({ id }) => {
    const video = getVideo(id);
    if (!video) return;
    toggleSave(video);
    if (current?.id === id) syncButtons(current);
  });
  on('queue:add', ({ id }) => addToQueue(id));
  on('mini:expand', () => {
    exitMini();
    const shell = theater();
    shell.hidden = false;
    shell.setAttribute('aria-hidden', 'false');
    document.body.classList.add('is-locked');
    videoEl()?.focus?.();
  });
  on('data:ready', () => {
    if (current) {
      const fresh = getVideo(current.id);
      if (fresh) current = fresh;
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && videoEl() && !videoEl().paused) acquireWakeLock();
  });

  document.addEventListener('fullscreenchange', () => {
    const button = $('#fullscreenBtn');
    if (button) button.setAttribute('aria-label', document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen');
  });

  const settings = getSettings();
  if ($('#volumeSlider')) $('#volumeSlider').value = String(settings.volume ?? 1);

  emit('player:ready');
}
