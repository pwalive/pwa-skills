// The scripts that need a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from '../src/library.mjs';
import { goodFiles, start } from './site.mjs';

const run = (script, args) => new Promise((ok) => { const p = spawn(process.execPath, [join(ROOT, 'skills', script), ...args]); let out = '', err = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; }); p.on('exit', (code) => ok({ code, out, err })); });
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

test('icons: right sizes, transparent where wanted, full background where needed', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pwa-icons-')); const logo = join(dir, 'logo.svg');
  writeFileSync(logo, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="red"/></svg>');
  const result = await run('pwa-icons/scripts/make-icons.mjs', [logo, '--background', '#1d4ed8', '--out', join(dir, 'icons')]); assert.equal(result.code, 0, result.err);
  for (const [name, size] of [['icon-192', 192], ['icon-512', 512], ['maskable-192', 192], ['maskable-512', 512], ['apple-touch-icon', 180], ['favicon-32', 32]]) { const file = readFileSync(join(dir, 'icons', `${name}.png`)); assert.equal(file.readUInt32BE(16), size, name); assert.equal(file.readUInt32BE(20), size, name); }
  assert.equal((await run('pwa-icons/scripts/make-icons.mjs', [logo, '--background', 'blue'])).code, 1);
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
  const files = goodFiles(); files.set('/sw.js', { ...files.get('/sw.js'), body: files.get('/sw.js').body.replace('account|', '').replace("!/no-store|private/.test(rules)", 'true') });
  const bad = await checked(files, '--private', 'account', '--visit', 'secret-header,account/me');
  assert.equal(bad.code, 1); assert.match(bad.about('Private: /account').text, /404/);
  const worse = await checked(files, '--private', 'account/me', '--visit', 'secret-header');
  assert.equal(worse.about('Private: /account/me').ok, false); assert.match(worse.about('Private: /account/me').text, /was saved in the cache/);
  assert.equal(worse.about('Saved against the rule').ok, null, 'the note leaves the decision to a person');
});

test('offline check: options are explained', async () => { for (const args of [[], ['http://127.0.0.1:9/', '--visti', 'a'], ['http://127.0.0.1:9/', '--visit'], ['http://127.0.0.1:9/', '--visit', 'https://example.org/']]) { const result = await run(OFFLINE, args); assert.equal(result.code, 2); assert.ok(result.err.trim() && !result.err.includes('    at '), result.err); } });
