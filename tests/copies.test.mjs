// Files that people copy into their projects: the mark, the table of versions, and what the check says later.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { json, readSkills, ROOT } from '../src/library.mjs';
import { copiesIn, copiesInFolder, describe, fingerprint, newer, TEMPLATES } from '../skills/pwa-audit/scripts/copies.mjs';
import { goodFiles } from './site.mjs';

const asset = (id) => readFileSync(join(ROOT, 'skills', id.replace('/', '/assets/')), 'utf8');
const folder = (files) => { const dir = mkdtempSync(join(tmpdir(), 'pwa-copies-')); for (const [name, text] of Object.entries(files)) { const to = join(dir, name); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, text); } return dir; };
const run = (script, cwd, ...args) => spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8', env: { ...process.env, HOME: cwd, USERPROFILE: cwd } });
const WORKER = 'pwa-service-worker/sw.js';
/** What the check would say after a later release changed the worker. */
const later = (more) => ({ ...TEMPLATES, [WORKER]: { ...TEMPLATES[WORKER], versions: [...TEMPLATES[WORKER].versions, { version: '9.0.0', hash: 'x', what: 'It keeps videos out of the cache.', ...more }] } });

test('every file that people copy has a mark and its current fingerprint in the table', () => {
  const files = readSkills().flatMap(({ name, files: all }) => all.filter((file) => file.startsWith('assets/') && !file.endsWith('.webmanifest')).map((file) => `${name}/${file.slice(7)}`));
  assert.deepEqual(files.sort(), Object.keys(TEMPLATES).sort(), 'a new file in assets/ needs a mark and a row in copies.mjs');
  for (const id of files) {
    const text = asset(id);
    const { sign, versions } = TEMPLATES[id];
    const { version, hash } = versions.at(-1);
    assert.equal(hash, fingerprint(text), `${id} was changed. Add the next release to its versions in copies.mjs, with the hash ${fingerprint(text)} and what changed, and write that version in its mark.`);
    assert.ok(text.split('\n').slice(0, 2).join('\n').includes(`pwa-skills: ${id} ${version} (`), `${id}: the mark must name ${version}`);
    assert.ok(!newer(version, json('package.json').version), `${id} is newer than this release`);
    if (sign) assert.equal(text.split(sign).length, 2, `${id}: the text that recognizes old copies is gone`);
    versions.slice(1).forEach((item, i) => { assert.ok(newer(item.version, versions[i].version) && item.what, `${id} ${item.version}`); });
  }
});

test('a copy: current, old, changed, without a mark, joined, minified', () => {
  const text = asset(WORKER);
  const [current] = copiesIn(text); assert.deepEqual([current.id, current.old, current.changed], [WORKER, false, false]);
  const [old] = copiesIn(text, later()); assert.deepEqual([old.old, old.changed, old.important, old.latest, old.news.length], [true, false, false, '9.0.0', 1]);
  assert.match(old.before, /\/v1\.0\.0\/skills\/pwa-service-worker\/assets\/sw\.js$/); assert.match(old.now, /\/v9\.0\.0\//);
  assert.equal(copiesIn(text.replaceAll('\n', '\r\n'), later())[0].changed, false, 'other line ends are not a change');
  const plain = text.split('\n').slice(1).join('\n');                    // as it was before 1.2.0
  assert.deepEqual([copiesIn(plain, later())[0].old, copiesIn(plain, later())[0].changed], [true, false]);
  assert.equal(copiesIn(`${text}\n// mine`, later())[0].changed, true);
  const joined = copiesIn(`${asset('pwa-push/push-sw.js')}\n${text}`, later()); assert.deepEqual(joined.map(({ id, old: is }) => [id, is]), [['pwa-push/push-sw.js', false], [WORKER, true]]); assert.ok(joined[1].line > 5);
  assert.equal(copiesIn(`${text.split('\n')[0]}self.addEventListener("fetch",()=>{})`, later())[0].old, true, 'build tools keep the mark');
  assert.deepEqual(copiesIn('/*! pwa-skills: pwa-unknown/x.js 1.0.0 */'), []);
  assert.equal(copiesIn(`/*! pwa-skills: ${WORKER} 99.0.0 */`)[0].old, false, 'newer than this script knows');
  assert.ok(newer('1.10.0', '1.9.9') && !newer('1.2.0', '1.2.0') && !newer('1.2.0', '2.0.0'));
});

test('a project: what is looked at, and the answer in words', () => {
  const text = asset(WORKER);
  const dir = folder({ 'public/sw.js': `${text}\n// mine`, 'src/worker.ts': text, 'node_modules/a/sw.js': text, 'dist/sw.js': text, '.next/sw.js': text, 'tools/pwa-service-worker/SKILL.md': 'a skill', 'tools/pwa-service-worker/assets/sw.js': text, 'src/other.js': 'let a;' });
  const copies = copiesInFolder(dir, later()); assert.deepEqual(copies.map(({ file }) => file), ['public/sw.js', 'src/worker.ts']);
  const words = describe(copies); assert.match(words, /OLD {3}public\/sw\.js:1 .* 1\.0\.0, now 9\.0\.0\n {6}9\.0\.0: It keeps videos/); assert.match(words, /You changed it/); assert.match(words, /You did not change it/);
  rmSync(dir, { recursive: true });
});

test('outdated: installed skills and copied files, nothing is changed', () => {
  const cli = join(ROOT, 'cli/pwa-skills.mjs');
  const dir = folder({ 'public/sw.js': asset(WORKER) });
  assert.match(run(cli, dir, 'outdated').stdout, /None were found/);
  run(cli, dir, 'add', '--agent', 'claude-code,cursor', '--skill', 'pwa-ios,pwa-push');
  let result = run(cli, dir, 'outdated'); assert.equal(result.status, 0, result.stdout + result.stderr); assert.match(result.stdout, /OK {4}\.claude\/skills {2}2 skills/); assert.match(result.stdout, /OK {4}public\/sw\.js:1/);
  const file = join(dir, '.claude/skills/pwa-ios/SKILL.md'); const before = readFileSync(file, 'utf8').replace(/version: "[\d.]+"/, 'version: "1.0.0"'); writeFileSync(file, before);
  result = run(cli, dir, 'outdated'); assert.equal(result.status, 1); assert.match(result.stdout, /OLD {3}\.claude\/skills {2}1 skill from 1\.0\.0/); assert.match(result.stdout, /Update with: npx github:pwalive\/pwa-skills add\n/);
  assert.equal(readFileSync(file, 'utf8'), before);
  rmSync(join(dir, '.claude/skills/.pwa-skills.json'));                // as if another installer had put them there
  assert.match(run(cli, dir, 'outdated').stdout, /Update with: npx skills update\n/); assert.match(run(cli, dir, 'add', '--agent', 'claude-code', '--skill', 'pwa-ios').stdout, /kept +pwa-ios: it was not installed with this command/);
  const data = JSON.parse(run(cli, dir, 'outdated', '--json').stdout); assert.equal(data.version, json('package.json').version); assert.equal(data.copies.length, 1); assert.equal(data.skills.filter(({ old }) => old).length, 1);
  const everywhere = run(cli, dir, 'outdated', '--global').stdout; assert.match(everywhere, /OLD {3}~\/\.claude\/skills/); assert.ok(!everywhere.includes('into your project'));
  rmSync(dir, { recursive: true });
});

test('the audit after a later release: a tip, or a warning when it fixes a serious error', () => {
  const site = Object.fromEntries([...goodFiles()].filter(([path]) => path === '/' || /\.\w+$/.test(path)).map(([path, { body }]) => [path === '/' ? 'dist/index.html' : `dist${path}`, body]));
  for (const [important, level] of [[false, 'tip'], [true, 'warning']]) {
    const dir = folder({ ...site, 'dist/sw.js': `${asset(WORKER).split('\n')[0]}\n${site['dist/sw.js']}` });
    cpSync(join(ROOT, 'skills/pwa-audit'), join(dir, 'pwa-audit'), { recursive: true });
    const table = join(dir, 'pwa-audit/scripts/copies.mjs');
    const text = readFileSync(table, 'utf8'); const row = text.split('\n').find((line) => line.includes(`'${WORKER}'`));
    writeFileSync(table, text.replace(row, row.replace('}] }', `}, { version: '9.0.0', hash: 'x', what: 'It keeps videos out of the cache.', important: ${important} }] }`)));
    const { stdout, stderr } = run(join(dir, 'pwa-audit/scripts/pwa-audit.mjs'), dir, './dist', '--json'); assert.ok(stdout, stderr);
    const finding = JSON.parse(stdout).findings.find(({ title }) => title.includes('copied from PWA Skills'));
    assert.equal(finding?.level, level); assert.equal(finding.where, 'dist/sw.js:1'); assert.match(finding.fix, /videos.*outdated/);
    const alone = run(table, dir, 'dist'); assert.equal(alone.status, 1, alone.stderr); assert.match(alone.stdout, /OLD {3}sw\.js:1/);
    rmSync(dir, { recursive: true });
  }
  const script = join(ROOT, 'skills/pwa-audit/scripts/copies.mjs');
  for (const args of [['./nothing-here'], ['--jsn']]) { const bad = run(script, ROOT, ...args); assert.equal(bad.status, 2); assert.ok(bad.stderr.trim() && !bad.stderr.includes('    at ')); }
});
