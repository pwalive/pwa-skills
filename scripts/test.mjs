#!/usr/bin/env node
// Runs one group of tests from tests/coverage.json. It fails when a test fails, when a file ran no test at all, and when
// a test leaves something behind: an open server or connection, a browser or another program, a temporary folder, a change in the project.
//   node scripts/test.mjs fast
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../src/library.mjs';
import { coverage, problems } from './coverage.mjs';
import { ours, programs, stop } from './programs.mjs';

const name = process.argv[2];
const { groups, requirements, skills } = coverage();
const group = groups[name];
if (!group || process.argv.length > 3) { console.error(`Which group? node scripts/test.mjs ${Object.keys(groups).join(' or ')}`); process.exit(2); }
const bad = problems();
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }

const windows = process.platform === 'win32';
const pause = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const lines = (path) => (existsSync(path) ? readFileSync(path, 'utf8').split('\n').flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } }) : []);
/** What git calls new or changed in this project. null: git cannot say it. A file that was changed before already is not compared again. */
function changes() {                                                                         // without fsmonitor, because that is a program of git that stays
  if (!existsSync(join(ROOT, '.git'))) return null;
  const { status, stdout } = spawnSync('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', '-c', 'core.quotepath=off', 'status', '--porcelain', '--untracked-files=all'], { cwd: ROOT, encoding: 'utf8' });
  return status === 0 ? stdout.split('\n').filter(Boolean) : null;
}

const before = changes();
const dir = mkdtempSync(join(tmpdir(), 'pwa-tests-'));
const list = join(dir, 'seen.txt');
const temporary = join(dir, 'tmp'); mkdirSync(temporary);                                  // everything that the tests make goes here
const started = join(dir, 'started.cjs'); copyFileSync(join(ROOT, 'scripts/started.cjs'), started);
// Node would wait for ever for a test file that left something open, so there is a limit. It is never forced to end: that would hide the fault.
const minutes = group.minutes ?? 10;
const run = spawn(process.execPath, ['--test', ...(group.timeout ? [`--test-timeout=${group.timeout}`] : []), '--test-reporter=spec', '--test-reporter-destination=stdout',
  `--test-reporter=${pathToFileURL(join(ROOT, 'scripts/seen.mjs')).href}`, `--test-reporter-destination=${list}`, ...group.files.map((file) => join(ROOT, 'tests', file))],
{ cwd: ROOT, stdio: 'inherit', detached: !windows, env: { ...process.env, TEMP: temporary, TMP: temporary, TMPDIR: temporary, NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --require ${JSON.stringify(started)}`.trim() } });
let late = false;
let cancelled = 0;
const end = () => { if (run.exitCode !== null || run.signalCode !== null) return; if (windows) run.kill('SIGKILL'); else try { process.kill(-run.pid, 'SIGKILL'); } catch { /* it ended by itself */ } };
// Ctrl+C: the rest of this file still cleans up. A second one does not wait. npm sends the first one once more, so what comes at once is not a second one.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { if (!cancelled) { cancelled = Date.now(); end(); } else if (Date.now() - cancelled > 2000) process.exit(1); });
const timer = setTimeout(() => { late = true; end(); }, minutes * 60000);
const status = await new Promise((ok) => { run.on('error', () => ok(1)); run.on('close', ok); });
clearTimeout(timer);

const missing = [];
const seen = lines(list);
if (late) missing.push(`The tests did not end within ${minutes} minutes. One of them hangs, or it left a server, a connection or a timer open.`);
const short = ({ command }) => `${command.length > 300 ? '...' : ''}${command.slice(-300)}`;
const stopped = [];                                                                          // what we stopped, and when. What it had just started may not have written its own note yet
let notes; let all; let left; let others;                                                     // the programs of this run, and those that only name its folder
function once() {
  all = programs(); for (let i = 0; !all && i < 3; i += 1) all = programs();                 // a busy computer does not always answer
  notes = [...lines(join(dir, 'started.txt')), ...stopped.filter(({ pid, from }) => !(all ?? []).some((item) => item.pid === pid && item.start !== from))];
  left = ours(all ?? [], notes, basename(dir)).filter(({ pid }) => pid !== process.pid);
  others = (all ?? []).filter((item) => item.command.includes(basename(dir)) && !left.includes(item));
}
/** A busy computer can give a list with gaps. So a list that names nothing counts only when a second one says the same. */
function look() { once(); if (all && !left.length && !others.length) once(); }
look();
for (let i = 0; (left.length || others.length) && !late && !cancelled && i < 5; i += 1) { await pause(1000); look(); }     // a browser needs a moment to end
if (!all) missing.push(`I could not list the programs of this computer (${windows ? 'powershell' : 'ps'} did not answer), so I cannot say if a test left one running.`);
if (!notes.length) missing.push('The programs of this run were not written down, so I cannot say if a test left one running.');
for (const other of others) missing.push(`This program names the folder of the run. I cannot prove that a test started it, so I left it alone. Please look at it: ${other.pid} ${short(other)}`);
const found = [];                                                                            // while we stop them, they can start others
for (let i = 0; left.length && i < 5; i += 1) { found.push(...left.filter(({ pid, start }) => !found.some((item) => item.pid === pid && item.start === start))); const now = left; stop(now); stopped.push(...now.map(({ pid, start, command }) => ({ pid, from: start, seen: start, end: Date.now(), browser: command.includes('--user-data-dir=') }))); await pause(500); look(); }
for (const program of found) {
  if (left.some(({ pid }) => pid === program.pid)) missing.push(`A program of the tests is still running, and I could not stop it: ${program.pid} ${short(program)}`);
  else if (!late && !cancelled && !found.some(({ pid }) => pid === program.parent)) missing.push(`A test left a program running. I stopped it: ${short(program)}`);
}
// Browsers and npm put some folders of their own there.
const folders = () => readdirSync(temporary, { withFileTypes: true }).filter((entry) => entry.isDirectory() && !/^scoped_dir|^\.?(?:com|org)\.\w+\.\w+\.|^node-compile-cache$/.test(entry.name)).map((entry) => entry.name);
if (!late && !cancelled && !found.length) for (const entry of folders()) missing.push(`A test left a temporary folder: ${entry}`);
const after = changes();
const changed = before && after ? [...after.filter((line) => !before.includes(line)), ...before.filter((line) => !after.includes(line))].map((line) => line.slice(3)) : [];
if (changed.length) missing.push(`These files of the project changed while the tests ran: ${[...new Set(changed)].join(', ')}. No test may write there. Was it you? Then run the tests again.`);
let gone = false; const until = Date.now() + 10000;                                          // no maxRetries: Node 24 waits 13 seconds each time, Node 22 not at all
while (!gone) { try { rmSync(dir, { recursive: true, force: true }); gone = true; } catch { if (Date.now() > until) break; await pause(500); } }
if (!gone) missing.push(`${dir} could not be deleted, because a program is using it. A test may have left it running. Please delete the folder.`);

if (cancelled) missing.push('The run was stopped before its end.');
else {
  for (const file of group.files) if (!seen.some(([from]) => from === file)) missing.push(`tests/${file} ran no test that passed.`);
  for (const [id, list_] of [...Object.entries(requirements), ...Object.entries(skills)]) for (const [file, words] of Object.entries(list_)) if (group.files.includes(file) && !seen.some(([from, test]) => from === file && test.includes(words))) missing.push(`${id}: the test "${words}" in tests/${file} did not pass or did not run.`);
}
if (missing.length) console.error(`\n${missing.join('\n')}`);
else console.log(`\n${group.files.map((file) => `${String(seen.filter(([from]) => from === file).length).padStart(4)}  tests/${file}`).join('\n')}\n      No program, browser profile or temporary folder of the tests was found${before && after ? ', and git sees no new change in the project' : ''}.`);
process.exitCode = (status ?? 1) || (missing.length ? 1 : 0);   // no status: the run was killed
