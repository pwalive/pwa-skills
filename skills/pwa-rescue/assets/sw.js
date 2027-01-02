/*! pwa-skills: pwa-rescue/sw.js 1.2.1 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
/*
 * Emergency service worker from PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
 *
 * Put this file at the SAME address as the broken worker. It takes over, removes the caches,
 * unregisters itself and reloads the open tabs, which then come straight from the server.
 * When an old script registers this file again, it only removes itself. Without that, the page would reload without end.
 * It does not touch IndexedDB, localStorage or cookies, so unsent work and sign-ins survive.
 * Leave it in place for months: people who come back late still need it.
 */
const PREFIX = '';   // set your app's cache prefix if another app shares this origin

let replaces = false;   // is there an older worker to take over from?

self.addEventListener('install', () => { replaces = Boolean(self.registration.active); self.skipWaiting(); });

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(PREFIX)).map((name) => caches.delete(name)));
    if (!replaces) { await self.registration.unregister(); return; }
    await self.clients.claim();                 // navigate() works only on tabs this worker controls
    const tabs = await self.clients.matchAll({ type: 'window' });
    await self.registration.unregister();
    await Promise.all(tabs.map((tab) => tab.navigate(tab.url).catch(() => {})));
  })());
});
// No fetch event on purpose: every request goes to the network.
