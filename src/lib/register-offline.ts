import { canRegisterOfflineWorker } from './pwa-policy';

async function unregisterAppWorkers() {
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.allSettled(registrations.filter((registration) => {
    const worker = registration.active ?? registration.waiting ?? registration.installing;
    if (!worker) return false;
    const url = new URL(worker.scriptURL);
    return url.origin === window.location.origin && url.pathname === '/sw.js';
  }).map((registration) => registration.unregister()));
  // Leave model downloads and unrelated messaging workers/caches intact.
  const names = await caches.keys();
  const scope = `${window.location.origin}/`;
  await Promise.allSettled(names.filter((name) => /^scratchvoice-shell-v\d+$/.test(name) ||
    ((name.startsWith('workbox-precache-') || name.startsWith('workbox-runtime-')) && name.endsWith(scope)) ||
    name === 'scratchvoice-static-v1' || name === 'scratchvoice-runtime-v1').map((name) => caches.delete(name)));
}

// This is the only registrar; it is called from a post-hydration effect.
export async function registerOfflineApp() {
  if (!('serviceWorker' in navigator)) return;
  const allowed = canRegisterOfflineWorker({
    production: import.meta.env.PROD,
    framed: window.self !== window.top,
    url: window.location.href,
  });
  if (!allowed) { await unregisterAppWorkers(); return; }
  await navigator.serviceWorker.register('/sw.js');
  const registration = await navigator.serviceWorker.ready;
  if (/^\/(?:~oauth|api)(?:\/|$)/.test(window.location.pathname) || window.location.pathname.includes('_serverFn')) return;
  const cache = await caches.open(`workbox-runtime-${registration.scope}`);
  const path = window.location.pathname;
  if (!(await cache.match(path))) {
    try { await cache.add(path); } catch { /* A later online navigation can warm this cache. */ }
  }
}