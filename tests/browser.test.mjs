// The templates, tried in a real Chrome. Offline means that the server is really stopped.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { launch } from '../skills/pwa-test/scripts/chrome.mjs';
import { liveServer } from './live-server.mjs';
import { goodFiles, read, start } from './site.mjs';

let browser;
before(async () => { browser = await launch(); });
after(() => browser.close());
const pause = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
async function until(check, text) { for (let i = 0; i < 80; i += 1) { if (await check().catch(() => false)) return; await pause(100); } assert.fail(`Waited 8 seconds: ${text}`); }
async function visit(site, path = '/') {
  const page = await browser.page();
  assert.equal(await page.goto(site.url + path), null);
  await until(() => page.run('Boolean(navigator.serviceWorker.controller)'), 'the service worker takes charge');
  return page;
}
const title = (page) => page.run('document.title');
/** Asks for the new worker. A check from the last page load can still be on its way with the old script, and Chrome would answer both with it. To register the same script again waits for that one. */
const update = (page, scope = '') => page.run(`navigator.serviceWorker.getRegistration(${JSON.stringify(scope)}).then(async (r) => { await navigator.serviceWorker.register(r.active.scriptURL, { scope: r.scope, updateViaCache: r.updateViaCache }); await r.update(); return 1; })`);

test('Chrome finds the app installable', async () => {
  const site = await start(); const page = await visit(site);
  const { installabilityErrors } = await page.call('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors, []);
  await page.close(); await site.stop();
});

test('offline: visited page opens, unknown page explains, private pages are never saved', async () => {
  const site = await start(); const page = await visit(site);
  for (const path of ['/about', '/account/me', '/secret-header']) { await page.goto(site.url + path); await pause(200); }
  const saved = await page.run(`(async () => { const all = []; for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) all.push(new URL(r.url).pathname); return all; })()`);
  assert.ok(saved.includes('/about'));
  assert.ok(!saved.includes('/account/me'), 'an address on the private list was saved');
  assert.ok(!saved.includes('/secret-header'), 'a private response was saved');
  await site.stop();
  for (const [path, expected] of [['/about', 'About'], ['/', 'Home'], ['/never-seen', 'You are offline'], ['/account/me', 'You are offline'], ['/secret-header', 'You are offline']]) {
    assert.equal(await page.goto(site.url + path), null, path);
    assert.equal(await title(page), expected, path);
  }
  await page.close();
});

test('a slow page falls back to the saved copy', async () => {
  let slow = false;
  const site = await start(goodFiles(), async (request, response, url) => { if (slow && url.pathname === '/about') await pause(7000); return false; });
  const page = await visit(site); await page.goto(`${site.url}/about`); await pause(200); await page.goto(site.url);
  slow = true;
  const begin = Date.now(); await page.goto(`${site.url}/about`); const took = Date.now() - begin;
  assert.equal(await title(page), 'About');
  assert.ok(took > 3500 && took < 6500, `took ${took} ms`);
  await page.close(); await site.stop();
});

test('update: the new version waits, asks, then reloads, and an old tab keeps its old files', async () => {
  const site = await start(); const page = await visit(site); await page.goto(site.url);
  await page.run(`import('/assets/app.4f3a9c1b.js').then(() => 1)`); await pause(200);
  const old = site.files.get('/sw.js');
  site.files.set('/sw.js', { ...old, body: old.body.replace("const VERSION = '1'", "const VERSION = '2'") });
  site.files.delete('/assets/app.4f3a9c1b.js');                       // the deploy removed the old file
  await page.run('window.mark = 1'); await update(page);
  await until(() => page.run('window.offers === 1'), 'the page is told about the update');
  assert.equal(await page.run('window.mark'), 1, 'the page must not reload by itself');
  assert.ok((await page.run('caches.keys()')).includes('/ shell-1'), 'the old version keeps working');
  await page.run('window.applyUpdate(), 1');
  await until(() => page.run('window.mark === undefined && document.readyState === "complete"'), 'the page reloads once agreed');
  await until(async () => { const names = await page.run('caches.keys()'); return names.includes('/ shell-2') && !names.includes('/ shell-1'); }, 'the old cache is gone');
  assert.equal(await page.run(`new Promise((ok) => { const s = document.createElement('script'); s.src = '/assets/app.4f3a9c1b.js'; s.onload = () => ok(window.part); s.onerror = () => ok('failed'); document.head.append(s); })`), 'old', 'the old file is still in the shared cache');
  await page.close(); await site.stop();
});

test('rescue: the emergency worker removes a broken one and keeps the saved work', async () => {
  const files = goodFiles();
  const good = files.get('/sw.js');
  files.set('/sw.js', { ...good, body: `self.addEventListener('install', (e) => e.waitUntil(caches.open('bad').then((c) => c.add('/')).then(() => self.skipWaiting()))); self.addEventListener('activate', (e) => e.waitUntil(clients.claim())); self.addEventListener('fetch', (e) => { if (e.request.mode === 'navigate') e.respondWith(caches.match('/')); });` });
  files.set('/', { ...files.get('/'), body: '<!doctype html><title>Stuck</title><script>navigator.serviceWorker.register("/sw.js")</script>' });
  const site = await start(files); const page = await visit(site);
  await page.run(`localStorage.setItem('draft', 'keep me')`);
  files.set('/', { ...files.get('/'), body: '<!doctype html><title>Fixed</title>' });
  await page.goto(site.url); assert.equal(await title(page), 'Stuck', 'the broken worker really is broken');
  files.set('/sw.js', { ...good, body: read('skills/pwa-rescue/assets/sw.js') });
  await update(page);
  await until(async () => await title(page) === 'Fixed', 'the tab reloads from the server');
  assert.deepEqual(await page.run('caches.keys()'), []);
  assert.equal(await page.run('navigator.serviceWorker.getRegistrations().then((r) => r.length)'), 0);
  assert.equal(await page.run(`localStorage.getItem('draft')`), 'keep me');
  await page.close(); await site.stop();
});

// Two apps on one domain, both with our worker. The PREFIX is the one that the skill names for each of them.
for (const [base, prefix, other] of [['/shop/', '/shop/ ', '/'], ['/', '/ ', '/shop/']]) test(`rescue in ${base} with PREFIX "${prefix}": the caches of the app in ${other} stay`, async () => {
  assert.ok(read('skills/pwa-rescue/SKILL.md').includes(`\`${prefix}\``), 'the skill names it');
  const files = goodFiles(); const own = files.get('/sw.js'); for (const path of ['/', '/offline.html', '/about']) files.set(`/shop${path}`, files.get(path)); files.set('/shop/sw.js', own);
  const site = await start(files); const page = await visit(site); await page.goto(`${site.url}/about`); await pause(300);
  await page.goto(`${site.url}/shop/`); await page.run("navigator.serviceWorker.register('/shop/sw.js').then(() => 1)"); await until(() => page.run("navigator.serviceWorker.controller.scriptURL.endsWith('/shop/sw.js')"), 'the second worker takes charge');
  await page.goto(`${site.url}/shop/about`); await pause(300); const before = await page.run('caches.keys()'); const of = (names, folder) => names.filter((name) => name.startsWith(`${folder} `));
  for (const folder of ['/', '/shop/']) assert.ok(of(before, folder).length >= 2, `${folder}: ${before}`);
  files.set(`${base}sw.js`, { ...own, body: read('skills/pwa-rescue/assets/sw.js').replace("const PREFIX = '';", () => `const PREFIX = '${prefix}';`) });
  await page.goto(`${site.url}/offline.html`); await update(page, base);
  await until(async () => !of(await page.run('caches.keys()'), base).length, 'its own caches are gone'); await pause(300); assert.deepEqual(await page.run('caches.keys()'), of(before, other));
  assert.deepEqual(await page.run('navigator.serviceWorker.getRegistrations().then((all) => all.map(({ scope }) => new URL(scope).pathname))'), [other]);
  await page.close(); await site.stop();
});

test('update: with the code from the skill, a tab with text that is not sent asks before it reloads', async () => {
  const site = await start(); const [one, two] = [await visit(site), await visit(site)]; const asked = [];
  two.on(({ method, params }) => { if (method === 'Page.javascriptDialogOpening') { asked.push(params.type); two.call('Page.handleJavaScriptDialog', { accept: false }).catch(() => {}); } });
  const code = [...read('skills/pwa-updates/SKILL.md').matchAll(/```js\n([\s\S]*?)```/g)].map(([, text]) => text).find((text) => text.includes('beforeunload')); assert.ok(code, 'the skill has the code');
  await two.run(`(() => { document.body.innerHTML = '<form><input id="text" style="position:fixed;left:0;top:0;width:200px;height:40px"></form>'; window.mark = 1; (0, eval)(${JSON.stringify(code)}); return 1; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) await two.call('Input.dispatchMouseEvent', { type, x: 20, y: 20, button: 'left', clickCount: 1 });
  await two.call('Input.insertText', { text: 'window seat please' }); assert.equal(await two.run('document.querySelector("#text").value'), 'window seat please');
  const old = site.files.get('/sw.js'); site.files.set('/sw.js', { ...old, body: old.body.replace("const VERSION = '1'", "const VERSION = '2'") });
  await one.run('window.mark = 1'); await update(one); await until(() => one.run('window.offers === 1'), 'the first tab is told');
  await one.run('window.applyUpdate(), 1'); await until(() => one.run('window.mark === undefined && document.readyState === "complete"'), 'the first tab reloads');
  await until(async () => asked.length > 0, 'the second tab asks'); assert.deepEqual(asked, ['beforeunload']);
  assert.equal(await two.run('document.querySelector("#text").value'), 'window seat please', 'the text is still there');
  // The text is sent. Now the button of this tab works, and it still does so for the release after that.
  await two.run("document.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true })), window.applyUpdate(), 1"); await until(() => two.run('window.mark === undefined && document.readyState === "complete"'), 'the second tab reloads after all');
  await two.run('window.mark = 1'); site.files.set('/sw.js', { ...old, body: old.body.replace("const VERSION = '1'", "const VERSION = '3'") });
  await until(() => two.run('window.applyUpdate ? 1 : navigator.serviceWorker.getRegistration().then((r) => r.update()).then(() => 0)'), 'the next release is offered'); await two.run('window.applyUpdate(), 1');
  await until(() => two.run('window.mark === undefined && document.readyState === "complete"'), 'the next release loads');
  await one.close(); await two.close(); await site.stop();
});

// The browser may still hold the script that registers the worker, for as long as the server had allowed it.
for (const extra of ['', ` navigator.serviceWorker.addEventListener('controllerchange', () => location.reload());`]) test(`rescue: no endless reloads while an old script still registers the worker${extra && ', even one that reloads at every change'}`, async () => {
  const files = goodFiles(); const good = files.get('/sw.js'); const page = { ...files.get('/'), body: '<!doctype html><title>Page</title><script src="/start.js"></script>' };
  files.set('/', page); files.set('/start.js', { type: 'text/javascript', headers: { 'Cache-Control': 'max-age=3600' }, body: `navigator.serviceWorker.register('/sw.js');${extra}` });
  files.set('/sw.js', { ...good, body: `self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', (e) => e.waitUntil(caches.open('bad').then(() => clients.claim()))); self.addEventListener('fetch', (e) => { if (e.request.mode === 'navigate') e.respondWith(new Response('<title>Stuck</title><script src="/start.js"></script>', { headers: { 'Content-Type': 'text/html' } })); });` });
  const site = await start(files); const tab = await visit(site); await tab.goto(site.url);
  await until(async () => await title(tab) === 'Stuck', 'the broken worker really is broken');
  files.set('/sw.js', { ...good, body: read('skills/pwa-rescue/assets/sw.js') }); files.set('/start.js', { type: 'text/javascript', body: '' });
  const before = site.hits.length;
  await update(tab).catch(() => {});                                  // the worker may be gone before the answer
  await until(async () => await title(tab) === 'Page', 'the tab comes from the server again');
  await pause(4000); const loads = site.hits.slice(before).filter((hit) => hit === 'GET /').length;
  assert.ok(loads <= 4, `the page was loaded ${loads} times`); assert.equal(await title(tab), 'Page');
  assert.deepEqual(await tab.run('caches.keys()'), []);
  await tab.close(); await site.stop();
});

test('outbox: saved offline, sent once and in order, kept when the server refuses', async () => {
  const got = []; let answer = 200;
  const site = await start(goodFiles(), async (request, response, url) => {
    if (url.pathname !== '/api/changes') return false;
    let body = ''; for await (const part of request) body += part;
    if (answer === 200) got.push({ key: request.headers['idempotency-key'], ...JSON.parse(body) });
    response.writeHead(answer).end(); return true;
  });
  const page = await visit(site);
  await page.run(`import('/outbox.js').then(({ createOutbox }) => { window.box = createOutbox({ url: '/api/changes', onChange: (s) => { window.state = s; } }); return 1; })`);
  await site.stop();
  await page.run(`(async () => { await box.save('notes', { id: 'a', text: 'one' }); await box.save('notes', { id: 'b', text: 'two' }); await box.remove('notes', 'a'); return 1; })()`);
  await until(() => page.run(`window.state.waiting === 3 && window.state.problem === 'offline'`), 'three changes wait');
  assert.deepEqual(await page.run(`box.all('notes')`), [{ id: 'b', text: 'two' }]);
  await site.again(); answer = 401;
  await page.run('box.flush().then(() => 1)');
  assert.equal(await page.run('box.waiting()'), 3, 'nothing is thrown away when the session has ended');
  answer = 200;
  await page.run('Promise.all([box.flush(), box.flush(), box.flush()]).then(() => 1)');
  assert.equal(await page.run('box.waiting()'), 0);
  assert.deepEqual(got.map(({ op, record }) => `${op} ${record.id}`), ['put a', 'put b', 'delete a']);
  assert.equal(new Set(got.map(({ key }) => key)).size, 3);
  await page.run(`Promise.all(Array.from({ length: 30 }, (_, i) => box.save('notes', { id: 'n' + i }))).then(() => 1)`);
  await until(() => page.run('box.waiting().then((n) => n === 0)'), 'thirty quick changes all leave');
  assert.equal(got.length, 33, 'nothing twice, nothing lost');
  await page.close(); await site.stop();
});

test('sign-out: a request that was still running cannot put private data back', async () => {
  const site = await start(); const page = await visit(site);
  const result = await page.run(`import('/session.js').then(async ({ startSession, saveFor, endSession }) => {
    const ana = await startSession(); const first = await saveFor(ana, [{ id: 1 }]);
    const running = new Promise((ok) => setTimeout(ok, 50)).then(() => saveFor(ana, [{ id: 2 }]));
    await endSession(); const late = await running;
    const ben = await startSession(); const wrong = await saveFor(ana, [{ id: 3 }]); const right = await saveFor(ben, [{ id: 4 }]);
    const db = await new Promise((ok) => { const r = indexedDB.open('private'); r.onsuccess = () => ok(r.result); });
    const rows = await new Promise((ok) => { const r = db.transaction('records').objectStore('records').getAll(); r.onsuccess = () => ok(r.result); });
    return { first, late, wrong, right, rows };
  })`);
  assert.deepEqual(result, { first: true, late: false, wrong: false, right: true, rows: [{ id: 4 }] });
  await page.close(); await site.stop();
});

test('sign-out with Clear-Site-Data, as the skill describes it: people arrive on the start page, and the session is over', async () => {
  const files = goodFiles(); const mine = files.get('/account/me'); let ended = 0;
  const site = await start(files, (request, response, { pathname }) => {
    if (pathname === '/account/me' && !/who=ana/.test(request.headers.cookie)) { response.writeHead(302, { Location: '/about', 'Cache-Control': 'no-store' }).end(); return true; }
    if (pathname === '/account/me') { response.writeHead(200, { 'Content-Type': mine.type, 'Cache-Control': 'private, no-store' }).end(mine.body); return true; }
    if (pathname !== '/sign-out') return false;
    ended += request.method === 'POST'; response.writeHead(303, { Location: '/', 'Cache-Control': 'no-store', 'Clear-Site-Data': '"cache", "storage"', 'Set-Cookie': 'who=; Path=/; Max-Age=0' }).end(); return true;
  });
  const page = await visit(site); await page.call('Network.setCookie', { name: 'who', value: 'ana', url: site.url });
  await page.goto(`${site.url}/account/me`); assert.equal(await title(page), 'Private page of Ana'); await pause(500); await page.run("localStorage.setItem('draft', 'x')");
  await page.run("(() => { const form = document.createElement('form'); form.method = 'post'; form.action = '/sign-out'; document.body.append(form); setTimeout(() => form.submit()); return 1; })()");
  await until(async () => ended && await page.run('document.readyState') === 'complete' && await title(page) === 'Home', 'the start page'); await pause(1500); assert.equal(await title(page), 'Home', 'and it stays there');
  assert.deepEqual((await page.call('Network.getCookies', { urls: [site.url] })).cookies, []); assert.equal(await page.run('localStorage.length'), 0, 'what the skill warns about: work that was not sent is gone too');
  await page.close(); await site.stop();
});

test('install button: hidden until the browser offers it, used once', async () => {
  const site = await start(); const page = await visit(site);
  const exceptions = [];
  page.on(({ method, params }) => { if (method === 'Runtime.exceptionThrown') exceptions.push(params.exceptionDetails.text); });
  const seen = await page.run(`import('/install.js').then(async ({ setupInstall }) => {
    // A genuine prompt requires user input. Keep this synthetic event test deterministic.
    addEventListener('beforeinstallprompt', (e) => { if (e.isTrusted) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    window.unhandledOffers = [];
    addEventListener('unhandledrejection', (e) => window.unhandledOffers.push(String(e.reason)));
    const button = document.querySelector('#install'); const log = [];
    setupInstall({ button, help: document.querySelector('#install-help'), onEvent: (e) => log.push(e) });
    const offer = () => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = async () => { log.push('prompt'); }; e.userChoice = Promise.resolve({ outcome: 'dismissed' }); dispatchEvent(e); return e.defaultPrevented; };
    const before = button.hidden; const stopped = offer(); const shown = !button.hidden;
    button.click(); button.click(); await new Promise((ok) => setTimeout(ok, 50)); const hiddenAgain = button.hidden;
    offer(); const back = !button.hidden; dispatchEvent(new Event('appinstalled'));
    return { before, stopped, shown, hiddenAgain, back, end: button.hidden, help: document.querySelector('#install-help').hidden, log };
  })`);
  assert.deepEqual(seen, { before: true, stopped: true, shown: true, hiddenAgain: true, back: true, end: true, help: true, log: ['available', 'prompt', 'dismissed', 'available', 'installed'] });
  assert.deepEqual(await page.run('window.unhandledOffers'), []);
  assert.deepEqual(exceptions, []);
  await page.close(); await site.stop();
});

test('a real document must load and a fragment hop must finish on the right page', async (t) => {
  const site = await start(new Map([['/', { type: 'text/html', body: '<h1 id="jump">Ready</h1>' }]]));
  t.after(site.stop);
  const page = await browser.page(); t.after(() => page.close());
  assert.equal(await page.goto(site.url + '/'), null);
  assert.equal(await page.goto(site.url + '/#jump'), null);
  assert.equal(await page.run('location.hash'), '#jump');
  assert.equal(await page.run('document.readyState'), 'complete');
});

test('share target: files and text arrive on the page', async () => {
  const site = await start(); const page = await visit(site);
  await page.run(`(() => { const f = document.createElement('form'); f.method = 'post'; f.action = '/share'; f.enctype = 'multipart/form-data'; f.innerHTML = '<input name="title" value="Hello"><input type="file" name="files">'; const d = new DataTransfer(); d.items.add(new File(['abc'], 'a.txt', { type: 'text/plain' })); f.querySelector('[type=file]').files = d.files; document.body.append(f); setTimeout(() => f.submit()); return 1; })()`);
  await until(() => page.run(`location.search === '?ready=1' && document.readyState === 'complete'`), 'the share page opens');
  const meta = await page.run(`caches.open('shared').then((c) => c.match('/shared/meta.json')).then((r) => r.json())`);
  assert.equal(meta.title, 'Hello');
  assert.deepEqual(meta.files, [{ name: 'a.txt', type: 'text/plain', at: '/shared/0' }]);
  assert.equal(await page.run(`caches.open('shared').then((c) => c.match('/shared/0')).then((r) => r.text())`), 'abc');
  await page.close(); await site.stop();
});

test('push: the worker shows a notification for every message', async () => {
  const site = await start(); const page = await visit(site);
  const { origin } = new URL(site.url);
  await page.call('Browser.grantPermissions', { origin, permissions: ['notifications'] });
  await page.call('ServiceWorker.enable');
  const id = await page.run('navigator.serviceWorker.ready.then((r) => r.scope)');
  assert.ok(id.startsWith(origin));
  assert.equal(await page.run(`import('/push-client.js').then(({ pushState }) => pushState())`), 'off');
  // Runs the template's own push event inside the page's worker scope through a second registration.
  const shown = await page.run(`(async () => {
    const code = ${JSON.stringify(read('skills/pwa-push/assets/push-sw.js'))}; const log = []; const events = {};
    const self = { addEventListener: (n, f) => { events[n] = f; }, registration: { showNotification: async (t, o) => { log.push([t, o.body, o.data.url]); } }, location, clients: { matchAll: async () => [], openWindow: async (u) => { log.push(['open', u]); } } };
    new Function('self', 'navigator', code)(self, {});
    const fire = async (name, extra) => { let job; events[name]({ ...extra, waitUntil: (p) => { job = p; } }); await job; };
    await fire('push', { data: { json: () => ({ title: 'Hi', body: 'There', url: '/about' }), text: () => '' } });
    await fire('push', { data: { json: () => { throw new Error(); }, text: () => 'plain' } });
    await fire('push', { data: null });
    await fire('notificationclick', { notification: { close() {}, data: { url: '/about' } } });
    await fire('notificationclick', { notification: { close() {}, data: { url: 'https://evil.example/' } } });
    return log;
  })()`);
  assert.deepEqual(shown, [['Hi', 'There', '/about'], ['New message', 'plain', '/'], ['New message', '', '/'], ['open', `${site.url}/about`]]);
  await page.close(); await site.stop();
});

const LIVE = `import('/live-connection.js').then(({ createLiveConnection }) => { window.got = []; window.states = []; window.live = createLiveConnection({ url: (after) => 'ws://' + location.host + '/live?after=' + (after ?? ''), idOf: (m) => m.id, onMessage: (m) => got.push(m.id), onState: (s) => states.push(s), ...window.settings }); return 1; })`;
async function liveSite(settings, onOpen) {
  const site = await start(); const live = liveServer(site.server, onOpen); const page = await visit(site);
  await page.run(`window.settings = ${JSON.stringify(settings)}; 1`); await page.run(LIVE);
  return { site, live, page, async end() { await page.close(); live.open.forEach((one) => one.cut()); await site.stop(); } };
}

test('live connection: it comes back, misses nothing and shows nothing twice', async () => {
  const all = [1, 2];
  const { live, page, end } = await liveSite({ firstPause: 200 }, (one, query) => { for (const id of all.filter((id) => id >= Number(query.get('after') || 0))) one.send({ id }); });
  await until(() => page.run('got.length === 2'), 'the first messages arrive');
  live.open.forEach((one) => one.cut()); all.push(3, 4);
  await until(() => page.run('got.length === 4'), 'the missed messages arrive');
  await pause(300); assert.deepEqual(await page.run('got'), [1, 2, 3, 4]); assert.deepEqual(live.calls, ['?after=', '?after=2']);
  assert.deepEqual(await page.run('states'), ['connecting', 'open', 'waiting', 'connecting', 'open']);
  assert.equal(await page.run(`live.send({ type: 'typing' })`), true); await until(async () => [...live.open][0].got.some((text) => text.includes('typing')), 'a message leaves');
  await page.run('live.close(), 1'); assert.equal(await page.run(`live.send('x')`), false); await pause(600); assert.equal(live.calls.length, 2, 'closed means closed'); await page.run('live.retry(), 1'); await pause(200); assert.equal(live.calls.length, 2);
  await end();
});

test('live connection: it notices a connection that died without a word', async () => {
  const { live, page, end } = await liveSite({ firstPause: 100, quietFor: 200, answerWithin: 300 }, () => {});
  await until(() => page.run(`live.state === 'open'`), 'open'); await pause(1500); assert.equal(live.calls.length, 1, 'answers to the ping keep it open');
  live.quiet = true; await until(async () => live.calls.length > 1, 'it gives up the silent connection'); live.quiet = false;
  await until(() => page.run(`live.state === 'open'`), 'open again'); await end();
});

test('live connection: longer pauses while the server hangs up, at once when the network is back', async () => {
  const { live, page, end } = await liveSite({ firstPause: 200, longestPause: 60000 }, (one) => one.cut());
  await pause(3500); const tried = live.calls.length; assert.ok(tried >= 4 && tried <= 6, `${tried} tries in 3.5 seconds`);
  const gaps = live.at.slice(1).map((time, i) => time - live.at[i]); assert.ok(gaps.at(-1) > 2 * gaps[0], gaps.join());
  const before = live.calls.length; await page.run(`dispatchEvent(new Event('online')), 1`); await until(async () => live.calls.length > before, 'it does not wait for the pause'); await end();
});

test('live connection: "sign in again" stops it, until the person has signed in', async () => {
  let code = 4401;
  const { live, page, end } = await liveSite({ firstPause: 100 }, (one) => { if (code) one.end(code); });
  await until(() => page.run(`live.state === 'ended'`), 'it stops'); await pause(700); assert.equal(live.calls.length, 1);
  code = 0; await page.run('live.retry(), 1'); await until(() => page.run(`live.state === 'open'`), 'open after the sign-in'); await end();
});
