#!/usr/bin/env node
// Command line for PWA Skills. No packages, no tracking, no network, except for the sites you ask it to check.
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { addSkills, inspect, isUsed, onePerPlace, placeId, readState, removeSkills, why } from '../src/installer.mjs';
import { agents, categories, companions, namedTools, oneFile, readSkills, ROOT, sharedTarget, json } from '../src/library.mjs';
import { describe, isWhole, newer, searchFolder } from '../skills/pwa-audit/scripts/copies.mjs';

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
  account is next to the start page, /account is at the root of the site.
  All options: pwa-skills audit --help, and the same for offline and icons.
  pwa-skills icons logo.svg --background "#1d4ed8" --out public/icons

Options for add and remove:
  --agent claude-code,cursor   for which AI tools (default: the ones found here)
  --global                     for all your projects
  --dry-run                    only show what would happen, also for export
  --force                      also replace or remove what you changed. A folder that
                               it replaces belongs to this command afterwards

More: https://www.pwa.live/projects/pwa-skills/`;

const [command, ...rest] = process.argv.slice(2);
const stop = (text) => { console.error(text); process.exit(1); };
const SCRIPTS = { audit: 'pwa-audit/scripts/pwa-audit.mjs', offline: 'pwa-test/scripts/offline-check.mjs', icons: 'pwa-icons/scripts/make-icons.mjs' };
// In PowerShell, npx gets "account orders" when a person writes account,orders. Left like that, neither page would be checked.
const args = rest.map((value, i) => (['--private', '--visit'].includes(rest[i - 1]) && !value.includes(',') ? value.trim().replace(/\s+/g, ',') : value));
if (SCRIPTS[command]) process.exit(spawnSync(process.execPath, [join(ROOT, 'skills', SCRIPTS[command]), ...args], { stdio: 'inherit' }).status ?? 2);

const SWITCHES = ['global', 'dry-run', 'force', 'json'];
const options = {};
for (let i = 0; i < rest.length; i += 1) {
  const name = rest[i].replace(/^--/, '');
  if (!rest[i].startsWith('--') || ![...SWITCHES, 'agent', 'skill', 'category', 'out'].includes(name)) stop(`I do not know "${rest[i]}". Try: npx github:pwalive/pwa-skills help`);
  if (SWITCHES.includes(name)) options[name] = true;
  else { i += 1; if (!rest[i] || rest[i].startsWith('--') || !rest[i].split(',').some((part) => part.trim())) stop(`--${name} needs a value.`); options[name] = options[name] && name !== 'out' ? `${options[name]},${rest[i]}` : rest[i]; }      // --skill a --skill b means both
}
const list = (value) => (value ? value.split(/[\s,]+/).filter(Boolean) : []);                             // PowerShell gives npx "a b" for a,b
const known = (names, all, what) => { for (const name of names) if (!all.includes(name)) stop(`There is no ${what} "${name}". Choose from: ${all.join(', ')}`); return names; };

/** `more` are names that are fine too: skills of an earlier release. */
function chosen(more = []) {
  const skills = readSkills();
  const names = known(list(options.skill), [...skills.map(({ name }) => name), ...more], 'skill');
  const groups = known(list(options.category), categories.map(({ id }) => id), 'category');
  return names.length || groups.length ? skills.filter((skill) => names.includes(skill.name) || groups.includes(skill.category)) : skills;
}

/** A command that people can copy, for the same place as this one. */
const commandFor = (what, { agent = list(options.agent), category = [], skill = [] }) => ['npx github:pwalive/pwa-skills', what, options.global && '--global', ...Object.entries({ agent, category, skill }).map(([name, values]) => values.length && `--${name} ${values.join(',')}`)].filter(Boolean).join(' ');

const base = () => (options.global ? homedir() : process.cwd());
const placeOf = (agent) => (options.global ? agent.global && join(homedir(), agent.global.replace(/^~\//, '')) : resolve(agent.project));
const toolName = ({ id, name }) => (id === 'universal' ? 'most other AI tools' : name);
const isEmpty = (folder) => { try { return !readdirSync(folder).length; } catch { return false; } };
/** The folders to use. Many tools share .agents/skills, so two tools can mean one folder. `used`: without --agent also every other folder in which this command installed something. */
function targets(used = false) {
  let ids = known(list(options.agent), agents.map(({ id }) => id), 'AI tool');
  if (!ids.length) {
    ids = agents.filter((agent) => {
      const path = options.global ? agent.global?.replace('~/', '') : agent.project;
      return path && !path.startsWith('.agents/') && existsSync(join(base(), path.split('/')[0] === '.config' ? path : path.split('/')[0]));
    }).map(({ id }) => id).filter((id) => id !== 'universal' && !['data', 'agent'].includes(agents.find((agent) => agent.id === id).project.split('/')[0]));
    if (!ids.length) ids.push('claude-code');                      // it does not read the shared folder
    ids.push(options.global ? 'codex' : 'universal');
  }
  const folders = new Map();
  for (const id of ids) {
    const agent = agents.find((item) => item.id === id);
    if (options.global && !agent.global) stop(`${agent.name} has no folder for all projects. Leave out --global.`);
    const path = placeOf(agent);
    folders.set(path, [...(folders.get(path) || []), toolName(agent)]);
  }
  if (used && !options.agent) for (const agent of agents) { const path = placeOf(agent); if (path && !folders.has(path) && isUsed(path)) folders.set(path, [toolName(agent)]); }
  return onePerPlace(folders, base());
}

const { version } = json('package.json');
const how = () => ({ base: base(), version, dry: options['dry-run'], force: options.force });

function add() {
  const skills = chosen();
  let kept = 0; let failed = 0;
  for (const [folder, names] of targets()) {
    console.log(`${folder}  (${names.join(', ')})`);
    const result = addSkills(folder, skills, { ...how(), all: !options.skill && !options.category, toRemove: (name) => commandFor('remove', { skill: [name] }) });
    kept += result.kept; failed += result.failed;
  }
  if (failed) process.exitCode = 1;
  const end = failed ? `Not everything worked. ${failed === 1 ? 'The reason is' : `The ${failed} reasons are`} above.` : 'Done. Start a new chat with your AI tool and ask, for example: "Make this site a PWA."';
  console.log(options['dry-run'] ? '\nNothing was changed.' : `\n${end}${kept ? `\n${kept} ${kept === 1 ? 'skill was' : 'skills were'} kept as before.` : ''}`);
  if (!failed) tellCompanions();
}

/** The chosen skills point to others. Names those that are not here, with the command to add them. It never adds one by itself. */
function tellCompanions() {
  const folders = [...targets().keys()];
  const missing = companions(chosen()).filter(({ name }) => folders.some((folder) => !existsSync(join(folder, name, 'SKILL.md'))));
  if (!missing.length) return;
  const groups = categories.filter(({ id }) => readSkills().every((skill) => skill.category !== id || missing.some(({ name }) => name === skill.name)));
  const single = missing.filter(({ category }) => !groups.some(({ id }) => id === category));
  const command = commandFor('add', { category: groups.map(({ id }) => id), skill: single.map(({ name }) => name) });
  console.log(`\nThese skills also point to ${missing.length} other ${missing.length === 1 ? 'skill that is' : 'skills that are'} not installed here. To add ${missing.length === 1 ? 'it' : 'them'}, if you want:\n  ${command}`);
}

function remove() {
  const places = targets(true); const folders = [...places.keys()];
  const now = readSkills().map(({ name }) => name);
  const ours = folders.flatMap((folder) => Object.keys(readState(folder, version).skills));
  const retired = ours.filter((name) => !now.includes(name));                                    // skills that this version no longer has
  const names = new Set([...chosen(retired).map(({ name }) => name), ...(options.skill || options.category ? list(options.skill) : retired)]);
  let seen = 0; let failed = 0; const met = new Set(); const empty = [];
  for (const [folder, tools] of places) {
    let head = `${folder}  (${tools.join(', ')})`; const tell = (to) => (text) => { if (head) console.log(head); head = ''; to(text); };      // only when there is something to say
    const result = removeSkills(folder, names, { ...how(), say: tell(console.log), fail: tell(console.error) }); seen += result.seen; failed += result.failed; result.names.forEach((name) => met.add(name));
    if (!options['dry-run'] && result.seen > result.kept + result.failed && isEmpty(folder)) empty.push(folder);
    const others = options.agent && result.seen > result.kept + result.failed ? agents.filter((agent) => agent.id !== 'universal' && placeOf(agent) && placeId(placeOf(agent), base()) === placeId(folder, base()) && !list(options.agent).includes(agent.id)).length : 0;
    if (others && !list(options.agent).includes('universal')) console.log(`  shared   ${others} other AI ${others === 1 ? 'tool uses' : 'tools use'} this folder too, so what is removed here is gone for ${others === 1 ? 'it' : 'them'} as well.${options.global ? '' : ' The list: npx github:pwalive/pwa-skills agents'}`);
  }
  if (failed) process.exitCode = 1;
  const absent = list(options.skill).filter((name) => !met.has(name));
  const ask = `To see what is installed: ${commandFor('outdated', { agent: [] })}`; const where = options.agent ? `in ${folders.join(', ')}` : 'here'; const elsewhere = () => agents.some((agent) => placeOf(agent) && isUsed(placeOf(agent)));
  if (!failed && !seen && !ours.length) console.log(elsewhere() ? `This command installed nothing ${where}. ${ask}` : 'There is nothing here that this command installed.');
  else if (!failed && (absent.length || !seen)) console.log(`${absent.length ? `Not installed ${where} with this command: ${absent.join(', ')}.` : `None of these skills was installed ${where} with this command.`} ${ask}`);
  if (empty.length) console.log(`\nEmpty now: ${empty.join(', ')}\nI leave ${empty.length === 1 ? 'this folder' : 'these folders'}, because a link or another AI tool can need ${empty.length === 1 ? 'it' : 'them'}. If not, you can delete ${empty.length === 1 ? 'it' : 'them'}.`);
  if (options['dry-run']) console.log('\nNothing was changed.');
}

/** Every folder with skills: what is installed there by version, and what is wrong with it. Two folders can be links to the same place. */
function installed() {
  const all = readSkills().map(({ name }) => name); const places = new Map(); const found = new Map(); const unreadable = [];
  for (const agent of agents) {
    const path = placeOf(agent); const folder = options.global ? agent.global : agent.project;
    if (!path || !existsSync(path)) continue;
    if (places.has(folder)) places.get(folder).tools.push(agent.id); else places.set(folder, { folder, path, tools: [agent.id], ...inspect(path, version) });
  }
  for (const place of places.values()) for (const name of all) {
    const path = join(place.path, name); const file = join(path, 'SKILL.md');
    let text; try { text = readFileSync(file, 'utf8'); } catch (error) { if (!['ENOENT', 'ENOTDIR'].includes(error.code)) unreadable.push({ place, name, reason: why(error) }); continue; }
    const from = /^\s+version:\s*"?(\d+\.\d+\.\d+)/m.exec(text)?.[1];
    if (!from) continue;
    const link = [path, place.path].some((at) => lstatSync(at).isSymbolicLink());                // the real folder counts, not a link to it
    if (!link || !found.has(realpathSync(file))) found.set(realpathSync(file), { place, name, from, old: newer(version, from), whose: place.problem ? 'unknown' : place.whose(name) });
  }
  const groups = new Map(); const problems = [];
  for (const place of [...places.values()].sort((a, b) => a.folder.localeCompare(b.folder))) {
    const { folder, path, tools, problem, broken, busy, stopped } = place;
    const here = [...found.values()].filter((item) => item.place === place); const which = (test) => here.filter(test).map(({ name }) => name);
    const agent = [['universal', 'codex'].find((id) => tools.includes(id)) ?? tools[0]];         // one of the tools that use this folder
    const some = (names) => (all.every((name) => existsSync(join(path, name))) && !which(({ whose }) => whose === 'stopped').length ? [] : names);      // no names when all skills are there: add brings nothing new
    const update = commandFor('add', { agent, skill: some(which(({ old, whose }) => old && whose === 'ours')) });
    for (const { name, from, old, whose } of here) {
      const key = `${folder} ${from} ${old && whose}`; const command = { ours: update, yours: `npx skills update${options.global ? ' --global' : ''}` }[old && whose] ?? null;
      if (!groups.has(key)) groups.set(key, { folder, version: from, command, skills: 0, latest: version, old, changed: old && whose === 'changed', names: [] });
      const group = groups.get(key); group.skills += 1; group.names.push(name);
    }
    const tell = (text, command) => problems.push({ folder, text, command: command || null });
    if (broken && here.length) tell(`${broken}, so nobody can tell what you changed here, and add and remove change nothing. Give that file another name, then run this. It keeps every skill that is not the same as the new one. With --force it replaces them, and your changes in them are lost:`, commandFor('add', { agent, skill: which(() => true) }));
    else if (problem) tell(problem);
    const closed = unreadable.filter((item) => item.place === place);
    if (closed.length === all.length) tell(`Nothing here can be read (${closed[0].reason}), so I cannot say what is installed.`);
    else for (const reason of new Set(closed.map((item) => item.reason))) tell(`${closed.filter((item) => item.reason === reason).map(({ name }) => name).join(', ')}: SKILL.md cannot be read (${reason}), so I cannot say how old it is.`);
    if (busy) tell('Another run of this command is at work here. Ask again in a moment.');
    for (const what of ['add', 'remove']) {
      const names = stopped.filter(({ removing }) => removing === (what === 'remove')).map(({ name }) => name); const known = names.filter((name) => all.includes(name));
      if (names.length) tell(`An earlier run was stopped half way: ${names.join(', ')}. ${known.length ? 'This command finishes it, or says what is wrong:' : 'The next add or remove in this folder finishes it, or says what is wrong.'}`, known.length && commandFor(what, { agent, skill: known }));
    }
    const gone = place.names.filter((name) => all.includes(name) && !existsSync(join(path, name, 'SKILL.md')) && !closed.some((item) => item.name === name) && place.whose(name) !== 'stopped');
    if (gone.length) tell(`${gone.join(', ')}: SKILL.md is gone, so the AI cannot use ${gone.length === 1 ? 'this skill' : 'these skills'}. You do not want ${gone.length === 1 ? 'it' : 'them'} any more? Use remove. This puts everything back as we deliver it, and your changes there are lost:`, `${commandFor('add', { agent, skill: gone })} --force`);
    const retired = place.names.filter((name) => !all.includes(name));
    if (retired.length) tell(`This version no longer has ${retired.join(', ')}. To delete what you do not need:`, commandFor('remove', { agent, skill: retired }));
  }
  return { skills: [...groups.values()].sort((a, b) => a.folder.localeCompare(b.folder) || a.changed - b.changed), problems, open: unreadable.length > 0 || [...places.values()].some((place) => place.stopped.length) };
}

/** Who put a skill there that is not in our record? Nobody can tell, so it says both ways. */
const howTo = (command) => (command.startsWith('npx skills') ? [`      Added with npx skills? Update with: ${command}`, `      Copied by hand? Copy the new folders from: https://github.com/pwalive/pwa-skills/tree/v${version}/skills`] : [`      Update with: ${command}`]);

function outdated() {
  const { skills, problems, open } = installed();
  const { copies, notSearched } = options.global ? { copies: [], notSearched: null } : searchFolder('.');
  if (options.json) console.log(JSON.stringify({ version, skills, problems, copies, notSearched }, null, 2));
  else {
    console.log(`Compared with PWA Skills ${version}. Nothing was changed.\n\nInstalled skills`);
    const lines = skills.flatMap(({ folder, version: from, old, changed, names, command }, i) => [
      `${old ? 'OLD ' : 'OK  '}  ${folder}  ${names.length} ${names.length === 1 ? 'skill' : 'skills'} from ${from}`,
      ...(changed ? [`      You changed ${names.length === 1 ? 'it' : 'them'}, so add keeps your text. Compare with the new one and take over what you want. Copy the line "version" too, then it counts as current:`, ...names.map((name) => `      https://github.com/pwalive/pwa-skills/tree/v${version}/skills/${name}`)] : []),
      ...(command && !skills.slice(i + 1).some((next) => next.folder === folder && next.command === command) ? howTo(command) : []),      // once for a folder
    ]);
    for (const { folder, text, command } of problems) lines.push(`NOTE  ${folder}  ${text}`, ...(command ? [`      ${command}`] : []));
    console.log(lines.join('\n') || 'None were found.');
    if (!options.global) console.log(`\nFiles copied from them into your project\n${describe(copies, notSearched)}`);
  }
  process.exitCode = open || (notSearched && !isWhole(notSearched)) || [...skills, ...copies].some((item) => item.old) ? 1 : 0;           // a skill that you changed can be old too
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
  agents() {
    const line = ({ id, name, project }) => `${id.padEnd(18)} ${name.padEnd(24)} ${project}`;
    console.log(`${namedTools.map(line).join('\n')}\n\n${namedTools.length} named AI tools: we know their folder. It does not mean that each one was tested.\nOne shared target, for tools that are not on this list:\n${line(sharedTarget)}`);
  },
  export() {
    const skills = chosen();
    const text = oneFile(skills);
    if (!options.out) { process.stdout.write(text); return; }
    if (statSync(options.out, { throwIfNoEntry: false })?.isDirectory()) stop(`${options.out} is a folder. Name a file in it, for example ${join(options.out, 'pwa-skills.md')}`);
    if (existsSync(options.out) && !options.force) stop(`${options.out} exists already. Use --force to replace it.`);
    const size = `${options.out}: ${Math.round(text.length / 1024)} KB.`;
    if (options['dry-run']) console.log(`${size}\n\nNothing was changed.`);
    else {
      try { mkdirSync(dirname(resolve(options.out)), { recursive: true }); writeFileSync(options.out, text); } catch (error) { stop(`${options.out} could not be written (${error.code}).`); }
      console.log(`${size} Upload it to your AI chat, or paste it.`);
    }
    const others = companions(skills).length;
    if (others) console.log(`It has ${skills.length} of ${readSkills().length} skills and points to ${others} ${others === 1 ? 'other' : 'others'}. The file names them and says how to get them.`);
  },
  help() { console.log(HELP); },
};
commands['--help'] = commands['-h'] = commands.help;
if (command && !commands[command]) stop(`I do not know "${command}".\n\n${HELP}`);
const USES = { list: ['skill', 'category', 'json'], add: ['agent', 'skill', 'category', 'global', 'dry-run', 'force'], remove: ['agent', 'skill', 'category', 'global', 'dry-run', 'force'], outdated: ['global', 'json'], agents: [], export: ['skill', 'category', 'out', 'dry-run', 'force'] };
const unused = Object.keys(options).filter((name) => USES[command] && !USES[command].includes(name));
if (unused.length) {
  known(list(options.agent), agents.map(({ id }) => id), 'AI tool'); chosen();                     // a wrong name is an error here too
  console.error(`${command} does not use ${unused.map((name) => `--${name}`).join(', ')}, so this is the answer without ${unused.length === 1 ? 'it' : 'them'}.`);
}
commands[command || 'help']();
