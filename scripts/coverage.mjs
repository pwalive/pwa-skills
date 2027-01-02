#!/usr/bin/env node
// Checks tests/coverage.json: CI runs every test file, every requirement and every skill has a test, every number is right.
//   node scripts/coverage.mjs
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { json, namedTools, readSkills, ROOT } from '../src/library.mjs';
import { TEMPLATES } from '../skills/pwa-audit/scripts/copies.mjs';

export const coverage = () => json('tests/coverage.json');
const read = (path) => (existsSync(join(ROOT, path)) ? readFileSync(join(ROOT, path), 'utf8') : '');
const newer = (a, b) => { const [x, y] = [a, b].map((version) => version.split('.').map(Number)); const i = x.findIndex((part, at) => part !== y[at]); return i >= 0 && x[i] > y[i]; };

/** Playwright is a package, so its test has a command and a job of its own. A pipe hides a failure, unless the job says "shell: bash". */
const runsPlaywright = (command, job, scripts) => /^(?:\w+=\S+ )*npm run test:playwright(?: \| tee \S+)?$/.test(command) && (!command.includes('|') || /^\s*shell: bash$/m.test(job)) && /^node --test (?:--\S+ )*tests\/offline\.test\.mjs$/.test(scripts['test:playwright']);

/** For each job of CI: the groups that it runs, found from the workflows for every push, through the npm scripts, down to scripts/test.mjs. A command with "||" or ";" does not count, because it can hide a failure. */
function jobsInCi() {
  const { scripts } = json('package.json');
  const jobs = [];
  const follow = (groups, command, seen = []) => {
    for (const part of command.split('&&').map((text) => text.trim())) {
      const group = /^node scripts\/test\.mjs (\S+)$/.exec(part)?.[1];
      const name = part === 'npm test' ? 'test' : /^npm run ([\w:-]+)$/.exec(part)?.[1];
      if (group) groups.push(group); else if (scripts[name] && !seen.includes(name)) follow(groups, scripts[name], [...seen, name]);
    }
  };
  const folder = '.github/workflows';
  for (const file of existsSync(join(ROOT, folder)) ? readdirSync(join(ROOT, folder)).filter((name) => /\.ya?ml$/.test(name)) : []) {
    const text = read(`${folder}/${file}`).replace(/\r\n/g, '\n').replace(/(^|\s)#.*$/gm, '');
    if (!/^\s*(push|pull_request)\b/m.test(text)) continue;
    const all = text.split(/^jobs:.*\n/m)[1] || '';
    for (const job of all.split(new RegExp(`^(?=${/^ */.exec(all)[0]}[\\w-]+:)`, 'm'))) {
      if (/continue-on-error:\s*(?:\$\{\{\s*)?true|if:\s*(?:\$\{\{\s*)?false/.test(job)) continue;
      const groups = [];
      const commands = [...job.matchAll(/^\s*(?:- )?run:[ \t]*([^|>\s].*)$/gm)].map(([, command]) => command.trim().replace(/^(["'])(.*)\1$/, '$2'));
      for (const [, block] of job.matchAll(/^\s*(?:- )?run:[ \t]*\|-?\n((?:[ \t]+.*\n?)+)/gm)) commands.push(...block.split('\n').map((line) => line.trim()));
      for (const command of commands) follow(groups, command);
      jobs.push({ groups, playwright: commands.some((command) => runsPlaywright(command, job, scripts)) });
    }
  }
  const local = []; const browser = [];
  follow(local, 'npm test');
  follow(browser, 'npm run test:browser');
  return { jobs, local, browser };
}

/** The files of the project, without packages, links and the folders of tools: .claude can hold installed skills or a second checkout. */
const filesOf = (folder) => readdirSync(join(ROOT, folder), { withFileTypes: true }).flatMap((entry) => {
  const path = folder ? `${folder}/${entry.name}` : entry.name;
  if (entry.isDirectory()) return entry.name === 'node_modules' || (entry.name.startsWith('.') && entry.name !== '.github') ? [] : filesOf(path);
  return entry.isFile() ? [path] : [];
});
/** A test file is known by its name, or because it uses node:test. */
const isTest = (path) => /\.[cm]?[jt]s$/.test(path) && (/\.(?:test|spec)\./.test(path) || /['"]node:test['"]/.test(read(path)));

/** The names of the tests in a file. A part such as \${name} stands for anything. */
function testNames(file) {
  const text = read(`tests/${file}`).replace(/^\s*\/\/.*$/gm, '');
  return [...text.matchAll(/(?<![\w.])(?:test|it)\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`)/g)].map(([, a, b, c]) => (a ?? b ?? c));
}
/** For a name with ${...} this is only a first look. scripts/test.mjs compares with the names of the tests that really ran. */
const isIn = (words, name) => name.includes(words) || (name.includes('${') && name.split(/\$\{[^}]*\}/).map((part) => part.trim()).some((part) => part.length > 4 && words.includes(part)));

/** Everything that is wrong, in plain words. An empty list is good. */
export function problems() {
  const found = [];
  const { groups, open, requirements, skills, pictures } = coverage();
  const tests = filesOf('').filter(isTest);
  const files = tests.filter((path) => path.startsWith('tests/')).map((path) => path.slice(6));
  // What people copy out of a skill is no test of this project.
  for (const path of tests) if (!path.startsWith('tests/') && !/^skills\/[^/]+\/assets\//.test(path)) found.push(`${path} is a test outside of tests/. Nobody runs it. Move it there, and add it to a group of tests/coverage.json.`);
  const listed = Object.values(groups).flatMap((group) => group.files);
  for (const file of files) { const times = listed.filter((name) => name === file).length; if (times !== 1) found.push(`tests/${file} is in ${times || 'no'} ${times > 1 ? 'groups' : 'group'} of tests/coverage.json. ${times ? 'Leave it in one' : 'Nobody runs it. Add it to one'}.`); }
  for (const file of new Set(listed)) if (!files.includes(file)) found.push(`tests/coverage.json names tests/${file}, which does not exist.`);
  const { jobs: inCi, local, browser } = jobsInCi();
  const browserGroups = ['browser', 'worker', 'offline', 'records'];
  for (const name of browserGroups) {
    if (browser.filter((item) => item === name).length !== 1) found.push(`npm run test:browser must run the group "${name}" exactly once.`);
  }
  if (browser.some((name) => !browserGroups.includes(name))) found.push('npm run test:browser must run only the browser groups.');
  for (const [name, group] of Object.entries(groups)) {
    if (!group.files.length) found.push(`The group "${name}" has no test file.`);
    const times = Math.max(0, ...inCi.map(({ groups: inJob }) => inJob.filter((item) => item === name).length));
    if (!times) found.push(`CI does not run the group "${name}".`);
    if (times > 1) found.push(`CI runs the group "${name}" ${times} times in one job.`);
    if (local.filter((item) => item === name).length !== 1) found.push(`npm test must run the group "${name}" exactly once.`);
  }
  if (inCi.some(({ groups: list }) => list.includes('offline') && list.includes('records'))) found.push('CI must run offline and records in separate jobs.');
  if (!inCi.some(({ playwright }) => playwright)) found.push('CI does not run "npm run test:playwright", the test of the Playwright file that people copy, or it would hide a failure.');

  // file: words that must be in the name of a test there
  const proofs = (what, list) => {
    if (!Object.keys(list || {}).length) found.push(`${what} has no test.`);
    for (const [file, words] of Object.entries(list || {})) {
      if (!listed.includes(file)) found.push(`${what}: tests/${file} is in no group.`);
      else if (!words || !testNames(file).some((name) => isIn(words, name))) found.push(`${what}: no test in tests/${file} has "${words}" in its name.`);
    }
  };
  for (const [id, list] of Object.entries(requirements)) { if (open[id]) found.push(`${id} is open and has a test. Take it out of "open".`); proofs(`The requirement ${id}`, list); }
  const { version } = json('package.json');
  for (const [id, release] of Object.entries(open)) if (!newer(release, version)) found.push(`The requirement ${id} has no test. It belongs to ${release}, and this is ${version}.`);
  const names = readSkills().map(({ name }) => name);
  for (const name of names) proofs(`The skill ${name}`, skills[name]);
  for (const name of Object.keys(skills)) if (!names.includes(name)) found.push(`tests/coverage.json names the skill ${name}, which does not exist.`);

  // The numbers that people read. Each text must have at least one, or the check would prove nothing.
  const right = { 'AI tools': namedTools.length, skills: names.length };
  const number = (text, what) => [...text.matchAll(what === 'skills' ? /\b(\d+) skills\b/gi : /\b(\d+) (?:named )?(?:AI )?tools\b/gi)].map(([, value]) => Number(value));
  const compare = (path, text, whats) => { for (const what of whats) { const all = number(text, what); if (!all.length) found.push(`${path} does not say how many ${what} there are.`); for (const value of new Set(all)) if (value !== right[what]) found.push(`${path} says ${value} ${what}. There are ${right[what]}.`); } };
  compare('README.md', read('README.md'), ['AI tools', 'skills']);
  compare('The text for the picture in README.md', /<img[^>]* alt="([^"]*)"/.exec(read('README.md'))?.[1] || '', ['AI tools', 'skills']);
  for (const path of ['docs/ai-tools.md', 'llms.txt']) compare(path, read(path), ['AI tools']);
  const catalog = json('catalog.json');
  if (catalog.aiTools !== right['AI tools']) found.push(`catalog.json says ${catalog.aiTools} AI tools. There are ${right['AI tools']}.`);
  if (catalog.sharedTarget?.id !== 'universal') found.push('catalog.json does not name the shared target.');
  const inCatalog = catalog.categories.flatMap((category) => category.skills).length;
  if (inCatalog !== names.length) found.push(`catalog.json has ${inCatalog} skills. There are ${names.length}.`);

  // The versions that people read. The example of "outdated" in the README names files, and each file has a version of its own.
  const newest = /^## (\d+\.\d+\.\d+)/m.exec(read('CHANGELOG.md'))?.[1];
  if (newest !== version) found.push(`CHANGELOG.md begins with ${newest || 'no version'}. package.json says ${version}.`);
  const named = [...read('README.md').matchAll(/(pwa-[\w-]+\/[\w-]+\.\w+) \d+\.\d+\.\d+, now (\d+\.\d+\.\d+)|\/blob\/v(\d+\.\d+\.\d+)\/skills\/(pwa-[\w-]+)\/assets\/([\w-]+\.\w+)/g)].map(([, id, now, inLink, skill, file]) => [id || `${skill}/${file}`, now || inLink]);
  if (!named.length) found.push('README.md has no example of an old file with its versions.');
  for (const [, id, now] of read('README.md').matchAll(/^OK +\S+ +(pwa-[\w-]+\/[\w-]+\.\w+) (\d+\.\d+\.\d+)$/gm)) named.push([id, now]);
  for (const [id, now] of named) { const latest = TEMPLATES[id]?.versions.at(-1).version; if (now !== latest) found.push(`README.md says that ${id} is now ${now}. ${latest ? `It is ${latest}` : 'We have no such file'}.`); }

  // A program cannot read a picture. A person wrote down what each one says, together with its fingerprint.
  const inFolder = readdirSync(join(ROOT, 'docs/images'));
  for (const file of inFolder.filter((name) => !pictures[name])) found.push(`docs/images/${file} is not in tests/coverage.json. Look at it and write down what it says.`);
  for (const [file, { print, says }] of Object.entries(pictures)) {
    if (!inFolder.includes(file)) { found.push(`tests/coverage.json names docs/images/${file}, which does not exist.`); continue; }
    const now = createHash('sha256').update(readFileSync(join(ROOT, 'docs/images', file))).digest('hex').slice(0, 16);
    if (now !== print) found.push(`docs/images/${file} was changed (${now}). Look at it and write down what it says.`);
    compare(`docs/images/${file}`, says, ['AI tools', 'skills']);
  }
  return found;
}

// The real places are compared: behind a link, such as /var on a Mac, this would otherwise do nothing and look like a success.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const found = problems();
  for (const text of found) console.error(text);
  const open = Object.keys(coverage().open);
  console.log(found.length ? `\n${found.length} ${found.length === 1 ? 'problem' : 'problems'} in tests/coverage.json or in a number.` : `Every test file, requirement, skill and number is covered.${open.length ? ` Still open: ${open.join(', ')}.` : ''}`);
  process.exitCode = found.length ? 1 : 0;
}
