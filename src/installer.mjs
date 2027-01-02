// Puts skills into a folder and takes them out again, and leaves alone what belongs to the person.
//
// A folder is ours only when the record (.pwa-skills.json) names it and every file is as recorded. With --force the
// person hands a folder over: it is replaced, and it belongs to this command afterwards.
// A change is prepared in .pwa-skills-work beside the skills. The old folder is deleted last, when the new one and the
// record are in place. When a run was stopped, the next one reads what is there and finishes it or puts the old folder back.
// A link in place of a skill is never followed. One run at a time works in a folder (.pwa-skills.lock).
import { createHash, randomUUID } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmdirSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { LOCKED, newer } from '../skills/pwa-audit/scripts/copies.mjs';

const RECORD = '.pwa-skills.json';
const WORK = '.pwa-skills-work';
const LOCK = '.pwa-skills.lock';

// ---- Decisions. Nothing here reads or writes the disk. A print is a list of files with a short hash: { 'SKILL.md': '342297693e2c6320' }.

const isMap = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isPrint = (value) => isMap(value) && Object.values(value).every((mark) => typeof mark === 'string');
const isName = (name) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name);
const same = (a, b) => Boolean(a && b) && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((path) => Object.hasOwn(b, path) && a[path] === b[path]);
const filesOf = (print) => Object.keys(print).filter((path) => !path.endsWith('/'));      // the others are empty folders
const has = (print, path) => Object.hasOwn(print, path);                                // a file can be called "constructor"
const partOf = (print, whole) => filesOf(print).every((path) => has(whole ?? {}, path) && print[path] === whole[path]);
/** Two halves of one folder: every file is in one of them, none in both. */
const halves = (a, b, whole) => Boolean(whole) && partOf(a, whole) && partOf(b, whole) && filesOf(a).every((path) => !has(b, path)) && filesOf(a).length + filesOf(b).length === filesOf(whole).length;

const unsure = (what) => ({ skills: {}, broken: `${RECORD} ${what}`, problem: `I cannot tell what is ours here: ${RECORD} ${what}. Nothing was changed in this folder. To go on, give that file another name and run this again. Then everything that is here counts as yours.` });
/** Reads the text of the record. One that we cannot trust proves nothing, so it names no skills. */
export function parseState(text, version) {
  let state; try { state = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { return unsure('is damaged'); }      // editors on Windows put a mark at the beginning
  const from = isMap(state) && /^\d+\.\d+\.\d+/.exec(state.version)?.[0];
  if (from && newer(from, version)) return { skills: {}, problem: `I cannot tell what is ours here: ${RECORD} was written by PWA Skills ${from}, and this is ${version}. Nothing was changed in this folder. Use version ${from} or a newer one.` };
  const good = from && isMap(state.skills) && Object.entries(state.skills).every(([name, print]) => isName(name) && isPrint(print));
  return good ? { skills: state.skills } : unsure('is damaged');
}

/** What is in the place of a skill: nothing, a link, a file, or a folder that is ours, changed or yours. */
function whatIsIt(found, saved) {
  if (!found) return 'nothing';
  if (found.kind !== 'folder') return found.kind;
  if (!saved) return 'yours';
  return same(found.print, saved) ? 'ours' : 'changed';
}
const KEPT = { changed: 'you changed it', yours: 'it was not installed with this command, so it may hold your changes', link: 'it is a link, and I do not follow links', file: 'there is a file with this name' };
/** The same with --force. A person reads it in a dry run before it happens. */
const LOST = { ours: '', changed: 'you changed it, and your changes are lost.', yours: 'it was not installed with this command. If you changed it, your changes are lost.', link: 'it was a link. What it leads to stays.', file: 'there was a file with this name, and it is gone.' };
const HANDED_OVER = 'It belongs to this command now, and remove deletes it.';
const GONE = { word: 'gone', act: 'forget', note: 'it was not there any more.' };

/** act: put (new files), record (only write it down), forget (only the record), take (delete), or none. */
export function decideAdd({ found, saved, shipped, force }) {
  const what = whatIsIt(found, saved);
  if (what === 'nothing') return { word: 'added', act: 'put' };
  if (found.kind === 'folder' && same(found.print, shipped)) {
    if (saved) return { word: 'same', act: same(saved, shipped) ? 'none' : 'record' };
    return force ? { word: 'updated', act: 'record', note: HANDED_OVER } : { word: 'same', act: 'none', note: 'it was here already, so it stays yours. This command will not update or remove it.' };
  }
  if (what === 'ours') return { word: 'updated', act: 'put' };
  return force ? { word: 'updated', act: 'put', note: saved ? LOST[what] : `${LOST[what]} ${HANDED_OVER}` } : { word: 'kept', act: 'none', note: `${KEPT[what]}. Use --force to replace it.` };
}
/** Only for skills that the record names. */
export function decideRemove({ found, saved, force }) {
  const what = whatIsIt(found, saved);
  if (what === 'nothing') return GONE;
  return what === 'ours' || force ? { word: 'removed', act: 'take', note: LOST[what] } : { word: 'kept', act: 'none', note: `${KEPT[what]}. Use --force to remove it.` };
}
/** A skill of an earlier release that this one does not have. add leaves it, remove deletes it. */
const decideRetired = (name, toRemove) => ({ found }) => (found ? { word: 'old', act: 'none', note: `this version no longer has it. To delete it: ${toRemove(name)}` } : GONE);

/**
 * What to do after a run was stopped. Its job says what it wanted: `old` is the folder before, `fresh` the new files, or null.
 * What is there: `now` in the place of the skill, `old` moved aside, `fresh` prepared and not in place yet.
 * clear: the skill is fine, delete the rest. finish: complete the change. restore: bring the old folder back. unclear: ask the person.
 */
export function decideRecovery({ job, now, old, fresh, saved }) {
  if (!job) return old || fresh ? 'unclear' : 'clear';
  if (fresh && !filesOf(fresh.print).every((path) => has(job.fresh ?? {}, path))) return 'unclear';
  const when = (answer, proof) => (!old || partOf(old.print, proof) ? answer : 'unclear');      // delete only what we can explain
  if (job.step !== 'move') return when('clear', {});
  if (job.fresh ? now && (fresh ? halves(now.print, fresh.print, job.fresh) : same(now.print, job.fresh) || same(saved, job.fresh)) : !saved) return when('finish', job.old);
  if (old && (!now || halves(now.print, old.print, job.old))) return 'restore';
  return when('clear', saved);
}

// ---- The disk.

class Plain extends Error {}
const HELD = new Set(['EACCES', 'EPERM', 'EBUSY', 'ENOTEMPTY']);
const WHY = { EACCES: LOCKED, EPERM: LOCKED, EBUSY: LOCKED, ENOTEMPTY: 'something else is in that folder', ENOSPC: 'the disk is full', EDQUOT: 'the disk is full', EROFS: 'this disk cannot be written', ENAMETOOLONG: 'the path is too long', ELOOP: 'its links lead in a circle', EISDIR: 'it is a folder' };
export const why = (error) => (error instanceof Plain ? error.message : WHY[error.code] || `it did not work (${error.code || error.message})`);

const entry = (path) => { try { return lstatSync(path); } catch (error) { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null; throw error; } };
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** On Windows, virus scanners and editors hold a file for a moment. */
function again(work, patience = 700) {
  for (let pause = 20; ; pause *= 2) {
    try { return work(); } catch (error) { if (process.platform !== 'win32' || !HELD.has(error.code) || pause > patience) throw error; }
    sleep(pause);
  }
}

// This must stay as it is, or every older install would count as changed. Git can turn line ends around, so they do not count.
const hash = (path) => createHash('sha256').update(readFileSync(path, 'utf8').replace(/\r\n/g, '\n')).digest('hex').slice(0, 16);
/** What is at this path, links not followed: null, or its kind and its print. */
export function look(path) {
  const mark = (at, info) => (info.isSymbolicLink() ? `link to ${readlinkSync(at)}` : info.isFile() ? hash(at) : 'neither a file nor a folder');
  const top = entry(path);
  if (!top) return null;
  if (!top.isDirectory()) return { kind: top.isSymbolicLink() ? 'link' : 'file', print: { '': mark(path, top) } };
  const print = Object.create(null);                                                       // so that a file "__proto__" counts as well
  const walk = (folder, under) => {
    const names = readdirSync(folder).sort();
    if (!names.length && under) print[under] = 'an empty folder';
    for (const name of names) { const at = join(folder, name); const info = lstatSync(at); if (info.isDirectory()) walk(at, `${under}${name}/`); else print[`${under}${name}`] = mark(at, info); }
  };
  walk(path, '');
  return { kind: 'folder', print };
}

/** Deletes a folder, a file or a link. What a link points to stays. */
function erase(path, at) {
  const info = entry(path);
  if (info?.isDirectory()) {
    if (!(info.mode & 0o200)) chmodSync(path, info.mode | 0o700);
    for (const name of readdirSync(path)) erase(join(path, name), at);
    at('delete'); again(() => rmdirSync(path));
  } else if (info) { at('delete'); again(() => unlinkSync(path)); }
}
/** Not cpSync: on Windows, Node 22 writes into a wrong folder when the path has a letter such as ä. */
function copy(from, to, at) {
  mkdirSync(to);
  for (const name of readdirSync(from)) { const [source, target] = [join(from, name), join(to, name)]; if (statSync(source).isDirectory()) copy(source, target, at); else { at('copy'); writeFileSync(target, readFileSync(source)); } }
}
/** File by file into a folder that can hold the other half already. At every moment each file is in one of the two. */
function merge(from, to, how) {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    const [source, target] = [join(from, name), join(to, name)];
    if (lstatSync(source).isDirectory()) { merge(source, target, how); continue; }
    if (entry(target)) throw new Plain('something else is in its place');
    how.at('one file'); again(() => renameSync(source, target));
  }
  how.at('delete'); again(() => rmdirSync(from));
}
/** Windows does not move a folder while a program watches a folder inside it, and some containers never do. Then file by file. */
function move(from, to, how) {
  if (entry(to)) throw new Plain('something else is in its place');
  try { again(() => how.rename(from, to), 50); } catch (error) {
    if ((error.code !== 'EXDEV' && !HELD.has(error.code)) || !entry(from)?.isDirectory()) throw error;
    merge(from, to, how);
  }
}
const unite = (from, to, how) => (entry(to) ? merge(from, to, how) : move(from, to, how));
/** Afterwards the file is the old one or the new one, never a half. */
function writeWhole(path, data) { const part = `${path}.part`; erase(part, () => {}); writeFileSync(part, `${JSON.stringify(data, null, 2)}\n`, { flag: 'wx', flush: true }); return part; }

export function readState(folder, version) {
  const path = join(folder, RECORD);
  try {
    const info = entry(path);
    if (!info) return { skills: {} };
    return info.isFile() ? parseState(readFileSync(path, 'utf8'), version) : unsure('cannot be read, because it is not a normal file');
  } catch (error) { return { skills: {}, problem: `I cannot tell what is ours here: ${RECORD} cannot be read (${why(error)}). Nothing was changed in this folder. Close the program that uses it, or give yourself the right to read it, and run this again.` }; }      // it is not damaged, so nobody should give it up
}
function writeState(folder, skills, version, at) {
  const path = join(folder, RECORD);
  at('record');
  if (!Object.keys(skills).length) { if (entry(path)) again(() => unlinkSync(path)); return; }
  const part = writeWhole(join(folder, WORK, 'record'), { version, source: 'https://github.com/pwalive/pwa-skills', skills });
  at('record is ready'); again(() => renameSync(part, path));
}
const set = (skills, name, print) => { if (print) skills[name] = print; else delete skills[name]; };

/** The place where one skill is changed: job.json, the new files and the old folder. */
const desk = (folder, name) => { const path = join(folder, WORK, name); return { path, job: join(path, 'job.json'), old: join(path, 'old'), fresh: join(path, 'new') }; };
const writeJob = (at, job) => { const part = writeWhole(at.job, job); again(() => renameSync(part, at.job)); };
function readJob(path) {
  try { const job = JSON.parse(readFileSync(path, 'utf8')); return isMap(job) && [job.fresh, job.old].every((print) => print === null || isPrint(print)) && (job.fresh || job.old) ? job : null; } catch { return null; }
}
/** The job goes last, because it explains the rest. */
function clear(place, at) { for (const path of [place.old, place.fresh, `${place.job}.part`, place.job]) erase(path, at); again(() => rmdirSync(place.path)); }

/** Puts new files in place, or takes a skill away. After an error everything is as before, or it says where the rest is. */
function change({ folder, name, source, shipped, found, skills, save, how }) {
  const { at } = how; const to = join(folder, name); const place = desk(folder, name); const before = skills[name];
  const job = { step: 'copy', fresh: shipped ?? null, old: found?.print ?? null };
  let placing = false;
  at('start'); mkdirSync(place.path);                                                    // before `try`: what we did not make, we do not clean
  try {
    writeJob(place, job);
    if (source) {
      copy(source, place.fresh, at); at('check');
      if (!same(look(place.fresh).print, shipped) || !filesOf(shipped).every((path) => readFileSync(join(place.fresh, path)).equals(readFileSync(join(source, path))))) throw new Plain('the copy is not the same as the original');
    }
    at('ready'); writeJob(place, { ...job, step: 'move' });
    if (found) { at('aside'); move(to, place.old, how); if (!same(look(place.old).print, found.print)) throw new Plain('it was changed a moment ago'); }
    if (source) { at('place'); placing = true; move(place.fresh, to, how); }
    set(skills, name, shipped); save();
  } catch (error) {
    set(skills, name, before);
    try {
      at('undo');
      const here = look(to);
      if (placing && here) { if (!halves(here.print, look(place.fresh)?.print ?? {}, shipped)) throw error; unite(to, place.fresh, how); }
      if (entry(place.old)) { const rest = look(to); if (rest && !halves(rest.print, look(place.old).print, found.print)) throw error; unite(place.old, to, how); }
    } catch { throw new Plain(`${why(error)}. I could not put everything back. Nothing is lost, the rest is in ${place.path}. Run the same command again: it finishes this or puts the old folder back.`); }
    try { clear(place, at); } catch { /* the next run does it */ }
    throw new Plain(`${why(error)}. Nothing of it was changed.`);
  }
  try { clear(place, at); return ''; } catch (error) { return `the old copy in ${place.path} could not be deleted: ${why(error)}. The next run tries it again.`; }
}

/** Finishes or takes back what a stopped run left. Returns what is in the place of these skills now, and in a dry run what would be. */
function recover({ folder, skills, dry, save, how, say, fail }) {
  const work = join(folder, WORK); const known = new Map(); const info = entry(work);
  if (info && !info.isDirectory()) throw new Plain(`${work} is not from this command. Give it another name and run this again.`);
  for (const name of info ? readdirSync(work) : []) {
    const place = desk(folder, name); const to = join(folder, name);
    if (name === 'record.part') continue;                                                // half a record, deleted at the end
    try {
      const mine = isName(name) && entry(place.path).isDirectory();                      // not a link
      const [now, old, fresh] = mine ? [look(to), look(place.old), look(place.fresh)] : []; const job = mine && readJob(place.job);
      const what = mine ? decideRecovery({ job, now, old, fresh, saved: skills[name] }) : 'unclear';
      if (what === 'unclear') { fail(`${name}: an earlier run was stopped, and I cannot tell which copy is the right one. Look into ${place.path}, take what you need, delete that folder and run this again.`); known.set(name, 'unclear'); continue; }
      if (what === 'finish') { if (!dry && fresh) unite(place.fresh, to, how); set(skills, name, job.fresh); if (!dry) save(); }
      if (what === 'restore' && !dry) unite(place.old, to, how);
      if (dry) known.set(name, what === 'restore' ? { found: now ? { kind: 'folder', print: job.old } : old } : { found: what === 'finish' && fresh ? { kind: 'folder', print: job.fresh } : now });
      else clear(place, how.at);
      say(`  ${{ finish: 'finished', restore: 'restored', clear: 'cleaned ' }[what]} ${name}: ${{ finish: 'an earlier run was stopped before the end.', restore: 'an earlier run was stopped, and the old folder is back.', clear: 'an earlier run was stopped, and its unfinished copy is gone.' }[what]}`);
    } catch (error) { fail(`${name}: an earlier run was stopped, and I could not put it right: ${why(error)}. Nothing is lost, the rest is in ${place.path}.`); known.set(name, 'unclear'); }
  }
  return known;
}

/** One pass over a folder. A dry one only reads, and says what the other one does. */
function pass(folder, tasks, { dry, force, version, say, fail, how, lock }) {
  const result = { names: [], seen: 0, kept: 0, failed: 0, writes: 0 };
  const failed = (text) => { fail(`  failed   ${text}`); result.failed += 1; };
  const { skills, problem } = readState(folder, version);
  if (problem) { failed(problem); return result; }
  const save = () => writeState(folder, skills, version, how.at);
  if (entry(join(folder, WORK))) result.writes += 1;
  lock?.check();
  const known = recover({ folder, skills, dry, save, how, say, fail: failed });
  if (!dry) mkdirSync(join(folder, WORK), { recursive: true });
  for (const { name, source, shipped, decide } of tasks(skills)) {
    result.seen += 1; result.names.push(name);
    if (known.get(name) === 'unclear') continue;
    lock?.check();
    try {
      const found = known.has(name) ? known.get(name).found : look(join(folder, name));
      const { word, act, note } = decide({ found, saved: skills[name], shipped, force });
      let rest = '';
      if (act !== 'none') result.writes += 1;
      if (!dry && (act === 'put' || act === 'take')) rest = change({ folder, name, source, shipped, found, skills, save, how });
      if (!dry && (act === 'record' || act === 'forget')) { const before = skills[name]; set(skills, name, shipped); try { save(); } catch (error) { set(skills, name, before); throw error; } }
      if (word === 'kept') result.kept += 1;
      say(`  ${word.padEnd(8)} ${word === 'removed' ? join(folder, name) : name}${note ? `: ${note}` : ''}`);
      if (rest) failed(`${name}: ${rest}`);
    } catch (error) { failed(`${name}: ${error instanceof Plain ? error.message : `${why(error)}. Nothing of it was changed.`}`); }
  }
  if (!dry) try { erase(join(folder, WORK, 'record.part'), how.at); rmdirSync(join(folder, WORK)); } catch { /* something is left for the next run */ }
  return result;
}

// ---- One run at a time.

// A computer and its WSL share a name, but not the numbers of their processes.
const HOST = createHash('sha256').update(`${hostname()} ${process.platform}`).digest('hex').slice(0, 16);
const lives = (pid) => { try { process.kill(Number(pid), 0); return true; } catch (error) { return error.code === 'EPERM'; } };
/**
 * Who works in this folder: null, or the names in the lock and if one of them is still alive.
 * The lock is a folder with one file, and its name says whose it is: process.computer.id. So a run can delete only the lock that it means.
 * A run takes seconds, so ten quiet minutes mean that it is gone. An empty lock is gone after three seconds:
 * its run was killed before it wrote its name.
 */
function worker(path) {
  try {
    const info = entry(path); if (!info) return null;
    const names = info.isDirectory() ? readdirSync(path) : ['not from this command']; const quiet = (at) => Date.now() - lstatSync(at).mtimeMs;
    const working = (name) => { const [, pid, host] = /^(\d+)\.([0-9a-f]{16})\.[0-9a-f-]{36}$/.exec(name) ?? []; return !pid || (quiet(join(path, name)) < 10 * 60_000 && (host !== HOST || lives(pid))); };
    return { names, alive: names.length ? names.some(working) : quiet(path) < 3000 };
  } catch { return { names: [], alive: true }; }                              // it changes in this moment
}
const BUSY = `another run of this command works in this folder. Nothing was changed here. Try again in a moment. When no other run is active, delete ${LOCK}.`;
/** Returns the names that stopped runs left in the lock. */
function waitForOthers(path, until) { for (;;) { const now = worker(path); if (!now?.alive) return now?.names ?? []; if (Date.now() > until) throw new Plain(BUSY); sleep(50); } }
function takeLock(folder, until) {
  const path = join(folder, LOCK); const mine = join(path, `${process.pid}.${HOST}.${randomUUID()}`);
  for (let tries = 0; ; sleep(20)) {
    const stopped = waitForOthers(path, until);
    try {
      for (const name of stopped) erase(join(path, name), () => {});
      if (entry(path)) rmdirSync(path);                                      // works only when it is empty
      mkdirSync(folder, { recursive: true }); mkdirSync(path); writeFileSync(mine, '', { flag: 'wx' });
      if (readdirSync(path).length === 1) break;                             // this run slept in the line above, and another one came
      unlinkSync(mine);
    } catch (error) {                                                        // another run was faster. Windows calls that "no permission" too
      if (!['EEXIST', 'ENOENT', 'ENOTEMPTY'].includes(error.code) && (tries += 1) > 5) throw error;
      if (Date.now() > until) throw new Plain(BUSY);
    }
  }
  const held = () => again(() => entry(mine));
  return {
    check() { if (!held()) throw new Plain('another run took over this folder. The rest was not changed. Run this again.'); const now = new Date(); try { utimesSync(mine, now, now); } catch { /* only its age */ } },
    release() { if (held()) { again(() => unlinkSync(mine)); again(() => rmdirSync(path)); } },
  };
}

// ---- The folders, and the two commands.

const realOf = (path) => { try { return realpathSync.native(path); } catch (error) { if (error.code === 'ENOENT') throw error; return realpathSync(path); } };
/** Where a folder really is, also when it is not there yet. People keep their settings in another place and link to it, so a link may lead out of `base` (the project, or the home folder). Then the command says where it works. */
function realPlace(folder, base) {
  const there = (path) => (entry(path) ? path : there(dirname(path)));
  const path = there(folder); const home = there(base);
  let real; try { real = realOf(path); } catch (error) { if (error.code !== 'ENOENT') throw error; return { problem: `${path} is a link to a place that is not there. Nothing was changed.` }; }
  if (!statSync(real).isDirectory()) return { problem: `${path} is a file, and I need a folder there. Nothing was changed.` };
  const inside = relative(join(realOf(home), relative(home, base)), join(real, relative(path, folder)));
  const away = inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside);
  return { real: join(real, relative(path, folder)), link: away && `${path} leads to ${real}, outside ${base}. The skills are there.` };
}
/** The same answer for two folders that are links to one place. */
export function placeId(folder, base) { try { return realPlace(folder, base).real ?? folder; } catch { return folder; } }      // the command says later what is wrong
/** Two folders can be links to one place. It is handled once, with all its names. */
export function onePerPlace(folders, base) {
  const places = new Map();
  for (const [folder, names] of folders) {
    const id = placeId(folder, base); const first = places.get(id);
    if (first) first[1].push(...names); else places.set(id, [folder, [...names]]);
  }
  return new Map(places.values());
}

/** `at` and `rename` are for the tests: they stop a run at any step, or act like a disk that cannot move folders. */
function visit(folder, tasks, { base = folder, dry, force, version, say = console.log, fail = console.error, wait = 10_000, at = () => {}, rename = renameSync }) {
  const refuse = (text) => { fail(`  failed   ${text}`); return { names: [], seen: 0, kept: 0, failed: 1, writes: 0 }; };
  const missing = []; let lock;
  try {
    const { problem, link } = realPlace(folder, base);
    if (problem) return refuse(problem);
    if (link) say(`  link     ${link}`);
    // First only look. Most runs end here and need no permission to write.
    const until = Date.now() + wait; const path = join(folder, LOCK); const options = { force, version, how: { at, rename } };
    let first; let lines; let tries = 0;
    do {
      if (tries) sleep(50);
      waitForOthers(path, until); lines = [];
      try { first = pass(folder, tasks, { ...options, dry: true, say: (text) => lines.push([say, text]), fail: (text) => lines.push([fail, text]) }); } catch (error) { if (tries > 1) throw error; first = { failed: 1 }; }
    } while (worker(path)?.alive || (first.failed && (tries += 1) < 3));                  // it can have looked while another run was at work
    if (dry || (!first.writes && !worker(path))) { for (const [to, text] of lines) to(text); return first; }
    for (let up = folder; !entry(up); up = dirname(up)) missing.push(up);
    lock = takeLock(folder, until); at('locked');
    return pass(folder, tasks, { ...options, say, fail, lock });
  } catch (error) { return refuse(error instanceof Plain ? error.message : `${folder}: ${why(error)}. Nothing was changed in this folder.`); } finally {
    try { lock?.release(); } catch { /* it is too old in ten minutes */ }
    try { for (const made of missing) rmdirSync(made); } catch { /* it is not empty, so it is needed */ }
  }
}

/** `skills` are { name, folder }. With `all`, it also names skills that this version no longer has, and `toRemove` gives the command that deletes one. */
export function addSkills(folder, skills, options) {
  const wanted = skills.map((skill) => ({ name: skill.name, source: skill.folder, shipped: look(skill.folder).print, decide: decideAdd }));
  const retired = (saved) => (options.all ? Object.keys(saved).filter((name) => !skills.some((skill) => skill.name === name)) : []);
  return visit(folder, (saved) => [...wanted, ...retired(saved).map((name) => ({ name, decide: decideRetired(name, options.toRemove) }))], options);
}
/** `names` is a Set. Only what the record names is touched. */
export const removeSkills = (folder, names, options) => visit(folder, (saved) => Object.keys(saved).filter((name) => names.has(name)).map((name) => ({ name, decide: decideRemove })), options);

/** Has this command installed something here? */
export const isUsed = (folder) => [RECORD, WORK].some((name) => existsSync(join(folder, name)));
/**
 * What is in a folder, for `outdated`. It only reads.
 * whose(name): ours (as it was installed), changed, yours (the record does not name it), or stopped (half of it can be somewhere else, so nobody changed it).
 * stopped: skills that a stopped run left half way. busy: another run is at work in this moment, so they are not stopped.
 */
export function inspect(folder, version) {
  const { skills, problem, broken } = readState(folder, version); const work = join(folder, WORK); let left = [];
  try { if (entry(work)?.isDirectory()) left = readdirSync(work).filter((name) => name !== 'record.part'); } catch { /* add says why it cannot be read */ }
  const busy = left.length > 0 && worker(join(folder, LOCK))?.alive === true;
  const whose = (name) => { if (left.includes(name)) return 'stopped'; if (!has(skills, name)) return 'yours'; try { return whatIsIt(look(join(folder, name)), skills[name]) === 'ours' ? 'ours' : 'changed'; } catch { return 'ours'; } };      // add says why it cannot be read
  return { problem, broken, busy, stopped: busy ? [] : left.map((name) => ({ name, removing: readJob(desk(folder, name).job)?.fresh === null })), names: Object.keys(skills), whose };
}
