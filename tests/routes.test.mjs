// What the two checks decide without a browser: which address a person means (the same answer in the audit, in the offline
// check and in the GitHub Action), and what a page proves that was opened without a connection.
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { ROOT } from '../src/library.mjs';
import { addressOf, belongsTo, hideValues, isSignIn, namesOf, routeOf, stepTo } from '../skills/pwa-audit/scripts/routes.mjs';
import { judge, ofSite } from '../skills/pwa-test/scripts/judge.mjs';
import { folder as openFolder } from './offline-site.mjs';
import { goodFiles, start as openSite } from './site.mjs';

// Node waits for an open server. So each one is closed after its test, also when a check failed before the line that stops it.
const sites = []; afterEach(() => Promise.all(sites.splice(0).map((site) => site.stop())));
const [folder, start] = [openFolder, openSite].map((make) => async (...all) => { const site = await make(...all); sites.push(site); return site; });

const AUDIT = join(ROOT, 'skills/pwa-audit/scripts/pwa-audit.mjs');
const run = (program, args, options) => new Promise((ok) => { const p = spawn(program, args, options); let out = '', err = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; }); p.on('exit', (code) => ok({ code, out, err })); });
const APP = 'https://example.com/app/';

test('the same name gives the same address for every tool', () => {
  const table = [
    ['account', APP, '/app/account'], ['/account', APP, '/account'], ['orders?view=recent#items', APP, '/app/orders?view=recent'], ['../account', APP, '/account'], ['./', APP, '/app/'],
    ['account', 'https://example.com/app', '/account'], ['account', 'https://example.com/app/index.html?x=1#top', '/app/account'], ['https://example.com/account', APP, '/account'], ['HTTPS://EXAMPLE.COM/a', APP, '/a'],
    ['projects/one%2Ftwo', APP, '/app/projects/one%2Ftwo'], ['café', APP, '/app/caf%C3%A9'], ['100%25', APP, '/app/100%25'], ['search?next=%2F..%2Fx', APP, '/app/search?next=%2F..%2Fx'],
  ];
  for (const [given, base, path] of table) assert.equal(routeOf(given, base).href, `https://example.com${path}`, given);
});

test('another site and every disguise of it are refused', () => {
  for (const given of ['https://evil.example/account', 'https://www.example.com/account', 'http://example.com/account', 'https://example.com:8443/account', '//evil.example/account', '//example.com/account', '/\\evil.example', '\\\\evil.example\\a', 'https:\\\\evil.example', '/\t/evil.example', '/\n/evil.example',
    'javascript:alert(1)', 'data:text/html,hi', 'file:///etc/passwd', 'ftp://example.com/', 'https://ana:pass@example.com/account', `https://example.com${'@'}evil.example/`, '%2f%2fevil.example', '/%2F/evil.example', '%2e%2e/account', '..%2faccount', '..%5caccount', '%252e%252e%252faccount', '%25252e%25252e/account', 'a%00b', '#/orders', '/#/orders', 'shop#!/orders', 'C:/Program Files/Git/account', 'https://[::1']) {
    assert.throws(() => routeOf(given, APP), (error) => error.message.length > 20 && !error.message.includes('pass@') && !/\n {4}at /.test(error.message), given);
  }
  assert.throws(() => routeOf('C:/Program Files/Git/account', APP), /folder of this computer.*whole address/);
  assert.equal(routeOf('https:evil.example/x', APP).origin, 'https://example.com', 'the URL standard reads this as a path of the same site');
  assert.equal(routeOf('account', 'https://ana:geheim@example.com/app/').href, 'https://example.com/app/account', 'a sign-in in the start address is not passed on'); assert.throws(() => addressOf('//evil.example', APP)); assert.doesNotThrow(() => addressOf('https://www.example.com/a', APP), 'the start page may still lead there');
});

test('a narrower border, for names and for redirects', () => {
  for (const given of ['account', '/app', '/app/x/../y', 'https://example.com/app/z']) assert.ok(routeOf(given, APP, '/app/').pathname.startsWith('/app'), given);
  for (const given of ['../account', '/account', '/application', '/app/../account', '/']) assert.throws(() => routeOf(given, APP, '/app/'), /outside \/app\//, given);
  assert.deepEqual(['/login', 'b', 'https://evil.example/login', '//evil.example', '/\\evil.example', 'http://example.com/a', 'https://a:b@example.com/'].map((to) => stepTo(to, `${APP}a`).open), [true, true, false, false, false, false, false]);
  assert.equal(stepTo('/login', APP, '/app/').open, false); assert.equal(stepTo('https://[', APP).url, null);
});

test('values never reach a report', () => {
  const cases = [
    ['/orders?view=recent&id=5', '/orders?view=[hidden]&id=[hidden]'], ['https://ana:pass@example.com/x?t=1#access_token=2', 'https://[hidden]@example.com/x?t=[hidden]'], ['/reset?8f3a9c', '/reset?[hidden]'],
    ['See /a?b=c=d, then (/e?f=g).', 'See /a?b=[hidden], then (/e?f=[hidden]).'], ['Is the address right? Add "start_url": "/".', 'Is the address right? Add "start_url": "/".'], ['Add content="#1d4ed8".', 'Add content="#1d4ed8".'], ['https://www.pwa.live/learn/pwa-checklist/', 'https://www.pwa.live/learn/pwa-checklist/'],
    ['(it leads to /login;jsessionid=GEHEIM456).', '(it leads to /login;jsessionid=[hidden]).'], ['https://example.com/shop/;sid=1;v=2/b?c=3', 'https://example.com/shop/;sid=[hidden];v=[hidden]/b?c=[hidden]'], ['/a%3Bjsessionid%3D5', '/a%3Bjsessionid%3D[hidden]'], ['It is sent as text/html;charset=utf-8, so', 'It is sent as text/html;charset=utf-8, so'],
  ];
  for (const [text, hidden] of cases) { assert.equal(hideValues(text), hidden); assert.equal(hideValues(hidden), hidden, 'twice is the same as once'); }
  const long = Date.now(); for (const part of ['#a', ';a', '/;a=']) hideValues(`/${part.repeat(2500)}`); assert.ok(Date.now() - long < 2000, 'a long word from a web page must not stop the check');
  assert.deepEqual(namesOf([`${APP}a`, `${APP}o?id=1`, `${APP}o?id=2`]), ['/app/a', '/app/o?id=[hidden] (1)', '/app/o?id=[hidden] (2)']);
});

test('which saved answers belong to a private page', () => {
  const page = (path) => `https://example.com${path}`;
  for (const saved of ['/account', '/account/', '/account?tab=2', '/account/orders/7']) assert.ok(belongsTo(page(saved), page('/account'), APP), saved);
  for (const saved of ['/accounts', '/app/account', '/']) assert.ok(!belongsTo(page(saved), page('/account'), APP), saved);
  assert.ok(!belongsTo('https://cdn.example.com/account', page('/account'), APP));
  assert.ok(belongsTo(page('/index.php?p=me&x=1'), page('/index.php?p=me'), APP)); assert.ok(!belongsTo(page('/index.php?p=help'), page('/index.php?p=me'), APP));
  assert.ok(belongsTo(APP, APP, APP)); assert.ok(!belongsTo(`${APP}offline.html`, APP, APP), 'not everything below a private start page is private');
});

test('a sign-in is recognized from the address alone', () => {
  const site = new URL('https://login.shop.example/app/');
  for (const address of ['https://login.shop.example/login', 'https://login.shop.example/people/sign_in', 'https://accounts.example.net/', 'https://login.example.net/x', 'https://a.example.net/oauth2/authorize?client_id=1', 'https://a.example.net/x?SAMLRequest=1', 'https://dev-1.example.net/app/sso/saml', 'https://a.example.net/x?client_id=1', 'https://login.shop.example/x?redirect_uri=1', 'https://login.shop.example/authenticate', 'https://a.example.net/authorize', 'https://login.shop.example/auth/google', 'https://login.shop.example/userlogin', 'https://login.shop.example/WebLogin', 'https://login.shop.example/user_login', 'https://login.shop.example/my-log-in', 'https://login.shop.example/UserSign-In']) assert.ok(isSignIn(new URL(address), site), address);
  for (const address of ['https://login.shop.example/orders', 'https://login.shop.example/authors/ana', 'https://login.shop.example/authenticated/orders', 'https://login.shop.example/authority', 'https://login.shop.example/invoices?client_id=7', 'https://files.example.net/7.pdf', 'https://login.shop.example/blog-in-depth/ana', 'https://login.shop.example/catalog-in-stock', 'https://login.shop.example/design-on-demand']) assert.ok(!isSignIn(new URL(address), site), address);
});

const privately = async (site, start, names, ...more) => { const result = await run(process.execPath, [AUDIT, site.url + start, '--private', names, ...more]); return { ...result, about: more.includes('--json') && result.out ? Object.fromEntries(JSON.parse(result.out).findings.filter(({ area, title }) => area === 'Private pages' && title.startsWith('/')).map(({ level, title }) => [title.split(' ')[0], level])) : null }; };

test('audit: the start page with and without a redirect to its folder', async () => {
  for (const [redirect, start, asked, level] of [[true, '/app/', '/app/account', 'error'], [true, '/app', '/app/account', 'error'], [false, '/app', '/account', 'ok']]) {
    const site = await folder({ redirect }); const result = await privately(site, start, 'account', '--json'); await site.stop();
    assert.deepEqual(result.about, { [asked]: level }, `${start}, redirect: ${redirect}`);
    assert.deepEqual(site.seen.filter((path) => /account/.test(path)), [asked], 'the server really got this request, and no other one');
  }
  const site = await folder(); const root = await privately(site, '/app/', '/account', '--json'); await site.stop();
  assert.deepEqual(site.seen.filter((path) => /no-such-page/.test(path)).sort(), ['/app/pwa-skills-no-such-page', '/pwa-skills-no-such-page'], 'the skill names these two');
  assert.deepEqual(root.about, { '/account': 'ok' }); assert.ok(!site.seen.includes('/app/account')); assert.equal(root.code, 0, root.out);
});

test('audit: a start page that leads to a language folder: the answer says how to name a page at the root', async () => {
  const orders = '<!doctype html><title>Orders of Ana</title><h1>Orders of Ana</h1><p>Three books and one lamp.</p>'; const files = goodFiles(); const home = files.get('/');
  const site = await start(files, (request, response, url) => { const to = { '/': [302, '', { Location: '/en/' }], '/en/': [200, home.body], '/account': [200, orders] }[url.pathname]; if (!to) return false; response.writeHead(to[0], { 'Content-Type': 'text/html', ...to[2] }).end(to[1]); return true; });
  const beside = await privately(site, '/', 'account', '--json'); const root = await privately(site, '/', '/account', '--json'); const nowhere = await privately(site, '/', 'orders', '--json'); const strict = await privately(site, '/', 'account', '--strict'); await site.stop();
  // 1.2.0 looked at /account here and found an open page. So the answer has to say that nobody looked at it now, and --strict fails.
  assert.deepEqual([beside.about, root.about, nowhere.about], [{ '/en/account': 'warning' }, { '/account': 'error' }, { '/en/orders': 'skipped' }]); assert.match(beside.out, /\/en\/account does not exist \(404\), but \/account does\. It was not checked\./); for (const { out } of [beside, nowhere]) assert.match(out, /For the root of the site write \/(account|orders)/); assert.deepEqual([beside.code, strict.code], [0, 1]);
});

test('audit: a start page that leads to another address of the site, such as www, sets the border', async () => {
  const site = await folder(); const front = await start(new Map(), (request, response) => { response.writeHead(301, { Location: `${site.url}/app/` }).end(); return true; });
  const result = await privately(front, '/', 'account', '--json'); const wrong = await privately(front, '/', `${front.url}/account`); await front.stop(); await site.stop();
  assert.deepEqual(result.about, { '/app/account': 'error' }); assert.deepEqual(front.hits, ['GET /', 'GET /']); assert.equal(wrong.code, 2); assert.ok(wrong.err.includes(site.url), 'the answer names the site that is meant');
});

test('audit: redirects are followed step by step and never to another site', async () => {
  const site = await folder(); const result = await privately(site, '/app/', 'away,files,chain,loop,back', '--json'); await site.stop();
  assert.deepEqual(result.about, { '/app/away': 'ok', '/app/files': 'skipped', '/app/chain': 'ok', '/app/loop': 'skipped', '/app/back': 'ok' }); assert.match(result.out, /\/app\/loop could not be checked \(302\)/);
  assert.deepEqual(site.heard, [], 'the other site got a request');
  assert.ok(site.seen.includes('/app/chain2?step=geheim') && site.seen.includes('/login?back=geheim'), 'steps on the own site are followed');
  assert.ok(!(result.out + result.err).includes('geheim'), 'a value from a redirect is in the report');
});

test('audit: an open page counts as open, also when the server gives the same page for everything below it', async () => {
  const orders = '<!doctype html><title>Orders of Ana</title><h1>Orders of Ana</h1><p>Three books and one lamp, sent to Main Street 1 on Monday.</p>';
  const site = await start(undefined, (request, response, url) => { if (!url.pathname.startsWith('/account')) return false; response.writeHead(200, { 'Content-Type': 'text/html' }).end(orders); return true; });
  const result = await privately(site, '/', 'account,account/,account/orders', '--json'); await site.stop();
  assert.deepEqual(result.about, { '/account': 'error', '/account/': 'error', '/account/orders': 'error' }); assert.equal(result.code, 1);
});

test('audit: an open page of a customer is open, also when its address has a client_id', async () => {
  const site = await start(undefined, (request, response, url) => { if (!url.pathname.startsWith('/invoices')) return false; if (url.search) response.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><h1>Invoices of Ana</h1><p>Three books and one lamp, sent to Main Street 1.</p>'); else response.writeHead(302, { Location: '/invoices/all?client_id=7' }).end(); return true; });
  const result = await privately(site, '/', 'invoices', '--json'); await site.stop();
  assert.deepEqual(result.about, { '/invoices': 'error' }); assert.equal(result.code, 1);
});

test('audit: an app that shows itself for every address is no open page, at the root and in a folder', async () => {
  const app = (name) => `<!doctype html><title>${name}</title><p>The ${name} starts in a moment. Please wait until everything is here.</p>`;
  const site = await start(undefined, (request, response, url) => { response.writeHead(200, { 'Content-Type': 'text/html' }).end(url.pathname === '/app/' ? '<!doctype html><h1>Start</h1>' : app(url.pathname.startsWith('/app/') ? 'shop' : 'blog')); return true; });
  const result = await privately(site, '/app/', 'account,/account', '--json'); await site.stop();
  assert.deepEqual(result.about, { '/app/account': 'skipped', '/account': 'skipped' });
});

test('command: "pwa-skills audit" gives the same answers', async () => {
  const site = await folder(); const answers = [];
  for (const name of ['account', '/account']) { const { code, out } = await run(process.execPath, [join(ROOT, 'cli/pwa-skills.mjs'), 'audit', `${site.url}/app`, '--private', name]); answers.push([code, /(ERROR|OK {3}) Private pages: (\S+)/.exec(out).slice(1).join(' ')]); }
  await site.stop(); assert.deepEqual(answers, [[1, 'ERROR /app/account'], [0, 'OK    /account']]); assert.deepEqual(site.seen.filter((path) => /account/.test(path)), ['/app/account', '/account']);
});

test('audit: refused names never cause a request, and nothing secret is printed', async () => {
  const site = await folder();
  for (const name of ['//evil.example/x?t=geheim', 'https://ana:geheim@example.com/', 'javascript:geheim', '..%2faccount', '/\\evil.example']) { const result = await privately(site, '/app/', name); assert.equal(result.code, 2, name); assert.ok(result.err.trim() && !/geheim@|t=geheim|\n {4}at /.test(result.err), result.err); }
  assert.deepEqual(site.seen, [], 'nothing was asked, not even the start page');
  const other = await privately(site, '/app/?key=geheim', `${site.foreign}/account?t=geheim`); assert.equal(other.code, 2); assert.match(other.err, /not a path of this site/); assert.deepEqual(site.seen, ['/app/?key=geheim']); assert.deepEqual(site.heard, []);
  for (const format of ['--json', '--markdown', '--strict']) {
    const result = await privately(site, '/app/?key=geheim', 'orders?customer=geheim&view=geheim', format);
    assert.equal(result.code, 1, result.err); assert.match(result.out, /\/app\/orders\?customer=\[hidden\]&view=\[hidden\] opens without a sign-in/); assert.match(result.out, /\/app\/\?key=\[hidden\]/); assert.ok(!(result.out + result.err).includes('geheim'), format);
  }
  assert.ok(site.seen.includes('/app/orders?customer=geheim&view=geheim'), 'the server gets the real address'); await site.stop();
  const down = await run(process.execPath, [AUDIT, 'http://ana:geheim@127.0.0.1:9/?t=geheim']); assert.equal(down.code, 2); assert.ok(!down.err.includes('geheim'), down.err);
});

test('audit: values stay out of every finding, and two addresses that look the same get a number', async () => {
  const site = await folder(); site.files.get('/').body = site.files.get('/').body.replace('/manifest.webmanifest', '/gone.webmanifest?token=geheim');
  const main = site.files.get('/'); const front = await start(new Map([['/', main]])); const broken = await privately(front, '/', 'account'); await front.stop();
  assert.match(broken.out, /\/gone\.webmanifest\?token=\[hidden\]/); assert.ok(!broken.out.includes('geheim'), broken.out);
  const manifest = site.files.get('/manifest.webmanifest'); manifest.body = manifest.body.replace('/icons/icon-192.png', '/gone.png?token=geheim'); main.body = main.body.replace('/gone.webmanifest?token=geheim', '/manifest.webmanifest');
  const icons = await start(site.files); const lost = await privately(icons, '/', 'account'); await icons.stop(); assert.match(lost.out, /\/gone\.png\?token=\[hidden\] does not load/); assert.ok(!lost.out.includes('geheim'), lost.out);
  const two = await privately(site, '/app/', 'orders?id=1,orders?id=2'); await site.stop();
  assert.match(two.out, /orders\?id=\[hidden\] \(1\) opens/); assert.match(two.out, /orders\?id=\[hidden\] \(2\) opens/);
});

test('audit: a start_url with a query is explained without its value', async () => {
  const site = await folder(); const file = site.files.get('/manifest.webmanifest'); const data = JSON.parse(file.body); delete data.id; data.start_url = '/?from=home'; site.files.set('/manifest.webmanifest', { ...file, body: JSON.stringify(data) });
  const result = await privately(site, '/app/', '/account', '--json'); await site.stop();
  assert.match(JSON.parse(result.out).findings.find(({ title }) => title.startsWith('id is missing')).fix, /same text as start_url/); assert.ok(!result.out.includes('from=[hidden]"'));
});

/** The shell script of the Action, read from action.yml and started like GitHub does it. */
const bash = process.platform === 'win32' ? [process.env.ProgramFiles, process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs')].filter(Boolean).map((dir) => join(dir, 'Git/bin/bash.exe')).find((path) => existsSync(path)) : 'bash';
async function action(inputs) {
  const text = readFileSync(join(ROOT, 'action.yml'), 'utf8').replace(/\r\n/g, '\n');
  const [, script] = /\n {6}run: \|\n((?: {8}.*\n|\n)+)/.exec(text);
  const env = Object.fromEntries([.../\n {6}env:\n((?: {8}.*\n)+)/.exec(text)[1].matchAll(/^ {8}(\w+): (.*)$/gm)].map(([, name, value]) => [name, value.replace(/\$\{\{ (\S+) \}\}/g, (_, key) => (key === 'github.action_path' ? ROOT.replaceAll('\\', '/').replace(/\/$/, '') : inputs[key.replace('inputs.', '')] ?? new RegExp(`\\n  ${key.replace('inputs.', '')}: \\{.*default: "?([^"}]*?)"? \\}`).exec(text)?.[1] ?? ''))]));
  const dir = mkdtempSync(join(tmpdir(), 'pwa-action-'));
  const result = await run(bash, ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], { env: { ...process.env, ...env, RUNNER_TEMP: dir.replaceAll('\\', '/'), GITHUB_STEP_SUMMARY: `${dir.replaceAll('\\', '/')}/summary.md` } });
  const summary = existsSync(join(dir, 'summary.md')) ? readFileSync(join(dir, 'summary.md'), 'utf8') : ''; rmSync(dir, { recursive: true });
  return { ...result, summary, env };
}

test('action: the same answers, in the summary and as exit code', { skip: bash ? false : 'not run: there is no Git Bash on this computer' }, async () => {
  const site = await folder();
  const bad = await action({ target: `${site.url}/app`, private: 'account' });
  assert.equal(bad.env.PRIVATE, 'account'); assert.equal(bad.code, 1, bad.err); assert.match(bad.summary, /ERROR \| Private pages \| \/app\/account opens without a sign-in/); assert.equal(bad.summary.trim(), bad.out.trim());
  assert.ok(site.seen.includes('/app/account') && !site.seen.includes('/account')); site.seen.length = 0;
  const good = await action({ target: `${site.url}/app`, private: '/account' });
  assert.equal(good.code, 0, good.err + good.out); assert.match(good.summary, /OK \| Private pages \| \/account asks for a sign-in/); assert.ok(site.seen.includes('/account') && !site.seen.includes('/app/account')); site.seen.length = 0;
  const two = await action({ target: `${site.url}/app/`, private: '/account,orders?customer=geheim' });
  assert.equal(two.code, 1); assert.match(two.summary, /\/app\/orders\?customer=\[hidden\] opens/); assert.ok(!(two.summary + two.out + two.err).includes('geheim')); assert.ok(site.seen.includes('/account')); site.seen.length = 0;
  const refused = await action({ target: `${site.url}/app/`, private: '//evil.example/account' });
  assert.equal(refused.code, 2); assert.match(refused.err, /two slashes/); assert.match(refused.summary, /could not run/); assert.deepEqual(site.seen, []);
  assert.deepEqual(site.heard, []); await site.stop();
});

test('action: a build folder, and the folder of the site that it belongs into', { skip: bash ? false : 'not run: there is no Git Bash on this computer' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pwa-build-'));
  for (const [path, { body }] of goodFiles()) { if (path !== '/' && !/\.\w+$/.test(path)) continue; const to = join(dir, path === '/' ? 'index.html' : path); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, body); }
  const target = dir.replaceAll('\\', '/'); const answers = [];
  for (const base of ['', '/', '/shop/', 'my/shop']) { const { code, summary, err } = await action({ target, base }); answers.push([base, code, /\| ERROR \| Manifest \| ([^|]*)/.exec(summary)?.[1].trim() ?? '', / is outside of (\S+),/.exec(summary)?.[1] ?? '', err]); }
  // strict: a warning fails too. source: the line in the source is named.
  mkdirSync(join(dir, 'src')); for (const at of ['index.html', 'src/index.html']) writeFileSync(join(dir, at), goodFiles().get('/').body.replace(' lang="en"', ' data-page="home"'));
  const [loose, strict, source] = [await action({ target }), await action({ target, strict: 'true' }), await action({ target, source: `${target}/src` })];
  assert.deepEqual([loose.code, strict.code, source.code], [0, 1, 0], strict.err); assert.match(strict.summary, /WARN \| Page \| The page does not say its language/); assert.match(loose.summary, /language\. \| [^|]*\/index\.html:1/); assert.doesNotMatch(loose.summary, /src\/index\.html/); assert.match(source.summary, /language\. \| [^|]*\/src\/index\.html:1/);
  assert.match(readFileSync(join(ROOT, 'action.yml'), 'utf8'), /account is next to the final address of the start page/, 'the same words as in the skill');
  rmSync(dir, { recursive: true });
  const lost = 'The manifest does not load (404).'; assert.deepEqual(answers, [['', 0, '', '', ''], ['/', 0, '', '', ''], ['/shop/', 1, lost, '/shop/', ''], ['my/shop', 1, lost, '/my/shop/', '']]);
});

// What a page proves. The same cases with a real browser are in offline.test.mjs.
const SITE = 'https://example.com';
const view = (path, own, more) => ({ address: SITE + path, status: 200, title: 'Shop', heading: 'Shop', words: `Welcome to the shop ${own}`.split(' '), parts: 0, marked: false, password: false, controlled: true, broken: 0, missing: [], errorPage: false, ...more });
const HOURS = view('/hours', 'Open on Monday from nine to six');
const FALLBACK = view('/never-visited-2', 'No connection Try it again later');
const MISSING = view('/never-visited-1', 'Page not found', { status: 404 });
const decide = (now, more = {}) => judge({ asked: `${SITE}/hours`, was: HOURS, now: { ...HOURS, ...now }, strange: FALLBACK, unknown: [MISSING], others: [view('/', 'Choose what to do', { home: true })], ...more });

test('only its own content is a pass', () => {
  assert.equal(decide({}).answer, 'works'); assert.equal(decide({}, { strange: null, unknown: [], others: [] }).answer, 'works');
  assert.equal(decide({ words: 'You are offline now Welcome to the shop Open on Monday from nine to six'.split(' ') }).answer, 'works', 'a message above the content is fine');
  const less = { words: HOURS.words.slice(0, -1) }; assert.equal(decide(less).answer, 'not proven', 'until six is not until'); const button = decide(less, { was: { ...HOURS, buttons: ['six'] } }); assert.equal(button.answer, 'works'); assert.match(button.text, /1 of 6 words that only this page has cannot be seen any more/); assert.doesNotMatch(decide({}).text, /cannot be seen/);
  assert.match(decide({ broken: 2 }).text, /2 pictures are missing/); assert.match(decide({ foreign: ['cdn.example.com'] }).text, /script or style from cdn\.example\.com did not load/);
  for (const [now, text] of [[{ words: [] }, /empty page/], [{ words: MISSING.words }, /Shows the page for addresses that do not exist/], [{ words: view('/', 'Choose what to do').words }, /Shows the page \/, not/], [{ errorPage: true, error: 'no answer within 20 seconds' }, /no answer within 20 seconds/]]) assert.match(decide(now).text, text);
  assert.match(decide({}, { was: { ...HOURS, status: 404 } }).text, /error here \(404\), also with a connection/); assert.equal(decide({}, { was: { ...HOURS, status: 404 } }).answer, 'fails');
  // Pages can share much text that the offline page does not have. It must not hide that the page's own words are gone.
  const shared = 'We repair lamps chairs radios and bicycles since nineteen seventy four and our door is open for everybody who wants to look around'; const bench = view('/hours', `${shared} Order twelve is ready`);
  assert.equal(decide({ words: view('/hours', `${shared} Loading`).words }, { was: bench, others: [view('/', `${shared} Choose what to do`, { home: true })] }).answer, 'fails');
  const fails = {
    'the offline page': { words: FALLBACK.words }, 'the mark': { marked: true }, 'an error page': { errorPage: true }, 'an error status': { status: 503 }, 'the start page': { words: view('/', 'Choose what to do').words }, 'the page for unknown addresses': { words: MISSING.words },
    'another address': { address: `${SITE}/` }, 'the sign-in page': { address: `${SITE}/login` }, 'another site': { left: 'https://login.example.net/' }, 'no worker': { controlled: false }, 'nothing at all': { words: [] }, 'the menu only': { words: 'Welcome to the shop'.split(' ') }, 'a small part': { words: 'Welcome to the shop Open'.split(' ') },
  };
  // A list can show the same data as the page itself. What is left then is only the heading of the empty page.
  const [list, details] = [view('/repairs', 'All repairs Order twelve two chairs ready on Friday'), view('/hours', 'Details Order twelve two chairs ready on Friday')];
  assert.equal(decide({ words: 'Welcome to the shop Details Loading'.split(' ') }, { was: details, others: [list] }).answer, 'fails'); assert.equal(decide({ words: details.words }, { was: details, others: [list] }).answer, 'works');
  for (const [name, now] of Object.entries(fails)) { const { answer, text } = decide(now); assert.equal(answer, 'fails', `${name}: ${text}`); assert.ok(text.length > 15 && !text.includes('undefined'), text); }
});

// One record in place of another: nearly the same text, and nothing failed to load.
const RECORDS = {
  ticket: ['Ticket QX 4821 Hamburg to Berlin departure platform 4 coach 7 seat 12A passenger Ana Berg please show this at the gate', { id: ['4821', '4822'], platform: ['4', '9'], seat: ['12A', '14C'], passenger: ['Ana', 'Ben'], station: ['Berlin', 'Bremen'] }],
  booking: ['Booking 7310 room 214 two nights from 3 May 2027 for two people with breakfast in the small house by the harbour', { id: ['7310', '7311'], room: ['214', '412'], day: ['3', '4'] }],
  order: ['Order 55012 one lamp and three chairs sent to Main Street 1 total 240 euros paid by card thank you for buying from us', { id: ['55012', '55021'], total: ['240', '420'], house: ['1', '11'] }],
  invoice: ['Invoice 2027 0045 for the repair of one radio 80 euros payable until 31 January thank you very much for your visit', { id: ['0045', '0054'], amount: ['80', '180'], month: ['January', 'March'] }],
};
test('what excuses another word has limits, so that no other record gets through', () => {
  const was = view('/ticket', RECORDS.ticket[0]); const ask = (now, more) => judge({ asked: was.address, was, now: { ...was, ...now }, strange: FALLBACK, unknown: [MISSING], ...more });
  const swap = (a, b) => { const [i, j] = [a, b].map((word) => was.words.indexOf(word)); return was.words.with(i, b).with(j, a); };
  // Every excuse has its limit. A message does not explain a number that is gone,
  const i4 = was.words.indexOf('4821'); assert.equal(ask({ words: was.words.toSpliced(i4, 1, 'no', 'internet', 'today'), said: [['no', 'internet', 'today']] }).answer, 'not proven', 'a message in place of a number');
  assert.equal(ask({ words: was.words.with(was.words.indexOf('Berlin'), 'Rejected'), said: [['Rejected']] }).answer, 'not proven', 'a state in a status element'); assert.equal(ask({ words: was.words.toSpliced(9, 0, 'Cancelled'), said: [['Cancelled']] }).answer, 'not proven', 'one new word there');
  // a live region with half of the page is no message, also when all of it is new, and neither is one with mostly old words,
  const few = { ...was, words: was.words.slice(0, 12) }; const other = [...few.words.slice(0, 9), 'Ben', 'Holm', 'Oslo']; assert.equal(ask({ ...few, words: other, said: [other.slice(-3).concat(few.words.slice(2, 9))] }, { was: few, server: few, later: [few, few] }).answer, 'not proven', 'mostly old words');
  // places far from each other that change are no reason for what stands between them, and a number between two near ones has to be the same.
  const line = 'One two three four Ana five six seven eight nine ten eleven twelve'.split(' '); const at = (list, ...pairs) => { const copy = [...list]; for (const [i, word] of pairs) copy[i] = word; return copy; }; const both = { ...was, words: [...was.words, ...line] }; const n = was.words.length;
  const far = [1, 2].map((x) => ({ ...both, words: at(both.words, [n, `clock${'ab'[x - 1]}`], [n + 12, `count${'ab'[x - 1]}`]) })); assert.equal(ask({ words: at(both.words, [n + 4, 'Ben']) }, { was: both, server: both, later: far }).answer, 'not proven', 'between two places far away');
  const seat = { ...both, words: at(both.words, [n + 4, '12']) }; const near = [1, 2].map((x) => ({ ...seat, words: at(seat.words, [n + 3, `clock${'ab'[x - 1]}`], [n + 5, `count${'ab'[x - 1]}`]) })); assert.equal(ask({ words: at(seat.words, [n + 4, '14']) }, { was: seat, server: seat, later: near }).answer, 'not proven', 'a number between two that change');
  // A list that the server mixes says nothing about two words outside of it.
  const listed = { ...both, words: [...both.words, 'red', 'green', 'blue'] }; const mixed = { ...both, words: [...both.words, 'blue', 'red', 'green'] }; const moved = swap('Hamburg', 'Berlin'); assert.equal(ask({ words: [...moved, ...line, 'green', 'blue', 'red'] }, { was: listed, server: listed, later: [mixed, mixed] }).answer, 'not proven', 'the way back above a mixed list');
});

test('another ticket, booking, order or invoice with nearly the same text is never a pass', () => {
  for (const [kind, [text, changes]] of Object.entries(RECORDS)) {
    const was = view(`/${kind}`, text); const ask = (now, more) => judge({ asked: was.address, was, now: { ...was, ...now }, strange: FALLBACK, unknown: [MISSING], others: [view('/', 'Choose what to do', { home: true })], ...more });
    assert.equal(ask({}).answer, 'works', kind);
    for (const [what, [from, to]] of Object.entries(changes)) {
      const at = was.words.indexOf(from); assert.ok(at > 0, `${kind} ${what}`); const words = was.words.with(at, to);
      const said = ask({ words }); assert.equal(said.answer, 'not proven', `${kind}, another ${what}: ${said.text}`); assert.ok(![from, to].some((value) => value.length > 1 && said.text.includes(value)), `no value in the answer: ${said.text}`);
      assert.equal(ask({ words }, { server: was, later: [was, was] }).answer, 'not proven', `${kind} ${what}: the server still says what it said before`);
      assert.equal(ask({ words }, { server: was, later: [{ ...was, words }] }).answer, 'works', `${kind} ${what}: this really changes at every visit`);
      if (/\d/.test(from)) assert.equal(ask({ words: was.words.toSpliced(at, 1) }).answer, 'not proven', `${kind} ${what}: a number is missing`);
    }
  }
  // The numbers are all there, but not in their places. And a message above the page moves everything without changing it.
  const was = view('/ticket', RECORDS.ticket[0]); const ask = (now, more) => judge({ asked: was.address, was, now: { ...was, ...now }, strange: FALLBACK, unknown: [MISSING], ...more });
  const [platform, coach] = ['4', '7'].map((word) => was.words.indexOf(word)); assert.equal(ask({ words: was.words.with(platform, '7').with(coach, '4') }).answer, 'not proven', 'platform and coach have changed places');
  assert.equal(ask({ words: ['You', 'are', 'offline', 'since', '5', 'minutes', ...was.words] }).answer, 'works');
  const swap = (a, b) => { const [i, j] = [a, b].map((word) => was.words.indexOf(word)); return was.words.with(i, b).with(j, a); }; assert.equal(ask({ words: swap('Hamburg', 'Berlin') }).answer, 'not proven', 'the way back is another ticket');
  assert.equal(ask({ words: swap('Hamburg', 'Berlin') }, { server: was, later: [{ ...was, words: swap('Hamburg', 'Berlin') }] }).answer, 'works', 'a list that the server mixes itself');
  // The worker showed the wrong one with a connection too. Only the server knows.
  const wrong = { ...was, words: was.words.with(platform, '9') }; assert.equal(ask(wrong, { was: wrong }).answer, 'works', 'nobody has asked the server yet'); assert.equal(ask(wrong, { was: wrong, server: was, later: [was, was] }).answer, 'not proven');
  assert.equal(ask(wrong, { was: wrong, server: { ...was, status: 503, words: ['Busy'] } }).answer, 'works', 'a server with a problem is no measure');
  // Words that were added: a message about the connection is fine, a ticket that is cancelled is not.
  const plus = (at, ...words) => was.words.toSpliced(at, 0, ...words); assert.equal(ask({ words: plus(9, 'not') }).answer, 'not proven'); assert.equal(ask({ words: plus(99, 'Cancelled', 'on', '12', 'March') }).answer, 'not proven'); assert.equal(ask({ words: plus(9, 'No', 'connection') }).answer, 'not proven', 'two words are no message'); assert.equal(ask({ words: plus(0, 'Saved', 'copy'), said: [['Saved', 'copy']] }).answer, 'works', 'a place for messages'); const swapped = was.words.with(was.words.indexOf('Berlin'), 'Bremen'); assert.equal(ask({ words: swapped, said: [swapped.slice(0, 9)] }).answer, 'not proven', 'a live region around the ticket');
  // Whole figures with their sign, currency and separators, and what stands in fields, menus and heads.
  for (const [from, to] of [['200', '1,200'], ['INV-2024', 'INV-2024-7'], ['50.20', '-50.20'], ['$480', '€480'], ['12:30', '13:30']]) { const own = { ...was, figures: ['4', from, '7'] }; const other = { ...own, figures: ['4', to, '7'] }; assert.equal(ask(other, { was: own, server: own, later: [own, own] }).answer, 'not proven', `${from} is not ${to}`); assert.equal(ask(own, { was: own, server: own }).answer, 'works'); }
  const filled = { ...was, fields: ['FR', '4821', 'Monday'] }; assert.equal(ask({ ...filled, fields: ['FR', '4821', 'Friday'] }, { was: filled, server: filled }).answer, 'not proven', 'a field');
  const menu = { ...was, around: ['Connected', 'Help'] }; const { answer: said, remark } = ask({ ...menu, around: ['Hors', 'connexion', 'Help'] }, { was: menu, server: menu }); assert.equal(said, 'works', 'a sign in the head of the page'); assert.match(remark, /in the menus, the head or the foot/);
  assert.equal(ask({ words: was.words.with(was.words.indexOf('Berlin'), 'Offenbach') }).answer, 'not proven', 'Offenbach is a town, not "offline"'); assert.equal(ask({ words: [...was.words, 'You', 'are', 'off', 'line'] }).answer, 'works');
  assert.equal(ask({ words: was.words.toSpliced(was.words.indexOf('passenger'), 1) }).answer, 'not proven', 'a word is gone'); assert.equal(ask({ words: was.words.toSpliced(was.words.indexOf('gate'), 1) }, { was: { ...was, buttons: ['gate'] } }).answer, 'works', 'the label of a button that needs a connection');
  // Lists, quotes and offers that the server mixes. Nothing of it may depend on luck.
  let seed = 7; const dice = (n) => { seed = (seed * 48271) % 2147483647; return Math.floor((seed / 2147483647) * n); }; const mix = (list) => { const left = [...list]; return list.map(() => left.splice(dice(left.length), 1)[0]); };
  const goods = ['Lamp 40', 'Chair 85', 'Radio 60', 'Bell 15', 'Drum 120', 'Kettle 35'].map((text) => text.split(' ')); const quotes = ['Bread always tastes better with friends', 'Old ovens never sleep in cold winters', 'Flour water and salt and nothing else', 'The harbour is quiet with the first snow', 'A good chair has a long memory'].map((text) => text.split(' '));
  for (const [name, some, most] of [['six goods in any order', () => mix(goods).flat(), 0.02], ['three goods in any order', () => mix(goods.slice(0, 3)).flat(), 0.03], ['one quote of five', () => quotes[dice(5)], 0.02], ['three offers of six', () => mix(goods).slice(0, 3).flat(), 0.07]]) {
    let bad = 0; const look = () => ({ ...was, words: [...was.words, ...some(), 'See', 'you', 'soon'] }); for (let i = 0; i < 400; i += 1) { const [a, b, c] = [look(), look(), look()]; const { answer, text } = ask(b, { was: a, server: c, later: [look(), look(), look(), look()] }); if (answer === 'not proven' && /another record/.test(text)) bad += 1; } assert.ok(bad / 400 <= most, `${name}: ${bad} of 400 are called another record`);
  }
  // One word that the offline page has too is no message about the connection.
  const OFF = { ...was, address: 'https://e.com/offline.html', marked: true, title: 'Offline', heading: 'Not connected', words: 'You are not connected and this page is not saved yet'.split(' ') }; assert.equal(ask({ words: was.words.toSpliced(9, 0, 'not') }, { server: was, later: [was, was], strange: OFF }).answer, 'not proven', 'is not paid'); assert.equal(ask({ words: was.words.toSpliced(9, 0, 'not', 'yet') }, { server: was, later: [was, was], strange: OFF }).answer, 'not proven', 'is not yet paid');
  const bannered = ask({ words: ['This', 'page', 'is', 'not', 'saved', 'yet', ...was.words] }, { server: was, later: [was, was], strange: OFF }); assert.equal(bannered.answer, 'works'); assert.match(bannered.remark, /A message has/);
  assert.equal(ask({ words: was.words.with(platform, 'saved') }, { server: was, later: [was, was], strange: OFF }).answer, 'not proven', 'a word of the offline page in place of another');
  // The first visit has a bar for cookies, and the copy is from it. For another record the first visit is no excuse.
  const bar = { ...was, words: [...was.words, 'We', 'use', 'cookies', 'here'] }; const first = ask(bar, { was: bar, server: was, later: [was, was], guest: bar }); assert.equal(first.answer, 'works'); assert.match(first.remark, /not send the same text at every visit/); assert.equal(ask(wrong, { was: wrong, server: was, later: [was, was], guest: was }).answer, 'not proven'); const nothing = { ...was, words: [...was.words.slice(0, 5), ...'You have not ordered anything until now so there is nothing here'.split(' ')] }; assert.equal(ask({ words: swap('Hamburg', 'Berlin') }, { server: was, later: [was, was], guest: nothing, guestLater: [nothing] }).answer, 'not proven', 'a first visitor sees no order'); assert.match(ask(wrong, { was: wrong, server: was }).text, /Both with and without a connection/); const chosen = { ...was, fields: ['Window'] }; assert.ok(!/Both with/.test(ask({ ...chosen, fields: ['Aisle'] }, { was: chosen, server: chosen, later: [chosen, chosen] }).text), 'only the copy is wrong');
  assert.match(ask(was, { was: { ...was, asked: true }, server: null }).remark, /nobody compared it with the server itself/);
  // On a longer page an explained change is no reason for any doubt.
  const long = (n) => ({ ...was, words: [...was.words, ...Array.from({ length: 40 }, (_, i) => `word${'abcdefghij'[i % 10]}${'klmn'[i % 4]}`), ...quotes[n]] }); assert.equal(ask(long(1), { was: long(0), server: long(2), later: [long(3), long(4), long(0), long(1)] }).answer, 'works', 'a quote under a longer page');
  const garden = { ...was, words: 'Connected Garden The roses need water in the morning and shade at noon Little Workshop We repair chairs in a small street and this is a list of what we do'.split(' ') }; const note = 'No internet this is a saved copy'.split(' ');
  assert.equal(ask({ ...garden, words: [...note, ...garden.words.slice(1)], said: [note] }, { was: garden, server: garden, later: [garden, garden] }).answer, 'works', 'a message with small words that the page has too');
  // A clock may run. Another number on the same page may not hide behind it.
  const clock = { ...was, figures: ['14:05', '10:21'] }; const later = { ...clock, figures: ['14:05', '10:23'] }; const after = { ...clock, figures: ['14:05', '10:24'] };
  assert.equal(ask(later, { was: clock }).differs, true, 'the server has to be asked'); assert.equal(ask(later, { was: clock, server: clock, later: [after] }).answer, 'works', 'the clock'); assert.equal(ask({ ...later, figures: ['14:35', '10:23'] }, { was: clock, server: clock, later: [after] }).answer, 'not proven', 'another departure');
  const quote = { ...was, words: [...was.words, 'Bread', 'tastes', 'better'] }; const other = { ...was, words: [...was.words.with(platform, '9'), 'Ovens', 'never', 'sleep'] }; const third = { ...was, words: [...was.words, 'Flour', 'and', 'salt'] };
  assert.equal(ask(other, { was: quote, server: quote, later: [third] }).answer, 'not proven', 'a new quote does not excuse another platform'); assert.equal(ask({ words: [...was.words, 'Ovens', 'never', 'sleep'] }, { was: quote, server: quote, later: [third] }).answer, 'works', 'only the quote');
  // Around the page and in the title of the window.
  const head = { ...was, outside: ['Your', 'ticket', '4821'] }; assert.equal(ask({ outside: ['Your', 'ticket', '4822'] }, { was: head }).answer, 'not proven');
  assert.equal(ask({ title: 'Ticket 4822' }, { was: { ...was, title: 'Ticket 4821' } }).answer, 'not proven'); assert.equal(ask({ title: '(3) Shop' }, { was: { ...was, title: '(2) Shop' }, later: [{ ...was, title: '(1) Shop' }] }).answer, 'works');
});

test('a first visit, a swapped field and a message each excuse only what belongs to them', () => {
  const was = view('/ticket', RECORDS.ticket[0]); const ask = (now, more) => judge({ asked: was.address, was, now: { ...was, ...now }, strange: FALLBACK, unknown: [MISSING], server: was, later: [was, was], ...more });
  const at = was.words.indexOf('Berlin'); const plus = (...words) => ({ ...was, words: [...was.words, ...words] }); const swapped = (...words) => was.words.toSpliced(at, 1, ...words);
  // The server gives every visitor a number of their own. This visitor has 12, and 4711 belongs to somebody else.
  const own = plus('Your', 'number', '12'); const visit = { was: own, server: own, later: [own, own], guest: plus('Your', 'number', '19'), guestLater: [plus('Your', 'number', '26')] };
  assert.equal(ask(own, visit).answer, 'works'); assert.equal(ask(plus('Your', 'number', '4711'), visit).answer, 'not proven', 'the number of another visitor');
  // Two looks of a first visitor: what changes between them may be another one in the copy too.
  const bar = (tip) => plus('Tip', 'for', 'new', 'guests', tip); assert.equal(ask(bar('bread'), { was: bar('bread'), guest: bar('salt'), guestLater: [bar('water')] }).answer, 'works', 'a tip that only a first visitor sees'); assert.equal(ask(bar('bread'), { was: bar('bread'), guest: bar('salt'), guestLater: [bar('salt')] }).answer, 'not proven', 'every first visitor sees the same tip, and it is another one');
  // Two fields have changed places. Their words are all there.
  for (const part of ['fields', 'outside', 'figures']) { const right = { ...was, [part]: ['Rome', 'Paris', 'Monday'] }; assert.equal(ask({ ...right, [part]: ['Paris', 'Rome', 'Monday'] }, { was: right, server: right, later: [right, right] }).answer, 'not proven', part); }
  // An empty field is in the list with "-". A value that was not there is another record. One that is gone has a remark of its own.
  const form = (...fields) => ({ ...was, fields, filled: fields.filter((value) => value !== '-').length }); const typed = form('Ana', '-', 'Oslo', '7'); const all = { was: typed, server: typed, later: [typed, typed] };
  assert.equal(ask(form('Ana', 'Ben', 'Oslo', '7'), all).answer, 'not proven', 'a field that was empty'); assert.match(ask(form('Ana', '-', '-', '7'), all).text, /1 of 3 fields that were filled in are empty/);
  // Words of the offline page are only a message when two of them stand side by side.
  const strange = { ...FALLBACK, words: 'Sorry this workshop cannot be reached without any network now'.split(' ') };
  assert.equal(ask(plus('cannot', 'be', 'reached'), { strange }).answer, 'works'); assert.equal(ask(plus('network', 'workshop', 'sorry'), { strange }).answer, 'not proven', 'the same words without their order');
  // A place for messages. In place of something else a message is longer than that, and it is mostly new and no large part of the page.
  const said = (words, all, more) => ask({ words: all, said: [words] }, more).answer;
  assert.equal(said(['Bremen', 'instead'], swapped('Bremen', 'instead')), 'not proven', 'two words in place of a town'); assert.equal(said(['Saved', 'copy', 'only'], swapped('Saved', 'copy', 'only')), 'works');
  const three = was.words.toSpliced(at - 2, 3, 'Bremen', 'via', 'Hannover'); assert.equal(said(['Bremen', 'via', 'Hannover'], three), 'not proven', 'as many words as were there');
  const half = ['Rowing', 'needs', 'strong', 'arms', 'and', 'patience', ...Array.from({ length: was.words.length }, (_, i) => `x${'abcdefghijklmnopqrstuvwxyz'[i % 26]}${'klmnop'[i % 6]}`)]; assert.equal(said(half, [...was.words, ...half]), 'not proven', 'more than half of the page');
  const old = [...was.words.slice(0, 5), 'moved', 'to', 'Friday']; assert.equal(said(old, was.words.toSpliced(5, 0, 'moved', 'to', 'Friday')), 'not proven', 'mostly what was there before');
});

test('an address with another record in it is not the page that was asked for', () => {
  const was = view('/ticket?id=4821&lang=en', 'Show this at the door'); const ask = (address, from = was) => judge({ asked: from.address, was: from, now: { ...from, address: SITE + address }, strange: FALLBACK, unknown: [MISSING] });
  for (const same of ['/ticket?id=4821&lang=en', '/ticket?lang=en&id=4821', '/ticket/?id=4821&lang=en', '/ticket?id=4821&lang=en&utm_source=app']) assert.equal(ask(same).answer, 'works', same);
  for (const wrong of ['/ticket?id=4822&lang=en', '/ticket?lang=en', '/ticket', '/ticket?id=4821&id=4822&lang=en', '/ticket/4822', '/ticket?id=4821&lang=en#/ticket/4822']) { const { answer, text } = ask(wrong); assert.match(answer, /^(fails|not proven)$/, wrong); assert.ok(!/[="]4822/.test(text), text); }
  const app = view('/#/order/1', 'Your order is on its way'); assert.equal(ask('/#/order/1', app).answer, 'works'); assert.notEqual(ask('/#/order/2', app).answer, 'works'); assert.equal(ask('/hours#prices', view('/hours', 'Open every day')).answer, 'works', 'a place in the page');
});

test('record identity across requested, controlled, offline and direct server visits', () => {
  const ticket = (query, route = '') => view('/ticket' + query, 'Your reserved seat for the evening train', { route });
  const plain = ticket(''), right = ticket('?id=4821'), wrong = ticket('?id=4822');
  const ask = (asked, was, now, server = was, later = [server, server]) => judge({ asked: asked.address, was, now, server, later, strange: FALLBACK, unknown: [MISSING] });
  const app = ticket('', '#/order/4821');
  for (const [name, result] of Object.entries({
    introduced: ask(plain, plain, wrong), added: ask(right, right, ticket('?id=4821&seat=18')),
    controlled: ask(right, wrong, wrong, right), dropped: ask(plain, right, plain), hash: ask(plain, app, plain),
    repeated: ask(ticket('?id=1&id=2'), ticket('?id=1&id=2'), ticket('?id=2&id=1')),
    empty: ask(plain, plain, ticket('?id=')), server: ask(plain, plain, plain, right),
    changingId: ask(plain, right, wrong, right, [ticket('?id=4823'), ticket('?id=4824')]),
    otherPath: ask(right, right, right, { ...right, address: SITE + '/other-ticket?id=4821' }),
  })) {
    assert.notEqual(result.answer, 'works', name);
    assert.doesNotMatch(result.text, /4821|4822/);
  }
  assert.equal(ask(plain, right, right).answer, 'works', 'the server also selects the default ticket');
  assert.equal(ask(plain, app, app).answer, 'works');
  assert.equal(ask(right, right, ticket('?utm_medium=email&id=4821')).answer, 'works');
  assert.equal(ask(plain, ticket('?random=a'), ticket('?random=b'), ticket('?random=c'), [ticket('?random=d'), ticket('?random=e')]).answer, 'works');
});

test('a bare query value is never quoted as a parameter name', () => {
  const ticket = (query) => ({ ...HOURS, address: HOURS.address + query });
  for (const query of ['?ExamplePassenger', '?%45xamplePassenger', '?x=3&ExamplePassenger&ExamplePassenger=4', '?ExamplePassenger&x=4']) {
    for (const [was, now] of [[ticket(query), HOURS], [HOURS, ticket(query)]]) {
      const result = decide(now, { asked: was.address, was, server: was });
      assert.notEqual(result.answer, 'works');
      assert.match(result.text, /a query parameter/);
      assert.doesNotMatch(JSON.stringify(result), /xamplePassenger/i);
    }
  }
});

test('losing one stable name, choice or selected option is not proven', () => {
  const names = ['North', 'ExamplePassenger', 'East', 'Standard'];
  assert.equal(decide({ filled: 3 }, { was: { ...HOURS, filled: 4 } }).answer, 'not proven');
  for (const [a, b] of [[names, ['North', '-', 'East', 'Standard']], [names, ['North', 'East', 'Standard']],
    [['Seat true', 'Aisle false'], []], [['Window true', 'Other false'], ['Other false']], [['Extras false'], []],
    [['["select-one",["A","Aisle"]]'], ['["select-one"]']], [['["text","aBcDe"]'], ['["text","AbCdE"]']]]) {
    const was = { ...HOURS, fields: a, parts: 6 };
    const result = decide({ fields: b, parts: 4 }, { was, server: was, later: [was, was] });
    assert.equal(result.answer, 'not proven');
    assert.match(result.text, /not the same as the server sends/);
    assert.doesNotMatch(JSON.stringify(result), /ExamplePassenger|Aisle|aBcDe|AbCdE/);
    assert.equal(decide(was, { was, server: was }).answer, 'works');
  }
  const fields = (...values) => ({ ...HOURS, fields: values });
  const was = fields('Rotating', 'Passenger', 'Moving');
  const more = { was, server: was, later: [fields('Other', 'Passenger', 'Another')] };
  assert.equal(decide(fields('Daily', '-', 'Weekly'), more).answer, 'not proven');
  assert.equal(decide(fields('Daily', 'Passenger', 'Weekly'), more).answer, 'works');
});

test('code case matters and extra clock times get a remark even on a page with no time before', () => {
  const words = (value) => ({ ...HOURS, words: [...HOURS.words, ...value.split(' ')] });
  for (const [from, to] of [['aBcDe', 'AbCdE'], ['Code ABC', 'Code abc'], ['ABC72', 'abc72']]) {
    const was = words(from);
    assert.equal(decide(words(to), { was, server: was }).answer, 'not proven');
  }
  assert.equal(decide(words('PARIS'), { was: words('Paris'), server: words('Paris') }).answer, 'works');
  assert.equal(decide({ title: 'Booking AbCdE' }, { was: { ...HOURS, title: 'Booking aBcDe' } }).answer, 'not proven');
  for (const figures of [[], ['15:00', '4']]) {
    const was = { ...HOURS, figures };
    const result = decide({ figures: [...figures, '17:00'] }, { was, server: was });
    assert.equal(result.answer, 'works');
    assert.match(result.remark, /extra clock time/);
    assert.doesNotMatch(JSON.stringify(result), /17:00/);
  }
});

test('a stable departure time cannot disappear even when the rest of the ticket matches', () => {
  for (const [before, after] of [[['12:30'], []], [['4', '12:30', '7'], ['4', '7']]]) {
    const was = { ...HOURS, figures: before };
    assert.equal(decide({ figures: after }, { was, server: was, later: [was, was] }).answer, 'not proven');
  }
  const clock = (time) => ({ ...HOURS, figures: ['12:30', time] });
  assert.equal(decide(clock('08:32'), { was: clock('08:30'), server: clock('08:33'), later: [clock('08:34')] }).answer, 'works');
  const form = { ...HOURS, fields: ['city', '12:30', 'coach'], filled: 3 };
  for (const fields of [['city', '-', 'coach'], ['city', 'coach']]) {
    assert.equal(decide({ fields, filled: 2 }, { was: form, server: form }).answer, 'not proven', 'one numeric field lost among many');
  }
});

test('long text or a sign-in box that every page has is no reason to doubt', () => {
  const frame = Array.from({ length: 300 }, (_, i) => `word${String.fromCharCode(97 + (i % 26), 97 + (i % 25))}`).join(' ');
  const long = (path, own, more) => view(path, `${frame} ${own}`, more); const others = [long('/', 'Choose what to do', { home: true })];
  const was = long('/ring', 'Ring twice'); const unknown = [long('/never-visited-1', 'Page not found')]; const strange = long('/never-visited-2', 'No connection');
  assert.equal(judge({ asked: was.address, was, now: was, strange, unknown, others }).answer, 'works');
  assert.equal(judge({ asked: was.address, was, now: { ...strange, address: was.address }, strange, unknown, others }).answer, 'fails');
  const gone = long('/ring', 'Page not found number 4711'); assert.match(judge({ asked: gone.address, was: gone, now: gone, strange, unknown: [long('/never-visited-1', 'Page not found number 4712')], others }).text, /does not exist/);
  assert.equal(decide({}, { was: { ...HOURS, password: true }, unknown: [{ ...MISSING, password: true }] }).answer, 'works');
});

test('what the evidence does not decide is "not proven", with the reason', () => {
  const open = {
    'a part of the text': [{ words: 'Welcome to the shop Open on Monday from'.split(' ') }, {}, /4 of 6|3 of 5|of \d words/], 'another heading': [{ heading: 'Error' }, {}, /heading is "Error"/], 'a file that did not load': [{ missing: [`${SITE}/app.js?v=geheim`] }, {}, /\/app\.js\?v=\[hidden\] did not load/], 'fields that are gone': [{ parts: 1 }, { was: { ...HOURS, parts: 9 } }, /1 of 9/],
    'a sign-in with a connection': [{}, { was: { ...HOURS, address: `${SITE}/login?back=geheim` } }, /\/login\?back=\[hidden\].*no account/], 'a sign-in elsewhere': [{}, { was: { ...HOURS, left: 'https://login.example.net/?t=geheim' } }, /login\.example\.net.*no account/], 'a password': [{}, { was: { ...HOURS, password: true } }, /password/],
    'the start page with a connection': [{}, { was: { ...HOURS, address: `${SITE}/` } }, /start page/], 'a "not found" page with status 200': [{}, { was: view('/hours', 'Page hours not found') , unknown: [view('/never-visited-1', 'Page never visited 1 not found')] }, /does not exist/], 'the same as the offline page': [{}, { strange: HOURS, unknown: [] }, /tell the two apart/],
    'no text': [{}, { was: { ...HOURS, words: [], heading: '' } }, /almost no text/], 'a part of the data': [{ words: HOURS.words.slice(0, -1), lost: [`${SITE}/api/hours?day=geheim`] }, {}, /10 of 11|\d of \d words.*\/api\/hours\?day=\[hidden\] did not load/], 'slow data on a page that looks full': [{}, { was: { ...HOURS, words: [...HOURS.words, ...'Bring your broken things along and have a cup of tea with us while we work here and look over our shoulders'.split(' ')], waiting: `${SITE}/api/slow` }, others: [view('/', 'Bring your broken things along and have a cup of tea with us while we work here and look over our shoulders')] }, /Still waited for \/api\/slow/], 'data that every page waits for': [{}, { was: { ...HOURS, waiting: `${SITE}/api/session`, shared: true } }, /Still waited for \/api\/session/], 'a page that could not be read': [{}, { was: { ...HOURS, errorPage: true } }, /Could not be read/], 'data that never came': [{}, { was: { ...HOURS, waiting: `${SITE}/api?key=geheim` } }, /Still waited for \/api\?key=\[hidden\]/], 'the offline page itself': [{}, { was: { ...HOURS, marked: true } }, /offline page itself/],
  };
  for (const [name, [now, more, reason]] of Object.entries(open)) { const { answer, text } = decide(now, more); assert.equal(answer, 'not proven', `${name}: ${text}`); assert.match(text, reason, name); assert.ok(!text.includes('geheim'), text); }
});

test('pages with other scripts, and a start page that every address shows', () => {
  const signs = (text) => [...text]; const was = view('/hours', '', { words: signs('营业时间周一九点到六点'), title: '商店' });
  assert.equal(judge({ asked: was.address, was, now: was, strange: view('/x', '', { words: signs('没有网络请稍后再试') }) }).answer, 'works');
  assert.equal(judge({ asked: was.address, was, now: { ...was, words: signs('没有网络请稍后再试') }, strange: view('/x', '', { words: signs('没有网络请稍后再试') }) }).answer, 'fails');
  const home = view('/', 'Choose what to do'); assert.equal(judge({ asked: home.address, home: true, was: home, now: home, strange: home, unknown: [home] }).answer, 'works', 'it is still the start page');
  assert.equal(judge({ asked: home.address, home: true, was: home, now: FALLBACK, strange: FALLBACK }).offlinePage, undefined); assert.equal(judge({ asked: home.address, home: true, was: home, now: { ...FALLBACK, address: home.address }, strange: FALLBACK }).offlinePage, true);
});

test('Offline: which servers belong to a site', () => {
  for (const [site, own, foreign] of [['https://example.com', ['https://example.com/a', 'https://api.example.com/a', 'https://example.com:8443/a'], ['https://example.org/a', 'https://notexample.com/a']], ['https://www.example.com', ['https://api.example.com/a', 'https://example.com/a'], ['https://example.net/a']], ['https://app.example.com', ['https://api.example.com/a', 'https://app.example.com/a'], ['https://example.app/a']],
    ['https://example.co.uk', ['https://api.example.co.uk/a'], ['https://other.co.uk/a']], ['https://app.example.co.uk', ['https://api.example.co.uk/a'], ['https://other.co.uk/a']], ['http://127.0.0.1:4173', ['http://127.0.0.1:3000/a'], ['http://10.0.0.1/a', 'http://localhost:3000/a']], ['http://localhost:4173', ['http://localhost:3000/a'], ['https://example.com/a']], ['http://[::1]:4173', ['http://[::1]:3000/a'], ['http://[::2]/a']]]) {
    for (const address of own) assert.equal(ofSite(address, new URL(site)), true, `${address} belongs to ${site}`);
    for (const address of foreign) assert.equal(ofSite(address, new URL(site)), false, `${address} does not belong to ${site}`);
  }
});

test('Offline: ordinary pages that look a little like a sign-in or a broken script still pass', () => {
  const form = { asks: { text: 'Email Go', only: true } }; const page = (path, heading, more) => view(path, `${heading} Leave your address here`, { heading, ...more }); const same = (was, now, more) => judge({ asked: was.address, was, now: { ...was, ...now }, strange: FALLBACK, unknown: [MISSING], ...more });
  // The person named the sign-in page itself, or the address says the same as the heading. In any language.
  for (const [was, remark] of [[page('/login', 'Welcome back', { ...form, password: true }), undefined], [page('/waitlist', 'Waitlist', form), /little more than a form/], [page('/caf%C3%A9-novedades', 'Novedades Café', form), /little more than a form/]]) { const { answer, text, remark: got } = same(was); assert.equal(answer, 'works', text); if (remark) assert.match(got, remark); else assert.equal(got, undefined); }
  const { answer, text } = same(page('/orders', 'Welcome back', form)); assert.equal(answer, 'not proven'); assert.match(text, /That looks like a sign-in\. If it is one, this check never saw/);
  // A file that does not load gives a promise that nobody caught. The script itself went on.
  const failed = (text, promise = true) => ({ errors: [{ text, promise, url: '' }] });
  for (const [now, remark] of [[failed('Event'), /"Event"/], [failed('EncodingError: The source image cannot be decoded.'), /EncodingError/], [{ ...failed('TypeError: chat.open is not a function'), foreign: ['chat.example.net'] }, /chat\.open/]]) { const result = decide(now); assert.equal(result.answer, 'works', result.text); assert.match(result.remark, remark); }
  assert.equal(decide(failed('TypeError: chat.open is not a function')).answer, 'not proven'); assert.equal(decide({ ...failed('ReferenceError: chat is not defined', false), foreign: ['chat.example.net'] }).answer, 'not proven');
  // The data of an app comes from another name of the same site.
  const api = (works) => ({ data: [{ url: 'https://api.example.com/prices', method: 'GET', works }] }); assert.match(decide(api(false), { was: { ...HOURS, ...api(true) } }).remark, /^api\.example\.com\/prices did not load without a connection/);
  const other = (works) => ({ data: [{ url: 'https://stats.example.net/count', method: 'POST', works }] }); assert.equal(decide(other(false), { was: { ...HOURS, ...other(true) } }).remark, undefined, 'a server of somebody else');
  // A short page with a link to a sign-in, and the same link on every page.
  const link = { links: [`${SITE}/login?back=geheim`] }; const led = decide({}, { was: { ...HOURS, ...link } }); assert.equal(led.answer, 'works'); assert.match(led.remark, /short and leads to a sign-in/); assert.ok(!led.text.includes('geheim'));
  assert.equal(decide({}, { was: { ...HOURS, ...link }, unknown: [{ ...MISSING, ...link }] }).remark, undefined);
});
