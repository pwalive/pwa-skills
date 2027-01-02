// Does a page show its own content without a connection, or only an explanation? The offline check and the Playwright
// file that people copy have to say the same about the same pages. See offline-site.mjs for the pages.
//   npm run test:browser      the offline check. The Playwright part runs when PWA_SKILLS_PLAYWRIGHT names a folder that has it
//   npm run test:playwright   only the Playwright part. Without Playwright it fails, so that it can never pass unseen
import { test as plain } from 'node:test';
import assert from 'node:assert/strict';
import { account, ANA, check, json, run, SCRIPT, tried } from './offline-run.mjs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ROOT } from '../src/library.mjs';
import { findChrome } from '../skills/pwa-test/scripts/chrome.mjs';
import { FALLBACKS, folder, page, PAGES, RULES, shop, site as siteOf } from './offline-site.mjs';
import { start } from './site.mjs';

const onlyPlaywright = process.env.npm_lifecycle_event === 'test:playwright';
const test = onlyPlaywright ? () => {} : (name, run) => plain(name, { timeout: 300000 }, run);      // every page gets its 6 seconds, twice
const visit = (paths) => paths.map((path) => path.slice(1)).join(',');
const named = (answer) => Object.keys(PAGES).filter((path) => (PAGES[path].answer === 'works') === answer);

test('check: a page with its own content passes, also a late one, a short one and one with a clock', async () => {
  const site = await shop(); const result = await check(site, '/', '--visit', visit(named(true).filter((path) => !path.includes('?')))); await site.stop();
  assert.equal(result.code, 0, result.out + result.err);
  for (const { name, ok, answer } of JSON.parse(result.out).results.filter((item) => /^Offline: \//.test(item.name))) assert.deepEqual([ok, answer], [true, 'works'], name);
  assert.match(result.about('Offline: /numbers').text, /script or style from localhost did not load/); assert.doesNotMatch(result.about('Offline: /hours').text, /did not load/);
});

test('check: no broken page passes, although all of them look alike', async () => {
  const pairs = ['/repairs', '/repair', '/item?id=1', '/item?id=2'];                 // these have to be in one run, because one can be taken for the other
  const single = named(false).filter((path) => !pairs.includes(path)); const paths = [...single, ...pairs];
  const site = await shop(); const both = await Promise.all([single.slice(0, 13), [...single.slice(13), ...pairs]].map((some) => check(site, '/', '--visit', visit(some)))); await site.stop();
  for (const { code, out, err } of both) { assert.equal(code, 1, err); assert.equal(JSON.parse(out).ok, false); }
  const about = (name) => both.map((result) => result.about(name)).find(Boolean);
  const item = '/item?id=[hidden]';
  for (const path of paths) {
    const { ok, answer, text } = about(`Offline: ${path.replace(/=\d$/, (id) => `=[hidden] (${id[1]})`)}`) || assert.fail(`${path} is missing`);
    const wanted = PAGES[path].answer;
    assert.equal(ok, wanted === 'works', `${path}: ${text}`); if (wanted === 'not a pass') assert.match(answer, /^(fails|not proven)$/); else assert.equal(answer, wanted, `${path}: ${text}`);
  }
  for (const [path, text] of [['/unsaved', /offline page/], ['/gone', /404/], ['/gone-200', /does not exist/], ['/orders', /\/login\?back=\[hidden\].*no account/], ['/session', /sign-in page \/login/], ['/button', /button\.js did not load/], ['/broken', /browser's error page/], ['/kept', /offline page/], ['/kept-button', /kept\.js did not load/], ['/wrong-button', /wrong\.js did not load/], ['/wrong-style', /wrong\.css did not load/], ['/bench', /\d of \d+ words.*\/parts\/bench did not load/], ['/elsewhere', /localhost\/parts\/bench did not load/], ['/repair', /own content is missing/], ['/parcels', /own content is missing.*\/parts\/parcels did not load/], ['/slow', /Still waited for \/parts\/slow/], ['/stuck', /no answer within 20 seconds/], [`${item} (2)`, /Shows the page/]]) assert.match(about(`Offline: ${path}`).text, text);
});

test('check: an offline page without the mark, in another language or with another heading is no pass', async () => {
  await Promise.all(Object.keys(FALLBACKS).filter((name) => name !== 'marked').map(async (name) => {
    const site = await shop(name); const result = await check(site, '/', '--visit', 'hours,unsaved,unsaved-short'); await site.stop();
    assert.equal(result.code, 1, name + result.err); assert.equal(result.about('Offline: /hours').answer, 'works', name);
    for (const path of ['/unsaved', '/unsaved-short']) assert.equal(result.about(`Offline: ${path}`).answer, 'fails', name + path);
    assert.equal(result.about('Offline: a page never visited').ok, true, 'an address that nobody opened may show the offline page');
  }));
});

test('check: the start page in place of an offline page is an error, long text that every page has is none', async () => {
  const [same, long] = await Promise.all([['the start page'], ['without the mark', [], `<p>${RULES}</p>`.repeat(6)]].map(async (settings) => { const site = await shop(...settings); const result = await check(site, '/', '--visit', 'short'); await site.stop(); return result; }));
  assert.equal(same.about('Offline page says so').ok, false); assert.equal(same.code, 1);
  assert.equal(long.about('Offline page says so'), undefined, 'it says "You are offline"'); assert.equal(long.about('Offline: /short').answer, 'works', long.out); assert.equal(long.code, 0, long.out);
});

test('check: a start page that is not saved is a note, until somebody promises it', async () => {
  const site = await shop('marked', ['/']);
  const [quiet, promised, words] = await Promise.all([check(site, '/'), check(site, '/', '--visit', './'), run([SCRIPT, `${site.url}/`, '--visit', 'button'])]); await site.stop();
  assert.equal(quiet.about('Offline: /').ok, null, 'not a pass, and not an error'); assert.equal(quiet.about('Offline: /').answer, undefined); assert.equal(quiet.code, 0, quiet.out);
  assert.equal(promised.about('Offline: /').answer, 'fails'); assert.equal(promised.code, 1);
  assert.equal(words.code, 1); assert.match(words.out, /NOTE {2}Offline: \/\n/); assert.match(words.out, /NOT PROVEN {2}Offline: \/button\n/); assert.match(words.out, /1 of 4 not proven\./);
});

test('check: many pages that keep a connection open, and a server that never answers', async () => {
  const [live, silent] = [await shop(), await start(undefined, (request, response, url) => url.pathname === '/silent')];
  const [all, none] = await Promise.all([check(live, '/', '--visit', '1,2,3,4,5,6,7'.replaceAll(/\d/g, 'live-$&')), check(silent, '/', '--visit', 'silent')]); await Promise.all([live.stop(), silent.stop()]);
  assert.equal(all.code, 0, all.out + all.err); assert.equal(all.about('Offline: /live-7').answer, 'works');
  assert.equal(none.code, 2); assert.match(none.err, /\/silent did not open: no answer within 20 seconds/);
});

test('check: names belong to the final address of the start page, also when it looks into the caches', async () => {
  const [moved, still, www] = await Promise.all([folder(), folder({ redirect: false }), folder()]);
  const front = await start(new Map(), (request, response) => { response.writeHead(301, { Location: `${www.url}/app/` }).end(); return true; });      // like example.com, which leads to www.example.com
  const [a, b, c] = await Promise.all([check(moved, '/app', '--visit', 'help', '--private', 'account,/account,me'), check(still, '/app', '--private', 'account'), check(front, '/', '--visit', 'help', '--private', 'account')]); await Promise.all([moved, still, www, front].map((site) => site.stop()));
  assert.equal(JSON.parse(a.out).startPage, `${moved.url}/app/`); assert.equal(a.about('Offline: /app/help').answer, 'works', a.out);
  assert.equal(a.about('Private: /app/account').ok, false); assert.match(a.about('Private: /app/account').text, /^\/app\/account was saved/); assert.equal(a.about('Private: /account').ok, null, 'this one leads to the sign-in'); assert.equal(a.about('Private: /account').answer, 'not checked');
  assert.match(a.about('Private: /app/me').text, /^\/app\/orders was saved/, 'the page behind it belongs to it');
  assert.equal(b.about('Private: /account').ok, null); assert.ok(still.seen.includes('/account') && !still.seen.includes('/app/account'), 'without the redirect, "account" is at the root');
  assert.equal(c.about('Private: /app/account').ok, false, 'the caches of the site that really opened'); assert.equal(c.about('Offline: /app/help').answer, 'works'); assert.deepEqual(front.hits, ['GET /']);
});

test('check: it never leaves the site, and values stay out of the answer', async () => {
  const site = await folder(); const result = await check(site, '/app/?key=geheim', '--visit', 'orders?customer=geheim,away', '--private', 'files,chain');
  assert.deepEqual(site.heard, [], 'the other site got a request'); assert.ok(site.seen.includes('/app/orders?customer=geheim') && site.seen.includes('/app/files') && site.seen.includes('/login?back=geheim'));
  assert.equal(result.about('Offline: /app/orders?customer=[hidden]').answer, 'works', result.out + result.err); assert.equal(result.about('Offline: /app/away').answer, 'not proven'); assert.match(result.about('Offline: /app/away').text, /sign-in/);
  assert.match(result.about('Private: /app/files').text, /does not open/); assert.ok(!(result.out + result.err).includes('geheim'), result.out);
  site.seen.length = 0;
  for (const name of ['//evil.example/', 'https://ana:geheim@example.com/', '..%2faccount', '#/orders']) for (const option of ['--visit', '--private']) { const bad = await check(site, '/app/', option, name); assert.equal(bad.code, 2); assert.ok(bad.err.trim() && !/geheim@|\n {4}at /.test(bad.err), bad.err); }
  assert.deepEqual(site.seen, [], 'refused before the first request');
  const down = await run([SCRIPT, 'http://ana:geheim@127.0.0.1:9/?t=geheim']); assert.equal(down.code, 2); assert.match(down.err, /did not open/); assert.ok(!down.err.includes('geheim'), down.err);
  const foreign = await check(site, '/app/', '--visit', `${site.foreign}/x?t=geheim`); assert.equal(foreign.code, 2); assert.match(foreign.err, /not a path of this site/); assert.ok(!foreign.err.includes('geheim')); assert.deepEqual(site.heard, []); await site.stop();
});

test('Private pages: new entries in the other places are a remark with their names, and shared data is no error', async () => {
  const keep = "localStorage.setItem('theme', 'dark'); localStorage.setItem('cart-ana@example.com', d.street); sessionStorage.setItem('tab', d.name); const o = indexedDB.open('app', 1); o.onupgradeneeded = () => o.result.createObjectStore('me'); o.onsuccess = () => o.result.transaction('me', 'readwrite').objectStore('me').put(d, 'me');";
  const config = "<script>fetch('/api/config')</script>";
  const [stored, clean] = await Promise.all([
    tried({ '/account': account(keep), '/api/me': json(ANA) }, { lost: ['/account', '/api/me'] }, ['--private', 'account']),
    tried({ '/': page('<p>Choose what you want to do.</p>', { scripts: config }), '/account': account("fetch('/texts/account.json'); fetch('/api/config');"), '/settings': page('<p>Loud or quiet?</p>'), '/api/me': json(ANA), '/api/config': json({ shop: 'Harbour', phone: '030 1234', open: true }), '/texts/account.json': json({ title: 'Your orders, all of them in one list' }, { 'Last-Modified': 'Mon, 01 Dec 2025 10:00:00 GMT' }) }, { lost: ['/account', '/settings', '/api/me'] }, ['--private', 'account,settings'])]);
  const { ok, remark } = stored.about('Private: /account'); assert.equal(ok, true, stored.out + stored.err); assert.equal(stored.code, 0);
  assert.match(remark, /localStorage: (theme, \[hidden\]|\[hidden\], theme); in sessionStorage: tab; in IndexedDB: app\/me\./); assert.ok(!/Ana|Main Street|ana@|dark/.test(stored.out), stored.out);
  assert.equal(clean.code, 0, clean.out + clean.err); assert.match(clean.about('Private: /account').remark, /^It uses (\/api\/config, \/texts\/account\.json|\/texts\/account\.json, \/api\/config), which is saved too/);
  const quiet = clean.about('Private: /settings'); assert.equal(quiet.remark, undefined); assert.match(quiet.text, /^Nothing new was found\. Searched: Cache storage for this address, its text and the data that it asked for, and localStorage, sessionStorage and IndexedDB/);
});

test('Private pages: data of another server, a start page that is private, and pages that are hard to see are not called safe', async () => {
  const api = await start(new Map(), (request, response) => { response.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }).end(JSON.stringify({ ...ANA, from: request.headers.host })); return true; }); const foreign = api.url.replace('127.0.0.1', 'localhost');
  const load = (from, more = '') => `<script>fetch(${from}).then((r) => r.json()).then((d) => { document.querySelector('#own').textContent = d.name; ${more} })</script>`; const shows = (text, scripts) => page(`<p>${text}</p>`, { scripts });
  const everything = (text) => text.replace(' && new URL(event.request.url).origin === location.origin', '').replace('cache.put(request, copy)', "cache.put(pathname === '/api/short' ? pathname : request, copy)").replace("caches.open('pages')", "caches.open('pages of ana@example.com')");
  const keep = "<script>const o = indexedDB.open('app', 1); o.onupgradeneeded = () => o.result.createObjectStore('state'); o.onsuccess = () => o.result.transaction('state', 'readwrite').objectStore('state').put(new Map([['name', document.title + location.pathname]]), 'now'); caches.open('own').then((c) => c.put('/state', new Response(location.pathname, { headers: { 'Content-Type': 'text/plain' } })));</script>";
  const pages = {
    '/': shows('Choose what you want to do.', keep), '/port': shows('Loading', load(`'${api.url}/me'`)), '/other': shows('Loading', load(`'${foreign}/me'`)), '/short': shows('Loading', load("'/api/short?now=' + Date.now()")), '/api/short': json({ name: 'Ana' }), '/map': shows('Nine lamps for Tom.', keep),
    '/posted': shows('Loading', load("'/api/posted', { method: 'POST' }", "caches.open('own').then((c) => c.put('/mine', new Response(JSON.stringify(d), { headers: { 'Content-Type': 'application/json' } })));")), '/api/posted': json({ ...ANA, posted: true }),
    '/settings': `<!doctype html><title>Little Workshop</title><main><h1>Settings</h1><p id="own">Loading</p><form><input type="email"><button>Save</button></form></main>${load("'/api/mine'")}`, '/api/mine': json(ANA),
    '/start': { status: 302, headers: { Location: '/session/new' } }, '/session/new': '<!doctype html><title>Little Workshop</title><main><h1>Willkommen</h1><form><input type="email"><input type="password"><button>Los</button></form></main>', '/basic': { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="x"' }, body: 'Sign in' }, '/hello': '<!doctype html><title>Little Workshop</title><main><h1>Hello</h1><p>Please sign in first.</p><a href="/login?back=hello">Go on</a></main>',
  };
  const secret = Object.keys(pages).filter((path) => path !== '/' && path !== '/session/new' && !path.startsWith('/api/')); const first = pages['/'];
  const own = await siteOf(pages, { lost: secret, worker: everything }); const home = await siteOf({ ...pages, '/': `${first}${load("'/api/mine'", "localStorage.setItem('user', d.street);")}` }, { lost: ['/', '/api/mine'] }); const saved = await siteOf({ ...pages, '/': `${first}${load("'/api/mine'")}` }, { lost: ['/'] });
  const [all, [quiet, loud]] = await Promise.all([check(own, '/', '--private', visit(secret)), check(home, '/', '--private', './').then(async (one) => [one, await check(saved, '/', '--private', './')])]);
  await Promise.all([api, own, home, saved].map((site) => site.stop())); const about = (path) => all.about(`Private: ${path}`) || assert.fail(all.out + all.err);
  for (const [path, ok, text] of [['/port', false, /^127\.0\.0\.1:\d+\/me was saved in the cache "pages of \[hidden\]", and this page asked for it/], ['/other', true, /^New or changed since the visit in Cache storage: localhost:\d+\/me\./], ['/short', false, /^\/api\/short was saved/], ['/map', true, /^New or changed since the visit in Cache storage: \/state; in IndexedDB: app\/state\./], ['/posted', false, /under another name, \/mine, in the cache "own"/], ['/settings', false, /^\/api\/mine was saved in the cache/], ['/start', null, /^Asks for a sign-in.*look by hand\. Look at \/session\/new in the cache .* it may be the private page or its data\.$/], ['/basic', null, /^Asks for a sign-in/], ['/hello', null, /^Is short and leads to a sign-in/]]) { const { ok: got, text: told } = about(path); assert.equal(got, ok, `${path}: ${told}`); assert.match(told, text); }
  assert.match(quiet.about('Private: /').remark, /^On the device in localStorage: user; in IndexedDB: app\/state\./); assert.equal(quiet.about('Private: /').ok, true);
  assert.match(loud.about('Private: /').text, /^\/api\/mine was saved in the cache "pages", and this page asked for it/); assert.equal(loud.code, 1);
  assert.ok(!/Ana|ana@|Main Street|lamp/.test(all.out + quiet.out + loud.out), all.out);
});

test('Private pages: one that asks for a sign-in was not seen. It is no pass, and no reason to stop a build', async () => {
  const form = "document.querySelector('main').innerHTML = '<h1>Willkommen</h1><form><input name=\"username\"><input type=\"password\"><button>Los</button></form>'";
  const { code, out } = await tried({ '/account': { status: 302, headers: { Location: '/login' } }, '/api/me': { ...json({}), status: 401 }, '/profile': page('', { scripts: `<script>${form}</script>` }), '/invoices': { status: 302, headers: { Location: '/' } }, '/password': page('<h2>Orders of Ana</h2><p>Three books and one lamp.</p><h2>New password</h2><form><input type="password"><button>Save</button></form>') },
    { lost: ['/account', '/api/me', '/profile', '/invoices', '/password'] }, ['--private', 'account,api/me,profile,invoices,password'], true);
  assert.equal(code, 0, out);
  for (const name of ['/account', '/api/me', '/profile']) assert.ok(out.includes(`NOTE  Private: ${name}\n      Asks for a sign-in, so this check did not see the page itself: sign in and look by hand.`), out);
  assert.match(out, /NOTE {2}Private: \/invoices\n {6}Leads to the start page, so this check did not see/); assert.match(out, /PASS {2}Private: \/password\n/, 'a page that also has a password field is no sign-in');
  assert.match(out, /\nAll 5 checks passed\. 4 things could not be checked\.\n$/);
});

test('Offline: a script that stops, a small sign-in, a covered page and a lost frame are not proven. The rest is a remark', async () => {
  const button = '<button id="b">Order</button>';
  const small = (text, form) => `<!doctype html><title>Little Workshop</title><main><h1>${text}</h1><p>Enter your email and we send you a link to continue.</p><form><input type="email"><button>${form}</button></form></main>`;
  const pages = {
    '/config': page(`<p>Rye bread and rolls.</p>${button}`, { scripts: "<script type=\"module\" src=\"/parts/config.js\"></script>" }), '/parts/config.js': { type: 'text/javascript', body: "const { shop } = await (await fetch('/api/config')).json(); document.querySelector('#b').onclick = () => { document.title = shop; };" }, '/api/config': json({ shop: 'Harbour' }),
    '/refresh': page('<p>Plum cake on Sunday.</p>', { scripts: "<script>const load = () => fetch('/api/news').then((r) => r.json()); load(); setInterval(load, 1500);</script>" }), '/api/news': json({ news: 1 }),
    '/graph': page('<p>Seven lamps in the window.</p>', { scripts: "<script>fetch('/api/graph', { method: 'POST', body: '{lamps}' }).then((r) => r.json()).catch(() => {})</script>" }), '/api/graph': json({ lamps: 7 }),
    '/report': page('<p>Nobody counts the nails.</p>', { scripts: "<script>fetch('/api/report', { method: 'POST', body: '1' }); navigator.serviceWorker.ready.then((r) => setInterval(() => r.update(), 1500));</script>" }), '/api/report': { status: 204 },
    '/absent': page(`<p>Two ladders lean on the wall.</p>${button}`, { scripts: '<script src="/parts/absent.js"></script>' }),
    '/plain': page(`<p>Four brushes dry in a jar.</p>${button}`, { scripts: '<script type="module" src="/parts/plain.js"></script>' }), '/parts/plain.js': { type: 'text/plain', body: 'window.plain = true;' },
    '/throws': page(`<p>The bell rings at noon.</p>${button}`, { scripts: "<script>throw new Error(`no lamp ${Date.now()}`)</script>" }),
    '/again': small('Welcome back', 'Send the link'), '/news': page('<p>Fresh paint in the hall.</p><form action="/newsletter"><input type="email"><button>Yes please</button></form>'), '/open': '<!doctype html><title>Little Workshop</title><main><h1>Opening hours</h1><p>Tuesday 9 to 6, Saturday 10 to 2.</p><form class="newsletter"><input type="email"><button>Los</button></form></main>',
    '/photo': page('<p>Our cat sleeps here.</p><img src="/api/cat.svg" width="90" height="90" alt="">'), '/api/cat.svg': { type: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="90"><rect width="90" height="90"/></svg>' },
    '/cover': page('<p>Row four, seat nine.</p>', { scripts: "<script>fetch('/api/ping').catch(() => document.body.insertAdjacentHTML('beforeend', '<div style=\"position:fixed;inset:0;background:#fff\">No connection</div>'))</script>" }), '/api/ping': 'ok',
    '/faint': page('<p>Low tide at eleven.</p>', { scripts: "<script>fetch('/api/ping').catch(() => { document.querySelector('main').style.opacity = 0; })</script>" }),
    '/letters': page('<h2>Letters</h2><p>Every letter waits here for its reader.</p><h2>Members</h2><form><input name="user"><input type="password"><button>Go</button></form>'),
    '/tools': page('<p>Pick a color with one of the round buttons.</p><p id="t"></p>', { scripts: "<script>fetch('/api/tools').then((r) => r.json()).then((all) => { document.querySelector('#t').innerHTML = all.map((c) => `<button style=\"width:40px;height:40px;background:${c}\"></button>`).join(''); }).catch(() => {})</script>" }), '/api/tools': json(['red', 'green', 'blue', 'black', 'white']),
    '/map': page('<p>All places on one map.</p><iframe src="/api/map" width="300" height="200"></iframe>'), '/api/map': '<!doctype html><p>Harbour, bridge, tower, market, mill</p>',
  };
  const names = Object.keys(pages).filter((path) => !/^\/(api|parts)\//.test(path)); const lost = Object.keys(pages).filter((path) => path.startsWith('/api/'));
  const own = await siteOf(pages, { lost }); const results = await Promise.all([names.slice(0, 8), names.slice(8)].map((some) => check(own, '/', '--visit', visit(some)))); await own.stop();
  const about = (path) => results.map((result) => result.about(`Offline: ${path}`)).find(Boolean) || assert.fail(results[0].out + results.map(({ err }) => err));
  for (const [path, text] of [['/config', /script stopped with an error.*Failed to fetch", in \/parts\/config\.js/], ['/again', /with the heading "Welcome back"\. That looks like a sign-in/], ['/cover', /something lies over it/], ['/faint', /transparent/], ['/letters', /Asks for a password, also with a connection/], ['/tools', /only \d of \d+ pictures, links, buttons and fields are there/], ['/map', /frame in it shows the offline page|content is missing/]]) { const { answer, text: got } = about(path); assert.equal(answer, 'not proven', `${path}: ${got}`); assert.match(got, text); }
  for (const [path, text] of [['/refresh', /^\/api\/news did not load without a connection\. Look whether something is missing on the page, and try its buttons\.$/], ['/graph', /^\/api\/graph did not load/], ['/absent', /also with a connection: \/parts\/absent\.js/], ['/plain', /also with a connection: \/parts\/plain\.js/], ['/throws', /also with a connection: "Error: no lamp/], ['/photo', /^1 picture is missing\.$/]]) { const { answer, remark, text: got } = about(path); assert.equal(answer, 'works', `${path}: ${got}`); assert.match(remark, text); assert.ok(got.endsWith(remark)); }
  for (const path of ['/report', '/news', '/open']) { const { answer, remark, text } = about(path); assert.deepEqual([answer, remark], ['works', undefined], `${path}: ${text}`); }
  assert.match(about('/open').text, /^Opens as "Little Workshop" with the heading "Opening hours"\.$/);
});

test('Offline: an app that sends unknown addresses to its first screen is a note, and the last line counts the remarks', async () => {
  const views = "const views = { '/': '<h1>Notes</h1><p>Pick a notebook to start writing.</p>', '/list': '<h1>All Notes</h1><ul><li>Milk and bread</li><li>Call the bank</li></ul>' };";
  const shell = `<!doctype html><title>Notes</title><link rel="manifest" href="/manifest.webmanifest"><div id="root"></div><script>${views} if (!views[location.pathname]) history.replaceState(null, '', '/'); document.querySelector('#root').innerHTML = views[location.pathname]; if (location.pathname === '/list') fetch('/api/list').catch(() => {}); navigator.serviceWorker.register('/sw.js');</script>`;
  const { code, out } = await tried({ '/': shell, '/list': shell, '/api/list': json([1]) }, { none: shell, lost: ['/api/list'], worker: () => "self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open('v1').then((c) => c.add('/'))); }); self.addEventListener('activate', (e) => e.waitUntil(clients.claim())); self.addEventListener('fetch', (e) => { if (e.request.mode === 'navigate') e.respondWith(caches.match('/')); });" }, ['--visit', 'list'], true);
  assert.equal(code, 0, out); assert.match(out, /NOTE {2}Offline page says so\n {6}An unknown address shows the start page, also with a connection\. Fine for an app/); assert.match(out, /\nAll 5 checks passed, 1 with a remark\. 1 note to read\.\n$/);
});

test('Offline: what a worker only remembers is gone, and without a worker every page is named with the reason', async () => {
  const memory = () => "const kept = new Map(); self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open('v1').then((c) => c.addAll(['/', '/offline.html']))); }); self.addEventListener('activate', (e) => e.waitUntil(clients.claim())); self.addEventListener('fetch', (e) => { if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).then((r) => { kept.set(e.request.url, r.clone()); return r; }).catch(async () => kept.get(e.request.url)?.clone() || await caches.match(e.request) || caches.match('/offline.html'))); });";
  const args = ['--visit', 'lamps', '--private', 'account']; const lamps = page('<p>Nine green lamps.</p>');
  const [kept, broken] = await Promise.all([tried({ '/lamps': lamps }, { worker: memory }, ['--visit', 'lamps']), tried({ '/lamps': lamps }, { worker: (text) => text.replace("'/offline.html', ", "'/offline.html', '/logo-old.png', ") }, args)]);
  assert.equal(kept.about('Offline: /').answer, 'works', kept.out + kept.err); assert.equal(kept.about('Offline: /lamps').answer, 'fails');
  const [syntax, absent] = await Promise.all([tried({ '/lamps': lamps }, { worker: (text) => `${text}\nif (x { }` }, args), tried({ '/': lamps.replace('navigator.serviceWorker.register', 'void ') }, {}, args)]);
  for (const [result, reason] of [[broken, /The browser says: .*\/logo-old\.png.*404/], [syntax, /The browser says: SyntaxError.*\/sw\.js, line \d+\)/], [absent, /The page did not ask for one\./]]) {
    assert.equal(result.code, 1, result.err); assert.match(result.about('Service worker').text, reason);
    for (const name of ['Offline: /lamps', 'Private: /account']) assert.deepEqual([result.about(name).answer, result.about(name).text], ['not proven', 'Not tested, because there is no service worker.']);
  }
});

const fails = (path) => `if (pathname === '${path}') return new Response('[]', { headers: { 'Content-Type': 'application/json' } });\n    `;      // a worker that answers with an empty list
const chairs = ['Oak chair with a red seat', 'Pine stool from the harbour', 'Old bench without a back', 'Two garden chairs in green'];

test('Offline: a list outside of <main>, filled fields and a drawing that are lost are no plain pass', async () => {
  const beside = (from, otherwise = '') => page('<h2>Chairs</h2><p>Our whole stock.</p>', { scripts: `<section id="list"></section><script>const list = document.querySelector('#list'); fetch('${from}').then((r) => r.json()).then((all) => { list.innerHTML = all.map((c) => '<p>' + c + '</p>').join(''); }).catch(() => { ${otherwise} })</script>` });
  const form = (scripts) => page('<h2>Profile</h2><form><input name="name"><input name="street"><input name="city"><input name="note" value="none"><button>Save</button></form>', { scripts });
  const draw = (from) => page('<h2>Sales of this week</h2><canvas width="200" height="100"></canvas>', { scripts: `<script>fetch('${from}').then((r) => r.json()).then((all) => all.forEach((c, i) => document.querySelector('canvas').getContext('2d').fillRect(i * 20, 0, 10, 50))).catch(() => {})</script>` });
  const pages = {
    '/list-a': beside('/api/a', "list.textContent = 'Something went wrong. No chairs can be shown.'"), '/list-c': beside('/api/c'), '/list-saved': beside('/parts/saved'), '/list-part': beside('/api/c').replace('<section id="list">', '<section><p>Every chair here was found in the harbour, cleaned with soap, and painted again by two friends who like old wood more than money.</p></section><section id="list">'), '/api/a': json(chairs), '/api/c': json(chairs), '/parts/saved': json(chairs),
    '/profile': form("<script>fetch('/api/c').then((r) => r.json()).then((all) => ['name', 'street', 'city'].forEach((n, i) => { document.querySelector(`[name=${n}]`).value = all[i] || ''; }))</script>"), '/form': form(''),
    '/chart': draw('/api/c'), '/chart-saved': draw('/parts/saved'),
    '/quote': page('<h2>Quote</h2><p id="q"></p>', { scripts: "<script>document.querySelector('#q').textContent = Array.from({ length: 30 }, () => 'abcdefgh'.split('').map(() => String.fromCharCode(97 + Math.random() * 26)).join('')).join(' ')</script>" }),
  };
  const names = Object.keys(pages).filter((path) => !/^\/(api|parts)\//.test(path)); const own = await siteOf(pages, { lost: ['/api/a', '/api/c'], worker: (text) => text.replace("if (pathname === '/broken')", `${fails('/api/c')}if (pathname === '/broken')`) });
  const result = await check(own, '/', '--visit', visit(names)); await own.stop(); const about = (path) => result.about(`Offline: ${path}`) || assert.fail(result.out + result.err);
  for (const [path, answer, text] of [['/list-a', 'not proven', /words outside of <main> are gone/], ['/list-c', 'not proven', /words outside of <main> are gone/], ['/list-part', 'works', /\d+ of \d+ words outside of <main> are gone, and \/api\/c brought less than with a connection/], ['/profile', 'not proven', /3 of 4 fields that were filled in are empty/], ['/chart', 'works', /draws on a canvas, and \/api\/c did not come as with a connection/], ['/quote', 'not proven', /as much text as before.*may change at every visit/]]) { assert.equal(about(path).answer, answer, `${path}: ${about(path).text}`); assert.match(about(path).text, text); }
  for (const path of ['/list-saved', '/form', '/chart-saved']) assert.deepEqual([about(path).answer, about(path).remark], ['works', undefined], `${path}: ${about(path).text}`);
  assert.equal(result.code, 1);
});

test('Offline: lost frames, scripts of the same site on another port, sounds and web workers are named', async () => {
  const other = await start(new Map([['/calendar', { type: 'text/html', body: '<h1>Free on Monday</h1>' }], ['/order.js', { type: 'text/javascript', body: 'window.order = true;' }]])); const company = other.url.replace('127.0.0.1', 'localhost');
  const wav = Buffer.alloc(1044, 128); wav.write('RIFF', 0); wav.writeUInt32LE(1036, 4); wav.write('WAVEfmt ', 8); [[16, 16, 4], [20, 1, 2], [22, 1, 2], [24, 8000, 4], [28, 8000, 4], [32, 1, 2], [34, 8, 2], [40, 1000, 4]].forEach(([at, value, size]) => wav.writeUIntLE(value, at, size)); wav.write('data', 36);
  const frame = (tag) => page('<h2>Book a boat</h2><p>Choose a day in the calendar.</p>', { scripts: tag }); const size = 'width="300" height="200"';
  const pages = {
    '/book': frame(`<iframe src="${company}/calendar?day=1" ${size}></iframe>`), '/book2': frame(`<iframe src="${other.url}/calendar" ${size}></iframe>`), '/book3': frame(`<object data="${company}/calendar" type="text/html" ${size}></object>`), '/hidden': frame(`<iframe src="${company}/calendar" width="1" height="1"></iframe><iframe src="${company}/calendar" style="display:none"></iframe>`),
    '/buttons': page('<h2>Order bread</h2><button>Order</button>', { scripts: `<script src="${other.url}/order.js"></script>` }), '/sound': page('<h2>Kettle</h2><audio src="/api/kettle.wav" controls></audio>'), '/api/kettle.wav': { type: 'audio/wav', body: wav },
    '/count': page('<h2>Offer</h2><button>Count</button>', { scripts: "<script>const w = new Worker('/api/count.js')</script>" }), '/api/count.js': { type: 'text/javascript', body: 'postMessage(1)' }, '/count-saved': page('<h2>Offer</h2><button>Count now</button>', { scripts: "<script>const w = new Worker('/parts/count.js')</script>" }), '/parts/count.js': { type: 'text/javascript', body: 'postMessage(1)' },
  };
  const names = Object.keys(pages).filter((path) => !/^\/(api|parts)\//.test(path)); const own = await siteOf(pages, { lost: ['/api/kettle.wav', '/api/count.js'] });
  const result = await check(own, '/', '--visit', visit(names)); await Promise.all([own.stop(), other.stop()]); const about = (path) => result.about(`Offline: ${path}`) || assert.fail(result.out + result.err);
  for (const [path, answer, text] of [['/book', 'works', /frame from localhost did not load/], ['/book3', 'works', /frame from localhost did not load/], ['/book2', 'not proven', /the frame with 127\.0\.0\.1\/calendar did not load/], ['/buttons', 'not proven', /127\.0\.0\.1\/order\.js did not load/], ['/sound', 'works', /1 sound or video does not play/], ['/count', 'works', /script \/api\/count\.js of a web worker did not load/]]) { assert.equal(about(path).answer, answer, `${path}: ${about(path).text}`); assert.match(about(path).text, text); }
  for (const path of ['/hidden', '/count-saved']) assert.deepEqual([about(path).answer, about(path).remark], ['works', undefined], `${path}: ${about(path).text}`);
});

test('Offline: names of fields, a quote of the day, a greeting, scripts made by the page and a manifest without start_url cause no false alarm', async () => {
  const { read } = await import('./site.mjs'); const beside = (scripts) => page('<h2>Rolls</h2><p>Baked before sunrise, sold until noon.</p>', { scripts });
  const quotes = "['Bread always tastes better with friends nearby', 'Old ovens never sleep during cold winters', 'Flour, water, salt: nothing else matters today']"; const own = '<iframe src="/api/calendar" width="300" height="200"></iframe>';
  const pages = {
    '/': page('<p>Tea from the harbour.</p>', { scripts: "<script type=\"module\">const made = (text) => URL.createObjectURL(new Blob([text], { type: 'text/javascript' })); await import(made('export default 1')); new Worker(made('postMessage(1)'));</script>" }), '/manifest.webmanifest': { type: 'application/manifest+json', body: JSON.stringify({ ...JSON.parse(read('skills/pwa-manifest/assets/manifest.webmanifest')), start_url: undefined }) },
    '/basket': beside('<form hidden><button name="remove">Remove</button></form>'), '/find': beside('<form><input name="matches"><input name="contains"><button>Find</button></form>'),
    '/quote': beside(`<section id="q"></section><script>const all = ${quotes}; localStorage.i = (Number(localStorage.i) || 0) + 1; document.querySelector('#q').textContent = all[localStorage.i % 3];</script>`), '/hello': beside("<section id=\"q\"></section><script>if (!localStorage.seen) { localStorage.seen = 1; document.querySelector('#q').textContent = 'Welcome! Tap the star to keep your favourite loaves here'; }</script>"),
    // Data that the page does not even ask for the second time is no quote of the day.
    '/once': beside("<section id=\"q\"></section><script>if (!localStorage.asked) { localStorage.asked = 1; fetch('/api/news').then((r) => r.text()).then((t) => { document.querySelector('#q').textContent = t; }); }</script>"), '/api/news': { type: 'text/plain', body: 'Seven lamps, four ladders, nine green chairs' },
    // A chat that says nothing yet is no list, and a quote is replaced, not lost.
    '/plants': beside(`<blockquote id="q"></blockquote><script>const all = ${quotes}; localStorage.j = (Number(localStorage.j) || 0) + 1; document.querySelector('#q').textContent = all[localStorage.j % 3]; new WebSocket('ws://' + location.host + '/api/chat');</script>`),
    // The news come through a line that stays open, and a lost line is no failed file.
    '/lines': beside("<section id=\"q\"></section><script>new EventSource('/api/lines').onmessage = ({ data }) => { document.querySelector('#q').textContent = data; }</script>"), '/api/lines': { type: 'text/event-stream', body: 'retry: 60000\ndata: Seven lamps, four ladders, nine green chairs\n\n' },
    '/calendar': page(`<h2>Boats</h2><p>Choose a day, write your name behind it, and bring warm clothes, because the wind from the harbour is cold until the end of spring.</p>${own}`), '/api/calendar': '<!doctype html><p>Regatta in May, lanterns in June, storage from October, painting in March</p>', '/posts': beside("<aside id=\"q\"></aside><script>fetch('/api/news').then((r) => r.text()).then((t) => { document.querySelector('#q').textContent = t; }).catch(() => {})</script>"),
  };
  const result = await tried(pages, { lost: ['/api/news', '/api/calendar', '/api/lines'], worker: (text) => text.replace("if (pathname === '/broken')", "if (pathname === '/api/calendar') return Response.error();\n    if (pathname === '/broken')") }, ['--visit', 'basket,find,quote,hello', '--visit', 'once,calendar,posts,lines,plants']); const about = (path) => result.about(`Offline: ${path}`) || assert.fail(result.out + result.err);
  for (const path of ['/', '/basket', '/find']) assert.deepEqual([about(path).answer, about(path).remark], ['works', undefined], `${path}: ${about(path).text}`);
  for (const path of ['/quote', '/hello', '/plants']) { assert.equal(about(path).answer, 'works', about(path).text); assert.match(about(path).remark, /^\d+ of \d+ words outside of <main> are not there at this visit, and nothing failed to load\. Look whether something is missing\.$/); }
  for (const path of ['/once', '/lines']) { assert.equal(about(path).answer, 'not proven', about(path).text); assert.match(about(path).text, /words outside of <main> are gone/); }
  assert.equal(about('/calendar').answer, 'not proven', about('/calendar').text); assert.match(about('/calendar').text, /^Opens, but .*The frame with \/api\/calendar did not load\.$/); assert.match(about('/posts').remark, /^\/api\/news did not load without a connection\. Look whether something is missing on the page/);
  assert.ok(!/undefined/.test(result.out), result.out);
});

test('Offline: the address that was typed, the address of the app icon, and what one single visit leaves out', async () => {
  const { read } = await import('./site.mjs'); const template = read('skills/pwa-service-worker/assets/sw.js'); const ours = (list) => () => template.replace('const PUBLIC = [];', `const PUBLIC = [${list}];`);
  const home = page('<p>Tea from the harbour.</p>', { scripts: '<script src="/app.js"></script><link rel="stylesheet" href="/look.css">' }); const files = { '/app.js': { type: 'text/javascript', body: 'window.app = 1;' }, '/look.css': { type: 'text/css', body: 'p { color: navy; }' } };
  const icon = (address) => ({ '/manifest.webmanifest': { type: 'application/manifest+json', body: read('skills/pwa-manifest/assets/manifest.webmanifest').replace('/?source=pwa', address) } }); const offline = { '/offline.html': FALLBACKS.marked };
  const moved = await tried({ '/': { status: 302, headers: { Location: '/en/' } }, '/en/': home, ...files, ...icon('/?source=pwa'), ...offline }, { worker: ours("'en/', 'app.js', 'look.css'") }, ['--visit', 'help', '--private', 'account']);
  assert.equal(moved.about('Offline: /en/').answer, 'works', moved.out + moved.err); for (const [name, path] of [['Offline: /en/help', '/help'], ['Private: /en/account', '/account']]) { assert.equal(moved.about(name).ok, false); assert.ok(moved.about(name).text.endsWith(`(404)${name[0] === 'O' ? ', also with a connection. Name a page that exists' : '. Name one that does'}. A name means a page next to the start page. For the root of the site write ${path}.`), moved.about(name).text); } assert.deepEqual([moved.about('Offline: /').ok, moved.about('Offline: /?source=[hidden]').ok], [null, null]);
  assert.match(moved.about('Offline: /').text, /^You gave this address, it leads to \/en\/, and without a connection it shows the offline page, not the start page\. Write \/en\/ into your links\.$/, 'the start_url is another one'); assert.match(moved.about('Offline: /?source=[hidden]').text, /^The app icon opens this address, .*Write \/en\/ into start_url\.$/, 'it leads there too, so it cannot be saved');
  const listed = await tried({ '/': { status: 302, headers: { Location: '/en/' } }, '/en/': home, ...files, ...icon('/'), ...offline }, { worker: ours("'en/', 'app.js', 'look.css'") }, []); assert.match(listed.about('Offline: /').text, /Write \/en\/ into start_url and into your links\.$/); assert.equal(listed.code, 0);
  const bare = await tried({ '/': home, ...files, ...icon('/'), ...offline }, { worker: ours("'./'") }, []); assert.equal(bare.code, 0, bare.out + bare.err);
  assert.match(bare.about('Offline: /').remark, /^After one single visit \/(app\.js|look\.css), \/(app\.js|look\.css) would be missing\. Put them on the list of files that the worker saves at once, in ours PUBLIC\.$/);
  // A worker that saves these files a moment after the installation.
  const later = await tried({ '/': home, ...files, ...icon('/'), ...offline }, { worker: () => `${ours("'./'")()}\nself.addEventListener('activate', () => setTimeout(() => caches.open(SHELL).then((cache) => cache.addAll(['/app.js', '/look.css'])), 1500));` }, []);
  assert.equal(later.about('Offline: /').remark, undefined, later.out + later.err);
  const all = await tried({ '/': home, ...files, ...icon('/?source=pwa'), ...offline }, { worker: ours("'./', './?source=pwa', 'app.js', 'look.css'") }, []);
  assert.equal(all.about('Offline: /').remark, undefined, all.out + all.err); assert.equal(JSON.parse(all.out).results.length, 4, all.out);
});

/** Sign-in pages in several languages, and pages that only have one next to something else. The audit and the offline check get the same ones. */
const DOORS = {
  '/anmelden': ['de', 'Anmelden', 'E-Mail', 'Passwort', 'Weiter', 'Neu hier? Legen Sie ein Konto an. Das dauert eine Minute und kostet nichts.'], '/connexion': ['fr', 'Connexion', 'Adresse', 'Mot de passe', 'Continuer', 'Nouveau client ? Créez un compte en une minute, sans frais.'],
  '/iniciar-sesion': ['es', 'Iniciar sesión', 'Correo', 'Contraseña', 'Entrar', '¿Nuevo aquí? Cree su cuenta en un minuto, sin gastos.'], '/welcome': ['ja', 'ようこそ', 'メール', 'パスワード', '次へ', 'はじめての方は会員登録をお願いします。'], '/login': ['en', 'Sign in', 'Email', 'Password', 'Go on', 'New here? Create an account in one minute.'],
};
const door = ([lang, title, name, secret, button, more], extra = '') => `<!doctype html><html lang="${lang}"><title>${title}</title><main><h1>${title}</h1>${extra}<form method="post"><label>${name} <input type="email" name="email"></label><label>${secret} <input type="password" name="pass"></label><button>${button}</button></form><h2>${more.split('?')[0]}?</h2><p>${more}</p></main></html>`;

test('Private pages: the audit and the offline check have the same answer for a sign-in, in every language', async () => {
  const to = (Location) => ({ status: 302, headers: { Location } }); const german = DOORS['/anmelden']; const closed = { 'Cache-Control': 'private, no-store' };
  const pages = {
    ...Object.fromEntries(Object.entries(DOORS).map(([path, texts]) => [path, door(texts)])), '/mein-konto': to('/anmelden'), '/mon-compte': to('/connexion'), '/mi-cuenta': to('/iniciar-sesion'), '/my-page': to('/welcome'), '/account': to('/login'), '/konto': { body: door(german), headers: closed },
    '/konto-werbung': { body: door(german, `<p>${chairs.join('. ')}. Wir reparieren Lampen, Stühle, Radios und Fahrräder seit vielen Jahren im alten Hafen, und jeder ist willkommen, der nur schauen will. Bringen Sie Kuchen mit.</p>`), headers: closed },
    '/bestellungen': { body: door(german, '<p>Bestellung 55121 für Ana, bezahlt mit Karte 4471, geliefert am Montag.</p>'), headers: closed },
    '/settings': page('<h2>Order 55121</h2><p>Paid with the card ending 4471.</p><form><label>Send the bill to <input type="email" name="email"></label><button>Save</button></form>'),
    '/settings-js': '<!doctype html><title>Settings</title><main><h1>Settings</h1><p id="own">Loading</p><form><input type="email" name="email"><button>Save</button></form></main><script>fetch("/api/me").then((r) => r.json()).then((d) => { document.querySelector("#own").textContent = d.name; })</script>', '/api/me': json(ANA),
  };
  const names = ['/mein-konto', '/mon-compte', '/mi-cuenta', '/my-page', '/account', '/konto', '/konto-werbung', '/bestellungen', '/settings', '/settings-js']; const own = await siteOf(pages, { lost: names });
  const audit = await run([join(ROOT, 'skills/pwa-audit/scripts/pwa-audit.mjs'), `${own.url}/`, '--private', visit(names), '--json']); const offline = await check(own, '/', '--private', visit(names.slice(0, 5)), '--private', visit(names.slice(5))); await own.stop();
  const level = (path) => JSON.parse(audit.out).findings.find(({ area, title }) => area === 'Private pages' && title.startsWith(`${path} `)).level; const about = (path) => offline.about(`Private: ${path}`) || assert.fail(offline.out + offline.err);
  for (const path of names.slice(0, 6)) { assert.equal(level(path), 'ok', path); assert.deepEqual([about(path).ok, about(path).answer], [null, 'not checked'], `${path}: ${about(path).text}`); const copy = { '/mein-konto': '/anmelden', '/mon-compte': '/connexion', '/mi-cuenta': '/iniciar-sesion', '/my-page': '/welcome', '/konto': '/anmelden' }[path]; assert.equal(about(path).text, `Asks for a sign-in, so this check did not see the page itself: sign in and look by hand.${copy ? ` Look at ${copy} in the cache "pages" too: it was saved, and it may be the private page or its data.` : ''}`, 'only its form says that it is a sign-in, so the copy is named'); }
  assert.equal(level('/konto-werbung'), 'warning'); assert.match(about('/konto-werbung').text, /^Looks like a sign-in, so this check did not see/);
  for (const path of ['/bestellungen', '/settings']) { assert.equal(level(path), 'error', path); assert.equal(about(path).ok, true, `${path}: ${about(path).text}`); }
  assert.equal(about('/settings-js').ok, false); assert.match(about('/settings-js').text, /^\/api\/me was saved in the cache "pages", and this page asked for it/);
});

test('Private pages: a small form does not hide a copy, and what a sign-in page writes on the device is named', async () => {
  const text = '<h2>Hello Erika</h2><p>Your next appointment with Doctor Weber is on Monday morning.</p>'; const letter = '<form><label>Newsletter <input type="email" name="mail"></label><button>Send</button></form>'; const keep = (key) => `<script>localStorage.setItem('${key}', 'Ana, 59 euros')</script>`;
  const pages = {
    '/account': { status: 302, headers: { Location: '/profile/erika' } }, '/profile/erika': page(text + letter), '/letters': page(`${text}<p>Bring the green card.</p>${letter}`), '/notes': page(`${text}<p>Your sister has the key.</p>`, { scripts: '<div><form action="/unlock"><label>User <input name="u"></label><label>Password <input type="password" name="p"></label><button>Unlock notes</button></form></div>' }), '/konto': door(DOORS['/anmelden']),
    '/orders': { status: 401, body: page('<h2>Order for Erika</h2>', { scripts: keep('orders') }) }, '/door': page('<form><input name="user"><input type="password"><button>Go</button></form>', { scripts: keep('cart') }), '/quiet': page('<form><input name="user"><input type="password"><button>Go</button></form>'),
  };
  const last = (worker) => worker.replace('async function answer(event) {', "async function answer(event) {\n  const { pathname: from } = new URL(event.request.url); if (['/letters', '/notes'].includes(from)) event.waitUntil(fetch(event.request.url).then(async (r) => (await saves()).put(`/last${from}`, r)));");
  const { about, code, out, err } = await tried(pages, { lost: ['/letters', '/notes', '/orders', '/door', '/quiet'], worker: last }, ['--private', 'account,letters,notes,konto', '--private', 'orders,door,quiet']); assert.equal(code, 1, err);
  for (const [path, ok, told] of [['/account', false, /^\/profile\/erika was saved in the cache "pages"\. The next person/], ['/letters', false, /under another name, \/last\/letters, in the cache/], ['/notes', null, /^Asks for a sign-in, .* Look at \/last\/notes in the cache "pages" too: it was saved, and it may be the private page or its data\.$/], ['/konto', false, /^\/konto was saved in the cache "pages"\. It looks like a sign-in, but with an account it can be the page itself\. .*in ours PRIVATE\.$/],
    ['/orders', null, /^Asks for a sign-in, .* New since the visit in localStorage: orders\. Fine for settings, not for names or orders\.$/], ['/door', null, /^Asks for a sign-in, .* New since the visit in localStorage: cart\./], ['/quiet', null, /sign in and look by hand\.$/]]) { const got = about(`Private: ${path}`) || assert.fail(out + err); assert.equal(got.ok, ok, `${path}: ${got.text}`); assert.match(got.text, told); }
  assert.ok(!/Weber|59 euros/.test(out));
});

test('Private pages: a script that only this page loaded, and that was saved, is a remark with its name', async () => {
  const me = (file) => page('<h2>Your orders</h2><p id="who"></p>', { scripts: `<script src="${file}"></script><script src="/both.js"></script>` }); const js = (body, headers) => ({ type: 'text/javascript', body, headers }); const writes = "document.querySelector('#who').textContent = 'Ana, green tea';";
  const { about, out, err } = await tried({ '/': page('<p>Choose.</p>', { scripts: '<script src="/both.js"></script>' }), '/both.js': js('window.both = 1;'), '/orders': me('/me.js'), '/invoices': me('/part.4f3a9c1b.js'), '/letters': me('/dated.js'), '/me.js': js(writes), '/part.4f3a9c1b.js': js(writes), '/dated.js': js(writes, { 'Last-Modified': 'Mon, 01 Dec 2025 10:00:00 GMT' }) }, { lost: ['/orders', '/invoices', '/letters'] }, ['--private', 'orders,invoices,letters']);
  assert.match(about('Private: /orders')?.remark || out + err, /^New or changed since the visit in Cache storage: \/me\.js\./); for (const path of ['/invoices', '/letters']) assert.equal(about(`Private: ${path}`).remark, undefined, 'the same for everyone');
});

const scriptMove = (to) => `<!doctype html><head><script>location.replace('${to}')</script></head>`;
test('direct and script-redirected private loops stay unchecked without exposing the destination', async () => {
  const loop = '/loop?ticket=PRIVATE_TEST_VALUE';
  const result = await tried({
    '/account': scriptMove(loop),
    '/loop': { status: 302, headers: { Location: loop } },
  }, { lost: ['/account', '/loop'] }, ['--private', 'account,loop']);
  assert.doesNotMatch(result.out + result.err, /PRIVATE_TEST_VALUE/);
  assert.equal(result.code, 0, result.err + result.out);
  for (const path of ['/account', '/loop']) {
    const check = result.about('Private: ' + path);
    assert.equal(check.ok, null, result.out);
    assert.equal(check.answer, 'not checked', result.out);
    assert.match(check.text, /ERR_TOO_MANY_REDIRECTS/, result.out);
  }
});

test('a script redirects the start page before load and the destination registers the worker', async () => {
  const result = await tried({ '/': scriptMove('/en/'), '/en/': page('<p>English workshop and opening hours.</p>') }, {}, []);
  assert.equal(result.code, 0, result.err + result.out);
  assert.equal(result.about('Service worker').ok, true, result.out);
  assert.equal(result.about('Installable in Chrome').ok, true, result.out);
});

test('a private page redirects by script to a sign-in before load', async () => {
  const result = await tried({ '/account': scriptMove('/login') }, { lost: ['/account', '/login'] }, ['--private', 'account']);
  assert.equal(result.code, 0, result.err + result.out);
  const door = result.about('Private: /account');
  assert.equal(door.ok, null, result.out);
  assert.equal(door.answer, 'not checked', result.out);
  assert.match(door.text, /sign-in/, result.out);
});

test('Offline: a start page that leaves the site with a script is named, and a session in its path is hidden', async () => {
  const other = await start(); const own = await siteOf({ '/': `<!doctype html><title>Moved</title><p>One moment</p><script>location.replace('${other.url}/new/?t=geheim')</script>` }); const left = await check(own, '/'); await Promise.all([own.stop(), other.stop()]);
  assert.equal(left.code, 2, left.out); assert.match(left.err, /leads to http:\/\/127\.0\.0\.1:\d+\/new\/\?t=\[hidden\] with a script\. Check that address\./); assert.deepEqual(other.hits, []);
  const { out } = await tried({ '/': { status: 302, headers: { Location: '/shop/;jsessionid=GEHEIM123' } }, '/shop/;jsessionid=GEHEIM123': page('<p>Shop.</p>') }, {}, [], true); assert.match(out, /^The start page is \S+\/shop\/;jsessionid=\[hidden\]/); assert.ok(!out.includes('GEHEIM'));
});

/** The Playwright file with the settings that somebody would write for this shop. */
const SPEC = readFileSync(join(ROOT, 'skills/pwa-test/assets/pwa.spec.js'), 'utf8');
function specFor(pages, offlinePage) {
  let text = SPEC.replace(/const PAGES = \[[\s\S]*?\n\];/, () => `const PAGES = ${JSON.stringify(pages, null, 2)};`);
  if (offlinePage) text = text.replace("'[data-offline-fallback]'", () => JSON.stringify(offlinePage));
  assert.notEqual(text, SPEC, 'the settings are no longer where this test looks for them');
  return text;
}
const where = process.env.PWA_SKILLS_PLAYWRIGHT;
const tool = where && resolve(where, 'node_modules/@playwright/test/cli.js');
const skip = where || onlyPlaywright ? false : 'not run: PWA_SKILLS_PLAYWRIGHT names no folder with @playwright/test';

plain('Playwright: the file that people copy passes the good pages and none of the broken ones', { timeout: 500000, skip }, async () => {
  assert.ok(tool && existsSync(tool), `There is no @playwright/test in ${where || 'the folder that PWA_SKILLS_PLAYWRIGHT should name'}. Install it there: npm install @playwright/test`);
  const every = Object.entries(PAGES).map(([path, { text, answer }]) => ({ path, shows: `text=${text}`, good: answer === 'works' }));
  // A selector that many pages share is a bad sign. The test has to say so, and must not pass.
  const lazy = [{ path: '/', shows: 'h1', good: false }, { path: '/hours', shows: 'text=Closed in August', good: true }, { path: '/unsaved', shows: 'h1', good: false }, { path: '/unsaved-short', shows: '#own p', good: false }, { path: '/gone-200', shows: '#own p', good: false }];
  const cases = {
    marked: { pages: [{ path: '/', shows: 'text=Choose what you want', good: true }, ...every, { path: '/ticket', shows: '#code', good: false }], unknown: true },
    'as it comes': { site: 'marked', pages: [{ path: '/', good: false, says: /Write into "shows" at the top of this file what only \/ shows/ }], unknown: true },
    'without the mark': { pages: lazy, unknown: false },
    translated: { pages: lazy, offlinePage: 'text=Du bist offline', unknown: true },
    'with another heading': { pages: [{ ...lazy[0], good: true }, ...lazy.slice(1)], offlinePage: 'text=Back soon', unknown: true },
  };
  const dir = mkdtempSync(join(resolve(where), 'pwa-spec-'));        // inside, so that the file finds its package
  const sites = await Promise.all(Object.entries(cases).map(([name, { site }]) => shop(site || name)));
  try {
    const projects = Object.entries(cases).map(([name, { site, pages, offlinePage }], i) => {
      const testDir = join(dir, String(i)); mkdirSync(testDir); writeFileSync(join(testDir, 'pwa.spec.js'), site ? SPEC : specFor(pages.map(({ path, shows }) => ({ path, shows })), offlinePage));
      return { name, testDir, use: { baseURL: sites[i].url } };
    });
    writeFileSync(join(dir, 'package.json'), '{ "type": "module" }');
    writeFileSync(join(dir, 'playwright.config.js'), `export default ${JSON.stringify({ projects, fullyParallel: true, workers: 4, timeout: 40000, retries: 0, reporter: [['json', { outputFile: join(dir, 'report.json') }]], use: { launchOptions: { executablePath: findChrome() } } })};`);
    // The compiler cache belongs to this run. The same finally block removes it with the disposable project.
    const result = await run([tool, 'test', '--config', join(dir, 'playwright.config.js')], {
      cwd: dir, env: { ...process.env, PLAYWRIGHT_TRANSFORM_CACHE_DIR: join(dir, 'transform-cache') },
    });
    assert.ok(existsSync(join(dir, 'report.json')), `Playwright gave no report.\n${result.out}${result.err}`);
    const report = JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8'));
    assert.deepEqual(report.errors, []);
    const specs = []; const walk = (suite) => { specs.push(...(suite.specs || [])); (suite.suites || []).forEach(walk); }; report.suites.forEach(walk);
    const status = (project, title) => { const found = specs.flatMap((spec) => spec.tests.filter((item) => item.projectName === project && spec.title === title)); assert.equal(found.length, 1, `${project}: "${title}" ran ${found.length} times`); return { status: found[0].results.at(-1).status, error: found[0].results.at(-1).error?.message }; };
    let asserted = 0;
    const is = (project, title, good) => { const { status: got, error } = status(project, title); assert.equal(got, good ? 'passed' : title.includes('/stuck') ? 'timedOut' : 'failed', `${project}: ${title}\n${error || ''}`); asserted += 1; };      // a worker that never answers
    for (const [name, { pages, unknown }] of Object.entries(cases)) {
      for (const { path, good, says } of pages) { const title = `offline, ${path} shows its own content`; is(name, title, good); if (says) assert.match(status(name, title).error, says); }
      is(name, 'an unknown page shows our offline page', unknown);
      for (const title of ['the manifest has what an installable app needs', 'every icon and the start page load', 'the service worker file is never kept by the browser or a CDN']) is(name, title, true);
    }
    assert.equal(asserted, specs.length, 'every test of the file is judged here'); assert.ok(asserted > 40);
  } finally { await Promise.all(sites.map((site) => site.stop())); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
