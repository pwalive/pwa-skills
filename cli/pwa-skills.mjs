#!/usr/bin/env node
// Command line for PWA Skills. No packages, no tracking, no network, except for the sites you ask it to check.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { agents, categories, filesIn, oneFile, readSkills, ROOT, json } from '../src/library.mjs';
import { copiesInFolder, describe, newer } from '../skills/pwa-audit/scripts/copies.mjs';

const HELP = `PWA Skills ${json('package.json').version}

  pwa-skills list                          all skills by category
  pwa-skills add                           install all skills in this project
  pwa-skills add --category offline        only some categories
  pwa-skills add --skill pwa-push,pwa-ios  only some skills
  pwa-skills remove                        remove them again
  pwa-skills outdated                      what is out of date here: skills, and code copied from them
  pwa-skills agents                        the AI tools it knows, and their folders
  pwa-skills export --out pwa-skills.md    one file for any AI chat

  pwa-skills audit https://example.com/    check a site or a build folder, with a score
  pwa-skills audit ./dist --source ./src   name the file and line in the code
  pwa-skills offline https://example.com/  test in a real browser what works offline
  Both take --private account,orders for pages that belong to one person.
  pwa-skills icons logo.svg --background "#1d4ed8" --out public/icons

Options for add and remove:
  --agent claude-code,cursor   for which AI tools (default: the ones found here)
  --global                     for all your projects
  --dry-run                    only show what would happen
  --force                      also replace or remove files that you changed

More: https://www.pwa.live/projects/pwa-skills/`;

const [command, ...rest] = process.argv.slice(2);
const stop = (text) => { console.error(text); process.exit(1); };
const SCRIPTS = { audit: 'pwa-audit/scripts/pwa-audit.mjs', offline: 'pwa-test/scripts/offline-check.mjs', icons: 'pwa-icons/scripts/make-icons.mjs' };
if (SCRIPTS[command]) process.exit(spawnSync(process.execPath, [join(ROOT, 'skills', SCRIPTS[command]), ...rest], { stdio: 'inherit' }).status ?? 2);

const SWITCHES = ['global', 'dry-run', 'force', 'json'];
const options = {};
for (let i = 0; i < rest.length; i += 1) {
  const name = rest[i].replace(/^--/, '');
  if (!rest[i].startsWith('--') || ![...SWITCHES, 'agent', 'skill', 'category', 'out'].includes(name)) stop(`I do not know "${rest[i]}". Try: pwa-skills help`);
  if (SWITCHES.includes(name)) options[name] = true;
  else { i += 1; if (!rest[i] || rest[i].startsWith('--')) stop(`--${name} needs a value.`); options[name] = rest[i]; }
}
const list = (value) => (value ? value.split(',').map((part) => part.trim()).filter(Boolean) : []);
const known = (names, all, what) => { for (const name of names) if (!all.includes(name)) stop(`There is no ${what} "${name}". Choose from: ${all.join(', ')}`); return names; };

function chosen() {
  const skills = readSkills();
  const names = known(list(options.skill), skills.map(({ name }) => name), 'skill');
  const groups = known(list(options.category), categories.map(({ id }) => id), 'category');
  return names.length || groups.length ? skills.filter((skill) => names.includes(skill.name) || groups.includes(skill.category)) : skills;
}

/** The folders to use. Many tools share .agents/skills, so two tools can mean one folder. */
function targets() {
  let ids = known(list(options.agent), agents.map(({ id }) => id), 'AI tool');
  if (!ids.length) {
    const base = options.global ? homedir() : process.cwd();
    ids = agents.filter((agent) => {
      const path = options.global ? agent.global?.replace('~/', '') : agent.project;
      return path && !path.startsWith('.agents/') && existsSync(join(base, path.split('/')[0] === '.config' ? path : path.split('/')[0]));
    }).map(({ id }) => id).filter((id) => id !== 'universal' && !['data', 'agent'].includes(agents.find((agent) => agent.id === id).project.split('/')[0]));
    if (!ids.length) ids.push('claude-code');                      // it does not read the shared folder
    ids.push(options.global ? 'codex' : 'universal');
  }
  const folders = new Map();
  for (const id of ids) {
    const agent = agents.find((item) => item.id === id);
    if (options.global && !agent.global) stop(`${agent.name} has no folder for all projects. Leave out --global.`);
    const path = options.global ? join(homedir(), agent.global.replace(/^~\//, '')) : resolve(agent.project);
    folders.set(path, [...(folders.get(path) || []), id === 'universal' ? 'most other AI tools' : agent.name]);
  }
  return folders;
}

const hash = (path) => createHash('sha256').update(readFileSync(path, 'utf8').replace(/\r\n/g, '\n')).digest('hex').slice(0, 16);
const STATE = '.pwa-skills.json';
const readState = (folder) => { try { return JSON.parse(readFileSync(join(folder, STATE), 'utf8')); } catch { return { skills: {} }; } };
const writeState = (folder, state) => { if (Object.keys(state.skills).length) writeFileSync(join(folder, STATE), `${JSON.stringify(state, null, 2)}\n`); else rmSync(join(folder, STATE), { force: true }); };
const print = (folder) => Object.fromEntries(filesIn(folder).map((path) => [path.slice(folder.length + 1).replaceAll('\\', '/'), hash(path)]));
/** True when the folder is exactly what this command wrote earlier. */
const untouched = (folder, saved) => saved && JSON.stringify(print(folder)) === JSON.stringify(saved);

function add() {
  const skills = chosen();
  let kept = 0;
  for (const [folder, names] of targets()) {
    const state = readState(folder);
    console.log(`${folder}  (${names.join(', ')})`);
    for (const skill of skills) {
      const to = join(folder, skill.name);
      const there = existsSync(to);
      const same = there && JSON.stringify(print(to)) === JSON.stringify(print(skill.folder));
      if (there && !same && !options.force && !untouched(to, state.skills[skill.name])) { console.log(`  kept     ${skill.name}: ${state.skills[skill.name] ? 'you changed it' : 'it was not installed with this command, so it may hold your changes'}. Use --force to replace it.`); kept += 1; continue; }
      console.log(`  ${same ? 'same    ' : there ? 'updated ' : 'added   '} ${skill.name}`);
      if (options['dry-run']) continue;
      if (!same) { mkdirSync(folder, { recursive: true }); if (there) rmSync(to, { recursive: true }); cpSync(skill.folder, to, { recursive: true }); }
      state.skills[skill.name] = print(to);
    }
    if (!options['dry-run']) writeState(folder, { version: json('package.json').version, source: 'https://github.com/pwalive/pwa-skills', skills: state.skills });
  }
  console.log(options['dry-run'] ? '\nNothing was changed.' : `\nDone. Start a new chat with your AI tool and ask, for example: "Make this site a PWA."${kept ? `\n${kept} ${kept === 1 ? 'skill was' : 'skills were'} kept as before.` : ''}`);
}

function remove() {
  const names = new Set(chosen().map(({ name }) => name));
  for (const [folder] of targets()) {
    const state = readState(folder);
    for (const name of Object.keys(state.skills).filter((item) => names.has(item))) {
      const path = join(folder, name);
      if (existsSync(path) && !options.force && !untouched(path, state.skills[name])) { console.log(`  kept     ${name}: you changed it. Use --force to remove it.`); continue; }
      console.log(`  removed  ${path}`);
      if (options['dry-run']) continue;
      rmSync(path, { recursive: true, force: true });
      delete state.skills[name];
    }
    if (!options['dry-run'] && existsSync(folder)) writeState(folder, state);
  }
}

/** Installed skills by folder and version. Two folders can be links to the same place. */
function installed() {
  const folders = new Map();
  for (const agent of agents) {
    const folder = options.global ? agent.global && join(homedir(), agent.global.replace(/^~\//, '')) : resolve(agent.project);
    if (!folder || !existsSync(folder)) continue;
    const state = readState(folder);
    for (const { name } of readSkills()) {
      const path = join(folder, name, 'SKILL.md');
      if (!existsSync(path)) continue;
      const version = /^\s+version:\s*"?(\d+\.\d+\.\d+)/m.exec(readFileSync(path, 'utf8'))?.[1];
      if (version) folders.set(realpathSync(path), { folder: options.global ? agent.global : agent.project, version, command: state.skills[name] ? 'npx github:pwalive/pwa-skills add' : 'npx skills update' });
    }
  }
  const groups = new Map();
  for (const { folder, version, command } of folders.values()) { const key = `${folder} ${version} ${command}`; groups.set(key, { folder, version, command, skills: (groups.get(key)?.skills || 0) + 1 }); }
  return [...groups.values()].sort((a, b) => a.folder.localeCompare(b.folder));
}

function outdated() {
  const { version } = json('package.json');
  const skills = installed().map((group) => ({ ...group, latest: version, old: newer(version, group.version) }));
  const copies = options.global ? [] : copiesInFolder('.');
  if (options.json) console.log(JSON.stringify({ version, skills, copies }, null, 2));
  else {
    const flag = options.global ? ' --global' : '';
    console.log(`Compared with PWA Skills ${version}. Nothing was changed.\n\nInstalled skills`);
    console.log(skills.map((group) => `${group.old ? 'OLD ' : 'OK  '}  ${group.folder}  ${group.skills} ${group.skills === 1 ? 'skill' : 'skills'} from ${group.version}${group.old ? `\n      Update with: ${group.command}${flag}` : ''}`).join('\n') || 'None were found.');
    if (!options.global) console.log(`\nFiles copied from them into your project\n${describe(copies)}`);
  }
  process.exitCode = [...skills, ...copies].some((item) => item.old) ? 1 : 0;
}

const commands = {
  list() {
    const skills = chosen();
    if (options.json) { console.log(JSON.stringify(skills.map(({ name, title, category, description }) => ({ name, title, category, description })), null, 2)); return; }
    for (const { id, title } of categories) {
      const mine = skills.filter(({ category }) => category === id);
      if (mine.length) console.log(`${title}  (--category ${id})\n${mine.map((skill) => `  ${skill.name.padEnd(20)} ${skill.title}`).join('\n')}\n`);
    }
  },
  add, remove, outdated,
  agents() { for (const { id, name, project } of agents) console.log(`${id.padEnd(18)} ${name.padEnd(24)} ${project}`); },
  export() {
    const text = oneFile(chosen());
    if (!options.out) { process.stdout.write(text); return; }
    if (existsSync(options.out) && !options.force) stop(`${options.out} exists already. Use --force to replace it.`);
    mkdirSync(dirname(resolve(options.out)), { recursive: true });
    writeFileSync(options.out, text);
    console.log(`${options.out}: ${Math.round(text.length / 1024)} KB. Upload it to your AI chat, or paste it.`);
  },
  help() { console.log(HELP); },
};
commands['--help'] = commands['-h'] = commands.help;
if (command && !commands[command]) stop(`I do not know "${command}".\n\n${HELP}`);
commands[command || 'help']();
