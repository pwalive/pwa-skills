import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { ROOT } from '../src/library.mjs';
import assert from 'node:assert/strict';
import { page, site as siteOf } from './offline-site.mjs';

export const run = (args, options) => new Promise((ok) => { const p = spawn(process.execPath, args, options); let out = '', err = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; }); p.on('exit', (code) => ok({ code, out, err })); });
export const SCRIPT = join(ROOT, 'skills/pwa-test/scripts/offline-check.mjs');
export const check = async (site, path, ...args) => { const result = await run([SCRIPT, site.url + path, ...args, '--json']); return { ...result, about: (name) => { assert.ok(result.out, result.err); return JSON.parse(result.out).results.find((item) => item.name === name); } }; };
/** Runs the check on a site of the test. With `words` the answer is the text that people read. */
export const tried = async (pages, options, args, words) => { const own = await siteOf(pages, options); try { return words ? await run([SCRIPT, `${own.url}/`, ...args]) : await check(own, '/', ...args); } finally { await own.stop(); } };
export const json = (value, headers) => ({ type: 'application/json', body: JSON.stringify(value), headers });
export const ANA = { name: 'Ana Example', street: 'Main Street 1', order: 'three books and one lamp' };
export const account = (more = '') => page('<p id="who">Loading</p>', { scripts: `<script>fetch('/api/me').then((r) => r.json()).then((d) => { document.querySelector('#who').textContent = d.name; ${more} })</script>` });
