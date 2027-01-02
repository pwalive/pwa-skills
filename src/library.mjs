// Reads the skills in this package. Used by the command, the build and the tests.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const json = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
export const agents = json('src/agents.json');
export const categories = json('src/categories.json');
/** The one place that says what counts as an AI tool: a tool with a name and a known folder. The shared folder is a target, not a tool. */
export const sharedTarget = agents.find(({ id }) => id === 'universal');
export const namedTools = agents.filter((agent) => agent !== sharedTarget);
/** What a request allows. The build writes it into every skill, right after the heading, and once into every export. */
export const requestRule = readFileSync(join(ROOT, 'src/request-rule.md'), 'utf8').trim();

/** For a skill that is installed without the ones it points to. An export says it in its introduction. */
export const missingRule = '**A skill named here is not installed?** Say so, and do not guess what it says. After a yes, `npx skills add pwalive/pwa-skills --skill NAME` adds it.';

/** Puts both under the main heading, or renews them there. */
export const withRule = (text) => text.replace(/^(# .+\n\n)(?:\*\*The request decides\.\*\* .*\n\n)?(?:\*\*A skill named here is not installed\?\*\* .*\n\n)?/m, (_, heading) => `${heading}${requestRule}\n\n${missingRule}\n\n`);

export function filesIn(folder) {
  return readdirSync(folder).sort().flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? filesIn(path) : [path];
  });
}

/** Reads the simple front matter that the skills use: plain values and one level of metadata. */
export function readSkill(name) {
  const folder = join(ROOT, 'skills', name);
  const text = readFileSync(join(folder, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
  const found = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  if (!found) throw new Error(`${name}: SKILL.md has no front matter`);
  const head = { metadata: {} };
  for (const line of found[1].split('\n')) {
    const part = /^(\s*)([\w-]+):\s*(.*)$/.exec(line);
    if (!part) throw new Error(`${name}: cannot read the line "${line}"`);
    const value = part[3].replace(/^"(.*)"$/, '$1');
    if (part[1]) head.metadata[part[2]] = value; else if (part[2] !== 'metadata') head[part[2]] = value;
  }
  const files = filesIn(folder).map((path) => relative(folder, path).split(sep).join('/'));
  return { ...head, category: head.metadata.category, title: /^# (.+)$/m.exec(found[2])?.[1], body: found[2].trim(), files, folder };
}

export function readSkills() {
  const order = categories.map(({ id }) => id);
  const first = ['pwa-start'];
  return readdirSync(join(ROOT, 'skills')).map(readSkill)
    .sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category) || first.includes(b.name) - first.includes(a.name) || a.name.localeCompare(b.name));
}

/** Three different things: files that the skill has with it, other skills that it only points to, and web addresses to read more. */
export function needs(skill) {
  const text = [skill.body, ...skill.files.filter((path) => path.startsWith('references/')).map((path) => readFileSync(join(skill.folder, path), 'utf8'))].join('\n');
  const known = readdirSync(join(ROOT, 'skills'));
  return {
    files: skill.files.filter((path) => path !== 'SKILL.md'),
    skills: known.filter((name) => name !== skill.name && (text.includes(`\`${name}\``) || (name.startsWith('pwa-for-') && text.includes('`pwa-for-...`')))),
    links: [...new Set([...text.matchAll(/\]\((https:[^)]+)\)/g)].map(([, link]) => link))],
  };
}
/** Skills that a selection points to, but that are not part of it. They stay a choice of the person. */
export function companions(skills) {
  const named = new Set(skills.flatMap((skill) => needs(skill).skills));
  return readSkills().filter(({ name }) => named.has(name) && !skills.some((skill) => skill.name === name));
}

const REPO = 'https://github.com/pwalive/pwa-skills';
/** An export has no scripts. For each skill with one: the command for a computer with what it does there, and the way without it. */
const WITHOUT_SCRIPTS = {
  'pwa-audit': ['`npx github:pwalive/pwa-skills audit https://example.com/`. The check writes no file', 'The [PWA checker](https://www.pwa.live/tools/pwa-checker/) in a browser'],
  'pwa-test': ['`npx github:pwalive/pwa-skills offline https://example.com/`, with Chrome or Edge. Add `--visit menu,contact` for pages that must open offline, and `--private account` for pages that must never be saved. It opens the site in a browser with an empty, temporary profile, which is gone at the end', 'By hand: open every page twice, because the first page of a first visit is often not saved yet. Turn on flight mode, close the app, open them again. Each one must show its own content, not the offline page, with two exceptions. The start page may show the offline page, when it is not saved on purpose. A page that must never be saved, such as the account, must not show its content'],
  'pwa-icons': ['`npx github:pwalive/pwa-skills icons logo.svg --background "#1d4ed8" --out icons`, with Chrome or Edge. It writes the pictures into the folder `icons` and replaces files with the same names', 'The [icon generator](https://www.pwa.live/tools/icon-generator/) in a browser'],
  'pwa-push': [`[make-keys.mjs](${REPO}/blob/main/skills/pwa-push/scripts/make-keys.mjs), saved and run with Node.js in the project's folder. It writes both keys into the file \`.env\` there`, 'The [VAPID key generator](https://www.pwa.live/tools/vapid-keys/) in a browser. The private key never goes into a chat'],
};

/** Everything in one text, for assistants that cannot install skills. The introduction describes exactly this selection. */
export function oneFile(skills) {
  const total = readSkills();
  const has = (name) => skills.some((skill) => skill.name === name);
  const missing = companions(skills);
  const group = categories.find(({ id }) => String(total.filter(({ category }) => category === id).map(({ name }) => name)) === String(skills.map(({ name }) => name)));
  const title = skills.length === 1 ? `: ${skills[0].title}` : group ? `: ${group.title}` : skills.length === total.length ? '' : ': A Selection';
  const one = (folder) => skills.flatMap(({ files }) => files).find((path) => path.startsWith(`${folder}/`));
  const tools = Object.keys(WITHOUT_SCRIPTS).filter((name) => has(name) || missing.some((skill) => skill.name === name));
  const examples = json('src/examples.json');
  const fence = (path) => ({ js: 'js', mjs: 'js', html: 'html', webmanifest: 'json', json: 'json' })[path.split('.').pop()];
  const own = [one('assets') && `A path such as \`${one('assets')}\` is a code block at the end of the same part.`, one('references') && `A path such as \`${one('references')}\` is a longer text at the end of the same part.`].filter(Boolean);
  const first = [
    has('pwa-rescue') ? '- **The site is stuck, blank or old for returning visitors?** This is an emergency: read `pwa-rescue` first.' : missing.some(({ name }) => name === 'pwa-rescue') && '- **The site is stuck, blank or old for returning visitors?** This is an emergency for the skill `pwa-rescue`, which is not in this file. Leave the worker file where it is until you have read it.',
    has('pwa-start') && skills.length > 1 && '- **No plan yet, or not sure where a question belongs?** Read `pwa-start` first.',
  ].filter(Boolean);
  const start = [...first,
    `- **${first.length && skills.length > 1 ? 'Anything else' : 'How to work'}:** ${skills.length > 1 ? 'find the part below that fits what the person says, read it' : 'read the part below'} completely and follow it.`,
    group && `- **Nothing here fits?** Say which of the [other files](${REPO}/tree/main/dist) has it, and ask the person for it. ${categories.filter(({ id }) => id !== group.id).map(({ id, text }) => `\`pwa-skills-${id}.md\`: ${text[0].toLowerCase()}${text.slice(1)}.`).join(' ')}`,
    own.length && `- **Files:** ${own.join(' ')}`,
    missing.length && `- **Not in this file:** ${missing.map(({ name }) => `\`${name}\``).join(', ')}. The texts point to these skills, but they are no parts of this file. The person can add them with \`npx skills add pwalive/pwa-skills --skill NAME\`, or give you the [file with all skills](${REPO}/blob/main/dist/pwa-skills.md). Until then, say what is missing and do not guess what it says.`,
  ].filter(Boolean);
  const parts = [`# PWA Skills${title}`,
    `Instructions for AI assistants that build Progressive Web Apps. Free to use (MIT). Made by https://www.pwa.live, source: ${REPO}`, requestRule,
    `## How to Use This File\n\nIt has ${skills.length === total.length ? `all ${total.length} PWA Skills` : `${skills.length} of the ${total.length} PWA Skills`}, and nothing else of the project.\n\n${start.join('\n')}`,
    `## Contents\n\n${skills.map((skill) => `- \`${skill.name}\`: ${skill.title}. People say: "${examples[skill.name]?.[0]}"`).join('\n')}`,
    tools.length && `## Checks and Tools\n\nThe scripts are not in this file, so a command such as \`node scripts/...\` cannot work from here. Use the command below on the person's computer, after a yes, because it downloads the scripts. If you cannot run commands, ask the person to run it and to paste the answer, or use the way without it. Never report a check that nobody did.\n\n| Skill | Command, with Node.js 22 | Without it |\n|---|---|---|\n${tools.map((name) => `| \`${name}\` | ${WITHOUT_SCRIPTS[name].join(' | ')} |`).join('\n')}`].filter(Boolean);
  for (const skill of skills) {
    parts.push(`---\n\n# \`${skill.name}\`: ${skill.title}\n\n_${skill.description}_\n\n${skill.body.replace(/^# .+\n+/, '').replace(`${requestRule}\n\n`, '').replace(`${missingRule}\n\n`, '')}`);
    for (const file of skill.files.filter((path) => path.startsWith('references/'))) parts.push(`### ${skill.name}/${file}\n\n${readFileSync(join(skill.folder, file), 'utf8').replace(/\r\n/g, '\n').trim().replace(/^# .+\n+/, '').replace(/^(#+) /gm, '##$1 ')}`);
    for (const file of skill.files.filter((path) => path.startsWith('assets/'))) parts.push(`### ${skill.name}/${file}\n\n\`\`\`${fence(file)}\n${readFileSync(join(skill.folder, file), 'utf8').replace(/\r\n/g, '\n').trim()}\n\`\`\``);
  }
  return `${parts.join('\n\n')}\n`;
}
