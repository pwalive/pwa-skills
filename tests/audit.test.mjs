import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
  const pages = { '/login': [200, html('Sign in', '<input type="password">')], '/locked': [401, 'no'], '/forbidden': [403, 'no'], '/open': [200, html('Orders of Ana', 'Three books, sent to Main Street 1')], '/form': [200, html('Welcome', '<form><input name="user"><input type="password"></form>')], '/speaks': [200, html('Welcome', 'Please sign in to see your orders and your address.')], '/moved': [302, '', { Location: '/login' }], '/lang': [302, '', { Location: '/en/lang' }], '/en/lang': [200, html('Orders of Ben', 'Two lamps, sent to Main Street 2')], '/shared': [302, '', { Location: '/login', 'Cache-Control': 'public, max-age=3600' }], '/api/orders': [200, '[{"id":1,"name":"Ana"}]', { 'Content-Type': 'application/json' }], '/api/no': [200, '{"error":"Unauthorized"}', { 'Content-Type': 'application/json' }] };
  const handle = (request, response, url) => { if (toHttps(request, response, url)) return true; const page = pages[url.pathname]; if (!page) return false; response.writeHead(page[0], { 'Content-Type': 'text/html', 'Cache-Control': 'no-store', ...page[2] }).end(page[1]); return true; };
  const result = await secure(() => {}, { handle, args: ['--private', 'locked,forbidden,open,form,speaks,moved,lang,shared,api/orders,api/no,gone'] });
  const about = (path) => result.findings.filter(({ area, title }) => area === 'Private pages' && title.startsWith(`${path} `)).map(({ level }) => level).join();
  assert.deepEqual(['/locked', '/forbidden', '/open', '/form', '/speaks', '/moved', '/lang', '/shared', '/api/orders', '/api/no', '/gone'].map((path) => `${path} ${about(path)}`), ['/locked ok', '/forbidden ok', '/open error', '/form ok', '/speaks error', '/moved ok', '/lang error', '/shared warning,ok', '/api/orders error', '/api/no error', '/gone skipped']);
  assert.equal(result.code, 1); assert.ok(result.score.total <= 70);
});

test('an app that sends the same page for every address is not called open', async () => {
  const handle = (request, response, url) => { if (toHttps(request, response, url)) return true; if (/\.|^\/$/.test(url.pathname)) return false; response.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>App</title><div id="root"></div><script src="/app.js"></script>'); return true; };
  const result = await secure(() => {}, { handle, args: ['--private', 'orders'] });
  has(result, 'skipped', '/orders shows only what other addresses of the site show too'); assert.equal(result.errors, 0);
});

/** Opens the pages like a visitor, and gives the level of each answer. `start` and `none` are the start page and the answer for unknown addresses. */
const visit = async (pages, { start: home, none } = {}) => {
  const answer = (page) => (typeof page === 'string' ? [200, page] : typeof page === 'function' ? [200, page()] : page);
  const handle = (request, response, url) => { if (toHttps(request, response, url)) return true; const page = pages[decodeURIComponent(url.pathname)] ?? (/^\/$|\./.test(url.pathname) ? undefined : none); if (page === undefined) return false; const [status, body, more] = answer(page); response.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...more }).end(body); return true; };
  const names = Object.keys(pages).filter((path) => path !== '/login');
  const result = await secure((files) => { if (home) files.set('/', { ...files.get('/'), body: files.get('/').body.replace('</h1>', () => `</h1>${home}`) }); }, { handle, args: ['--private', names.join()] });
  return { ...result, levels: Object.fromEntries(result.findings.filter(({ area, title }) => area === 'Private pages' && title.startsWith('/')).map(({ level, title }) => [decodeURIComponent(title.split(' ')[0]), level])) };
};
const doc = (title, body, lang = 'en') => `<!doctype html><html lang="${lang}"><title>${title}</title><h1>${title}</h1>${body}</html>`;
const JSON_TYPE = { 'Content-Type': 'application/json' };

test('private pages: what is open to everyone is an error, whatever words are on it', async () => {
  const orders = '<p>Order 5512, two rye loaves, paid with card ending 4471. Order 5519, one plum cake.</p>';
  const pages = {
    '/account': doc('Orders of Anna Berg', `${orders}<h2>Change your password</h2><form><input type="password" name="new"><button>Save</button></form>`),
    '/profile': doc('Anna Berg', '<p>Born 4 May 1988, 12 Mill Lane. Last login: Tuesday at nine.</p>'),
    '/api/me': [200, '{"name":"Anna Berg","card":"4471","last_login":"2026-12-29"}', JSON_TYPE],
    '/mail': doc('Anna Berg', '<form><input type="email" name="email" value="anna@example.com"><input type="password" name="password"></form>'),
    '/orders-and-mail': doc('Your orders', `${orders}<form><input type="email" name="email"><input type="password" name="password"></form>`),
    '/secret': doc('Anna Berg', '<form><input type="password" name="first"><input type="password" name="second"></form>'),
    '/new-password': doc('Anna Berg', '<form><input type="email" name="email"><input type="password" name="pass" autocomplete="new-password"></form>'),
    '/short': '<!doctype html><title>账户</title><h1>王小明</h1><p>余额 12345 元</p>',
    '/export.csv': [200, 'name,card\nAnna,4471\n', { 'Content-Type': 'text/csv' }],
  };
  const result = await visit(pages);
  assert.deepEqual(result.levels, Object.fromEntries(Object.keys(pages).map((path) => [path, 'error']))); assert.equal(result.code, 1);
});

test('private pages: a sign-in on the page itself gets the same answer in every language', async () => {
  const both = (name, secret, button) => `<form method="post"><label>${name} <input name="user"></label><label>${secret} <input type="password" name="pass"></label><button>${button}</button></form>`;
  const link = (text, button) => `<p>${text}</p><form><input type="email"><button>${button}</button></form>`;
  const forms = { '/profile': doc('Welcome', both('User name', 'Password', 'Go')), '/en': doc('Sign in', `${both('User name', 'Password', 'Sign in')}<p>Forgot it? New here? Create an account. © 2026</p>`), '/de': doc('Anmelden', both('Benutzername', 'Kennwort', 'Weiter'), 'de'), '/ja': doc('ログイン', `${both('ユーザー名', 'パスワード', '次へ')}<p>はじめての方は会員登録をお願いします。</p>`, 'ja') };
  const maybe = {
    '/link-en': doc('Sign in', link('Write your email address and we send you a link to open your account.', 'Send')), '/link-de': doc('Anmelden', link('Wir schicken Ihnen einen Link zu Ihrem Konto.', 'Link anfordern'), 'de'), '/link-es': doc('Entrar', link('Escriba su correo y le enviamos un enlace para abrir su cuenta.', 'Enviar'), 'es'), '/link-ar': doc('الدخول', link('اكتب بريدك الإلكتروني وسنرسل لك رابطا لفتح حسابك.', 'أرسل'), 'ar'),
    '/only-a-password': doc('Protected', '<form><input type="password" name="post_password"><button>Open</button></form>'),
    '/new-customers-too': doc('My account', `${both('Name', 'Password', 'Log in')}<form><input type="email" name="email"><input type="password" name="password" autocomplete="new-password"><button>Register</button></form>`),
    '/change': doc('Ana', '<p>Calle Mayor, Sevilla</p><form action="/account/edit"><input type="email" name="email"><input type="password" name="pass"><button>Guardar</button></form>', 'es'),
    '/refresh': '<!doctype html><meta http-equiv="refresh" content="0;url=/login"><p>One moment</p>',
  };
  const result = await visit({ ...forms, ...maybe });
  assert.deepEqual(result.levels, Object.fromEntries([...Object.keys(forms).map((path) => [path, 'ok']), ...Object.keys(maybe).map((path) => [path, 'warning'])]));
  has(result, 'ok', '/en asks for a sign-in (it shows a form with a name and a password, and little else)'); assert.equal(result.code, 0, 'a warning only fails with --strict');
});

test('private pages: a box that every page has is no sign-in, and a site that shows only its sign-in is closed', async () => {
  const box = '<form action="/login"><input name="user"><input type="password" name="pass"></form>'; const news = '<form><input type="email" name="news"></form>';
  const open = await visit({ '/account': doc('Anna Berg', `${box}<p>Two rye loaves, sent to Mill Lane.</p>`), '/letters': doc('Letters to Ben', `<p>Dear Ben, the loaves are ready.</p>${news}`) }, { start: box + news });
  assert.deepEqual(open.levels, { '/account': 'error', '/letters': 'error' });
  const door = `<!doctype html><title>Sign in</title><h1>Sign in to Notebook</h1>${box}`;
  const handle = (request, response, url) => { if (toHttps(request, response, url)) return true; if (/\./.test(url.pathname)) return false; response.writeHead(200, { 'Content-Type': 'text/html', ...GOOD }).end(door); return true; };
  const closed = await secure(() => {}, { handle, args: ['--private', '/,orders'] });
  assert.deepEqual(closed.findings.filter(({ area, level }) => area === 'Private pages' && level !== 'skipped').map(({ level, title }) => `${level} ${title.split(' ')[0]}`), ['ok /', 'ok /orders']);
});

test('private pages: an empty app is only called so after a comparison, and data in its scripts counts', async () => {
  let count = 0; const token = () => { count += 1; return `${count}a9Zk3LmQ7xT2vB8nR5cW1yH6`; };
  const shell = (data = '{"user":null}') => () => `<!doctype html><title>App</title><meta name="csrf-token" content="${token()}"><noscript>Please turn on JavaScript.</noscript><div id="root"></div><script nonce="${token()}">window.DATA = ${data}; window.ray = '${token()}'; window.time = '${Date.now()}';</script>`;
  const pages = { '/orders': shell(), '/leak': shell('{"user":{"name":"Anna Berg"}}'), '/leak-too': () => `<!doctype html><title>App</title><div id="root" data-page="{&quot;name&quot;:&quot;Anna Berg&quot;}"></div>`, '/other': '<!doctype html><title>App</title><p>Anna</p>', '/api/session': [200, '{"user":null,"signedIn":false,"list":[]}', JSON_TYPE], '/api/list': [200, '[]', JSON_TYPE], '/api/empty': [200, ''], '/busy': [429, 'Slow down please, this text is longer than thirty letters.'] };
  const result = await visit(pages, { none: shell() });
  assert.deepEqual(result.levels, { '/orders': 'skipped', '/leak': 'error', '/leak-too': 'error', '/other': 'error', '/api/session': 'skipped', '/api/list': 'skipped', '/api/empty': 'skipped', '/busy': 'skipped' });
  assert.ok(!result.findings.some(({ level, area }) => level === 'ok' && area === 'Private pages'), 'nothing here was proven');
  const start = await secure((files) => { files.set('/', { ...files.get('/'), body: files.get('/').body.replace('Home', 'Orders of Ana') }); }, { args: ['--private', '/'] }); has(start, 'error', '/ opens without a sign-in');
});

test('private pages: a sign-in with the data of a person in its scripts is not called safe', async () => {
  const form = '<form method="post"><label>Email <input type="email" name="email"></label><label>Password <input type="password" name="password"></label><button>Sign in</button></form>';
  const page = (more) => doc('Sign in', form + more); const script = (text) => page(`<script>${text}</script>`);
  const leaks = {
    '/json': page('<script id="__NEXT_DATA__" type="application/json">{"props":{"user":{"name":"Anna Berg","street":"Mill Lane","city":"Hamburg"}}}</script>'),
    '/escaped': script('self.__next_f.push([1,"5:{\\"name\\":\\"Anna Berg\\",\\"street\\":\\"Mill Lane\\",\\"city\\":\\"Hamburg\\"}"])'),
    '/object': script("const me = { name: 'Anna Berg', street: 'Mill Lane', city: 'Hamburg' };"),
    '/number': script('window.me = {"card":"4471"}'),
    '/attribute': doc('Sign in', `<div data-user='{"name":"Anna Berg","street":"Mill Lane","city":"Hamburg"}'>${form}</div>`),
  };
  // Settings, tokens and the code of a normal sign-in page.
  const fine = {
    '/options': page('<script type="application/json">{"csrfToken":"8f2d9a7c1b","providers":{"google":{"name":"Google","type":"oauth"}},"page":"/login","year":"2026"}</script>'),
    '/code': script("const box = document.getElementById('toggle'); box?.addEventListener('click', () => { const field = document.querySelector('input[name=password]'); field.type = field.type === 'password' ? 'text' : 'password'; box.textContent = field.type === 'text' ? 'Hide' : 'Show'; }); fetch('/session', { method: 'POST', mode: 'same-origin', headers: { 'Content-Type': 'application/json' } });"),
  };
  const result = await visit({ ...leaks, ...fine });
  assert.deepEqual(result.levels, Object.fromEntries([...Object.keys(leaks).map((path) => [path, 'warning']), ...Object.keys(fine).map((path) => [path, 'ok'])]));
  has(result, 'warning', '/json shows a sign-in, but there is more in its scripts');
});

test('private pages: long choices are no other text, and a page that leads to the sign-in later is open until then', async () => {
  const names = ['Arabic', 'Bulgarian', 'Catalan', 'Czech', 'Danish', 'Dutch', 'English', 'Estonian', 'Finnish', 'French', 'Galician', 'German', 'Greek', 'Hebrew', 'Hungarian', 'Italian', 'Japanese', 'Korean', 'Latvian', 'Lithuanian', 'Norwegian', 'Polish', 'Portuguese', 'Romanian', 'Russian', 'Serbian', 'Slovak', 'Spanish', 'Swedish', 'Turkish'];
  const choice = `<select name="choice">${names.map((name, i) => `<option>${name} ${[...name].reverse().join('')} land${name} (+${300 + i})</option>`).join('')}</select>`;
  const later = (seconds) => `<!doctype html><title>Anna Berg</title><meta http-equiv="refresh" content="${seconds}; URL='/login?reason=timeout'"><p>Mill Lane, Hamburg</p>`;
  const login = '<form><input name="user"><input type="password" name="pass"><button>Sign in</button></form>';
  const pages = {
    '/languages': [doc('Sign in', `<form>${choice}</form>${login}<footer>(c) 2015-2026 Notebook</footer>`), 'ok'],
    '/countries': [doc('Sign in', `<form>${choice}<input type="tel" name="phone"><button>Send a code</button></form>`), 'warning'],
    '/not-closed': [doc('Orders', `${login}<select><option>${names.map((name) => `${name} Berg, ${name} Street`).join(', ')}, order 5512, order 5519`), 'error'],
    '/now': [later(0), 'warning'], '/later': [later(900), 'error'],
    '/note': [doc('Anna Berg', '<form><input name="email"><textarea name="note">Allergic to pollen</textarea><input type="password" name="pass"></form>'), 'error'],
    '/orders.xml': [[200, '<?xml version="1.0"?><orders><order item="Rye loaf" buyer="Anna Berg"/></orders>', { 'Content-Type': 'application/xml' }], 'error'],
  };
  const result = await visit(Object.fromEntries(Object.entries(pages).map(([path, [page]]) => [path, page])));
  assert.deepEqual(result.levels, Object.fromEntries(Object.entries(pages).map(([path, [, level]]) => [path, level])));
});

test('private pages: a redirect to the sign-in that carries the whole page with it', async () => {
  const words = Array.from({ length: 60 }, (_, i) => `${'abcdefgh'[i % 8]}${'aeiou'[i % 5]}${'klmnprst'[i >> 3]}`).join(' ');
  const pages = {
    '/leak': [302, doc('Orders of Anna', `<p>${words}</p>`), { Location: '/login' }], '/leak/': [302, doc('Orders of Anna', `<p>${words}</p>`), { Location: '/login' }], '/slash': [301, '', { Location: '/leak/' }], '/elsewhere': [302, doc('Orders of Anna', `<p>${words}</p>`), { Location: 'https://accounts.example.net/' }],
    '/nginx': [302, '<html><head><title>302 Found</title></head><body><center><h1>302 Found</h1></center><hr><center>nginx/1.25.3</center></body></html>', { Location: '/login' }], '/empty': [302, '', { Location: '/login' }],
    '/login': doc('Sign in', `<p>${words}</p>`),
  };
  const result = await visit(pages);
  assert.deepEqual(result.levels, { '/leak': 'warning', '/leak/': 'warning', '/slash': 'warning', '/elsewhere': 'warning', '/nginx': 'ok', '/empty': 'ok' }); has(result, 'warning', '/slash leads to a sign-in, but the server sends a whole page together with the redirect');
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

/** Writes a site as a build folder. `edit` changes the text of each file. */
const build = (edit = (text) => text, more = {}) => {
  const dir = mkdtempSync(join(tmpdir(), 'pwa-audit-'));
  const files = [...goodFiles()].filter(([path]) => path === '/' || /\.\w+$/.test(path)).map(([path, { body }]) => [path === '/' ? 'dist/index.html' : `dist${path}`, typeof body === 'string' ? edit(body, path) : body]);
  for (const [path, body] of [...files, ...Object.entries(more)]) { if (body === null) { rmSync(join(dir, path)); continue; } mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), body); }
  return { dir, dist: join(dir, 'dist'), end: () => rmSync(dir, { recursive: true }) };
};
const folderAudit = async (...args) => { const { code, out, err } = await run(SCRIPT, [...args, '--json']); return { code, err, ...(out ? JSON.parse(out) : {}) }; };
const bad = ({ findings }) => findings.filter(({ level }) => ['error', 'warning'].includes(level)).map(({ level, title }) => `${level} ${title}`);

test('links start from <base href>, as in a browser', async () => {
  const relative = (text) => text.replaceAll('="/', '="');
  const german = async (head) => { const site = await start(goodFiles()); const home = site.files.get('/'); site.files.set('/de/', { ...home, body: relative(home.body).replace('<head>', `<head>${head}`).replace("from '/register.js'", "from './register.js'") }); const { out } = await run(SCRIPT, [`${site.url}/de/`, '--json']); await site.stop(); return JSON.parse(out); };
  assert.equal((await german('<base href="/">')).errors, 0); assert.equal((await german('<base target="_self"><base href="../"><base href="/nowhere/">')).errors, 0, 'the first one with an address counts');
  for (const head of ['', '<!-- <base href="/"> -->', "<script>const text = '<base href=\"/\">';</script>", '<base href="data:text/html,x">']) has(await german(head), 'error', 'The manifest does not load (404)');
});

test('a build for a folder of the site is checked in that folder', async () => {
  const shop = (text, path) => (path === '/manifest.webmanifest' ? text.replaceAll('": "/', '": "/shop/') : path === '/' || path.endsWith('.html') ? text.replace(/(="|from ')\//g, '$1/shop/') : text);
  const good = build(shop); const result = await folderAudit(good.dist);
  assert.deepEqual([result.code, result.errors, result.notes.length], [0, 0, 1], JSON.stringify(result.findings, null, 1)); assert.match(result.notes[0], /\/shop\/.*--base/); has(result, 'ok', '/shop/sw.js was found');
  assert.match((await run(SCRIPT, [good.dist])).out, /^PWA check of .*\n\nNOTE {2}The addresses in this build begin with \/shop\//); assert.match((await run(SCRIPT, [good.dist, '--markdown'])).out, /\*\*Note:\*\* The addresses in this build/);
  const wrong = await folderAudit(good.dist, '--base', 'store'); has(wrong, 'error', 'The manifest does not load (404)'); assert.match(wrong.findings.find(({ title }) => title.startsWith('The manifest')).fix, /\/shop\/manifest\.webmanifest is outside of \/store\//); good.end();
  // One file is really missing: it is named by its place on the disk, and the port of the check is nowhere.
  const lost = build(shop, { 'dist/manifest.webmanifest': null }); const gone = await run(SCRIPT, [lost.dist]); assert.equal(gone.code, 1);
  assert.match(gone.out, /Fix: Check \S*\/dist\/manifest\.webmanifest\./); assert.ok(!gone.out.includes('127.0.0.1'), gone.out); lost.end();
  const outside = build((text, path) => (path === '/manifest.webmanifest' ? shop(text, path).replace('"scope": "/shop/"', '"scope": "/other/"') : shop(text, path))); const away = await folderAudit(outside.dist); has(away, 'error', 'redirects out of the app to /shop/'); assert.ok(!JSON.stringify(away.findings).includes('127.0.0.1')); outside.end();
  const angular = build((text, path) => (path === '/' ? text.replaceAll('="/', '="').replace('<head>', '<head><base href="/shop/">').replace("from '/register.js'", "from './register.js'") : shop(text, path))); assert.equal((await folderAudit(angular.dist)).errors, 0); angular.end();
  // Written by hand for a repository page: only the manifest and the script name the folder.
  const hand = build((text, path) => (path === '/manifest.webmanifest' ? shop(text, path) : path === '/' || path.endsWith('.html') ? text.replace(/="\//g, '="').replace("from '/", "from './") : text)); const repo = await folderAudit(hand.dist); assert.deepEqual([repo.errors, repo.notes.length], [0, 1], JSON.stringify(bad(repo))); hand.end();
  for (const text of ['{ not json', '[]', 'null', '{"start_url":5,"icons":{"src":"/shop/a.png"}}']) { const odd = build(undefined, { 'dist/manifest.webmanifest': text }); const answer = await folderAudit(odd.dist); assert.equal(answer.code, 1, text); assert.deepEqual(answer.notes, [], text); odd.end(); }
  // Relative addresses fit into every folder.
  const anywhere = build((text, path) => (path === '/manifest.webmanifest' ? text.replaceAll('": "/', '": "./') : path === '/' || path.endsWith('.html') ? text.replace(/="\//g, '="./').replace("from '/", "from './") : text));
  for (const args of [[], ['--base', '/shop/'], ['--base', 'my/shop']]) { const free = await folderAudit(anywhere.dist, ...args); assert.deepEqual([free.errors, free.notes], [0, []], args.join(' ')); } anywhere.end();
});

test('a normal build gets no note, also when all its files are in one folder', async () => {
  const plain = build(); assert.deepEqual((await folderAudit(plain.dist)).notes, []); plain.end();
  const dir = build(undefined, Object.fromEntries([...goodFiles()].filter(([path]) => /\.\w+$/.test(path)).map(([path, { body }]) => [`dist/assets${path}`, body])));
  writeFileSync(join(dir.dist, 'index.html'), readFileSync(join(dir.dist, 'index.html'), 'utf8').replace(/="\//g, '="/assets/')); const { notes, code } = await folderAudit(dir.dist); dir.end(); assert.deepEqual([notes, code], [[], 0]);
});

test('a project in place of its finished build is named at the top', async () => {
  const site = Object.fromEntries([...goodFiles()].filter(([path]) => /\.\w+$/.test(path)).map(([path, { body }]) => [`public${path}`, body])); const index = goodFiles().get('/').body;
  const vite = build(undefined, { ...site, 'index.html': index, 'package.json': '{"scripts":{"build":"vite build"}}' });
  let { notes } = await folderAudit(vite.dir); assert.equal(notes.length, 1); assert.match(notes[0], /looks like a project.*package\.json.*\/dist instead/); assert.match((await run(SCRIPT, [vite.dir])).out, /^PWA check of .*\n\nNOTE {2}This folder looks like a project/); assert.deepEqual((await folderAudit(vite.dist)).notes, []); vite.end();
  const other = build(undefined, { ...site, 'index.html': index }); ({ notes } = await folderAudit(other.dir)); assert.match(notes[0], /its manifest is in the folder public/); other.end();
  // A site without a build can have a package.json for its tests.
  const ready = build(undefined, { 'dist/package.json': '{"scripts":{"test":"node --test"}}' }); assert.deepEqual((await folderAudit(ready.dist)).notes, []); ready.end();
});

test('scripts and styles that the page asks for and a browser does not use', async () => {
  const lines = (result) => bad(result).filter((line) => /so a part of the page/.test(line)).sort();
  const js = (body, type = 'text/javascript', headers = {}) => ({ type, body, headers }); const nosniff = { 'X-Content-Type-Options': 'nosniff' };
  const broken = await secure((f) => {
    for (const [path, file] of [['/plain.js', js('var a')], ['/module.js', js('var a', 'text/plain')], ['/strict.js', js('var a', 'text/plain', nosniff)], ['/plain.css', js('p{}', 'text/plain')], ['/app.js', js('<!doctype html><title>App</title>', 'text/html')], ['/crash.js', { ...js(''), status: 500 }]]) f.set(path, file);
    inPage(f, '<script src="/gone.js?v=geheim"></script><script src="/plain.js"></script><script type="module" src="/module.js"></script><script src="/strict.js"></script><link rel="stylesheet" href="/plain.css"><link rel="stylesheet" href="/gone.css"><script src="/app.js"></script><script src="/crash.js"></script>');
  });
  assert.deepEqual(lines(broken), ['/app.js is a web page and not a script, so a part of the page may not work.', '/crash.js does not load (500), so a part of the page may not work.', '/gone.css does not load (404), so a part of the page may look wrong.', '/gone.js does not load (404), so a part of the page may not work.', '/module.js is sent as text/plain, and browsers refuse that, so a part of the page may not work.', '/plain.css is sent as text/plain, and browsers refuse that, so a part of the page may look wrong.', '/strict.js is sent as text/plain, and browsers refuse that, so a part of the page may not work.'].map((line) => `warning ${line}`));
  assert.equal(broken.code, 0); assert.ok(broken.score.areas.Page < 50); assert.ok(!JSON.stringify(broken).includes('geheim'));
  // Everything here works in a browser, or the browser never asks for it.
  const fine = await secure((f) => {
    for (const [path, file] of [['/old-type.js', js('var a', 'application/x-javascript; charset=utf-8')], ['/text.js', js('var a', 'text/plain')], ['/no-type.css', { ...js('p{}'), type: '' }], ['/guarded.js', { ...js('no'), status: 403 }]]) f.set(path, file);
    inPage(f, `<script src="/old-type.js"></script><script src="/text.js"></script><link rel="stylesheet" href="/no-type.css"><script src="/guarded.js"></script><script src="/legacy.js" nomodule></script><script type="text/template" src="/row.html"></script><script type="text/plain" src="/after-consent.js"></script><noscript><link rel="stylesheet" href="/no.css"></noscript><template><script src="/later.js"></script></template><link rel="alternate stylesheet" href="/dark.css"><!-- <script src="/comment.js"></script> --><script>const row = '<script src="/text-only.js">';</script>`);
  });
  assert.deepEqual(bad(fine), []); assert.equal(fine.score.total, 100);
  const dir = build((text, path) => (path === '/' ? text.replace('</body>', '<script type="module" src="/main.tsx"></script><script src="/gone.js"></script></body>') : text), { 'dist/main.tsx': 'let a' }); assert.deepEqual(lines(await folderAudit(dir.dist)), ['warning /gone.js does not load (404), so a part of the page may not work.'], 'the server of a finished site sets the types'); dir.end();
  // The host adds these files, so a build cannot have them. On the live site they are checked like all others.
  const added = '<script defer src="/_vercel/insights/script.js"></script><script src="/__/firebase/init.js"></script><script src="/cdn-cgi/scripts/a/email-decode.min.js"></script><script src="/.netlify/scripts/rum"></script>';
  const umlaut = build((text, path) => (path === '/' ? text.replace('</body>', '<script src="/größe 2.js"></script></body>') : text)); assert.match((await folderAudit(umlaut.dist)).findings.find(({ title }) => /so a part of the page/.test(title)).fix, /\/dist\/größe 2\.js\./, 'the name as it is on the disk'); umlaut.end();
  const hosted = build((text, path) => (path === '/' ? text.replace('</body>', `${added}</body>`) : text)); assert.deepEqual(lines(await folderAudit(hosted.dist)), []); hosted.end();
  assert.equal(lines(await secure((f) => inPage(f, added))).length, 4);
});

test('with --source, the same line is named in the source', async () => {
  const worker = '// mine\n\naddEventListener(\'fetch\', () => {});\n'; const dir = build(undefined, { 'dist/sw.js': worker, 'src/sw.js': `// one more line\n${worker}`, 'src/other.js': worker, 'src/index.html': goodFiles().get('/').body.replace('lang="en"', '').replace('<head>', '\n<head>') });
  writeFileSync(join(dir.dist, 'index.html'), goodFiles().get('/').body.replace('lang="en"', ''));
  const where = (result, text) => result.findings.find(({ title }) => title.includes(text)).where.replaceAll('\\', '/');
  const both = await folderAudit(dir.dist, '--source', join(dir.dir, 'src')); assert.match(where(both, 'answers none'), /\/src\/sw\.js:4$/);
  writeFileSync(join(dir.dir, 'src/sw.js'), 'import "./built.js";\n'); assert.match(where(await folderAudit(dir.dist, '--source', join(dir.dir, 'src')), 'answers none'), /\/dist\/sw\.js:3$/, 'the line is not there, so the build is named');
  assert.match(where(await folderAudit(dir.dist), 'answers none'), /\/dist\/sw\.js:3$/); assert.ok(existsSync(join(dir.dir, 'src/other.js'))); dir.end();
  // Another file of the same name can hold the same line. In doubt the build is named.
  const home = goodFiles().get('/').body.replace('<html lang="en">', '\n<html>\n'); const mail = '<!doctype html>\n<html>\n<p>Mail</p></html>'; const language = (result) => where(result, 'does not say its language');
  const many = build(undefined, { 'dist/index.html': home, 'src/index.html': home, 'src/emails/index.html': mail }); assert.match(language(await folderAudit(many.dist, '--source', join(many.dir, 'src'))), /\/src\/index\.html:2$/);
  rmSync(join(many.dir, 'src/index.html')); assert.match(language(await folderAudit(many.dist, '--source', join(many.dir, 'src'))), /\/dist\/index\.html:2$/); many.end();
  const two = build(undefined, { 'dist/sw.js': worker, 'src/a/sw.js': worker, 'src/b/sw.js': worker }); assert.match(where(await folderAudit(two.dist, '--source', join(two.dir, 'src')), 'answers none'), /\/dist\/sw\.js:3$/);
  rmSync(join(two.dir, 'src/b/sw.js')); assert.match(where(await folderAudit(two.dist, '--source', two.dir), 'answers none'), /\/src\/a\/sw\.js:3$/); two.end();
});

test('--help, wrong options and a site that does not answer', async () => {
  for (const flag of ['--help', '-h']) { const { code, out } = await run(SCRIPT, [flag]); assert.equal(code, 0); for (const option of ['--source', '--private', '--base', '--strict', '--markdown', '--json', '--help']) assert.ok(out.includes(option), option); assert.ok(!out.includes('.mjs'), 'the command pwa-skills shows it too'); }
  const unknown = await run(SCRIPT, ['--pages', 'menu']); assert.equal(unknown.code, 2); assert.match(unknown.err, /^I do not know "--pages"\.\n[\s\S]*--private account,orders/); assert.match((await run(SCRIPT, [])).err, /--source/);
  const site = await start(); await site.stop(); const down = await run(SCRIPT, [`${site.url}/`]); assert.equal(down.code, 2); assert.match(down.err, /Nobody answers at this address\. Is the server running\? \(ECONNREFUSED\)/);
  assert.match((await run(SCRIPT, ['localhost:3000'])).err, /begins with https:\/\/ or http:\/\//);
  assert.match((await run(SCRIPT, ['https://a.example/', '--base', '/shop/'])).err, /whole address/); assert.match((await run(SCRIPT, ['.', '--base', 'C:/Program Files/Git/shop/'])).err, /--base shop\//);
});

test('no manifest means a low score, and a wrong option is explained', async () => {
  const result = await secure((f) => f.set('/', { ...f.get('/'), body: f.get('/').body.replace(/<link rel="manifest"[^>]*>/, '') }));
  assert.equal(result.score.areas.Manifest, 0); assert.ok(result.score.total <= 70);
  for (const args of [['--privat', 'x'], ['--private'], ['https://a.example/', 'https://b.example/'], ['.', '--source', './nothing-here']]) { const bad = await run(SCRIPT, args); assert.equal(bad.code, 2, args.join(' ')); assert.ok(bad.err.trim() && !bad.err.includes('    at '), bad.err); }
});

test('private pages: an answer that turns people away and still carries a page or data of a person', async () => {
  const html = (body) => `<!doctype html><title>Shop</title><body>${body}`; const to = (location, type) => ({ Location: location, ...(type && JSON_TYPE) });
  const ana = html('<h1>Account of Ana Acorn</h1><p>Address: 1 Acorn Alley, 12345 Oaktown. Telephone 555 0100</p>'); const ann = html('Hello Ann Miller, Your address: 12 Main Street, 8001 Zurich, Phone 079 555 12 34, Born 4 May 1980, Order 4711: Blood pressure pills, 2 boxes, 99 Euro');
  const data = '{"name":"Ana Berg","street":"Mill Lane 4","card":"4471"}'; const login = '<form action="/login"><input name="user"><input type="password" name="pass"><button>Weiter</button></form>'; const nav = '<nav><a href="/">Start</a><a href="/lamps">Lampen</a><a href="/chairs">Stühle</a><a href="/help">Hilfe</a></nav>';
  const leaks = {
    '/redirect': [302, ann, to('/login')], '/lines': [302, html('<p>Order 4711: two boxes for Ann</p>'.repeat(30)), to('/login')], '/json': [302, data, to('/login', true)], '/away': [302, data, to('https://accounts.example.net/', true)], '/home': [302, ann, to('/')], '/form': [302, ann, to('/welcome')],
    '/401': [401, ana], '/403': [403, `${html('<p>Please sign in first.</p>')}${ana}`], '/401-form': [401, `${ana}${login}`], '/401-json': [401, `{"error":"no session","user":${data}}`, JSON_TYPE], '/401-list': [401, '{"items":[{"product":"Rye loaf","buyer":"Anna Berg"}]}', JSON_TYPE], '/401-titles': [401, '{"error":"login","notes":[{"id":1,"title":"Blood test at Doctor Weber"},{"id":2,"title":"Rent for Ana Berg"}]}', JSON_TYPE], '/401-documents': [401, '{"error":"login","documents":[{"id":1,"title":"Blood test at Doctor Weber"},{"id":2,"title":"Rent for Ana Berg"}]}', JSON_TYPE], '/401-doctor': [401, '{"doctor":"Weber","documents":["Blood test","Rent"],"patient":"Ana Berg"}', JSON_TYPE], '/401-field': [401, html('<form><input name="street" value="Mill Lane"></form>')],
  };
  const fine = {
    '/docs': [401, '{"message":"Bad credentials","documentation_url":"https://docs.example.com/rest/4711","docs":"https://docs.example.com/sign-in/2026"}', JSON_TYPE],
    '/found': [302, 'Found. Redirecting to /login', to('/login')], '/moved': [302, '<!doctype html><title>Redirecting...</title><h1>Redirecting...</h1><p>You should be redirected automatically to the target URL: <a href="/login?next=/orders/5512">/login?next=/orders/5512</a>. If not, click the link.', to('/login?next=/orders/5512')],
    '/apache': [302, '<!DOCTYPE HTML PUBLIC "-//IETF//DTD HTML 2.0//EN"><html><head><title>302 Found</title></head><body><h1>Found</h1><p>The document has moved <a href="/login">here</a>.</p><hr><address>Apache/2.4.41 (Ubuntu) Server at shop.example Port 8443</address></body></html>', to('/login')],
    '/symfony': [302, '<!DOCTYPE html><html><head><meta charset="UTF-8"/><meta http-equiv="refresh" content="0;url=\'/anmelden\'"/><title>Redirecting to /anmelden</title></head><body>Redirecting to <a href="/anmelden">/anmelden</a>.</body></html>', to('/login')], '/json-to': [302, '{"message":"Unauthenticated.","redirect":"/login"}', to('/login', true)],
    '/whole': [302, 'Found. Redirecting to http://127.0.0.1:54321/login', to('http://127.0.0.1:54321/login')], '/oauth': [302, '<p>Found. Redirecting to https://login.example.net/authorize?client_id=482913&amp;state=99887766&amp;redirect_uri=x</p>', to('https://login.example.net/authorize?client_id=482913&state=99887766&redirect_uri=x')],
    '/support': [401, '{"message":"Unauthorized","statusCode":401,"support":"+49 30 1234567","company":"Acme"}', JSON_TYPE], '/ways': [401, '{"ok":false,"supportedMethods":["password","google"],"minVersion":"2.3.0","maxAttempts":500,"providers":[{"id":1,"title":"Google"},{"id":2,"title":"Apple"}]}', JSON_TYPE], '/salesforce': [401, '[{"message":"Session expired or invalid","errorCode":"INVALID_SESSION_ID"}]', JSON_TYPE],
    '/plain': [401, 'Unauthorized'], '/nav': [401, html(`${nav}<main><h1>Bitte melden Sie sich an</h1><p>Diese Seite ist nur für Kunden. Fragen? Rufen Sie uns an: 0800 123 456, Mo bis Fr 9:00 bis 17:00.</p>${login}</main><footer>© 2026 Lampenladen</footer>`)],
    '/prices': [401, html(`<h1>Members only</h1><p>Free delivery from 100 euros, or €4.90. A year costs $1,200. Call 030 1234567, Monday to Friday 9:00-17:00.</p>${login}`)],
    '/spring': [401, '{"timestamp":"2026-12-31T10:00:00.000+00:00","status":401,"error":"Unauthorized","message":"Full authentication is required to access this resource","path":"/spring"}', JSON_TYPE], '/problem': [403, '{"type":"https://tools.ietf.org/html/rfc7235#section-3.1","title":"Unauthorized","status":403,"traceId":"00-1bd3a2-77-00"}', JSON_TYPE], '/google': [401, '{"error":{"code":401,"message":"Request had invalid credentials.","status":"UNAUTHENTICATED","details":[{"reason":"CREDENTIALS_MISSING","domain":"example.com","service":"shop"}]}}', JSON_TYPE], '/boom': [401, '{"name":"UnauthorizedError","code":4010,"scopes":["read","write"],"retryAfter":3600}', JSON_TYPE],
    '/blocked': [403, html('<h1>Sorry, you have been blocked</h1><h2>You are unable to access shop.example</h2><h2>Why have I been blocked?</h2><p>This website is using a security service to protect itself from online attacks. The action you just performed triggered the security solution. There are several actions that could trigger this block including submitting a certain word or phrase, a SQL command or malformed data.</p><h2>What can I do to resolve this?</h2><p>You can email the site owner to let them know you were blocked. Please include what you were doing when this page came up and the Cloudflare Ray ID found at the bottom of this page.</p><p>Cloudflare Ray ID: <b>8f2a9c1b2d3e4f50</b> Your IP: 203.0.113.77 Performance and security by Cloudflare</p>')],
    '/iis': [401, html('<h1>401.2 - Unauthorized: Access is denied due to server configuration</h1><p>Time: 2026-12-31 10:22:33. Reference number 18.2e3f</p>')], '/script': [403, html(`<h1>Kein Zutritt</h1><script>window.page = {"props":{"statusCode":403},"page":"/_error","buildId":"a8Zk3LmQ7xT2vB8n"}</script>`)],
  };
  const result = await visit({ ...leaks, ...fine, '/login': doc('Sign in', login), '/welcome': doc('Willkommen', login) });
  assert.deepEqual(result.levels, Object.fromEntries([...Object.keys(leaks).map((path) => [path, 'warning']), ...Object.keys(fine).map((path) => [path, 'ok']), ['/welcome', 'ok']]));
  has(result, 'warning', '/redirect leads to a sign-in, but the server sends a whole page together with the redirect'); has(result, 'warning', '/json leads to a sign-in, but the server sends data together with the redirect'); has(result, 'warning', '/401 answers with status 401, but the server sends a whole page together with it'); assert.ok(!/Ana|Mill Lane|4471/.test(JSON.stringify(result.findings)));
});

test('private pages: one that is the start page itself is judged by its content', async () => {
  const orders = doc('Orders of Ana Berg', '<p>Two rye loaves, card ending 4471</p>'); const login = doc('Anmelden', '<form><input name="user"><input type="password" name="pass"><button>Weiter</button></form>', 'de');
  const go = async (pages, from, names) => { const site = await start(undefined, (request, response, url) => { const page = pages[url.pathname]; if (!page) return false; response.writeHead(page.to ? 301 : 200, { 'Content-Type': 'text/html', ...(page.to && { Location: page.to }) }).end(page.to ? '' : page); return true; }); const { out, code, err } = await run(SCRIPT, [site.url + from, '--private', names, '--json']); await site.stop(); return [code, JSON.parse(out || err).findings.filter(({ area, title }) => area === 'Private pages' && title.startsWith('/')).map(({ level, title }) => `${level} ${title}`)]; };
  assert.deepEqual(await go({ '/konto': { to: '/konto/' }, '/konto/': orders }, '/konto', '/konto'), [1, ['error /konto opens without a sign-in.']]);
  assert.deepEqual(await go({ '/': { to: '/en/' }, '/en/': orders, '/konto': { to: '/en/konto/' }, '/en/konto/': orders }, '/', '/'), [1, ['error / opens without a sign-in.']]);
  assert.deepEqual((await go({ '/konto': { to: '/en/konto/' }, '/en/konto/': orders }, '/en/konto/', '/konto'))[1], ['error /konto opens without a sign-in.']);
  assert.match((await go({ '/konto': { to: '/konto/' }, '/konto/': login }, '/konto', '/konto'))[1][0], /^ok \/konto asks for a sign-in \(it shows a form/);
  assert.deepEqual((await go({ '/orders': { to: '/en/' }, '/': { to: '/en/' }, '/en/': orders }, '/', '/orders'))[1], ['ok /orders leads to the start page and shows nothing itself.'], 'another page that only leads there');
  // The same page in a folder with a word for a sign-in is still that page. A real sign-in in this folder is one.
  assert.deepEqual((await go({ '/profile': { to: '/auth/profile' }, '/auth/profile': orders, '/team': { to: '/auth/login' }, '/auth/login': login, '/mine': { to: '/sso/mine' }, '/sso/mine': login }, '/auth/login', '/profile,/team,/mine'))[1].map((text) => text.split(' (')[0]).sort(), ['error /profile opens without a sign-in.', 'ok /mine asks for a sign-in', 'ok /team asks for a sign-in']);
});

test('private pages: --private can be written twice, a session in the path stays hidden, and /blog-in-depth is no sign-in', async () => {
  const orders = doc('Orders of Ana Berg', '<p>Two rye loaves, card ending 4471</p>');
  const site = await start(undefined, (request, response, url) => { const [status, body, more] = { '/account': [200, orders], '/orders': [401, ''], '/mine': [302, '', { Location: '/blog-in-depth/ana' }], '/blog-in-depth/ana': [200, orders], '/basket': [302, '', { Location: '/userlogin;jsessionid=GEHEIM456' }], '/userlogin;jsessionid=GEHEIM456': [200, 'Go'] }[url.pathname] || []; if (!status) return false; response.writeHead(status, { 'Content-Type': 'text/html', ...more }).end(body); return true; });
  const { out } = await run(SCRIPT, [`${site.url}/`, '--private', 'account,mine', '--json', '--private', 'orders,basket']); await site.stop();
  assert.deepEqual(JSON.parse(out).findings.filter(({ area, title }) => area === 'Private pages' && title.startsWith('/')).map(({ level, title }) => `${level} ${title}`).sort(), ['error /account opens without a sign-in.', 'error /mine opens without a sign-in.', 'ok /basket asks for a sign-in (it leads to /userlogin;jsessionid=[hidden]).', 'ok /orders asks for a sign-in (status 401).']);
});

test('our own worker: a missing offline page is an error, a wrong name on the list too when nothing installs', async () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'); const template = read('skills/pwa-service-worker/assets/sw.js'); const said = ({ findings }) => findings.filter(({ area, level }) => area === 'Service worker' && ['error', 'warning'].includes(level)).map(({ level, title, where }) => `${level} ${title} | ${where.replaceAll('\\', '/').replace(/^.*\/dist\//, '')}`);
  const list = (entries) => template.replace('const PUBLIC = [];', `const PUBLIC = [${entries}];`); const line = template.split('\n').findIndex((text) => text.startsWith('const PUBLIC')) + 1; const at = template.split('\n').findIndex((text) => text.startsWith('const OFFLINE_URL')) + 1;
  const old = "/*! pwa-skills: pwa-service-worker/sw.js 1.0.0 */\nconst OFFLINE_URL = '/offline.html';\nconst PRECACHE = [OFFLINE_URL, '/', '/register.js'];\nself.addEventListener('install', (event) => {\n  event.waitUntil(caches.open('a').then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })))));\n});\naddEventListener('activate', (event) => event.waitUntil(caches.delete('b')));\naddEventListener('fetch', (event) => event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE_URL))));\n";
  const never = 'so the service worker never installs.'; const left = 'so it is not saved, and pages that need it may not work offline.';
  const inFolder = async (worker, more) => { const dir = build(undefined, { 'dist/sw.js': worker, ...more }); const result = await folderAudit(dir.dist); dir.end(); return [result.code, said(result)]; }; const gone = { 'dist/offline.html': null };
  assert.deepEqual(await inFolder(list("'./', './?source=pwa', 'register.js'")), [0, []]); assert.deepEqual(await inFolder(old), [0, []]);
  assert.deepEqual(await inFolder(list("'./', 'ap.js', 'style.css'")), [0, [`warning ap.js does not load (404), ${left} The same for style.css. | sw.js:${line}`]]);
  assert.deepEqual(await inFolder(template, gone), [1, [`error offline.html does not load (404), ${never} | sw.js:${at}`]]);
  assert.deepEqual(await inFolder(old, gone), [1, [`error /offline.html does not load (404), ${never} | sw.js:2`]]); assert.deepEqual(await inFolder(old.replace('/register.js', '/ap.js')), [1, [`error /ap.js does not load (404), ${never} | sw.js:3`]]);
  // Live, at the root and in a folder of the site.
  const live = async (worker, path = '/', change = () => {}) => { const files = goodFiles(); const home = files.get('/'); if (path !== '/') { files.set(path, { ...home, body: home.body.replace('</body>', `<script>navigator.serviceWorker.register('${path}sw.js')</script></body>`) }); files.set(`${path}offline.html`, files.get('/offline.html')); files.delete('/offline.html'); files.set(`${path}app.js`, files.get('/register.js')); } files.set(`${path}sw.js`, { ...files.get('/sw.js'), body: worker }); change(files); const site = await start(files); const { out } = await run(SCRIPT, [site.url + path, '--json']); await site.stop(); return said(JSON.parse(out)).filter((text) => !text.includes('can only look after')); };
  assert.deepEqual(await live(list("'./', 'app.js'"), '/shop/'), []); assert.deepEqual(await live(list("'./', 'register.js'"), '/shop/'), [`warning register.js does not load (404), ${left} | /shop/sw.js, line ${line}`]);
  assert.deepEqual(await live(template, '/', (files) => files.delete('/offline.html')), [`error offline.html does not load (404), ${never} | /sw.js, line ${at}`]);
  assert.deepEqual(await live(template, '/', (files) => { files.set('/offline', files.get('/offline.html')); files.set('/offline.html', { type: 'text/html', status: 308, body: '', headers: { Location: '/offline' } }); }), [`error offline.html leads to /offline, ${never} | /sw.js, line ${at}`]);
  // The scope of another worker, such as the one for push messages, says nothing about ours.
  const push = "navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/firebase-cloud-messaging-push-scope' })"; for (const more of [`; ${push}`, `,${push};`, `\n${push}`, ",window.auth={client_id:'x',scope:'openid profile'};"]) assert.deepEqual(await live(template, '/', (files) => { const home = files.get('/'); files.set('/', { ...home, body: home.body.replace('</body>', `<script>navigator.serviceWorker.register('/sw.js')${more}</script></body>`) }); files.set('/firebase-messaging-sw.js', { type: 'text/javascript', body: "addEventListener('push', () => {});" }); }), []);
  assert.deepEqual(await live(template, '/', (files) => { files.get('/offline.html').status = 401; }), [], 'a test site behind a password');
  assert.deepEqual(await live(list("'ap.js', 'busy.js'"), '/', (files) => files.set('/busy.js', { type: 'text/javascript', status: 503, body: '' })), [`error busy.js does not load (503), so the service worker does not install. The same for ap.js. | /sw.js, line ${line}`]);
  assert.deepEqual(await live(list("'app.js'"), '/', (files) => files.set('/app.js', { type: 'text/html', body: '<!doctype html><title>App</title>' })), [`warning app.js is a web page and not a file, ${left} | /sw.js, line ${line}`]);
  assert.deepEqual(await live(list("'register.js'"), '/', (files) => { files.get('/register.js').headers = { 'Cache-Control': 'no-store' }; }), [`warning register.js is marked "private" or "no-store" by the server, ${left} | /sw.js, line ${line}`]);
  // A worker at the root for an app in a folder. Its names begin at the scope, however the page writes that.
  const scoped = async (script, change = () => {}) => { const files = goodFiles(); const home = files.get('/'); files.set('/shop/', { ...home, body: home.body.replace(/<script type="module">[\s\S]*?<\/script>/, `<script type="module">${script}</script>`) }); files.set('/shop/offline.html', files.get('/offline.html')); files.delete('/offline.html'); files.set('/sw.js', { ...files.get('/sw.js'), body: template }); change(files); const site = await start(files); const { out } = await run(SCRIPT, [`${site.url}/shop/`, '--json']); await site.stop(); return said(JSON.parse(out)); }; const helper = "import { registerServiceWorker } from '/register.js'; ";
  for (const script of ["navigator.serviceWorker.register('/sw.js', { scope: '/shop/' })", `${helper}registerServiceWorker({ url: '/sw.js', scope: '/shop/' })`, "const scope = '/shop/'; navigator.serviceWorker.register('/sw.js', { scope })"]) { assert.deepEqual(await scoped(script), [], script); assert.equal((await scoped(script, (files) => files.delete('/shop/offline.html')))[0], `error offline.html does not load (404), ${never} | /sw.js, line ${at}`, script); }
  assert.deepEqual(await scoped(`${helper}registerServiceWorker({ url: '/sw.js', scope: '/store/' })`, (files) => { files.set('/store/offline.html', files.get('/shop/offline.html')); files.delete('/shop/offline.html'); }), [], 'the scope that is written there counts');
  // Another worker with these names, and a list that only looks like one.
  assert.deepEqual(await live("const OFFLINE_URL = 'nothing.html'; const PUBLIC = ['gone.js']; addEventListener('fetch', (e) => e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request))));"), []);
});

test('100vh: the advice names the property that is there', async () => {
  for (const property of ['height', 'min-height']) { const { findings } = await secure((f) => inPage(f, `<style>main { ${property}: 100vh; }</style>`)); assert.equal(findings.find(({ title }) => title.includes('100vh')).fix, `Add ${property}: 100dvh after it.`); }
});
