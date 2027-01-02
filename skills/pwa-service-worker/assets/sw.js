/*! pwa-skills: pwa-service-worker/sw.js 1.2.1 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
/*
 * Service worker template from PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
 *
 * Pages: network first with a time limit, then the saved copy, then the offline page.
 * Built files with a hash in the name: cache first. Other CSS, JS, fonts and images: saved copy
 * first, refreshed in the background. Data and other files of the PUBLIC list: network first. Everything private: never touched.
 *
 * Change the settings below, then raise VERSION with every release (or let your build do it).
 * In a sub-folder these settings stay as they are: for an app in /shop/, 'offline.html' is /shop/offline.html,
 * and the patterns see /shop/account as /account. Files from outside, such as /assets/app.js, keep their full address.
 * Only the page that registers this file has to name it: registerServiceWorker({ url: '/shop/sw.js' }).
 */
const VERSION = '1';
// Required. It opens for everyone, shows nobody's data and needs no other file.
const OFFLINE_URL = 'offline.html';
// More pages and files for the first start without a connection. Every visitor downloads them.
// './' is the start page. Add it only when it shows the same to everyone, signed in or not, together with
// what it needs and with the start_url of the manifest: ['./', './?source=pwa', 'app.js', 'style.css'].
// Start pages often greet people by name, so without './' in this list the start page is never saved.
const PUBLIC = [];
const PAGE_TIMEOUT = 4000;                   // milliseconds before a saved page is used instead
const MAX_PAGES = 50;
const MAX_ASSETS = 200;
// Folders in which every file name carries a content hash, so a file never changes. Everything in them is answered from the cache
// for good, to everyone. Does your app have pages or data in one of them, such as /assets/42? Take it off this list.
const HASHED = /^\/(assets|_next\/static|_astro|_nuxt|_app\/immutable)\//;
// Never read from or written to a cache. Add every address that shows one person's data. "account" is also /account.html.
const PRIVATE = /^\/(api|account|admin|auth|cart|checkout|login|logout)(\/|$)/i;
// The same for addresses with one of these names, such as ?token=..., ?user[api_key]=..., ?session_id=... or ;jsessionid=...
// Only the names on this list count. An address with a secret in its path, such as /reset/4f3a9c1b, belongs on PRIVATE.
const PRIVATE_QUERY = /[?&;](code|otp|sid|sig|pass|[^=&;]*(key|token|secret|password|pwd|[^a-z=&;]pass|auth|ticket|credentials?|email|signature|session([_-]?id)?|sessid|jwt))\]?=/i;
// "Vary: Cookie" from the server means that a page or a file can differ from person to person. Such answers are not saved.
// true only when they are the same for everyone, for example in a blog whose cache plugin always sends it.
const SAVE_COOKIE_PAGES = false;
// The PREFIX in your copy of 1.0.0. The caches of that copy are cleaned up at the update, see SKILL.md.
const OLD_PREFIX = 'app-';

const SCOPE = new URL(self.registration.scope);
const BASE = SCOPE.pathname.replace(/\/?$/, '/');
const OFFLINE = new URL(OFFLINE_URL, SCOPE.origin + BASE).href;
/** The address under which something is saved. Many sign-in services put a token behind the "#", so that part never gets into a cache. */
const keyOf = (url) => url.href.split('#')[0];
const LIST = [...new Set(PUBLIC.map((entry) => keyOf(new URL(entry, SCOPE.origin + BASE))))];
// Every name begins with the folder of this app and a space. Addresses have no spaces, so two apps on
// one domain never use the same cache. Only caches that begin like this are ever deleted. The one exception is leaveOldCaches().
const OWN = `${SCOPE.pathname}${SCOPE.search} `;
const SHELL = `${OWN}shell-${VERSION}`;
const PAGES = `${OWN}pages-${VERSION}`;
// Not versioned on purpose. A tab opened before an update may still ask for its old files.
const ASSETS = `${OWN}assets`;

/** An address as the patterns see it: from the folder of the app on, with readable letters and single slashes. Many servers read %2F as a slash too. */
function readable(path) {
  return path.replace(/(%[\da-f]{2})+/gi, (letters) => { try { return decodeURI(letters); } catch { return letters; } }).replace(/(\/|%2f)+/gi, '/');
}
const isInside = (url) => url.origin === SCOPE.origin && url.pathname.startsWith(SCOPE.pathname) && `${url.pathname}/`.startsWith(BASE);
const FOLDER = readable(BASE);
const pathOf = ({ pathname }) => { const path = readable(pathname); return `${path}/`.startsWith(FOLDER) ? `/${path.slice(FOLDER.length)}` : path; };
// index.html, index.php and so on are the start page too. index.js and index.css are only files.
const isStart = (url) => isInside(url) && /^\/(index\.(?!m?js$|css$)\w+)?$/i.test(pathOf(url).replace(/;.*$/, ''));
const START_IS_PUBLIC = LIST.some((href) => isStart(new URL(href)));
// A list from 1.0.0 may name the folder of the app, so the full address counts too. Not when the app lives in a folder such as /admin/.
const isPrivate = (url) => isListed(pathOf(url)) || (!isListed(FOLDER) && isListed(readable(url.pathname)));
// /account.html, /account.php and /account;id=1 are /account too. /account.js is only a file.
const isListed = (path) => PRIVATE.test(path) || PRIVATE.test(path.replace(/(\.(html?|php|aspx?|jsp))?(;[^/]*)?(?=\/|$)/gi, ''));
// For everything that comes with cookies, so not for the PUBLIC list. What people open may also be a PDF, a script or a picture
// with their name. Only the scripts, styles and fonts in a HASHED folder are the same for everyone, whatever the server says.
const isBuilt = (url, response) => HASHED.test(pathOf(url)) && /javascript|css|font/i.test(response.headers.get('content-type'));
const isPersonal = (url, response) => !SAVE_COOKIE_PAGES && !isBuilt(url, response) && /\b(cookie|authorization)\b/i.test(response.headers.get('vary'));
const isClosed = (response) => /no-store|private/i.test(response.headers.get('cache-control'));
/** The server has a problem of its own. That can be different in a minute, and it says nothing about the file. */
const isBusy = ({ status }) => status >= 500 || [408, 425, 429].includes(status);
/** For weeks, a year or "immutable": the server promises that a change gets a new address, such as app.js?ver=2. */
const isLasting = (response) => /immutable|max-age=\d{7}/i.test(response.headers.get('cache-control'));

/**
 * Decides alone what may be saved, at the installation and on every visit. Returns the reason against
 * it, or '' for yes. Without a response it judges only the address. A page with a name in it that comes
 * without a Cache-Control header looks public from here: only PRIVATE and the server can stop it.
 * `opened`: people opened this address as a page. Then /docs/next.js or /wiki/File:Cat.jpg may be one.
 */
function reasonAgainst(url, response, opened = false) {
  if (url.origin !== SCOPE.origin) return 'it is on another domain';
  if (isPrivate(url)) return 'its address is on the PRIVATE list';
  const secret = PRIVATE_QUERY.exec(readable(url.pathname + url.search));
  if (secret) return `its address contains "${secret[0].slice(1)}", which can be a token or something else for one person. See PRIVATE_QUERY in the worker`;
  if (isStart(url) && !START_IS_PUBLIC) return `the start page is not on the PUBLIC list${url.search ? ', and it stays the start page with anything behind the "?"' : ''}`;
  if (!response) return '';
  const header = (name) => (response.headers.get(name) || '').toLowerCase();
  const isPage = isHTML(response);
  if (response.redirected || response.type === 'opaqueredirect') return 'it leads to another address. Does that one open for everyone? Then use it';
  // 'basic' comes from the own domain, 'default' was made by a script. Everything else is from somewhere else.
  if (!['basic', 'default'].includes(response.type) || response.status !== 200) return `the server answers with status ${response.status}`;
  if (isClosed(response)) return 'the server marks it "private" or "no-store"';
  if (header('vary').includes('*')) return 'the server says that every answer is different (Vary: *)';
  if (isPage && !isInside(url)) return 'it is a page outside the folder of this app';
  if (isPage && !opened && /\.(m?js|css|json|webmanifest|woff2?|ttf|otf|png|jpe?g|gif|webp|avif|svg|ico|mp3|ogg|wav|m4a|mp4|webm|wasm|pdf|txt|xml|geojson|glb)$/i.test(url.pathname)) return 'the server sends a page instead of the file';
  return '';
}

/**
 * Asks without cookies, so the server cannot put a name into it, and past the HTTP cache, so it is never an old file.
 * `lost`: a transfer failed, the server is busy, or a listed document is unusable.
 */
async function load(href, previous = []) {
  const url = new URL(href);
  let why = reasonAgainst(url);
  const response = why ? null : await fetch(href, { cache: 'no-store', credentials: 'omit', redirect: 'manual' }).catch(() => null);
  let lost = !why && (!response || isBusy(response));
  if (!why) why = response ? reasonAgainst(url, response) : 'it does not load';
  // Everything has to be here before the first file is saved. Otherwise a cache could hold a half of two releases.
  if (!why) {
    const copy = response.clone();
    const body = await (isHTML(response) ? copy.text() : copy.blob()).catch(() => null);
    if (body === null) { why = 'it did not load completely'; lost = true; }
    else if (href === OFFLINE) why = fallbackProblem(body);
    else {
      if (typeof body === 'string') why = body.trim() ? '' : 'the HTML is empty';
      else if (await expectsHTML(url, previous)) why = 'a page must be served as HTML';
      lost = Boolean(why);
    }
  }
  return { href, response, why, lost, name: url.origin === SCOPE.origin ? url.pathname : href };
}

const isHTML = (response) => ['text/html', 'application/xhtml+xml'].includes((response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase());

// The PUBLIC list also contains data and assets. A path without an extension can be either a page or a data feed.
// Only use earlier HTML for this exact address in this app's page and shell caches as evidence.
async function expectsHTML(url, previous) {
  const path = pathOf(url).replace(/;.*$/, '');
  if (isInside(url) && (path === '/' || /^\/index\.(?:php|aspx?|jsp)$/i.test(path) || /\.x?html?$/i.test(path))) return true;
  for (const cacheName of previous) {
    const saved = await caches.match(url.href, { cacheName, ignoreVary: true });
    if (saved && isHTML(saved)) return true;
  }
  return false;
}

// A worker has no DOMParser. Check ordinary start tags and their attributes, never grant an exception for a marker.
// This is a diagnostic for static HTML. Only a visit can tell whether the page works or a script asks for a sign-in.
function fallbackTags(text) {
  let marked = false;
  const tags = /<!--|<([a-z][^\s/>]*)/gi;
  // Read one token at the current position. Browsers recover from a slash, adjacent attributes after a closing
  // quote and apostrophes inside unquoted values. A '>' inside a quoted value does not end the start tag.
  const tokens = /[\s/]+|>|([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*)))?|./gy;
  for (let tag; (tag = tags.exec(text));) {
    if (!tag[1]) {
      const end = text.indexOf('-->', tags.lastIndex);
      if (end < 0) break;
      tags.lastIndex = end + 3;
      continue;
    }
    const name = tag[1].toLowerCase();
    tokens.lastIndex = tags.lastIndex;
    let mark = false; let type;
    for (let attr; (attr = tokens.exec(text));) {
      if (attr[0] === '>') break;
      if (!attr[1]) continue;
      const key = attr[1].toLowerCase();
      if (key === 'data-offline-fallback') mark = true;
      if (key === 'type' && type === undefined) type = attr[2] ?? attr[3] ?? attr[4] ?? '';
    }
    if (!tokens.lastIndex) break;
    tags.lastIndex = tokens.lastIndex;
    if (/^(script|style|textarea|title)$/.test(name)) {
      const end = new RegExp('</' + name + '\\s*>', 'ig');
      end.lastIndex = tags.lastIndex;
      if (!end.exec(text)) break;
      tags.lastIndex = end.lastIndex;
      continue;
    }
    if (name === 'input' && /^password$/i.test(type)) return { password: true };
    if (mark) marked = true;
  }
  return { marked };
}

// A host can return an empty file or a JSON error with status 200, also when refreshing a saved start page.
function fallbackProblem(text) {
  if (typeof text !== 'string') return 'must be served as HTML';
  if (!text.trim()) return 'is empty. Supply an offline page that opens on its own';
  // Some hosts send the app itself for unknown addresses. Allow unmarked custom HTML with a warning.
  const url = new URL(OFFLINE);
  const { marked, password } = fallbackTags(text);
  if (password) return 'shows a sign-in in place of the offline page. It must open without a sign-in';
  if (!isStart(url) && !marked) {
    console.warn(`Service worker: "${url.pathname}" has no data-offline-fallback mark. Is it really your offline page? Open it and look.`);
  }
  return '';
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    let offline = await load(OFFLINE);
    if (offline.lost) offline = await load(OFFLINE);         // a connection can break once
    // Never asked for with the sign-in: the page can then hold a name, and no header has to say so.
    // Nothing is saved yet. The installation fails here, and the version before this one stays in charge.
    if (offline.why) throw new Error(`Service worker not installed: it needs the offline page "${offline.name}", but ${offline.why}. It has to be a page that opens for everyone, without a sign-in.`);
    const previous = (await caches.keys()).filter((name) => name.startsWith(OWN + 'shell-') || name.startsWith(OWN + 'pages-'));
    const files = await Promise.all(LIST.filter((href) => href !== OFFLINE).map((href) => load(href, previous)));
    // What the rules refuse is left out. What does not arrive stops the installation: the version before is complete, this one would have a hole.
    const stop = ({ name, why }) => { throw new Error(`Service worker not installed: "${name}" is on the PUBLIC list, but ${why}. The browser tries again later.`); };
    files.filter(({ lost }) => lost).forEach(stop);
    const cache = await caches.open(SHELL);
    await cache.put(OFFLINE, offline.response);
    await Promise.all(files.map(async ({ href, response, why, name }) => {
      if (!why) return cache.put(href, response).catch(() => stop({ name, why: 'the device has no room for it' }));
      console.warn(`Service worker: "${name}" is not saved for offline use, because ${why}.`);
      return cache.delete(href);
    }));
  })());
  // No skipWaiting() here. The page asks first, see the message event below.
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = [SHELL, PAGES, ASSETS];
    const names = await caches.keys();
    for (const name of names.filter((one) => one.startsWith(OWN) && !keep.includes(one))) {
      if (name.startsWith(`${OWN}shell-`)) await clean(name, moveHashed);
      await caches.delete(name);
    }
    await leaveOldCaches(names);
    // The rules can be stricter than in the release before. A file that this version brings itself needs no older copy.
    await clean(SHELL, (url, response) => url.href !== OFFLINE && (!LIST.includes(url.href) || reasonAgainst(url, response)));
    await clean(PAGES, (url, response) => url.hash || url.pathname === new URL(OFFLINE).pathname || reasonAgainst(url, response, true) || isPersonal(url, response) || match(SHELL, url.href));
    await clean(ASSETS, (url, response) => url.hash || reasonAgainst(url, response) || isPersonal(url, response) || isOldCode(url, response) || match(SHELL, url.href));
    if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
    await self.clients.claim();
  })());
});

/** Scripts and styles without a hash belong to the pages of the version before. Those pages are gone, and a new page must not meet them. */
const isOldCode = (url, response) => !HASHED.test(pathOf(url)) && /javascript|css/i.test(response.headers.get('content-type'));

/** Deletes single entries of a cache. */
async function clean(name, isWrong) {
  const cache = await caches.open(name);
  await Promise.all((await cache.keys()).map(async (request) => {
    if (await isWrong(new URL(request.url), await cache.match(request))) await cache.delete(request);
  }));
  return cache;
}

/** A tab from before the update may still ask for its files with a hash. They move to ASSETS, everything else can go. */
async function moveHashed(url, response) {
  if (HASHED.test(pathOf(url)) && !reasonAgainst(url, response)) await caches.open(ASSETS).then((cache) => cache.put(keyOf(url), response)).catch(() => { /* no room: deleting goes on */ });
  return true;
}

/**
 * For the step from 1.0.0, where every app on a domain used the same names. Does nothing without a sign that 1.0.0
 * worked for this app: a saved page in this folder itself or above it. A picture or a style there says nothing, because an
 * app further down may use it too. Then it deletes only the entries in the folder of this app. Files with a hash move to
 * the new cache first. An app in a folder further down keeps its entries when it has caches with the new names, or a page
 * of its own in an old one whose name begins with "offline".
 */
async function leaveOldCaches(names) {
  const old = names.filter((name) => name.startsWith(OLD_PREFIX) && /^(shell-.+|pages-.+|assets)$/.test(name.slice(OLD_PREFIX.length)));
  let wasHere = false;
  const folders = names.filter((name) => /^\/\S* /.test(name)).map((name) => name.replace(/[? ].*$/, '').replace(/\/?$/, '/'));
  for (const name of old.filter((one) => one !== `${OLD_PREFIX}assets`)) {
    const saved = (await (await caches.open(name)).keys()).map(({ url }) => new URL(url));
    const folderOf = ({ pathname }) => pathname.replace(/[^/]*$/, '');
    const isPage = ({ pathname }) => !/\.(?!(html?|php|aspx?|jsp)$)\w+$/i.test(pathname);
    wasHere ||= saved.some((url) => url.href === OFFLINE || (isPage(url) && BASE.startsWith(folderOf(url))));
    if (name.startsWith(`${OLD_PREFIX}shell-`)) folders.push(...saved.filter((url) => /\/offline[^/]*$/i.test(url.pathname) && url.href !== OFFLINE && !LIST.includes(url.href)).map(folderOf));
  }
  if (!wasHere) return;
  const others = folders.filter((folder) => folder !== BASE && folder.startsWith(BASE));
  for (const name of old) {
    const isOurs = (url) => isInside(url) && !others.some((folder) => url.pathname.startsWith(folder));
    // What a person has opened is not a file of the app, also when it lies in a HASHED folder.
    const opened = name.startsWith(`${OLD_PREFIX}pages-`);
    const cache = await clean(name, (url, response) => isOurs(url) && (opened || moveHashed(url, response)));
    if (!(await cache.keys()).length) await caches.delete(name);
  }
}

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.headers.has('range')) return;                 // audio and video ask for parts of a file, so they need the server
  if (request.headers.has('authorization')) return;         // a script asks for one person
  const isPage = request.mode === 'navigate';
  const isFile = ['style', 'script', 'font', 'image'].includes(request.destination);
  const why = reasonAgainst(url);
  if (why) {
    if ((isPage || isFile) && !isPrivate(url)) explain(url, why);
    // The network decides. Offline, a private page shows the offline page, never a copy that this worker saved.
    if (isPage) event.respondWith(fromNetwork(event).catch(offlinePage));
    return;
  }
  if (isPage) event.respondWith(page(event));
  else if (HASHED.test(pathOf(url))) event.respondWith(cacheFirst(event));
  else if (isFile) event.respondWith(refreshLater(event));
  else if (LIST.includes(keyOf(url))) event.respondWith(networkFirst(event));
});

/** Says why something will not open offline: once for each address as long as the worker runs, and without the values in it. */
const said = new Set();
function explain(url, why) {
  const line = `Service worker: "${url.pathname.replace(/;.*$/, '')}" is not saved for offline use, because ${why}.`;
  if (!said.has(line)) console.info(line);
  said.add(line);
}

/** The page itself: navigation preload when the browser has started it, otherwise a request. */
async function fromNetwork(event) {
  return (await event.preloadResponse) || fetch(event.request);
}

const offlinePage = async () => (await match(SHELL, OFFLINE)) || Response.error();

/** Saves a copy of an answer while the page already gets it. */
function store(event, name, response, max = Infinity) {
  const url = new URL(event.request.url);
  const listed = name === SHELL;                            // asked for without cookies, so nobody's name can be in it
  const personal = !listed && isPersonal(url, response);
  // The server says now that this is for one person, asks for a sign-in, or has the page no more. A copy from before must not be
  // shown again. A script that is gone may still belong to a saved page, and some file hosts say 403 for "gone".
  const isGone = response.status === 401 || (response.status === 403 && event.request.destination === 'image') || (name === PAGES && ([403, 404, 410].includes(response.status) || response.type === 'opaqueredirect'));
  if (!listed && (isGone || (response.status === 200 && (personal || isClosed(response))))) event.waitUntil(caches.open(name).then((cache) => cache.delete(keyOf(url), { ignoreVary: true })).catch(() => {}));
  const why = reasonAgainst(url, response, name === PAGES) || (personal && 'the server says that it depends on who is signed in (Vary: Cookie). See SAVE_COOKIE_PAGES in the worker');
  if (!why && name === PAGES) event.waitUntil(savePage(url, response.clone(), max).catch(() => {}));
  else if (!why) event.waitUntil(put(name, keyOf(url), response.clone(), max));
  else if (response.status === 200) explain(url, why);       // a redirect or a page that does not exist needs no explanation
}

// Only public, successful navigations reach here. Keep serving the live response while checking the copy.
async function savePage(url, response, max) {
  const key = keyOf(url);
  if (isHTML(response)) {
    if (!(await response.clone().text()).trim()) return explain(url, 'the HTML is empty');
  } else {
    // A text file or a PDF may be opened in its own right. It cannot replace a saved HTML document.
    const previous = (await match(PAGES, key)) || await match(SHELL, key);
    if (previous && isHTML(previous)) return explain(url, 'the saved page is HTML and this answer is not');
  }
  await put(PAGES, key, response, max);
}

async function put(name, url, response, max) {
  try {
    const cache = await caches.open(name);
    await cache.put(url, response);
    const keys = await cache.keys();                         // oldest first
    await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((key) => cache.delete(key)));
  } catch { /* storage is full or blocked: the visitor still gets the response */ }
}

async function match(name, request) {
  return (await caches.open(name)).match(request, { ignoreVary: true });
}

/**
 * Is this page older than the copy that came with this version? Without a Date from the server nobody knows. Then it counts
 * as older, except when the browser may not keep it: such an answer comes from the server itself.
 */
async function isOlder(response, request) {
  const own = await match(SHELL, request);
  if (!own) return false;
  const [now, then] = [response, own].map(({ headers }) => Date.parse(headers.get('date')));
  return now && then ? now < then : !/no-cache|no-store|max-age=0\b/i.test(response.headers.get('cache-control'));
}

async function page(event) {
  const saved = async () => (await match(PAGES, event.request)) || match(SHELL, event.request);
  const network = (async () => {
    let response = await fromNetwork(event);
    // The browser may hand out the page of the release before, for as long as the server had allowed it. Then ask the server itself.
    if (response.status === 200 && await isOlder(response, event.request)) {
      response = await fetch(event.request, { cache: 'no-cache' });
      if (isBusy(response)) return (await saved()) || response;
    }
    // Everyone gets the offline page that was loaded without a sign-in, also when a signed-in person opens its address.
    const own = new URL(event.request.url).pathname === new URL(OFFLINE).pathname && await match(SHELL, event.request);
    if (new URL(event.request.url).pathname !== new URL(OFFLINE).pathname) store(event, PAGES, response, MAX_PAGES);
    else if (own && isStart(new URL(OFFLINE))) refreshOwn(event, own);
    return response;
  })();
  event.waitUntil(network.catch(() => {}));
  let timer;
  const slow = new Promise((resolve) => { timer = setTimeout(resolve, PAGE_TIMEOUT); });
  try {
    const first = await Promise.race([network, slow]);
    if (first) return first;
    return (await saved()) || await network;                 // slow and nothing saved: keep waiting
  } catch {
    return (await saved()) || offlinePage();
  } finally {
    clearTimeout(timer);
  }
}

// Both look into SHELL first: the file of this version wins over a copy from an earlier visit.
async function cacheFirst(event) {
  const saved = (await match(SHELL, event.request)) || await match(ASSETS, event.request);
  if (saved) return saved;
  const response = await fetch(event.request);
  store(event, ASSETS, response, MAX_ASSETS);
  return response;
}

async function refreshLater(event) {
  const own = await match(SHELL, event.request);
  if (own) { refreshOwn(event, own); return own; }
  const saved = await match(ASSETS, event.request);
  // The browser may hold an old file for as long as the server once allowed, and a new page must not get an old script.
  // So the server is asked, and mostly answers "not changed". Not for a file that lasts: asking for all of them on
  // every page would double the requests. After an update nothing is saved, so then it asks.
  const ask = !(saved && isLasting(saved)) && ['style', 'script'].includes(event.request.destination);
  const fresh = fetch(event.request, ask ? { cache: 'no-cache' } : {}).then((response) => {
    store(event, ASSETS, response, MAX_ASSETS);
    return response;
  });
  if (!saved) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return saved;
}

/**
 * Asks for a newer copy of a file of the PUBLIC list. Nobody waits for it. Without cookies and past the HTTP cache, as at the
 * installation: "no-cache" is not enough, because after a "not changed" the browser hands out what it had kept for the
 * person who is signed in. With the ETag of our own copy the server need not send the whole file again (status 304).
 */
function refreshOwn(event, own) {
  const etag = own.headers.get('etag');
  const options = { cache: 'no-store', credentials: 'omit', redirect: 'manual', headers: etag ? { 'If-None-Match': etag } : {} };
  const url = new URL(event.request.url);
  event.waitUntil(fetch(keyOf(url), options).then(async (response) => {
    if (keyOf(url) === OFFLINE && response.status === 200) {
      const problem = fallbackProblem(isHTML(response) ? await response.clone().text() : null);
      if (problem) return explain(url, problem);
    } else if (response.status === 200) {
      if (isHTML(own) && !isHTML(response)) return explain(url, 'the saved page is HTML and this answer is not');
      if (isHTML(response) && !(await response.clone().text()).trim()) return explain(url, 'the HTML is empty');
    }
    store(event, SHELL, response);
  }).catch(() => {}));
}

/** Data, web workers, sound and Wasm of the PUBLIC list: from the server, and the saved copy without a connection. */
async function networkFirst(event) {
  const own = await match(SHELL, event.request);
  const lasts = own && isLasting(own);                      // then the browser's own cache may answer, as without a worker
  try {
    const response = await fetch(event.request, lasts ? {} : { cache: 'no-cache' });
    if (own && !lasts) refreshOwn(event, own);              // this answer can be for the person who is signed in, so it is not saved
    return response;
  } catch {
    return own || Response.error();
  }
}
