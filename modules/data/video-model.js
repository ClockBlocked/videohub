/**
 * data/video-model.js
 * Turns one entry from data/videos.json into the object the app uses.
 * Every optional field is normalised here, so no other module needs
 * defensive checks.
 */

import { CONFIG } from '../core/config.js';
import { huePair } from '../core/dom.js';

function normalizeSource(source, fallbackSrc) {
  if (typeof source === 'string') return { src: source, type: 'video/mp4', label: '' };
  if (!source?.src && !fallbackSrc) return null;
  return {
    src: source?.src || fallbackSrc,
    type: source?.type || 'video/mp4',
    label: source?.label || ''
  };
}

function normalizeCaption(caption) {
  if (!caption?.src) return null;
  return {
    src: caption.src,
    lang: caption.srclang || caption.lang || 'en',
    label: caption.label || 'Captions',
    default: Boolean(caption.default)
  };
}

export function normalizeVideo(raw, defaults = {}) {
  const id = String(raw?.id ?? '').trim();
  const base = String(defaults.sourceBase || CONFIG.defaultSourceBase);
  const withBase = (name) => `${base.replace(/\/$/, '')}/${name}`;
  const posterName = raw?.poster || `${id}${defaults.posterExtension || CONFIG.posterExtension}`;

  const sources = (Array.isArray(raw?.sources) ? raw.sources : [])
    .map((source) => normalizeSource(source))
    .filter(Boolean);

  if (sources.length === 0) {
    sources.push({
      src: withBase(`${id}${defaults.videoExtension || CONFIG.videoExtension}`),
      type: 'video/mp4',
      label: ''
    });
  }

  const chapters = (Array.isArray(raw?.chapters) ? raw.chapters : [])
    .map((chapter, index) => ({
      time: Math.max(0, Number(chapter?.time) || 0),
      title: chapter?.title || `Chapter ${index + 1}`
    }))
    .sort((a, b) => a.time - b.time);

  return {
    id,
    title: raw?.title || 'Untitled video',
    description: raw?.description || '',
    category: raw?.category || 'Other',
    tags: Array.isArray(raw?.tags) ? raw.tags.map(String).filter(Boolean) : [],
    duration: Math.max(0, Number(raw?.duration) || 0),
    publishedAt: raw?.publishedAt || null,
    views: Math.max(0, Number(raw?.views) || 0),
    likes: Math.max(0, Number(raw?.likes) || 0),
    poster: raw?.poster || withBase(posterName),
    sources,
    captions: (Array.isArray(raw?.captions) ? raw.captions : [])
      .map(normalizeCaption)
      .filter(Boolean),
    chapters,
    author: {
      name: raw?.author?.name || 'VideoHub',
      subscribers: Math.max(0, Number(raw?.author?.subscribers) || 0),
      verified: Boolean(raw?.author?.verified)
    },
    featured: Boolean(raw?.featured),
    comments: (Array.isArray(raw?.comments) ? raw.comments : []).map((comment) => ({
      id: comment?.id || `seed_${Math.random().toString(36).slice(2, 8)}`,
      author: comment?.author || 'Viewer',
      text: comment?.text || '',
      createdAt: comment?.createdAt || new Date().toISOString(),
      mine: false
    })),
    colors: huePair(id),
    posterExtension: defaults.posterExtension || CONFIG.posterExtension
  };
}

/** Return the chapter that contains the given time, or null. */
export function chapterAt(video, seconds) {
  if (!video?.chapters?.length) return null;
  let current = null;
  for (const chapter of video.chapters) {
    if (chapter.time <= seconds) current = chapter;
    else break;
  }
  return current;
}

/** Human summary line used on cards. */
export function videoSummary(video) {
  const parts = [video.author?.name, video.category];
  return parts.filter(Boolean).join(' · ');
}
