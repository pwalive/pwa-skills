#!/usr/bin/env node
/*
 * Opens a site in a real browser, cuts the connection and looks at what still works. No packages.
 *   node offline-check.mjs https://example.com/ [--visit about,help/faq] [--private account,orders] [--json]
 *   node offline-check.mjs http://localhost:4173/
 * --visit: pages that people open first and need again offline. --private: pages that must never be saved.
 * "account" is next to the start page, "/account" is at the root of the site.
 * All traffic goes through a small proxy in this script. Offline means: the proxy answers nobody,
 * so pages AND the service worker lose the network, as on a train. What the browser itself keeps for a while is
 * deleted first, so only what the service worker saved counts.
 * Every page gets 6 seconds after loading to show its content, with and without the connection.
 * Exit code: 0 all fine, 1 something failed or is not proven, 2 the check could not run.
 */
import { connect, createServer } from 'node:net';
import { launch } from './chrome.mjs';
import { common, judge, leadsToSignIn, ofSite, twins } from './judge.mjs';
import { addressOf, belongsTo, hideValues, isSignIn, namesOf, readableText, routeOf, seenIn, shown, signIn, wordsOf } from './routes.mjs';

const HELP = `Give the address of a site, such as https://example.com/ or http://localhost:4173/, and then:
  --visit about,help/faq     pages that people open first and need again offline
  --private account,orders   pages that must never be saved on the device
  --json                     the answer for other programs
"account" is next to the start page, "/account" is at the root of the site.`;
const stop = (text) => { console.error(text); process.exit(2); };
const options = { visit: '', private: '' };
let start;
for (let i = 2; i < process.argv.length; i += 1) {
  const arg = process.argv[i];
  if (['--help', '-h'].includes(arg)) { console.log(HELP); process.exit(0); }
  if (!arg.startsWith('--')) { if (start) stop(`Only one site at a time, not also "${shown(arg)}".`); start = arg; } else if (arg === '--json') options.json = true;
  else if (['--visit', '--private'].includes(arg)) { i += 1; if (!process.argv[i] || process.argv[i].startsWith('--')) stop(`${arg} needs a value, such as about,help/faq`); options[arg.slice(2)] += `,${process.argv[i]}`; } else stop(`I do not know "${shown(arg)}".\n\n${HELP}`);
}
// "localhost:4173" is no address for a program, but everybody writes it.
if (/^(\[[\da-f:]+\]|[\w-]+(\.[\w-]+)+|localhost)(:\d+)?([/?#]|$)/i.test(start)) stop(`"${shown(start)}" needs http:// or https:// in front. Did you mean ${/^(\[|localhost|\d+\.)|^[^/?#]*:\d/i.test(start) ? 'http' : 'https'}://${shown(start)}?`);
let typed;
try { typed = new URL(start); if (!/^https?:$/.test(typed.protocol)) throw new Error(); typed.hash = ''; } catch { stop(`Which site?\n\n${HELP}`); }
const list = (value) => value.split(',').map((path) => path.trim()).filter(Boolean);
// What is wrong for every start page is refused before the first request.
try { [...list(options.visit), ...list(options.private)].forEach((path) => addressOf(path, typed)); } catch (error) { stop(error.message); }

/** An HTTP proxy that can be switched off. Secure traffic passes through unread. */
async function startProxy() {
  const sockets = new Set();
  const failed = new Map();                  // servers that nobody could reach, with the code of the system
  let online = true;
  const track = (socket) => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)); socket.on('error', () => socket.destroy()); };
  const server = createServer((client) => {
    track(client);
    if (!online) { client.destroy(); return; }
    let head = Buffer.alloc(0);
    const read = (data) => {
      head = Buffer.concat([head, data]);
      const end = head.indexOf('\r\n\r\n');
      if (end < 0) { if (head.length > 65536) client.destroy(); return; }
      client.off('data', read);
      client.pause();
      const lines = head.subarray(0, end).toString('latin1').split('\r\n');
      const [method, target] = lines[0].split(' ');
      let url;
      try { url = new URL(method === 'CONNECT' ? `https://${target}` : target); } catch { client.destroy(); return; }
      const port = Number(url.port) || (method === 'CONNECT' ? 443 : 80);
      const remote = connect({ host: url.hostname.replace(/^\[|\]$/g, ''), port }, () => {
        if (method === 'CONNECT') { client.write('HTTP/1.1 200 OK\r\n\r\n'); remote.write(head.subarray(end + 4)); } else {
          const kept = lines.slice(1).filter((line) => !/^(proxy-)?connection:/i.test(line));
          remote.write(`${method} ${url.pathname}${url.search} HTTP/1.1\r\n${kept.join('\r\n')}\r\nConnection: close\r\n\r\n`, 'latin1');
          remote.write(head.subarray(end + 4));
        }
        client.pipe(remote); remote.pipe(client);
      });
      track(remote);
      remote.on('error', ({ code }) => failed.set(url.host, code));
      remote.on('close', () => client.destroy());
      client.on('close', () => remote.destroy());
    };
    client.on('data', read);
  });
  await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); });
  return { port: server.address().port, failed, cut() { online = false; sockets.forEach((socket) => socket.destroy()); }, join() { online = true; }, close() { sockets.forEach((socket) => socket.destroy()); server.close(); } };
}

const READY = 6000;                          // milliseconds that a page has to show its content after it has loaded
const AT_ONCE = 4;                           // browsers open six connections to a server, and a page can keep one for itself
const pause = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
/** Why an address did not open, in words that people know. The code stands behind them. */
function reason(url, error) {
  const code = proxy.failed.get(new URL(url).host);
  if (/REFUSED|TIMEDOUT|UNREACH/.test(code)) return `did not open. Nobody answers at this address. Is the server running? (${code})`;
  if (/NOTFOUND|EAI_AGAIN/.test(code)) return `did not open. No server with this name was found. Is it written right, and is this computer online? (${code})`;
  if (/UNSAFE_PORT/.test(error)) return 'did not open. Browsers block this port. Start the site on another one, such as 4173.';
  return `did not open: ${error}`;
}

/** Runs in the page: what a person can see there. */
function view() {
  const seen = (element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible';
  // The text as people see it, also the text inside web components and inside frames of this site.
  const inside = (frame) => { try { return new URL(frame.src).origin === location.origin ? frame.contentDocument.body.innerText : ''; } catch { return ''; } };
  const text = (root) => [root.innerText ?? [...root.children].filter(seen).map((child) => child.innerText).join(' '),
    ...[...root.querySelectorAll('*')].filter((element) => element.shadowRoot && (seen(element) || getComputedStyle(element).display === 'contents')).map((element) => text(element.shadowRoot)),
    ...[...root.querySelectorAll('iframe[src]')].filter(seen).map(inside)].join(' ');
  // Chinese, Japanese and Thai have no spaces between words, so there every sign counts as a word. A time of day is no sign of a page.
  const TIME = /\d{1,2}:\d\d(:\d\d([.,]\d+)?)?/g;
  // Whole figures with sign, currency and separators: 200 is not 1,200, 12:30 is not 13:30, and 50.20 is not -50.20.
  const FIGURE = /\d{1,2}:\d\d(?::\d\d(?:[.,]\d+)?)?|(?<![\p{L}\p{N}])[\p{Sc}+\u2212-]*\p{N}+(?:[.,'\u2019/-]\p{N}+)*(?![\p{L}\p{N}])(?:\s?\p{Sc})?/gu;
  const words = (value) => value.replace(TIME, ' ').match(/[\p{sc=Han}\p{sc=Hira}\p{sc=Kana}\p{sc=Thai}]|(?:(?![\p{sc=Han}\p{sc=Hira}\p{sc=Kana}\p{sc=Thai}])[\p{L}\p{M}\p{N}])+/gu) || [];
  const around = 'nav, header, footer, aside, [role="navigation"], [role="banner"], [role="contentinfo"], [role="complementary"]';
  const mains = [...document.querySelectorAll('main, [role="main"]')].filter(seen);
  let own = mains.map(text).join(' ');
  let found = words(own);
  const inMain = found.length > 0;
  // Everything on the page, except menus, head and foot. When there is a <main>, this is what stands outside of it.
  const whole = text(document.body || document.documentElement);
  const [extra, beside] = [new Map(), []];
  const count = (list) => list.forEach((word) => extra.set(word, (extra.get(word) || 0) + 1));
  for (const element of document.querySelectorAll(around)) if (seen(element) && !element.parentElement.closest(around) && !(inMain && (element.closest('main, [role="main"]') || element.querySelector('main, [role="main"]')))) { beside.push(...words(text(element))); }
  count(beside);
  if (inMain) count(found); else own = whole;
  const rest = words(whole).filter((word) => !(extra.get(word) > 0 && extra.set(word, extra.get(word) - 1)));
  if (!inMain) found = rest;
  const first = (tag) => [...mains.flatMap((main) => [...main.querySelectorAll(tag)]), ...document.querySelectorAll(tag)].find(seen);
  const line = (value) => value.replace(/\s+/g, ' ').trim();
  const mine = (element) => seen(element) && (inMain ? element.closest('main, [role="main"]') : !element.closest(around));
  const all = (tags) => [...document.querySelectorAll(tags)].filter(mine);
  // A form that asks only who you are: a password, or one field for an email address, a name or a phone number. The language does not matter.
  const fields = all('textarea, select, input:not([type="hidden"], [type="checkbox"], [type="radio"], [type="submit"], [type="button"], [type="reset"], [type="image"])');
  const who = fields.find((field) => field.matches('[type="password"]')) || (fields.length === 1 && fields[0].matches('[type="email"], [type="tel"], [autocomplete*="username"], [autocomplete*="email"], [name*="mail" i], [name*="user" i], [name*="login" i]') && fields[0]);
  let box = who && who.closest('form');
  for (let up = who && who.parentElement; !box && up; up = up.parentElement) if (up.querySelector('button, [type="submit"], [role="button"]')) box = up;
  const form = box ? words(box.innerText) : [];
  // A page with more to say has more than one heading, more text or a list. And a newsletter is no sign-in.
  const little = fields.length <= 3 && found.length - form.length <= 40 && all('h1, h2, h3').length <= 1 && all('p').length <= 2 && !all('table, dl, article, video, canvas').length && all('li').length <= 4 && !/newsletter|subscri|mailing/i.test(box?.outerHTML);
  // Text can be in the page and still not be visible, under a layer that covers it or without any color.
  const solid = (element) => { const { backgroundColor, backgroundImage } = getComputedStyle(element); return backgroundImage !== 'none' || !/^rgba|\//.test(backgroundColor) || Number(/([\d.]+)\)$/.exec(backgroundColor)?.[1]) > 0.9; };
  const has = (outer, inner) => Node.prototype.contains.call(outer, inner);
  const samples = all('h1, h2, h3, p, li, td, dd, label, a, button, span, div').filter((element) => [...element.childNodes].some((node) => node.nodeType === 3 && node.data.trim())).map((element) => [element, element.getBoundingClientRect()])
    .map(([element, { left, top, width, height }]) => [element, left + width / 2, top + height / 2]).filter(([, x, y]) => x > 0 && y > 0 && x < innerWidth && y < innerHeight).slice(0, 40);
  const clear = samples.filter(([element, x, y]) => {
    for (let up = element; up; up = up.parentElement) if (Number(getComputedStyle(up).opacity) < 0.1) return false;
    const layers = document.elementsFromPoint(x, y);
    return !layers.slice(0, Math.max(0, layers.findIndex((layer) => has(layer, element) || has(element, layer)))).some(solid);
  });
  // The page as a person sees it, for the same rule that the audit uses. A document of its own, so that nothing in it starts to load or to work.
  // A form with a field named "remove" has no function remove() any more, so it is borrowed.
  const sheet = () => {
    const { matches, remove, getClientRects } = Element.prototype;
    const page = document.documentElement;
    const copy = document.implementation.createHTMLDocument('').importNode(page, true);
    const all = [...page.querySelectorAll('body *')];
    [...copy.querySelectorAll('body *')].forEach((twin, i) => {
      const element = all[i];
      if (matches.call(element, 'input[type="password"], input[type="file"], input[type="hidden"]')) twin.removeAttribute('value');
      else if (matches.call(element, 'input')) twin.setAttribute('value', element.value);
      if (matches.call(element, 'textarea')) twin.textContent = element.value;
      if (!matches.call(element, 'script') && !(getClientRects.call(element).length > 0 && getComputedStyle(element).visibility === 'visible') && getComputedStyle(element).display !== 'contents') remove.call(twin);
    });
    return copy.outerHTML.slice(0, 400000);
  };
  const large = (element) => { const { width, height } = element.getBoundingClientRect(); return seen(element) && width * height > 1600; };
  return {
    address: location.href.replace(/#.*$/, ''), route: /^#!?\//.test(location.hash) ? location.hash : '', figures: whole.match(FIGURE)?.slice(0, 5000) || [], around: beside.slice(0, 2000), title: document.title, heading: line((first('h1') || first('h2'))?.innerText || ''), text: line(own).slice(0, 80), words: found.slice(0, 5000),
    parts: all('img, video, canvas, input, select, textarea, button, a[href]').length, links: all('a[href]').map(({ href }) => href).slice(0, 50),
    asks: box ? { text: form.join(' '), only: little } : null, clear: samples.length ? clear.length / samples.length : 1,
    frames: [...document.querySelectorAll('iframe[src]')].filter((frame) => seen(frame) && inside(frame)).length,
    marked: [...document.querySelectorAll('[data-offline-fallback]')].some((element) => element.closest('head') || seen(element)),
    password: [...document.querySelectorAll('input[type="password"]')].some(seen),
    // Keep punctuation in controls. Treating values as page words loses times, decimal points and minus signs.
    // Used only for the comparison in memory. Never include a value in the report.
    fields: [...document.querySelectorAll('textarea, select, input:not([type="hidden"], [type="password"], [type="file"], [type="checkbox"], [type="radio"], [type="submit"], [type="button"], [type="reset"], [type="image"])')].filter(seen).map((field) => {
      if (field.matches('select')) return JSON.stringify([field.type, ...[...field.selectedOptions].map((option) => [option.value, option.text])]);
      return field.value ? JSON.stringify([field.type, field.value]) : '-';
    })
      .concat([...document.querySelectorAll('input[type="checkbox"], input[type="radio"], [aria-checked], [aria-pressed], [aria-selected]')]
        .filter((field) => !field.matches('input[type="password"], input[type="file"], input[type="hidden"]'))
        .map((field) => `${words(String(field.labels?.[0]?.innerText || field.innerText || field.value || '')).join(' ')} ${['aria-checked', 'aria-pressed', 'aria-selected'].map((name) => field.getAttribute(name)).find(Boolean) ?? field.checked}`)).slice(0, 500),
    buttons: all('button, [role="button"]').flatMap((element) => words(text(element))).slice(0, 500),
    outside: inMain ? rest.slice(0, 5000) : [], said: [...document.querySelectorAll('[role="status"], [role="alert"], [aria-live]')].filter(seen).map((element) => words(text(element))).slice(0, 20), sheet: (() => { try { return sheet(); } catch { return ''; } })(),
    filled: [...document.querySelectorAll('textarea, input:not([type="hidden"], [type="password"], [type="file"], [type="checkbox"], [type="radio"], [type="submit"], [type="button"], [type="reset"], [type="image"], [type="range"], [type="color"])')].filter((field) => seen(field) && field.value.trim()).length,
    canvases: [...document.querySelectorAll('canvas')].filter(large).length, silent: [...document.querySelectorAll('audio, video')].filter((media) => media.error || (media.networkState === 3 && media.querySelector('source'))).length,
    windows: [...document.querySelectorAll('iframe[src], object[data], embed[src]')].filter(large).map((element) => (element.src || element.data).replace(/#.*$/, '')).filter((url) => /^https?:/.test(url)),
    broken: [...document.images].filter((image) => image.complete && !image.naturalWidth && image.getAttribute('src')).length,
    controlled: Boolean(navigator.serviceWorker?.controller), status: performance.getEntriesByType('navigation')[0]?.responseStatus || 0, errorPage: location.protocol === 'chrome-error:',
  };
}

/** Runs in the page, when there is no worker and the browser gave no error. */
async function noWorker() {
  if (!navigator.serviceWorker) return 'The browser allows one only on https and on localhost.';
  const all = await navigator.serviceWorker.getRegistrations();
  if (!all.length) return 'The page did not ask for one.';
  return all.some(({ scope }) => location.href.startsWith(scope)) ? 'It was still being installed.' : `The site has one for ${all[0].scope}, and this page is outside of it.`;
}

const proxy = await startProxy();
let browser;
let cut = false;
let site = '';                               // the origin of the start page. No page of this check may leave it.

/** Opens an address in its own tab, so that several pages can use their 6 seconds at the same time. */
async function open(url, { bypass = false, guest = false } = {}) {
  const page = await browser.page({ guest });
  const tab = { url, page, missing: [], lost: [], waiting: new Map(), answered: new Set(), data: [], asked: [], parts: [], code: new Map(), errors: [], bodies: [], worker: [], windows: [], shut: [], idle: [] };
  const { frameTree: { frame } } = await page.call('Page.getFrameTree');
  const requests = new Map();
  // Data that the page asked for. What a page only reports to a server, such as numbers about its use, is no content.
  const data = (id, type) => ['Fetch', 'XHR'].includes(type) && requests.get(id)?.method === 'GET';
  const heard = (id, type, more) => { const { url, method } = requests.get(id) || {}; if (['Fetch', 'XHR'].includes(type) && ['GET', 'POST'].includes(method)) { const item = { url, method, ...more }; tab.data.push(item); heardOf.set(id, item); } };
  const heardOf = new Map();
  const ours = new Set();                                            // workers of the site. The browser has some of its own.
  const on = {
    'Fetch.requestPaused': ({ requestId, request, frameId }) => {
      const out = site && frameId === frame.id && new URL(request.url).origin !== site;
      if (out) tab.left = request.url;
      page.call(out ? 'Fetch.failRequest' : 'Fetch.continueRequest', { requestId, ...(out && { errorReason: 'BlockedByClient' }) }).catch(() => { /* the page is gone */ });
    },
    'Network.requestWillBeSent': ({ requestId, request, type, frameId }) => { if (type === 'EventSource') page.live = true; requests.set(requestId, { ...request, type, first: requests.get(requestId)?.first || request.url, window: type === 'Document' && frameId !== frame.id }); if (['Script', 'Stylesheet'].includes(type)) tab.code.set(request.url, false); if (['Fetch', 'XHR'].includes(type)) tab.waiting.set(requestId, request.url); if (data(requestId, type)) tab.asked.push(request.url); if (['Script', 'Stylesheet', 'Font', 'Manifest'].includes(type)) tab.parts.push(request.url); },
    'Network.responseReceived': ({ requestId, response, type, frameId }) => {
      if (type === 'Document' && frameId === frame.id) { tab.final ||= response.url; site ||= new URL(response.url).origin; }
      if (requests.get(requestId)?.window && response.status < 400) tab.windows.push(requests.get(requestId).first);
      if (['Script', 'Stylesheet'].includes(type) && (response.status >= 400 || /html/.test(response.mimeType))) tab.missing.push(response.url);      // a web page in place of the file
      if (data(requestId, type) && response.status >= 400) tab.lost.push(response.url);
      const header = (name) => Object.entries(response.headers).find(([key]) => key.toLowerCase() === name)?.[1];
      if (tab.code.has(response.url) && header('last-modified')) tab.code.set(response.url, true);      // a file with a date of its own
      heard(requestId, type, { works: response.status < 400, empty: response.status === 204 || header('content-length') === '0', html: /html/.test(response.mimeType), file: /\.\w{2,5}$/.test(new URL(response.url).pathname) && Boolean(header('last-modified')) });
      if ((type === 'Document' && frameId === frame.id) || ['Fetch', 'XHR'].includes(type)) tab.bodies.push(requestId);
    },
    'Network.webSocketCreated': () => { page.live = true; },
    'Network.loadingFinished': ({ requestId }) => { tab.waiting.delete(requestId); const { url, method } = requests.get(requestId) || {}; if (method !== 'POST') tab.answered.add(url); const item = heardOf.get(requestId); if (item) page.call('Network.getResponseBody', { requestId }).then(({ body }) => { item.size = body.length; }, () => { /* the page is gone */ }); },
    'Network.loadingFailed': ({ requestId, type, canceled }) => {
      tab.waiting.delete(requestId);
      const request = requests.get(requestId);
      if (canceled) { if (type === 'Other' && request?.type === 'Script') tab.idle.push(request.url); return; }      // so the browser reports the script of a web worker
      if (request?.window) tab.shut.push(request.first);
      if (['Script', 'Stylesheet'].includes(type)) tab.missing.push(requests.get(requestId)?.url); if (data(requestId, type)) tab.lost.push(requests.get(requestId).url); heard(requestId, type, { works: false });
    },
    'Runtime.exceptionThrown': ({ exceptionDetails: { text, url: at, stackTrace, exception } }) => tab.errors.push({ text: hideValues(exception?.description || String(exception?.value ?? text)).split('\n')[0].slice(0, 120), promise: /in promise/.test(text), url: at || stackTrace?.callFrames[0]?.url || '' }),
    // The browser refuses a script or style that comes with the wrong type. The server itself said 200.
    'Log.entryAdded': ({ entry: { text, url: at, source, networkRequestId } }) => {
      if (/MIME type/.test(text) && at) tab.missing.push(/from '([^']+)'/.exec(text)?.[1] || at);
      if (source === 'network' && !at && !networkRequestId) tab.worker.push(text);      // register() was refused
    },
    'ServiceWorker.workerVersionUpdated': ({ versions }) => versions.forEach(({ versionId, scriptURL }) => /^http/.test(scriptURL) && ours.add(versionId)),
    'ServiceWorker.workerErrorReported': ({ errorMessage: { errorMessage, versionId, sourceURL, lineNumber } }) => { if (ours.has(versionId) && !/^Failed to register/.test(errorMessage)) tab.worker.push(`${errorMessage.replace(/^Uncaught (\(in promise\) )?/, '')}${sourceURL && lineNumber > 0 ? ` (${sourceURL}, line ${lineNumber})` : ''}`); },
    'Page.javascriptDialogOpening': () => { page.call('Page.handleJavaScriptDialog', { accept: false }).catch(() => { /* already closed */ }); },      // a page with an open message answers nobody
  };
  page.on(({ method, params }) => on[method]?.(params));
  // The driver already enables Network to identify failed document replacements.
  await Promise.all(['Log', 'ServiceWorker'].map((domain) => page.call(`${domain}.enable`)));
  await page.call('Fetch.enable', { patterns: [{ resourceType: 'Document' }] });
  await page.call('Emulation.setFocusEmulationEnabled', { enabled: true });              // a tab in the back works like the one in front
  if (bypass) await page.call('Network.setBypassServiceWorker', { bypass });
  tab.error = await page.goto(url);
  tab.since = Date.now();
  if (!cut) await pause(700);                                        // a moment for the worker to save it
  return tab;
}

/** A script or style of the site itself, also from static.example.com. Its own server for statistics is no part of the app. */
const isPart = ({ href, origin, hostname }) => origin === site || (ofSite(href, new URL(site)) && !/(^|[.-])(analytics|stats?|statistics|matomo|piwik|plausible|umami|metrics|tracking|tracker|tags?|gtm|pixel)[.-]/i.test(hostname));
/** Looks at a page. One that is just moving to another address gets a second and a third look. A request that is sent again and again counts as answered. */
async function look({ page, error, left, missing, lost, waiting, answered, data, errors, windows, shut, idle }) {
  const files = [...new Set(missing)].filter(Boolean).map((url) => new URL(url));
  for (let i = 0; !error && i < 3; i += 1) {
    try { return { ...(await page.run(`(${view})()`)), live: page.live, left, missing: files.filter(isPart).map(({ href }) => href), foreign: files.filter((file) => !isPart(file)).map(({ hostname }) => hostname), opened: [...windows], shut: [...shut], idle: [...new Set(idle)], lost: [...new Set(lost)], waiting: [...waiting.values()].filter((url) => !answered.has(url)), data: [...data], errors: [...errors] }; } catch { await pause(500); }
  }
  return { address: '', title: '', heading: '', text: '', words: [], parts: 0, missing: [], foreign: [], lost: [], waiting: [], left, error, errorPage: true };
}

/** Waits until every page had its time, then looks twice. What changed in between, such as a clock, is no sign of the page. */
async function views(tabs) {
  await pause(Math.max(0, ...tabs.map(({ since }) => since + READY - 1000 - Date.now())));
  const before = await Promise.all(tabs.map(look));
  await pause(1000);
  const after = await Promise.all(tabs.map(look));
  // Keep original case until the judge distinguishes ordinary prose from case-sensitive codes and field values.
  return new Map(tabs.map(({ url }, i) => [url, { ...after[i],
    ...Object.fromEntries(['words', 'outside', 'figures', 'around', 'fields'].map((part) => [part, common(after[i][part] || [], before[i][part] || [], (item) => item)])),
    title: after[i].title === before[i].title ? after[i].title : '', heading: after[i].heading === before[i].heading ? after[i].heading : '' }]));
}

/** ok: true, false, or null for a note that a person has to judge. Pages also get an `answer`: works, fails or not proven. */
const results = [];
const note = (name, ok, text, more) => results.push({ name: hideValues(name), ok, text: hideValues(text), ...more, ...(more?.remark && { remark: hideValues(more.remark) }) });
/** Runs in a page of the site: what is saved on the device. `caches` with the rule that the server gave, `items` with a sign that changes with the value. */
async function device() {
  // JSON alone shows nothing of a map, a file or bytes.
  const plain = (key, value) => (value instanceof Map || value instanceof Set ? [...value] : value instanceof Blob ? [value.size, value.type] : value instanceof ArrayBuffer ? [...new Uint8Array(value)].slice(0, 5000) : value);
  const sign = (value) => { let text = ''; try { text = typeof value === 'string' ? value : JSON.stringify(value, plain) || ''; } catch { /* it cannot be written as text */ } let sum = text.length; for (let i = 0; i < text.length; i += 1) sum = (sum * 31 + text.charCodeAt(i)) | 0; return sum; };
  const all = { caches: [], items: [], closed: [] };
  // response.text() reads everything as UTF-8, and an older site may send something else.
  const read = async (answer) => { const bytes = await answer.arrayBuffer(); const head = new TextDecoder('latin1').decode(bytes.slice(0, 1024)); const mark = /^(?:(\xff\xfe)|(\xfe\xff)|\xef\xbb\xbf)/.exec(head); const told = /charset=["']?([\w-]+)/i.exec(answer.headers.get('content-type'))?.[1]; const meta = /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1]; /* a byte order mark wins, and a meta tag cannot mean UTF-16 */ const name = mark ? (mark[1] ? 'utf-16le' : mark[2] ? 'utf-16be' : 'utf-8') : told || (/^utf-?16/i.test(meta) ? 'utf-8' : meta) || 'utf-8'; try { return new TextDecoder(name).decode(bytes); } catch { return new TextDecoder().decode(bytes); } };
  for (const name of await caches.keys()) { const cache = await caches.open(name); for (const request of await cache.keys()) { const answer = await cache.match(request, { ignoreVary: true }); all.caches.push({ name, url: request.url, rule: answer?.headers.get('cache-control') || '', text: /html|json|text|xml/.test(answer?.headers.get('content-type')) ? await read(answer) : '' }); } }
  for (const [place, box] of [['localStorage', localStorage], ['sessionStorage', sessionStorage]]) for (const key of Object.keys(box)) all.items.push({ place, key, sign: sign(box.getItem(key)) });
  const done = (request) => new Promise((ok, no) => { request.onsuccess = () => ok(request.result); request.onerror = request.onblocked = no; request.onupgradeneeded = () => request.transaction.abort(); setTimeout(no, 3000); });
  for (const { name } of await indexedDB.databases()) {
    if (name === 'workbox-expiration') continue;                     // a list of what is in the caches, which we read ourselves
    try {
      const base = await done(indexedDB.open(name));
      try { for (const store of base.objectStoreNames) { const from = base.transaction(store).objectStore(store); all.items.push({ place: 'IndexedDB', key: `${name}/${store}`, sign: `${await done(from.count())} ${sign(await done(from.getAll(null, 200)))}` }); } } finally { base.close(); }
    } catch { all.closed.push(name); }
  }
  return all;
}
/** Names can carry a value too, such as "cart-ana@example.com" or a customer number. */
const plainKey = (key) => { const text = hideValues(key).replace(/[^\s:/"]+@[^\s:/"]+/g, '[hidden]').replace(/\d{4,}/g, '[hidden]'); return text.length > 40 ? `${text.slice(0, 40)}...` : text; };
const some = (names) => `${names.slice(0, 4).join(', ')}${names.length > 4 ? ` and ${names.length - 4} more` : ''}`;
const pathOf = (url) => { const { origin, host, pathname, search } = new URL(url); return (origin === site ? '' : host) + pathname.replace(/[^/]+(@|%40)[^/]+/g, '[hidden]') + search; };
const cacheOf = ({ name }) => `the cache "${name.replace(/[^\s:/"]+@[^\s:/"]+/g, '[hidden]')}"`;
let home = typed.href;
try {
  browser = await launch([`--proxy-server=127.0.0.1:${proxy.port}`, '--proxy-bypass-list=<-loopback>', '--disable-quic']);
  const first = await open(typed.href);
  const leaves = () => { if (first.left) throw new Error(`${typed.href} leads to ${first.left} with a script. Check that address.`); };
  leaves();
  if (first.error) throw new Error(`${typed.href} ${reason(typed, first.error)}`);
  const { status } = await look(first);
  if (status >= 400) throw new Error(`${typed.href} answers with an error (${status}).`);
  const end = new URL(first.final);                                  // after the redirects of the server
  end.username = end.password = end.hash = '';
  home = end.href;
  const routes = (value) => [...new Set(list(value).map((path) => routeOf(path, home).href))];
  const visits = routes(options.visit);
  const secret = routes(options.private);
  const worker = await first.page.run(`navigator.serviceWorker ? Promise.race([navigator.serviceWorker.ready.then((r) => ({ scope: r.scope, script: r.active.scriptURL })), new Promise((ok) => setTimeout(() => ok(null), 12000))]) : null`);
  if (!worker) leaves();
  note('Service worker', Boolean(worker), worker ? `${worker.script} looks after ${worker.scope}` : `No service worker took charge of this page within 12 seconds. ${first.worker[0] ? `The browser says: ${first.worker[0]}` : await first.page.run(`(${noWorker})()`)}`);
  const { installabilityErrors } = await first.page.call('Page.getInstallabilityErrors');
  const problems = installabilityErrors.filter(({ errorId }) => errorId !== 'in-incognito');
  note('Installable in Chrome', !problems.length, problems.length ? problems.map(({ errorId }) => errorId).join(', ') : 'The browser reports no problem.');
  if (!worker) for (const [kind, urls] of [['Offline', visits], ['Private', secret]]) namesOf(urls).forEach((name) => note(`${kind}: ${name}`, false, 'Not tested, because there is no service worker.', { answer: 'not proven' }));
  else {
    // An address that does not exist, in the folder of a page. One site can hold several apps, and each has its own answer.
    const nowhere = (url, when) => new URL(`never-visited-${when}`, url).href;
    const [early, late] = [Date.now(), Date.now() + 1];
    const pages = [...new Set([home, ...visits])];
    const all = [...new Set([...pages.map((page) => nowhere(page, early)), ...pages])];
    const online = new Map();
    // What one single visit leaves on the device. The next pages are opened with the worker in charge, and that saves more.
    const stored = (tab) => (tab ? tab.page.run(`(${device})()`) : { caches: [], items: [], closed: [] });
    const notYet = async () => {
      const once = (await stored(first)).caches.map(({ url }) => new URL(url)).filter(({ origin }) => origin === site).map(({ pathname }) => pathname.replace(/\/index\.html$/, '/'));
      return !once.includes(end.pathname.replace(/\/index\.html$/, '/')) ? [] : [...first.code.keys()].map((url) => new URL(url)).filter(({ href, origin, pathname, protocol }) => origin === site && protocol !== 'blob:' && !first.missing.includes(href) && !once.includes(pathname)).map(({ href }) => href);
    };
    let tooLate = await notYet();
    if (tooLate.length) { await pause(3000); tooLate = await notYet(); }      // some workers save more right after the installation
    // The app icon opens the start_url, and people may know the address that was typed. Both can lead to the start page and still not be saved.
    const icon = await first.page.call('Page.getAppManifest').then(({ url, data }) => { const { start_url: at } = JSON.parse(data); return typeof at === 'string' && at.trim() ? new URL(at, url) : null; }, () => null).catch(() => null);
    if (icon) icon.hash = '';
    const given = Object.assign(new URL(typed), { username: '', password: '' }).href;
    const doors = [...new Set([given, icon?.href])].filter((url) => url && new URL(url).origin === site && !pages.includes(url));
    const shells = [];                                               // what the server sends for addresses that do not exist
    const opened = [first];                                          // before the private pages
    let tabs = [];
    for (let i = 0; i < all.length; i += AT_ONCE) {
      await Promise.all(tabs.map(({ page }) => page.close()));
      tabs = [];
      for (const url of all.slice(i, i + AT_ONCE)) {
        const tab = await open(url);
        if (tab.error && !tab.left && !url.includes(early)) throw new Error(`${url} ${reason(url, tab.error)}`);
        tabs.push(tab);
        opened.push(tab);
      }
      for (const [url, seen] of await views(tabs)) online.set(url, seen);
      for (const tab of tabs.filter(({ url }) => !secret.includes(url))) for (const requestId of tab.bodies) shells.push({ anywhere: tab.url.includes(early), text: await tab.page.call('Network.getResponseBody', { requestId }).then(({ body }) => body, () => '') });
    }
    // A page of the site that stays open, to look at the device.
    let reader = [first, ...tabs].find(({ url, left, error }) => !left && !error && (url === first.url || online.get(url).address.startsWith(`${site}/`)));
    const atFirst = await stored(reader);
    await Promise.all([first, ...tabs].filter((tab) => tab !== reader).map(({ page }) => page.close()));
    // One private page after the other: what is new after the visit then belongs to this page.
    const visited = [];
    for (const url of secret) {
      // When we have opened it already, as the start page for example, nobody knows what was there before.
      const known = opened.filter((tab) => tab.url === url || (tab === first && url === home));
      const before = known.length ? { caches: atFirst.caches, items: [] } : await stored(reader);
      const tab = await open(url);
      // A sign-in of the server itself, a file or a circle of redirects: the site answered, but there is no page to look at.
      if (tab.error && !tab.left && !/AUTH_CREDENTIALS|ERR_ABORTED|TOO_MANY_REDIRECTS/.test(tab.error)) throw new Error(`${url} ${reason(url, tab.error)}`);
      const seen = (await views([tab])).get(url);
      online.set(url, seen);
      const here = !tab.left && seen.address.startsWith(`${site}/`);
      const after = await stored(here ? tab : reader);
      const bodies = await Promise.all(tab.bodies.map((requestId) => tab.page.call('Network.getResponseBody', { requestId }).then(({ body }) => body, () => '')));
      visited.push({ tab, known, seen, bodies, closed: after.closed, news: after.caches.filter((item) => !before.caches.some((old) => old.url === item.url && old.name === item.name && old.text === item.text)),
        // Opened already? Then its copy was there before this visit.
        written: after.caches.filter(({ text }) => text.length > 40),
        items: after.items.filter(({ place, key, sign }) => !before.items.some((old) => old.place === place && old.key === key && (place === 'sessionStorage' || old.sign === sign))) });
      if (here && !reader) reader = tab;
      if (tab !== reader) await tab.page.close();
    }
    if (!reader) throw new Error('No page of this site stayed open, so its caches could not be read.');
    const { caches: saved } = await stored(reader);
    const secretNames = namesOf(secret);
    // The start page can lead to /en/, and then the name account means /en/account.
    const beside = new URL('.', home).pathname;
    const atRoot = (url) => { const { pathname } = new URL(url); return beside !== '/' && pathname.startsWith(beside) ? ` A name means a page next to the start page. For the root of the site write /${pathname.slice(beside.length)}.` : ''; };
    secret.forEach((url, i) => {
      const { tab, known, seen: { status: answer, left, address, asks }, seen, bodies, news, written, items, closed } = visited[i];
      // The same rule as in the audit. "form": a name and a password. "maybe": it only looks like a sign-in.
      const compared = [home, nowhere(home, early)].filter((other) => other !== url).map((other) => online.get(other)).filter((view) => view.sheet && view.address !== address).map(({ sheet }) => sheet);
      const usual = new Set([...compared.flatMap(seenIn), ...wordsOf(address)]);
      const kind = seen.sheet && signIn(seen.sheet, seenIn(seen.sheet).filter((word) => !usual.has(word)), compared, new URL(address)).replace('password', asks?.only ? 'maybe' : '');
      const tell = (ok, text, more) => note(`Private: ${secretNames[i]}`, ok, text, more);
      const SIGN_IN = 'so this check did not see the page itself: sign in and look by hand.';
      const danger = 'The next person on this device could see it.';
      if ([404, 410].includes(answer)) { tell(false, `This page does not exist (${answer}). Name one that does.${atRoot(url)}`); return; }
      // The page can have led to another address of this site. What was saved there belongs to it too.
      const moved = address.startsWith(`${site}/`) && address !== url;
      // /profile that leads to /auth/profile is the same page in a folder with such a name.
      const bare = (text) => new URL(text).pathname.replace(/\/$/, '');
      const toSignIn = moved && isSignIn(new URL(address), new URL(home)) && !(bare(url) && bare(address).endsWith(bare(url)));
      // A form alone does not prove a sign-in: a private page can hold a small one too. So a copy of that page is always named.
      const looks = kind === 'form' || (kind && asks?.only);
      const own = [url, ...(moved && address !== home && !toSignIn && !looks ? [address] : [])];
      const copy = saved.find((item) => own.some((page) => belongsTo(item.url, page, new URL(page).pathname === '/' ? page : home)));
      const empty = kind === 'form' ? 'looks like a sign-in' : url !== home && twins(seen, online.get(nowhere(home, early)), [online.get(home)]) ? 'shows the same as an address that does not exist' : '';
      if (copy) { tell(false, `${pathOf(copy.url)} was saved in ${cacheOf(copy)}. ${empty ? `It ${empty}, but with an account it can be the page itself. Put the address on the list of pages that the worker never saves, in ours PRIVATE.` : danger}`); return; }
      // The data that the page asked for is a part of it, and so is its text under another name.
      const same = (asked, item) => asked === item.url || asked.replace(/\?.*$/, '') === item.url;
      const asksFor = ({ asked }, item) => asked.some((address) => same(address, item));
      const end = moved && looks && saved.find((item) => belongsTo(item.url, address.replace(/\?.*$/, ''), home));
      // The empty app that every address gets shows nothing by itself. So a page that was opened before needs its words in the copy.
      const holds = ({ text }) => { if (!/<html|<!doctype/i.test(text)) return true; const inside = readableText(text).toLowerCase(); const own = [...new Set(seen.words.map((word) => word.toLowerCase()))].filter((word) => word.length > 2 || /[^\p{sc=Latin}\d]/u.test(word)); return own.filter((word) => inside.includes(word)).length >= own.length / 2; };
      // A token that is new at every answer, such as a nonce, makes no other page.
      const plain = (text) => text.split(/([^\w+/=-]+)/).map((run) => (run.length > 9 && /\d/.test(run) && /[a-z]/i.test(run) ? '*' : run)).join('');
      // Two named pages can differ in one id only, so there every letter counts.
      const isShell = (item) => shells.some(({ anywhere, text }) => text === item.text || (anywhere && plain(text) === plain(item.text))) && !holds(item);
      // Saved before the visit, for a public page that this check opened itself, and with the text that this page got: everyone gets it.
      const isPublic = (item) => atFirst.caches.some((old) => old.url === item.url && old.text === item.text) && opened.some((visit) => !known.includes(visit) && !secret.includes(visit.url) && (visit.url === item.url || asksFor(visit, item))) && shells.some(({ text }) => plain(text) === plain(item.text));
      const alike = written.filter((item) => !asksFor(tab, item) && item.url.replace(/\?.*$/, '') !== address.replace(/\?.*$/, '') && bodies.map(plain).includes(plain(item.text)));
      const copies = alike.filter((item) => !isPublic(item));
      const twin = copies.find((item) => !isShell(item));
      const shell = !twin && copies[0];
      const parts = saved.filter((item) => asksFor(tab, item) && !tab.lost.includes(item.url) && ofSite(item.url, new URL(home)));
      // What was there before, other pages use too. A file with a date of its own on the server is the same for everyone.
      const onlyHere = (item) => known.some((visit) => asksFor(visit, item)) && !opened.some((visit) => !known.includes(visit) && asksFor(visit, item));
      const shared = parts.filter((item) => (atFirst.caches.some((old) => old.url === item.url) && !onlyHere(item)) || tab.data.some((data) => data.file && same(data.url, item)));
      const part = parts.find((item) => !shared.includes(item));
      const also = part || twin || (!toSignIn && end);
      const inStores = (list) => ['localStorage', 'sessionStorage', 'IndexedDB'].map((place) => [place, list.filter((item) => item.place === place).map(({ key }) => plainKey(key))]).filter(([, names]) => names.length);
      const namesIn = (list) => list.map(([place, names]) => `${place}: ${some([...new Set(names)])}`).join('; in ');
      const added = inStores(items.filter(({ place, key }) => !atFirst.items.some((old) => old.place === place && old.key === key)));
      const unseen = (text) => tell(null, [text, also && `Look at ${pathOf(also.url)} in ${cacheOf(also)} too: it was saved, and it may be the private page or its data.`, added.length && `New since the visit in ${namesIn(added)}. Fine for settings, not for names or orders.`].filter(Boolean).join(' '), { answer: 'not checked' });
      if (tab.error && !left) { unseen(`${/AUTH/.test(tab.error) ? 'Asks for a sign-in' : `Did not open: ${tab.error}`}, ${SIGN_IN}`); return; }
      if (left) { unseen(isSignIn(new URL(left), new URL(home)) ? `Asks for a sign-in on ${new URL(left).hostname}, ${SIGN_IN}` : `Leads to ${new URL(left).hostname}, which this check does not open, ${SIGN_IN}`); return; }
      if ([401, 403].includes(answer) || toSignIn || kind === 'form') { unseen(`Asks for a sign-in, ${SIGN_IN}`); return; }
      if (kind && ((moved && asks?.only) || !(part || (twin && !looks)))) { unseen(`Looks like a sign-in, ${SIGN_IN}`); return; }
      if (answer >= 400) { unseen(`Answers with an error (${answer}), ${SIGN_IN}`); return; }
      if (moved && address === home) { unseen(`Leads to the start page, ${SIGN_IN}`); return; }
      if (url !== home && twins(seen, online.get(nowhere(home, early)), [online.get(home)])) { unseen('Shows the same as an address that does not exist. Is the name right, or does the page need an account?'); return; }
      if (part) { tell(false, `${pathOf(part.url)} was saved in ${cacheOf(part)}, and this page asked for it. ${danger}`); return; }
      if (twin) { tell(false, `What it shows was saved under another name, ${pathOf(twin.url)}, in ${cacheOf(twin)}. ${danger}`); return; }
      if (leadsToSignIn(seen, [nowhere(home, early), ...pages].filter((other) => other !== url).map((other) => online.get(other)), new URL(home))) { unseen(`Is short and leads to a sign-in, ${SIGN_IN}`); return; }
      // A script can hold a name too. One with a date of its own or with a hash in its name is the same for everyone.
      const isFresh = ({ url: file }) => tab.code.get(file) === false && !opened.some(({ code }) => code.has(file)) && !/[.-](?=[\w-]*\d)[\w-]{8,}\.(m?js|css)$/i.test(new URL(file).pathname);
      const others = news.filter((item) => isFresh(item) || (!parts.some(({ url }) => url === item.url) && !tab.parts.includes(item.url) && !/\.(m?js|css|woff2?|ttf|otf|wasm|webmanifest)$/.test(new URL(item.url).pathname)));
      const fresh = [['Cache storage', others.map((item) => pathOf(item.url))], ...inStores(items)].filter(([, names]) => names.length);
      const remark = [
        fresh.length && `${known.length ? 'On the device' : 'New or changed since the visit'} in ${namesIn(fresh)}. Fine for settings and for what everyone gets, not for names or orders.`,
        (shared.length || alike.some(isPublic)) && `It uses ${some([...new Set([...shared, ...alike.filter(isPublic)].map((item) => pathOf(item.url)))])}, which is saved too. Fine only when everyone gets the same.`,
        shell && `Its HTML is saved as ${pathOf(shell.url)}, and every address gets the same. Sign in, open the source of the page, and look for a name or data in it. Nothing of a person there? Then this is fine. Otherwise load it from an address on the PRIVATE list of your worker.`,
        closed.length && `Could not be read: IndexedDB ${some(closed.map(plainKey))}.`,
      ].filter(Boolean).join(' ');
      tell(true, `${remark || 'Nothing new was found.'} Searched: Cache storage for this address, its text and the data that it asked for, and localStorage, sessionStorage and IndexedDB for new entries. This was a visit without an account: sign in and look again by hand.`, remark && { remark });
    });
    const against = saved.filter(({ url, rule }) => new URL(url).origin === site && /private|no-store/i.test(rule));
    if (against.length) note('Saved against the rule', null, `${against.length} saved ${against.length > 1 ? 'answers were' : 'answer was'} marked "private" or "no-store" by the server, such as ${pathOf(against[0].url)} in ${cacheOf(against[0])}. Fine only when everyone gets the same.`);
    await reader.page.close();
    proxy.cut();
    cut = true;
    const empty = await browser.page();
    await empty.call('Network.clearBrowserCache');                     // otherwise a page passes today that is gone tomorrow
    await empty.call('ServiceWorker.enable');
    await empty.call('ServiceWorker.stopAllWorkers');                  // as a phone does. What a worker only remembers is gone then.
    await empty.close();

    const lost = nowhere(worker.scope, late);
    // A name can lead to another address of the site, such as /about to /about/. People who follow a link open that one.
    const ends = new Map(pages.filter((url) => url !== home).map((url) => [url, (online.get(url).address || '').replace(/#.*$/, '')]).filter(([url, end]) => end !== url && end !== home && end.startsWith(`${site}/`)));
    tabs = [];
    for (const url of new Set([lost, ...pages.map((page) => nowhere(page, late)), ...pages, ...ends.values(), ...doors])) tabs.push(await open(url));
    const offline = await views(tabs);
    const strange = offline.get(lost);
    const own = !strange.errorPage && !strange.left && strange.words.length > 0;
    const names = namesOf(pages);
    // A request that other pages wait for too is a line that stays open for news. It says nothing about one page.
    const waits = [...online.values()].flatMap((seen) => [...new Set(seen.waiting.map((request) => new URL(request).pathname))]);
    const alone = (request) => waits.filter((path) => path === new URL(request).pathname).length === 1;
    let homeWorks = false; let isAsked = false;
    const [server, later, guests] = [new Map(), new Map(), new Map()];
    const judged = (url, asked) => {
      const seen = online.get(url); const now = offline.get(asked);
      const was = { ...seen, waiting: seen.waiting.find(alone) || seen.waiting[0], shared: !seen.waiting.some(alone), asked: isAsked };
      const others = pages.filter((other) => other !== url).map((other) => ({ ...online.get(other), home: other === home && url !== typed.href }));
      return judge({ asked, home: url === home, was, server: server.get(asked), later: later.get(asked), guest: guests.get(asked)?.[0], guestLater: guests.get(asked)?.slice(1), now: { ...now, missing: now.missing.filter((file) => !was.missing.includes(file)), foreign: now.foreign.filter((host) => !was.foreign.includes(host)), lost: now.lost.filter((file) => !was.lost.includes(file)) }, strange: own ? strange : null, unknown: [online.get(nowhere(url, early)), ...(nowhere(url, late) === lost ? [] : [offline.get(nowhere(url, late))])], others });
    };
    const endOf = (url) => judged(url, url).offlinePage && ends.get(url);
    // A worker can show another ticket than the server, with and without a connection. So the server is asked itself, past the worker.
    const ask = async (urls, keep, guest = false) => {
      for (let i = 0; i < urls.length; i += AT_ONCE) {
        const fresh = await Promise.all(urls.slice(i, i + AT_ONCE).map((url) => open(url, { bypass: true, guest })));
        for (const [url, seen] of await views(fresh)) if (!seen.errorPage && !seen.left) keep(url, seen);
        await Promise.all(fresh.map(({ page }) => page.close()));
      }
    };
    const those = (which) => [...new Set(pages.flatMap((url) => [url, endOf(url)].filter((asked) => asked && which(judged(url, asked)))))];
    await Promise.all(tabs.map(({ page }) => page.close()));
    proxy.join(); isAsked = true;
    await ask(those(({ answer, differs }) => answer === 'works' || differs), (url, seen) => server.set(url, seen));
    const again = (url, seen) => later.set(url, [...(later.get(url) || []), seen]);
    // A first visitor may see another page than somebody with a cookie, so these looks are kept apart from the others.
    for (const round of [1, 2]) await ask(those(({ differs }) => differs), (url, seen) => guests.set(url, [...(guests.get(url) || []), seen].slice(0, round)), true);
    // Another record, or a page that changes at every visit? Then it is different again: some looks at once for offers and quotes, and one in the next minute for a clock.
    for (const wait of [() => 0, () => 0, () => 61000 - (Date.now() % 60000)]) {
      const doubts = those(({ differs }) => differs);
      if (!doubts.length) break;
      await pause(wait());
      await ask(doubts, again);
    }
    pages.forEach((url, i) => {
      const was = online.get(url);
      const now = offline.get(url);
      const isHome = url === home;
      const { answer, text: told, remark: seenAlso, offlinePage } = judged(url, url);
      const end = endOf(url);
      const there = end && judged(url, end);
      if (there?.answer === 'works') {
        // The other address works. The one that was named does not, and people have it in their links.
        if (!pages.includes(end) && !results.some(({ name }) => name === hideValues(`Offline: ${pathOf(end)}`))) note(`Offline: ${pathOf(end)}`, true, there.text, { answer: 'works', ...(there.remark && { remark: there.remark }) });
        note(`Offline: ${names[i]}`, false, `Shows the offline page without a connection. It leads to ${pathOf(end)}, and that address works, so let your links go to ${pathOf(end)}.`, { answer: 'fails' });
        return;
      }
      // An app that needs a connection may open with its offline page. A page that people need offline may not.
      if (offlinePage && isHome && !visits.includes(url)) { note(`Offline: ${names[i]}`, null, `Opens with the offline page "${now.title}". Fine for an app that needs a connection. If people need this page offline, name it in --visit.`); return; }
      if (isHome) homeWorks = answer === 'works';
      const single = isHome && homeWorks && tooLate.length ? `After one single visit ${some(tooLate.map(pathOf))} would be missing. Put ${tooLate.length > 1 ? 'them' : 'it'} on the list of files that the worker saves at once, in ours PUBLIC.` : '';
      const [text, remark] = [told + ([404, 410].includes(was.status) ? atRoot(url) : ''), seenAlso].map((part) => [part, single].filter(Boolean).join(' '));
      note(`Offline: ${names[i]}`, answer === 'works', text, { answer, ...(remark && { remark }) });
    });
    if (homeWorks) for (const url of doors) {
      const seen = offline.get(url);
      const shows = seen.errorPage || !seen.words.length ? 'an error or nothing' : seen.marked || (own && twins(seen, strange, [online.get(home)])) ? 'the offline page' : '';
      const isIcon = url === icon?.href;
      // An address that leads to another one cannot be saved as a page.
      const leads = home !== given && new URL(url).pathname === new URL(given).pathname;
      const advice = leads ? `Write ${pathOf(home)} into ${[isIcon && 'start_url', url === given && 'your links'].filter(Boolean).join(' and into ')}.` : 'Put it on the list of the worker, in ours PUBLIC.';
      if (shows) note(`Offline: ${pathOf(url)}`, null, `${isIcon ? 'The app icon opens this address' : 'You gave this address'}${url === given ? `, it leads to ${pathOf(home)}` : ''}, and without a connection it shows ${shows}, not the start page. ${advice}`);
    }
    note('Offline: a page never visited', own, own ? `Shows "${strange.title}": ${strange.text}` : 'Shows the browser\'s error page or nothing. Add an offline page.');
    const visitsOnline = pages.filter((url) => url !== home).map((url) => online.get(url));
    const unknown = online.get(nowhere(home, early));
    if (own && twins(strange, online.get(home), [unknown, ...visitsOnline])) {
      const always = homeWorks && twins(unknown, online.get(home), visitsOnline);
      note('Offline page says so', always ? null : false, always ? 'An unknown address shows the start page, also with a connection. Fine for an app that works without one. Look whether people can see that they are offline.' : 'An unknown address shows the start page, so people cannot tell that they are offline.');
    }
  }
} catch (error) {
  console.error(hideValues(error.message));
  process.exitCode = 2;
} finally {
  proxy.close();
  if (browser) await browser.close();
}
if (process.exitCode !== 2) {
  const count = (test) => results.filter(test).length;
  const bad = results.filter(({ ok }) => ok === false);
  const open = count(({ answer }) => answer === 'not proven');
  const unchecked = count(({ answer }) => answer === 'not checked');
  const notes = count(({ ok }) => ok === null) - unchecked;
  const remarks = count(({ remark }) => remark);
  const checks = count(({ ok }) => ok !== null);
  if (options.json) console.log(JSON.stringify({ url: hideValues(typed.href), startPage: hideValues(home), ok: !bad.length, results }, null, 2));
  else {
    if (home !== typed.href) console.log(`The start page is ${hideValues(home)}\n`);
    for (const { name, ok, text, answer } of results) console.log(`${ok === null ? 'NOTE' : ok ? 'PASS' : answer === 'not proven' ? 'NOT PROVEN' : 'FAIL'}  ${name}\n      ${text}`);
    const failed = bad.length - open;
    const first = bad.length ? [failed && `${failed} of ${checks} checks failed`, open && `${open} of ${checks} not proven`, remarks && `${remarks} passed with a remark`] : [`All ${checks} checks passed`, remarks && `${remarks} with a remark`];
    console.log(`\n${[first.filter(Boolean).join(', '), notes && `${notes} note${notes > 1 ? 's' : ''} to read`, unchecked && `${unchecked} ${unchecked > 1 ? 'things' : 'thing'} could not be checked`].filter(Boolean).join('. ')}.`);
  }
  process.exitCode = bad.length ? 1 : 0;
}
