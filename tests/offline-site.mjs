// A shop on which every page looks alike, for the tests of the two offline checks. It brings its own worker and offline
// pages, so that these tests say nothing about our templates and do not depend on them.
import { goodFiles as templates, start } from './site.mjs';

/** The icon of these apps opens the start page itself. With the /?source=pwa of our manifest the worker needs that address on its list too. */
export function goodFiles() {
  const files = templates(); const file = files.get('/manifest.webmanifest');
  return files.set('/manifest.webmanifest', { ...file, body: file.body.replace('"start_url": "/?source=pwa"', '"start_url": "/"') });
}

const INTRO = 'Welcome to the Little Workshop in the old harbour. We repair lamps, chairs, radios and bicycles, and we have done so since nineteen seventy four. Our door is open from Tuesday to Saturday. Bring your broken things along, have a cup of tea and look over our shoulders while we work. Everybody is welcome, also people who only want to look around.';
const HEAD = '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Little Workshop</title><link rel="manifest" href="/manifest.webmanifest">';
/** Every page has the same title, the same menu, the same heading at the top and the same first 300 characters. */
export const page = (own, { heading = 'Little Workshop', scripts = '', mark = '' } = {}) => `<!doctype html><html lang="en"><head>${HEAD}</head><body${mark}><nav><a href="/">Home</a> <a href="/hours">Hours</a> <a href="/orders">Orders</a></nav><main><h1>${heading}</h1><p>${INTRO}</p><div id="own">${own}</div></main>${scripts}<script>navigator.serviceWorker.register('/sw.js')</script></body></html>`;
const fill = (from, wait = 0, otherwise = '', into = '#own') => `<script>setTimeout(() => fetch('${from}').then((r) => r.text()).then((text) => { document.querySelector('${into}').innerHTML = text; }).catch(() => { ${otherwise} }), ${wait})</script>`;

/** The offline pages. None of them may ever pass as the page that somebody visited. */
export const FALLBACKS = {
  // It asks for a script after it has loaded, and is often left before the answer comes.
  marked: page('<p>You are offline. This page is not saved on this device yet.</p>', { mark: ' data-offline-fallback', scripts: "<script>addEventListener('load', () => document.body.append(Object.assign(document.createElement('script'), { src: '/parts/hint.js' })))</script>" }),
  'without the mark': page('<p>You are offline. This page is not saved on this device yet.</p>'),
  translated: page('<p>Du bist offline. Diese Seite ist noch nicht auf diesem Gerät gespeichert.</p>'),
  'with another heading': page('<p>Back soon.</p>', { heading: 'Take a break' }),
};

export const RULES = 'We write down every lamp, every chair and every radio with a number, a name and a day. Please bring your ticket and some patience. When something takes longer we call you in the evening, never at night. You can pay with card, cash or a cake for the whole team. Things that nobody collects within one year go to the school next door, and the school is always happy about them.';

/** What each address answers with a connection. `text` is what only this page has, `answer` what the offline check has to say. */
export const PAGES = {
  '/hours': { body: page('<h2>Opening hours</h2><p>Tuesday 9 to 6, Saturday 10 to 2. Closed in August.</p>'), text: 'Closed in August', answer: 'works' },
  '/short': { body: page('<p>Ring twice.</p>'), text: 'Ring twice', answer: 'works' },
  '/late': { body: page('<p>Loading</p>', { scripts: fill('/parts/late', 3000) }), text: 'Radio seven is ready', answer: 'works' },
  '/clock': { body: page('<p>Now serving number seven of the blue row.</p><p id="time"></p>', { scripts: "<script>setInterval(() => { document.querySelector('#time').textContent = `It is ${new Date().toISOString()} ${Array.from({ length: 9 }, () => Math.random().toString(36).slice(2)).join(' ')}`; }, 100)</script>" }), text: 'Now serving number seven', answer: 'works' },
  '/banner': { body: page('<p>Three chairs wait for new legs.</p>', { scripts: `<script>fetch('/parts/never').catch(() => { document.body.insertAdjacentHTML('afterbegin', '<p role="status">You are offline</p>'); })</script>` }), text: 'Three chairs wait', answer: 'works' },
  '/unsaved': { body: page('<h2>Prices</h2><p>A new cable costs 12 euros, a new plug costs 4 euros.</p>'), text: 'A new cable costs', answer: 'fails' },
  '/unsaved-short': { body: page('<p>Tea is free.</p>'), text: 'Tea is free', answer: 'fails' },
  '/empty': { body: page('<p>Loading</p>', { scripts: fill('/parts/empty') }), text: 'Order twelve', answer: 'not a pass' },
  '/script-only': { body: page('', { scripts: '<script src="/parts/draw.js"></script>' }), text: 'Drawn by a script', answer: 'not a pass' },
  '/button': { body: page('<p>Count the lamps with this button.</p><button id="count">Count</button>', { scripts: '<script src="/parts/button.js"></script>' }), text: 'Count the lamps', answer: 'not proven' },
  '/crash': { body: page('<p>Bicycle nine has two new wheels and a bell.</p>', { scripts: fill('/parts/crash', 0, "document.querySelector('main').innerHTML = '<h1>Little Workshop</h1><p>Something went wrong.</p>'") }), text: 'Bicycle nine', answer: 'fails' },
  '/gone': { body: page('<p>This page does not exist.</p>'), status: 404, text: 'Vacancies', answer: 'fails' },
  '/gone-200': { body: page('<p>This page does not exist.</p>'), text: 'Vacancies', answer: 'not proven' },
  '/lost': { body: page('<h2>Jobs</h2><p>We look for somebody who can sew sails.</p>'), text: 'sew sails', answer: 'fails' },
  '/lost-200': { body: page('<h2>Courses</h2><p>Learn to mend a chair in one evening.</p>'), text: 'mend a chair', answer: 'fails' },
  '/orders': { to: '/login?back=orders', text: 'Your orders', answer: 'not proven' },
  '/session': { body: page('<p>Repair number five is on the bench.</p>', { scripts: fill('/parts/session', 0, "location.href = '/login'") }), text: 'Repair number five', answer: 'fails' },
  '/item?id=1': { body: page('<h2>Lamp one</h2><p>Green glass, 40 euros.</p>'), text: 'Lamp one', answer: 'works' },
  '/item?id=2': { body: page('<h2>Lamp two</h2><p>Green glass, 60 euros.</p>'), text: 'Lamp two', answer: 'fails' },
  '/broken': { body: page('<p>Our van stands in the yard.</p>'), text: 'Our van', answer: 'fails' },
  // The worker never saved these two. Only the browser itself keeps them for a while, because the server allows it.
  '/kept': { body: page('<h2>Maps</h2><p>Old maps of the harbour hang on the wall.</p>'), keep: 'max-age=600', text: 'Old maps of the harbour', answer: 'fails' },
  '/kept-button': { body: page('<p>Sort the maps with this button.</p><button>Sort</button>', { scripts: '<script src="/parts/kept.js"></script>' }), text: 'Sort the maps', answer: 'not proven' },
  // The worker answers with the offline page for every file that it does not have.
  '/wrong-button': { body: page('<p>Weigh the bells with this button.</p><button>Weigh</button>', { scripts: '<script src="/parts/wrong.js"></script>' }), text: 'Weigh the bells', answer: 'not proven' },
  '/wrong-style': { body: page('<p>Blue ropes hang from the ceiling.</p>', { scripts: '<link rel="stylesheet" href="/parts/wrong.css">' }), text: 'Blue ropes hang', answer: 'not proven' },
  // Pages that keep their own words and lose the data.
  '/bench': { body: page(`<h2>On the bench</h2><p>${RULES}</p><div id="data">Loading</div>`, { scripts: fill('/parts/bench', 0, '', '#data') }), text: 'Order forty', answer: 'not proven' },
  '/repairs': { body: page('<h2>All repairs</h2><p>Order thirty, one kettle without a handle, ready on Monday morning.</p>'), text: 'All repairs', answer: 'works' },
  '/repair': { body: page('<h2>Details</h2><div id="data">Loading</div>', { scripts: fill('/parts/repair', 0, '', '#data') }), text: 'Order thirty', answer: 'fails' },
  // The text is inside a web component, where a look at the page alone does not see it.
  '/parcels': { body: page('<parcel-list></parcel-list>', { scripts: "<script>customElements.define('parcel-list', class extends HTMLElement { connectedCallback() { const root = this.attachShadow({ mode: 'open' }); root.innerHTML = '<h2>Parcels</h2><p>Loading</p>'; fetch('/parts/parcels').then((r) => r.text()).then((text) => { root.querySelector('p').textContent = text; }).catch(() => {}); } })</script>" }), text: 'Parcel sixty', answer: 'fails' },
  '/slow': { body: page('<h2>Waiting room</h2><p>Your number is called soon.</p><div id="data">Loading</div>', { scripts: fill('/parts/slow', 0, '', '#data') }), text: 'Order fifty', answer: 'not proven' },
  // The words are still there, but one thing is wrong: hidden, an error status, another address, the mark of the offline page.
  '/covered': { body: page('<p>Nine mirrors stand by the door.</p>', { scripts: "<script>fetch('/parts/never').catch(() => { document.querySelector('#own').hidden = true; })</script>" }), text: 'Nine mirrors stand', answer: 'fails' },
  '/cracked': { body: page('<p>The cellar smells of varnish.</p>'), text: 'smells of varnish', answer: 'fails' },
  '/moved': { body: page('<p>Our boat sails at noon.</p>', { scripts: "<script>fetch('/parts/never').catch(() => history.replaceState(null, '', '/login'))</script>" }), text: 'Our boat sails', answer: 'fails' },
  '/half': { body: page('<p>Eleven hammers hang in a row.</p>', { scripts: "<script>fetch('/parts/never').catch(() => document.body.insertAdjacentHTML('afterbegin', '<p data-offline-fallback>No connection</p>'))</script>" }), text: 'Eleven hammers hang', answer: 'fails' },
  '/stuck': { body: page('<p>The anchor needs new paint.</p>'), text: 'The anchor needs', answer: 'fails' },
  // These two ask for news all the time, with a request that the server keeps open. Nothing is wrong with them.
  '/board': { body: page('<p>Today we mend umbrellas.</p>', { scripts: fill('/parts/news') }), text: 'we mend umbrellas', answer: 'works' },
  '/chat': { body: page('<p>Ask Tom about old clocks.</p>', { scripts: fill('/parts/news') }), text: 'about old clocks', answer: 'works' },
  // "localhost" is another site than 127.0.0.1, but the same server. Many apps get their data or their scripts from another name.
  '/elsewhere': { body: page(`<h2>On the bench</h2><p>${RULES}</p><div id="data">Loading</div>`, { scripts: "<script>fetch(location.origin.replace('127.0.0.1', 'localhost') + '/parts/bench').then((r) => r.text()).then((text) => { document.querySelector('#data').innerHTML = text; }).catch(() => {})</script>" }), text: 'Order forty', answer: 'not proven' },
  '/numbers': { body: page('<p>Seven visitors came by bus.</p>', { scripts: "<script>document.body.append(Object.assign(document.createElement('script'), { src: location.origin.replace('127.0.0.1', 'localhost') + '/parts/kept.js' }))</script>" }), text: 'Seven visitors came', answer: 'works' },
  '/message': { body: page('<p>Three stools are ready.</p>', { scripts: "<script>fetch('/parts/never').catch(() => alert('You are offline'))</script>" }), text: 'Three stools', answer: 'works' },
};
const PARTS = {
  '/parts/late': '<p>Radio seven is ready. Please bring the ticket.</p>', '/parts/empty': '<p>Order twelve, two chairs, ready on Friday.</p>', '/parts/crash': '<p>Bicycle nine has two new wheels and a bell.</p>', '/parts/session': '<p>Repair number five is on the bench.</p>', '/parts/never': 'ok',
  '/parts/bench': '<p>Order forty, two mirrors, ready on Friday.</p>', '/parts/repair': '<p>Order thirty, one kettle without a handle, ready on Monday morning.</p>', '/parts/slow': '<p>Order fifty, one drum.</p>', '/parts/parcels': 'Parcel sixty, one lamp shade, left with Tom next door.', '/parts/kept.js': 'window.sort = true;', '/parts/hint.js': 'window.hint = true;', '/parts/code.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="90"><rect width="90" height="90"/></svg>', '/parts/wrong.js': 'window.weigh = true;', '/parts/wrong.css': 'p { color: navy; }',
  '/parts/draw.js': "document.querySelector('#own').innerHTML = '<p>Drawn by a script: two radios without a knob.</p>';", '/parts/button.js': "document.querySelector('#count').onclick = () => { document.querySelector('#count').textContent = 'Seven'; };",
};

/** Saves what people open, except for the addresses that a real worker would lose in one way or another. */
const WORKER = `const saves = () => caches.open('pages');
const LOST = ['/unsaved', '/unsaved-short', '/parts/empty', '/parts/crash', '/parts/session', '/parts/never', '/parts/draw.js', '/parts/button.js', '/kept', '/parts/kept.js', '/parts/wrong.js', '/parts/wrong.css', '/parts/bench', '/parts/repair', '/parts/parcels', '/parts/slow', '/parts/live', '/parts/hint.js', '/parts/code.svg'];
self.addEventListener('install', (event) => { self.skipWaiting(); event.waitUntil(saves().then((cache) => cache.addAll(['/offline.html', '/not-found', '/login']))); });
self.addEventListener('activate', (event) => event.waitUntil(clients.claim()));
async function answer(event) {
  const { request } = event; const { pathname } = new URL(request.url);
  try {
    const response = await fetch(request);
    if (response.ok && !LOST.includes(pathname)) { const copy = response.clone(); event.waitUntil(saves().then((cache) => cache.put(request, copy))); }
    return response;
  } catch {
    if (pathname === '/broken') return Response.error();
    if (pathname === '/parts/hint.js') return new Promise((ok) => { setTimeout(() => ok(Response.error()), 3000); });
    if (pathname === '/parts/crash') return new Promise((ok) => { setTimeout(() => ok(Response.error()), 600); });
    if (pathname === '/cracked') return new Response(await (await caches.match(request)).text(), { status: 503, headers: { 'Content-Type': 'text/html' } });
    if (pathname === '/stuck') return new Promise(() => {});
    if (pathname.startsWith('/parts/wrong')) return caches.match('/offline.html');
    if (pathname === '/parts/bench') return new Response('', { status: 503 });
    if (pathname === '/lost') return new Response(await (await caches.match('/not-found')).text(), { status: 404, headers: { 'Content-Type': 'text/html' } });
    if (pathname === '/lost-200') return caches.match('/not-found');
    const saved = await caches.match(request, { ignoreSearch: pathname === '/item' });
    return saved || (request.mode === 'navigate' ? caches.match('/offline.html') : Response.error());
  }
}
self.addEventListener('fetch', (event) => { if (event.request.method === 'GET' && new URL(event.request.url).origin === location.origin) event.respondWith(answer(event)); });`;

const START = page('<p>Choose what you want to do.</p>');
/**
 * Starts the shop with one of the offline pages, or with 'the start page' in its place. The worker also loses the addresses
 * in `lost`. `around` is text that every page has. `seen` lists what the server got.
 */
export async function shop(fallback = 'marked', lost = [], around = '') {
  const seen = [];
  const site = await start(goodFiles(), (request, response, url) => {
    seen.push(request.url);
    const send = (body, type = 'text/html; charset=utf-8', status = 200, keep = 'no-cache') => { response.writeHead(status, { 'Content-Type': type, 'Cache-Control': keep, 'Access-Control-Allow-Origin': '*' }).end(around && /^text\/html/.test(type) ? body.replaceAll('main>', 'div>').replace('<div id="own">', () => `${around}<div id="own">`) : body); return true; };
    if (url.pathname === '/parts/news') return true;                  // it answers when there is something new
    if (url.pathname === '/parts/live') { response.writeHead(200, { 'Content-Type': 'text/event-stream' }).write(': hello\n\n'); return true; }
    if (url.pathname === '/parts/slow') { setTimeout(() => send(PARTS['/parts/slow']), 15000); return true; }
    if (/^\/live-\d$/.test(url.pathname)) return send(page(`<p>Lamp number ${url.pathname.at(-1)} is on sale.</p>`, { scripts: "<script>new EventSource('/parts/live')</script>" }));
    if (url.pathname === '/ticket') return send(page('<p>Show this at the door.</p><img id="code" width="90" height="90" alt="" src="/parts/code.svg">'));
    if (url.pathname === '/') return send(START);
    if (url.pathname === '/sw.js') return send(WORKER.replace('const LOST = [', `const LOST = [${lost.map((path) => `'${path}', `).join('')}`), 'text/javascript');
    if (url.pathname === '/offline.html') return send(fallback === 'the start page' ? START : FALLBACKS[fallback]);
    if (url.pathname === '/not-found') return send(PAGES['/gone'].body);
    if (url.pathname === '/login') return send(page('<form><label>Password <input type="password"></label><button>Sign In</button></form>'));
    if (PARTS[url.pathname]) return send(PARTS[url.pathname], { js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' }[url.pathname.split('.')[1]], 200, url.pathname === '/parts/kept.js' ? 'max-age=31536000, immutable' : undefined);
    const found = PAGES[url.pathname + url.search];
    if (found?.to) { response.writeHead(302, { Location: found.to }).end(); return true; }
    if (found) return send(found.body, undefined, found.status, found.keep);
    if (/\.\w+$/.test(url.pathname)) return false;
    return send(PAGES['/gone'].body);                                 // a custom page for unknown addresses, with status 200
  });
  return { ...site, seen };
}

/**
 * A site with the pages of one test: address -> text of a page, or { type, body, status, headers }. The worker saves everything
 * that people open, except for the addresses in `lost`. `worker` changes it, `none` answers unknown addresses.
 */
export async function site(pages, { lost = [], worker = (text) => text, none } = {}) {
  const all = { '/': START, '/offline.html': FALLBACKS.marked, '/not-found': PAGES['/gone'].body, '/login': page('<form><label>Password <input type="password"></label><button>Sign In</button></form>'), '/sw.js': { type: 'text/javascript', body: worker(WORKER.replace('const LOST = [', `const LOST = [${lost.map((path) => `'${path}', `).join('')}`)) }, ...pages };
  return start(goodFiles(), (request, response, url) => {
    let answer = Object.hasOwn(all, url.pathname) ? all[url.pathname] : /\.\w+$/.test(url.pathname) ? null : none;
    if (!answer) return false;
    if (typeof answer === 'string') answer = { body: answer };
    response.writeHead(answer.status || 200, { 'Content-Type': answer.type || 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ...answer.headers }).end(answer.body || '');
    return true;
  });
}

/**
 * An app in a folder. /account and /app/account are two different pages: the first asks for a sign-in, the second one is
 * open and gets saved. Other addresses lead to `foreign`, a second server that must never hear from us.
 */
export async function folder({ redirect = true } = {}) {
  const heard = [];
  const foreign = await start(new Map(), (request, response) => { heard.push(request.url); response.writeHead(200, { 'Content-Type': 'text/html' }).end('<h1>Another site</h1>'); return true; });
  const files = goodFiles();
  const seen = [];
  const orders = '<!doctype html><title>Orders of Ana</title><h1>Orders of Ana</h1><p>Three books and one lamp, sent to Main Street 1 on Monday.</p>';
  const to = { '/account': '/login', '/app/away': `${foreign.url}/login?state=geheim`, '/app/files': `${foreign.url}/files/7.pdf?sig=geheim`, '/app/chain': '/app/chain2?step=geheim', '/app/chain2': '/login?back=geheim', '/app/loop': '/app/loop', '/app/back': '/app/', '/app/me': '/app/orders', ...(redirect && { '/app': '/app/' }) };
  const pages = { '/login': '<!doctype html><title>Sign in</title><h1>Sign in</h1><form><input type="password"></form>', '/app/account': orders, '/app/orders': orders, '/app/': files.get('/').body, '/app/help': '<!doctype html><title>Help</title><h1>Help</h1><p>Call us on Monday, or write a letter.</p>', '/offline.html': '<!doctype html><title>Offline</title><h1>No connection</h1><p data-offline-fallback>This page is not saved here.</p>', ...(!redirect && { '/app': files.get('/').body }) };
  const site = await start(files, (request, response, url) => {
    seen.push(request.url);
    if (url.pathname === '/sw.js') { response.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-cache' }).end(WORKER.replace("'/not-found', '/login'", '')); return true; }
    if (to[url.pathname]) { response.writeHead(302, { Location: to[url.pathname], 'Cache-Control': 'no-store' }).end(); return true; }
    if (pages[url.pathname]) { response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }).end(pages[url.pathname]); return true; }
    return false;
  });
  return { ...site, seen, heard, async stop() { await site.stop(); await foreign.stop(); }, foreign: foreign.url };
}
