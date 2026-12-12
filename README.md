# VideoHub [ Gallery + Player ]

A small, installable video gallery and player. It runs as a static site on GitHub Pages, works offline after the first visit, and keeps your likes, playlists and history on your device.

**Live site:** https://clockblocked.github.io/videohub/

![VideoHub icon](icons/icon-192.png)

## What it does

- Browse a card gallery with a featured row, categories, sorting, search and a grid/list switch.
- Player with a full control bar: seek preview, chapters, speed, captions, A-B loop, loop, stats, snapshot, picture in picture, fullscreen and a draggable mini player.
- Continue watching with resume positions, likes, watch later, history, playlists and a share sheet.
- Command palette (`Ctrl`/`Cmd` + `K`), keyboard shortcuts (`?`), light and dark themes.

## Project layout

```
index.html                 Page shell and icon sprite
manifest.webmanifest       PWA manifest (icons, shortcuts, display)
sw.js                      Service worker (app shell + media cache)
offline.html, 404.html     Fallback pages
captions/                  WebVTT subtitle files
data/videos.json           The video library (single source of truth)
icons/                     App icons, made by tools/make-icons.mjs
styles/                    CSS, loaded in this order:
  tokens.css                 colours, type, spacing, layers
  base.css                   reset, elements, focus, utilities
  layout.css                 top bar, sidebar, page frame
  components.css             buttons, chips, cards, hero, menus, toasts
  player.css                 theatre, controls, timeline, mini player
  overlays.css               modals, palette, context menu, banners
  pages.css                  playlists, offline, history, about
  responsive.css             breakpoints, safe areas, print
modules/
  main.js                    Boot order
  core/                      config, dom, format, state (event bus), store, utils
  data/                      video-model (normalise), videos (load and query)
  ui/                        icons, menus, modal, palette, toast
  features/                  gallery, filters, player, mini-player, queue,
                             library, playlists, history, comments, share,
                             settings, keyboard, pwa, offline-media
  app/router.js              Hash router
tools/make-icons.mjs       Icon generator (no dependencies)
```

## The library

`data/videos.json` holds everything about the videos:

```json
{
  "schemaVersion": 1,
  "defaults": {
    "sourceBase": "https://example.com/videos/",
    "videoExtension": ".mp4",
    "posterExtension": ".jpg"
  },
  "videos": [
    {
      "id": "00032",
      "title": "Morning Lines at the Plaza",
      "description": "One or two sentences.",
      "category": "Street",
      "tags": ["street", "lines"],
      "duration": 214,
      "publishedAt": "2026-12-08",
      "views": 18420,
      "likes": 1420,
      "poster": null,
      "sources": [],
      "captions": [],
      "chapters": [{ "time": 0, "title": "Warm up" }],
      "author": { "name": "Plaza Sessions", "subscribers": 48200, "verified": true },
      "featured": true,
      "comments": [{ "author": "Nina", "text": "Great light.", "createdAt": "2026-12-08T18:20:00Z" }]
    }
  ]
}
```

### Add a video

1. Add one object to `videos[]`. The `id` must be unique: it is used for likes, history, queue and deep links.
2. Leave `sources: []` to use `defaults.sourceBase + id + videoExtension`.
   To use another file, add `"sources": [{ "src": "https://…/file.mp4", "type": "video/mp4" }]`.
3. Leave `poster: null` to use `sourceBase + id + posterExtension`, or set a full image URL.
4. Add `captions` (WebVTT) when the video has subtitles: `[{ "src": "./captions/00033.en.vtt", "srclang": "en", "label": "English", "default": true }]`.
5. Add `chapters` with times in seconds. They become clickable markers on the timeline.

### Set the default source

The base URL is `https://pub-96789678a92c479d85e59ff13f0cd4fe.r2.dev/` and files are read as `<id>.mp4` and `<id>.jpg`.
Change it in `defaults.sourceBase`, or per device in **Settings → Video source**.

> **Note:** entries `00037` to `00043` are placeholder ids. Their real file names were not in the old single-file version (all of them used `00032`). Rename the files on the storage host, or update the `id` / `sources` fields, so they load.

## PWA checklist

| Requirement | Where |
| --- | --- |
| Web app manifest with name, short name, start URL, scope, display | `manifest.webmanifest` |
| 192 and 512 px icons, plus maskable icons | `icons/` |
| Service worker with an offline app shell | `sw.js` |
| Offline fallback page | `offline.html`, cached shell in `sw.js` |
| HTTPS | GitHub Pages |
| Theme colour, background colour, installable display | manifest + meta tags |
| iOS support (touch icon, status bar, apple meta) | `index.html` |
| App shortcuts (Browse, Continue, Watch later) | manifest `shortcuts` |
| Update flow with a reload banner | `modules/features/pwa.js` |
| Install button with iOS instructions | `modules/features/pwa.js` |
| Persistent storage request | `settings.js`, `pwa.js` |
| Offline video saving with progress | `modules/features/offline-media.js` |

Not included, because they need a server: push notifications, background sync and a Web Share Target.

## Features

1. Install button, with instructions for iOS.
2. Offline app shell and a "new version" banner with reload.
3. Online/offline banner and offline-aware UI.
4. Save a video offline (Cache Storage), with size, progress and delete.
5. Command palette (`Ctrl`/`Cmd` + `K`).
6. Playlists: create, rename, delete, add and remove videos.
7. Sleep timer (5 to 60 minutes).
8. Screen wake lock while a video plays.
9. Captions: WebVTT tracks, a track menu and four text sizes.
10. "Up next" countdown with play now and cancel.
11. Playback statistics: resolution, dropped frames, buffer.
12. Native Web Share API, plus a link dialog as fallback.

Also included: chapters, A-B loop, snapshot, picture in picture, mini player, ambient glow, keyboard shortcuts, media session controls, watch history, resume, likes, watch later and a light/dark theme.

## Run locally

The site is static. Modules need HTTP, not `file://`:

```bash
python3 -m http.server 3000
# open http://localhost:3000/
```

Service workers need `localhost` or HTTPS.

## Publish

1. Push to `main`.
2. **Settings → Pages → Source:** `Deploy from a branch`, branch `main`, folder `/`.
3. Wait for the build, then open `https://clockblocked.github.io/videohub/`.

`.nojekyll` is present so GitHub serves the folders as they are.

## Notes and limits

- All user data is local (`localStorage` under `videohub.*`, media in Cache Storage). There is no account and no server.
- "Save offline" and the snapshot button need CORS headers from the video host. Without them the browser blocks the download or the canvas.
- Captions only work when a `.vtt` file is listed for the video and served from this site.
- The icon files are generated: run `node tools/make-icons.mjs` to change them.
