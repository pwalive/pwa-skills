// Every skill alone, every category and all of them, installed and as one file, without this project around them.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { categories, filesIn, json, needs, readSkills, ROOT } from '../src/library.mjs';

const skills = readSkills();
const all = skills.map(({ name }) => name);
const examples = json('src/examples.json');
const rule = existsSync(join(ROOT, 'src/request-rule.md')) ? readFileSync(join(ROOT, 'src/request-rule.md'), 'utf8').trim() : 'there is no rule yet';
const SCRIPTS = ['pwa-audit', 'pwa-icons', 'pwa-push', 'pwa-test'];
const selections = [...skills.map(({ name }) => ({ label: `${name} alone`, args: ['--skill', name], names: [name] })),
  ...categories.map(({ id }) => ({ label: `category ${id}`, args: ['--category', id], names: skills.filter(({ category }) => category === id).map(({ name }) => name), dist: `dist/pwa-skills-${id}.md` })),
  { label: 'two categories and one more', args: ['--category', 'start,engage', '--skill', 'pwa-rescue'], names: all.filter((name) => ['start', 'engage'].includes(skills.find((skill) => skill.name === name).category) || name === 'pwa-rescue') },
  { label: 'all skills', args: [], names: all, dist: 'dist/pwa-skills.md' }];

// Only what npm would publish, in a folder with a space. It is deleted before the results are checked.
const base = mkdtempSync(join(tmpdir(), 'pwa exports '));
const home = join(base, 'package');
after(() => rmSync(base, { recursive: true, force: true, maxRetries: 5 }));
for (const path of ['package.json', ...json('package.json').files]) cpSync(join(ROOT, path), join(home, path), { recursive: true });
const run = (script, cwd, ...args) => new Promise((ok) => { execFile(process.execPath, [script, ...args], { cwd, encoding: 'utf8', env: { ...process.env, HOME: base, USERPROFILE: base } }, (error, stdout, stderr) => ok({ status: error ? error.code : 0, stdout, stderr })); });
const cli = join(home, 'cli/pwa-skills.mjs');
const queue = selections.map((selection, i) => Object.assign(selection, { dir: join(base, `project ${i}`) }));
const work = async () => {
  for (let item = queue.shift(); item; item = queue.shift()) {
    mkdirSync(item.dir);
    item.added = await run(cli, item.dir, 'add', '--agent', 'claude-code', ...item.args);
    item.exported = await run(cli, item.dir, 'export', '--out', 'skills.md', ...item.args);
  }
};
await Promise.all([1, 2, 3, 4].map(work));
const later = join(base, 'later'); mkdirSync(later);
const step = [await run(cli, later, 'add', '--agent', 'cursor', '--skill', 'pwa-ios'), await run(cli, later, 'add', '--agent', 'cursor', '--dry-run', '--skill', 'pwa-convert')];
const command = /npx github:pwalive\/pwa-skills (add .+)/.exec(step[0].stdout)?.[1].split(' ') || [];
if (command.length) step.push(await run(cli, later, ...command));
const spaces = join(base, 'spaces'); mkdirSync(spaces);
const offer = /npx github:pwalive\/pwa-skills (add .+)/.exec((await run(cli, spaces, 'add', '--agent', 'claude-code, cursor', '--skill', 'pwa-ios')).stdout)?.[1].split(' ') || [];
const taken = await run(cli, spaces, ...offer);
const two = join(base, 'two tools'); mkdirSync(two); await run(cli, two, 'add', '--agent', 'claude-code');
const complete = await run(cli, two, 'add', '--agent', 'claude-code', '--skill', 'pwa-ios');
const halfway = await run(cli, two, 'add', '--agent', 'claude-code,cursor', '--skill', 'pwa-ios');
const everywhere = await run(cli, two, 'add', '--global', '--agent', 'claude-code', '--skill', 'pwa-ios', '--dry-run');
rmSync(home, { recursive: true, maxRetries: 5 });

/** The skills that a text points to. `pwa-for-...` means all of that family. */
const named = (text) => all.filter((name) => text.includes(`\`${name}\``) || (name.startsWith('pwa-for-') && text.includes('`pwa-for-...`')));
const outside = (text) => { let code = false; return text.split('\n').filter((line) => { if (/^\s*```/.test(line)) { code = !code; return false; } return !code; }); };

for (const { label, names, dir, added } of selections) test(`installed, ${label}: every file is there, and what is missing is named`, async () => {
  assert.equal(added.status, 0, added.stderr);
  const folder = join(dir, '.claude/skills');
  assert.deepEqual(readdirSync(folder).filter((name) => !name.startsWith('.')).sort(), [...names].sort(), 'only the chosen skills are installed');
  let texts = '';
  for (const name of names) for (const path of filesIn(join(folder, name))) {
    if (path.endsWith('.md')) {
      const text = readFileSync(path, 'utf8'); texts += text;
      for (const [, local] of text.matchAll(/(?<![\w/.-])((?:assets|references|scripts)\/[\w.-]+\.\w+)/g)) assert.ok(existsSync(join(folder, name, local)), `${name} names ${local}`);
      for (const [, link] of text.matchAll(/\]\(([^)]+)\)/g)) assert.match(link, /^https:\/\//, `${name}: a link must work without the project`);
    } else if (/scripts.[\w-]+\.mjs$/.test(path) && names.length < all.length) {
      const { status, stderr } = await run(path, folder);              // without options they explain themselves
      assert.ok([0, 1, 2].includes(status) && !/Cannot find|ERR_MODULE|\n {4}at /.test(stderr), `${path}\n${stderr}`);
    }
  }
  const missing = named(texts).filter((name) => !names.includes(name));
  const note = added.stdout.split('\n').filter((line) => line.includes('npx github:pwalive/pwa-skills add'));
  assert.equal(note.length, missing.length ? 1 : 0, `${missing.length} skills are missing\n${added.stdout}`);
  if (!missing.length) return;
  const value = (option) => (new RegExp(`--${option} (\\S+)`).exec(note[0])?.[1] || '').split(',').filter(Boolean);
  const offered = skills.filter((skill) => value('skill').includes(skill.name) || value('category').includes(skill.category)).map(({ name }) => name);
  assert.deepEqual(offered, missing, 'the command adds exactly the skills that are named and missing');
  assert.deepEqual(value('agent'), ['claude-code'], 'the command is for the same tool');
  assert.ok(added.stdout.includes(` ${missing.length} other`), added.stdout);
});

test('installed: the command that is offered works, and a dry run shows it too', () => {
  assert.match(step[0].stdout, /3 other/); assert.ok(command.includes('cursor'), command.join(' '));
  assert.equal(step[2]?.status, 0, step[2]?.stderr); for (const name of ['pwa-ios', 'pwa-icons', 'pwa-offline-data', 'pwa-push']) assert.ok(existsSync(join(later, '.agents/skills', name, 'SKILL.md')), name);
  assert.match(step[1].stdout, /npx github:pwalive\/pwa-skills add --agent cursor .*pwa-frameworks/); assert.match(step[1].stdout, /Nothing was changed/); assert.ok(!existsSync(join(later, '.agents/skills/pwa-convert')));
});

test('installed: the offered command also works when the tools were written with a space between them', () => {
  assert.equal(taken.status, 0, `${offer.join(' ')}\n${taken.stderr}`);
  for (const folder of ['.claude', '.agents']) assert.ok(existsSync(join(spaces, folder, 'skills/pwa-push/SKILL.md')), folder);
});

test('installed: the note looks into the real folders', () => {
  assert.ok(!complete.stdout.includes('point to'), 'nothing is missing when all skills are there');
  assert.match(halfway.stdout, /add --agent claude-code,cursor --skill pwa-icons,pwa-offline-data,pwa-push/, 'one of the two tools does not have them');
  assert.match(everywhere.stdout, /pwa-skills add --global --agent claude-code --skill /, 'the command is for the same place');
});

test('own files, other skills and web addresses are three different things', () => {
  for (const skill of skills) {
    const { files, skills: others, links } = needs(skill);
    assert.deepEqual(files, skill.files.filter((path) => path !== 'SKILL.md')); assert.ok(!others.includes(skill.name) && others.every((name) => all.includes(name)), skill.name);
    assert.ok(links.length && links.every((link) => link.startsWith('https://')), `${skill.name} has guides to read`);
  }
  const { files, skills: others, links } = needs(skills.find(({ name }) => name === 'pwa-rescue'));
  assert.deepEqual(files, ['assets/sw.js']); assert.deepEqual(others.sort(), ['pwa-service-worker', 'pwa-updates']); assert.ok(links.includes('https://www.pwa.live/learn/debugging-service-workers/'));
});

for (const { label, names, dir, exported, dist } of selections) test(`one file, ${label}: it describes itself, not the whole project`, () => {
  assert.equal(exported.status, 0, exported.stderr);
  const text = readFileSync(join(dir, 'skills.md'), 'utf8');
  const [intro, ...parts] = text.split(/\n---\n\n(?=# `pwa-)/);
  const lines = outside(text);
  assert.deepEqual(lines.map((line) => /^# `(pwa-[a-z-]+)`: /.exec(line)?.[1]).filter(Boolean), names, 'the parts are the selection');
  if (dist) assert.equal(text, readFileSync(join(ROOT, dist), 'utf8').replace(/\r\n/g, '\n'), `the same as ${dist}`);

  // The introduction: how many, a line for each part, where to start.
  assert.ok(intro.includes(names.length === all.length ? `all ${all.length} PWA Skills` : `${names.length} of the ${all.length} PWA Skills`), 'it says how much is in it');
  const contents = intro.split('\n').filter((line) => /^- `pwa-[a-z-]+`: /.test(line));
  assert.deepEqual(contents.map((line) => /`(.+?)`/.exec(line)[1]), names, 'one line for each part');
  for (const [i, name] of names.entries()) { assert.ok(contents[i].includes(skills.find((skill) => skill.name === name).title)); assert.ok(contents[i].includes(`"${examples[name][0]}"`), `an example of what people say for ${name}`); }
  for (const [, name] of intro.matchAll(/read `([\w-]+)` first/gi)) assert.ok(names.includes(name), `it sends the reader to ${name}, which is not in this file`);
  assert.doesNotMatch(intro, /\n\n- \*\*Anything else/, 'something comes before "anything else"');
  if (names.includes('pwa-rescue')) assert.match(intro, /stuck.*read `pwa-rescue` first/i, 'an emergency has its own way in');
  else if (named(parts.join('\n')).includes('pwa-rescue')) assert.match(intro, /stuck.*emergency for the skill `pwa-rescue`, which is not in this file\. Leave the worker file where it is/, 'an emergency without the skill for it');
  if (names.includes('pwa-start') && names.length > 1) assert.match(intro, /read `pwa-start` first/i);
  assert.equal(text.split(rule).length, 2, 'the rule about the request is there once');

  // Other skills: pointers, never described as parts.
  const missing = named(parts.join('\n')).filter((name) => !names.includes(name));
  const line = intro.split('\n').filter((item) => item.includes('Not in this file:'));
  assert.equal(line.length, missing.length ? 1 : 0, `${missing.length} skills are named but not contained`);
  if (missing.length) { assert.deepEqual(named(line[0]), missing); assert.match(line[0], /npx skills add pwalive\/pwa-skills --skill NAME/); assert.match(line[0], /do not guess what it says/); assert.match(exported.stdout, new RegExp(`points to ${missing.length} others?\\.`)); }
  assert.ok(!/`pwa-manifest` are parts of this file/.test(intro));

  const kinds = ['assets/', 'references/'].filter((kind) => skills.some((skill) => names.includes(skill.name) && skill.files.some((path) => path.startsWith(kind))));
  assert.equal([...intro.matchAll(/A path such as/g)].length, kinds.length, 'an example for each kind of file in it');
  for (const [, path] of intro.matchAll(/A path such as `([^`]+)`/g)) assert.ok(names.some((name) => text.includes(`\n### ${name}/${path}\n`)), `${path} is an example from this file`);

  // Files: templates and longer texts are in the file, scripts are not, and the file says so.
  const headings = lines.filter((item) => /^#{1,6} /.test(item));
  for (const [i, name] of names.entries()) {
    for (const [, local] of parts[i].matchAll(/(?<![\w/.-])((?:assets|references)\/[\w.-]+\.\w+)/g)) assert.ok(headings.includes(`### ${name}/${local}`), `${name} names ${local}`);
    for (const file of skills.find((skill) => skill.name === name).files.filter((item) => item.startsWith('assets/'))) assert.match(parts[i], new RegExp(`### ${name}/${file.replace('.', '\\.')}\\n\\n\`\`\`\\w*\\n\\S`), file);
  }
  assert.ok(!headings.some((item) => /\/scripts\//.test(item)));
  for (const name of SCRIPTS) assert.equal(intro.includes(`| \`${name}\` |`), names.includes(name) || missing.includes(name), `what to do without the script of ${name}`);
  if (SCRIPTS.some((name) => names.includes(name) || missing.includes(name))) assert.match(intro, /scripts are not in this file.*after a yes, because it downloads.*If you cannot run commands, ask the person.*Never report a check that nobody did/i);

  for (const [, link] of outside(text).join('\n').matchAll(/\]\(([^)]+)\)/g)) assert.match(link, /^https:\/\//, 'a link must work without the project');

  // Headings and code blocks.
  assert.equal((text.match(/^\s*```/gm) || []).length % 2, 0);
  let level = 1; for (const item of headings) { const now = /^#+/.exec(item)[0].length; assert.ok(now <= level + 1, `"${item}" jumps from level ${level} to ${now}`); level = now; }
  const files = headings.filter((item) => item.startsWith('### pwa-')); assert.equal(new Set(files).size, files.length);
});

test('one file, offline: what it has, and how to go on without pwa-test', () => {
  const text = readFileSync(join(selections.find(({ label }) => label === 'category offline').dir, 'skills.md'), 'utf8').split('\n---\n')[0];
  assert.match(text, /4 of the 34 PWA Skills/); assert.ok(!/read "?Offline Data"? first/i.test(text));
  assert.match(text, /Not in this file:.*`pwa-test`/); const row = text.split('\n').find((line) => line.startsWith('| `pwa-test` |'));
  assert.match(row, /npx github:pwalive\/pwa-skills offline https:\/\/example\.com\//); assert.match(row, /flight mode/i, 'a way without any script');
  const [, , command, byHand] = row.split(' | ').length === 3 ? ['', ...row.split(' | ')] : assert.fail(row);
  for (const words of ['`--visit menu,contact`', '`--private account`', 'temporary profile', 'gone at the end']) assert.ok(command.includes(words), `the command: ${words}`);
  assert.match(byHand, /open every page twice, because .*first visit.*flight mode/i); assert.match(byHand, /The start page may show the offline page, when it is not saved on purpose/, 'a good site is not called broken');
  assert.match(byHand, /A page that must never be saved, such as the account, must not show its content/, 'and one that saves private pages is not called good');
});

test('one file, a category: it says which file has the rest, in one line', () => {
  for (const { label, dir } of selections) {
    const intro = readFileSync(join(dir, 'skills.md'), 'utf8').split('\n---\n')[0]; const lines = intro.split('\n').filter((line) => line.includes('Nothing here fits?')); const id = /^category (\S+)$/.exec(label)?.[1];
    assert.equal(lines.length, id ? 1 : 0, label); if (!id) continue;
    const others = categories.filter((category) => category.id !== id).map((category) => `pwa-skills-${category.id}.md`);
    assert.deepEqual([...lines[0].matchAll(/`([\w-]+\.md)`: [^`]{10,}\./g)].map(([, name]) => name), others, label); for (const name of others) assert.ok(existsSync(join(ROOT, 'dist', name)), name);
    assert.ok(lines[0].length < 900, `${label}: ${lines[0].length} characters`); assert.match(lines[0], /\]\(https:\/\/github\.com\/pwalive\/pwa-skills\/tree\/main\/dist\)/);
  }
  const offline = readFileSync(join(selections.find(({ label }) => label === 'category offline').dir, 'skills.md'), 'utf8'); assert.match(offline, /`pwa-skills-install\.md`: [^`]*install button/, 'where the install button is');
});
