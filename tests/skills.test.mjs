// The skills themselves: format, links between files, wording that must never slip in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { agents, categories, filesIn, json, readSkills, ROOT } from '../src/library.mjs';

const skills = readSkills();
const names = skills.map(({ name }) => name);
const texts = (skill) => skill.files.filter((file) => file.endsWith('.md')).map((file) => [file, readFileSync(join(skill.folder, file), 'utf8')]);

test('there are skills in every category', () => { for (const { id } of categories) assert.ok(skills.some(({ category }) => category === id), id); });

for (const skill of skills) test(`${skill.name} follows the format`, () => {
  assert.match(skill.name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  assert.ok(skill.name.length <= 64 && skill.folder.replaceAll('\\', '/').endsWith(`/${skill.name}`));
  assert.ok(skill.description.length >= 80 && skill.description.length <= 500, `description has ${skill.description.length} characters`);
  assert.match(skill.description, /\bUse\b/, 'the description must say when to use it');
  assert.ok(!/: |#|^["'[{>|*&!%@`]/.test(skill.description), 'YAML would misread this description');
  assert.equal(skill.license, 'MIT');
  assert.equal(skill.metadata.version, json('package.json').version);
  assert.ok(categories.some(({ id }) => id === skill.category), 'unknown category');
  assert.ok(skill.title, 'no heading');
  assert.ok(skill.body.split('\n').length <= 200, 'too long');
  assert.match(skill.body, /https:\/\/www\.pwa\.live\/|references\//, 'a way to read more');
});

for (const skill of skills) test(`${skill.name} names only files and skills that exist`, () => {
  const mentioned = new Set();
  for (const [file, text] of texts(skill)) {
    for (const [, path] of text.matchAll(/(?<![\w/.-])((?:assets|references|scripts)\/[\w.-]+\.\w+)/g)) { assert.ok(existsSync(join(skill.folder, path)), `${file} names ${path}`); mentioned.add(path); }
    for (const [, name] of text.matchAll(/`(pwa-[a-z-]+[a-z])`/g)) if (!name.startsWith('pwa-asset')) assert.ok(names.includes(name), `${file} names the skill ${name}`);
    assert.equal((text.match(/^\s*```/gm) || []).length % 2, 0, `${file}: a code block is not closed`);
  }
  for (const file of skill.files.filter((path) => path !== 'SKILL.md' && !/\/(chrome|routes)\.mjs$/.test(path))) assert.ok(mentioned.has(file), `nothing says when to use ${file}`);
});

test('every skill can be found from pwa-start', () => {
  const start = skills.find(({ name }) => name === 'pwa-start').body;
  for (const name of names.filter((item) => item !== 'pwa-start' && !item.startsWith('pwa-for-'))) if (!start.includes(`\`${name}\``)) assert.ok(['pwa-performance', 'pwa-accessibility'].includes(name), name);
});

test('there is an example of what to say for every skill', () => {
  const examples = json('src/examples.json');
  assert.deepEqual(Object.keys(examples).sort(), [...names].sort());
  for (const list of Object.values(examples)) assert.ok(list.length > 0);
});

test('nothing private and no leftovers in any file', () => {
  const skip = /[\\/](node_modules|\.git)[\\/]|\.png$/;
  for (const path of filesIn(ROOT).filter((file) => !skip.test(file) && !file.endsWith('skills.test.mjs'))) {
    const text = readFileSync(path, 'utf8');
    assert.ok(!/[A-Z]:[\\/](Users|Workspace)|\/home\/\w|\/Users\/\w/i.test(text), `${path} contains a folder of someone's computer`);
    assert.ok(!/BEGIN [A-Z ]*PRIVATE KEY|VAPID_PRIVATE_KEY=[\w-]{20}|TODO|FIXME|lorem ipsum/i.test(text), path);
    for (const [address] of text.matchAll(/[\w.+-]+@[\w-]+\.[a-z]{2,}/gi)) assert.match(address, /@(example\.com|pwa\.live|their-domain\.com|v\d|bubblewrap)/, `${path}: ${address}`);
  }
});

test('the two browser drivers are the same', () => assert.equal(readFileSync(join(ROOT, 'skills/pwa-icons/scripts/chrome.mjs'), 'utf8'), readFileSync(join(ROOT, 'skills/pwa-test/scripts/chrome.mjs'), 'utf8')));
test('the audit and the offline check read addresses with the same file', () => assert.equal(readFileSync(join(ROOT, 'skills/pwa-audit/scripts/routes.mjs'), 'utf8'), readFileSync(join(ROOT, 'skills/pwa-test/scripts/routes.mjs'), 'utf8')));

test('generated files are up to date and every script can be read', () => {
  const build = spawnSync(process.execPath, [join(ROOT, 'scripts/build.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(build.status, 0, build.stderr);
  for (const file of filesIn(join(ROOT, 'skills')).filter((path) => /\.m?js$/.test(path))) {
    const text = readFileSync(file, 'utf8');
    const type = /^(import|export) /m.test(text) ? ['--input-type=module'] : ['--input-type=commonjs'];
    const result = spawnSync(process.execPath, ['--check', ...type, '-'], { input: text, encoding: 'utf8' });
    assert.equal(result.status, 0, `${file}\n${result.stderr}`);
  }
});

test('numbers in the texts are right', () => {
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
  for (const [, number] of readme.matchAll(/(\d+) skills\b/gi)) assert.equal(Number(number), skills.length);
  const tools = agents.filter(({ id }) => id !== 'universal').length;
  for (const [, number] of readme.matchAll(/(\d+) AI tools\b/gi)) assert.equal(Number(number), tools);
  assert.equal(json('catalog.json').categories.flatMap((category) => category.skills).length, skills.length);
});

test('the README says how to take the skills out again, and what the offline test really answers', () => {
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8').replace(/\r\n/g, '\n'); assert.match(readme, /^npx github:pwalive\/pwa-skills remove$/m);
  const [, answer] = /npx github:pwalive\/pwa-skills offline [\s\S]*?```text\n([\s\S]*?)```/.exec(readme); assert.match(answer, /^PASS {2}Service worker\n/); assert.match(answer, /\n\n1 of 5 checks failed\.\n$/);
  assert.equal(answer.match(/^(PASS|FAIL) {2}/gm).length, 5);
});

test('an option that a text names is an option of our command or of a script', () => {
  const code = [join(ROOT, 'cli/pwa-skills.mjs'), ...filesIn(join(ROOT, 'skills')).filter((path) => /[\\/]scripts[\\/][\w-]+\.mjs$/.test(path))].map((path) => readFileSync(path, 'utf8')).join('\n');
  for (const path of ['README.md', 'CHANGELOG.md', 'llms.txt', 'docs/guide.md', 'docs/ai-tools.md']) for (const [, option] of readFileSync(join(ROOT, path), 'utf8').matchAll(/(?<![\w-])--([a-z][a-z-]*)(?![\w-]|>)/g)) assert.ok(new RegExp(`--${option}(?![\\w-])`).test(code), `${path} names --${option}, which nothing knows`);
});
