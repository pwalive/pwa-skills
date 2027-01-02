// Files that people copy into their projects: the mark, the table of versions, and what the check says later.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { json, readSkills, ROOT } from '../src/library.mjs';
import { copiesIn, copiesInFolder, describe, fingerprint, newer, TEMPLATES } from '../skills/pwa-audit/scripts/copies.mjs';
import { goodFiles } from './site.mjs';

const asset = (id) => readFileSync(join(ROOT, 'skills', id.replace('/', '/assets/')), 'utf8');
const folders = []; after(() => { for (const dir of folders) rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); });      // also when a check fails
const folder = (files) => { const dir = mkdtempSync(join(tmpdir(), 'pwa-copies-')); folders.push(dir); for (const [name, text] of Object.entries(files)) { const to = join(dir, name); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, text); } return dir; };
const run = (script, cwd, ...args) => spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8', env: { ...process.env, HOME: cwd, USERPROFILE: cwd } });
const WORKER = 'pwa-service-worker/sw.js';
const CURRENT = TEMPLATES[WORKER].versions.at(-1).version.replaceAll('.', '\\.');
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
  assert.match(old.before, new RegExp(`/v${CURRENT}/skills/pwa-service-worker/assets/sw\\.js$`)); assert.match(old.now, /\/v9\.0\.0\//);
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
  const words = describe(copies); assert.match(words, new RegExp(`OLD {3}public/sw\\.js:1 .* ${CURRENT}, now 9\\.0\\.0\\n {6}9\\.0\\.0: It keeps videos`)); assert.match(words, /You changed it/); assert.match(words, /You did not change it/);
  const end = `Then write the new version into line 1: pwa-skills: ${WORKER} 9.0.0`; const [mine, untouched] = words.split('\nOLD '); assert.ok(mine.endsWith(end), mine); assert.ok(!untouched.includes(end), 'a file that is replaced has it already');
  // Somebody who does what the message says is done.
  writeFileSync(join(dir, 'public/sw.js'), `// ${/pwa-skills: .*/.exec(end)[0]}\n${text.split('\n').slice(1).join('\n')}\n// mine`); assert.deepEqual(copiesInFolder(dir, later()).map(({ old }) => old), [false, true]);
  // The line is the one with our mark, also in the middle of a larger file and in offline.html, where it is the second line.
  const old = (id, line) => `${line}\n${asset(id)}`.replace(/(pwa-skills: \S+ )\d+\.\d+\.\d+/, '$11.0.0'); const page = 'pwa-service-worker/offline.html';
  const both = folder({ 'combined.js': `${asset('pwa-push/push-sw.js')}${old('pwa-rescue/sw.js', '// ours too')}`, 'offline.html': `${old(page, '').trim()}\n<!-- mine -->` });
  for (const { file, id, line, old: is } of copiesInFolder(both)) { const mark = readFileSync(join(both, file), 'utf8').split('\n')[line - 1]; assert.ok(mark.includes(`pwa-skills: ${id} `), mark); assert.equal(is, id !== 'pwa-push/push-sw.js'); }
  const said = describe(copiesInFolder(both)); const at = readFileSync(join(both, 'combined.js'), 'utf8').split('\n').findIndex((line) => line.includes('pwa-skills: pwa-rescue/')) + 1;
  assert.match(said, new RegExp(`into line ${at}: pwa-skills: pwa-rescue/sw\\.js `)); assert.match(said, /into line 2: pwa-skills: pwa-service-worker\/offline\.html /); assert.ok(!said.includes('first line'), said);
  rmSync(both, { recursive: true }); rmSync(dir, { recursive: true });
});

test('outdated: installed skills and copied files, nothing is changed', () => {
  const cli = join(ROOT, 'cli/pwa-skills.mjs');
  const dir = folder({ 'public/sw.js': asset(WORKER) });
  assert.match(run(cli, dir, 'outdated').stdout, /None were found/);
  run(cli, dir, 'add', '--agent', 'claude-code,cursor', '--skill', 'pwa-ios,pwa-push');
  let result = run(cli, dir, 'outdated'); assert.equal(result.status, 0, result.stdout + result.stderr); assert.match(result.stdout, /OK {4}\.claude\/skills {2}2 skills/); assert.match(result.stdout, /OK {4}public\/sw\.js:1/);
  const file = join(dir, '.claude/skills/pwa-ios/SKILL.md'); const before = readFileSync(file, 'utf8').replace(/version: "[\d.]+"/, 'version: "1.0.0"'); writeFileSync(file, before);
  result = run(cli, dir, 'outdated'); assert.equal(result.status, 1); assert.match(result.stdout, /OLD {3}\.claude\/skills {2}1 skill from 1\.0\.0/); assert.match(result.stdout, /You changed it, so add keeps your text\..*\n {6}https:\/\/github\.com\/pwalive\/pwa-skills\/tree\/v[\d.]+\/skills\/pwa-ios\n/);
  assert.equal(readFileSync(file, 'utf8'), before);
  rmSync(join(dir, '.claude/skills/.pwa-skills.json'));                // as if another installer had put them there
  assert.match(run(cli, dir, 'outdated').stdout, /Added with npx skills\? Update with: npx skills update\n {6}Copied by hand\? Copy the new folders from: https:\/\/github\.com\/pwalive\/pwa-skills\/tree\/v[\d.]+\/skills\n/); assert.match(run(cli, dir, 'add', '--agent', 'claude-code', '--skill', 'pwa-ios').stdout, /kept +pwa-ios: it was not installed with this command/);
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

const OLD_WORKER = readFileSync(join(ROOT, 'tests/fixtures/sw-1.0.0.js'), 'utf8');
const cli = join(ROOT, 'cli/pwa-skills.mjs');
const plain = ({ status, stdout, stderr }, expected) => { assert.ok(!/\n\s+at |node:internal/.test(stderr), stderr); assert.equal(status, expected, stdout + stderr); return stdout; };
/** A project where one folder has many code files. They are not on the disk: a script answers for them. With `slow`, the clock jumps. */
function crowd(files, slow) {
  const dir = folder({ ...files, 'lib/f0.js': '', 'fake.cjs': `
    const fs = require('node:fs'); const { readdirSync, readFileSync, statSync } = fs; const ours = (path) => /[\\\\/]?lib[\\\\/]f\\d+\\.js$/.test(path); let jump = 0; const { now } = Date;
    fs.readdirSync = (path, ...more) => (/(^|[\\\\/])lib$/.test(path) ? Array.from({ length: 20001 }, (_, i) => ({ name: 'f' + i + '.js', isDirectory: () => false, isFile: () => true })) : readdirSync(path, ...more));
    fs.readFileSync = (path, ...more) => (ours(path) ? 'let a;' : readFileSync(path, ...more)); fs.statSync = (path, ...more) => (ours(path) ? { size: 9 } : statSync(path, ...more));
    if (${Boolean(slow)}) Date.now = () => now() + (jump += 20000);
    require('node:module').syncBuiltinESMExports();` });
  return { dir, run: (script, ...args) => { const { status, stdout, stderr } = spawnSync(process.execPath, ['--require', join(dir, 'fake.cjs'), script, ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, HOME: dir, USERPROFILE: dir } }); return { status, stdout, stderr }; } };
}
const TABLE = join(ROOT, 'skills/pwa-audit/scripts/copies.mjs');

test('more than 20,000 code files: the search goes on, and when it takes too long it says where it stopped and does not end with 0', () => {
  const fast = crowd({ 'public/sw.js': OLD_WORKER }); for (const args of [[cli, 'outdated'], [TABLE]]) { const said = plain(fast.run(...args), 1); assert.match(said, /OLD {3}public\/sw\.js:2/); assert.ok(!said.includes('Not searched'), said); }
  const slow = crowd({ 'public/sw.js': OLD_WORKER }, true);
  for (const args of [[cli, 'outdated'], [TABLE]]) { const said = plain(slow.run(...args), 1); assert.match(said, /^None were found in the part that I searched\.\nNot searched: everything from lib\/f\d+\.js on, because I stopped after 20,000 code files\. To look there, run this in lib, and in each folder beside it that comes later in the alphabet\.$/m); }
  for (const args of [[cli, 'outdated', '--json'], [TABLE, '--json']]) { const { copies, notSearched } = JSON.parse(plain(slow.run(...args), 1)); assert.deepEqual([copies, notSearched.stopped.after, notSearched.unreadable], [[], 20000, []]); assert.match(notSearched.stopped.at, /^lib\/f\d+\.js$/); }
  for (const { dir } of [fast, slow]) rmSync(dir, { recursive: true });
});

test('finished builds are not searched, and the answer names them', () => {
  const dir = folder({ 'build/sw.js': OLD_WORKER, 'packages/a/dist/sw.js': OLD_WORKER, 'node_modules/x/out/a.js': '', 'src/a.js': 'let a;', 'src/large.js': `${'let a;\n'.repeat(150_000)}` });
  for (const args of [[cli, 'outdated'], [TABLE]]) assert.match(plain(run(...args.slice(0, 1), dir, ...args.slice(1)), 0), /^None were found\.\nNot searched: build, packages\/a\/dist\. To look there, run this in that folder\.$/m);
  for (const args of [[cli, 'outdated', '--json'], [TABLE, '--json']]) assert.deepEqual(JSON.parse(plain(run(args[0], dir, ...args.slice(1)), 0)).notSearched, { folders: ['build', 'packages/a/dist'], large: [], unreadable: [], stopped: null });
  assert.match(plain(run(cli, join(dir, 'build'), 'outdated'), 1), /OLD {3}sw\.js:2/, 'the advice works');
  for (let i = 0; i < 12; i += 1) mkdirSync(join(dir, `packages/p${i}/out`), { recursive: true });
  assert.match(plain(run(cli, dir, 'outdated'), 0), /^Not searched: build, packages\/a\/dist, packages\/p0\/out, (packages\/p\d+\/out, ){6}packages\/p\d+\/out, and 4 more, which --json names\. To look there, run this in that folder\.$/m);
  writeFileSync(join(dir, 'src/large.js'), `${'let a;\n'.repeat(150_000)}${OLD_WORKER}`); assert.match(plain(run(cli, dir, 'outdated'), 1), /OLD {3}src\/large\.js:150002/, 'a file over 1 MB is read too');
  assert.equal(JSON.parse(plain(run(cli, dir, 'outdated', '--global', '--json'), 0)).notSearched, null, 'nothing is searched for all projects');
  rmSync(dir, { recursive: true });
});

/** Takes away the right to read this path, for as long as `work` runs. False: this user may read everything. `mode`: what stays on Linux and Mac. */
function closed(path, work, mode = 0) {
  const windows = process.platform === 'win32'; if (!windows && process.getuid() === 0) return false;
  const rights = (...args) => assert.equal(spawnSync('icacls', [path, ...args]).status, 0);
  if (windows) rights('/deny', '*S-1-1-0:(RD)'); else chmodSync(path, mode);
  try { work(); } finally { if (windows) rights('/remove:d', '*S-1-1-0'); else chmodSync(path, 0o755); }
  return true;
}

test('a file of more than 20 MB is no code: it is named and not read, and the exit code stays', () => {
  const dir = folder({ 'src/a.js': 'let a;', 'media/film.ts': '', 'media/other.ts': '' }); for (const name of ['film', 'other']) truncateSync(join(dir, `media/${name}.ts`), 600 * 2 ** 20);
  for (const args of [[cli, 'outdated'], [TABLE]]) { const said = plain(run(args[0], dir, ...args.slice(1)), 0); assert.match(said, /^None were found\.\nNot searched, because files over 20 MB are no code: media\/film\.ts, media\/other\.ts\.$/m); assert.ok(!said.includes('NOTE'), said); }
  assert.deepEqual(JSON.parse(plain(run(TABLE, dir, '--json'), 0)).notSearched, { folders: [], large: ['media/film.ts', 'media/other.ts'], unreadable: [], stopped: null });
  rmSync(dir, { recursive: true });
});

test('a file that disappears during the search is no problem', () => {
  const dir = folder({ 'src/a.js': 'let a;', 'fake.cjs': `
    const fs = require('node:fs'); const { readdirSync } = fs; const entry = (name, folder) => ({ name, isDirectory: () => folder, isFile: () => !folder });
    fs.readdirSync = (path, ...more) => (/src$/.test(path) ? [entry('gone.js', false), entry('gone', true)] : readdirSync(path, ...more));
    require('node:module').syncBuiltinESMExports();` });
  const said = plain(spawnSync(process.execPath, ['--require', join(dir, 'fake.cjs'), TABLE], { cwd: dir, encoding: 'utf8' }), 0); assert.match(said, /^None were found\.\n\n/); assert.ok(!said.includes('NOTE'), said);
  rmSync(dir, { recursive: true });
});

test('the project folder itself cannot be read: the check could not run', (t) => {
  const dir = folder({ 'a.js': 'let a;' });
  if (!closed(dir, () => { for (const more of [[], ['--json']]) { const result = run(TABLE, dir, '.', ...more); plain(result, 2); assert.match(result.stderr, /^\. cannot be read: no permission, or another program is using it\. Nothing was searched\.$/m); assert.equal(result.stdout, ''); } }, 0o300)) t.diagnostic('NOT TESTED: this user may read everything');      // the script starts in this folder, so it must still be allowed to enter it
  rmSync(dir, { recursive: true });
});

test('a folder, a file or a SKILL.md that cannot be read: the rest is checked, it is named, and the exit code is 1', (t) => {
  const dir = folder({ 'data/a.js': 'let a;', 'public/sw.js': asset(WORKER), 'src/b.js': 'let b;' }); plain(run(cli, dir, 'add', '--agent', 'cursor,claude-code', '--skill', 'pwa-ios,pwa-push'), 0);
  const why = 'no permission, or another program is using it'; const skills = '.agents/skills';
  const all = (path, words) => closed(join(dir, path), () => { const said = plain(run(cli, dir, 'outdated'), 1); assert.match(said, /OK {4}\.claude\/skills {2}2 skills/); assert.match(said, /OK {4}public\/sw\.js:1/); assert.ok(said.includes(words), said); });
  const tried = [all('data', `NOTE  data  cannot be read: ${why}.`), all('src/b.js', `NOTE  src/b.js  cannot be read: ${why}.`), all(`${skills}/pwa-push/SKILL.md`, `NOTE  ${skills}  pwa-push: SKILL.md cannot be read (${why}), so I cannot say how old it is.`)];
  if (process.platform !== 'win32') tried.push(all(`${skills}/pwa-push`, 'pwa-push: SKILL.md cannot be read'), all(skills, `NOTE  ${skills}  Nothing here can be read (${why}), so I cannot say what is installed.`));
  if (tried.includes(false)) t.diagnostic('NOT TESTED: this user may read everything, so a folder without permission cannot be made');
  else closed(join(dir, 'data'), () => { const { copies, notSearched } = JSON.parse(plain(run(cli, dir, 'outdated', '--json'), 1)); assert.equal(copies.length, 1); assert.deepEqual(notSearched, { folders: [], large: [], unreadable: [{ path: 'data', why }], stopped: null }); assert.match(plain(run(TABLE, dir), 1), /^OK {4}public[^]*^NOTE {2}data {2}cannot be read/m); });
  plain(run(cli, dir, 'outdated'), 0);
  // Without any special right: a folder in the place of the file.
  for (const name of ['pwa-ios', 'pwa-push']) { rmSync(join(dir, skills, name, 'SKILL.md')); mkdirSync(join(dir, skills, name, 'SKILL.md')); }
  assert.match(plain(run(cli, dir, 'outdated'), 1), /OK {4}\.claude\/skills[^]*NOTE {2}\.agents\/skills {2}pwa-ios, pwa-push: SKILL\.md cannot be read \(/); assert.match(JSON.parse(plain(run(cli, dir, 'outdated', '--json'), 1)).problems[0].text, /^pwa-ios, pwa-push: SKILL\.md cannot be read/);
  rmSync(dir, { recursive: true });
});

test('the worker of 1.0.0 is marked as important, so the audit warns and --strict fails', () => {
  const [found, ...more] = copiesIn(OLD_WORKER); assert.deepEqual(more, []); assert.deepEqual([found.id, found.version, found.old, found.important, found.changed], [WORKER, '1.0.0', true, true, false]);
  const files = Object.fromEntries([...goodFiles()].filter(([path]) => path === '/' || /\.\w+$/.test(path)).map(([path, { body }]) => [path === '/' ? 'dist/index.html' : `dist${path}`, body]));
  const manifest = JSON.parse(files['dist/manifest.webmanifest']); manifest.screenshots = ['narrow', 'wide'].map((form_factor) => ({ src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', form_factor })); files['dist/manifest.webmanifest'] = JSON.stringify(manifest);
  const audit = (worker, ...args) => { const dir = folder({ ...files, 'dist/sw.js': worker }); const result = run(join(ROOT, 'skills/pwa-audit/scripts/pwa-audit.mjs'), dir, './dist', '--json', ...args); rmSync(dir, { recursive: true }); return result; };
  const about = ({ title }) => title.includes('copied from PWA Skills');
  const old = JSON.parse(plain(audit(OLD_WORKER), 0)).findings; assert.equal(old.find(about)?.level, 'warning'); assert.match(old.find(about).title, /1\.0\.0/);
  assert.deepEqual(old.filter(({ level }) => level === 'warning' || level === 'error').map(about), [true], 'it is the only one, so --strict fails because of it'); plain(audit(OLD_WORKER, '--strict'), 1);
  const now = JSON.parse(plain(audit(asset(WORKER), '--strict'), 0)).findings; assert.equal(now.find(about), undefined);
});

test('copies.mjs: --help, a wrong option and a second folder', () => {
  for (const arg of ['--help', '-h']) assert.match(plain(run(TABLE, ROOT, arg), 0), /--json[^]*Exit code: 0/);
  for (const [args, words] of [[['--jsn'], /I do not know "--jsn"\.[^]*--json/], [['.', './src'], /Only one folder at a time, not also "\.\/src"/]]) { const bad = run(TABLE, ROOT, ...args); plain(bad, 2); assert.match(bad.stderr, words); assert.equal(bad.stdout, ''); }
});
