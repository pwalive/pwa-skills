#!/usr/bin/env node
/*
 * Finds files that were copied from PWA Skills into a project, and says which ones are out of date.
 *   node copies.mjs [folder] [--json]      default: the folder you are in
 * It only reads. No packages, no network, Node 20 or newer.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSION = /^\s+version:\s*"([\d.]+)"/m.exec(readFileSync(new URL('../SKILL.md', import.meta.url), 'utf8'))?.[1];
const REPO = 'https://github.com/pwalive/pwa-skills/blob';

/*
 * Every file that people copy. `versions` lists the releases that changed it, the oldest first, with a
 * fingerprint and, from the second one on, what changed. `important: true` is for errors that can hurt people.
 * `sign` recognizes copies from before 1.2.0, which have no mark.
 */
export const TEMPLATES = {
  'pwa-app-features/share-target-sw.js': { sign: 'Receives files shared to the installed app.', versions: [{ version: '1.0.0', hash: 'dedd2a09ec2b75e4' }] },
  'pwa-install-prompt/install.js': { sign: 'An install button that appears only when it can do something.', versions: [{ version: '1.0.0', hash: '836671a4efcaab60' }] },
  'pwa-offline-data/live-connection.js': { sign: 'A WebSocket that comes back by itself, for chats, live orders and shared documents.', versions: [{ version: '1.1.0', hash: 'd9b871e30a0d5dce' }] },
  'pwa-offline-data/outbox.js': { sign: 'Saves changes on the device first and sends them when it can. No packages needed.', versions: [{ version: '1.0.0', hash: 'ff10629073a8b8f2' }] },
  'pwa-push/push-client.js': { sign: 'The page\'s side of web push. From PWA Skills (MIT).', versions: [{ version: '1.0.0', hash: '7a28189cecff999f' }] },
  'pwa-push/push-sw.js': { sign: 'Add this to your service worker. From PWA Skills (MIT).', versions: [{ version: '1.0.0', hash: '13e45bd865ded44a' }] },
  'pwa-push/send.mjs': { sign: 'The server\'s side of web push for Node 20 or newer: npm install web-push', versions: [{ version: '1.0.0', hash: 'cecd055d52e4092a' }] },
  'pwa-rescue/sw.js': { sign: 'Emergency service worker from PWA Skills (MIT).', versions: [{ version: '1.0.0', hash: '7f3e6f58232e5498' }, { version: '1.2.1', hash: '2d5b5fbb8b754b15', what: 'No endless reloads while the browser still holds an old script that registers the worker' }] },
  'pwa-security/session.js': { sign: 'Private data that stays gone after sign-out, also when another tab is still working.', versions: [{ version: '1.0.0', hash: 'a265ab72c447324d' }] },
  'pwa-service-worker/offline.html': { versions: [{ version: '1.0.0', hash: 'bdca09318c730275' }, { version: '1.2.1', hash: '11b9cbb3d43d5045', what: 'It carries the attribute data-offline-fallback, so tests can tell it from a real page in every language.' }] },
  'pwa-service-worker/sw.js': { sign: 'Service worker template from PWA Skills (MIT).', versions: [{ version: '1.0.0', hash: 'bc867ead578073c5' }, { version: '1.2.1', hash: 'd71e9ef711b2aa45', what: 'It no longer saves the start page while installing, which could keep a person\'s name on the device. It checks the HTML fallback for an empty body or a password input. It checks public documents before updating a release and protects saved HTML during visits and background refreshes. Saved scripts and styles work at the first offline start. Apps on one domain have separate caches. Pages that come with "Vary: Cookie" are no longer saved, and nothing behind a "#", which can be a token. First read "Moving from version 1.0.0" in the skill pwa-service-worker.', important: true }] },
  'pwa-test/pwa.spec.js': { sign: 'Playwright tests for a PWA. From PWA Skills (MIT).', versions: [{ version: '1.0.0', hash: '77640b1f8fbdfa56' }, { version: '1.2.1', hash: 'fb27e0e72e57540c', what: 'It passed when the offline page was shown in place of a page that people had opened. Now every page in PAGES needs a sign of its own, and only what the worker saved counts.' }] },
  'pwa-updates/register.js': { sign: 'Registers the service worker and tells people when a new version is ready.', versions: [{ version: '1.0.0', hash: '9304b056bbf3a8d6' }, { version: '1.2.1', hash: 'b6dea2eb3709de3f', what: 'After a sign-out with Clear-Site-Data it no longer reloads the page where the person was, which could also stop the sign-out. The update button also works after somebody said "Cancel" as the browser asked about text that is not sent.' }] },
};

const MARK = /pwa-skills: ([\w-]+\/[\w.-]+) (\d+\.\d+\.\d+)/g;
const lines = (text) => text.replace(/\r\n/g, '\n');
/** The same for a copy with other line ends or without its mark. */
export const fingerprint = (text) => createHash('sha256').update(lines(text).split('\n').filter((line) => !/pwa-skills: [\w-]+\/[\w.-]+ \d/.test(line)).join('\n').trim()).digest('hex').slice(0, 16);
export const newer = (a, b) => { const [x, y] = [a, b].map((version) => version.split('.').map(Number)); for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
const address = (id, version) => { const [skill, file] = id.split('/'); return `${REPO}/v${version}/skills/${skill}/assets/${file}`; };

/** Looks at one file. One worker can hold several of our files, so the answer is a list. */
export function copiesIn(text, templates = TEMPLATES) {
  const found = new Map();
  for (const mark of text.matchAll(MARK)) if (templates[mark[1]] && !found.has(mark[1])) found.set(mark[1], { version: mark[2], at: mark.index });
  for (const [id, { sign, versions }] of Object.entries(templates)) if (sign && !found.has(id) && text.includes(sign)) found.set(id, { version: versions[0].version, at: text.indexOf(sign) });
  const print = found.size === 1 ? fingerprint(text) : '';
  return [...found].map(([id, { version, at }]) => {
    const { versions } = templates[id];
    const latest = versions.at(-1).version;
    const news = versions.filter((item) => newer(item.version, version));
    return {
      id, version, latest, line: text.slice(0, at).split('\n').length,
      old: news.length > 0, important: news.some((item) => item.important), news: news.filter(({ what }) => what).map(({ version: from, what }) => ({ version: from, what })),
      changed: !versions.some((item) => item.hash === print),            // by the person, or it is one part of a larger file
      before: address(id, version), now: address(id, latest),
    };
  });
}

/** For an error that says so. The command uses these words too. */
export const LOCKED = 'no permission, or another program is using it';
const BUILDS = new Set(['dist', 'build', 'out']);
const SKIP = new Set(['node_modules', 'coverage']);
/** The first 20,000 files are always read, so that the answer does not depend on the computer. After them the search ends when ten seconds are over. A larger file is no code: videos can end with .ts too. */
const LIMIT = { files: 20_000, ms: 10_000, bytes: 20 * 2 ** 20 };
/** All copies in a project, and what was not searched. Packages, the installed skills themselves and folders that begin with a dot are left out without a word. */
export function searchFolder(root, templates = TEMPLATES) {
  const copies = []; const folders = []; const large = []; const unreadable = []; const start = Date.now(); let count = 0; let stopped = null;
  const nameOf = (path) => relative(root, path).split(sep).join('/') || '.';
  const attempt = (path, work) => { try { return work(); } catch (error) { if (error.code !== 'ENOENT') unreadable.push({ path: nameOf(path), why: ['EACCES', 'EPERM', 'EBUSY'].includes(error.code) ? LOCKED : `it did not work (${error.code})` }); return []; } };
  const walk = (dir) => {
    for (const entry of attempt(dir, () => readdirSync(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(dir, entry.name);
      if (stopped) return;
      if (entry.isDirectory()) { if (BUILDS.has(entry.name)) folders.push(nameOf(path)); else if (!entry.name.startsWith('.') && !SKIP.has(entry.name) && !existsSync(join(path, 'SKILL.md'))) walk(path); continue; }
      if (!entry.isFile() || !/\.(m?[jt]sx?|cjs|vue|svelte|astro|html)$/.test(entry.name)) continue;
      if (count >= LIMIT.files && Date.now() - start > LIMIT.ms) { stopped = { after: count, at: nameOf(path) }; return; }
      count += 1;
      const [text = ''] = attempt(path, () => { if (statSync(path).size <= LIMIT.bytes) return [readFileSync(path, 'utf8')]; large.push(nameOf(path)); return []; });
      if (/pwa-skills|PWA Skills/.test(text)) for (const copy of copiesIn(text, templates)) copies.push({ file: nameOf(path), ...copy });
    }
  };
  walk(root);
  return { copies, notSearched: { folders, large, unreadable, stopped } };
}
export const copiesInFolder = (root, templates) => searchFolder(root, templates).copies;
/** For the exit code: finished builds and files that are no code are left out on purpose, so they do not count. */
export const isWhole = ({ unreadable, stopped }) => !unreadable.length && !stopped;

/** The answer in words, for this script and for the pwa-skills command. */
export function describe(copies, notSearched = { folders: [], large: [], unreadable: [], stopped: null }) {
  const { folders, large, unreadable, stopped } = notSearched;
  const width = Math.max(...copies.map(({ file, line }) => `${file}:${line}`.length));
  const found = copies.map(({ file, line, id, version, latest, old, changed, news, before, now }) => [
    `${old ? 'OLD ' : 'OK  '}  ${`${file}:${line}`.padEnd(width)}  ${id} ${version}${old ? `, now ${latest}` : ''}`,
    ...(old ? [...news.map((item) => `      ${item.version}: ${item.what}`), changed ? '      You changed it, or it is part of a larger file. Compare these two and carry over only what is new:' : '      You did not change it, so you can replace it with this one:', ...(changed ? [`      ${before}`] : []), `      ${now}`, ...(changed ? [`      Then write the new version into line ${line}: pwa-skills: ${id} ${latest}`] : [])] : []),
  ].join('\n'));
  const names = (all) => `${all.slice(0, 10).join(', ')}${all.length > 10 ? `, and ${all.length - 10} more, which --json names` : ''}`;
  const top = stopped?.at.includes('/') && stopped.at.split('/')[0];
  return [
    ...(copies.length ? found : [isWhole(notSearched) ? 'None were found.' : 'None were found in the part that I searched.']),
    ...unreadable.map(({ path, why }) => `NOTE  ${path}  cannot be read: ${why}.`),
    ...(folders.length ? [`Not searched: ${names(folders)}. To look there, run this in that folder.`] : []),
    ...(large.length ? [`Not searched, because files over 20 MB are no code: ${names(large)}.`] : []),
    ...(stopped ? [`Not searched: everything from ${stopped.at} on, because I stopped after ${stopped.after.toLocaleString('en-US')} code files. To look there, run this in ${top ? `${top}, and in each folder beside it that comes later in the alphabet` : 'each folder that comes later in the alphabet'}.`] : []),
  ].join('\n');
}

const HELP = `Give the folder of a project, or nothing for the folder you are in, and then:
  --json   the data
  --help   this list

Exit code: 0 all current, 1 something is out of date or was not reached, 2 the check could not run.`;
const run = (() => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (run) {
  const args = process.argv.slice(2);
  const [root = '.', another] = args.filter((arg) => !arg.startsWith('--'));
  const unknown = args.find((arg) => arg.startsWith('--') && arg !== '--json');
  try {
    if (args.some((arg) => ['--help', '-h'].includes(arg))) { console.log(HELP); process.exit(0); }
    if (unknown) throw new Error(`I do not know "${unknown}".\n\n${HELP}`);
    if (another) throw new Error(`Only one folder at a time, not also "${another}".`);
    if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`${root} is not a folder.`);
    const { copies, notSearched } = searchFolder(root);
    const none = notSearched.unreadable.find(({ path }) => path === '.');
    if (none) throw new Error(`${root} cannot be read: ${none.why}. Nothing was searched.`);
    console.log(args.includes('--json') ? JSON.stringify({ version: VERSION, copies, notSearched }, null, 2) : `${describe(copies, notSearched)}\n\nCompared with PWA Skills ${VERSION}. For the newest one: npx github:pwalive/pwa-skills outdated`);
    process.exitCode = copies.some(({ old }) => old) || !isWhole(notSearched) ? 1 : 0;
  } catch (error) { console.error(error.message); process.exitCode = 2; }
}
