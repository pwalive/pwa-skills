// The worker template with accounts, with neighbors on the same domain, and on a first start without a connection.
// A real Chrome, a server that is really stopped, and a look into every cache as well as at the page.
//   WORKER=1.0.0 node --test tests/worker.test.mjs     the same checks with the first release: they have to fail, except
//                                                  the one about an old tab, which must keep what worked before
import { createHash } from 'node:crypto';
import { describe, test as plain } from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fingerprint, TEMPLATES } from '../skills/pwa-audit/scripts/copies.mjs';
import { launch } from '../skills/pwa-test/scripts/chrome.mjs';
import { read, start } from './site.mjs';

const OLD = read('tests/fixtures/sw-1.0.0.js');
const NOW = read('skills/pwa-service-worker/assets/sw.js');
const FIRST = process.env.WORKER === '1.0.0';
const TYPES = { json: 'application/json', wasm: 'application/wasm', mp3: 'audio/mpeg', html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', font: 'font/woff2' };
const pause = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
async function until(check, text) {
  let lastError;
  for (let i = 0; i < 100; i += 1) {
    try { if (await check()) return; } catch (error) { lastError = error; }
    await pause(100);
  }
  if (lastError) throw new Error(`Waited 10 seconds: ${text}. Last check error: ${lastError.message}`, { cause: lastError });
  assert.fail(`Waited 10 seconds: ${text}`);
}
const swap = (text, from, to) => { assert.ok(text.includes(from), `the worker has no ${from}`); return text.replace(from, () => to); };

/** The template with the settings that a careful person makes for the app in `base`. The first release needed more of them. */
function worker(base, { first = FIRST, version = '1', list = [], alsoPrivate = '', edit = (text) => text } = {}) {
  // The tests hear what the worker writes to the console, and why an installation fails.
  const ears = `const send = fetch.bind(self); for (const kind of ['info', 'warn', 'error']) console[kind] = (...words) => { send('${base}log', { method: 'POST', body: words.join(' ') }); };
const hold = ExtendableEvent.prototype.waitUntil;
ExtendableEvent.prototype.waitUntil = function (job) {
  // A rejected install can shut the worker down before a fire-and-forget POST arrives.
  // Keep the test observer alive through delivery and preserve the original rejection.
  if (this.type === 'install') return hold.call(this, Promise.resolve(job).catch(async (error) => {
    try { await send('${base}log', { method: 'POST', body: error.message }); }
    catch { /* Failed delivery must never replace the install error. */ }
    throw error;
  }));
  Promise.resolve(job).catch((error) => console.error(error.message));
  return hold.call(this, job);
};\n`;
  if (!first) return ears + swap(swap(swap(edit(NOW), "const VERSION = '1';", `const VERSION = '${version}';`), 'const PUBLIC = [];', `const PUBLIC = ${JSON.stringify(list)};`), 'PRIVATE = /^\\/(', `PRIVATE = /^\\/(${alsoPrivate}`);
  const full = list.map((path) => { const { origin, href } = new URL(path, `http://x${base}`); return origin === 'http://x' ? href.slice(origin.length) : href; });
  let text = swap(OLD, "const VERSION = '1';", `const VERSION = '${version}';`);
  text = swap(swap(text, "'/offline.html'", `'${base}offline.html'`), "[OFFLINE_URL, '/']", `[OFFLINE_URL, ...${JSON.stringify([...new Set([base, ...full])])}]`);
  const folder = `/^${base.replaceAll('/', '\\/')}(`;
  return ears + swap(swap(text, '/^\\/(assets', `${folder}assets`), '/^\\/(api', `${folder}api`);
}

const APP = (word) => `document.querySelector('#buy').addEventListener('click', () => { document.querySelector('#result').textContent = '${word}'; });`;
const html = (base, title, body, more = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title} ${base}</title>${more}</head><body><h1>${title}</h1>${body}<script>navigator.serviceWorker.register('${base}sw.js')</script></body></html>`;

/**
 * One server with any number of apps, such as { '/': { home: 'bare' }, '/shop/': {} }. `home` says what the start page does:
 * open: the same for everyone. marked: a name, with "private, no-store". bare: a name, without any header. moved: a redirect to a page with a name.
 * `site.trouble` may answer first, and returns true when it did.
 */
async function world(t, apps) {
  const log = []; const more = { apps, log, scripts: [], trouble: () => false };
  const site = await start(new Map(), async (request, response, url) => {
    if (more.trouble(request, response)) return true;
    // "no-cache" lets the browser's own HTTP cache keep a file, but never use it without the server.
    const send = (type, body, headers = { 'Cache-Control': 'no-cache' }, status = 200) => { response.writeHead(status, { 'Content-Type': TYPES[type], ...headers }).end(body); return true; };
    const address = decodeURI(url.pathname).replace(/\/+/g, '/');       // as most servers read it
    const base = Object.keys(apps).filter((folder) => address.startsWith(folder)).sort((a, b) => b.length - a.length)[0];
    if (!base) return false;
    const { home = 'open', sw, offline = 'good', files = {} } = apps[base];
    const path = address.slice(base.length);
    const who = /who=(\w+)/.exec(request.headers.cookie || '')?.[1] || 'guest';
    const hello = (headers) => send('html', html(base, 'Home', `<p>Hello ${who}</p>`), headers);
    if (path === 'log') { let text = ''; for await (const part of request) text += part; log.push(text); return send('html', ''); }
    if (path === 'sw.js') {
      const body = worker(base, sw);
      more.scripts.push({ path: address, digest: createHash('sha256').update(body).digest('hex').slice(0, 12) });
      return send('js', body);
    }
    if (path === 'offline.html' && offline === 'gone') return false;
    if (path === 'offline.html' && offline === 'empty') return send('html', '');
    if (path === 'offline.html' && offline === 'blank') return send('html', '  \n\t');
    if (path === 'offline.html' && offline === 'json') return send('json', '{"error":"temporarily unavailable"}');
    if (path === 'offline.html' && offline === 'comment') return send('html', '<!-- data-offline-fallback --><form><input type=password></form>');
    if (path === 'offline.html' && offline === 'marked-login') return send('html', '<main data-offline-fallback><input title="a > b" TYPE = "PassWord"></main>');
    if (path === 'offline.html' && offline === 'locked' && who === 'guest') return send('html', 'Please sign in', {}, 401);
    if (path === 'offline.html' && offline === 'moved') return send('html', '', { Location: `${base}offline` }, 302);
    if (path === 'offline.html' || path === 'offline') return send('html', swap(read('skills/pwa-service-worker/assets/offline.html'), 'You are offline</title>', `Offline ${base}</title>`), { 'Cache-Control': offline === 'marked' ? 'private' : 'no-cache' });
    if (path in files) { const { type = 'js', body = '', headers, status } = files[path]; return send(type, body, headers, status); }
    if (path === '' && home === 'open') return send('html', html(base, 'Home', '<button id="buy">Buy</button><p id="result"></p><script src="app.js"></script>', '<link rel="stylesheet" href="style.css">'));
    if (path === '' && home === 'moved') return send('html', '', { Location: `${base}account/home` }, 302);
    if (path === '') return hello(home === 'marked' ? { 'Cache-Control': 'private, no-store' } : {});
    if (path.startsWith('account/')) return hello({});
    if (path === 'about') return send('html', html(base, 'About', ''), {});
    return false;
  });
  t.after(site.stop);
  return Object.assign(more, site, { async off() { await site.stop(); await assert.rejects(fetch(`${site.url}/`), 'the server is really gone'); } });
}

/** A device whose browser can be closed and opened again with everything that it had saved. */
function device(t) {
  const profile = mkdtempSync(join(tmpdir(), 'pwa-worker-'));
  let browser; let over = false;
  const close = async () => { await browser?.close(); browser = null; };
  // Not rmSync: its pauses would stop the other tests that run at the same time.
  t.after(async () => { over = true; await close(); await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }).catch(() => { /* Windows may still hold a file */ }); });
  return { close, async open() {
    await close();
    // On a busy computer the last browser may still hold its folder for a moment.
    for (let i = 0; !browser; i += 1) try { browser = await launch(['--use-mock-keychain'], { profile }); } catch (error) { if (i === 5 || !/profile/.test(error.message)) throw error; await pause(1000); }
    if (over) { await close(); throw new Error('The test had ended before the browser was there.'); }
    return browser.page();
  } };
}
const signIn = (page, site, who) => (who ? page.call('Network.setCookie', { name: 'who', value: who, url: site.url, expires: Date.now() / 1000 + 86400 }) : page.call('Network.deleteCookies', { name: 'who', url: site.url }));

const text = (page) => page.run('document.body.innerText');
/** For a failure that is rare: what the page shows, in one line. */
const scene = (page) => page.run(`JSON.stringify({ address: location.href, state: document.readyState, title: document.title, letters: document.documentElement.outerHTML.length, text: (document.body?.innerText || '').slice(0, 80), worker: navigator.serviceWorker.controller?.state || 'none' })`).catch((error) => error.message);
const look = (page) => page.run(`(async () => { const all = []; for (const cache of await caches.keys()) { const box = await caches.open(cache); for (const request of await box.keys()) { const answer = await box.match(request, { ignoreVary: true }); if (!answer) continue; const { origin, href } = new URL(request.url); all.push({ cache, path: href.slice(origin.length), text: await answer.text() }); } } return all.sort((a, b) => (a.cache + a.path).localeCompare(b.cache + b.path)); })()`);
/** Everything in the caches with its whole address, also what is behind the "#", once nothing changes there any more: two looks in a row are the same. The worker may delete one while this reads. */
async function saved(page) { let last = await look(page); for (let i = 0; i < 50; i += 1) { await pause(200); const now = await look(page); if (JSON.stringify(now) === JSON.stringify(last)) return now; last = now; } return last; }
const paths = (list) => list.map(({ path }) => path);
const named = (list, who) => list.filter((item) => item.text.includes(who)).map(({ cache, path }) => `${path} in "${cache}"`);
const inCharge = (page, base) => until(() => page.run(`navigator.serviceWorker.controller?.scriptURL === location.origin + '${base}sw.js'`), `the worker of ${base} takes charge`);
async function visit(page, site, ...list) { for (const path of list) { assert.equal(await page.goto(site.url + path), null, path); await pause(150); } }
// Runs inside the test page. Observe the worker before asking for the update so even
// a quick rejected install is visible. These fixtures all register classic scripts.
async function observeUpdate(container, mode) {
  const trace = []; const hooks = new AbortController(); const seen = new Set();
  let r, candidate, phase = 'registration', deadline = performance.now() + 10000;
  const state = () => ['installing', 'waiting', 'active'].map((key) => key + '=' + (r?.[key]?.state || '-')).join(' ');
  const remaining = () => {
    const ms = deadline - performance.now();
    if (ms <= 0) throw new Error('10 second deadline reached');
    return ms;
  };
  async function bounded(job) {
    let timer;
    try {
      return await Promise.race([job, new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('10 second deadline reached')), remaining());
      })]);
    } finally { clearTimeout(timer); }
  }
  const watch = (worker) => {
    if (!worker || seen.has(worker)) return;
    seen.add(worker); candidate = worker;
    const record = () => trace.push('candidate ' + worker.state);
    record(); worker.addEventListener('statechange', record, { signal: hooks.signal });
  };
  const poll = () => new Promise((ok) => setTimeout(ok, Math.min(100, remaining())));
  try {
    r = await bounded(container.getRegistration());
    if (!r?.active) throw new Error('no active registration');
    trace.push(new URL(r.scope).pathname, state());
    const previous = r.active;
    r.addEventListener('updatefound', () => { trace.push('updatefound'); watch(r.installing); }, { signal: hooks.signal });
    if (mode === 'resume') {
      if (!r.waiting) throw new Error('the staged worker disappeared');
      watch(r.waiting);
    } else {
      // A navigation may already be fetching the old script. Chrome can combine two
      // update jobs. A register job with unchanged settings queues behind that fetch.
      phase = 'synchronize';
      const same = await bounded(container.register(previous.scriptURL, { scope: r.scope, updateViaCache: r.updateViaCache }));
      if (same !== r || r.active !== previous) throw new Error('registration changed during synchronization');
      phase = 'update';
      await bounded(r.update());
      trace.push('update resolved');
      phase = 'install';
      watch(r.installing || r.waiting);
      while (!r.waiting) {
        if (r.active !== previous) throw new Error('active worker changed without approval');
        if (candidate?.state === 'redundant' && !r.installing) {
          if (mode === 'reject' && previous.state === 'activated') return { trace, state: state() };
          throw new Error('installation failed: candidate became redundant');
        }
        if (!candidate && !r.installing) throw new Error('update returned no new worker');
        await poll();
      }
      if (mode === 'reject') throw new Error('a broken release reached waiting');
    }
    if (r.active !== previous || r.waiting !== candidate) throw new Error('unexpected worker before approval');
    if (mode === 'stage') return { trace, state: state() };
    phase = 'activation'; deadline = performance.now() + 10000;
    candidate.postMessage({ type: 'SKIP_WAITING' });
    while (r.waiting || r.active !== candidate || candidate.state !== 'activated') {
      if (candidate.state === 'redundant') throw new Error('activation failed: candidate became redundant');
      await poll();
    }
    return { trace, state: state() };
  } catch (error) {
    // Reporting a disconnected or invalid registration must not hide the initial error.
    let snapshot;
    try { snapshot = state(); } catch { snapshot = 'snapshot unavailable'; }
    const reason = error instanceof Error || error instanceof DOMException ? error.name + ': ' + error.message : String(error);
    return { error: phase + ' ' + reason, trace, state: snapshot };
  } finally { hooks.abort(); }
}

async function update(page, site, mode = 'activate') {
  const start = site.hits.length; const priorScripts = site.scripts.length;
  let result;
  try {
    result = await page.run(`(${observeUpdate})(navigator.serviceWorker, ${JSON.stringify(mode)})`);
    if (result?.error) throw new Error(result.error);
    if (!result?.state) throw new Error('missing update result');
    return result;
  } catch (error) {
    // Keep the request order, never query values or response bodies.
    const context = { result, priorScripts, scripts: site.scripts.slice(-6), requests: site.hits.slice(start).slice(-12), messages: site.log.slice(-4) };
    throw new Error(`Worker ${mode}: ${error.message}\n${JSON.stringify(context)}`, { cause: error });
  }
}
/** What a person would notice: the button does nothing, or the page has no colors. Seeing the heading alone proves nothing. */
async function broken(page, word = 'Added') {
  const { result, color } = await page.run(`(() => { document.querySelector('#buy')?.click(); return { result: document.querySelector('#result')?.textContent, color: getComputedStyle(document.querySelector('h1')).color }; })()`);
  return [...(result === word ? [] : ['script']), ...(color === 'rgb(1, 2, 3)' ? [] : ['style'])];
}
// The page asks for a style with another Accept header than the worker did, and many servers send "Vary: Accept".
const FILES = () => ({ 'app.js': { body: APP('Added') }, 'style.css': { type: 'css', headers: { 'Cache-Control': 'no-cache', Vary: 'Accept' }, body: '@font-face { font-family: own; src: url(own.woff2); } h1 { color: rgb(1, 2, 3); font-family: own; }' }, 'own.woff2': { type: 'font', body: 'not a real font, only its address matters' }, 'assets/part.4f3a9c1b.js': { body: 'export default "part";' } });
const NEEDS = ['./', 'app.js', 'style.css', 'own.woff2', 'assets/part.4f3a9c1b.js'];

plain('the old worker in these tests is the real one', () => assert.equal(fingerprint(OLD), TEMPLATES['pwa-service-worker/sw.js'].versions[0].hash));

// Every test has its own server and its own browser, so some can run at the same time. The limit is for each of them, not for the whole file.
// On a small machine, such as in CI, four browsers at once would bring every test close to its limit.
const test = (name, run) => plain(name, { timeout: 60000 }, run);
describe('the worker template', { concurrency: Math.max(1, Math.min(4, availableParallelism() >> 1)) }, () => {
for (const base of ['/', '/app/']) for (const home of ['marked', 'bare', 'moved']) test(`accounts in ${base}, start page ${home}: nothing of Ana stays for Ben`, async (t) => {
  const site = await world(t, { [base]: { home } }); const own = device(t); let page = await own.open();
  await signIn(page, site, 'Ana'); await visit(page, site, base); assert.match(await text(page), /Hello Ana/, 'the test shows a name');
  await inCharge(page, base);
  assert.deepEqual(named(await saved(page), 'Ana'), [], 'after the installation');
  await visit(page, site, base, base, `${base}account/me`, `${base}about`); await inCharge(page, base);
  const after = await saved(page); assert.deepEqual(named(after, 'Ana'), [], 'after more visits'); assert.ok(paths(after).includes(`${base}about`), 'a page without a name is saved');
  assert.ok(after.some((item) => item.path === `${base}offline.html` && item.text.includes('data-offline-fallback')), 'the fallback is present before sign-out and restart');
  await signIn(page, site, null); await own.close(); await site.off();
  page = await own.open(); await visit(page, site, base);
  assert.doesNotMatch(await text(page), /Ana/); const explains = await page.run(`Boolean(document.querySelector('[data-offline-fallback]'))`);
  if (!explains) {
    const now = await scene(page); await pause(1000);
    const later = await scene(page);
    const files = await saved(page).then((items) => paths(items).join(', '), (error) => error.message);
    assert.fail(`The page that explains is not there. Now: ${now}. One second later: ${later}. Before restart: ${paths(after).join(', ')}. Saved: ${files}`);
  }
  await site.again(); await signIn(page, site, 'Ben'); await visit(page, site, base, base); assert.match(await text(page), /Hello Ben/);
  await site.off(); await visit(page, site, `${base}account/me`); assert.doesNotMatch(await text(page), /Ana|Ben/); await visit(page, site, base); assert.doesNotMatch(await text(page), /Ana|Ben/);
  assert.deepEqual([named(await saved(page), 'Ana'), named(await saved(page), 'Ben')], [[], []]);
});

for (const base of ['/', '/app/']) test(`list in ${base}: what may not be saved is left out and explained, the rest is installed`, async (t) => {
  const bad = { './': /private/, 'marked.js': /private/, 'moved.js': /another address/, 'away.js': /another address/, 'gone.js': /404/, 'account/me': /PRIVATE/, 'news?token=abc': /token/, 'page.js': /page instead/, 'any.js': /Vary/, 'http://127.0.0.1:9/far.js': /another domain/, ...(base === '/' ? {} : { '../near': /outside/ }) };
  const files = { 'good.js': {}, 'marked.js': { headers: { 'Cache-Control': 'No-Store' } }, 'moved.js': { status: 302, headers: { Location: `${base}good.js` } }, 'away.js': { status: 302, headers: { Location: 'http://127.0.0.1:9/sign-in' } }, 'page.js': { type: 'html' }, 'any.js': { headers: { Vary: 'Accept, *' } } };
  const site = await world(t, { [base]: { home: 'marked', files, sw: { list: [...Object.keys(bad), 'good.js'] } } }); const page = await device(t).open();
  site.trouble = (request, response) => request.url === '/near' && base !== '/' && response.writeHead(200, { 'Content-Type': TYPES.html }).end('A page of another app');
  await signIn(page, site, 'Ana'); await visit(page, site, base); await inCharge(page, base);
  assert.deepEqual(paths(await saved(page)), [`${base}good.js`, `${base}offline.html`]);
  await until(async () => site.log.length >= Object.keys(bad).length, 'the explanations'); assert.ok(!site.log.some((line) => /Ana|abc/.test(line)), 'no personal data in the console');
  for (const [entry, reason] of Object.entries(bad)) { const name = entry.startsWith('http') ? entry : new URL(entry, `http://x${base}`).pathname; assert.ok(site.log.some((line) => line.includes(`"${name}"`) && reason.test(line)), `${name}: ${site.log.join('\n')}`); }
  for (const path of ['account/me', 'news']) assert.ok(!site.hits.some((hit) => hit === `GET ${new URL(path, `http://x${base}`).pathname}`), `${path} is not even asked for`);
  // The same rules on a visit: the page asks for all of them.
  await page.run(`Promise.all(${JSON.stringify([...Object.keys(files), 'news.js?access_token=abc', 'account/me.js', '/account/near.js'])}.map((src) => new Promise((ok) => { const s = document.createElement('script'); s.onload = s.onerror = ok; s.src = new URL(src, location.origin + '${base}'); document.head.append(s); }))).then(() => 1)`); await pause(300);
  assert.deepEqual(paths(await saved(page)), [`${base}good.js`, `${base}offline.html`]);
});

test('list: the start page is fetched without the sign-in, so the first copy has no name in it', async (t) => {
  const site = await world(t, { '/': { home: 'bare', sw: { list: ['./'] } } }); const page = await device(t).open();
  await signIn(page, site, 'Ana'); await visit(page, site, '/'); await inCharge(page, '/');
  const all = await saved(page); assert.ok(paths(all).includes('/')); assert.deepEqual(named(all, 'Ana'), []); assert.match(all.find(({ path }) => path === '/').text, /Hello guest/);
});

for (const base of ['/', '/app/']) test(`rules in ${base}: a release with stricter ones also removes what the one before had saved`, async (t) => {
  // A blank answer would be refused even under the old rules and would never exercise the privacy migration.
  const note = { type: 'html', body: '<p>Sample travel notes</p>' };
  const site = await world(t, { [base]: { sw: { list: ['./', './#/news', './?source=pwa', 'prices.js', 'offers.js'] }, files: { ...FILES(), 'prices.js': {}, 'offers.js': {}, 'notes/ana': note, 'photos/one.js': {}, 'konto/ana': note, 'Konto/ana': note, 'счёт/ana': note } } }); const own = device(t); let page = await own.open();
  await visit(page, site, base); await inCharge(page, base); await page.run(`import('${base}photos/one.js').then(() => 1)`); await visit(page, site, `${base}about`, `${base}notes/ana`);
  assert.deepEqual(paths(await saved(page)), ['photos/one.js', 'about', 'notes/ana', '', '?source=pwa', 'offers.js', 'offline.html', 'prices.js'].map((path) => base + path));
  site.apps[base].files['offers.js'].headers = { 'Cache-Control': 'private' };
  site.apps[base].sw = { list: ['./?source=pwa', 'offers.js'], alsoPrivate: 'photos|prices|konto|notes|счёт|' }; await update(page, site);     // and VERSION was forgotten
  site.trouble = (request, response) => /%FF/.test(request.url) && response.writeHead(200, { 'Content-Type': TYPES.html }).end('Hello Ana');
  for (const path of ['konto/ana', 'Konto/ana', '/konto/ana', '%6Bonto/ana', '%6Bonto/%FF', '/konto/%FF', 'счёт/ana', 'about?token=1', 'about?a=1&Email=ana']) await visit(page, site, base + path);
  assert.deepEqual(paths(await saved(page)), ['about', '?source=pwa', 'offline.html'].map((path) => base + path));
  await own.close(); await site.off(); page = await own.open(); await visit(page, site, `${base}?source=pwa`); assert.match(await text(page), /Home/);
});

for (const base of ['/', '/app/']) test(`headers and endings in ${base}: a page that depends on the cookie, and account.html, are never saved`, async (t) => {
  const personal = { type: 'html', body: 'Hello Ana', headers: { Vary: 'Accept-Encoding, Cookie' } }; const plainPage = { type: 'html', body: 'Hello Ana', headers: {} };
  const files = { 'plan': personal, 'team': { ...personal, headers: { Vary: 'authorization' } }, 'account.html': plainPage, 'account.php': plainPage, 'account;id=1': plainPage, 'accounting.html': { ...plainPage, body: 'About accounting' }, 'account.js': {}, 'app.js': { headers: { Vary: 'Cookie' } } };
  const site = await world(t, { [base]: { sw: { edit: (text) => swap(text, 'SAVE_COOKIE_PAGES = false', 'SAVE_COOKIE_PAGES = true'), list: ['./'] }, files } }); const page = await device(t).open(); await signIn(page, site, 'Ana');
  const go = () => visit(page, site, ...['', ...Object.keys(files).filter((name) => files[name].type === 'html')].map((name) => base + name)).then(() => page.run(`import('${base}account.js').then(() => 1)`));
  await visit(page, site, base); await inCharge(page, base); await go();
  assert.deepEqual(named(await saved(page), 'Ana'), ['plan', 'team'].map((name) => `${base}${name} in "${base} pages-1"`), 'with the setting, what differs by cookie is saved');
  // The version before had saved them. The same number, because people forget to raise it. The offline page and the list come without a cookie, so the header does not matter there.
  site.trouble = (request, response) => { if (new URL(request.url, site.url).pathname === `${base}offline.html`) response.setHeader('Vary', 'Cookie'); return false; };
  site.apps[base].sw = { list: ['./'] }; await visit(page, site, `${base}about`); await update(page, site); assert.deepEqual(named(await saved(page), 'Ana'), [], 'the update takes them away');
  await go(); const now = await saved(page); assert.deepEqual(named(now, 'Ana'), []);
  for (const name of ['', 'accounting.html', 'account.js', 'offline.html']) assert.ok(paths(now).includes(base + name), `${name} is saved: ${paths(now)}`);
  assert.ok(!paths(now).includes(`${base}app.js`), 'a script can hold a name too');
  await until(async () => site.log.some((line) => /plan" is not saved.*Vary: Cookie.*SAVE_COOKIE_PAGES/.test(line)), 'the explanation');
});

for (const base of ['/', '/app/']) test(`last good navigation in ${base}: preserve HTML on bad answers and honor privacy changes`, async (t) => {
  const site = await world(t, { [base]: {} }); const own = device(t); let page = await own.open();
  const path = base + 'times';
  const reply = (body, type = TYPES.html, headers = {}) => {
    site.trouble = (req, res) => req.url === path && res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache', ...headers }).end(body);
  };
  const copy = async () => (await saved(page)).find((entry) => entry.path === path)?.text;
  await visit(page, site, base); await inCharge(page, base);
  for (const headers of [{ 'Cache-Control': 'private' }, { 'Cache-Control': 'no-store' }, { Vary: 'Cookie' }, { Vary: 'Authorization' }]) {
    reply('<p>Public</p>'); await visit(page, site, path); assert.equal(await copy(), '<p>Public</p>');
    reply('{}', TYPES.json, headers); await visit(page, site, path); assert.equal(await copy(), undefined);
  }
  reply(''); await visit(page, site, path); assert.equal(await copy(), undefined);
  reply('<p>Old timetable</p>'); await visit(page, site, path); assert.equal(await copy(), '<p>Old timetable</p>');
  reply('<p>New timetable</p>'); await visit(page, site, path); assert.equal(await copy(), '<p>New timetable</p>');
  for (const [body, type] of [[''], [' \n\t'], ['{"error":"busy"}', TYPES.json], ['Busy', 'text/plain']]) {
    reply(body, type); await visit(page, site, path);
    assert.doesNotMatch(await text(page), /timetable/, 'the browser still receives the server response');
    assert.equal(await copy(), '<p>New timetable</p>');
  }
  await own.close(); await site.off(); page = await own.open();
  await visit(page, site, path); assert.match(await text(page), /New timetable/);
});

test('headers: an invoice that is no HTML and depends on the cookie is not saved either', async (t) => {
  const headers = { Vary: 'Cookie' }; const site = await world(t, { '/': { files: { 'invoice.txt': { type: 'txt', body: 'Invoice for Ana', headers: { ...headers, 'Content-Type': 'text/plain' } }, 'invoice.json': { type: 'json', body: '"Invoice for Ana"', headers: { ...headers, 'Content-Type': 'application/json' } }, 'terms.txt': { type: 'txt', body: 'Terms', headers: { 'Content-Type': 'text/plain' } } } } }); const page = await device(t).open(); await signIn(page, site, 'Ana');
  await visit(page, site, '/'); await inCharge(page, '/'); await visit(page, site, '/invoice.txt', '/invoice.json', '/terms.txt', '/about'); const all = await saved(page); assert.deepEqual(named(all, 'Ana'), []); assert.ok(paths(all).includes('/terms.txt'));
});

test('headers: a script or a picture that depends on the cookie shows the next person nothing of the one before', async (t) => {
  const site = await world(t, { '/': { sw: { list: ['config.js'] } } }); const page = await device(t).open();
  // Every one of them names the person who is signed in. A guest gets the same files without a name. A hash in the name means that everyone gets the same file.
  site.trouble = (request, response) => { const who = /who=(\w+)/.exec(request.headers.cookie || '')?.[1] || 'guest'; return /^\/(config|me|assets\/hashed)\.js/.test(request.url) && response.writeHead(200, { 'Content-Type': TYPES.js, Vary: 'Cookie' }).end(request.url.startsWith('/assets') ? 'window.part = 1;' : `window.words = (window.words || '') + ' Hello ${who}';`); };
  const load = () => page.run(`(async () => { window.words = ''; for (const src of ['/config.js', '/me.js', '/assets/hashed.js']) await new Promise((ok) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ok; document.head.append(s); }); return window.words; })()`);
  await visit(page, site, '/'); await inCharge(page, '/'); await signIn(page, site, 'Ana'); await visit(page, site, '/about'); await load(); await load();
  const all = await saved(page); assert.deepEqual(named(all, 'Ana'), []); assert.ok(paths(all).includes('/assets/hashed.js')); assert.match(all.find(({ path }) => path === '/config.js').text, /guest/, 'the copy of the installation stays');
  await signIn(page, site, 'Ben'); await visit(page, site, '/about'); assert.doesNotMatch(await load(), /Ana/);
});

test('headers: in a folder for files with a hash, only scripts, styles and fonts may depend on the cookie', async (t) => {
  const site = await world(t, { '/': {} }); const page = await device(t).open(); await visit(page, site, '/'); await inCharge(page, '/');
  // An app that shows what people own under /assets/42, although this folder is on the HASHED list from the start.
  const types = { 42: TYPES.html, 'photo.svg': 'image/svg+xml', list: 'application/json', nothing: '', 'part.4f3a9c1b.js': TYPES.js, open: 'application/json' };
  site.trouble = (request, response) => { const type = types[/^\/assets\/(.*)/.exec(request.url)?.[1]]; const who = /who=(\w+)/.exec(request.headers.cookie || '')?.[1] || 'guest'; return type !== undefined && response.writeHead(200, { ...(type && { 'Content-Type': type }), ...(!/open$/.test(request.url) && { Vary: 'Cookie' }) }).end(type === TYPES.js ? 'window.part = 1;' : `"Hello ${request.headers.authorization || who}"`); };
  const load = (who) => page.run(`Promise.all(${JSON.stringify(Object.keys(types))}.map((name) => fetch('/assets/' + name, name === 'open' ? { headers: { Authorization: '${who}' } } : {}).then((r) => r.text()))).then((all) => all.join())`);
  await signIn(page, site, 'Ana'); await visit(page, site, '/assets/42', '/about'); await load('Ana'); const all = await saved(page); assert.deepEqual(named(all, 'Ana'), []); assert.ok(paths(all).includes('/assets/part.4f3a9c1b.js'));
  await signIn(page, site, 'Ben'); assert.doesNotMatch(await load('Ben'), /Ana/); await site.off(); await visit(page, site, '/assets/42'); assert.doesNotMatch(await text(page), /Ana/);
});

test('list: a file of the list is also refreshed without the sign-in', async (t) => {
  const site = await world(t, { '/': { sw: { list: ['config.js'] } } }); const page = await device(t).open(); let release = 1;
  site.trouble = (request, response) => request.url === '/config.js' && response.writeHead(200, { 'Content-Type': TYPES.js }).end(`window.words = 'Hello ${/who=(\w+)/.exec(request.headers.cookie || '')?.[1] || 'guest'} ${release}';`);
  const load = () => page.run(`new Promise((ok) => { const s = document.createElement('script'); s.src = '/config.js'; s.onload = () => ok(window.words); s.onerror = () => ok('failed'); document.head.append(s); })`);
  await visit(page, site, '/'); await inCharge(page, '/'); await signIn(page, site, 'Ana'); await visit(page, site, '/about'); release = 2; assert.equal(await load(), 'Hello guest 1');
  await until(async () => (await look(page)).some(({ text: body }) => /guest 2/.test(body)), 'the refreshed copy, without a name'); assert.deepEqual(named(await saved(page), 'Ana'), []);
  await signIn(page, site, 'Ben'); assert.equal(await load(), 'Hello guest 2');
});

for (const headers of [{ 'Cache-Control': 'private, no-store' }, { Vary: 'Cookie' }]) test(`headers: once the server says "${Object.values(headers)}", the copy from before goes at the next visit`, async (t) => {
  const site = await world(t, { '/': {} }); const page = await device(t).open(); let now = {}; let status = 200;
  site.trouble = (request, response) => { const who = /who=(\w+)/.exec(request.headers.cookie || '')?.[1] || 'guest'; const js = request.url === '/me.js'; return (js || request.url === '/home') && response.writeHead(status, { 'Content-Type': js ? TYPES.js : TYPES.html, ...now }).end(js ? `window.words = 'Hello ${who}';` : `Hello ${who}`); };
  const load = () => page.run(`new Promise((ok) => { window.words = ''; const s = document.createElement('script'); s.src = '/me.js'; s.onload = s.onerror = () => ok(window.words); document.head.append(s); })`);
  await visit(page, site, '/'); await inCharge(page, '/'); await signIn(page, site, 'Ana'); await visit(page, site, '/home', '/about'); await load();
  assert.deepEqual(named(await saved(page), 'Ana'), ['/me.js in "/ assets"', '/home in "/ pages-1"'], 'without a header nobody can know');
  now = headers; status = 503; await visit(page, site, '/home', '/about'); await load(); assert.equal(named(await saved(page), 'Ana').length, 2, 'a server with a problem says nothing about the page');
  status = 200; await signIn(page, site, 'Ben'); await visit(page, site, '/home', '/about'); await load(); assert.deepEqual(named(await saved(page), 'Ana'), []); assert.equal(await load(), 'Hello Ben');
  await site.off(); await visit(page, site, '/home'); assert.doesNotMatch(await text(page), /Ana/);
});

test('addresses: no page is saved with a session or a key in its address, also not the start page', async (t) => {
  const site = await world(t, { '/': { home: 'bare' } }); const page = await device(t).open(); await signIn(page, site, 'Ana'); await visit(page, site, '/'); await inCharge(page, '/');
  site.trouble = (request, response) => /^\/(home|;|index|account|%2F)/i.test(request.url) && response.writeHead(200, { 'Content-Type': TYPES.html }).end('Hello Ana');
  // Payment companies send people back with session_id or payment_intent_client_secret. Many servers read %2F as a slash.
  const no = ['/account%2Fme', '/%2Faccount', '/;jsessionid=5A3B', '/index.html;jsessionid=5A3B', '/home;jsessionid=5A3B', ...['api_key', 'user[token]', 'user%5Btoken%5D', '%74oken', 'PHPSESSID', 'jwt', 'reset_token', 'code', 'email', 'user_email', 'user[email]', 'key', 'otp', 'password', 'session', 'session_id', 'session-id', 'payment_intent_client_secret', 'sid', 'signature', 'X-Amz-Signature', 'auth', 'oauth', 'ticket', 'pwd', 'pass', 'user_pass', 'user[pass]', 'credential', 'credentials'].map((name) => `/home?a=1&${name}=abc`), '/home?a=1;token=abc'];
  const yes = ['/home?keyword=shoes', '/home?postcode=12345', '/home?page=2', '/home?author=ana', '/home?bypass=1', '/home?compass=north'];
  await visit(page, site, ...no, ...yes); assert.deepEqual(paths(await saved(page)), [...yes].sort().concat('/offline.html'));
});

// Many sign-in services send people back with a token behind the "#". The page takes it out of the address bar, but the worker had seen it.
for (const first of [false, true]) test(`addresses: nothing behind the "#" is saved, and what ${first ? '1.0.0' : 'the version before'} saved goes`, async (t) => {
  const list = ['./']; const site = await world(t, { '/': { sw: { first, list, version: '7' }, files: { welcome: { type: 'html', body: '<h1>Welcome</h1>', headers: {} } } } }); const own = device(t); let page = await own.open();
  await visit(page, site, '/about'); await page.run("navigator.serviceWorker.register('/sw.js').then(() => 1)"); await inCharge(page, '/');
  await visit(page, site, '/welcome#access_token=ANA', '/about', '/#access_token=ANA', '/about'); const secret = (all) => paths(all).filter((path) => path.includes('#'));
  if (first) assert.equal(secret(await saved(page)).length, 2, 'the old worker did save them');
  else {
    const all = await saved(page); assert.deepEqual(secret(all), []); assert.ok(paths(all).includes('/welcome'));
    await page.run("(async () => { for (const [name, path] of [['/ pages-7', '/plan#access_token=ANA'], ['/ assets', '/me.js#access_token=ANA']]) await (await caches.open(name)).put(path, new Response('x', { headers: { 'Content-Type': 'image/png' } })); return 1; })()"); assert.equal(secret(await saved(page)).length, 2);
  }
  site.apps['/'].sw = { version: first ? '8' : '7', list, edit: (text) => `${text}\n// a new release` }; await update(page, site); assert.deepEqual(secret(await saved(page)), [], 'after the update');
  await visit(page, site, '/welcome#access_token=ANA'); await saved(page); await own.close(); await site.off(); page = await own.open(); await visit(page, site, '/welcome#news'); assert.match(await text(page), /Welcome/, 'the page still opens offline');
});

// A page that shows a name was saved, because the server had said nothing. Now it is corrected, and the next visitor is signed out.
for (const [how, status] of [['a redirect', 302], ['401', 401], ['403', 403], ['404', 404], ['410', 410]]) test(`headers: the saved copy of a page goes when the server answers with ${how}`, async (t) => {
  const site = await world(t, { '/': { files: { old: { type: 'html', status: 302, headers: { Location: '/about' }, body: 'Moved' } }, sw: { list: ['./'] } } }); const page = await device(t).open(); let now = 200;
  site.trouble = (request, response) => {
    if (request.url === '/me.js') return response.writeHead(now < 400 ? 200 : now, { 'Content-Type': TYPES.js }).end(now === 200 ? "window.words = 'Hello Ana';" : '');
    if (request.url === '/photo.png') return response.writeHead(now < 400 ? 200 : now, { 'Content-Type': 'image/png' }).end(now === 200 ? 'Ana' : '');
    if (request.url !== '/profile' && !(now !== 200 && request.url === '/')) return false;
    return response.writeHead(now, { 'Content-Type': TYPES.html, 'Cache-Control': 'no-cache', ...(now === 302 && { Location: '/about' }) }).end(now === 200 ? 'Hello Ana' : 'Not here');
  };
  const script = () => page.run("new Promise((ok) => { const s = document.createElement('script'); s.src = '/me.js'; s.onload = s.onerror = () => { const i = new Image(); i.onload = i.onerror = () => ok(1); i.src = '/photo.png'; }; document.head.append(s); })");
  await visit(page, site, '/'); await inCharge(page, '/'); await visit(page, site, '/', '/profile', '/about'); await script(); assert.deepEqual(named(await saved(page), 'Ana'), ['/me.js in "/ assets"', '/photo.png in "/ assets"', '/profile in "/ pages-1"']);
  for (const busy of [408, 429, 500, 503]) { now = busy; await visit(page, site, '/profile', '/about'); } assert.ok(paths(await saved(page)).includes('/profile'), 'a server with a problem says nothing about the page');
  now = status; await visit(page, site, '/profile', '/', '/old', '/about'); await script(); const all = await saved(page);
  assert.deepEqual(named(all, 'Ana'), [403, 404, 410].includes(status) ? ['/me.js in "/ assets"', ...(status === 403 ? [] : ['/photo.png in "/ assets"'])] : [], 'a script that is gone may belong to a saved page, and some file hosts say 403 for that');
  assert.ok(paths(all).includes('/about'), 'the page to which another address leads stays'); assert.ok(all.some(({ cache, path }) => path === '/' && cache === '/ shell-1'), 'the page of the list stays');
  await site.off(); await visit(page, site, '/profile'); assert.doesNotMatch(await text(page), /Ana/); await visit(page, site, '/'); assert.match(await text(page), /Home/);
});

// Ordinary sites have such addresses too: a blog with /?p=12, a list with ?code=DE. Whoever wonders why they do not open offline finds the answer.
test('addresses: what a visit does not save is explained in the console, once for each address and without the values', async (t) => {
  const page = (headers) => ({ type: 'html', body: 'Words', headers }); const site = await world(t, { '/': { home: 'bare', files: { list: page({}), plan: page({ 'Cache-Control': 'private' }), team: page({ Vary: 'Cookie' }), 'home;jsessionid=5A3B': page({}), 'account/me': page({}), 'data.js': { body: '1;', headers: { 'Cache-Control': 'no-store' } } } } }); const tab = await device(t).open(); await visit(tab, site, '/offline'); await tab.run(`navigator.serviceWorker.register('/sw.js').then(() => 1)`); await inCharge(tab, '/');
  for (let i = 0; i < 2; i += 1) { await visit(tab, site, '/?p=12', '/list?code=DE77', '/plan', '/team', '/home;jsessionid=5A3B', '/account/me', '/gone', '/list?page=2'); await tab.run(`new Promise((ok) => { const s = document.createElement('script'); s.src = '/data.js'; s.onload = () => ok(1); document.head.append(s); })`); }
  await until(async () => site.log.some((line) => /data\.js/.test(line)), 'the last explanation'); const said = (name, reason) => assert.equal(site.log.filter((line) => line.includes(`"${name}" is not saved`) && reason.test(line)).length, 1, `${name}: ${site.log.join('\n')}`);
  said('/', /start page is not on the PUBLIC list.*"\?"/); said('/list', /"code=".*PRIVATE_QUERY/); said('/plan', /private/); said('/team', /Vary: Cookie/); said('/home', /"jsessionid="/); said('/data.js', /no-store/);
  assert.equal(site.log.length, 6, 'nothing about the PRIVATE list and about pages that do not exist'); assert.ok(!site.log.some((line) => /DE77|5A3B|p=12/.test(line)));
});

test('limits: the newest pages stay, and a part of a film is never answered from a cache', async (t) => {
  const site = await world(t, { '/': { sw: { edit: (text) => swap(text, 'MAX_PAGES = 50', 'MAX_PAGES = 3') }, files: { 'assets/film.4f3a9c1b.js': { body: 'x'.repeat(100) } } } }); const page = await device(t).open(); await visit(page, site, '/'); await inCharge(page, '/');
  site.trouble = (request, response) => (/^\/page/.test(request.url) ? response.writeHead(200, { 'Content-Type': TYPES.html }).end('page') : Boolean(request.headers.range) && response.writeHead(206, { 'Content-Type': TYPES.js, 'Content-Range': 'bytes 0-1/100' }).end('xx'));
  for (const n of [1, 2, 3, 4, 5]) { await visit(page, site, `/page${n}`); await saved(page); }
  assert.deepEqual(paths(await saved(page)), ['/page3', '/page4', '/page5', '/offline.html']);
  await page.run(`import('/assets/film.4f3a9c1b.js').catch(() => 1).then(() => 1)`); await until(async () => paths(await saved(page)).includes('/assets/film.4f3a9c1b.js'), 'the whole file is saved');
  assert.deepEqual(await page.run(`fetch('/assets/film.4f3a9c1b.js', { headers: { Range: 'bytes=0-1' } }).then(async (r) => [r.status, await r.text()])`), [206, 'xx']);
});

test('forms: the answer to a form that was sent is never saved, and a saved page never answers a form', async (t) => {
  const site = await world(t, { '/': {} }); const page = await device(t).open();
  site.trouble = (request, response) => request.method === 'POST' && request.url === '/about' && response.writeHead(200, { 'Content-Type': TYPES.html }).end('<h1>Your order</h1>Hello Ana');
  const send = () => page.run(`(() => { const form = document.createElement('form'); form.method = 'post'; form.action = '/about'; document.body.append(form); setTimeout(() => form.submit()); return 1; })()`);
  await visit(page, site, '/'); await inCharge(page, '/'); await visit(page, site, '/about'); await send(); await until(async () => /Hello Ana/.test(await text(page)), 'the answer to the form');
  const all = await saved(page); assert.deepEqual(named(all, 'Ana'), []); assert.match(all.find(({ path }) => path === '/about').text, /<h1>About/, 'the page itself is still saved');
  await site.off(); await visit(page, site, '/about'); assert.match(await text(page), /About/); await send();
  await until(() => page.run("location.protocol === 'chrome-error:'"), 'the browser says that nothing was sent. The saved page would look as if it was');
});

// Nobody can see from outside whether a page behind a sign-in has a name in it. So it is never asked for with the sign-in.
for (const refuse of [401, 403, 302, 404]) test(`required page: it opens only after a sign-in (${refuse}) and has a name in it that no header tells. Nothing is installed`, async (t) => {
  const site = await world(t, { '/': {} }); const page = await device(t).open(); await signIn(page, site, 'Ana'); const asked = [];
  site.trouble = (request, response) => { if (request.url !== '/offline.html') return false; const ana = /who=Ana/.test(request.headers.cookie); asked.push(ana); return ana ? response.writeHead(200, { 'Content-Type': TYPES.html }).end('<p data-offline-fallback>Hello Ana, you are offline') : response.writeHead(refuse, refuse === 302 ? { Location: '/sign-in' } : { 'Content-Type': TYPES.html }).end(); };
  await visit(page, site, '/'); await until(async () => site.log.some((line) => /not installed.*"\/offline\.html"/.test(line)), 'the explanation'); await visit(page, site, '/', '/about');
  assert.ok(asked.length && !asked.includes(true), 'never with the cookie'); assert.deepEqual(await saved(page), []);
  assert.ok(site.log.some((line) => /without a sign-in/.test(line)), `it says what is needed: ${site.log.join('\n')}`);
});

test('required page: opened as a page by somebody who is signed in, the copy stays the one for everyone', async (t) => {
  const site = await world(t, { '/': {} }); const own = device(t); let page = await own.open(); await signIn(page, site, 'Ana');
  site.trouble = (request, response) => request.url === '/offline.html' && response.writeHead(200, { 'Content-Type': TYPES.html }).end(`<p data-offline-fallback>Hello ${/who=(\w+)/.exec(request.headers.cookie || '')?.[1] || 'guest'}, you are offline`);
  await visit(page, site, '/'); await inCharge(page, '/'); for (const address of ['/offline.html', '/offline.html?from=mail']) { await visit(page, site, address, '/about'); assert.deepEqual(named(await saved(page), 'Ana'), [], address); }
  await own.close(); await site.off(); page = await own.open(); await visit(page, site, '/offline.html'); assert.match(await text(page), /Hello guest/);
});

test('required page: the start page is the offline page, and somebody is signed in. The copy stays the one for everyone', async (t) => {
  const site = await world(t, { '/': { sw: { list: ['./'], edit: (text) => swap(text, "OFFLINE_URL = 'offline.html'", "OFFLINE_URL = './'") } } }); const own = device(t); let page = await own.open(); await signIn(page, site, 'Ana');
  site.trouble = (request, response) => request.url === '/' && response.writeHead(200, { 'Content-Type': TYPES.html }).end(`<p data-offline-fallback>Hello ${/who=(\w+)/.exec(request.headers.cookie || '')?.[1] || 'guest'}<script>navigator.serviceWorker.register('/sw.js')</script>`);
  await visit(page, site, '/'); await inCharge(page, '/'); await visit(page, site, '/', '/about'); assert.deepEqual(named(await saved(page), 'Ana'), []);
  const normal = site.trouble;
  site.trouble = (request, response) => request.url === '/' && !request.headers.cookie
    ? response.writeHead(200, { 'Content-Type': TYPES.json }).end('{"error":"bad refresh"}') : normal(request, response);
  await visit(page, site, '/');
  await until(async () => site.log.some((line) => /must be served as HTML/.test(line)), 'a bad refresh keeps the working fallback');
  await own.close(); await site.off(); page = await own.open(); await page.goto(`${site.url}/`); assert.match(await text(page), /Hello guest/);
});

test('required page: a copy with a name under its address and a "?" is deleted at the update, also with the same VERSION', async (t) => {
  const site = await world(t, { '/': {} }); const page = await device(t).open(); await visit(page, site, '/'); await inCharge(page, '/');
  await page.run("caches.keys().then((keys) => caches.open(keys.find((key) => key.includes('pages')) || '/ pages-1')).then((cache) => cache.put('/offline.html?from=mail', new Response('<p>Hello Ana</p>', { headers: { 'Content-Type': 'text/html' } }))).then(() => 1)");
  assert.equal(named(await saved(page), 'Ana').length, 1); site.apps['/'].sw = { edit: (text) => `${text}\n// The next release` }; await update(page, site); assert.deepEqual(named(await saved(page), 'Ana'), []);
});

test('required page: a sign-in form that answers 200 is no offline page', async (t) => {
  const site = await world(t, { '/': {} }); const page = await device(t).open();
  site.trouble = (request, response) => request.url === '/offline.html' && response.writeHead(200, { 'Content-Type': TYPES.html }).end('<h1>Sign in</h1><form><input name="email"><input type="password"></form>');
  await visit(page, site, '/'); await pause(1500); assert.deepEqual(await saved(page), []); assert.match(site.log.join(), /shows a sign-in in place of the offline page/);
});

for (const [name, input] of [
  ['adjacent attributes', '<input class="a"type="password">'],
  ['slash separator', '<input/type=password>'],
  ['unquoted apostrophe', "<input placeholder=Don't type=password>"],
]) test(`fallback password syntax: ${name} still needs a public fallback`, async (t) => {
  const site = await world(t, { '/': {} }); const page = await device(t).open();
  const body = `<main data-offline-fallback><form>${input}</form></main>`;
  site.trouble = (req, res) => req.url === '/offline.html' && res.writeHead(200, { 'Content-Type': TYPES.html }).end(body);
  await visit(page, site, '/');
  assert.equal(await page.run(`new DOMParser().parseFromString(${JSON.stringify(body)}, 'text/html').querySelector('input').type`), 'password');
  await until(async () => site.log.some((line) => /not installed.*sign-in/.test(line)) || (await look(page)).length, 'the installation ends');
  assert.match(site.log.join(), /not installed.*sign-in/);
  assert.deepEqual(await saved(page), []);
});

test('fallback password syntax: examples in comments, quoted attributes, text areas and scripts are inert', async (t) => {
  const site = await world(t, { '/': {} }); const page = await device(t).open();
  const body = `<!-- <input/type=password> --><style>/* <input type=password> */</style>
    <main title="a > b <input type=password>" DATA-OFFLINE-FALLBACK="yes">Retry
    <textarea><input type=password></textarea><script>const example = '<input type=password>'</script>
    <input type=text type=password></main>`;
  site.trouble = (req, res) => req.url === '/offline.html' && res.writeHead(200, { 'Content-Type': TYPES.html }).end(body);
  await visit(page, site, '/'); await inCharge(page, '/');
  assert.equal(await page.run(`new DOMParser().parseFromString(${JSON.stringify(body)}, 'text/html').querySelector('input').type`), 'text');
  assert.ok((await saved(page)).some((entry) => entry.path === '/offline.html' && entry.text === body));
  assert.doesNotMatch(site.log.join(), /sign-in|no data-offline-fallback mark/);
});

test('required page: a connection that breaks once is not taken for a sign-in', async (t) => {
  const site = await world(t, { '/': {} }); const page = await device(t).open(); let asked = 0;
  site.trouble = (request, response) => { if (request.url !== '/offline.html') return false; asked += 1; response.setHeader('Vary', 'Cookie'); if (asked === 1) response.destroy(); return asked === 1; };
  await visit(page, site, '/'); await inCharge(page, '/'); assert.deepEqual(site.log, []); assert.deepEqual(paths(await saved(page)), ['/offline.html']);
});

test('required page: behind a sign-in and with a name in it, it is not saved, whatever the server says', async (t) => {
  const site = await world(t, { '/': {} }); const page = await device(t).open(); await signIn(page, site, 'Ana');
  site.trouble = (request, response) => request.url === '/offline.html' && (/who=Ana/.test(request.headers.cookie) ? response.writeHead(200, { 'Content-Type': TYPES.html, Vary: 'Cookie' }).end('Hello Ana, you are offline') : response.writeHead(302, { Location: '/sign-in' }).end());
  await visit(page, site, '/'); await until(async () => site.log.some((line) => /not installed.*without a sign-in/.test(line)), 'the explanation'); assert.deepEqual(named(await saved(page), 'Ana'), []);
});

test('required page: a server that is busy for a moment is no reason to ask again with the sign-in', async (t) => {
  const site = await world(t, { '/': {} }); const page = await device(t).open(); await signIn(page, site, 'Ana'); let busy = true; const asked = [];
  // The menu of the offline page has a name for people who are signed in. No header says so. A guest gets it without.
  site.trouble = (request, response) => { if (request.url !== '/offline.html') return false; const ana = /who=Ana/.test(request.headers.cookie); asked.push(ana); return busy && !ana ? response.writeHead(503).end() : response.writeHead(200, { 'Content-Type': TYPES.html }).end(`<p data-offline-fallback>${ana ? 'Hello Ana' : 'Hello guest'}, you are offline`); };
  await visit(page, site, '/'); await until(async () => site.log.some((line) => /not installed.*does not load|not installed.*503/.test(line)), 'the reason'); assert.ok(asked.length && !asked.includes(true), 'never with the cookie'); assert.deepEqual(await saved(page), []);
  busy = false; await visit(page, site, '/'); await inCharge(page, '/'); const all = await saved(page); assert.deepEqual([paths(all), named(all, 'Ana')], [['/offline.html'], []]);
});

test('required page: a host that answers every address with the first page of the app is noticed', async (t) => {
  const site = await world(t, { '/': {} }); const page = await device(t).open();
  const unmarked = '<!-- <input type=password> data-offline-fallback --><script>const html = "<p data-offline-fallback>"</script><h1 title="data-offline-fallback" data-offline-fallback-copy>App</h1>';
  site.trouble = (request, response) => request.url === '/offline.html' && response.writeHead(200, { 'Content-Type': TYPES.html }).end(unmarked);
  await visit(page, site, '/'); await until(async () => site.log.some((line) => /"\/offline.html" has no data-offline-fallback mark/.test(line)), 'the warning');
});

for (const base of ['/', '/app/']) test(`required page in ${base}: an update without it does not install, and the version before stays`, async (t) => {
  const site = await world(t, { [base]: {} }); const own = device(t); let page = await own.open(); await signIn(page, site, 'Ana');
  await visit(page, site, base); await inCharge(page, base); await visit(page, site, `${base}about`);
  const before = await saved(page); assert.ok(paths(before).includes(`${base}offline.html`));
  let version = 1;
  for (const [offline, reason] of [
    ['gone', /not installed.*404/], ['marked', /not installed.*private/], ['moved', /not installed.*another address/], ['locked', /not installed.*without a sign-in/],
    ['empty', /not installed.*empty/], ['blank', /not installed.*empty/], ['json', /not installed.*HTML/],
    ['comment', /not installed.*sign-in/], ['marked-login', /not installed.*sign-in/],
  ]) {
    version += 1; site.log.length = 0; Object.assign(site.apps[base], { offline, sw: { version: String(version) } });
    await update(page, site, 'reject');
    await until(async () => site.log.some((line) => reason.test(line)), `${offline} is explained, not only: ${site.log.join('\n')}`);
    await until(() => page.run('navigator.serviceWorker.getRegistration().then((r) => !r.installing)'), 'the installation has ended');
    assert.deepEqual(await page.run('navigator.serviceWorker.getRegistration().then((r) => [Boolean(r.waiting), r.active.state])'), [false, 'activated'], offline);
    assert.deepEqual(await saved(page), before, 'the caches are as they were');
  }
  await own.close(); await site.off(); page = await own.open();
  await visit(page, site, `${base}about`); assert.match(await text(page), /About/); await visit(page, site, `${base}never-seen`); assert.equal(await page.run('document.title'), `Offline ${base}`);
});

test('neighbors: three apps on one domain never delete or read the caches of another', async (t) => {
  const bases = ['/', '/app/', '/shop/']; const site = await world(t, Object.fromEntries(bases.map((base) => [base, { files: FILES(), sw: { list: NEEDS } }]))); const page = await device(t).open();
  for (const base of bases) { await visit(page, site, base); await inCharge(page, base); await visit(page, site, base, `${base}about`); }
  const all = await saved(page); const of = (list, base) => list.filter(({ cache, path }) => (bases.find((one) => cache.startsWith(`${one} `)) || bases.filter((one) => path.startsWith(one)).at(-1)) === base);
  for (const base of bases) assert.ok(paths(of(all, base)).includes(`${base}about`), base);
  for (const base of ['/app/', '/']) {                                 // a new version of one of them
    site.apps[base].sw = { ...site.apps[base].sw, version: '2' }; await visit(page, site, `${base}about`); await inCharge(page, base); const before = await saved(page); await update(page, site); const now = await saved(page);
    for (const other of bases.filter((one) => one !== base)) { assert.deepEqual(of(now, other), of(before, other), `${base} changed something of ${other}`); assert.ok(of(now, other).length >= 5); }
  }
  await site.off();
  for (const base of bases) { await visit(page, site, `${base}never-seen`); assert.equal(await page.run('document.title'), `Offline ${base}`); }
  // Without its own offline page, an app shows the browser's error and not the page of its neighbor.
  await visit(page, site, '/app/never-seen'); await page.run(`(async () => { for (const name of await caches.keys()) await (await caches.open(name)).delete('/app/offline.html'); return 1; })()`);
  assert.match(String(await page.goto(`${site.url}/app/also-never-seen`)), /ERR_/);
});

for (const [base, other] of [['/', '/shop/'], ['/app/', '/shop/']]) test(`from 1.0.0 in ${base} with ${other} beside it: the name goes, the neighbor and old tabs keep their files`, async (t) => {
  const site = await world(t, { [base]: { home: 'bare', sw: { first: true, version: '7' }, files: { 'assets/part.4f3a9c1b.js': { body: 'window.part = "old";' } } }, [other]: { files: FILES(), sw: { first: true, version: '7', list: NEEDS } } });
  const own = device(t); let page = await own.open(); await signIn(page, site, 'Ana');
  const part = () => page.run(`new Promise((ok) => { const s = document.createElement('script'); s.src = '${base}assets/part.4f3a9c1b.js'; s.onload = () => ok(window.part); s.onerror = () => ok('failed'); document.head.append(s); })`);
  await visit(page, site, base); await inCharge(page, base); await visit(page, site, base, `${base}about`); assert.equal(await part(), 'old');
  await visit(page, site, other); await inCharge(page, other); await visit(page, site, other, `${other}about`);
  const before = await saved(page); assert.ok(named(before, 'Ana').includes(`${base} in "app-shell-7"`), 'the old worker did save the name'); assert.ok(paths(before).includes(`${other}about`));
  site.apps[base].sw = { version: '8' }; await visit(page, site, `${base}about`); await inCharge(page, base); await update(page, site);
  delete site.apps[base].files['assets/part.4f3a9c1b.js']; assert.equal(await part(), 'old', 'a tab from before the update still gets its file');
  const now = await saved(page); assert.deepEqual(named(now, 'Ana'), []);
  assert.deepEqual(now.filter(({ path }) => path.startsWith(other)), before.filter(({ path }) => path.startsWith(other)), 'the neighbor keeps every entry');
  assert.deepEqual(paths(now.filter(({ cache, path }) => cache.startsWith('app-') && !path.startsWith(other))), [], 'nothing of this app is left in the old caches');
  // The neighbor still has the first release, and an update of it deletes everything that begins with "app-".
  const ours = now.filter(({ cache }) => cache.startsWith(`${base} `)); assert.deepEqual(paths(ours), [`${base}assets/part.4f3a9c1b.js`, `${base}offline.html`]);
  site.apps[other].sw = { ...site.apps[other].sw, version: '9' }; await visit(page, site, `${other}about`); await inCharge(page, other); await update(page, site);
  assert.deepEqual((await saved(page)).filter(({ cache }) => cache.startsWith(`${base} `)), ours, 'this app keeps every entry too');
  await own.close(); await site.off(); page = await own.open();
  await visit(page, site, base); assert.equal(await page.run('document.title'), `Offline ${base}`); await visit(page, site, other); assert.deepEqual(await broken(page), []); await visit(page, site, `${other}never-seen`); assert.equal(await page.run('document.title'), `Offline ${other}`);
});

test('from 1.0.0 that was never there: an app that has nothing to do with us keeps its files, although their names begin with "app-"', async (t) => {
  const site = await world(t, { '/': {}, '/shop/': {} }); const page = await device(t).open(); await visit(page, site, '/offline');
  await page.run(`(async () => { for (const [name, path] of [['app-shell-v3', '/shop/'], ['app-shell-v3', '/shop/fallback.html'], ['app-assets', '/shop/app.js'], ['app-pages-v3', '/shop/plan'], ['app-shell-v3', '/favicon.ico'], ['app-shell-v3', '/shared.css']]) await (await caches.open(name)).put(path, new Response('theirs')); return 1; })()`);
  const theirs = await saved(page); assert.equal(theirs.length, 6); await visit(page, site, '/'); await inCharge(page, '/'); assert.deepEqual((await saved(page)).filter(({ cache }) => cache.startsWith('app-')), theirs);
});

test('from 1.0.0 with a help page about working offline on its list: the pages beside it go too', async (t) => {
  const page = (body) => ({ type: 'html', body, headers: {} }); const site = await world(t, { '/': { sw: { first: true, version: '7', list: ['/help/how-to-work-offline'] }, files: { 'help/how-to-work-offline': page('Help'), 'help/me': page('Hello Ana'), 'team/me': page('Hello Ana') } } }); const tab = await device(t).open();
  await visit(tab, site, '/'); await inCharge(tab, '/'); await visit(tab, site, '/help/me', '/team/me', '/about'); assert.equal(named(await saved(tab), 'Ana').length, 2);
  site.apps['/'].sw = { version: '8' }; await update(tab, site); assert.deepEqual(named(await saved(tab), 'Ana'), []);
});

test('from 1.0.0: what a person opened in a folder for files with a hash goes too, a script from there stays', async (t) => {
  const site = await world(t, { '/': { sw: { first: true, version: '7' }, files: { 'assets/42': { type: 'html', body: 'Hello Ana', headers: {} }, 'assets/part.4f3a9c1b.js': {} } } }); const page = await device(t).open(); await visit(page, site, '/'); await inCharge(page, '/'); await visit(page, site, '/assets/42', '/about'); await page.run(`import('/assets/part.4f3a9c1b.js').then(() => 1)`);
  assert.deepEqual(named(await saved(page), 'Ana'), ['/assets/42 in "app-pages-7"']); site.apps['/'].sw = { version: '8' }; await update(page, site); assert.deepEqual(paths(await saved(page)), ['/assets/part.4f3a9c1b.js', '/offline.html']);
});

test('from 1.0.0 in /app/ that had kept the offline page and the start page of the root folder: the names go', async (t) => {
  const site = await world(t, { '/app/': { home: 'bare' } }); const page = await device(t).open(); await visit(page, site, '/app/offline');
  await page.run(`(async () => { for (const [name, path] of [['app-shell-1', '/offline.html'], ['app-shell-1', '/'], ['app-pages-1', '/app/orders/5']]) await (await caches.open(name)).put(path, new Response('Hello Ana')); return 1; })()`);
  await visit(page, site, '/app/'); await inCharge(page, '/app/'); assert.deepEqual(named(await saved(page), 'Ana'), ['/ in "app-shell-1"', '/offline.html in "app-shell-1"'], 'what is outside the folder stays, see step 6 in SKILL.md');
});

// An app writes only './' for its start page. Everything else on the list says nothing about it.
for (const [base, list] of [['/', ['index.css']], ['/app/', ['/']], ['/app/', ['https://127.0.0.1:9/a.js']]]) test(`list in ${base}: "${list}" is not the start page`, async (t) => {
  const site = await world(t, { [base]: { home: 'bare', files: { 'index.css': { type: 'css' }, 'index.js': {}, 'index.html': { type: 'html', body: 'Hello Ana', headers: {} } }, sw: { list } } }); const page = await device(t).open();
  await signIn(page, site, 'Ana'); await visit(page, site, base); await inCharge(page, base); await visit(page, site, base, `${base}index.html`, base); await page.run(`import('${base}index.js').then(() => 1)`);
  assert.deepEqual(paths(await saved(page)), [`${base}index.js`, ...(base === '/' ? ['/index.css'] : []), `${base}offline.html`]);
});

test('folder: an app in /admin/ works, although "admin" is on the PRIVATE list', async (t) => {
  const site = await world(t, { '/admin/': {} }); const own = device(t); let page = await own.open();
  await visit(page, site, '/admin/'); await inCharge(page, '/admin/').catch(() => assert.fail(site.log.join('\n'))); await visit(page, site, '/admin/about', '/admin/account/me', '/admin/admin/users');
  assert.deepEqual(paths(await saved(page)), ['/admin/about', '/admin/offline.html']);
});

test('folder: a PRIVATE list that names the folder, as 1.0.0 needed it, still counts', async (t) => {
  const site = await world(t, { '/shop/': { files: { 'konto/ana': { type: 'html', body: 'Hello Ana' } }, sw: { alsoPrivate: 'shop\\/konto|' } } }); const page = await device(t).open();
  await visit(page, site, '/shop/'); await inCharge(page, '/shop/'); await visit(page, site, '/shop/konto/ana', '/shop/about'); assert.deepEqual(paths(await saved(page)), ['/shop/about', '/shop/offline.html']);
});

test('folder: a private address counts in every spelling of the folder too', async (t) => {
  const script = { body: "window.words = 'Hello Ana';" }; const site = await world(t, { '/shop/': { files: { 'account/me.js': script, 'open.js': script } } }); const page = await device(t).open(); await visit(page, site, '/shop/'); await inCharge(page, '/shop/'); await visit(page, site, '/shop/about');
  await page.run(`Promise.all(['/sh%6Fp/account/me.js', '/shop%2Faccount/me.js', '/shop/%61ccount/me.js', '/sh%6fp/open.js'].map((src) => new Promise((ok) => { const s = document.createElement('script'); s.onload = s.onerror = ok; s.src = src; document.head.append(s); }))).then(() => 1)`);
  assert.deepEqual(paths(await saved(page)), ['/sh%6fp/open.js', '/shop/about', '/shop/offline.html']);
});

test('required page: the start page itself, when it is on the list', async (t) => {
  const site = await world(t, { '/': { files: FILES(), sw: { list: NEEDS, edit: (text) => swap(text, "OFFLINE_URL = 'offline.html'", "OFFLINE_URL = './'") } } }); const own = device(t); let page = await own.open();
  await visit(page, site, '/'); await inCharge(page, '/').catch(() => assert.fail(site.log.join('\n'))); await own.close(); await site.off(); page = await own.open(); await visit(page, site, '/never-seen'); assert.deepEqual(await broken(page), []);
});

test('from 1.0.0 on a full device: the name goes anyway, your own caches and an app further down stay', async (t) => {
  const localized = '<main data-offline-fallback>Try again when connected.</main>';
  const site = await world(t, { '/': { home: 'bare', sw: { first: true, version: '7', list: ['/en/offline.html'] }, files: { 'assets/part.4f3a9c1b.js': {}, 'en/offline.html': { type: 'html', body: localized }, 'en/me': { type: 'html', body: 'Hello Ana' } } } }); const page = await device(t).open(); await signIn(page, site, 'Ana');
  // The cache for files is there first, so a file that finds no room must not stop the work on the pages.
  await visit(page, site, '/offline'); await page.run(`navigator.serviceWorker.register('/sw.js').then(() => 1)`); await inCharge(page, '/'); await page.run(`import('/assets/part.4f3a9c1b.js').then(() => caches.open('app-articles')).then((cache) => cache.add('/about')).then(() => 1)`);
  await visit(page, site, '/', '/en/me', '/about'); assert.equal(named(await saved(page), 'Ana').length, 3);
  // The next version of an app in /shop/ is waiting there. The one in charge still needs its old entries.
  await page.run(`caches.open('/shop/ shell-2').then(() => caches.open('app-pages-7')).then((cache) => cache.put('/shop/plan', new Response('plan'))).then(() => 1)`);
  // Its own offline page in a deeper folder is on the new list, as SKILL.md says. Otherwise /en/ would count as another app.
  site.apps['/'].sw = { version: '8', list: ['en/offline.html'] }; await update(page, site, 'stage');
  await page.call('Storage.overrideQuotaForOrigin', { origin: site.url, quotaSize: 1 }); await update(page, site, 'resume');
  assert.equal((await saved(page)).find((entry) => entry.path === '/en/offline.html')?.text, localized);
  assert.deepEqual((await saved(page)).map(({ cache, path }) => `${path} in "${cache}"`), ['/en/offline.html in "/ shell-8"', '/offline.html in "/ shell-8"', '/about in "app-articles"', '/shop/plan in "app-pages-7"']);
});

for (const base of ['/', '/app/']) for (const [missing, how] of [[null], ['app.js', 'gone'], ['style.css', 'gone'], ...(base === '/' ? [['app.js', 'not listed'], ['style.css', 'not listed']] : [])]) test(`first start without a connection in ${base}: ${missing ? `${missing} is ${how}, and that is noticed` : 'the button and the colors work'}`, async (t) => {
  const files = FILES(); const site = await world(t, { [base]: { files, sw: { list: NEEDS.filter((path) => how !== 'not listed' || path !== missing) } } }); const own = device(t); let page = await own.open();
  if (how === 'gone') delete files[missing];
  await visit(page, site, base); await inCharge(page, base);            // one visit, and no second one with a connection
  assert.deepEqual((await saved(page)).filter(({ cache }) => /assets/.test(cache)), [], 'nothing was saved by using the app');
  if (how === 'gone') await until(async () => site.log.some((line) => line.includes(`"${base}${missing}"`) && /404/.test(line)), 'the worker says what is missing');
  await page.call('Network.clearBrowserCache'); await own.close(); await site.off(); const hits = site.hits.length;
  page = await own.open(); await visit(page, site, base);
  assert.equal(await page.run('document.querySelector("h1").textContent'), 'Home', 'the heading is there in every case');
  assert.deepEqual(await broken(page), missing ? [missing === 'app.js' ? 'script' : 'style'] : []);
  if (!missing) assert.equal(await page.run(`document.fonts.load('16px own').catch(() => {}).then(() => performance.getEntriesByName(new URL('own.woff2', location.href).href)[0]?.responseStatus)`), 200, 'the font comes from the cache');
  assert.equal(await page.run(`import('${base}assets/part.4f3a9c1b.js').then((part) => part.default, () => 'missing')`), 'part', 'a file with a hash too');
  assert.equal(site.hits.length, hits, 'the server heard nothing');
});

for (const base of ['/', '/app/']) test(`update in ${base}: the file of this version wins over an old copy, and later changes still arrive`, async (t) => {
  const site = await world(t, { [base]: { files: FILES() } }); const own = device(t); let page = await own.open(); const { files } = site.apps[base];
  await visit(page, site, base); await inCharge(page, base); await visit(page, site, base, base);
  assert.ok((await saved(page)).some(({ path, text: body }) => path === `${base}app.js` && body.includes('Added')), 'version 1 saved the file while it was used');
  files['app.js'].body = APP('Two'); site.apps[base].sw = { version: '2', list: NEEDS }; await update(page, site);
  assert.deepEqual((await saved(page)).filter(({ path, cache }) => path === `${base}app.js` && !/shell/.test(cache)), [], 'the old copy is gone, so it cannot come back in version 3');
  assert.deepEqual((await page.run('caches.keys()')).filter((name) => name.endsWith('-1')), [], 'the caches of version 1 are gone');
  // The worker of version 1 may still finish a request after that, and save an old file again.
  await page.run(`caches.open('${base} assets').then((cache) => cache.put('${base}app.js', new Response(${JSON.stringify(APP('Late'))}, { headers: { 'Content-Type': 'text/javascript' } }))).then(() => 1)`);
  await own.close(); await site.off(); page = await own.open(); await visit(page, site, base); assert.deepEqual(await broken(page, 'Two'), []);
  await site.again(); files['app.js'].body = APP('Three'); await visit(page, site, base); await until(async () => (await look(page)).some(({ text: body }) => body.includes('Three')), 'the new file is fetched in the background');
  await visit(page, site, base); assert.deepEqual(await broken(page, 'Three'), [], 'at most one visit old');
  await site.off(); await visit(page, site, base); assert.deepEqual(await broken(page, 'Three'), []);
});

test('public update: a new start page must be HTML even without a prior cache', async (t) => {
  const site = await world(t, { '/': { sw: { list: ['./?source=example'] } } }); const page = await device(t).open();
  site.trouble = (req, res) => req.url === '/?source=example' && res.writeHead(200, { 'Content-Type': TYPES.json }).end('{}');
  await visit(page, site, '/about');
  await until(async () => site.log.some((line) => /not installed.*HTML/.test(line)), 'the wrong document type is explained');
  assert.doesNotMatch(site.log.join(), /source=example/);
  assert.deepEqual(await saved(page), []);
});

for (const base of ['/', '/app/']) test(`public update in ${base}: validate every document before any cache write`, async (t) => {
  const list = ['./', 'about', 'index.json', 'guide.txt', 'status'];
  const site = await world(t, { [base]: { sw: { list } } }); const own = device(t); let page = await own.open();
  let fault; let release = 1;
  site.trouble = (req, res) => {
    const path = req.url.slice(base.length);
    const send = (type, body) => res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' }).end(body);
    if (path === fault?.path) return send(fault.type, fault.body);
    if (['', 'about', 'promoted'].includes(path)) return send(TYPES.html, html(base, path || 'Start', `<p>Timetable ${release}</p>`));
    if (path === 'index.json' || path === 'status') return send(TYPES.json, JSON.stringify({ release }));
    if (path === 'guide.txt') return send('text/plain', `Guide ${release}`);
    return false;
  };
  await visit(page, site, base); await inCharge(page, base); await visit(page, site, base + 'promoted');
  // The same address can be HTML for another app. It cannot change the type of this app's data feed.
  await page.run(`caches.open('/neighbor/ shell-1').then((box) => box.put('${base}status', new Response('<p>Other app</p>', { headers: { 'Content-Type': 'text/html' } }))).then(() => 1)`);
  const before = await saved(page);
  assert.ok(before.some((entry) => entry.path === base + 'promoted' && entry.cache === base + ' pages-1'));
  release = 2;
  let version = 1;
  for (const [path, type, body, reason] of [
    ['', TYPES.html, '', /empty/], ['about', TYPES.html, '\uFEFF \t\n', /empty/],
    ['', TYPES.json, '{}', /HTML/], ['about', TYPES.json, '{"error":true}', /HTML/],
    ['promoted', 'text/plain', 'busy', /HTML/],
  ]) {
    site.log.length = 0; fault = { path, type, body };
    // Keep the same VERSION once. Partial writes would corrupt the active release immediately.
    const same = path === 'about' && type === TYPES.html;
    site.apps[base].sw = { list: [...list, 'promoted'], version: same ? '1' : String(++version) };
    await update(page, site, 'reject');
    await until(async () => site.log.some((line) => /not installed/.test(line)) || await page.run('navigator.serviceWorker.getRegistration().then((r) => Boolean(r.waiting))'), 'the update is decided');
    assert.ok(site.log.some((line) => line.includes('"' + base + path + '"') && reason.test(line)), site.log.join() || 'bad update reached waiting');
    await until(() => page.run('navigator.serviceWorker.getRegistration().then((r) => !r.installing)'), 'the attempt ended');
    assert.deepEqual(await page.run('navigator.serviceWorker.getRegistration().then((r) => [Boolean(r.waiting), r.active.state])'), [false, 'activated']);
    assert.deepEqual(await saved(page), before);
  }
  const restart = async (expected) => {
    await page.call('Network.clearBrowserCache'); await own.close(); await site.off(); page = await own.open();
    for (const path of ['', 'about', 'promoted']) {
      await visit(page, site, base + path); assert.ok((await text(page)).includes('Timetable ' + expected), path);
    }
    for (const file of ['index.json', 'status', 'guide.txt']) {
      assert.equal(await page.run(`fetch('${base}${file}').then((r) => r.text())`), file === 'guide.txt' ? 'Guide ' + expected : JSON.stringify({ release: expected }));
    }
  };
  await restart(1);
  fault = null; site.apps[base].sw = { list: [...list, 'promoted'], version: String(++version) };
  await site.again(); await update(page, site); await restart(2);
});

test('public refresh: a background fetch cannot turn a saved HTML page into a blank or JSON file', async (t) => {
  const site = await world(t, { '/': { sw: { list: ['about'] } } }); const page = await device(t).open();
  await visit(page, site, '/'); await inCharge(page, '/');
  const before = await saved(page);
  for (const [type, body] of [[TYPES.html, '  '], [TYPES.json, '{"error":true}']]) {
    site.trouble = (req, res) => req.url === '/about' && res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' }).end(body);
    site.log.length = 0;
    assert.equal(await page.run("fetch('/about').then((r) => r.text())"), body);
    await until(async () => site.log.some((line) => /about.*not saved/.test(line)) || (await look(page)).some((entry) => entry.text === body), 'refresh completed');
    assert.deepEqual(await saved(page), before);
  }
});

// Data, web workers, sound and Wasm. The page asks for them itself, so they are not a page, a script, a style, a font or a picture.
for (const base of ['/', '/app/']) test(`list in ${base}: data and other files come from the server, and from the saved copy without a connection`, async (t) => {
  const site = await world(t, { [base]: { sw: { list: ['menu.json', 'calc.js', 'level.wasm', 'jump.mp3', 'part.html', 'account/me.json', 'closed.json'] } } }); const own = device(t); let page = await own.open(); let release = 1;
  site.trouble = (request, response) => {
    const name = request.url.slice(base.length); const who = /who=(\w+)/.exec(request.headers.cookie || '')?.[1] || 'guest'; const words = `${who} ${release}`;
    if (!/^(menu|other|account\/me|closed)\.json$|^calc\.js$|^level\.wasm$|^jump\.mp3$|^part\.html$/.test(name)) return false;
    return response.writeHead(200, { 'Content-Type': TYPES[name.split('.').pop()], 'Cache-Control': name === 'closed.json' ? 'private' : 'max-age=600' }).end(name === 'calc.js' ? `postMessage('${words}');` : name.endsWith('.json') ? JSON.stringify(words) : words);
  };
  const load = () => page.run(`(async () => { const all = {}; for (const name of ['menu.json', 'level.wasm', 'jump.mp3', 'part.html', 'account/me.json', 'closed.json', 'other.json']) all[name] = await fetch('${base}' + name).then((r) => r.text(), () => 'fails');
    all['calc.js'] = await new Promise((ok) => { const w = new Worker('${base}calc.js'); w.onmessage = ({ data }) => { w.terminate(); ok(data); }; w.onerror = () => ok('fails'); });
    all.module = await import('${base}menu.json', { with: { type: 'json' } }).then((m) => m.default, () => 'fails'); return all; })()`);
  await signIn(page, site, 'Ana'); await visit(page, site, base); await inCharge(page, base); await visit(page, site, `${base}about`); await load(); await saved(page); await visit(page, site, `${base}offline`); release = 2;      // the browser may keep release 1 for ten minutes
  const online = await load(); for (const [name, words] of Object.entries(online)) if (!/account|closed|other/.test(name)) assert.ok(words.includes('Ana 2'), `${name} online: ${words}`);
  await until(async () => (await look(page)).filter(({ text: body }) => /guest 2/.test(body)).length === 5, 'the copies are refreshed'); assert.deepEqual(named(await saved(page), 'Ana'), [], 'without the sign-in, so no name gets in');
  assert.deepEqual(paths(await saved(page)).filter((path) => /account|closed|other/.test(path)), []);
  await page.call('Network.clearBrowserCache'); await own.close(); await site.off(); page = await own.open(); await visit(page, site, `${base}about`);
  assert.deepEqual(await load(), { 'menu.json': '"guest 2"', 'level.wasm': 'guest 2', 'jump.mp3': 'guest 2', 'part.html': 'guest 2', 'account/me.json': 'fails', 'closed.json': 'fails', 'other.json': 'fails', 'calc.js': 'guest 2', module: 'guest 2' });
  assert.equal(await page.run(`fetch('${base}jump.mp3', { headers: { Range: 'bytes=0-1' } }).then(() => 'loads', () => 'fails')`), 'fails', 'a part of a file, as an audio element asks for it, needs the server');
});

// Some servers use one ETag or date for everyone. Then "not changed" brings back what the browser had kept for Ana, also when the worker asks without cookies.
for (const [header, asks, one, two] of [['ETag', 'if-none-match', '"1"', '"2"'], ['Last-Modified', 'if-modified-since', 'Wed, 01 Jan 2025 00:00:00 GMT', 'Thu, 01 Jan 2026 00:00:00 GMT']]) test(`list: a server with one ${header} for everyone does not bring the name of Ana into a copy`, async (t) => {
  const site = await world(t, { '/': { sw: { list: ['prices.json', 'greet.js'] } } }); const own = device(t); let page = await own.open(); let mark = one; const answers = [];
  site.trouble = (request, response) => {
    if (!/^\/(prices\.json|greet\.js)$/.test(request.url)) return false;
    const who = /who=(\w+)/.exec(request.headers.cookie || '')?.[1] || 'guest'; const same = request.headers[asks] === mark; answers.push(`${request.url} ${who} ${same ? 304 : 200}`);
    const words = JSON.stringify(`${who} ${mark === one ? 1 : 2}`); return response.writeHead(same ? 304 : 200, { 'Cache-Control': 'no-cache', [header]: mark, 'Content-Type': request.url.endsWith('js') ? TYPES.js : TYPES.json }).end(same ? '' : request.url.endsWith('js') ? `window.words = ${words};` : words);
  };
  const load = () => page.run("(async () => { const json = await fetch('/prices.json').then((r) => r.json(), () => 'fails'); window.words = ''; await new Promise((ok) => { const s = document.createElement('script'); s.src = '/greet.js'; s.onload = s.onerror = ok; document.head.append(s); }); return [json, window.words]; })()");
  await signIn(page, site, 'Ana'); await visit(page, site, '/offline'); assert.deepEqual(await load(), ['Ana 1', 'Ana 1'], 'before there is a worker');
  await page.run("navigator.serviceWorker.register('/sw.js').then(() => 1)"); await inCharge(page, '/'); await visit(page, site, '/offline'); await load(); assert.deepEqual(named(await saved(page), 'Ana'), []);
  answers.length = 0; await load(); await saved(page); if (header === 'ETag') assert.deepEqual(answers.filter((line) => /guest/.test(line)).sort(), ['/greet.js guest 304', '/prices.json guest 304'], 'what has not changed is not loaded again');
  await signIn(page, site, 'Ben'); mark = two; await load(); await saved(page); await load(); const all = await saved(page); assert.deepEqual([named(all, 'Ana'), named(all, 'Ben'), named(all, 'guest 2').length], [[], [], 2]);
  await page.call('Network.clearBrowserCache'); await own.close(); await site.off(); page = await own.open(); await visit(page, site, '/offline'); assert.deepEqual(await load(), ['guest 2', 'guest 2']);
});

test('list: how often the server is asked, and a copy of the list stays when the address opens only after a sign-in', async (t) => {
  const site = await world(t, { '/': { sw: { list: ['menu.json', 'level.wasm', 'mine.json'] } } }); const own = device(t); let page = await own.open(); let closed = false;
  site.trouble = (request, response) => {
    const type = TYPES[/^\/(menu\.json|level\.wasm|mine\.json)$/.exec(request.url)?.[1].split('.').pop()]; if (!type) return false;
    const locked = !/who=/.test(request.headers.cookie) && (request.url === '/mine.json' || closed);
    return response.writeHead(locked ? 401 : 200, { 'Content-Type': type, 'Cache-Control': /wasm/.test(request.url) ? 'public, max-age=31536000, immutable' : 'no-cache' }).end(locked ? 'Please sign in' : '"words"');
  };
  const load = (name) => page.run(`fetch('/${name}').then((r) => r.text(), () => 'fails')`); const count = async (name) => { site.hits.length = 0; await load(name); await saved(page); return site.hits.filter((hit) => hit.includes(name)).length; };
  await visit(page, site, '/'); await inCharge(page, '/'); await signIn(page, site, 'Ana'); await load('level.wasm');
  assert.deepEqual([await count('level.wasm'), await count('mine.json'), await count('menu.json')], [0, 1, 2], 'a file for a year not at all, one without a copy once, and data once more for its copy');
  closed = true; await load('menu.json'); assert.ok(paths(await saved(page)).includes('/menu.json')); await page.call('Network.clearBrowserCache'); await own.close(); await site.off(); page = await own.open(); await visit(page, site, '/offline');
  assert.deepEqual([await load('menu.json'), await load('level.wasm'), await load('mine.json')], ['"words"', '"words"', 'fails']);
});

// A shop says "Thanks for your order" once. When the worker throws that answer away and asks again, nobody reads it.
for (const sendDate of [true, false]) test(`list: a visit to the start page asks the server once, ${sendDate ? 'with' : 'without'} a Date from the server`, async (t) => {
  const site = await world(t, { '/': { sw: { list: ['./'] } } }); const page = await device(t).open(); let news = '';
  site.trouble = (request, response) => { if (request.url !== '/') return false; response.sendDate = sendDate; const body = `<h1>${news || 'Home'}</h1><script>navigator.serviceWorker.register('/sw.js')</script>`; news = ''; return response.writeHead(200, { 'Content-Type': TYPES.html, 'Cache-Control': 'no-cache' }).end(body); };
  await visit(page, site, '/'); await inCharge(page, '/'); await visit(page, site, '/about'); await pause(1100); site.hits.length = 0; news = 'Thanks for your order';
  await visit(page, site, '/'); assert.equal(await text(page), 'Thanks for your order'); await saved(page); assert.equal(site.hits.filter((hit) => hit === 'GET /').length, 1);
});

// Hold the bytes of the old script across publication. No timing guess about Chrome's automatic check.
test('a pending check of the old script cannot absorb the release check', async (t) => {
  const site = await world(t, { '/': { sw: { version: '1' } } }); const page = await device(t).open();
  await visit(page, site, '/about'); await inCharge(page, '/');
  let release; let held = false; let fresh = 0;
  site.trouble = (request, response) => {
    if (request.url === '/release') { release(); response.writeHead(204).end(); return true; }
    if (request.url !== '/sw.js') return false;
    if (held) { fresh += 1; return false; }
    held = true;
    const old = worker('/', site.apps['/'].sw);
    release = () => response.writeHead(200, { 'Content-Type': TYPES.js, 'Cache-Control': 'no-cache' }).end(old);
    return true;
  };
  await page.run('window.first = navigator.serviceWorker.getRegistration().then(r => r.update()); 1');
  await until(async () => held, 'the previous check reached the server');
  site.apps['/'].sw = { version: '2' };
  // Release the old response only once the next job has been submitted to the browser.
  await page.run(`(() => {
    let sent = false; window.jobs = [];
    for (const [object, key] of [[navigator.serviceWorker, 'register'], [ServiceWorkerRegistration.prototype, 'update']]) {
      const original = object[key];
      object[key] = function (...args) {
        window.jobs.push(key);
        const result = original.apply(this, args);
        if (!sent) { sent = true; fetch('/release'); }
        return result;
      };
    }
    return 1;
  })()`);
  await update(page, site);
  assert.deepEqual(await page.run('window.first.then(() => window.jobs)'), ['register', 'update']);
  assert.ok(fresh > 0, 'the server delivered the new script');
  assert.deepEqual(await page.run('caches.keys().then(names => names.filter(n => n.includes("shell-")))'), ['/ shell-2']);
});

test('a rejected update keeps the browser error, even when an install failure was expected', async (t) => {
  const site = await world(t, { '/': {} }); const page = await device(t).open();
  await visit(page, site, '/about'); await inCharge(page, '/');
  await page.run(`ServiceWorkerRegistration.prototype.update = () => Promise.reject(new DOMException('fixture rejected', 'InvalidStateError')); 1`);
  for (const mode of ['activate', 'reject']) {
    await assert.rejects(update(page, site, mode), /update.*InvalidStateError: fixture rejected/);
  }
});

test('a failed state read and a missing registration keep their own reasons', async () => {
  const error = new Error('context disappeared');
  const page = { run: async () => { throw error; } };
  await assert.rejects(update(page, { log: [], hits: [], scripts: [] }), (e) => e.cause === error && /context disappeared/.test(e.message));
  const result = await observeUpdate({ getRegistration: async () => undefined }, 'activate');
  assert.match(result.error, /no active registration/);
});

test('diagnostics preserve the first failure even if the registration becomes unreadable', async () => {
  const r = Object.assign(new EventTarget(), { scope: 'https://example.com/', active: { state: 'activated' }, update() {
    Object.defineProperty(this, 'waiting', { get() { throw new Error('later snapshot failed'); } });
    throw new Error('original reason');
  } });
  const result = await observeUpdate({ getRegistration: async () => r, register: async () => r }, 'activate');
  assert.match(result.error, /update Error: original reason/);
  assert.match(result.state, /snapshot unavailable/);
  assert.equal(getEventListeners(r, 'updatefound').length, 0);
});

test('unchanged scripts and failed activations cannot count as a successful update', async () => {
  const r = Object.assign(new EventTarget(), { scope: 'https://example.com/', active: { state: 'activated' }, update: async () => {} });
  const container = { getRegistration: async () => r, register: async () => r };
  for (const mode of ['activate', 'reject']) {
    const result = await observeUpdate(container, mode);
    assert.match(result.error, /no new worker/);
    assert.equal(getEventListeners(r, 'updatefound').length, 0);
  }
  const replacement = Object.assign(new EventTarget(), { state: 'installed', postMessage() {
    r.waiting = null; this.state = 'redundant'; this.dispatchEvent(new Event('statechange'));
  } });
  r.update = async () => { r.waiting = replacement; };
  const result = await observeUpdate(container, 'activate');
  assert.match(result.error, /activation failed/);
  assert.ok(result.trace.includes('candidate redundant'));
  assert.equal(getEventListeners(replacement, 'statechange').length, 0);
  assert.equal(getEventListeners(r, 'updatefound').length, 0);
});

test('a rejected installation reports the lifecycle, the script and the worker explanation', async (t) => {
  const site = await world(t, { '/': {} }); const page = await device(t).open();
  await visit(page, site, '/about'); await inCharge(page, '/');
  Object.assign(site.apps['/'], { offline: 'blank', sw: { version: '2' } });
  await assert.rejects(update(page, site), (error) => {
    for (const detail of [/redundant/, /not installed.*empty/, /sw\.js/, /activated/]) assert.match(error.message, detail);
    return true;
  });
  assert.deepEqual(await page.run('navigator.serviceWorker.getRegistration().then(r => [!!r.waiting, r.active.state])'), [false, 'activated']);
});

for (const how of ['the server answers with 503', 'the server answers with 429', 'there is no connection']) test(`update with a start page that the browser may keep: when ${how} right after it, the page of the new release opens`, async (t) => {
  const site = await world(t, { '/': { sw: { list: ['./'] } } }); const page = await device(t).open(); let release = 'One'; let status = 200;
  site.trouble = (request, response) => request.url === '/' && response.writeHead(status, { 'Content-Type': TYPES.html, 'Cache-Control': 'max-age=600' }).end(status === 200 ? `<h1>${release}</h1><script>navigator.serviceWorker.register('/sw.js')</script>` : 'Error');
  await visit(page, site, '/'); await inCharge(page, '/'); await visit(page, site, '/about', '/', '/about'); await saved(page);
  await pause(1100);                                         // a Date header has whole seconds, and the worker compares them
  release = 'Two'; site.apps['/'].sw.edit = (words) => `${words}\n// release 2, and VERSION was forgotten`; await update(page, site);
  if (how === 'there is no connection') { await page.call('Network.clearBrowserCache'); await site.off(); await visit(page, site, '/'); assert.equal(await text(page), 'Two'); return; }
  status = Number(how.slice(-3)); await visit(page, site, '/'); assert.equal(await text(page), 'Two');
});

// The browser may hand out the page of the release before, for as long as the server had allowed it. Offline the complete new release has to open.
for (const [how, sendDate, version] of [['', true, '2'], [', from a server that sends no Date', false, '2'], [', with a forgotten VERSION', true, '1']]) test(`update with a start page that the browser may keep${how}: the old one does not hide the new one offline`, async (t) => {
  const site = await world(t, { '/': { sw: { list: ['./', 'app.js'] } } }); const own = device(t); let page = await own.open(); let release = 'One';
  site.trouble = (request, response) => {
    if (!/^\/(app\.js)?$/.test(request.url)) return false;
    response.sendDate = sendDate; const js = request.url !== '/';
    return response.writeHead(200, { 'Content-Type': js ? TYPES.js : TYPES.html, 'Cache-Control': 'max-age=600' }).end(js ? APP(release).replace('#buy', `#buy${release}`) : `<h1 style="color:rgb(1, 2, 3)">${release}</h1><button id="buy${release}">Buy</button><p id="result"></p><script src="app.js"></script><script>document.querySelector('button').onclick = null; navigator.serviceWorker.register('/sw.js')</script>`);
  };
  const press = () => page.run("(() => { document.querySelector('button').click(); return document.querySelector('h1').textContent + ' ' + document.querySelector('#result').textContent; })()");
  await visit(page, site, '/'); await inCharge(page, '/'); await visit(page, site, '/about', '/', '/about'); await saved(page);
  await pause(1100);                                         // see above
  release = 'Two'; site.apps['/'].sw = { version, list: ['./', 'app.js'], edit: (text) => `${text}\n// release 2` }; await update(page, site);
  await own.close(); page = await own.open(); await visit(page, site, '/'); assert.equal(await press(), 'Two Two', 'with a connection'); await saved(page);
  await own.close(); await site.off(); page = await own.open(); await visit(page, site, '/'); assert.equal(await press(), 'Two Two');
  await site.again(); await pause(1100); release = 'Three'; await page.call('Network.clearBrowserCache'); await visit(page, site, '/', '/about', '/'); await saved(page); await own.close(); await site.off(); page = await own.open(); await visit(page, site, '/'); assert.equal(await press(), 'Three Three', 'a page that is newer than the release still counts');
});

// Many servers let the browser keep files for an hour or a day. That copy must not come back over the file of the new version.
for (const list of [NEEDS, []]) test(`update with files that the browser may keep, ${list.length ? 'on the list' : 'not on the list'}: the old ones do not come back`, async (t) => {
  const keep = { 'Cache-Control': 'max-age=3600' }; const site = await world(t, { '/': { files: FILES(), sw: { list } } }); const own = device(t); let page = await own.open(); const { files } = site.apps['/'];
  for (const name of ['app.js', 'style.css']) files[name].headers = keep;
  await visit(page, site, '/'); await inCharge(page, '/'); await visit(page, site, '/'); assert.deepEqual(await broken(page), []);
  files['app.js'].body = APP('Two'); site.apps['/'].sw = { version: '2', list }; await update(page, site);
  await visit(page, site, '/'); assert.deepEqual(await broken(page, 'Two'), [], 'the first visit after the update');
  await until(async () => (await saved(page)).some(({ path, text: body }) => path === '/app.js' && body.includes('Two')), 'the new file is saved');
  await visit(page, site, '/'); assert.deepEqual(await broken(page, 'Two'), [], 'the second visit after the update');
  assert.deepEqual((await saved(page)).filter(({ path, text: body }) => path === '/app.js' && body.includes('Added')), [], 'no old copy is left');
  await own.close(); page = await own.open(); await visit(page, site, '/'); assert.deepEqual(await broken(page, 'Two'), [], 'after a restart of the browser');
  if (!list.length) return;                                 // without './' on the list the start page does not open offline
  await own.close(); await site.off(); page = await own.open(); await visit(page, site, '/'); assert.deepEqual(await broken(page, 'Two'), [], 'without a connection');
});

// "gone" above is an answer of the server. Here the file does not arrive: the connection breaks, it breaks in the middle of the file, or the server is busy.
for (const how of ['no answer', 'half a file', 'status 503', 'status 429']) test(`update with a bad connection (${how}): the version before stays complete, and the next try works`, async (t) => {
  const site = await world(t, { '/': { files: FILES(), sw: { list: NEEDS } } }); const own = device(t); let page = await own.open(); const { files } = site.apps['/'];
  await visit(page, site, '/'); await inCharge(page, '/'); await visit(page, site, '/', '/');
  site.trouble = (request, response) => {
    if (!/app\.js/.test(request.url)) return false;
    if (/status/.test(how)) response.writeHead(Number(how.slice(7))).end(); else if (how === 'no answer') request.socket.destroy();
    else { response.writeHead(200, { 'Content-Type': TYPES.js, 'Content-Length': 1000 }).write('half of it'); setTimeout(() => request.socket.destroy(), 50); }
    return true;
  };
  files['app.js'].body = APP('Two'); site.apps['/'].sw = { version: '2', list: NEEDS }; await update(page, site, 'reject'); assert.equal(await page.run('navigator.serviceWorker.getRegistration().then(r => !!r.waiting)'), false, 'a version with a hole is not installed');
  await until(async () => site.log.some((line) => /not installed.*"\/app\.js"/.test(line)), 'the console says which file');
  await own.close(); await site.off(); page = await own.open(); await visit(page, site, '/'); assert.deepEqual(await broken(page), []);
  site.trouble = () => false; await site.again(); await visit(page, site, '/about'); await update(page, site);
  await own.close(); await site.off(); page = await own.open(); await visit(page, site, '/'); assert.deepEqual(await broken(page, 'Two'), []);
});

test('update with a forgotten VERSION and half a file: the saved files stay as they were, all of one release', async (t) => {
  const site = await world(t, { '/': { files: FILES(), sw: { list: NEEDS } } }); const page = await device(t).open(); await visit(page, site, '/'); await inCharge(page, '/'); const before = await saved(page);
  site.apps['/'].files['style.css'].body += ' h1 { color: rgb(2, 0, 0); }'; site.apps['/'].sw.edit = (text) => `${text}\n// release 2`;
  site.trouble = (request, response) => { if (request.url !== '/app.js') return false; response.writeHead(200, { 'Content-Type': TYPES.js, 'Content-Length': 500 }); response.write('document.'); setTimeout(() => response.destroy(), 300); return true; };
  await update(page, site, 'reject'); await until(async () => site.log.some((line) => /not installed: "\/app.js".*did not load completely/.test(line)), 'the reason');
  assert.deepEqual(await saved(page), before);
});

test('a page that arrives in place of a picture or a data file is never kept, so the real file comes later', async (t) => {
  const site = await world(t, { '/': {} }); const page = await device(t).open(); await visit(page, site, '/'); await inCharge(page, '/'); let there = false;
  site.trouble = (request, response) => /^\/assets\//.test(request.url) && response.writeHead(200, { 'Content-Type': there ? 'application/json' : TYPES.html }).end(there ? '{"real":1}' : '<h1>App</h1>');
  const load = () => page.run(`Promise.all(['png', 'json'].map((end) => fetch('/assets/logo.4f3a9c1b.' + end).then((r) => r.text())))`);
  assert.match((await load())[0], /App/); await saved(page); there = true; assert.deepEqual(await load(), ['{"real":1}', '{"real":1}']);
});

test('a page whose address ends like a file, such as /docs/next.js, opens offline like every other page', async (t) => {
  const names = ['docs/next.js', 'wiki/File:Cat.jpg', 'files/report.pdf']; const site = await world(t, { '/': { files: Object.fromEntries(names.map((name) => [name, { type: 'html', body: `<h1>About ${name}</h1>`, headers: {} }])) } }); const own = device(t); let page = await own.open();
  await visit(page, site, '/'); await inCharge(page, '/'); await visit(page, site, ...names.map((name) => `/${name}`)); await saved(page);
  site.apps['/'].sw = { version: '1', edit: (text) => `${text}\n// a new release with the same number` }; await update(page, site); await own.close(); await site.off(); page = await own.open();
  for (const name of names) { await visit(page, site, `/${name}`); assert.equal(await text(page), `About ${name}`); }
});

// A year or "immutable" is a promise: when the file changes, it gets a new address, such as app.js?ver=2. In a new release the worker still looks for itself.
test('requests: files that the browser may keep for a year are not asked for on every page, but after an update they are', async (t) => {
  const site = await world(t, { '/': { files: FILES() } }); const own = device(t); let page = await own.open(); const { files } = site.apps['/']; for (const name of ['app.js', 'style.css']) files[name].headers = { 'Cache-Control': 'public, max-age=31536000' };
  await visit(page, site, '/'); await inCharge(page, '/'); await visit(page, site, '/'); await saved(page); await own.close(); page = await own.open(); site.hits.length = 0;     // a new browser has nothing in its memory
  await visit(page, site, '/'); assert.deepEqual(await broken(page), []); await saved(page); assert.deepEqual(site.hits.filter((hit) => /app\.js|style\.css/.test(hit)), []);
  files['app.js'].body = APP('Two'); site.apps['/'].sw = { version: '2' }; await update(page, site); await visit(page, site, '/'); assert.deepEqual(await broken(page, 'Two'), []); await saved(page); await own.close(); page = await own.open(); await visit(page, site, '/'); assert.deepEqual(await broken(page, 'Two'), [], 'and it stays');
});

test('start page: a changed one that was visited later is shown offline, not the first copy', async (t) => {
  const site = await world(t, { '/': { files: FILES(), sw: { list: NEEDS } } }); const own = device(t); let page = await own.open(); await visit(page, site, '/'); await inCharge(page, '/');
  site.trouble = (request, response) => request.url === '/' && response.writeHead(200, { 'Content-Type': TYPES.html }).end('<h1>New home</h1>'); await visit(page, site, '/'); await saved(page); await own.close(); await site.off(); page = await own.open(); await visit(page, site, '/'); assert.match(await text(page), /New home/);
});

test('update: a listed file comes from the server and not from the HTTP cache, and an old tab keeps the listed files with a hash', async (t) => {
  const files = { 'app.js': { body: 'one', headers: { 'Cache-Control': 'max-age=3600' } }, 'assets/part.4f3a9c1b.js': { body: 'window.part = "old";' } };
  const site = await world(t, { '/': { files, sw: { list: Object.keys(files) } } }); const page = await device(t).open();
  const part = () => page.run(`new Promise((ok) => { const s = document.createElement('script'); s.src = '/assets/part.4f3a9c1b.js'; s.onload = () => ok(window.part); s.onerror = () => ok('failed'); document.head.append(s); })`);
  await visit(page, site, '/'); await inCharge(page, '/'); await page.run(`fetch('/app.js').then((answer) => answer.text())`); assert.equal(await part(), 'old');
  files['app.js'].body = 'two'; delete files['assets/part.4f3a9c1b.js']; site.apps['/'].sw = { version: '2', list: ['app.js'] }; await update(page, site);
  assert.equal((await saved(page)).find(({ path }) => path === '/app.js').text, 'two'); assert.equal(await part(), 'old');
});

test('sub-folder: files outside the folder of the app work without a connection too, as in 1.0.0', async (t) => {
  const files = { 'assets/listed.4f3a9c1b.js': { body: 'export default "listed";' }, 'assets/used.4f3a9c1b.js': { body: 'export default "used";' }, 'shared.js': { body: 'export default "shared";' }, 'account/me.js': { body: 'export default "me";' } };
  const site = await world(t, { '/': { files }, '/app/': { sw: { list: ['../assets/listed.4f3a9c1b.js', '../account/me.js'] } } }); const own = device(t); let page = await own.open();
  const load = (...names) => page.run(`Promise.all(${JSON.stringify(names)}.map((name) => import(name).then((part) => part.default, () => 'missing')))`);
  await visit(page, site, '/app/'); await inCharge(page, '/app/'); await visit(page, site, '/app/about'); await load('/assets/used.4f3a9c1b.js', '/shared.js', '/account/me.js');
  await saved(page); await visit(page, site, '/app/about'); await load('/assets/used.4f3a9c1b.js'); assert.equal(site.hits.filter((hit) => hit.includes('/assets/used')).length, 1, 'HASHED sees the full address: the server is asked once');
  assert.deepEqual((await saved(page)).map(({ cache, path }) => `${path} in "${cache}"`).sort(), ['/app/about in "/app/ pages-1"', '/app/offline.html in "/app/ shell-1"', '/assets/listed.4f3a9c1b.js in "/app/ shell-1"', '/assets/used.4f3a9c1b.js in "/app/ assets"', '/shared.js in "/app/ assets"']);
  await page.call('Network.clearBrowserCache'); await own.close(); await site.off(); page = await own.open(); await visit(page, site, '/app/about');
  assert.deepEqual(await load('/assets/listed.4f3a9c1b.js', '/assets/used.4f3a9c1b.js', '/shared.js', '/account/me.js'), ['listed', 'used', 'shared', 'missing']);
});

test('single-page app: with the change that SKILL.md describes, every address opens the app', async (t) => {
  const [, line] = /change the last fallback in `page\(\)` to `([^`]+)`/.exec(read('skills/pwa-service-worker/SKILL.md'));
  const site = await world(t, { '/app/': { files: FILES(), sw: { list: NEEDS, edit: (text) => swap(text, 'return (await saved()) || offlinePage();', `return ${line};`) } } }); const own = device(t); let page = await own.open();
  await visit(page, site, '/app/'); await inCharge(page, '/app/'); await own.close(); await site.off(); page = await own.open();
  await visit(page, site, '/app/orders'); assert.deepEqual(await broken(page), []); await visit(page, site, '/app/account'); assert.equal(await page.run('document.title'), 'Offline /app/', 'a private address still explains');
});

test('these checks do find the errors of the first release', async (t) => {
  const site = await world(t, { '/': { home: 'marked', sw: { first: true } }, '/app/': { files: FILES(), sw: { first: true, list: NEEDS } } }); const page = await device(t).open();
  await signIn(page, site, 'Ana'); await visit(page, site, '/'); await inCharge(page, '/'); assert.deepEqual(named(await saved(page), 'Ana'), ['/ in "app-shell-1"']);
  await visit(page, site, '/app/'); await inCharge(page, '/app/'); await page.call('Network.clearBrowserCache');
  await page.run(`caches.delete('app-assets')`);                        // the worker of "/" saw the files on the way
  await site.off(); await visit(page, site, '/app/'); assert.deepEqual(await broken(page), ['script', 'style']);
});
});
