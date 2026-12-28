import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { goodFiles, png, start } from './site.mjs';

const SCRIPT = fileURLToPath(new URL('../skills/pwa-audit/scripts/pwa-audit.mjs', import.meta.url));
export const run = (script, args) => new Promise((ok) => { const p = spawn(process.execPath, [script, ...args]); let out = '', err = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; }); p.on('exit', (code) => ok({ code, out, err })); });
const audit = async (change = () => {}) => {
  const files = goodFiles(); change(files);
  const site = await start(files); const { code, out, err } = await run(SCRIPT, [`${site.url}/`, '--json']); await site.stop();
  return { code, err, ...(out ? JSON.parse(out) : {}) };
};
const manifest = (files, edit) => { const file = files.get('/manifest.webmanifest'); const data = JSON.parse(file.body); edit(data); files.set('/manifest.webmanifest', { ...file, body: JSON.stringify(data) }); };
const has = (result, level, text) => assert.ok(result.findings.some((item) => item.level === level && item.title.includes(text)), `${level} "${text}" is missing in:\n${result.findings.map(({ level: l, title }) => `${l} ${title}`).join('\n')}`);

test('a good app has no errors', async () => { const result = await audit(); assert.equal(result.errors, 0, JSON.stringify(result.findings, null, 1)); assert.equal(result.code, 0); });

const cases = {
  'no manifest link': [(f) => f.set('/', { ...f.get('/'), body: f.get('/').body.replace(/<link rel="manifest"[^>]*>/, '') }), 'error', 'no manifest link'],
  'a manifest link in a comment does not count': [(f) => f.set('/', { ...f.get('/'), body: f.get('/').body.replace(/(<link rel="manifest"[^>]*>)/, '<!-- $1 -->') }), 'error', 'no manifest link'],
  'broken JSON': [(f) => f.set('/manifest.webmanifest', { ...f.get('/manifest.webmanifest'), body: '{ "name": "A", }' }), 'error', 'not valid JSON'],
  'start page missing': [(f) => manifest(f, (m) => { m.start_url = '/gone'; }), 'error', 'start page does not open'],
  'start page outside scope': [(f) => manifest(f, (m) => { m.scope = '/app/'; }), 'error', 'outside scope'],
  'other domain': [(f) => manifest(f, (m) => { m.start_url = 'https://example.org/'; }), 'error', 'another domain'],
  'browser display': [(f) => manifest(f, (m) => { m.display = 'browser'; }), 'error', 'opens as a normal tab'],
  'no id': [(f) => manifest(f, (m) => { delete m.id; }), 'warning', 'id is missing'],
  'icon missing': [(f) => f.delete('/icons/icon-512.png'), 'error', 'icon-512.png does not load'],
  'icon has another size': [(f) => f.set('/icons/icon-512.png', { type: 'image/png', body: png(256) }), 'warning', 'but is 256x256'],
  'icon is a web page': [(f) => f.set('/icons/icon-192.png', { type: 'text/html', body: '<html></html>' }), 'error', 'is not a picture'],
  'one file for two purposes': [(f) => manifest(f, (m) => { m.icons[0].purpose = 'any maskable'; }), 'warning', 'both "any" and "maskable"'],
  'screenshot too long': [(f) => { f.set('/s.png', { type: 'image/png', body: png(400, 1200) }); manifest(f, (m) => { m.screenshots = [{ src: '/s.png', sizes: '400x1200', type: 'image/png', form_factor: 'narrow' }]; }); }, 'warning', 'Chrome does not accept'],
  'shortcut outside scope': [(f) => manifest(f, (m) => { m.shortcuts = [{ name: 'X', url: 'https://example.org/' }]; }), 'error', 'is ignored'],
  'worker address answers with a page': [(f) => { f.set('/', { ...f.get('/'), body: f.get('/').body.replace('</body>', '<script>navigator.serviceWorker.register("/app-sw.js")</script></body>') }); f.set('/app-sw.js', { type: 'text/html', body: '<!doctype html><title>App</title>' }); }, 'error', 'not a service worker'],
  'worker with the wrong type': [(f) => f.set('/sw.js', { ...f.get('/sw.js'), type: 'text/plain' }), 'error', 'browsers refuse it'],
  'worker kept for a day': [(f) => f.set('/sw.js', { ...f.get('/sw.js'), headers: { 'Cache-Control': 'max-age=86400' } }), 'warning', 'kept for 86400 seconds'],
  'worker loads foreign code': [(f) => f.set('/sw.js', { ...f.get('/sw.js'), body: `importScripts('https://cdn.example.org/x.js');\n${f.get('/sw.js').body}` }), 'warning', 'cdn.example.org'],
  'no worker': [(f) => f.delete('/sw.js'), 'warning', 'No service worker'],
  'zoom blocked': [(f) => f.set('/', { ...f.get('/'), body: f.get('/').body.replace('initial-scale=1', 'initial-scale=1, user-scalable=no') }), 'warning', 'cannot zoom'],
};
for (const [name, [change, level, text]] of Object.entries(cases)) test(name, async () => { const result = await audit(change); has(result, level, text); assert.equal(result.code, result.errors ? 1 : 0); });

test('a build folder, the report and the exit codes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pwa-audit-'));
  for (const [path, file] of goodFiles()) { const to = join(dir, path === '/' ? 'index.html' : path); if (!/\.\w+$/.test(to)) continue; mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, file.body); }
  const good = await run(SCRIPT, [dir, '--markdown']);
  assert.equal(good.code, 0, good.out + good.err); assert.match(good.out, /^## PWA Check/);
  assert.equal((await run(SCRIPT, [dir, '--strict'])).code, 1, 'warnings fail with --strict');
  rmSync(dir, { recursive: true });
  for (const args of [[], ['./does-not-exist'], ['http://127.0.0.1:9/']]) { const bad = await run(SCRIPT, args); assert.equal(bad.code, 2); assert.ok(bad.err.trim() && !bad.err.includes('    at '), bad.err); }
});

// The same checks on a site with HTTPS: tests/fake-net.mjs leads https://shop.example to the server of the test.
const FAKE = new URL('./fake-net.mjs', import.meta.url).href;
const GOOD = { 'Strict-Transport-Security': 'max-age=31536000', 'Content-Security-Policy': "default-src 'self'; script-src 'self' 'nonce-abc'; frame-ancestors 'none'", 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' };
const toHttps = (request, response, url) => { if (request.headers['x-scheme'] !== 'http') return false; response.writeHead(301, { Location: `https://shop.example${url.pathname}` }).end(); return true; };
const secure = async (change = () => {}, { args = [], handle = toHttps } = {}) => {
  const files = goodFiles(); files.set('/', { ...files.get('/'), headers: { ...GOOD } });
  for (const [name, w, h, form] of [['n', 400, 800, 'narrow'], ['w', 1280, 720, 'wide']]) { files.set(`/${name}.png`, { type: 'image/png', body: png(w, h) }); manifest(files, (m) => { m.screenshots = [...(name === 'n' ? [] : m.screenshots), { src: `/${name}.png`, sizes: `${w}x${h}`, type: 'image/png', form_factor: form }]; }); }
  change(files);
  const site = await start(files, handle);
  const result = await new Promise((ok) => { const p = spawn(process.execPath, ['--import', FAKE, SCRIPT, 'https://shop.example/', '--json', ...args], { env: { ...process.env, FAKE_PORT: new URL(site.url).port } }); let out = '', err = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; }); p.on('exit', (code) => ok({ code, err, ...(out ? JSON.parse(out) : {}) })); });
  await site.stop(); return result;
};
const headers = (files, change) => { files.get('/').headers = Object.fromEntries(Object.entries({ ...GOOD, ...change }).filter(([, value]) => value)); };
const worker = (files, body) => files.set('/sw.js', { ...files.get('/sw.js'), body });
const inPage = (files, code) => files.set('/', { ...files.get('/'), body: files.get('/').body.replace('</body>', `${code}</body>`) });
const FETCH = "addEventListener('fetch', (e) => e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request))));";

test('a perfect site gets 100 and no remarks', async () => {
  const result = await secure();
  assert.deepEqual(result.findings.filter(({ level }) => !['ok', 'skipped'].includes(level)), []);
  assert.equal(result.score.total, 100); assert.equal(result.code, 0);
});

const secureCases = {
  'small icons only': [(f) => manifest(f, (m) => { f.set('/s.png', { type: 'image/png', body: png(96) }); m.icons = [{ src: '/s.png', sizes: '96x96', type: 'image/png' }]; }), 'error', '144 pixels'],
  'no large icon': [(f) => manifest(f, (m) => { m.icons = m.icons.filter(({ sizes, purpose }) => sizes !== '512x512' || purpose === 'maskable'); }), 'warning', 'no square 512 x 512'],
  'a manifest that a script adds': [(f) => { f.set('/', { ...f.get('/'), body: f.get('/').body.replace(/<link rel="manifest"[^>]*>/, '') }); inPage(f, "<script>const l = document.createElement('link'); l.rel = 'manifest'; l.href = make(); document.head.append(l);</script>"); }, 'skipped', 'A script adds the manifest'],
  'a worker with a made-up address': [(f) => { f.set('/sw-1a2b.js', f.get('/sw.js')); f.delete('/sw.js'); f.set('/register.js', { ...f.get('/register.js'), body: f.get('/register.js').body.replaceAll('/sw.js', '') }); inPage(f, '<script>navigator.serviceWorker.register(`/sw-${hash}.js`)</script>'); }, 'skipped', 'a script makes up its address'],
  'a worker with an unusual name': [(f) => { f.set('/my-sw.js', { ...f.get('/sw.js'), body: "addEventListener('fetch', () => {});" }); f.delete('/sw.js'); inPage(f, "<script>const where = '/my-sw.js'; navigator.serviceWorker.register(where)</script>"); }, 'warning', 'answers none'],
  'an old worker that removes itself': [(f) => worker(f, "addEventListener('activate', () => self.registration.unregister());"), 'warning', 'No service worker was found'],
  'a worker in two files': [(f) => { f.set('/sw/part.js', { type: 'text/javascript', body: "addEventListener('fetch', () => {});" }); worker(f, "importScripts('\\/sw\\/part.js');"); }, 'warning', 'answers none'],
  'opens without HTTPS': [() => {}, 'warning', 'also opens without HTTPS', { handle: () => false }],
  'HSTS for a day': [(f) => headers(f, { 'Strict-Transport-Security': 'max-age=86400' }), 'warning', 'only 1 day.'],
  'no policy': [(f) => headers(f, { 'Content-Security-Policy': '', 'X-Frame-Options': 'DENY' }), 'warning', 'no Content Security Policy'],
  'a policy that only reports': [(f) => headers(f, { 'Content-Security-Policy': '', 'Content-Security-Policy-Report-Only': "default-src 'self'" }), 'warning', 'only reports'],
  'a policy that allows inline scripts': [(f) => headers(f, { 'Content-Security-Policy': "script-src 'self' 'unsafe-inline'; frame-ancestors 'self'" }), 'warning', "'unsafe-inline'"],
  'a policy that allows all addresses': [(f) => headers(f, { 'Content-Security-Policy': "default-src https:; frame-ancestors 'self'" }), 'warning', 'scripts from everywhere'],
  'a policy without scripts': [(f) => headers(f, { 'Content-Security-Policy': "frame-ancestors 'self'" }), 'warning', 'does not limit scripts'],
  'inside a frame': [(f) => headers(f, { 'Content-Security-Policy': "default-src 'self'" }), 'warning', 'inside a frame'],
  'full address to others': [(f) => headers(f, { 'Referrer-Policy': 'unsafe-url' }), 'warning', 'unsafe-url'],
  'no compression': [(f) => inPage(f, `<p>${'text '.repeat(6000)}</p>`), 'warning', 'sent without compression'],
  'foreign scripts': [(f) => inPage(f, '<script src="https://cdn.example.org/a.js"></script>'), 'tip', 'cdn.example.org'],
  'a worker that only listens': [(f) => worker(f, "addEventListener('fetch', () => {});"), 'warning', 'answers none'],
  'a worker that saves nothing': [(f) => worker(f, "addEventListener('fetch', (e) => e.respondWith(fetch(e.request)));"), 'warning', 'saves nothing'],
  'a worker that saves error pages': [(f) => worker(f, `${FETCH}\nasync function keep(q, r) { const c = await caches.open('a'); await c.put(q, r.clone()); await caches.delete('b'); }`), 'warning', 'also error pages'],
  'a list with a file that is gone': [(f) => worker(f, `const FILES = ['/', '/gone.css'];\naddEventListener('install', (e) => e.waitUntil(caches.open('a').then((c) => c.addAll(FILES))));\n${FETCH}`), 'error', '/gone.css does not load (404), so the service worker never installs'],
  'a list with a redirect': [(f) => { f.set('/old', { type: 'text/html', status: 301, headers: { Location: '/about' }, body: '' }); worker(f, `addEventListener('install', (e) => e.waitUntil(caches.open('a').then((c) => c.addAll(['/old']))));\n${FETCH}`); }, 'warning', '/old leads to /about'],
  'takes over open tabs': [(f) => worker(f, `addEventListener('install', () => self.skipWaiting());\n${FETCH}`), 'tip', 'takes over open tabs'],
  'a notification that cannot be tapped': [(f) => worker(f, `addEventListener('push', (e) => e.waitUntil(registration.showNotification('Hi')));\n${FETCH}`), 'warning', 'tap on a notification does nothing'],
  'install message held back': [(f) => inPage(f, "<script>addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); });</script>"), 'tip', 'install message is held back'],
  'behind the toolbar': [(f) => inPage(f, '<style>main { height: 100vh; }</style>'), 'tip', '100vh'],
  'under the notch': [(f) => f.set('/', { ...f.get('/'), body: f.get('/').body.replace('initial-scale=1', 'initial-scale=1, viewport-fit=cover') }), 'tip', 'notch'],
  'a link type without %s': [(f) => manifest(f, (m) => { m.protocol_handlers = [{ protocol: 'web+tea', url: '/tea' }]; }), 'warning', 'web+tea'],
};
for (const [name, [change, level, text, options]] of Object.entries(secureCases)) test(`https: ${name}`, async () => {
  const result = await secure(change, options); has(result, level, text);
  if (['tip', 'skipped'].includes(level)) assert.equal(result.score.total, 100, 'only what is proven may lower the score'); else assert.ok(result.score.total < 100);
});

test('no remark where the code is fine', async () => {
  const result = await secure((f) => {
    headers(f, { 'Content-Security-Policy': "script-src 'nonce-abc' 'strict-dynamic' 'unsafe-inline' https:; frame-ancestors 'self'" });
    inPage(f, `<style>main { height: 100vh; height: 100dvh; }</style><script>let saved; addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); saved = e; }); go.onclick = () => saved.prompt();</script>`);
    worker(f, `/* self.skipWaiting() would take over; c.put(q, r) too early */\n// addAll(['/not-real.css'])\naddEventListener('install', (e) => e.waitUntil(caches.open('a').then((c) => c.addAll(['/', '/about', '/icons/icon-192.png']))));\naddEventListener('activate', (e) => e.waitUntil(caches.delete('old')));\n${FETCH}\nasync function keep(q, r) { if (r.ok) await (await caches.open('a')).put(q, r.clone()); }`);
  });
  assert.deepEqual(result.findings.filter(({ level }) => ['error', 'warning'].includes(level)), []); assert.ok(!result.findings.some(({ level, title }) => level === 'tip' && !title.startsWith('A new version waits')), JSON.stringify(result.findings));
});

test('private pages: who gets in, and what may be kept', async () => {
  const html = (title, body = '') => `<!doctype html><title>${title}</title><h1>${title}</h1><p>${body || 'Some text that is long enough to be a real page.'}</p>`;
  const pages = { '/login': [200, html('Sign in', '<input type="password">')], '/locked': [401, 'no'], '/open': [200, html('Orders of Ana', 'Three books, sent to Main Street 1')], '/form': [200, html('Welcome', '<input type="password">')], '/speaks': [200, html('Welcome', 'Please sign in to see your orders and your address.')], '/moved': [302, '', { Location: '/login' }], '/lang': [302, '', { Location: '/en/lang' }], '/en/lang': [200, html('Orders of Ben', 'Two lamps, sent to Main Street 2')], '/shared': [302, '', { Location: '/login', 'Cache-Control': 'public, max-age=3600' }], '/api/orders': [200, '[{"id":1,"name":"Ana"}]', { 'Content-Type': 'application/json' }], '/api/no': [200, '{"error":"Unauthorized"}', { 'Content-Type': 'application/json' }] };
  const handle = (request, response, url) => { if (toHttps(request, response, url)) return true; const page = pages[url.pathname]; if (!page) return false; response.writeHead(page[0], { 'Content-Type': 'text/html', 'Cache-Control': 'no-store', ...page[2] }).end(page[1]); return true; };
  const result = await secure(() => {}, { handle, args: ['--private', 'locked,open,form,speaks,moved,lang,shared,api/orders,api/no,gone'] });
  const about = (path) => result.findings.filter(({ area, title }) => area === 'Private pages' && title.startsWith(`${path} `)).map(({ level }) => level).join();
  assert.deepEqual(['/locked', '/open', '/form', '/speaks', '/moved', '/lang', '/shared', '/api/orders', '/api/no', '/gone'].map((path) => `${path} ${about(path)}`), ['/locked ok', '/open error', '/form ok', '/speaks tip', '/moved ok', '/lang error', '/shared warning,ok', '/api/orders error', '/api/no tip', '/gone skipped']);
  assert.equal(result.code, 1); assert.ok(result.score.total <= 70);
});

test('an app that sends the same page for every address is not called open', async () => {
  const handle = (request, response, url) => { if (toHttps(request, response, url)) return true; if (/\.|^\/$/.test(url.pathname)) return false; response.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>App</title><div id="root"></div><script src="/app.js"></script>'); return true; };
  const result = await secure(() => {}, { handle, args: ['--private', 'orders'] });
  has(result, 'skipped', '/orders gives everyone the same empty app'); assert.equal(result.errors, 0);
});

test('file and line, from the build and from the source', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pwa-audit-'));
  for (const [path, file] of goodFiles()) { const to = join(dir, 'dist', path === '/' ? 'index.html' : path); if (!/\.\w+$/.test(to)) continue; mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, file.body); }
  writeFileSync(join(dir, 'dist', 'sw.js'), "// worker\n\naddEventListener('fetch', () => {});\n");
  mkdirSync(join(dir, 'src', 'node_modules'), { recursive: true });
  writeFileSync(join(dir, 'src', 'install.ts'), "// beforeinstallprompt e.preventDefault()\nlet a: string;\naddEventListener('beforeinstallprompt', (e) => {\n  e.preventDefault();\n});\n");
  writeFileSync(join(dir, 'src', 'node_modules', 'x.js'), 'saved.prompt()');
  writeFileSync(join(dir, 'dist', 'install.js'), '');
  const at = join(dir, 'dist', 'manifest.webmanifest'); writeFileSync(at, JSON.stringify({ ...JSON.parse(readFileSync(at, 'utf8')), file_handlers: [{ action: '/', accept: { 'text/plain': ['.txt'] } }] }, null, 2));
  const result = await run(SCRIPT, [join(dir, 'dist'), '--source', join(dir, 'src'), '--json']);
  const { findings, score } = JSON.parse(result.out);
  const where = (text) => findings.find(({ title }) => title.includes(text))?.where.replaceAll('\\', '/');
  assert.ok(where('answers none')?.endsWith('/dist/sw.js:3'), where('answers none'));
  const held = findings.find(({ title }) => title.includes('install message is held back'));
  assert.equal(held?.level, 'warning', 'with the whole code it is more than a tip'); assert.ok(held.where.replaceAll('\\', '/').endsWith('/src/install.ts:3'), held.where);
  assert.ok(findings.some(({ level, title }) => level === 'warning' && title.includes('opens files')));
  assert.ok(score.notCounted.includes('Security'));
  rmSync(dir, { recursive: true });
});

test('no manifest means a low score, and a wrong option is explained', async () => {
  const result = await secure((f) => f.set('/', { ...f.get('/'), body: f.get('/').body.replace(/<link rel="manifest"[^>]*>/, '') }));
  assert.equal(result.score.areas.Manifest, 0); assert.ok(result.score.total <= 70);
  for (const args of [['--privat', 'x'], ['--private'], ['https://a.example/', 'https://b.example/'], ['.', '--source', './nothing-here']]) { const bad = await run(SCRIPT, args); assert.equal(bad.code, 2, args.join(' ')); assert.ok(bad.err.trim() && !bad.err.includes('    at '), bad.err); }
});
