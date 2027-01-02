import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs, { appendFileSync, chmodSync, closeSync, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmdirSync, rmSync, symlinkSync, unlinkSync, utimesSync, watch, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { hostname, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { addSkills, decideAdd, decideRecovery, decideRemove, parseState, removeSkills } from '../src/installer.mjs';
import { json, readSkills, ROOT } from '../src/library.mjs';

/** A folder as a program sees it that runs there. On a Mac the one for temporary files is itself behind a link. */
const seen = (dir) => (process.platform === 'win32' ? dir : realpathSync(dir));
const folders = []; const folder = () => { const path = mkdtempSync(join(tmpdir(), 'pwa-cli-')); folders.push(path); return path; };
after(() => { for (const path of folders) try { rmSync(path, { recursive: true, force: true, maxRetries: 2 }); } catch { /* the system deletes it */ } });
const run = (cwd, ...args) => spawnSync(process.execPath, [join(ROOT, 'cli/pwa-skills.mjs'), ...args], { cwd, encoding: 'utf8', env: { ...process.env, HOME: cwd, USERPROFILE: cwd } });
const total = readSkills().length;

test('list and export', () => {
  const dir = folder();
  assert.equal(JSON.parse(run(dir, 'list', '--json').stdout).length, total);
  assert.match(run(dir, 'list', '--category', 'offline').stdout, /pwa-rescue/);
  assert.equal(run(dir, 'export', '--category', 'offline', '--out', 'x/skills.md').status, 0);
  const text = readFileSync(join(dir, 'x/skills.md'), 'utf8');
  assert.match(text, /pwa-service-worker\/assets\/sw\.js/); assert.ok(!text.includes('# `pwa-push`'));
  assert.equal(run(dir, 'export', '--out', 'x/skills.md').status, 1, 'an existing file is not replaced');
  const before = everything(dir); assert.match(plain(run(dir, 'export', '--out', 'y/new.md', '--dry-run'), 0), /y\/new\.md: \d+ KB\.\n\nNothing was changed\./); assert.deepEqual(everything(dir), before, 'a dry run writes nothing');
  for (const args of [['--out', 'x'], ['--out', '.', '--force']]) assert.match(plain(run(dir, 'export', ...args), 1), /is a folder\. Name a file in it/);
});

test('add, again, change, update, remove', () => {
  const dir = folder(); mkdirSync(join(dir, '.agents/skills/my-own'), { recursive: true }); writeFileSync(join(dir, '.agents/skills/my-own/SKILL.md'), 'mine');
  assert.match(run(dir, 'add', '--dry-run').stdout, /Nothing was changed/); assert.ok(!existsSync(join(dir, '.claude')));
  assert.equal(run(dir, 'add', '--category', 'offline').status, 0);
  for (const base of ['.agents/skills', '.claude/skills']) assert.ok(existsSync(join(dir, base, 'pwa-service-worker/assets/sw.js')), base);
  assert.match(run(dir, 'add', '--category', 'offline').stdout, /same\s+pwa-rescue/);
  const mine = join(dir, '.agents/skills/pwa-updates/SKILL.md'); appendFileSync(mine, 'my note');
  assert.match(run(dir, 'add').stdout, /kept\s+pwa-updates/); assert.match(readFileSync(mine, 'utf8'), /my note/);
  assert.match(run(dir, 'remove').stdout, /kept\s+pwa-updates/);
  assert.ok(existsSync(mine)); assert.ok(!existsSync(join(dir, '.agents/skills/pwa-rescue')));
  assert.equal(run(dir, 'remove', '--force').status, 0); assert.ok(!existsSync(mine));
  assert.ok(existsSync(join(dir, '.agents/skills/my-own/SKILL.md')), 'other skills stay');
});

// What belongs to a person stays. The tests compare every name, every byte and the record before and after.
const OURS = join(ROOT, 'skills/pwa-ios');
const SKILLS = '.claude/skills';
const RECORD = `${SKILLS}/.pwa-skills.json`;
const ONE = ['--agent', 'claude-code', '--skill', 'pwa-ios'];
const write = (dir, files) => { for (const [name, text] of Object.entries(files)) { const to = join(dir, name); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, text); } return dir; };
/** Not cpSync: on Windows, Node 22 copies to a wrong folder when the path has a letter such as ä. */
const copy = (from, to) => { if (!lstatSync(from).isDirectory()) { mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, readFileSync(from)); return; } mkdirSync(to, { recursive: true }); for (const name of readdirSync(from)) copy(join(from, name), join(to, name)); };
const copyWithLinks = (from, to) => { for (const name of readdirSync(from)) { const [a, b] = [join(from, name), join(to, name)]; const info = lstatSync(a); if (info.isSymbolicLink()) symlinkSync(readlinkSync(a), b, 'junction'); else if (info.isDirectory()) { mkdirSync(b, { recursive: true }); copyWithLinks(a, b); } else copy(a, b); } };
/** Every folder, file and link below a folder, links not followed. */
const everything = (dir, under = '') => Object.assign({}, ...readdirSync(join(dir, under)).sort().map((name) => {
  const inside = under ? `${under}/${name}` : name; const info = lstatSync(join(dir, inside));
  if (info.isSymbolicLink()) return { [inside]: `link ${readlinkSync(join(dir, inside))}` };
  return info.isDirectory() ? { [inside]: 'folder', ...everything(dir, inside) } : { [inside]: createHash('sha256').update(readFileSync(join(dir, inside))).digest('hex') };
}));
const record = (dir, base = SKILLS) => JSON.parse(readFileSync(join(dir, base, '.pwa-skills.json'), 'utf8'));
const linkTo = (target, path) => { mkdirSync(dirname(path), { recursive: true }); symlinkSync(target, path, 'junction'); };
const plain = (result, status) => { const text = result.stdout + result.stderr; assert.ok(!/\n\s+at |node:internal/.test(text), text); assert.equal(result.status, status, text); return text; };
const leftovers = (dir, base = SKILLS) => readdirSync(join(dir, base)).filter((name) => name.startsWith('.pwa-skills') && name !== '.pwa-skills.json');
/** This package as a later or earlier release, with a different text in pwa-ios. */
function release(version, dir = folder()) {
  for (const part of ['cli', 'src', 'skills', 'package.json']) copy(join(ROOT, part), join(dir, part));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ ...json('package.json'), version }));
  appendFileSync(join(dir, 'skills/pwa-ios/SKILL.md'), `\nFrom ${version}.\n`);
  return (cwd, ...args) => spawnSync(process.execPath, [join(dir, 'cli/pwa-skills.mjs'), ...args], { cwd, encoding: 'utf8', env: { ...process.env, HOME: cwd, USERPROFILE: cwd } });
}

let made; const later = () => { made ??= release('99.0.0'); return made; };

test('a folder that was there before and is the same stays yours', () => {
  const dir = folder(); copy(OURS, join(dir, SKILLS, 'pwa-ios'));
  const before = everything(dir);
  const added = plain(run(dir, 'add', ...ONE), 0);
  assert.match(added, /^ {2}same {5}pwa-ios: .*yours/m); assert.ok(!added.includes('kept as before'), 'nothing is out of date');
  assert.deepEqual(everything(dir), before, 'no record was written');
  plain(run(dir, 'add', '--agent', 'claude-code', '--skill', 'pwa-push'), 0); assert.deepEqual(Object.keys(record(dir).skills), ['pwa-push']);
  for (const more of [[], ['--force']]) plain(run(dir, 'remove', '--agent', 'claude-code', ...more), 0);
  assert.deepEqual(everything(dir), before, 'remove never touches it, also not with --force');
  assert.match(plain(run(dir, 'add', ...ONE, '--force'), 0), /pwa-ios: .*belongs to this command/);
  assert.deepEqual(Object.keys(record(dir).skills), ['pwa-ios'], 'with --force it is ours');
  plain(run(dir, 'remove', ...ONE), 0); assert.ok(!existsSync(join(dir, SKILLS, 'pwa-ios')));
});

test('a folder that was there before and is different stays, until --force', () => {
  const dir = write(folder(), { [`${SKILLS}/pwa-ios/SKILL.md`]: 'mine', [`${SKILLS}/pwa-ios/notes/a.md`]: 'my note' });
  const before = everything(dir);
  assert.match(plain(run(dir, 'add', ...ONE), 0), /kept +pwa-ios: it was not installed with this command[^]*1 skill was kept/);
  plain(run(dir, 'remove', ...ONE, '--force'), 0);
  assert.deepEqual(everything(dir), before);
  assert.match(plain(run(dir, 'add', ...ONE, '--force'), 0), /updated +pwa-ios: .*belongs to this command/);
  assert.ok(!existsSync(join(dir, SKILLS, 'pwa-ios/notes'))); assert.deepEqual(Object.keys(record(dir).skills), ['pwa-ios']);
});

test('your own file in one of our folders: the folder stays, in add and in remove', () => {
  const next = later();
  for (const change of [(at) => writeFileSync(join(at, '__proto__'), 'mine'), (at) => writeFileSync(join(at, 'constructor'), 'mine'), (at) => writeFileSync(join(at, 'mine.md'), 'mine'), (at) => mkdirSync(join(at, 'empty')), (at) => rmSync(join(at, 'SKILL.md')), (at) => writeFileSync(join(at, 'SKILL.md'), 'mine')]) {
    const dir = folder(); plain(run(dir, 'add', ...ONE), 0); change(join(dir, SKILLS, 'pwa-ios'));
    const before = everything(dir);
    assert.match(plain(next(dir, 'add', ...ONE), 0), /kept +pwa-ios: you changed it/); assert.match(plain(run(dir, 'remove', ...ONE), 0), /kept +pwa-ios: you changed it/);
    assert.deepEqual(everything(dir), before);
  }
});

test('a damaged, unreadable or newer record: nothing is touched, and it says so', () => {
  const start = folder(); plain(run(start, 'add', ...ONE), 0); const good = readFileSync(join(start, RECORD), 'utf8');
  appendFileSync(join(start, SKILLS, 'pwa-ios/SKILL.md'), 'an earlier release'); rmSync(join(start, RECORD));
  const newer = good.replace(/"version": "[^"]+"/, '"version": "98.0.0"');
  for (const text of ['{"version":"1.2', `<<<<<<< ours\n${good}=======\n${good}>>>>>>> theirs\n`, newer, null]) for (const args of [['add'], ['add', '--force'], ['remove'], ['remove', '--force'], ['add', '--dry-run']]) {
    const dir = folder(); copy(start, dir); if (text === null) mkdirSync(join(dir, RECORD)); else writeFileSync(join(dir, RECORD), text);
    const before = everything(dir);
    const said = plain(run(dir, ...args, '--agent', 'claude-code', '--skill', 'pwa-ios,pwa-push'), 1);
    assert.match(said, /cannot tell what is ours/); assert.match(said, text === newer ? /98\.0\.0/ : text ? /damaged/ : /cannot be read/); assert.ok(!said.includes('Done.'));
    assert.deepEqual(everything(dir), before, JSON.stringify([text, args]));
  }
  for (const text of ['', '[]', 'null', '{"skills":{}}', '{"version":"1.2.0","skills":[]}', '{"version":"1.2.0"}', '{"version":"1.2.0","skills":{"pwa-ios":"yes"}}', '{"version":"1.2.0","skills":{"pwa-ios":{"SKILL.md":1}}}', '{"version":"1.2.0","skills":{"../../pwa-ios":{"SKILL.md":"x"}}}', '{"version":"1.2.0","skills":{"__proto__":{"SKILL.md":"x"}}}']) {
    const { skills, problem } = parseState(text, '1.2.1'); assert.deepEqual(skills, {}, text); assert.match(problem, /damaged/, text);
  }
  for (const version of ['1.0.0', '1.2.0', '1.2.1']) assert.deepEqual(parseState(good.replace(/"version": "[^"]+"/, `"version": "${version}"`), '1.2.1').skills, JSON.parse(good).skills);
  // Editors on Windows write a byte order mark. The rest of the file is fine.
  const marked = folder(); plain(run(marked, 'add', '--agent', 'claude-code', '--skill', 'pwa-ios,pwa-push'), 0); const { 'pwa-ios': _, ...rest } = record(marked).skills; writeFileSync(join(marked, RECORD), `\uFEFF${JSON.stringify({ ...record(marked), skills: rest }, null, 2)}`);
  assert.ok(!plain(run(marked, 'outdated'), 0).includes('damaged')); assert.match(plain(run(marked, 'remove', '--agent', 'claude-code'), 0), /removed .*pwa-push/); assert.deepEqual(readdirSync(join(marked, SKILLS)), ['pwa-ios'], 'the skill that was taken out of the record stays');
  assert.match(parseState('\uFEFF{', '1.2.1').problem, /damaged/);
  const dir = folder(); run(dir, 'add', '--agent', 'claude-code,codex', '--skill', 'pwa-ios'); writeFileSync(join(dir, RECORD), '{');
  plain(run(dir, 'remove', '--agent', 'claude-code,codex'), 1); assert.ok(existsSync(join(dir, SKILLS, 'pwa-ios'))); assert.ok(!existsSync(join(dir, '.agents/skills/pwa-ios')), 'the other folder is still handled');
});

test('the record is a link: it is not followed', (t) => {
  const dir = write(folder(), { 'far/settings.json': '{"mine":true}' }); mkdirSync(join(dir, 'project', SKILLS), { recursive: true });
  try { symlinkSync(join(dir, 'far/settings.json'), join(dir, 'project', RECORD), 'file'); } catch { t.skip('this computer does not allow links to files'); return; }
  const before = everything(dir);
  assert.match(plain(run(join(dir, 'project'), 'add', ...ONE), 1), /cannot tell what is ours.*not a normal file/); assert.deepEqual(everything(dir), before);
});

test('the record names a folder that is gone', () => {
  const dir = folder(); plain(run(dir, 'add', ...ONE), 0); rmSync(join(dir, SKILLS, 'pwa-ios'), { recursive: true });
  assert.match(plain(run(dir, 'remove', ...ONE), 0), /gone +.*pwa-ios/); assert.ok(!existsSync(join(dir, RECORD)));
  plain(run(dir, 'add', ...ONE), 0); rmSync(join(dir, SKILLS, 'pwa-ios'), { recursive: true });
  assert.match(plain(run(dir, 'add', ...ONE), 0), /added +pwa-ios/); assert.ok(existsSync(join(dir, SKILLS, 'pwa-ios/SKILL.md')));
});

test('a skill that this version no longer has', () => {
  const dir = folder(); const old = release('0.9.0', write(folder(), { 'skills/pwa-gone/SKILL.md': readFileSync(join(OURS, 'SKILL.md'), 'utf8').replace('name: pwa-ios', 'name: pwa-gone') }));
  plain(old(dir, 'add', '--agent', 'claude-code', '--skill', 'pwa-gone,pwa-ios'), 0);
  assert.match(plain(run(dir, 'add', '--agent', 'claude-code'), 0), /pwa-gone: .*no longer/); assert.ok(record(dir).skills['pwa-gone'], 'still ours');
  plain(run(dir, 'remove', ...ONE), 0); assert.ok(existsSync(join(dir, SKILLS, 'pwa-gone/SKILL.md')), 'it was not named');
  const two = folder(); plain(run(two, 'add', ...ONE), 0); plain(old(two, 'add', '--agent', 'trae', '--skill', 'pwa-gone'), 0);
  for (const which of [[], ['--skill', 'pwa-gone']]) assert.match(plain(run(two, 'remove', ...which, '--dry-run'), 0), /removed +.*pwa-gone/, 'also when it is only in the second folder');
  appendFileSync(join(dir, SKILLS, 'pwa-gone/SKILL.md'), 'my note');
  assert.match(plain(run(dir, 'remove', '--agent', 'claude-code'), 0), /kept +pwa-gone: you changed it/);
  assert.deepEqual(readdirSync(join(dir, SKILLS)), ['.pwa-skills.json', 'pwa-gone']);
  assert.match(plain(run(dir, 'remove', '--agent', 'claude-code', '--skill', 'pwa-gone', '--force'), 0), /removed +.*pwa-gone/); assert.deepEqual(readdirSync(join(dir, SKILLS)), []);
});

test('a file where a folder is expected', () => {
  const dir = write(folder(), { [`${SKILLS}/pwa-ios`]: 'my file' }); const before = everything(dir);
  assert.match(plain(run(dir, 'add', ...ONE), 0), /kept +pwa-ios: .*file/); plain(run(dir, 'remove', ...ONE), 0); assert.deepEqual(everything(dir), before);
  plain(run(dir, 'add', ...ONE, '--force'), 0); assert.ok(existsSync(join(dir, SKILLS, 'pwa-ios/SKILL.md')));
  for (const file of ['.claude', '.claude/skills']) { const other = write(folder(), { [file]: 'my file' }); const was = everything(other); assert.match(plain(run(other, 'add', ...ONE), 1), /is a file/); assert.deepEqual(everything(other), was); }
});

test('a link in place of a skill: never followed', () => {
  const far = folder(); copy(OURS, join(far, 'pwa-ios')); writeFileSync(join(far, 'pwa-ios/mine.md'), 'mine'); const there = everything(far);
  const dir = folder(); linkTo(join(far, 'pwa-ios'), join(dir, SKILLS, 'pwa-ios')); const before = everything(dir);
  assert.match(plain(run(dir, 'add', ...ONE), 0), /kept +pwa-ios: it is a link/); plain(run(dir, 'remove', ...ONE, '--force'), 0); assert.deepEqual(everything(dir), before);
  plain(run(dir, 'add', ...ONE, '--force'), 0); assert.ok(lstatSync(join(dir, SKILLS, 'pwa-ios')).isDirectory()); assert.deepEqual(everything(far), there);
  // Our folder was moved away and a link put in its place.
  rmSync(join(dir, SKILLS, 'pwa-ios'), { recursive: true }); linkTo(join(far, 'pwa-ios'), join(dir, SKILLS, 'pwa-ios'));
  assert.match(plain(run(dir, 'remove', ...ONE), 0), /kept +pwa-ios: .*link/); assert.ok(existsSync(join(dir, SKILLS, 'pwa-ios')));
  plain(run(dir, 'remove', ...ONE, '--force'), 0); assert.ok(!existsSync(join(dir, SKILLS, 'pwa-ios'))); assert.deepEqual(everything(far), there);
  // A link inside our folder.
  plain(run(dir, 'add', ...ONE), 0); linkTo(join(far, 'pwa-ios'), join(dir, SKILLS, 'pwa-ios/more'));
  assert.match(plain(run(dir, 'remove', ...ONE), 0), /kept +pwa-ios: you changed it/); plain(run(dir, 'remove', ...ONE, '--force'), 0); assert.deepEqual(everything(far), there);
  // A link to nowhere.
  const gone = join(far, 'gone'); mkdirSync(gone); linkTo(gone, join(dir, SKILLS, 'pwa-ios')); rmSync(gone, { recursive: true });
  assert.match(plain(run(dir, 'add', ...ONE), 0), /kept +pwa-ios: it is a link/); assert.ok(!existsSync(gone));
});

test('a link in place of the folder for skills: inside the project it is one place, outside it says where it works', () => {
  const dir = folder(); mkdirSync(join(dir, '.agents/skills'), { recursive: true }); linkTo(join(dir, '.agents/skills'), join(dir, SKILLS));
  const said = plain(run(dir, 'add', '--agent', 'claude-code,codex,cursor', '--skill', 'pwa-ios'), 0);
  assert.equal(said.match(/pwa-ios/g).length, 1, said); assert.match(said, /Claude Code, Codex/); assert.ok(existsSync(join(dir, '.agents/skills/pwa-ios/SKILL.md')));
  assert.equal(plain(run(dir, 'remove', '--agent', 'claude-code,codex'), 0).match(/pwa-ios/g).length, 1); assert.deepEqual(readdirSync(join(dir, '.agents/skills')), []);
  for (const place of [SKILLS, '.claude']) {
    const far = write(folder(), { 'skills/own/SKILL.md': 'far away', 'own/SKILL.md': 'far away' }); const project = folder(); linkTo(far, join(project, place)); const before = everything(far);
    const does = (args, words) => { const said = plain(run(project, ...args, ...ONE), 0); assert.match(said, /^ {2}link +.* leads to .*, outside .*\. The skills are there\.$/m); assert.ok(said.includes(` leads to ${join(realpathSync.native(far), place === SKILLS ? '' : 'skills')}, outside ${seen(project)}. `), `the real place: ${said}`); assert.match(said, words); };
    does(['add', '--dry-run'], /added +pwa-ios/); does(['remove', '--force'], /nothing here that this command installed/); assert.deepEqual(everything(far), before);
    does(['add'], /added +pwa-ios/); assert.ok(existsSync(join(project, SKILLS, 'pwa-ios/SKILL.md')));
    does(['remove'], /removed +.*pwa-ios/); assert.ok(!existsSync(join(project, SKILLS, 'pwa-ios'))); for (const [path, mark] of Object.entries(before)) assert.deepEqual(everything(far)[path], mark, path);
  }
  const broken = folder(); const gone = folder(); linkTo(gone, join(broken, SKILLS)); rmSync(gone, { recursive: true });
  assert.match(plain(run(broken, 'add', ...ONE), 1), /link to a place that is not there/); assert.ok(!existsSync(gone));
});

test('a folder that many AI tools share: remove for one of them says that the others lose the skills too', () => {
  const dir = folder(); const ios = ['--skill', 'pwa-ios']; plain(run(dir, 'add', '--agent', 'codex,claude-code', ...ios), 0);
  for (const more of [['--dry-run'], []]) assert.match(plain(run(dir, 'remove', '--agent', 'cursor', ...more), 0), /removed +.*pwa-ios\n +shared +\d\d other AI tools use this folder too/);
  assert.ok(!existsSync(join(dir, '.agents/skills/pwa-ios')));
  assert.ok(!plain(run(dir, 'remove', '--agent', 'cursor'), 0).includes('shared'), 'nothing was removed');
  const kept = folder(); plain(run(kept, 'add', '--agent', 'codex', ...ios), 0); appendFileSync(join(kept, '.agents/skills/pwa-ios/SKILL.md'), 'mine'); const said = plain(run(kept, 'remove', '--agent', 'cursor'), 0); assert.match(said, /kept +pwa-ios/); assert.ok(!said.includes('shared'), 'you changed it, so it is still there for all');
  assert.ok(!plain(run(dir, 'remove', '--agent', 'claude-code'), 0).includes('shared'), 'a folder of one tool');
  plain(run(dir, 'add', ...ios), 0); assert.ok(!plain(run(dir, 'remove'), 0).includes('shared'), 'without --agent it is for all of them');
  plain(run(dir, 'add', '--agent', 'cline', '--global', ...ios), 0); assert.match(plain(run(dir, 'remove', '--agent', 'cline', '--global'), 0), /shared +\d+ other AI tools use this folder too, so what is removed here is gone for them as well\.$/m, 'the list shows only the folders in a project');
});

test('remove says it too when the folders of two AI tools are links to one place, and names the folder of every message', () => {
  for (const [to, link] of [['.agents/skills', SKILLS], ['.agents', '.claude']]) {
    const dir = folder(); mkdirSync(join(dir, '.agents/skills'), { recursive: true }); linkTo(join(dir, to), join(dir, link)); plain(run(dir, 'add', '--agent', 'codex', '--skill', 'pwa-ios'), 0);
    for (const more of [['--dry-run'], []]) assert.match(plain(run(dir, 'remove', '--agent', 'claude-code', ...more), 0), /removed +.*pwa-ios\n +shared +\d\d other AI tools use this folder too/, link);
    assert.deepEqual(readdirSync(join(dir, '.agents/skills')), []);
  }
  const dir = folder(); plain(run(dir, 'add', '--agent', 'claude-code,codex,trae', '--skill', 'pwa-ios'), 0); appendFileSync(join(dir, SKILLS, 'pwa-ios/SKILL.md'), 'mine'); writeFileSync(join(dir, '.trae/skills/.pwa-skills.json'), '{');
  const { stdout } = run(dir, 'remove'); const at = (base) => stdout.indexOf(`${join(seen(dir), base)}  (`); assert.ok(at(SKILLS) >= 0 && at(SKILLS) < stdout.indexOf('kept     pwa-ios'), stdout); assert.ok(at('.trae/skills') >= 0, `the one with the damaged record: ${stdout}`);
});

test('a dry run writes nothing and says what the real run does', () => {
  const next = later(); const lines = (text) => text.split('\n').filter((line) => /^ {2}\S/.test(line));
  const make = () => {
    const dir = write(folder(), { [`${SKILLS}/pwa-push/SKILL.md`]: 'mine' }); run(dir, 'add', '--agent', 'claude-code', '--skill', 'pwa-ios,pwa-updates,pwa-rescue,pwa-debug');
    writeFileSync(join(dir, SKILLS, 'pwa-updates/SKILL.md'), 'mine'); copy(join(ROOT, 'skills/pwa-test'), join(dir, SKILLS, 'pwa-test')); rmSync(join(dir, SKILLS, 'pwa-debug'), { recursive: true }); return dir;
  };
  const some = ['--skill', 'pwa-ios,pwa-push,pwa-updates,pwa-rescue,pwa-debug,pwa-test,pwa-start', '--agent'];
  for (const args of [['add', ...some, 'claude-code'], ['add', ...some, 'claude-code', '--force'], ['remove', '--agent', 'claude-code'], ['remove', '--agent', 'claude-code', '--force'], ['add', ...some, 'claude-code,codex,trae']]) {
    const dir = make(); const before = everything(dir);
    const said = plain(next(dir, ...args, '--dry-run'), 0); assert.match(said, /Nothing was changed\.$/m); assert.deepEqual(everything(dir), before, args.join(' '));
    assert.deepEqual(lines(plain(next(dir, ...args), 0)), lines(said), args.join(' ')); assert.notDeepEqual(everything(dir), before);
  }
  const empty = folder(); plain(run(empty, 'add', '--dry-run'), 0); plain(run(empty, 'remove', '--dry-run'), 0); assert.deepEqual(readdirSync(empty), []);
  assert.match(plain(run(empty, 'remove'), 0), /nothing here that this command installed/); assert.deepEqual(readdirSync(empty), []);
});

test('--force: what you changed is named before it is lost, in a dry run and in the real one', () => {
  const next = later(); const make = () => {
    const dir = write(folder(), { [`${SKILLS}/pwa-push/SKILL.md`]: 'mine', [`${SKILLS}/pwa-icons`]: 'a file' }); run(dir, 'add', '--agent', 'claude-code', '--skill', 'pwa-ios,pwa-updates,pwa-rescue'); const at = (name) => join(dir, SKILLS, name);
    appendFileSync(join(at('pwa-updates'), 'SKILL.md'), 'my line'); writeFileSync(join(at('pwa-rescue'), 'notes.md'), 'my note'); return dir;
  };
  const args = ['--agent', 'claude-code', '--skill', 'pwa-ios,pwa-push,pwa-icons,pwa-updates,pwa-rescue', '--force']; const line = (text, name) => text.split('\n').find((item) => new RegExp(`(^| |[\\\\/])${name}(:|$)`).test(item));
  for (const more of [['--dry-run'], []]) {
    const added = plain(next(make(), 'add', ...args, ...more), 0); const removed = plain(next(make(), 'remove', ...args, ...more), 0);
    assert.match(line(added, 'pwa-ios'), /^ {2}updated {2}pwa-ios$/, 'nobody changed it'); assert.match(line(removed, 'pwa-ios'), /pwa-ios$/);
    for (const name of ['pwa-updates', 'pwa-rescue']) { assert.match(line(added, name), /^ {2}updated {2}pwa-\w+: you changed it, and your changes are lost\.$/); assert.match(line(removed, name), /^ {2}removed {2}.*: you changed it, and your changes are lost\.$/); }
    assert.match(line(added, 'pwa-push'), /: it was not installed with this command\. If you changed it, your changes are lost\. It belongs to this command now, and remove deletes it\.$/); assert.match(line(added, 'pwa-icons'), /: there was a file with this name, and it is gone\. It belongs to this command now/);
  }
  const linked = folder(); plain(run(linked, 'add', ...ONE), 0); rmSync(join(linked, SKILLS, 'pwa-ios'), { recursive: true }); write(linked, { 'mine/SKILL.md': 'mine' }); linkTo(join(linked, 'mine'), join(linked, SKILLS, 'pwa-ios'));
  assert.match(plain(run(linked, 'remove', ...ONE, '--force'), 0), /removed .*pwa-ios: it was a link\. What it leads to stays\.$/m); assert.equal(readFileSync(join(linked, 'mine/SKILL.md'), 'utf8'), 'mine');
});

test('nothing to do: nothing is written', () => {
  const dir = folder(); plain(run(dir, 'add', ...ONE), 0); const before = everything(dir); const time = lstatSync(join(dir, RECORD)).mtimeMs;
  assert.match(plain(run(dir, 'add', ...ONE), 0), /same +pwa-ios$/m); assert.deepEqual(everything(dir), before); assert.equal(lstatSync(join(dir, RECORD)).mtimeMs, time);
});

test('no permission, or another program holds a file: all is as before, and the answer is plain', async (t) => {
  const next = later(); const dir = folder(); plain(run(dir, 'add', ...ONE), 0); const before = everything(dir); const skills = join(dir, SKILLS);
  const refused = (what) => { for (const args of [['add', ...ONE], ['add', '--agent', 'claude-code', '--skill', 'pwa-push'], ['remove', ...ONE]]) { if (what !== 'denied' && args.includes('pwa-push') || what === 'a shell in the folder' && args[0] === 'remove') continue; assert.match(plain(next(dir, ...args), 1), /failed .*no permission, or another program/, what); assert.deepEqual(everything(dir), before, what); } };
  const unreadable = () => { for (const args of [['add'], ['add', '--force'], ['remove', '--force']]) assert.match(plain(next(dir, ...args, ...ONE), 1), /cannot tell what is ours.*cannot be read \(no permission, or another program is using it\)\. Nothing was changed in this folder\. Close the program that uses it, or give yourself the right to read it, and run this again\.$/m); const said = plain(next(dir, 'outdated'), 1); assert.match(said, /Close the program that uses it/); assert.ok(!said.includes('another name'), said); };
  if (process.platform === 'win32') {
    const holding = async (what, ...command) => { const other = spawn(...command); await new Promise((ok, no) => { other.stdout.once('data', ok); other.once('exit', no); }); try { refused(what); } finally { other.kill(); await new Promise((ok) => { other.once('exit', ok); }); } };
    await holding('a shell in the folder', process.execPath, ['-e', 'console.log(1); setInterval(() => {}, 1000)'], { cwd: join(skills, 'pwa-ios') });
    await holding('a file that nobody else may delete', 'powershell', ['-NoProfile', '-Command', '$f = [IO.File]::Open($env:HELD, "Open", "Read", "Read"); "ready"; Start-Sleep 60'], { env: { ...process.env, HELD: join(skills, 'pwa-ios/SKILL.md') } });
    const reader = spawn('powershell', ['-NoProfile', '-Command', '$f = [IO.File]::Open($env:HELD, "Open", "Read", "None"); "ready"; Start-Sleep 60'], { env: { ...process.env, HELD: join(dir, RECORD) } }); await new Promise((ok, no) => { reader.stdout.once('data', ok); reader.once('exit', no); });
    try { unreadable(); } finally { reader.kill(); await new Promise((ok) => { reader.once('exit', ok); }); } assert.deepEqual(everything(dir), before);
    const rights = (path, ...args) => assert.equal(spawnSync('icacls', [path, ...args]).status, 0);
    rights(skills, '/deny', '*S-1-1-0:(WD,AD,DC)'); try { refused('denied'); } finally { rights(skills, '/remove:d', '*S-1-1-0'); }
    const empty = folder(); rights(empty, '/deny', '*S-1-1-0:(WD,AD,DC)');
    try { assert.match(plain(run(empty, 'add', ...ONE), 1), /no permission/); assert.deepEqual(readdirSync(empty), []); } finally { rights(empty, '/remove:d', '*S-1-1-0'); }
  } else if (process.getuid() === 0) t.diagnostic('NOT TESTED: this user may write everywhere, so a folder without permission cannot be made');
  else {
    chmodSync(skills, 0o555); try { refused('denied'); } finally { chmodSync(skills, 0o755); }
    chmodSync(join(dir, RECORD), 0); try { unreadable(); } finally { chmodSync(join(dir, RECORD), 0o644); } assert.deepEqual(everything(dir), before);
  }
  plain(next(dir, 'add', ...ONE), 0); assert.match(readFileSync(join(skills, 'pwa-ios/SKILL.md'), 'utf8'), /From 99\.0\.0/); assert.deepEqual(leftovers(dir), []);
});

test('an AI tool that watches the folders, or a file that is open to read, does not stop an update', () => {
  const next = later(); const dir = folder(); const at = join(dir, SKILLS, 'pwa-push'); const push = ['--agent', 'claude-code', '--skill', 'pwa-push'];
  plain(run(dir, 'add', ...push), 0); appendFileSync(join(at, 'SKILL.md'), 'mine');
  // Node 20 on Windows deletes an open file only when it is closed. Then the update is complete, and the next run deletes the rest.
  const probe = write(folder(), { a: '' }); const opened = openSync(join(probe, 'a'), 'r'); unlinkSync(join(probe, 'a')); const late = readdirSync(probe).length > 0; closeSync(opened);
  const watching = [at, join(at, 'assets'), join(at, 'scripts')].map((path) => watch(path, () => {}).on('error', () => {})); const open = openSync(join(at, 'SKILL.md'), 'r');
  try { const said = plain(next(dir, 'add', ...push, '--force'), late ? 1 : 0); assert.match(said, /updated +pwa-push/); if (late) assert.match(said, /old copy in .* could not be deleted.*next run tries it again/); } finally { closeSync(open); watching.forEach((one) => one.close()); }
  assert.deepEqual(everything(at), everything(join(ROOT, 'skills/pwa-push'))); if (late) plain(next(dir, 'add', ...push), 0); assert.deepEqual(leftovers(dir), []);
});

test('spaces and other letters in the path, and files that are read-only', () => {
  const next = release('99.0.0', join(folder(), 'neue Fassung ä 日本 हिन्दी')); const dir = join(folder(), 'mein Projekt ä 日本 हिन्दी'); mkdirSync(dir);
  const lock = () => { for (const [path, what] of Object.entries(everything(join(dir, SKILLS, 'pwa-ios')))) if (what !== 'folder') chmodSync(join(dir, SKILLS, 'pwa-ios', path), 0o444); };
  plain(run(dir, 'add', ...ONE), 0); lock();
  assert.match(plain(next(dir, 'add', ...ONE), 0), /updated +pwa-ios/); assert.match(readFileSync(join(dir, SKILLS, 'pwa-ios/SKILL.md'), 'utf8'), /From 99\.0\.0/); lock();
  assert.match(plain(next(dir, 'remove', ...ONE), 0), /removed +/); assert.deepEqual(readdirSync(join(dir, SKILLS)), []);
});

test('all projects: only the home folder that was given', () => {
  const home = folder(); const work = folder(); const at = (...args) => spawnSync(process.execPath, [join(ROOT, 'cli/pwa-skills.mjs'), ...args, '--global'], { cwd: work, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home } });
  // Many people keep their settings in a folder of their own, or on another disk, and link to it.
  const elsewhere = folder(); mkdirSync(join(elsewhere, 'claude')); linkTo(join(elsewhere, 'claude'), join(home, '.claude')); const ios = ['--agent', 'claude-code', '--skill', 'pwa-ios'];
  assert.match(plain(at('add', ...ios), 0), /link +.* outside .*\n +added +pwa-ios/); assert.ok(existsSync(join(elsewhere, 'claude/skills/pwa-ios/SKILL.md'))); plain(at('remove', ...ios), 0); assert.ok(!existsSync(join(elsewhere, 'claude/skills/pwa-ios'))); unlinkSync(join(home, '.claude'));
  copy(OURS, join(home, SKILLS, 'pwa-ios')); const before = everything(home);
  plain(at('add', '--dry-run', '--agent', 'claude-code'), 0); assert.deepEqual(everything(home), before);
  const normal = plain(at('add', '--agent', 'claude-code', '--skill', 'pwa-ios,pwa-push'), 0); assert.deepEqual(Object.keys(record(home).skills), ['pwa-push']); assert.ok(!/^ {2}link/m.test(normal), `nothing leads out of the home folder: ${normal}`);
  const project = folder(); assert.ok(!/^ {2}link/m.test(plain(run(project, 'add', ...ONE), 0)), 'nothing leads out of the project');
  plain(at('remove', '--agent', 'claude-code'), 0); assert.deepEqual(everything(home), before); assert.deepEqual(readdirSync(work), []);
});

test('an install from version 1.2.0: the record is understood, update and remove work', (t) => {
  // Written by 1.2.0. The way a file is recorded must never change, or every older install would count as changed.
  const files = { [`${SKILLS}/pwa-ios/SKILL.md`]: 'one\r\ntwo ä\n', [`${SKILLS}/pwa-ios/references/a.md`]: 'three' };
  const dir = write(folder(), { ...files, [RECORD]: JSON.stringify({ version: '1.2.0', source: 'https://github.com/pwalive/pwa-skills', skills: { 'pwa-ios': { 'SKILL.md': '342297693e2c6320', 'references/a.md': '8b5b9db0c13db242' } } }) });
  assert.match(plain(run(dir, 'add', ...ONE), 0), /updated +pwa-ios$/m); plain(run(dir, 'remove', ...ONE), 0); assert.deepEqual(readdirSync(join(dir, SKILLS)), []);
  // The real one, when this is a full copy of the repository.
  const old = folder(); const got = spawnSync('git', [`--work-tree=${old}`, 'checkout', 'a765c12', '--', 'cli', 'src', 'skills', 'package.json'], { cwd: ROOT, env: { ...process.env, GIT_INDEX_FILE: join(folder(), 'index') } });
  if (got.status !== 0) { t.diagnostic('NOT TESTED with the real 1.2.0: this copy has no history'); return; }
  const real = folder(); const first = (...args) => spawnSync(process.execPath, [join(old, 'cli/pwa-skills.mjs'), ...args], { cwd: real, encoding: 'utf8', env: { ...process.env, HOME: real, USERPROFILE: real } });
  plain(first('add', '--agent', 'claude-code,codex'), 0); assert.equal(record(real).version, '1.2.0'); const all = Object.keys(record(real).skills); assert.equal(all.length, 34);
  writeFileSync(join(real, SKILLS, 'pwa-push/SKILL.md'), 'mine');
  const next = later(); const said = plain(next(real, 'add', '--agent', 'claude-code,codex'), 0);
  assert.equal(said.match(/updated +pwa-ios$/gm).length, 2); assert.match(said, /kept +pwa-push: you changed it/); assert.equal(record(real).version, '99.0.0'); assert.equal(readFileSync(join(real, SKILLS, 'pwa-push/SKILL.md'), 'utf8'), 'mine');
  plain(next(real, 'remove', '--agent', 'claude-code,codex'), 0); assert.deepEqual(readdirSync(join(real, SKILLS)), ['.pwa-skills.json', 'pwa-push']); assert.deepEqual(readdirSync(join(real, '.agents/skills')), []);
});

// The same with the module: a run is stopped at every step, by an error and by a real kill.
const V = '1.2.1';
/** Set PWA_SKILLS_TEST_EVERYTHING=1 before a release: every case at every step, and the next run stopped as well. It takes minutes. */
const EVERYTHING = Boolean(process.env.PWA_SKILLS_TEST_EVERYTHING);
const someCases = () => Object.entries(CASES).filter(([title]) => EVERYTHING || ['update', 'replace what the person changed', 'remove'].includes(title));
/** Copying three files is the same step three times: the first and the last are enough. */
const someSteps = (steps) => steps.map((step, stop) => [step, stop]).filter(([step, stop]) => EVERYTHING || steps.indexOf(step) === stop || steps.lastIndexOf(step) === stop);
const quiet = (options) => { const said = []; const say = (text) => said.push(text); return { version: V, say, fail: say, said, ...options }; };
const OLD_FILES = { 'SKILL.md': 'one', 'assets/a.js': 'the same in both', 'references/old/b.md': 'only in the old one' };
const NEW_FILES = { 'SKILL.md': 'two\n', 'assets/a.js': 'the same in both', 'scripts/new.mjs': 'only in the new one' };
const parts = folder(); write(parts, Object.fromEntries([['old', OLD_FILES], ['new', NEW_FILES], ['far', { 'mine.md': 'far away' }]].flatMap(([name, files]) => Object.entries(files).map(([path, text]) => [`${name}/pwa-x/${path}`, text]))));
const skill = (which, name = 'pwa-x') => ({ name, folder: join(parts, which, 'pwa-x') });
/** A disk that cannot move folders, as with some containers, and on Windows while a program watches a folder. */
const noFolders = (from, to) => { if (lstatSync(from).isDirectory()) throw Object.assign(new Error('no'), { code: 'EXDEV' }); renameSync(from, to); };
const CASES = {
  'first install': [() => {}, 'add'],
  update: [(dir) => addSkills(dir, [skill('old')], quiet()), 'add'],
  'replace what the person changed': [(dir) => { addSkills(dir, [skill('old')], quiet()); write(dir, { 'pwa-x/mine.md': 'mine', 'pwa-x/SKILL.md': 'mine too' }); mkdirSync(join(dir, 'pwa-x/empty/in'), { recursive: true }); writeFileSync(join(dir, 'pwa-x/constructor'), 'an odd name'); }, 'add', true],
  'put back what the person changed': [(dir) => { addSkills(dir, [skill('new')], quiet()); writeFileSync(join(dir, 'pwa-x/SKILL.md'), 'mine'); }, 'add', true],
  'replace a folder that was there': [(dir) => write(dir, { 'pwa-x/mine.md': 'mine', 'pwa-x/assets/a.js': 'the same in both' }), 'add', true],
  'replace a link': [(dir) => linkTo(join(parts, 'far/pwa-x'), join(dir, 'pwa-x')), 'add', true],
  remove: [(dir) => addSkills(dir, [skill('old')], quiet()), 'remove'],
  'remove what the person changed': [(dir) => { addSkills(dir, [skill('old')], quiet()); write(dir, { 'pwa-x/mine.md': 'mine' }); }, 'remove', true],
};
const work = (dir, what, options) => (what === 'add' ? addSkills(dir, [skill('new')], options) : removeSkills(dir, new Set(['pwa-x']), options));
const ready = new Map();
const twin = (dir) => { const to = folder(); copyWithLinks(dir, to); return to; };
const prepare = (make) => { if (!ready.has(make)) { const dir = write(folder(), { 'my-own/SKILL.md': 'mine' }); addSkills(dir, [skill('new', 'pwa-other')], quiet()); make(dir); ready.set(make, dir); } return twin(ready.get(make)); };
const prepareOnce = (make) => { prepare(make); return everything(ready.get(make)); };
const visible = (all) => Object.fromEntries(Object.entries(all).filter(([path]) => !path.startsWith('.pwa-skills-work') && !path.startsWith('.pwa-skills.lock')));
const heal = (dir, options) => { const how = quiet(options); return { ...addSkills(dir, [], how), said: how.said.join('\n') }; };
const oneOf = (value, all, message) => { for (const one of all) try { assert.deepEqual(value, one); return; } catch { /* the next one */ } assert.deepEqual(value, all[0], message); };
/** Runs it once to see the result, and every step on the way. */
const rehearse = ([make, what, force], rename) => { const dir = prepare(make); const before = everything(dir); const steps = []; const result = work(dir, what, quiet({ force, rename, at: (step) => steps.push(step) })); assert.equal(result.failed, 0); return { before, after: everything(dir), steps }; };

for (const [name, rename] of [['', undefined], [', on a disk that cannot move folders', noFolders]]) test(`an error at any step: the old files and the old record are back${name}`, () => {
  for (const [title, example] of someCases()) {
    const [make, what, force] = example; const { before, after, steps } = rehearse(example, rename);
    assert.deepEqual(Object.keys(after).filter((path) => path.startsWith('.pwa-skills-') || path.endsWith('.lock')), []); assert.notDeepEqual(after, before);
    const written = steps.lastIndexOf('record is ready') < 0 ? steps.lastIndexOf('record') : steps.lastIndexOf('record is ready');
    for (const forGood of EVERYTHING || !rename ? [false, true] : [false]) for (const [step, stop] of someSteps(steps)) {
      const where = `${title}, step ${stop} "${step}"${forGood ? ' and all later ones' : ''}`; const dir = prepare(make); let count = -1;
      const how = quiet({ force, rename, at: () => { count += 1; if (forGood ? count >= stop : count === stop) throw Object.assign(new Error('x'), { code: 'ENOSPC' }); } });
      const result = work(dir, what, how); const said = how.said.join('\n');
      assert.equal(result.failed, 1, `${where}\n${said}`); assert.match(said, /failed .*the disk is full/, where);
      if (!forGood) assert.deepEqual(stop <= written ? everything(dir) : visible(everything(dir)), stop <= written ? before : after, where);
      heal(dir); oneOf(everything(dir), stop <= written ? [before, after] : [after], where);
    }
  }
});

test('a bad copy, or a change by the person in the last moment: nothing is replaced', () => {
  const [make] = CASES.update;
  for (const [step, change, reason] of [
    ['check', (dir) => writeFileSync(join(dir, '.pwa-skills-work/pwa-x/new/SKILL.md'), 'two\r\n'), /not the same as the original/],      // one byte more, also when it is only a line end
    ['check', (dir) => rmSync(join(dir, '.pwa-skills-work/pwa-x/new/scripts/new.mjs')), /not the same as the original/],
    ['aside', (dir) => writeFileSync(join(dir, 'pwa-x/SKILL.md'), 'mine'), /changed a moment ago/],
    ['place', (dir) => write(dir, { 'pwa-x/SKILL.md': 'mine' }), /something else is in its place/],
  ]) {
    const dir = prepare(make); let expected; const how = quiet({ at: (now) => { if (now === step) { change(dir); expected = visible(everything(dir)); } } });
    assert.equal(addSkills(dir, [skill('new')], how).failed, 1); assert.match(how.said.join(), reason); assert.deepEqual(visible(everything(dir)), expected);
    if (step === 'check') assert.deepEqual(everything(dir), prepareOnce(make)); else assert.equal(readFileSync(join(dir, 'pwa-x/SKILL.md'), 'utf8'), 'mine');
    assert.equal(heal(dir).failed, 0); assert.equal(everything(dir)['.pwa-skills.json'], prepareOnce(make)['.pwa-skills.json']);
  }
});

test('an error, and a file of the person came in the last moment: it is not deleted and not written over', () => {
  const full = () => { throw Object.assign(new Error('x'), { code: 'ENOSPC' }); }; const text = (dir, path) => readFileSync(join(dir, path), 'utf8'); const aside = '.pwa-skills-work/pwa-x/old/SKILL.md';
  const late = () => { const dir = prepare(CASES.update[0]); return [dir, quiet({ at: (step) => { if (step === 'record') { write(dir, { 'pwa-x/mine.md': 'mine' }); full(); } } })]; };
  // Our new files are in place, the record is not. The person adds a file, and the disk is full.
  let [dir, how] = late(); assert.equal(addSkills(dir, [skill('new')], how).failed, 1); assert.match(how.said.join(), /could not put everything back/); assert.equal(text(dir, 'pwa-x/mine.md'), 'mine'); assert.equal(text(dir, aside), 'one');
  assert.equal(heal(dir).failed, 0); assert.equal(text(dir, 'pwa-x/mine.md'), 'mine'); assert.equal(heal(dir).said, '');
  // The same with remove: the old files are not mixed into the new folder of the person.
  [dir, how] = late(); assert.equal(removeSkills(dir, new Set(['pwa-x']), how).failed, 1); assert.deepEqual(readdirSync(join(dir, 'pwa-x')), ['mine.md']); assert.equal(text(dir, aside), 'one');
  assert.equal(heal(dir).failed, 0); assert.deepEqual(readdirSync(join(dir, 'pwa-x')), ['mine.md']);
  // File by file: the person's file is in the way of one that is not moved yet.
  dir = prepare(CASES.update[0]); let placing = false; how = quiet({ rename: noFolders, at: (step) => { if (step === 'place') placing = true; else if (placing && step === 'one file') { placing = false; write(dir, { 'pwa-x/scripts/new.mjs': 'mine' }); } } });
  assert.equal(addSkills(dir, [skill('new')], how).failed, 1); assert.match(how.said.join(), /something else is in its place/); assert.equal(text(dir, 'pwa-x/scripts/new.mjs'), 'mine'); assert.equal(text(dir, aside), 'one');
});

test('folders that were made for nothing are gone, and a file that is held for a moment is no problem', () => {
  const dir = folder(); const how = quiet({ at: (step) => { if (step === 'copy') throw Object.assign(new Error('x'), { code: 'ENOSPC' }); } });
  assert.equal(addSkills(join(dir, 'a/b/skills'), [skill('new')], how).failed, 1); assert.deepEqual(readdirSync(dir), []);
  if (process.platform !== 'win32') return;
  const busy = prepare(CASES.update[0]); const steps = []; let times = 0; const rename = (...paths) => { if ((times += 1) < 3) throw Object.assign(new Error('x'), { code: 'EBUSY' }); renameSync(...paths); };
  assert.equal(addSkills(busy, [skill('new')], quiet({ rename, at: (step) => steps.push(step) })).failed, 0); assert.ok(times > 3 && !steps.includes('one file'), 'it waited, and moved the folder');
});

/** This package as an earlier release: every skill has an older version line, and pwa-ios another text. */
let first; const earlier = () => {
  if (first) return first;
  const dir = folder(); const at = release('1.0.5', dir);
  for (const name of readdirSync(join(dir, 'skills'))) { const file = join(dir, 'skills', name, 'SKILL.md'); writeFileSync(file, readFileSync(file, 'utf8').replace(/^( +version: )"[^"]+"/m, '$1"1.0.5"')); }
  first = at; return first;
};
const installedIn = (dir, base) => (existsSync(join(dir, base)) ? readdirSync(join(dir, base)).filter((name) => !name.startsWith('.')) : []);
const commandsIn = (text) => [...text.matchAll(/npx github:pwalive\/pwa-skills (\S.*)$/gm)].map(([, args]) => args.split(' '));

test('outdated: the command that it prints updates exactly what is installed in that folder, and nothing else', () => {
  const some = ['--skill', 'pwa-ios,pwa-push'];
  for (const [install, bases, printed] of [
    [['--agent', 'claude-code', '--category', 'offline'], [SKILLS], ['add --agent claude-code --skill pwa-offline-data,pwa-rescue,pwa-service-worker,pwa-updates']],
    [['--agent', 'cursor,claude-code,trae-cn', ...some], ['.agents/skills', SKILLS, '.trae/skills'], ['add --agent universal --skill pwa-ios,pwa-push', 'add --agent claude-code --skill pwa-ios,pwa-push', 'add --agent trae --skill pwa-ios,pwa-push']],
    [['--agent', 'astrbot,eve', ...some], ['agent/skills', 'data/skills'], ['add --agent eve --skill pwa-ios,pwa-push', 'add --agent astrbot --skill pwa-ios,pwa-push']],
    [['--agent', 'claude-code'], [SKILLS], ['add --agent claude-code']],
    [['--global', '--agent', 'codex,universal,antigravity', ...some], ['.agents/skills', '.config/agents/skills', '.gemini/config/skills'], ['add --global --agent codex --skill pwa-ios,pwa-push', 'add --global --agent universal --skill pwa-ios,pwa-push', 'add --global --agent antigravity --skill pwa-ios,pwa-push']],
  ]) {
    const dir = folder(); plain(earlier()(dir, 'add', ...install), 0); const was = bases.map((base) => installedIn(dir, base)); const tops = readdirSync(dir); const all = install.includes('--global') ? ['--global'] : [];
    const said = plain(run(dir, 'outdated', ...all), 1); const commands = commandsIn(said); assert.deepEqual(commands.map((args) => args.join(' ')), printed, said);
    assert.deepEqual(JSON.parse(run(dir, 'outdated', '--json', ...all).stdout).skills.map(({ command }) => command), printed.map((line) => `npx github:pwalive/pwa-skills ${line}`));
    for (const args of commands) { const done = plain(run(dir, ...args), 0); assert.ok(!/^ {2}(added|kept|failed)/m.test(done), done); }
    assert.deepEqual(bases.map((base) => installedIn(dir, base)), was, install.join(' ')); assert.deepEqual(readdirSync(dir), tops, 'no new folder');
    assert.match(plain(run(dir, 'outdated', ...all), 0), /^OK /m);
  }
  // Two versions in one folder: one command for both.
  const dir = folder(); plain(earlier()(dir, 'add', ...ONE), 0); const other = join(dir, SKILLS, 'pwa-push'); write(dir, { [`${SKILLS}/pwa-push/SKILL.md`]: 'version\n  version: "1.0.1"\n' });
  const print = createHash('sha256').update(readFileSync(join(other, 'SKILL.md'))).digest('hex').slice(0, 16); const state = record(dir); state.skills['pwa-push'] = { 'SKILL.md': print }; writeFileSync(join(dir, RECORD), JSON.stringify(state));
  const said = plain(run(dir, 'outdated'), 1); assert.match(said, /1 skill from 1\.0\.5/); assert.match(said, /1 skill from 1\.0\.1/); assert.deepEqual(commandsIn(said).map((args) => args.join(' ')), ['add --agent claude-code --skill pwa-ios,pwa-push']);
});

const linkedOurs = () => { const dir = folder(); plain(earlier()(dir, 'add', ...ONE), 0); return dir; };
test('outdated: what another installer or a person put there gets no command of ours, and "add" alone keeps its meaning', () => {
  const dir = folder(); plain(earlier()(dir, 'add', '--agent', 'claude-code', '--skill', 'pwa-ios,pwa-push'), 0); const state = record(dir); delete state.skills['pwa-push']; writeFileSync(join(dir, RECORD), JSON.stringify(state));
  const said = plain(run(dir, 'outdated'), 1); assert.match(said, /Update with: npx github:pwalive\/pwa-skills add --agent claude-code --skill pwa-ios\n/); for (const [more, line] of [[[], 'npx skills update'], [['--global'], 'npx skills update --global']]) assert.ok(plain(run(dir, 'outdated', ...more), 1).includes(`\n      Added with npx skills? Update with: ${line}\n      Copied by hand? Copy the new folders from: https://github.com/pwalive/pwa-skills/tree/v${json('package.json').version}/skills\n`)); assert.ok(!plain(run(linkedOurs(), 'outdated'), 1).includes('by hand'));
  // A skill that is a link to the shared folder, as npx skills makes them, counts once, in the real folder.
  const linked = folder(); plain(earlier()(linked, 'add', '--agent', 'codex', '--skill', 'pwa-ios'), 0); linkTo(join(linked, '.agents/skills/pwa-ios'), join(linked, SKILLS, 'pwa-ios')); linkTo(join(linked, '.agents/skills'), join(linked, '.trae/skills'));
  assert.deepEqual(commandsIn(plain(run(linked, 'outdated'), 1)).map((args) => args.join(' ')), ['add --agent universal --skill pwa-ios']);
  const empty = folder(); plain(run(empty, 'add'), 0); for (const base of [SKILLS, '.agents/skills']) assert.equal(installedIn(empty, base).length, total, base);
});

test('outdated: a skill that you changed is named, with the address of the new text, and it stays old until you take that over', () => {
  const dir = folder(); plain(earlier()(dir, 'add', '--agent', 'claude-code', '--skill', 'pwa-ios,pwa-push,pwa-updates'), 0); const mine = join(dir, SKILLS, 'pwa-ios/SKILL.md'); appendFileSync(mine, 'my note'); const text = readFileSync(mine, 'utf8');
  let said = plain(run(dir, 'outdated'), 1); assert.match(said, /OLD .*1 skill from 1\.0\.5\n {6}You changed it, so add keeps your text\./); assert.ok(said.includes(`      https://github.com/pwalive/pwa-skills/tree/v${json('package.json').version}/skills/pwa-ios\n`), said);
  const [command, ...more] = commandsIn(said); assert.deepEqual(more, []); assert.equal(command.join(' '), 'add --agent claude-code --skill pwa-updates,pwa-push', 'only what add can update'); plain(run(dir, ...command), 0);
  said = plain(run(dir, 'outdated'), 1); assert.match(said, /OK .*2 skills/); assert.match(said, /You changed it/); assert.deepEqual(commandsIn(said), [], 'no command is promised'); assert.equal(readFileSync(mine, 'utf8'), text);
  const [group] = JSON.parse(run(dir, 'outdated', '--json').stdout).skills.filter(({ old }) => old); assert.deepEqual([group.changed, group.names, group.command, group.skills], [true, ['pwa-ios'], null, 1]);
  writeFileSync(mine, `${readFileSync(join(OURS, 'SKILL.md'), 'utf8')}\nmy note`); assert.match(plain(run(dir, 'outdated'), 0), /OK .*3 skills/, 'taken over by hand');
});

test('outdated: a damaged record and a stopped run are said, and the printed commands put them right', () => {
  const dir = folder(); plain(earlier()(dir, 'add', '--agent', 'claude-code', '--skill', 'pwa-ios,pwa-push'), 0); appendFileSync(join(dir, SKILLS, 'pwa-push/SKILL.md'), 'mine'); const good = readFileSync(join(dir, RECORD), 'utf8');
  for (const text of ['{', '[]', good.slice(0, 80)]) { writeFileSync(join(dir, RECORD), text); const said = plain(run(dir, 'outdated'), 1); assert.match(said, /NOTE +\.claude\/skills +\.pwa-skills\.json is damaged/); assert.ok(!said.includes('Update with'), said); assert.match(plain(run(dir, 'add', ...ONE), 1), /damaged/); }
  const [command] = commandsIn(plain(run(dir, 'outdated'), 1)); renameSync(join(dir, RECORD), join(dir, SKILLS, 'old.json'));
  const before = everything(dir); assert.equal(plain(run(dir, ...command), 0).match(/^ {2}kept/gm).length, 2, 'the command alone replaces nothing'); assert.deepEqual(everything(dir), before);
  plain(run(dir, ...command, '--force'), 0); assert.deepEqual(Object.keys(record(dir).skills), ['pwa-ios', 'pwa-push']); assert.match(plain(run(dir, 'outdated'), 0), /OK .*2 skills/);
  writeFileSync(join(dir, RECORD), readFileSync(join(dir, RECORD), 'utf8').replace(/"version": "[^"]+"/, '"version": "98.0.0"')); assert.match(plain(run(dir, 'outdated'), 0), /NOTE .*written by PWA Skills 98\.0\.0/);
  writeFileSync(join(dir, RECORD), '{'); assert.match(plain(run(dir, 'outdated'), 0), /NOTE .*damaged/, 'nothing is old, so the exit code stays 0');
  const bare = write(folder(), { [RECORD]: '{' }); const about = plain(run(bare, 'outdated'), 0); assert.match(about, /NOTE .*damaged.*To go on, give that file another name/); assert.deepEqual(commandsIn(about), [], 'without --skill it would install all of them');

  // Stopped while pwa-ios was on its way: the old folder is aside, the new one is not in place.
  const shipped = (at) => Object.fromEntries(Object.entries(everything(at)).filter(([, mark]) => mark !== 'folder').map(([path]) => [path, createHash('sha256').update(readFileSync(join(at, path), 'utf8').replace(/\r\n/g, '\n')).digest('hex').slice(0, 16)]));
  const stop = (what) => {
    const at = folder(); plain(earlier()(at, 'add', '--agent', 'claude-code', '--skill', 'pwa-ios,pwa-push'), 0); const place = join(at, SKILLS, '.pwa-skills-work/pwa-ios');
    const job = { step: 'move', fresh: what === 'add' ? shipped(OURS) : null, old: record(at).skills['pwa-ios'] }; copy(join(at, SKILLS, 'pwa-ios'), join(place, 'old')); rmSync(join(at, SKILLS, 'pwa-ios'), { recursive: true }); if (what === 'add') copy(OURS, join(place, 'new'));
    write(place, { 'job.json': JSON.stringify(job) }); return at;
  };
  for (const what of ['add', 'remove']) {
    const at = stop(what); const was = everything(at); const said = plain(run(at, 'outdated'), 1); assert.deepEqual(everything(at), was, 'it only looks');
    assert.match(said, /NOTE +\.claude\/skills +An earlier run was stopped half way: pwa-ios\./); const commands = commandsIn(said); assert.equal(commands.length, 2, said); assert.equal(commands[1].join(' '), `${what} --agent claude-code --skill pwa-ios`);
    for (const args of commands) plain(run(at, ...args), 0); assert.ok(!plain(run(at, 'outdated'), 0).includes('NOTE')); assert.deepEqual(installedIn(at, SKILLS), what === 'add' ? ['pwa-ios', 'pwa-push'] : ['pwa-push']);
  }
  const all = stop('add'); for (const args of commandsIn(plain(run(all, 'outdated'), 1)).slice(0, 1)) plain(run(all, ...args), 0); assert.match(plain(run(all, 'outdated'), 1), /OLD .*1 skill/, 'the old one is back, and still old');
  // Stopped while the files moved one by one: a half folder is not "changed by you". A stopped remove: no command that updates the same skill.
  for (const what of ['add', 'remove']) for (const works of [false, true]) {
    const at = stop(what); const file = join(at, SKILLS, '.pwa-skills-work/pwa-ios/old/SKILL.md'); const job = join(at, SKILLS, '.pwa-skills-work/pwa-ios/job.json'); const half = JSON.parse(readFileSync(job, 'utf8'));
    write(at, { [`${SKILLS}/pwa-ios/SKILL.md`]: readFileSync(file), [`${SKILLS}/.pwa-skills-work/pwa-ios/old/extra.md`]: 'more' }); rmSync(file); half.old['extra.md'] = createHash('sha256').update('more').digest('hex').slice(0, 16); writeFileSync(job, JSON.stringify(half));
    const state = record(at); state.skills['pwa-ios'] = half.old; writeFileSync(join(at, RECORD), JSON.stringify(state)); if (works) lock(join(at, SKILLS), own());
    const said = plain(run(at, 'outdated'), 1); assert.ok(!said.includes('You changed'), said); const about = commandsIn(said).map((args) => args.join(' ')).filter((line) => line.includes('pwa-ios')); assert.deepEqual(about, works ? [] : [`${what} --agent claude-code --skill pwa-ios`], said);
    if (!works) { assert.match(plain(run(at, ...about[0].split(' ')), 0), /restored pwa-ios/); assert.ok(!plain(run(at, 'outdated'), 1).includes('NOTE')); }
  }
  const full = folder(); plain(earlier()(full, 'add', '--agent', 'claude-code'), 0); write(full, { [`${SKILLS}/.pwa-skills-work/pwa-ios/job.json`]: JSON.stringify({ step: 'copy', fresh: null, old: record(full).skills['pwa-ios'] }) });
  const [update, finish, ...rest] = commandsIn(plain(run(full, 'outdated'), 1)); assert.equal(finish.join(' '), 'remove --agent claude-code --skill pwa-ios'); assert.deepEqual(rest, []); assert.equal(update.at(-1).split(',').length, total - 1); assert.ok(!update.at(-1).split(',').includes('pwa-ios'), 'all skills are there, but this one was about to go');
  const strange = write(folder(), { [`${SKILLS}/.pwa-skills-work/my notes/a.txt`]: 'mine' }); assert.match(plain(run(strange, 'outdated'), 1), /NOTE .*: my notes\. The next add or remove in this folder finishes it, or says what is wrong\.$/m); assert.match(plain(run(strange, 'remove'), 1), /I cannot tell which copy/); assert.ok(existsSync(join(strange, SKILLS, '.pwa-skills-work/my notes/a.txt')));
  // Another run is at work now: that is not a stopped one.
  const busy = stop('add'); lock(join(busy, SKILLS), own()); const said = plain(run(busy, 'outdated'), 1); assert.match(said, /Another run of this command is at work here/); assert.ok(!said.includes('stopped'));
  const calm = folder(); plain(run(calm, 'add', ...ONE), 0); lock(join(calm, SKILLS), own()); mkdirSync(join(calm, SKILLS, '.pwa-skills-work/pwa-ios'), { recursive: true }); plain(run(calm, 'outdated'), 0);
  rmSync(join(calm, SKILLS, '.pwa-skills.lock'), { recursive: true }); assert.match(plain(run(calm, 'outdated'), 1), /OK .*1 skill[^]*stopped half way: pwa-ios/, 'nothing is old, but there is something to finish');
});

test('a skill that this version no longer has: add and outdated print a command that deletes it, also for all projects', () => {
  const old = release('0.9.0', write(folder(), { 'skills/pwa-gone/SKILL.md': readFileSync(join(OURS, 'SKILL.md'), 'utf8').replace('name: pwa-ios', 'name: pwa-gone') }));
  for (const more of [[], ['--global']]) for (const [agent, base] of [['claude-code', SKILLS], ['trae', '.trae/skills']]) {
    const start = folder(); mkdirSync(join(start, '.claude')); mkdirSync(join(start, '.trae')); plain(old(start, 'add', '--agent', agent, '--skill', 'pwa-gone,pwa-ios', ...more), 0);
    for (const ask of [['add', ...more], ['add', '--agent', agent, ...more], ['outdated', ...more]]) {
      const dir = folder(); copy(start, dir); for (const name of ['.claude', '.trae']) mkdirSync(join(dir, name), { recursive: true });
      const line = plain(run(dir, ...ask), 0).split('\n').findIndex((text) => /no longer/.test(text)); assert.ok(line >= 0, ask.join(' '));
      const [command] = commandsIn(plain(run(dir, ...ask), 0).split('\n').slice(line).join('\n')); assert.equal(command[0], 'remove'); assert.equal(command.includes('--global'), more.length > 0); if (ask[0] === 'outdated') assert.equal(command[command.indexOf('--agent') + 1], agent, 'only in the folder that it speaks about');
      assert.match(plain(run(dir, ...command), 0), /removed +.*pwa-gone/, command.join(' ')); assert.ok(!existsSync(join(dir, base, 'pwa-gone'))); assert.ok(existsSync(join(dir, base, 'pwa-ios')), 'only that one');
    }
  }
});

test('remove without --agent finds every folder in which this command installed something, and says what was not installed', () => {
  for (const [agent, base, ...more] of [['astrbot', 'data/skills'], ['eve', 'agent/skills'], ['claude-code', SKILLS], ['universal', '.config/agents/skills', '--global'], ['astrbot', '.astrbot/data/skills', '--global']]) {
    const dir = write(folder(), { 'data/skills/pwa-ios.md': 'mine', 'agent/skills/pwa-push/SKILL.md': 'mine' }); const before = everything(dir); plain(run(dir, 'add', '--agent', agent, '--skill', 'pwa-ios', ...more), 0);
    const other = plain(run(dir, 'remove', '--skill', 'pwa-push', ...more), 0); assert.match(other, /^Not installed here with this command: pwa-push\. To see what is installed: npx github:pwalive\/pwa-skills outdated/m); assert.ok(!other.includes('nothing here')); assert.ok(existsSync(join(dir, base, 'pwa-ios/SKILL.md')));
    assert.match(plain(run(dir, 'remove', '--category', 'offline', ...more), 0), /^None of these skills was installed here with this command\./m);
    const said = plain(run(dir, 'remove', '--skill', 'pwa-ios,pwa-rescue', ...more), 0); assert.match(said, /removed +.*pwa-ios/, agent); assert.match(said, /command: pwa-rescue\./); assert.ok(!existsSync(join(dir, base, 'pwa-ios')));
    for (const [path, mark] of Object.entries(before)) assert.equal(everything(dir)[path], mark, 'what was there stays'); assert.match(plain(run(dir, 'remove', ...more), 0), /nothing here that this command installed/);
  }
  const other = folder(); plain(run(other, 'add', ...ONE), 0);
  for (const more of [[], ['--skill', 'pwa-ios']]) { const said = plain(run(other, 'remove', '--agent', 'cursor', ...more), 0); assert.ok(!said.includes('nothing here'), said); assert.match(said, /^This command installed nothing in .*\.agents.skills\. To see what is installed: npx github:pwalive\/pwa-skills outdated$/m); }
  assert.match(plain(run(folder(), 'remove', '--agent', 'cursor'), 0), /nothing here that this command installed/);
  plain(run(other, 'add', '--agent', 'cursor', '--skill', 'pwa-push'), 0);
  for (const [more, words] of [[['--skill', 'pwa-ios'], /^Not installed in .*\.agents.skills with this command: pwa-ios\. To see/m], [['--category', 'offline'], /^None of these skills was installed in .*\.agents.skills with this command\. To see/m]]) assert.match(plain(run(other, 'remove', '--agent', 'cursor', ...more), 0), words, 'pwa-ios is here, but in another folder');
  const begun = write(folder(), { 'data/skills/.pwa-skills-work/pwa-ios/job.json': JSON.stringify({ step: 'copy', fresh: { 'SKILL.md': 'x' }, old: null }) }); assert.match(plain(run(begun, 'remove'), 0), /cleaned +pwa-ios/, 'the first add there was stopped, so there is no record yet'); assert.deepEqual(readdirSync(join(begun, 'data/skills')), []);
  // add looks only where it looked before: a record in data/skills does not make it install there.
  const dir = folder(); plain(run(dir, 'add', '--agent', 'astrbot', '--skill', 'pwa-ios'), 0); plain(run(dir, 'add', '--skill', 'pwa-push'), 0); assert.deepEqual(installedIn(dir, 'data/skills'), ['pwa-ios']);
});

test('remove leaves the empty folder, because a link can lead to it, and says so once', () => {
  const dir = folder(); plain(run(dir, 'add', '--agent', 'codex', '--skill', 'pwa-ios'), 0); linkTo(join(dir, '.agents/skills'), join(dir, '.mytool/skills'));
  assert.ok(!plain(run(dir, 'remove', '--dry-run'), 0).includes('Empty now')); assert.match(plain(run(dir, 'remove'), 0), /^Empty now: .*skills\nI leave this folder, because a link or another AI tool can need it\./m);
  assert.deepEqual(readdirSync(join(dir, '.mytool/skills')), [], 'the link still works'); assert.ok(!plain(run(dir, 'remove'), 0).includes('Empty now'));
  write(dir, { '.agents/skills/my-own/SKILL.md': 'mine' }); plain(run(dir, 'add', '--agent', 'codex', '--skill', 'pwa-ios'), 0); assert.ok(!plain(run(dir, 'remove'), 0).includes('Empty now'), 'it is not empty');
});

test('every command that is offered can be copied: it begins with npx', () => {
  const dir = folder(); plain(run(dir, 'add', '--agent', 'cursor', '--skill', 'pwa-ios'), 0);
  for (const [args, status, tip] of [[['add', '--what'], 1, 'help'], [['remove', '--agent', 'cursor', '--dry-run'], 0, 'agents']]) { const said = plain(run(dir, ...args), status); assert.ok(said.includes(`npx github:pwalive/pwa-skills ${tip}`), said); assert.ok(!/(?<!pwalive\/)pwa-skills [a-z]/.test(said), said); }
});

test('--skill, --agent and --category count each time they are written', () => {
  const dir = folder(); plain(run(dir, 'add', '--agent', 'trae', '--skill', 'pwa-ios', '--agent', 'claude-code', '--skill', 'pwa-push,pwa-updates'), 0);
  for (const base of ['.trae/skills', SKILLS]) assert.deepEqual(installedIn(dir, base), ['pwa-ios', 'pwa-push', 'pwa-updates']);
  plain(run(dir, 'remove', '--skill', 'pwa-ios', '--skill', 'pwa-push'), 0); assert.deepEqual(installedIn(dir, SKILLS), ['pwa-updates']);
  const groups = JSON.parse(run(dir, 'list', '--json', '--category', 'start', '--category', 'offline').stdout).map(({ category }) => category); assert.deepEqual([...new Set(groups)], ['start', 'offline']);
  assert.match(plain(run(dir, 'add', '--skill', 'pwa-ios', '--skill', 'nope'), 1), /no skill "nope"/); assert.match(plain(run(dir, 'add', '--skill', 'pwa-ios', '--skill'), 1), /needs a value/);
  plain(run(dir, 'export', '--skill', 'pwa-ios', '--out', 'a.md', '--out', 'b.md'), 0); assert.ok(existsSync(join(dir, 'b.md')) && !existsSync(join(dir, 'a.md')), 'one file, the last one, as before');
});

test('PowerShell gives npx "a b" for a,b: the lists still work, also the one of private pages', () => {
  const dir = folder(); plain(run(dir, 'add', '--agent', 'trae claude-code', '--skill', 'pwa-ios pwa-push'), 0); for (const base of ['.trae/skills', SKILLS]) assert.deepEqual(installedIn(dir, base), ['pwa-ios', 'pwa-push']);
  assert.match(plain(run(dir, 'list', '--category', 'start  offline'), 0), /category start\)[^]*category offline\)/); assert.match(plain(run(dir, 'add', '--skill', ' '), 1), /needs a value/);
  const at = folder(); const cli = release('1.2.1', at);
  for (const [command, script] of [['audit', 'pwa-audit/scripts/pwa-audit.mjs'], ['offline', 'pwa-test/scripts/offline-check.mjs']]) {
    writeFileSync(join(at, 'skills', script), 'console.log(JSON.stringify(process.argv.slice(2)));'); const gets = (...args) => JSON.parse(plain(cli(folder(), command, ...args), 0));
    for (const name of ['--private', '--visit']) for (const [value, wanted] of [['account orders', 'account,orders'], ['account,orders', 'account,orders'], ['my account,orders', 'my account,orders'], ['account', 'account'], ['', '']]) assert.deepEqual(gets('https://example.com/', name, value), ['https://example.com/', name, wanted]);
    assert.deepEqual(gets('./my site', '--source', './my code', '--json'), ['./my site', '--source', './my code', '--json'], 'a path keeps its spaces');
  }
});

test('audit, offline and icons: every option reaches the script, also --help, and its exit code comes back', () => {
  const at = folder(); const cli = release('1.2.1', at);
  for (const [command, script] of [['audit', 'pwa-audit/scripts/pwa-audit.mjs'], ['offline', 'pwa-test/scripts/offline-check.mjs'], ['icons', 'pwa-icons/scripts/make-icons.mjs']]) {
    writeFileSync(join(at, 'skills', script), 'console.log(JSON.stringify(process.argv.slice(2))); process.exitCode = 7;');
    for (const args of [['--help'], ['-h'], [], ['a b', '--private', 'account,orders', '--unknown']]) assert.deepEqual(JSON.parse(plain(cli(folder(), command, ...args), 7)), args, command);
  }
  assert.match(plain(run(folder(), '--help'), 0), /pwa-skills audit --help/);
});

test('one skill fails and the next one works: the record is right for both', () => {
  const dir = prepare(CASES.update[0]); const was = JSON.parse(readFileSync(join(dir, '.pwa-skills.json'), 'utf8')).skills; let once = true;
  const result = addSkills(dir, [skill('new'), skill('new', 'pwa-more')], quiet({ at: (step) => { if (once && step === 'record is ready') { once = false; throw new Error('x'); } } })); assert.equal(result.failed, 1);
  const { 'pwa-more': more, ...others } = JSON.parse(readFileSync(join(dir, '.pwa-skills.json'), 'utf8')).skills; assert.deepEqual(others, was); assert.deepEqual(more, was['pwa-other']); assert.equal(readFileSync(join(dir, 'pwa-x/SKILL.md'), 'utf8'), 'one');
  // The same when only the record has to change.
  const yours = prepare(() => {}); copy(join(parts, 'new/pwa-x'), join(yours, 'pwa-x')); once = true;
  assert.equal(addSkills(yours, [skill('new'), skill('new', 'pwa-more')], quiet({ force: true, at: (step) => { if (once && step === 'record is ready') { once = false; throw new Error('x'); } } })).failed, 1);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(yours, '.pwa-skills.json'), 'utf8')).skills).sort(), ['pwa-more', 'pwa-other']);
});

test('a run is killed at any step: the next one finishes it or brings the old folder back', async () => {
  const code = `const [url, dir, what, force, folders, stop, source] = process.argv.slice(1); const { addSkills, removeSkills } = await import(url); const { lstatSync, renameSync } = await import('node:fs');
    let count = -1; const options = { version: '${V}', force: force === 'true', say() {}, fail() {}, at() { count += 1; if (count === Number(stop)) { process.kill(process.pid, 'SIGKILL'); for (;;); } } };
    if (folders === 'false') options.rename = (from, to) => { if (lstatSync(from).isDirectory()) throw Object.assign(new Error('no'), { code: 'EXDEV' }); renameSync(from, to); };
    if (what === 'add') addSkills(dir, [{ name: 'pwa-x', folder: source }], options); else removeSkills(dir, new Set(['pwa-x']), options); process.exit(77);`;
  const jobs = [];
  for (const [title, example] of someCases()) for (const rename of EVERYTHING || title === 'update' ? [undefined, noFolders] : [noFolders]) { const seen = rehearse(example, rename); for (const [step, stop] of someSteps(seen.steps)) jobs.push({ title, example, rename, step, stop, ...seen }); }
  const results = new Set();
  const one = async ({ title, example: [make, what, force], rename, step, stop, before, after }) => {
    const where = `${title}, step ${stop} "${step}"${rename ? ', file by file' : ''}`; const dir = prepare(make);
    const child = spawn(process.execPath, ['--input-type=module', '-e', code, '--', pathToFileURL(join(ROOT, 'src/installer.mjs')).href, dir, what, String(Boolean(force)), String(!rename), String(stop), skill('new').folder], { stdio: ['ignore', 'ignore', 'inherit'] });
    assert.notEqual(await new Promise((ok) => { child.once('exit', (exit) => ok(exit)); }), 77, `${where}: it was not killed`);
    const left = everything(dir);
    // A dry run says what the next run will do, and writes nothing.
    const plan = heal(dir, { dry: true }); const planned = quiet({ dry: true, force }); work(dir, what, planned); assert.deepEqual(everything(dir), left, where);
    const did = quiet({ force }); const whole = twin(dir); work(whole, what, did); assert.equal(did.said.join('\n').replaceAll(whole, dir), planned.said.join('\n'), where); assert.deepEqual(everything(whole), after, `${where}: the same command again`);
    // The next run is stopped as well, at each of its steps.
    const steps = []; const first = twin(dir); heal(first, { at: (at) => steps.push(at), rename }); const end = everything(first); oneOf(end, [before, after], where);
    for (let second = 0; second < steps.length && (EVERYTHING || (title === 'update' && step === 'one file')); second += 1) { const again = twin(dir); let count = -1; heal(again, { rename, at: () => { count += 1; if (count >= second) throw new Error('stopped'); } }); heal(again); oneOf(everything(again), [before, after], `${where}, then again at step ${second} "${steps[second]}"`); }
    const real = heal(dir); assert.equal(real.said, plan.said, where); assert.equal(real.failed, 0, `${where}\n${real.said}`); assert.deepEqual(everything(dir), end, where); results.add(real.said.trim().split(' ')[0]);
  };
  await Promise.all(Array.from({ length: 6 }, async () => { while (jobs.length) await one(jobs.shift()); }));
  assert.deepEqual([...results].sort(), ['', 'cleaned', 'finished', 'restored'], 'all three ways were needed');
});

test('after a stopped run, what a person did in the meantime stays', () => {
  const stopped = (example, step) => { const [make, what, force] = CASES[example]; const dir = prepare(make); let off = false; const how = quiet({ force, at: (at) => { off ||= at === step; if (off) throw new Error('stopped'); } }); work(dir, what, how); assert.ok(existsSync(join(dir, '.pwa-skills-work/pwa-x/old')), how.said.join()); return dir; };
  // The old folder was ours, so the person's new one simply stays.
  let dir = stopped('update', 'place'); write(dir, { 'pwa-x/SKILL.md': 'mine' });
  let result = heal(dir); assert.equal(result.failed, 0, result.said); assert.equal(readFileSync(join(dir, 'pwa-x/SKILL.md'), 'utf8'), 'mine'); assert.deepEqual(readdirSync(dir).filter((name) => name.startsWith('.pwa')), ['.pwa-skills.json']);
  // The old folder had changes of the person: both stay, and it says where.
  dir = stopped('replace what the person changed', 'place'); write(dir, { 'pwa-x/SKILL.md': 'mine again' }); const before = everything(dir);
  for (const options of [{}, { force: true }]) { const how = quiet(options); result = addSkills(dir, [skill('new'), skill('new', 'pwa-more')], how); assert.equal(result.failed, 1); assert.match(how.said.join('\n'), /pwa-x: .*cannot tell which copy.*\.pwa-skills-work/); assert.ok(existsSync(join(dir, 'pwa-more/SKILL.md')), 'the others are still handled'); }
  for (const [path, was] of Object.entries(before)) if (path !== '.pwa-skills.json') assert.equal(everything(dir)[path], was, path);
  // Somebody else put the same folder there before our copy was in place: it is not ours.
  dir = prepare(() => {}); let off = false; addSkills(dir, [skill('new')], quiet({ at: (at) => { off ||= at === 'ready'; if (off) throw new Error('stopped'); } })); copy(join(parts, 'new/pwa-x'), join(dir, 'pwa-x'));
  result = heal(dir); assert.equal(result.failed, 0); assert.ok(!JSON.parse(readFileSync(join(dir, '.pwa-skills.json'), 'utf8')).skills['pwa-x']); assert.ok(existsSync(join(dir, 'pwa-x/SKILL.md')));
  // Things in our work folder that nobody can explain.
  for (const files of [{ '.pwa-skills-work': 'a file' }, { '.pwa-skills-work/pwa-x/old/SKILL.md': 'x' }, { '.pwa-skills-work/pwa-x/new/SKILL.md': 'x', '.pwa-skills-work/pwa-x/job.json': '{' }, { '.pwa-skills-work/Not a name/old/a': 'x', '.pwa-skills-work/Not a name/job.json': '{"step":"move","fresh":null,"old":{"a":"x"}}' }]) {
    const odd = write(folder(), files); const was = everything(odd); assert.equal(heal(odd).failed, 1); assert.deepEqual(everything(odd), was);
  }
  const far = write(folder(), { 'pwa-x/old/SKILL.md': 'far away' }); const linked = folder(); linkTo(far, join(linked, '.pwa-skills-work')); const there = everything(far);
  assert.equal(addSkills(linked, [skill('new')], quiet()).failed, 1); assert.deepEqual(everything(far), there);
  // A link in place of the folder for one skill. With such jobs a real one would be deleted, or moved into the project.
  const text = { 'SKILL.md': createHash('sha256').update('far away').digest('hex').slice(0, 16) };
  for (const job of [{}, { step: 'move', fresh: null, old: text }, { step: 'move', fresh: text, old: text }]) {
    const inner = write(folder(), { 'old/SKILL.md': 'far away', 'new/SKILL.md': 'far away', 'job.json': JSON.stringify(job) }); if (job.fresh === null) rmSync(join(inner, 'new'), { recursive: true });
    const trap = write(folder(), { '.pwa-skills-work/record.part': 'half' }); linkTo(inner, join(trap, '.pwa-skills-work/pwa-x')); const was = [everything(inner), everything(trap)['.pwa-skills-work/pwa-x']];
    for (const options of [{}, { force: true }]) { assert.equal(addSkills(trap, [skill('new')], quiet(options)).failed, 1); assert.deepEqual([everything(inner), everything(trap)['.pwa-skills-work/pwa-x']], was, JSON.stringify(job)); assert.ok(!existsSync(join(trap, 'pwa-x'))); }
  }
});

test('the decisions, without a disk', () => {
  const [a, b] = [{ 'SKILL.md': 'a', 'x/y.md': 'y' }, { 'SKILL.md': 'b' }]; const is = (print) => ({ kind: 'folder', print }); const link = { kind: 'link', print: { '': 'link to x' } };
  const add = (found, saved, force) => decideAdd({ found, saved, shipped: b, force }).act;
  assert.deepEqual([null, is(a), is(b), is({}), link].map((found) => [add(found), add(found, a), add(found, a, true), add(found, undefined, true)]), [['put', 'put', 'put', 'put'], ['none', 'put', 'put', 'put'], ['none', 'record', 'record', 'record'], ['none', 'none', 'put', 'put'], ['none', 'none', 'put', 'put']]);
  assert.equal(add(is(b), b), 'none');
  const remove = (found, force) => decideRemove({ found, saved: a, force }).act;
  assert.deepEqual([null, is(a), is(b), link].map((found) => [remove(found), remove(found, true)]), [['forget', 'forget'], ['take', 'take'], ['none', 'take'], ['none', 'take']]);
  const job = { step: 'move', fresh: b, old: a }; const after = (now, old, fresh, saved = a, what = job) => decideRecovery({ job: what, now, old, fresh, saved });
  assert.deepEqual([after(is(a), null, is(b)), after(null, is(a), is(b)), after(is({ 'x/y.md': 'y' }), is({ 'SKILL.md': 'a' }), is(b)), after(is(b), is(a), null), after(is({}), is(a), is(b)), after(is(b), is({ 'x/': 'an empty folder' }), null, b)], ['clear', 'restore', 'restore', 'finish', 'finish', 'finish']);
  assert.deepEqual([after(is(b), is({ mine: '1' }), null), after(is({ mine: '1' }), is(a), is(b)), after(is({ mine: '1' }), is(a), is(b), null), after(is(a), null, is({ mine: '1' })), after(is(a), is(b), null, a, null)], ['unclear', 'clear', 'unclear', 'unclear', 'unclear']);
  const take = { step: 'move', fresh: null, old: a }; assert.deepEqual([after(null, is(a), null, a, take), after(null, is(a), null, null, take), after(null, is({ 'SKILL.md': 'a' }), null, null, take), after(is(a), null, null, a, take)], ['restore', 'finish', 'finish', 'clear']);
});

/** The lock of a run: a folder with one file, process.computer.id. Without a name it is empty. */
const lock = (dir, name, minutes = 0) => { const path = join(dir, '.pwa-skills.lock'); mkdirSync(path, { recursive: true }); if (name) writeFileSync(join(path, name), ''); const time = new Date(Date.now() - minutes * 60_000); utimesSync(name ? join(path, name) : path, time, time); return join(path, name); };
const host = createHash('sha256').update(`${hostname()} ${process.platform}`).digest('hex').slice(0, 16);
const own = (pid = process.pid, where = host) => `${pid}.${where}.${randomUUID()}`;
/** No system gives this number to a process. The number of one that has ended can be given out again. */
const gone = 2 ** 31 - 1;

test('one run at a time in a folder', async () => {
  const far = '0123456789abcdef';
  for (const [names, minutes, free] of [[[own()], 0, false], [[own()], 5, false], [[own()], 11, true], [[own(gone)], 0, true], [[own(gone, far)], 0, false], [[own(gone, far)], 11, true], [[''], 0, false], [[''], 0.1, true], [[own(gone), own(gone)], 0, true], [[own(gone), own()], 0, false], [['my notes.md'], 11, false]]) {
    const dir = prepare(() => {}); for (const name of names) lock(dir, name, minutes); const before = everything(dir); const how = quiet({ wait: 60 }); const { failed } = addSkills(dir, [skill('new')], how); const what = JSON.stringify([names, minutes]);
    assert.equal(failed, free ? 0 : 1, what); if (free) assert.deepEqual(readdirSync(dir), ['.pwa-skills.json', 'my-own', 'pwa-other', 'pwa-x'], what); else { assert.match(how.said.join(), /another run/); assert.deepEqual(everything(dir), before, what); }
  }
  // Something else with the name of the lock: not followed and not deleted.
  const old = write(folder(), { [own(gone)]: '' }); for (const make of [(at) => linkTo(old, at), (at) => writeFileSync(at, 'mine')]) { const dir = prepare(() => {}); make(join(dir, '.pwa-skills.lock')); const before = [everything(old), everything(dir)]; assert.equal(addSkills(dir, [skill('new')], quiet({ wait: 60 })).failed, 1); assert.deepEqual([everything(old), everything(dir)], before); }
  // Killed after it made its lock and before it wrote its name: the next run waits a moment and goes on.
  const empty = prepare(() => {}); lock(empty, ''); assert.equal(addSkills(empty, [skill('new')], quiet()).failed, 0); assert.deepEqual(readdirSync(empty), ['.pwa-skills.json', 'my-own', 'pwa-other', 'pwa-x']);
  // Another run took over, because this one slept too long: it stops, and leaves the lock of the other one.
  const dir = prepare(() => {}); let path; const how = quiet({ at: (step) => { if (step === 'record is ready') { rmSync(join(dir, '.pwa-skills.lock'), { recursive: true }); path = lock(dir, own()); } } });
  assert.equal(addSkills(dir, [skill('new', 'pwa-one'), skill('new', 'pwa-two')], how).failed, 1); assert.match(how.said.join(), /another run took over/); assert.ok(!existsSync(join(dir, 'pwa-two'))); assert.ok(existsSync(path));
  // A run that has much to do renews its lock, so that nobody counts it as gone.
  const long = prepare(() => {}); const ages = []; const mine = () => join(long, '.pwa-skills.lock', readdirSync(join(long, '.pwa-skills.lock'))[0]);
  addSkills(long, [skill('new', 'pwa-one'), skill('new', 'pwa-two')], quiet({ at: (step) => { if (step !== 'start') return; ages.push(Date.now() - lstatSync(mine()).mtimeMs); const time = new Date(Date.now() - 9 * 60_000); utimesSync(mine(), time, time); } })); assert.equal(ages.length, 2); assert.ok(ages[1] < 60_000, String(ages));
  // Real runs at the same time.
  const at = (cwd, ...args) => new Promise((ok) => { let text = ''; const child = spawn(process.execPath, [join(ROOT, 'cli/pwa-skills.mjs'), ...args, '--agent', 'claude-code'], { cwd, env: { ...process.env, HOME: cwd, USERPROFILE: cwd } }); child.stdout.on('data', (data) => { text += data; }); child.stderr.on('data', (data) => { text += data; }); child.on('exit', (code) => ok({ code, text })); });
  const some = ['--skill', 'pwa-ios,pwa-push,pwa-updates']; const project = write(folder(), { [`${SKILLS}/pwa-updates/SKILL.md`]: 'mine' });
  for (const { code, text } of await Promise.all([1, 2, 3, 4, 5].map(() => at(project, 'add', ...some)))) assert.equal(code, 0, text);
  assert.deepEqual(readdirSync(join(project, SKILLS)), ['.pwa-skills.json', 'pwa-ios', 'pwa-push', 'pwa-updates']); assert.deepEqual(everything(join(project, SKILLS, 'pwa-push')), everything(join(ROOT, 'skills/pwa-push')));
  for (const { code, text } of await Promise.all([1, 2, 3, 4, 5, 6].map((n) => at(project, n % 2 ? 'add' : 'remove', ...some)))) assert.equal(code, 0, text);
  assert.deepEqual(leftovers(project), []); plain(run(project, 'remove', '--agent', 'claude-code'), 0);
  assert.deepEqual(everything(join(project, SKILLS)), { 'pwa-updates': 'folder', 'pwa-updates/SKILL.md': createHash('sha256').update('mine').digest('hex') }, 'whatever came last, the record knew all of it');
});

test('another run takes the lock at any moment: its lock is never deleted, and nobody works beside it', () => {
  // After each call that touches the lock, another run takes it when it is free, or when it is left from a run that was killed.
  const calls = ['lstatSync', 'readdirSync', 'mkdirSync', 'writeFileSync', 'rmdirSync', 'unlinkSync']; const real = Object.fromEntries(calls.map((call) => [call, fs[call]])); let moments = 0;
  for (const left of [null, own(gone), '']) for (let moment = 1, more = true; more; moment += 1) {
    const dir = prepare(() => {}); const path = join(dir, '.pwa-skills.lock'); if (left !== null) lock(dir, left, left ? 0 : 1); const name = own(); let count = 0; let there = false; let beside = 0; let working = false;
    const other = () => {
      if (existsSync(path)) { if (readdirSync(path).some((one) => one !== left) || (left === '' && Date.now() - lstatSync(path).mtimeMs < 3000)) return; rmSync(path, { recursive: true }); }
      mkdirSync(path); writeFileSync(join(path, name), ''); there = true;
    };
    for (const call of calls) fs[call] = (at, ...rest) => { let result; let error; try { result = real[call](at, ...rest); } catch (caught) { error = caught; } if (String(at).startsWith(path) && (count += 1) === moment) { restore(); other(); } if (error) throw error; return result; };
    const restore = () => { Object.assign(fs, real); syncBuiltinESMExports(); }; syncBuiltinESMExports();
    const how = quiet({ wait: 60, at: () => { working = true; if (there) beside += 1; } }); let failed; try { ({ failed } = addSkills(dir, [skill('new')], how)); } finally { restore(); }
    more = count >= moment; const where = `${left === null ? 'no lock' : left ? 'a lock that was left' : 'an empty lock that was left'}, moment ${moment}\n${how.said.join('\n')}`;
    if (there) { moments += 1; assert.ok(existsSync(join(path, name)), `the lock of the other run was deleted: ${where}`); assert.equal(beside, 0, `both worked at the same time: ${where}`); assert.equal(failed, working ? 0 : 1, where); }
    else { assert.equal(failed, 0, where); assert.ok(!existsSync(path), where); }
  }
  assert.ok(moments > 10, `only ${moments} moments`);
});

test('another run finishes while this one only looks: it looks again', () => {
  const dir = prepare(() => {}); const work = join(dir, '.pwa-skills-work'); mkdirSync(work); const { readdirSync: real } = fs; let times = 0;
  fs.readdirSync = (path, ...rest) => { if (path === work && !times) { times += 1; rmdirSync(work); } return real(path, ...rest); }; syncBuiltinESMExports();
  const how = quiet(); let failed; try { ({ failed } = addSkills(dir, [skill('new')], how)); } finally { fs.readdirSync = real; syncBuiltinESMExports(); }
  assert.equal(times, 1); assert.equal(failed, 0, how.said.join('\n')); assert.ok(existsSync(join(dir, 'pwa-x/SKILL.md')));
});

test('the record and the skills are never written in place: a run that is killed cannot leave half a file there', () => {
  const calls = ['writeFileSync', 'appendFileSync', 'copyFileSync', 'cpSync', 'openSync', 'truncateSync']; const real = Object.fromEntries(calls.map((call) => [call, fs[call]])); let written;
  const watched = (dir, rename, does) => {
    written = []; for (const call of calls) fs[call] = (...args) => { if (call !== 'openSync' || args[1] !== 'r') written.push(String(call.startsWith('c') ? args[1] : args[0])); return real[call](...args); }; syncBuiltinESMExports();
    const how = quiet({ rename }); let failed; try { ({ failed } = does(how)); } finally { Object.assign(fs, real); syncBuiltinESMExports(); }
    assert.equal(failed, 0, how.said.join('\n')); assert.ok(written.length > 2, 'the calls were seen');
    assert.deepEqual(written.filter((path) => !['.pwa-skills-work', '.pwa-skills.lock'].some((ours) => path.startsWith(join(dir, ours)))), [], how.said.join('\n'));
  };
  for (const rename of [undefined, noFolders]) for (const [make, what, force] of [...Object.values(CASES), [(dir) => copy(join(parts, 'new/pwa-x'), join(dir, 'pwa-x')), 'add', true]]) { const dir = prepare(make); watched(dir, rename, (how) => work(dir, what, Object.assign(how, { force }))); }
});

test('chosen tools, tools that are found, all projects', () => {
  const dir = folder();
  run(dir, 'add', '--agent', 'cursor,codex,trae', '--skill', 'pwa-ios');
  assert.ok(existsSync(join(dir, '.agents/skills/pwa-ios'))); assert.ok(existsSync(join(dir, '.trae/skills/pwa-ios'))); assert.ok(!existsSync(join(dir, '.claude')));
  const other = folder(); mkdirSync(join(other, '.claude')); mkdirSync(join(other, '.continue'));
  run(other, 'add', '--skill', 'pwa-ios'); for (const base of ['.claude', '.continue', '.agents']) assert.ok(existsSync(join(other, base, 'skills/pwa-ios/SKILL.md')), base);
  const home = folder(); run(home, 'add', '--global', '--agent', 'claude-code', '--skill', 'pwa-ios'); assert.ok(existsSync(join(home, '.claude/skills/pwa-ios')));
});

test('mistakes get a plain answer', () => {
  for (const args of [['ad'], ['add', '--skill', 'nope'], ['add', '--agent', 'nope'], ['add', '--category'], ['add', '--skill', ','], ['add', 'x']]) { const result = run(folder(), ...args); assert.equal(result.status, 1, args.join(' ')); assert.ok(!result.stderr.includes('    at '), result.stderr); }
});

test('an option that a command does not use: it says so on stderr, the answer stays the same, and a wrong name is an error', () => {
  const dir = folder(); plain(run(dir, 'add', '--agent', 'claude-code,cursor', '--skill', 'pwa-ios'), 0);
  for (const [args, unused, words] of [[['outdated'], ['--agent', 'cursor'], '--agent, so this is the answer without it'], [['outdated', '--json'], ['--skill', 'pwa-ios', '--category', 'start', '--agent', 'cursor'], '--skill, --category, --agent, so this is the answer without them'], [['list'], ['--agent', 'cursor', '--global'], '--agent, --global, so this is the answer without them'], [['list', '--json', '--skill', 'pwa-ios'], ['--agent', 'cursor'], '--agent, so this is the answer without it'], [['agents'], ['--json'], '--json, so this is the answer without it']]) {
    const [without, result] = [run(dir, ...args), run(dir, ...args, ...unused)]; assert.deepEqual([result.stdout, result.status, without.stderr], [without.stdout, without.status, ''], args.join(' '));
    assert.equal(result.stderr, `${args[0]} does not use ${words}.\n`);
  }
  for (const [args, words] of [[['outdated', '--agent', 'curzor'], /There is no AI tool "curzor"/], [['outdated', '--skill', 'nope'], /There is no skill "nope"/], [['outdated', '--category', 'nope'], /There is no category "nope"/], [['list', '--agent', 'foo'], /There is no AI tool "foo"/]]) { const result = run(dir, ...args); plain(result, 1); assert.match(result.stderr, words); assert.equal(result.stdout, ''); }
  for (const args of [['add', '--agent', 'cursor', '--skill', 'pwa-ios', '--dry-run', '--force'], ['remove', '--agent', 'cursor', '--category', 'install', '--dry-run'], ['export', '--skill', 'pwa-ios', '--out', 'a.md', '--dry-run'], ['list', '--category', 'start', '--json'], ['outdated', '--global']]) assert.equal(run(dir, ...args).stderr, '', args.join(' '));
});

test('icons: the help and the answer say that a file with the same name is replaced', () => {
  const at = folder(); const cli = release('1.2.1', at); const dir = write(folder(), { 'logo.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>', 'icons/icon-192.png': 'mine' });
  assert.match(plain(cli(dir, 'icons', '--help'), 0), /Files with the same names in that folder are replaced\./);
  writeFileSync(join(at, 'skills/pwa-icons/scripts/chrome.mjs'), "export const launch = async () => ({ page: async () => ({ run: async () => [512, 512], picture: async () => Buffer.from('new') }), close: async () => {} });");
  const said = plain(cli(dir, 'icons', 'logo.svg', '--background', '#1d4ed8'), 0).split('\n'); assert.match(said.find((line) => line.includes('icon-192.png')), /icon-192\.png {2}192 x 192 {2}replaced$/); assert.match(said.find((line) => line.includes('icon-512.png')), /icon-512\.png {2}512 x 512$/);
  assert.equal(readFileSync(join(dir, 'icons/icon-192.png'), 'utf8'), 'new', 'it still replaces them'); assert.equal(plain(cli(dir, 'icons', 'logo.svg'), 0).match(/ {2}replaced$/gm).length, 6);
  // The logo itself can have the name of an icon. It would be lost, and with it the large picture.
  write(dir, { 'icons/icon-512.png': 'my logo', 'icons/icon-192.png': 'mine' }); const before = everything(dir);
  for (const args of [['icons/icon-512.png'], ['icons/icon-512.png', '--out', './icons/']]) { const result = cli(dir, 'icons', ...args); plain(result, 1); assert.match(result.stderr, /icon-512\.png would be replaced, and it is your logo\. Choose another folder with --out/); assert.deepEqual(everything(dir), before); }
  plain(cli(dir, 'icons', 'icons/icon-512.png', '--out', 'other'), 0); assert.equal(readFileSync(join(dir, 'icons/icon-512.png'), 'utf8'), 'my logo');
});

test('outdated: a skill of ours without its SKILL.md is named, and the printed command puts it back', () => {
  for (const spoil of [(at) => rmSync(join(at, 'SKILL.md')), (at) => rmSync(at, { recursive: true })]) {
    const dir = folder(); plain(run(dir, 'add', '--agent', 'claude-code', '--skill', 'pwa-ios,pwa-push'), 0); spoil(join(dir, SKILLS, 'pwa-push')); const before = everything(dir);
    const said = plain(run(dir, 'outdated'), 0); assert.match(said, /OK .*1 skill[^]*NOTE {2}\.claude\/skills {2}pwa-push: SKILL\.md is gone/); assert.deepEqual(everything(dir), before);
    const [command, ...more] = commandsIn(said); assert.deepEqual(more, []); assert.equal(command.join(' '), 'add --agent claude-code --skill pwa-push --force'); plain(run(dir, ...command), 0); assert.match(plain(run(dir, 'outdated'), 0), /OK .*2 skills/);
  }
});

test('icons: a second word is refused, a folder in the wrong place and a browser that does not start are explained, and no file is touched', () => {
  const at = folder(); const cli = release('1.2.1', at); const dir = write(folder(), { 'logo.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>', 'icons/icon-192.png': 'mine', afile: 'a file', 'dir.svg/a.txt': 'x' }); const before = everything(dir);
  const chrome = (launch) => writeFileSync(join(at, 'skills/pwa-icons/scripts/chrome.mjs'), `export const launch = async () => { ${launch} };`);
  chrome("return { page: async () => ({ run: async () => [512, 512], picture: async () => Buffer.from('new') }), close: async () => {} };");
  for (const [args, words] of [[['logo.svg', 'public/icons'], /^Only one logo at a time, not also "public\/icons"\. For the folder of the files write --out public\/icons\.$/m], [['logo.svg', '--background', '#1d4ed8', 'other.svg'], /not also "other\.svg"/], [['dir.svg', '--out', 'o1'], /^dir\.svg cannot be read \(EISDIR\)\.$/m], [['logo.svg', '--out', 'afile'], /^afile cannot be used as a folder \(EEXIST\)\.$/m]]) { const result = cli(dir, 'icons', ...args); plain(result, 1); assert.match(result.stderr, words); assert.deepEqual(everything(dir), before, args.join(' ')); }
  mkdirSync(join(dir, 'taken/icon-192.png'), { recursive: true }); assert.match(plain(cli(dir, 'icons', 'logo.svg', '--out', 'taken'), 1), /^The icons are not complete: /m);
  chrome("throw new Error('spawn x ENOENT');"); assert.match(plain(cli(dir, 'icons', 'logo.svg'), 1), /^The browser did not start: spawn x ENOENT$/m); assert.equal(readFileSync(join(dir, 'icons/icon-192.png'), 'utf8'), 'mine');
});

test('push keys: a file that is not UTF-8 can hold keys that nobody sees, so nothing is written', () => {
  const dir = folder(); const script = join(ROOT, 'skills/pwa-push/scripts/make-keys.mjs'); const make = () => spawnSync(process.execPath, [script, '--subject', 'mailto:me@example.com'], { cwd: dir, encoding: 'utf8' });
  for (const text of [Buffer.from('\uFEFFVAPID_PUBLIC_KEY=old\r\n', 'utf16le'), Buffer.from('A=1\r\n', 'utf16le')]) { writeFileSync(join(dir, '.env'), text); const result = make(); plain(result, 1); assert.match(result.stderr, /^\.env is not saved as UTF-8/); assert.deepEqual(readFileSync(join(dir, '.env')), text); }
  writeFileSync(join(dir, '.env'), '\uFEFFVAPID_PUBLIC_KEY=old\n'); assert.match(plain(make(), 1), /already has VAPID keys/);
  writeFileSync(join(dir, '.env'), '\uFEFFNAME=ä日\n'); plain(make(), 0); assert.match(readFileSync(join(dir, '.env'), 'utf8'), /^\uFEFFNAME=ä日\nVAPID_SUBJECT=/);
});

test('push keys: --help, wrong options and a file that cannot be used, and nothing is written', () => {
  const dir = write(folder(), { '.env': 'A=1' }); mkdirSync(join(dir, 'secrets')); const script = join(ROOT, 'skills/pwa-push/scripts/make-keys.mjs'); const before = everything(dir);
  const make = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: 'utf8' }); const who = ['--subject', 'mailto:me@example.com'];
  for (const arg of ['--help', '-h']) assert.match(plain(make(arg), 0), /--subject mailto:[^]*--file \.env/);
  for (const [args, words] of [[[...who, '--file'], /--file needs a value/], [[...who, '--file', ''], /--file needs a value/], [['--file', '--subject', 'mailto:me@example.com'], /--file needs a value/], [['--subject'], /--subject needs a value/], [[...who, '--fiel', '.env.test'], /I do not know "--fiel"\.[^]*--file \.env/], [[...who, 'other.env'], /I do not know "other\.env"/], [[], /--subject mailto:/], [['--subject', 'me'], /--subject mailto:/], [[...who, '--file', 'secrets'], /secrets cannot be read/], [[...who, '--file', 'nowhere/.env'], /nowhere\/\.env cannot be written/]]) {
    const result = make(...args); plain(result, 1); assert.match(result.stderr, words); assert.equal(result.stdout, ''); assert.deepEqual(everything(dir), before, args.join(' '));
  }
  plain(make(...who, '--file', '.env.test'), 0); assert.equal(readFileSync(join(dir, '.env'), 'utf8'), 'A=1'); const keys = readFileSync(join(dir, '.env.test'), 'utf8');
  assert.match(plain(make(...who, '--file', '.env.test'), 1), /already has VAPID keys/); assert.equal(readFileSync(join(dir, '.env.test'), 'utf8'), keys);
});

test('push keys: real keys, the private one stays in the file', () => {
  const dir = folder(); const script = join(ROOT, 'skills/pwa-push/scripts/make-keys.mjs');
  const make = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: 'utf8' });
  assert.equal(make().status, 1);
  writeFileSync(join(dir, '.env'), 'A=1');
  const result = make('--subject', 'mailto:me@example.com'); assert.equal(result.status, 0, result.stderr);
  const env = Object.fromEntries(readFileSync(join(dir, '.env'), 'utf8').trim().split('\n').map((line) => line.split(/=(.*)/s)));
  assert.equal(env.A, '1'); assert.equal(Buffer.from(env.VAPID_PUBLIC_KEY, 'base64url').length, 65); assert.equal(Buffer.from(env.VAPID_PRIVATE_KEY, 'base64url').length, 32);
  assert.ok(!result.stdout.includes(env.VAPID_PRIVATE_KEY)); assert.equal(make('--subject', 'mailto:me@example.com').status, 1, 'old keys are kept');
});
