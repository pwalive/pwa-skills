// What pwa-audit and pwa-test say about their side effects is true: files, folders and ports before, during and after.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { filesIn, ROOT } from '../src/library.mjs';
import { findChrome } from '../skills/pwa-test/scripts/chrome.mjs';
import { goodFiles, start } from './site.mjs';

/** Runs a script with its own folder for temporary files, and looks into it all the time. */
function watch(script, args, cwd, temp, more) {
  return new Promise((ok) => {
    const seen = new Set();
    const child = spawn(process.execPath, [join(ROOT, 'skills', script), ...args], { cwd, env: { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp, ...more } });
    const timer = setInterval(() => readdirSync(temp).forEach((name) => seen.add(name)), 20);
    let out = ''; let said = ''; child.stdout.on('data', (data) => { out += data; }); child.stderr.on('data', (data) => { said += data; });
    child.on('close', (code) => { clearInterval(timer); ok({ code, out, said, seen: [...seen] }); });
  });
}
const folders = (t) => { const base = mkdtempSync(join(tmpdir(), 'pwa-effects-')); t.after(() => rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })); const [cwd, temp] = ['project', 'temp'].map((name) => join(base, name)); mkdirSync(cwd); mkdirSync(temp); return { base, cwd, temp }; };

test('the audit writes nothing, for a site and for a folder', async (t) => {
  const { base, cwd, temp } = folders(t);
  for (const [path, { body }] of goodFiles()) { if (path !== '/' && !/\.\w+$/.test(path)) continue; const to = join(cwd, 'dist', path === '/' ? 'index.html' : path); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, body); }
  const before = filesIn(base);
  const site = await start();
  for (const target of ['./dist', `${site.url}/`]) { const { code, out, seen } = await watch('pwa-audit/scripts/pwa-audit.mjs', [target, '--json'], cwd, temp); assert.equal(code, 0, out); assert.ok(JSON.parse(out).findings); assert.deepEqual(seen, [], target); }
  assert.ok(site.hits.every((hit) => hit.startsWith('GET ')), 'it only reads the site');
  await site.stop();
  assert.deepEqual(filesIn(base), before);
});

test('the audit asks a site for nothing that the skill does not name', async (t) => {
  const { base, cwd, temp } = folders(t);
  const site = await start(new Map([['/', { type: 'text/html', body: '<!doctype html><title>Plain</title><link rel="stylesheet" href="/look.css"><a href="/other">Other</a><h1>Plain</h1>' }]]));
  const { out } = await watch('pwa-audit/scripts/pwa-audit.mjs', [`${site.url}/`, '--json', '--private', 'account'], cwd, temp);
  const asked = [...new Set(site.hits.map((hit) => hit.replace('GET ', '')))]; await site.stop();
  assert.ok(JSON.parse(out).findings); assert.ok(asked.includes('/service-worker.js'), 'it tries the usual addresses of a worker');
  assert.deepEqual(asked.filter((path) => !['/', '/look.css', '/account'].includes(path) && !/(?:sw|worker)\.js$/.test(path)), ['/pwa-skills-no-such-page'], 'and one page that does not exist');
});

/** Loaded before a script. It names every computer that the script calls, on a channel of its own. */
const SPY = `data:text/javascript,${encodeURIComponent("import net from 'node:net'; import { writeSync } from 'node:fs'; const { connect } = net.Socket.prototype; net.Socket.prototype.connect = function (...all) { const [to] = [all[0]].flat(); writeSync(3, (to.host || 'localhost') + ':' + (to.port || to.path) + ' '); return connect.apply(this, all); };")}`;

test('the audit leaves the home folder alone and calls nobody else, with every option and when the site is down', async (t) => {
  const { base, cwd, temp } = folders(t);
  const home = join(base, 'home'); mkdirSync(home); mkdirSync(join(cwd, 'src')); writeFileSync(join(cwd, 'src/app.js'), "navigator.serviceWorker.register('/sw.js');\n");
  const env = { ...process.env, ...Object.fromEntries(['HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'XDG_CACHE_HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME'].map((name) => [name, home])), TEMP: temp, TMP: temp, TMPDIR: temp };
  const audit = (...args) => new Promise((ok) => {
    const child = spawn(process.execPath, ['--import', SPY, join(ROOT, 'skills/pwa-audit/scripts/pwa-audit.mjs'), ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe', 'pipe'] });
    const texts = ['', '', '']; child.stdio.slice(1).forEach((channel, i) => channel.on('data', (data) => { texts[i] += data; }));
    child.on('close', (code) => ok({ code, out: texts[0] + texts[1], calls: [...new Set(texts[2].split(' ').filter(Boolean))] }));
  });
  const all = () => readdirSync(base, { recursive: true }).sort();                 // empty folders count too
  const before = all();
  const site = await start(); t.after(() => site.stop());
  for (const options of [['--source', './src', '--private', 'account,orders', '--strict'], ['--markdown'], ['--json']]) {
    const { code, out, calls } = await audit(`${site.url}/`, ...options);
    assert.ok([0, 1].includes(code), out); assert.deepEqual(calls, [new URL(site.url).host], options.join(' '));
  }
  await site.stop();
  const down = await audit(`${site.url}/`, '--json'); assert.equal(down.code, 2, down.out); assert.deepEqual(down.calls, [new URL(site.url).host]);
  assert.deepEqual(all(), before);
});

/** What a browser itself writes into the folder for temporary files: on Windows, and on Linux and Mac. */
const fromBrowser = (name) => /\.tmp$|^scoped_dir|^\.?(?:com|org)\.\w+\.\w+\.\w{6}$/.test(name);

test('files of the browser itself are known on every system', () => {
  for (const name of ['0b7c1b1e-6a1c-4a5e-9a57-0d8e5b1f2c33.tmp', 'scoped_dir1234_5678', '.com.google.Chrome.aB3dE9', '.org.chromium.Chromium.Zx81Qp', 'com.google.Chrome.aB3dE9']) assert.ok(fromBrowser(name), name);
  for (const name of ['pwa-skills-aB3dE9', 'report.html', '.env', 'node-compile-cache']) assert.ok(!fromBrowser(name), name);
});

/** What a browser writes into the home folder, although its profile is elsewhere: on Windows a list of fonts and icons of the system itself. */
const inHome = (name) => (process.platform === 'win32' ? /^(AppData|AppData\/Local(\/Microsoft(\/Windows(\/Caches(\/.*)?)?)?)?|AppData\/Roaming)$/ : /^(\.(pki|cache|config|local)|Library)(\/|$)/).test(name.replaceAll('\\', '/'));

test('the offline check cleans up its temporary profile, and leaves the project and the home folder alone', async (t) => {
  const { base, cwd, temp } = folders(t);
  const site = await start();
  // A home folder of its own. The browser starts only when the two folders for programs are there.
  const home = join(base, 'home'); const [LOCALAPPDATA, APPDATA] = ['Local', 'Roaming'].map((name) => join(home, 'AppData', name)); mkdirSync(home); if (process.platform === 'win32') [LOCALAPPDATA, APPDATA].forEach((dir) => mkdirSync(dir, { recursive: true }));
  const { code, out, said, seen } = await watch('pwa-test/scripts/offline-check.mjs', [`${site.url}/`, '--private', 'account/me', '--json'], cwd, temp, { HOME: home, USERPROFILE: home, LOCALAPPDATA, APPDATA, XDG_CACHE_HOME: join(home, '.cache'), XDG_CONFIG_HOME: join(home, '.config'), XDG_DATA_HOME: join(home, '.local/share'), CHROME_PATH: findChrome() });
  assert.deepEqual(readdirSync(home, { recursive: true }).filter((name) => !inHome(name)), [], 'nothing new in the home folder');
  if (process.platform === 'win32') assert.deepEqual(readdirSync(temp), [], 'the browser leaves nothing either');
  assert.equal(code, 0, `exit ${code}\n${out}\n${said}`);
  assert.equal(seen.filter((name) => name.startsWith('pwa-skills-')).length, 1, 'the temporary profile that the skill tells people about');
  assert.deepEqual(seen.filter((name) => !name.startsWith('pwa-skills-') && (process.platform === 'win32' || !fromBrowser(name))), [], 'the rest comes from the browser itself');
  assert.ok(site.hits.every((hit) => hit.startsWith('GET ')), 'it only reads the site');
  await site.stop();
  assert.deepEqual(readdirSync(cwd), []);
  assert.deepEqual(readdirSync(temp).filter((name) => name.startsWith('pwa-skills-') && existsSync(join(temp, name))), [], 'the profile is gone');
});
