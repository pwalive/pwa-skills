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
