/**
 * core/config.js
 * Single source of truth for constants, defaults and storage keys.
 * Change values here, never inside feature modules.
 */

export const CONFIG = {
  appName: 'VideoHub',
  version: '1.0.0',
  storagePrefix: 'videohub.',
  dataUrl: './data/videos.json',
  defaultSourceBase: 'https://pub-96789678a92c479d85e59ff13f0cd4fe.r2.dev/',
  videoExtension: '.mp4',
  posterExtension: '.jpg',

  pageSize: 8,
  hoverDelay: 700,
  resumeThreshold: 10,
  maxQueue: 100,
  miniSnapMargin: 22,
  upNextSeconds: 10,

  speeds: [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2],
  captionSizes: [
    { value: 85, label: 'Small' },
    { value: 100, label: 'Normal' },
    { value: 130, label: 'Large' },
    { value: 165, label: 'Huge' }
  ],
  sleepOptions: [5, 10, 15, 30, 45, 60],

  defaultSettings: {
    theme: 'dark',
    autoplay: true,
    ambient: true,
    hoverPreview: true,
    resume: true,
    loop: false,
    upNext: true,
    captionsOn: true,
    captionSize: 100,
    volume: 1,
    speed: 1,
    sourceBase: '',      // empty means "use data/videos.json default"
    layout: 'grid'
  }
};

/** localStorage keys. All user data lives under these names. */
export const STORAGE_KEYS = {
  settings: 'settings',
  liked: 'liked',
  saved: 'saved',
  hidden: 'hidden',
  history: 'history',
  positions: 'positions',
  playlists: 'playlists',
  comments: 'comments',
  queue: 'queue',
  offline: 'offline',
  stats: 'stats',
  view: 'view',
  sort: 'sort',
  sidebar: 'sidebar'
};

export const SORTS = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'popular', label: 'Most viewed' },
  { value: 'liked', label: 'Most liked' },
  { value: 'shortest', label: 'Shortest' },
  { value: 'longest', label: 'Longest' },
  { value: 'title', label: 'Title A-Z' }
];
