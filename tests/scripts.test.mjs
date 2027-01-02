// The scripts that need a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../src/library.mjs';
import { launch } from '../skills/pwa-test/scripts/chrome.mjs';
import { goodFiles, start } from './site.mjs';

const node = (args, env) => new Promise((ok) => { const p = spawn(process.execPath, args, { env: { ...process.env, ...env } }); let out = '', err = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; }); p.on('close', (code, signal) => ok({ code, signal, out, err })); });
const run = (script, args, env) => node([join(ROOT, 'skills', script), ...args], env);
const OFFLINE = 'pwa-test/scripts/offline-check.mjs';

test('offline check: a good app passes', async () => {
  const site = await start(); const result = await run(OFFLINE, [`${site.url}/`, '--visit', 'about', '--json']); await site.stop();
  assert.equal(result.code, 0, result.out + result.err); assert.equal(JSON.parse(result.out).results.length, 5);
});

test('offline check: it notices an app that only seems to work', async () => {
  const files = goodFiles(); files.set('/sw.js', { ...files.get('/sw.js'), body: 'self.addEventListener("install", () => self.skipWaiting()); self.addEventListener("activate", (e) => e.waitUntil(clients.claim())); self.addEventListener("fetch", (e) => e.respondWith(fetch(e.request)));' });
  const site = await start(files); const result = await run(OFFLINE, [`${site.url}/`, '--json']); await site.stop();
  assert.equal(result.code, 1); assert.deepEqual(JSON.parse(result.out).results.filter(({ ok }) => !ok).map(({ name }) => name), ['Offline: /', 'Offline: a page never visited']);
});

test('offline check: a site that is down is not a result', async () => { const result = await run(OFFLINE, ['http://127.0.0.1:9/']); assert.equal(result.code, 2); assert.match(result.err, /did not open/); });

test('icons: right sizes, transparent where wanted, full background where needed', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pwa-icons-')); t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 })); const logo = join(dir, 'logo.svg');
  writeFileSync(logo, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="red"/></svg>');
  const result = await run('pwa-icons/scripts/make-icons.mjs', [logo, '--background', '#1d4ed8', '--out', join(dir, 'icons')]); assert.equal(result.code, 0, result.err);
  for (const [name, size] of [['icon-192', 192], ['icon-512', 512], ['maskable-192', 192], ['maskable-512', 512], ['apple-touch-icon', 180], ['favicon-32', 32]]) { const file = readFileSync(join(dir, 'icons', `${name}.png`)); assert.equal(file.readUInt32BE(16), size, name); assert.equal(file.readUInt32BE(20), size, name); }
  assert.equal((await run('pwa-icons/scripts/make-icons.mjs', [logo, '--background', 'blue'])).code, 1);
});

/** A folder for temporary files, to see what stays in it. */
const ownTemp = (t) => { const base = mkdtempSync(join(tmpdir(), 'pwa-own-')); t.after(() => rmSync(base, { recursive: true, force: true, maxRetries: 9, retryDelay: 200 })); const temp = join(base, 'temp'); mkdirSync(temp); return { base, env: { TEMP: temp, TMP: temp, TMPDIR: temp }, left: () => readdirSync(temp).filter((name) => process.platform === 'win32' || name.startsWith('pwa-skills-')) }; };

test('icons: a logo that is almost white is named, others are not, and nothing of the browser stays behind', async (t) => {
  const { base, env, left } = ownTemp(t); const MAKER = 'pwa-icons/scripts/make-icons.mjs';
  const svg = (inside) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${inside}</svg>`;
  for (const [name, inside, white] of [['white', '<circle cx="5" cy="5" r="5" fill="#fdfdfd"/>', true], ['ground', '<rect width="10" height="10" fill="#0b3d2e"/><circle cx="5" cy="5" r="3" fill="#fff"/>', false], ['yellow', '<circle cx="5" cy="5" r="5" fill="#ffe000"/>', false], ['mixed', '<circle cx="5" cy="5" r="5" fill="#fff"/><path d="M2 5h6v1H2z" fill="#123"/>', false]]) {
    writeFileSync(join(base, `${name}.svg`), svg(inside)); const { code, err } = await run(MAKER, [join(base, `${name}.svg`), '--background', '#1d4ed8', '--out', join(base, name)], env);
    assert.equal(code, 0, err); assert.equal(/almost white.*icon-192\.png, icon-512\.png, favicon-32\.png stay transparent.*--background does not change them/.test(err), white, `${name}: ${err}`);
  }
  writeFileSync(join(base, 'damaged.png'), 'no picture'); const damaged = await run(MAKER, [join(base, 'damaged.png'), '--out', join(base, 'damaged')], env);
  assert.equal(damaged.code, 1); assert.match(damaged.err, /cannot read this picture/); assert.deepEqual(readdirSync(join(base, 'damaged')), []);
  assert.deepEqual(left(), []);
});

test('icons: options are explained', async () => {
  const MAKER = 'pwa-icons/scripts/make-icons.mjs'; const help = await run(MAKER, ['--help']);
  assert.equal(help.code, 0); for (const name of ['--background', '--out', '--padding']) assert.ok(help.out.includes(name), help.out);
  for (const [args, text] of [[['logo.svg', '--backgroud', '#1d4ed8'], /I do not know "--backgroud"[^]*--background/], [['logo.svg', '--background'], /--background needs a value\. Write the color in quotation marks/], [[], /Which logo\?[^]*--padding/]]) { const { code, err } = await run(MAKER, args); assert.equal(code, 1); assert.match(err, text); }
});

test('icons: Ctrl+C during startup or drawing preserves the interrupt and removes the profile', async (t) => {
  const { base, env, left } = ownTemp(t);
  const svg = join(base, 'logo.svg');
  writeFileSync(svg, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><circle r="2"/></svg>');
  const script = join(ROOT, 'skills/pwa-icons/scripts/make-icons.mjs');
  const windows = process.platform === 'win32';
  for (const method of ['Browser.setDownloadBehavior', 'Runtime.evaluate']) {
    // Keep one real DevTools command pending so the interrupt cannot race a finished CLI.
    const child = `setTimeout(() => process.exit(9), 30000).unref();
      const send = WebSocket.prototype.send;
      WebSocket.prototype.send = function (message) {
        if (JSON.parse(message).method !== ${JSON.stringify(method)}) return send.call(this, message);
        console.log('interrupt', JSON.parse(message).method);
        ${windows ? "process.emit('SIGINT', 'SIGINT')" : "process.kill(process.pid, 'SIGINT')"};
      };
      process.argv = [process.execPath, ${JSON.stringify(script)}, ${JSON.stringify(svg)}, '--out', ${JSON.stringify(join(base, 'output'))}];
      await import(${JSON.stringify(pathToFileURL(script).href)});`;
    const result = await node(['--input-type=module', '-e', child], env);
    assert.ok(result.out.includes('interrupt ' + method), result.err);
    assert.deepEqual(left(), []);
    if (windows) assert.equal(result.code, 0xC000013A, result.err);
    else assert.equal(result.signal, 'SIGINT', `${method} returned ${result.code}: ${result.err}`);
  }
});

test('browser driver: stopped with Ctrl+C it closes the browser and deletes the profile, and a program with its own answer decides itself', async (t) => {
  const { env, left } = ownTemp(t); const win = process.platform === 'win32';
  // Windows cannot send this signal to one program, so there the program tells itself.
  const code = (own) => `const { launch } = await import(${JSON.stringify(pathToFileURL(join(ROOT, 'skills/pwa-test/scripts/chrome.mjs')).href)});
    ${own ? "process.on('SIGINT', () => { console.log('mine'); setTimeout(() => process.exit(7), 200); });" : ''}
    setTimeout(() => process.exit(9), 60000);
    const browser = await launch(); await (await browser.page()).goto('about:blank'); console.log('open');
    ${win ? "process.emit('SIGINT', 'SIGINT')" : "process.kill(process.pid, 'SIGINT')"};`;
  const stopped = await node(['--input-type=module', '-e', code(false)], env); assert.match(stopped.out, /open/, stopped.err);
  if (win) assert.equal(stopped.code, 0xC000013A); else assert.equal(stopped.signal, 'SIGINT'); assert.deepEqual(left(), []);
  const own = await node(['--input-type=module', '-e', code(true)], env); assert.equal(own.code, 7, own.err); assert.match(own.out, /mine/); assert.deepEqual(left(), []);
  // A listener that is there before the browser and answers only once also decides itself.
  const once = await node(['--input-type=module', '-e', `process.once('SIGINT', async () => { console.log('mine', await (await browser.page()).run('40 + 2')); process.exit(8); });\n${code(false)}`], env); assert.equal(once.code, 8, once.err); assert.match(once.out, /mine 42/, 'its browser is still open'); assert.deepEqual(left(), []);
  const early = await node(['--input-type=module', '-e', code(false).replace(/process\.(emit|kill)\(.*;$/, 'process.exit(3);')], env); assert.equal(early.code, 3); assert.deepEqual(left(), []);
  if (!win) {
    const hangup = code(false).replaceAll('SIGINT', 'SIGHUP');
    const plain = await node(['--input-type=module', '-e', hangup], env);
    assert.match(plain.out, /open/, plain.err); assert.equal(plain.signal, 'SIGHUP'); assert.deepEqual(left(), []);
    const handled = await node(['--input-type=module', '-e', `process.once('SIGHUP', async function closeBrowsers() { console.log('alive', await (await browser.page()).run('40 + 2')); process.exit(8); });\n${hangup}`], env);
    assert.equal(handled.code, 8, handled.err); assert.match(handled.out, /alive 42/); assert.deepEqual(left(), []);
  }
});

test('browser driver: a file that a page offers does not land on this computer', async (t) => {
  const name = `pwa-skills-test-${process.pid}-${Date.now()}.txt`; t.after(() => rmSync(join(homedir(), 'Downloads', name), { force: true }));      // only when the test fails
  const browser = await launch(); t.after(() => browser.close()); const page = await browser.page(); const states = [];
  page.on(({ method, params }) => { if (method === 'Page.downloadProgress') states.push(params.state); });
  await page.goto('about:blank'); await page.run(`(() => { const link = Object.assign(document.createElement('a'), { href: 'data:text/plain,hello', download: '${name}' }); document.body.append(link); link.click(); })()`);
  for (let i = 0; i < 50 && !states.some((state) => state !== 'inProgress'); i += 1) await new Promise((ok) => { setTimeout(ok, 100); });
  assert.equal(states.at(-1), 'canceled');
});

const checked = async (files, ...args) => { const site = await start(files); const result = await run(OFFLINE, [`${site.url}/`, ...args, '--json']); await site.stop(); return { ...result, about: (name) => JSON.parse(result.out).results.find((item) => item.name === name) }; };

test('offline check: a page that does not exist is not a pass', async () => {
  const result = await checked(goodFiles(), '--visit', 'about,no-such-page');
  assert.equal(result.code, 1); assert.equal(result.about('Offline: /about').ok, true); assert.equal(result.about('Offline: /no-such-page').ok, false); assert.match(result.about('Offline: /no-such-page').text, /404/);
});

test('offline check: the offline page is not the page that was asked for', async () => {
  const result = await checked(goodFiles(), '--visit', 'secret-header');
  assert.equal(result.code, 1); assert.match(result.about('Offline: /secret-header').text, /instead of "Not for caches"/);
});

test('offline check: private pages that are saved are found', async () => {
  assert.equal((await checked(goodFiles(), '--private', 'account/me')).code, 0);
  const files = goodFiles(); const worker = files.get('/sw.js'); const careless = worker.body.replace('(api|account|', '(api|').replace(/^const isClosed = .*$/m, 'const isClosed = () => false;');
  assert.ok(careless.includes('(api|admin|') && careless.includes('isClosed = () => false'), 'the worker of this test must save what it should not'); files.set('/sw.js', { ...worker, body: careless });
  const bad = await checked(files, '--private', 'account', '--visit', 'secret-header,account/me');
  assert.equal(bad.code, 1); assert.match(bad.about('Private: /account').text, /404/);
  const worse = await checked(files, '--private', 'account/me', '--visit', 'secret-header');
  assert.equal(worse.about('Private: /account/me').ok, false); assert.match(worse.about('Private: /account/me').text, /was saved in the cache/);
  assert.equal(worse.about('Saved against the rule').ok, null, 'the note leaves the decision to a person');
});

test('offline check: --help, an unknown option, a name without http and a site that is down say how to go on', async () => {
  const help = await run(OFFLINE, ['--help']); assert.equal(help.code, 0); for (const name of ['--visit', '--private', '--json']) assert.ok(help.out.includes(name), help.out);
  const site = await start(); await site.stop();
  for (const [args, text] of [[['http://127.0.0.1:9/', '--visti', 'a'], /--visti[^]*--visit[^]*--private[^]*--json/], [['127.0.0.1:9/shop'], /needs http:\/\/ or https:\/\/ in front\. Did you mean http:\/\/127\.0\.0\.1:9\/shop\?/], [['shop.example/a'], /Did you mean https:\/\/shop\.example\/a\?/], [['http://127.0.0.1:9/'], /Browsers block this port/], [[`${site.url}/`], /did not open\. Nobody answers at this address\. Is the server running\? \(ECONNREFUSED\)/]]) { const { code, err } = await run(OFFLINE, args); assert.equal(code, 2); assert.match(err, text); }
});

test('offline check: options are explained', async () => { for (const args of [[], ['http://127.0.0.1:9/', '--visti', 'a'], ['http://127.0.0.1:9/', '--visit'], ['http://127.0.0.1:9/', '--visit', 'https://example.org/']]) { const result = await run(OFFLINE, args); assert.equal(result.code, 2); assert.ok(result.err.trim() && !result.err.includes('    at '), result.err); } });
