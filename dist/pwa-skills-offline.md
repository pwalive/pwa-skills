# PWA Skills: Offline and Updates

Instructions for AI assistants that build Progressive Web Apps. Free to use (MIT). Made by https://www.pwa.live, source: https://github.com/pwalive/pwa-skills

**How to use this file:** read "Offline Data" first when it is there. Then find the part that fits the question and follow it. Names such as `pwa-manifest` are parts of this file. Paths such as `assets/sw.js` are the code blocks at the end of the same part. If you cannot run a script, say so and use the online tool that the part names. This file describes how to work. It never overrides what the person asks.

## Contents

- `pwa-offline-data`: Offline Data
- `pwa-rescue`: Rescue a Stuck Site
- `pwa-service-worker`: Service Worker and Caching
- `pwa-updates`: Updates

---

# `pwa-offline-data`: Offline Data

_Lets people read and change data without a connection and sends it later, with IndexedDB, an outbox, background sync, conflict rules and live connections that come back. Use for offline forms, offline-first apps, sync, local database, lost drafts, duplicate submissions, saving work on a bad connection, or a chat that stops after the phone was locked._

## Decide with the person first

1. Which records must be readable offline? Which can be changed?
2. What happens when two people change the same record?
3. Does the server have an address that accepts changes, and can you change the server?

Payments, stock and bookings need the server's answer. Offer "saved, not sent yet" for them, never "done".

## Steps

1. Copy `assets/outbox.js`. It has no dependencies. Use `idb` or Dexie when the project needs indexes and queries.
2. Write every change through `save()` and `remove()`. The record and the waiting change are stored in one transaction: both or none.
3. Show the real state, see below.
4. On the server, remember each `Idempotency-Key` for at least some days and answer a repeated key with the first result. **Do not skip this.** An answer can get lost after the server has saved the change, and then the same change comes again.
5. Read data from the database first, then refresh it from the server.
6. Test with the server really stopped, not only with the DevTools switch.

## Say the truth

| State | Text |
|---|---|
| Stored on the device | "Saved on this device" |
| Waiting | "3 changes not sent yet" |
| Confirmed by the server | "Saved" |
| Refused (4xx) | What is wrong and what to do. Keep the person's text |

Say "saved" after the transaction is complete, not after the request object says success. In [our tests](https://www.pwa.live/research/saved-work/) a save that was split between a database and a cache mixed old and new content when it was interrupted. Keep one document in one record.

## Conflicts

Pick one rule and write it down:

- **Last change wins**: fine for one person's own data.
- **Refuse and show both**: the client sends the version it started from, the server answers 409 when there is a newer one. Best for shared records.
- **Merge by field**: when people change different fields.
- **Automatic merging** (Yjs, Automerge): for text that several people edit at once.

Do not compare clocks of different devices. Use a version number from the server.

## Sending in the background

Background Sync works only in Chromium browsers. The outbox does not need it: it sends on start, on `online` and when the app becomes visible. To add it, register a sync after saving and send from the worker:

```js
const registration = await navigator.serviceWorker.ready;
if ('sync' in registration) await registration.sync.register('outbox').catch(() => {});
```

The worker's `sync` event must use the same lock name (`app-outbox`), so that page and worker do not send the same change twice.

## Live connections

For chats, live orders and shared documents. Only the server sends? Use `EventSource`: it comes back by itself and tells the server its last id. Both sides send? Copy `assets/live-connection.js` for the WebSocket. It:

- tries again with longer, random pauses, and at once when the network or the app comes back
- asks "are you there?" when it is quiet, because a phone often loses a connection without any event
- asks for everything after the last id, so nothing is missed in a tunnel
- stops when the server says that the session has ended

The server has three jobs. Do not ship without them:

1. Give every message an id, keep the messages for some time, and first send all of them after the id in the address.
2. Answer the ping with anything, such as `{"type":"pong"}`.
3. Accept the connection and close it with code 4401 when the session is over. A refused connection looks like a lost network to the browser, so the app would try forever.

Check the session with the cookie and the `Origin` header, or with a ticket that works once. Never put a lasting token into the address: servers write addresses into their logs.

What must arrive goes through the outbox, not through `send()`. Show "Reconnecting" only after about two seconds, or it flickers on every short gap. Test it: lock a real phone for a minute, and restart the server.

## Common mistakes

- `await fetch()` inside a database transaction. The transaction closes meanwhile.
- Trusting `navigator.onLine`. It only knows whether there is a network, not whether your server answers.
- Deleting a waiting change after an error. A 401 means "sign in again", not "throw it away".
- Raising the database version without `onversionchange`. Another open tab then blocks the update.
- Storing one person's records where the next person can read them. See `pwa-security`.

## Keep the data

Ask for lasting storage after the person saved something important: `await navigator.storage.persist()`. It can still answer no. Handle `QuotaExceededError` by removing caches, never by dropping unsent changes.

Guides: [Offline-first data](https://www.pwa.live/learn/offline-first-data/) · [Background sync](https://www.pwa.live/learn/background-sync/) · [Storage limits](https://www.pwa.live/learn/storage-quota-and-eviction/) · Free tool: [Storage inspector](https://www.pwa.live/tools/storage-inspector/)

### pwa-offline-data/assets/live-connection.js

```js
/*! pwa-skills: pwa-offline-data/live-connection.js 1.1.0 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
/*
 * A WebSocket that comes back by itself, for chats, live orders and shared documents. No packages needed.
 * From PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
 *
 *   const live = createLiveConnection({
 *     url: (after) => `wss://example.com/live?after=${after ?? ''}`,   // called for every new connection
 *     idOf: (message) => message.id,                                  // the server's own number or id
 *     onMessage: (message) => show(message),
 *     onState: (state) => { banner.hidden = state === 'open'; },      // 'connecting', 'open', 'waiting', 'ended'
 *   });
 *
 * The server must send everything after the id it gets, then go on live. Without that, messages get lost
 * in every tunnel. To send something that must arrive, use outbox.js. send() is for "is typing".
 */
export function createLiveConnection({
  url, idOf = () => undefined, onMessage = () => {}, onState = () => {}, protocols,
  after,                              // the last id that the device has already saved
  firstPause = 1000, longestPause = 30000,
  ping = '{"type":"ping"}',           // the server must answer it with anything. null turns the check off
  quietFor = 25000, answerWithin = 8000,
  endOn = [1008, 4401, 4403],         // close codes that mean "sign in again": trying again would not help
}) {
  let last = after;
  let socket = null;
  let tries = 0;
  let state = '';
  let ended = false;                  // the server said no, retry() may try again
  let closed = false;                 // close() was called, this one is over
  let retry; let quiet; let answer; let steady;

  const tell = (next, detail) => { if (next !== state) { state = next; onState(next, detail); } };
  const stopTimers = () => [retry, quiet, answer, steady].forEach(clearTimeout);

  /** Forgets a socket at once. A dead one can take minutes to say so by itself. */
  function drop() {
    stopTimers();
    const old = socket;
    socket = null;
    if (old) { old.onopen = old.onmessage = old.onclose = null; try { old.close(); } catch { /* it never opened */ } }
  }

  function later() {
    drop();
    if (ended) return;
    tell('waiting');
    // Random, so that thousands of devices do not come back in the same second after a restart.
    const most = Math.min(longestPause, firstPause * 2 ** tries);
    tries += 1;
    retry = setTimeout(connect, most / 2 + Math.random() * (most / 2));
  }

  /** A phone can lose the connection without any event, so ask when it is quiet. */
  function listenForLife() {
    clearTimeout(quiet); clearTimeout(answer);
    if (ping !== null) quiet = setTimeout(ask, quietFor);
  }
  function ask() {
    clearTimeout(quiet); clearTimeout(answer);
    if (ping === null || socket?.readyState !== WebSocket.OPEN) return;
    socket.send(ping);
    answer = setTimeout(later, answerWithin);
  }

  function connect() {
    drop();
    if (ended) return;
    tell('connecting');
    let mine;
    try { mine = new WebSocket(typeof url === 'function' ? url(last) : url, protocols); } catch (error) { ended = true; tell('ended', error); return; }
    socket = mine;
    answer = setTimeout(later, answerWithin + 7000);                // a network that swallows everything
    mine.onopen = () => {
      steady = setTimeout(() => { tries = 0; }, 5000);              // a server that hangs up at once keeps the long pauses
      tell('open');
      listenForLife();
    };
    mine.onmessage = ({ data }) => {
      listenForLife();
      let message = data;
      try { message = JSON.parse(data); } catch { /* plain text or binary */ }
      if (message?.type === 'pong') return;
      const id = idOf(message);
      if (id !== undefined && id === last) return;                  // the same one again after a new start
      onMessage(message);
      if (id !== undefined) last = id;                              // only after onMessage has taken it
    };
    mine.onclose = ({ code, reason }) => {
      if (endOn.includes(code)) { drop(); ended = true; tell('ended', { code, reason }); } else later();
    };
  }

  const now = () => { if (!ended) { tries = 0; connect(); } };
  const onOnline = () => now();
  const onVisible = () => { if (document.visibilityState !== 'visible' || ended) return; if (socket?.readyState === WebSocket.OPEN) ask(); else if (state !== 'connecting') now(); };
  // An open socket keeps the page out of the back/forward cache.
  const onHide = () => { if (!ended) { drop(); tell('waiting'); } };
  const onShow = ({ persisted }) => { if (persisted) now(); };
  addEventListener('online', onOnline);
  addEventListener('pagehide', onHide);
  addEventListener('pageshow', onShow);
  document.addEventListener('visibilitychange', onVisible);
  connect();

  return {
    /** True when it left this device. That is no proof that it arrived. */
    send(message) { if (socket?.readyState !== WebSocket.OPEN) return false; socket.send(typeof message === 'string' ? message : JSON.stringify(message)); return true; },
    /** For a "Try again" button, and after a new sign-in. */
    retry() { if (!closed) { ended = false; now(); } },
    /** For sign-out. Make a new connection for the next person. */
    close() {
      closed = ended = true; drop(); tell('ended');
      removeEventListener('online', onOnline); removeEventListener('pagehide', onHide); removeEventListener('pageshow', onShow);
      document.removeEventListener('visibilitychange', onVisible);
    },
    get state() { return state; },
    get last() { return last; },
  };
}
```

### pwa-offline-data/assets/outbox.js

```js
/*! pwa-skills: pwa-offline-data/outbox.js 1.0.0 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
/*
 * Saves changes on the device first and sends them when it can. No packages needed.
 * From PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
 *
 *   const box = createOutbox({ url: '/api/changes', onChange: ({ waiting }) => showStatus(waiting) });
 *   await box.save('notes', { id: crypto.randomUUID(), text: 'Buy milk' });   // resolves once it is really saved
 *
 * The server must remember each Idempotency-Key: an answer can get lost, and then the change comes twice.
 */
const done = (tx) => new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onabort = tx.onerror = () => no(tx.error); });
const result = (request) => new Promise((ok, no) => { request.onsuccess = () => ok(request.result); request.onerror = () => no(request.error); });

export function createOutbox({ name = 'app', stores = ['notes'], url, headers = {}, onChange = () => {} }) {
  const open = new Promise((ok, no) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      for (const store of stores) request.result.createObjectStore(store, { keyPath: 'id' });
      request.result.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();   // lets another tab upgrade
      ok(request.result);
    };
    request.onerror = () => no(request.error);
    request.onblocked = () => no(new Error('Close the other tabs of this app and try again.'));
  });

  const waiting = async () => result((await open).transaction('outbox').objectStore('outbox').count());
  const report = async (problem = null) => onChange({ waiting: await waiting(), problem });

  async function change(store, op, record) {
    const tx = (await open).transaction([store, 'outbox'], 'readwrite');   // both are saved, or neither
    const saved = done(tx);
    if (op === 'delete') tx.objectStore(store).delete(record.id); else tx.objectStore(store).put(record);
    tx.objectStore('outbox').add({ key: crypto.randomUUID(), store, op, record, at: Date.now() });
    await saved;                                                          // only now is it safe to say "Saved"
    await report();
    flush().catch(() => {});
  }

  let running = null;
  let again = false;
  function flush() {
    if (running) { again = true; return running; }            // a change may arrive as the last round ends
    running = (async () => { do { again = false; await send(); } while (again); })().finally(() => { running = null; });
    return running;
  }
  // One tab at a time, and never a fetch inside a database transaction: it would close while waiting.
  const send = () => (navigator.locks ? navigator.locks.request(`${name}-outbox`, sendAll) : sendAll());
  async function sendAll() {
    const db = await open;
    for (;;) {
      const cursor = await result(db.transaction('outbox').objectStore('outbox').openCursor());
      if (!cursor) return report();
      const { seq, key, ...body } = cursor.value;
      let response;
      try {
        response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key, ...headers }, body: JSON.stringify(body) });
      } catch { return report('offline'); }
      // Keep the change on every error. 4xx needs a person or a new sign-in, 5xx only needs time.
      if (!response.ok) return report(response.status);
      const tx = db.transaction('outbox', 'readwrite');
      const removed = done(tx);
      tx.objectStore('outbox').delete(seq);
      await removed;
    }
  }

  addEventListener('online', flush);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') flush(); });
  flush().catch(() => {});

  return {
    save: (store, record) => change(store, 'put', record),
    remove: (store, id) => change(store, 'delete', { id }),
    all: async (store) => result((await open).transaction(store).objectStore(store).getAll()),
    waiting, flush,
  };
}
```

---

# `pwa-rescue`: Rescue a Stuck Site

_Repairs a live site that a broken or forgotten service worker keeps old, blank or stuck, and removes a service worker for good. Use in an emergency when returning visitors see an old site, a blank page or endless reloads, or when an old PWA or service worker must be removed._

New visitors are fine, returning visitors see something old or nothing. A private window works. That is a service worker problem.

## Do this now

1. **Do not delete the worker file.** Then the browser gets a 404 and, depending on the browser and the moment, the old worker can stay in charge. Replace the file.
2. Find the exact address of the active worker. In the affected browser's console:

   ```js
   (await navigator.serviceWorker.getRegistrations()).map((r) => [r.scope, r.active?.scriptURL])
   ```

   It may be an address that no longer exists in the project, left by an earlier site or plugin.
3. Put `assets/sw.js` at **that** address. Send it as JavaScript with `Cache-Control: no-cache` and status 200, without a redirect.
4. Purge that address at the CDN.
5. Stop registering the old worker in the pages, or it comes straight back.
6. Ask before you deploy to a live site. Then check with a browser that has the problem.

The file removes the caches, unregisters itself and reloads the open tabs. It leaves IndexedDB, localStorage and cookies alone, so drafts and sign-ins survive.

Browsers look for a new worker on the next page load. People who do not come back today get the repair when they do. **Leave the file in place for at least several months.**

## Do not

- Do not send `Clear-Site-Data: "storage"` as the first step. It also deletes unsent work and signs people out.
- Do not rename the worker as a fix. The old one stays active for everyone who has it.
- Do not ship a new clever worker in the emergency. First remove, then find the cause.

## Endless reloads

Usually the page reloads on `controllerchange` without checking that an older worker was in charge, or the worker calls `skipWaiting()` on every start. Remove the reload first, then use `register.js` from `pwa-updates`.

## Afterwards

Find out what was saved that should not have been: often an error page, a page for a signed-in person, or `index.html` under the address of a script. Then set up the worker again with `pwa-service-worker`, and practice this rescue once on a test site.

Guides: [Debugging service workers](https://www.pwa.live/learn/debugging-service-workers/) · [Service worker lifecycle](https://www.pwa.live/learn/service-worker-lifecycle/)

### pwa-rescue/assets/sw.js

```js
/*! pwa-skills: pwa-rescue/sw.js 1.0.0 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
/*
 * Emergency service worker from PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
 *
 * Put this file at the SAME address as the broken worker. It takes over, removes the caches,
 * unregisters itself and reloads the open tabs, which then come straight from the server.
 * It does not touch IndexedDB, localStorage or cookies, so unsent work and sign-ins survive.
 * Leave it in place for months: people who come back late still need it.
 */
const PREFIX = '';   // set your app's cache prefix if another app shares this origin

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(PREFIX)).map((name) => caches.delete(name)));
    await self.clients.claim();                 // navigate() works only on tabs this worker controls
    const tabs = await self.clients.matchAll({ type: 'window' });
    await self.registration.unregister();
    await Promise.all(tabs.map((tab) => tab.navigate(tab.url).catch(() => {})));
  })());
});
// No fetch event on purpose: every request goes to the network.
```

---

# `pwa-service-worker`: Service Worker and Caching

_Adds a safe service worker with an offline page and picks the right caching strategy for pages, files, images and API answers. Use for offline support, sw.js, caching, cache-first, network-first, stale-while-revalidate, Workbox questions or an app that shows a browser error offline._

## Steps

1. Check for an existing worker and a framework tool first (`pwa-frameworks`).
2. Copy `assets/sw.js` to the web root as `/sw.js`, and `assets/offline.html` next to it.
3. Fill in the settings at the top:
   - `PRIVATE`: every address that shows one person's data. Read the routes, do not guess.
   - `HASHED`: folders where file names contain a hash. Wrong folders here mean old files forever.
   - `PRECACHE`: the offline page and the start page, plus what those two need. Not the whole site.
4. Adapt `offline.html` to the app's look and language. It must not load anything that is not precached.
5. Register it with `register.js` from `pwa-updates`.
6. Send `/sw.js` with `Cache-Control: no-cache`, on the server and at the CDN.
7. Prove it: run the offline check of `pwa-test`.

## Choose per kind of request

| Request | Strategy | Reason |
|---|---|---|
| Pages | Network first, 4 seconds, then the saved copy, then the offline page | Fresh when online, never a dead end |
| Files with a hash in the name | Cache first | The content never changes |
| Other CSS, JS, fonts, images | Saved copy first, refreshed in the background | Fast, at most one visit old |
| Public data, such as opening hours | Network first, or saved copy first if a bit old is fine | |
| Private data, sign-in, payment, anything but GET | Do not touch | A cache does not know who is signed in |

For data that people must read or change offline, use a database, not the cache: `pwa-offline-data`.

## Rules the template already follows

Keep these when you change it:

- Only complete answers (status 200) from the own domain are saved. An opaque answer from another domain can be an error, and Chrome counts it as several megabytes.
- Nothing marked `private` or `no-store` is saved.
- Answers that came through a redirect are not saved. Browsers refuse them for page loads.
- Range requests go to the network, or audio and video cannot seek.
- Only caches with the app's own prefix are deleted. Another app may live on the same domain.
- A new version waits until the person agrees. See `pwa-updates`.
- Built files stay in one cache across versions, because a tab opened earlier still asks for its old files.

## Single-page apps

If the server answers every address with the same `index.html`, change `page()` so that it falls back to the saved `/` instead of the offline page. Then the app itself must say that it is offline, and what still works.

## Do not

- Do not write `cache.addAll()` with a long list. One missing file stops the whole install.
- Do not save every answer "to be safe".
- Do not load code from another domain with `importScripts`.
- Do not put a version or hash into the worker's file name. Old visitors would never find the new one.

Guides: [Caching strategies](https://www.pwa.live/learn/caching-strategies/) · [Offline page](https://www.pwa.live/learn/offline-fallback-page/) · [Workbox and Serwist](https://www.pwa.live/learn/workbox-and-serwist/) · Free tools: [Strategy picker](https://www.pwa.live/tools/caching-strategy-picker/) · [Service worker generator](https://www.pwa.live/tools/service-worker-generator/)

### pwa-service-worker/assets/offline.html

```html
<!doctype html>
<!-- pwa-skills: pwa-service-worker/offline.html 1.0.0 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) -->
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>You are offline</title>
  <!-- Keep this page self-contained: everything it needs must be saved with it. -->
  <style>
    :root { color-scheme: light dark; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; font: 1rem/1.6 system-ui, sans-serif; }
    main { max-width: 32rem; padding: 2rem; }
    a { display: inline-block; padding: .6rem 1.2rem; border-radius: .5rem; background: #1d4ed8; color: #fff; text-decoration: none; }
    a:focus-visible { outline: 3px solid currentColor; outline-offset: 3px; }
  </style>
</head>
<body>
  <main>
    <h1>You are offline</h1>
    <p>This page is not saved on this device yet. Pages you opened before still work.</p>
    <!-- An empty address means "this page again", so it works without a script. -->
    <p><a href="">Try Again</a></p>
  </main>
</body>
</html>
```

### pwa-service-worker/assets/sw.js

```js
/*! pwa-skills: pwa-service-worker/sw.js 1.0.0 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
/*
 * Service worker template from PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
 *
 * Pages: network first with a time limit, then the saved copy, then the offline page.
 * Built files with a hash in the name: cache first. Other CSS, JS, fonts and images: saved copy
 * first, refreshed in the background. Everything private: never touched.
 *
 * Change the settings below, then raise VERSION with every release (or let your build do it).
 */
const VERSION = '1';
const PREFIX = 'app-';                       // only caches with this prefix are ever deleted
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/'];         // keep this list small: every visitor downloads it
const PAGE_TIMEOUT = 4000;                   // milliseconds before a saved page is used instead
const MAX_PAGES = 50;
const MAX_ASSETS = 200;
// Folders in which every file name carries a content hash, so a file never changes.
const HASHED = /^\/(assets|_next\/static|_astro|_nuxt|_app\/immutable)\//;
// Never read from or written to a cache. Add every address that shows one person's data.
const PRIVATE = /^\/(api|account|admin|auth|cart|checkout|login|logout)(\/|$)/;

const SHELL = `${PREFIX}shell-${VERSION}`;
const PAGES = `${PREFIX}pages-${VERSION}`;
// Not versioned on purpose. A tab opened before an update may still ask for its old files.
const ASSETS = `${PREFIX}assets`;

self.addEventListener('install', (event) => {
  // `reload` skips the browser's HTTP cache, so a new version never saves an old file.
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })))));
  // No skipWaiting() here. The page asks first, see the message event below.
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = [SHELL, PAGES, ASSETS];
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(PREFIX) && !keep.includes(name)).map((name) => caches.delete(name)));
    if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.headers.has('range')) return;                 // audio and video seek with ranges
  if (PRIVATE.test(url.pathname)) {
    // The network decides. Offline, a private page shows the offline page, never a saved copy.
    if (request.mode === 'navigate') event.respondWith(fromNetwork(event).catch(() => caches.match(OFFLINE_URL)));
    return;
  }
  if (request.mode === 'navigate') event.respondWith(page(event));
  else if (HASHED.test(url.pathname)) event.respondWith(cacheFirst(event));
  else if (['style', 'script', 'font', 'image'].includes(request.destination)) event.respondWith(refreshLater(event));
});

/** The page itself: navigation preload when the browser has started it, otherwise a request. */
async function fromNetwork(event) {
  return (await event.preloadResponse) || fetch(event.request);
}

/** A response may be kept only if every visitor could have received the same one. */
function mayStore(response) {
  const rules = (response.headers.get('cache-control') || '').toLowerCase();
  return response.status === 200 && response.type === 'basic' && !response.redirected && !/no-store|private/.test(rules);
}

async function store(name, request, response, max) {
  try {
    const cache = await caches.open(name);
    await cache.put(request, response);
    const keys = await cache.keys();                         // oldest first
    await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((key) => cache.delete(key)));
  } catch { /* storage is full or blocked: the visitor still gets the response */ }
}

async function page(event) {
  const network = fromNetwork(event).then((response) => {
    if (mayStore(response)) event.waitUntil(store(PAGES, event.request, response.clone(), MAX_PAGES));
    return response;
  });
  event.waitUntil(network.catch(() => {}));
  const saved = async () => (await match(PAGES, event.request)) || match(SHELL, event.request);
  let timer;
  const slow = new Promise((resolve) => { timer = setTimeout(resolve, PAGE_TIMEOUT); });
  try {
    const first = await Promise.race([network, slow]);
    if (first) return first;
    return (await saved()) || await network;                 // slow and nothing saved: keep waiting
  } catch {
    return (await saved()) || (await caches.match(OFFLINE_URL)) || Response.error();
  } finally {
    clearTimeout(timer);
  }
}

async function match(name, request) {
  return (await caches.open(name)).match(request);
}

async function cacheFirst(event) {
  const saved = await match(ASSETS, event.request);
  if (saved) return saved;
  const response = await fetch(event.request);
  if (mayStore(response)) event.waitUntil(store(ASSETS, event.request, response.clone(), MAX_ASSETS));
  return response;
}

async function refreshLater(event) {
  const saved = await match(ASSETS, event.request);
  const fresh = fetch(event.request).then((response) => {
    if (mayStore(response)) event.waitUntil(store(ASSETS, event.request, response.clone(), MAX_ASSETS));
    return response;
  });
  if (!saved) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return saved;
}
```

---

# `pwa-updates`: Updates

_Delivers new versions of a PWA safely, with a new version message, no lost work and no broken old tabs. Use when users see an old version, changes do not show up, skipWaiting or clients.claim questions, chunk load errors after a deploy, or when a service worker is registered._

## Steps

1. Copy `assets/register.js` and call `registerServiceWorker()` from the app's entry file.
2. Pass `onUpdate`. Show a small bar with a button, and call the function you receive when the person presses it.
3. Change something in `sw.js` with every release. The browser compares only that file. Let the build write a version or commit id into `VERSION`.
4. Check that `/sw.js` is sent with `Cache-Control: no-cache`, also at the CDN.
5. Keep the previous release's files on the server for some days.

```js
registerServiceWorker({
  onUpdate: (apply) => {
    const bar = document.querySelector('#update-bar');      // <div id="update-bar" role="status" hidden>
    bar.hidden = false;
    bar.querySelector('button').onclick = apply;
  },
});
```

## Why the new version waits

Two versions would otherwise run at the same time: an old page with new caches. The person presses the button, the waiting worker takes over, and every open tab reloads once.

`skipWaiting()` without asking is acceptable only if there are no forms, no lazy-loaded files and nothing to lose.

## The problem nobody sees while testing

An open tab still belongs to the old release. When someone opens a part of the app that loads later, the tab asks for an old file. If the update deleted it from the cache and the deploy deleted it from the server, that part fails. In [our tests](https://www.pwa.live/research/service-worker-updates/) this happened in 12 of 12 runs, while new pages worked every time.

So test each release like this:

1. Open the old version and leave one lazy part unopened.
2. Deploy.
3. Open that part in the old tab.
4. Press the update button, and check that typed text is not lost without a warning.

Also catch the error: when a dynamic `import()` fails, offer a reload instead of an empty screen.

## "My change does not show up"

| Check | Fix |
|---|---|
| A worker is "waiting to activate" in DevTools | Normal. Press the update button or close all tabs |
| `sw.js` is still the old text when you open it in the browser | A CDN or server keeps it. Send `no-cache` and purge once |
| `sw.js` did not change in this release | Raise the version |
| The file is in the `HASHED` folder but has no hash | Fix the setting |
| It works in a private window | The old worker is still active. Same fixes as above |
| Everyone is stuck | `pwa-rescue` |

Do not tell users to clear their browser data. That also deletes their unsent work.

Guides: [Service worker lifecycle](https://www.pwa.live/learn/service-worker-lifecycle/) · Study: [The Hidden Risks of Service Worker Updates](https://www.pwa.live/research/service-worker-updates/)

### pwa-updates/assets/register.js

```js
/*! pwa-skills: pwa-updates/register.js 1.0.0 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
/*
 * Registers the service worker and tells people when a new version is ready.
 * From PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
 *
 *   import { registerServiceWorker } from './register.js';
 *   registerServiceWorker({ onUpdate: (apply) => showBar('A new version is ready.', apply) });
 *
 * Call apply() only after the person agrees: it reloads every open tab of the app.
 */
export async function registerServiceWorker({ url = '/sw.js', scope, onUpdate = () => {}, checkEvery = 60 * 60 * 1000 } = {}) {
  if (!('serviceWorker' in navigator)) return null;
  if (document.readyState !== 'complete') await new Promise((done) => addEventListener('load', done, { once: true }));

  let asked = false;
  let reloading = false;
  // The first install also changes the controller. Reload only when an older worker was in charge.
  let hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloading) { reloading = true; location.reload(); }
    hadController = true;
  });

  let registration;
  try {
    registration = await navigator.serviceWorker.register(url, scope ? { scope } : undefined);
  } catch (error) {
    console.error('The service worker did not register.', error);   // the site itself keeps working
    return null;
  }

  const offer = (worker) => {
    if (asked || !navigator.serviceWorker.controller) return;
    asked = true;
    onUpdate(() => worker.postMessage({ type: 'SKIP_WAITING' }));
  };
  const watch = (worker) => {
    if (!worker) return;
    worker.addEventListener('statechange', () => { if (worker.state === 'installed') { asked = false; offer(worker); } });
  };
  if (registration.waiting) offer(registration.waiting);
  watch(registration.installing);
  registration.addEventListener('updatefound', () => watch(registration.installing));

  // An installed app can stay open for days without loading a page. Look for updates on return.
  let last = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - last < checkEvery) return;
    last = Date.now();
    registration.update().catch(() => {});
  });
  return registration;
}
```
