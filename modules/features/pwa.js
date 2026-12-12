/**
 * features/pwa.js
 * Service worker registration, install prompt, update flow, online state
 * and persistent storage.
 */

import { $, el, show } from '../core/dom.js';
import { emit } from '../core/state.js';
import { toast } from '../ui/toast.js';
import { openModal } from '../ui/modal.js';
import { isAppleTouch, isStandalone } from '../core/utils.js';

let installPrompt = null;
let registration = null;

const canUseServiceWorker = () =>
  'serviceWorker' in navigator &&
  (window.isSecureContext || location.hostname === 'localhost' || location.hostname === '127.0.0.1');

function showInstallButton(label) {
  const button = $('#installBtn');
  if (!button) return;
  button.hidden = false;
  const text = button.querySelector('span');
  if (text) text.textContent = label;
}

function hideInstallButton() {
  const button = $('#installBtn');
  if (button) button.hidden = true;
}

function installStepsModal() {
  openModal({
    title: 'Install VideoHub',
    size: 'is-narrow',
    body: el('div', {
      class: 'about-list',
      innerHTML: `
        <p>On iPhone and iPad, open this page in Safari, then:</p>
        <ol>
          <li>Tap the <strong>Share</strong> button.</li>
          <li>Choose <strong>Add to Home Screen</strong>.</li>
          <li>Tap <strong>Add</strong>.</li>
        </ol>
        <p>On Android, use the browser menu and choose <strong>Install app</strong>.</p>
        <p>On a computer, use the install icon in the address bar.</p>`
    })
  });
}

async function registerServiceWorker() {
  if (!canUseServiceWorker()) return;
  try {
    registration = await navigator.serviceWorker.register('./sw.js', { scope: './' });

    if (registration.waiting) showUpdateBanner(registration);

    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          showUpdateBanner(registration);
        }
      });
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (window.__videohubReloading) return;
      window.__videohubReloading = true;
      window.location.reload();
    });

    // Check for updates when the tab becomes visible again.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') registration.update().catch(() => {});
    });

    emit('pwa:sw-ready', registration);
  } catch (error) {
    console.warn('[VideoHub] Service worker registration failed', error);
  }
}

function showUpdateBanner(reg) {
  const banner = $('#updateBanner');
  if (!banner) return;
  banner.hidden = false;

  const reload = $('#updateReload');
  reload?.addEventListener('click', () => {
    reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
    banner.hidden = true;
  }, { once: true });

  $('#updateDismiss')?.addEventListener('click', () => { banner.hidden = true; }, { once: true });
}

function watchOnlineState() {
  const banner = $('#offlineBanner');
  let first = true;
  const update = () => {
    show(banner, !navigator.onLine);
    emit('network:change', { online: navigator.onLine });
    if (!first && navigator.onLine) toast('Back online.', { type: 'ok', icon: 'refresh' });
    first = false;
  };
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  update();
}

async function requestPersistence() {
  if (!navigator.storage?.persist || !navigator.storage.persisted) return;
  try {
    if (await navigator.storage.persisted()) return;
    const granted = await navigator.storage.persist();
    if (granted) console.info('[VideoHub] Storage is persistent.');
  } catch { /* not supported */ }
}

export function initPwa() {
  registerServiceWorker();
  watchOnlineState();

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    showInstallButton('Install app');
  });

  $('#installBtn')?.addEventListener('click', async () => {
    if (installPrompt) {
      installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        toast('Installing VideoHub…', { type: 'ok', icon: 'download' });
        hideInstallButton();
      }
      installPrompt = null;
      return;
    }
    installStepsModal();
  });

  window.addEventListener('appinstalled', () => {
    hideInstallButton();
    installPrompt = null;
    toast('VideoHub is installed. Open it from your home screen.', { type: 'ok', icon: 'check' });
  });

  if (isAppleTouch() && !isStandalone()) showInstallButton('How to install');

  requestPersistence();

  emit('pwa:ready');
}

export const getRegistration = () => registration;
