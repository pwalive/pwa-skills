import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
  'icon has another size': [(f) => f.set('/icons/icon-512.png', { type: 'image/png', body: png(256) }), 'error', 'but is 256x256'],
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
