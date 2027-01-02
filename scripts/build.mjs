#!/usr/bin/env node
// Writes every generated file from skills/ and src/. With --check it only compares, for CI.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { categories, json, namedTools, oneFile, readSkills, requestRule, ROOT, sharedTarget, withRule } from '../src/library.mjs';

const check = process.argv.includes('--check');
const { version, description } = json('package.json');
const skills = readSkills().map((skill) => ({ ...skill, body: withRule(skill.body) }));
const files = new Map();
const pretty = (data) => `${JSON.stringify(data, null, 2)}\n`;
const repo = 'https://github.com/pwalive/pwa-skills';
const owner = { name: 'pwa.live', url: 'https://www.pwa.live' };

// Two paragraphs of a skill are generated, both under its heading: what the request allows, and what to do when another skill is missing.
for (const { name, folder } of skills) files.set(`skills/${name}/SKILL.md`, withRule(readFileSync(join(folder, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n')));

files.set('catalog.json', pretty({ name: 'pwa-skills', version, description, homepage: 'https://www.pwa.live/projects/pwa-skills/', repository: repo, license: 'MIT', aiTools: namedTools.length, sharedTarget: { id: sharedTarget.id, project: sharedTarget.project },
  categories: categories.map((category) => ({ ...category, skills: skills.filter((skill) => skill.category === category.id).map(({ name, title, description: text, files: list }) => ({ name, title, description: text, files: list })) })) }));

files.set('dist/pwa-skills.md', oneFile(skills));
for (const { id } of categories) files.set(`dist/pwa-skills-${id}.md`, oneFile(skills.filter((skill) => skill.category === id)));

files.set('.claude-plugin/plugin.json', pretty({ name: 'pwa-skills', version, description, author: owner, homepage: 'https://www.pwa.live/projects/pwa-skills/', repository: repo, license: 'MIT', keywords: ['pwa', 'service-worker', 'offline', 'web-push', 'manifest'] }));
files.set('.claude-plugin/marketplace.json', pretty({ name: 'pwalive', description: 'Free tools for Progressive Web Apps by pwa.live.', owner, plugins: [{ name: 'pwa-skills', source: './', description, version, category: 'development' }] }));
files.set('gemini-extension.json', pretty({ name: 'pwa-skills', version, description }));

files.set('llms.txt', `# PWA Skills\n\n> ${description} Free, MIT, by pwa.live.\n\nInstall with \`npx skills add pwalive/pwa-skills\`. It knows the folders of ${namedTools.length} AI tools, and one shared folder for others. One file with everything: ${repo}/blob/main/dist/pwa-skills.md\n\n${requestRule}\n\n## Tools\n\nThe skills include scripts that an AI, a person or a CI job can run when they were asked to. They need no packages. \`audit\` writes no file. \`offline\` uses a temporary browser profile and deletes it again. \`icons\` and \`make-keys\` write files into the project. None of them changes a site or a server.\n\n- [audit](${repo}/blob/main/skills/pwa-audit/scripts/pwa-audit.mjs): \`npx github:pwalive/pwa-skills audit https://example.com/\` checks the page, manifest, real icon sizes, service worker and security headers of a live site or a build folder. It gives a score from 0 to 100, the file and line, and a fix for each problem. \`--source ./src\` also reads the code, \`--private account,orders\` checks that these pages ask for a sign-in and are not kept by shared caches. Also a GitHub Action.\n- [offline](${repo}/blob/main/skills/pwa-test/scripts/offline-check.mjs): \`npx github:pwalive/pwa-skills offline https://example.com/\` opens the site in a real Chrome, asks it if the app can be installed, cuts the connection and tests what still opens. With \`--private\` it also looks for private pages that were saved on the device.\n- [icons](${repo}/blob/main/skills/pwa-icons/scripts/make-icons.mjs): \`npx github:pwalive/pwa-skills icons logo.svg\` makes all app icons from one logo, also the maskable ones.\n- [make-keys](${repo}/blob/main/skills/pwa-push/scripts/make-keys.mjs): makes the VAPID keys for push messages on your own computer.\n\n${categories.map(({ id, title }) => `## ${title}\n\n${skills.filter((skill) => skill.category === id).map((skill) => `- [${skill.title}](https://raw.githubusercontent.com/pwalive/pwa-skills/main/skills/${skill.name}/SKILL.md): ${skill.description}`).join('\n')}`).join('\n\n')}\n`);

/** Replaces the text between <!-- name:start --> and <!-- name:end -->. */
function fill(path, blocks) {
  let text = readFileSync(join(ROOT, path), 'utf8').replace(/\r\n/g, '\n');
  for (const [name, content] of Object.entries(blocks)) {
    const part = new RegExp(`(<!-- ${name}:start -->\\n)[\\s\\S]*?(<!-- ${name}:end -->)`);
    if (!part.test(text)) throw new Error(`${path} has no place for "${name}"`);
    text = text.replace(part, (_, start, end) => `${start}${content}\n${end}`);
  }
  files.set(path, text);
}
const does = (skill) => skill.description.split(/\. Use /)[0].replace(/\.$/, '');
const examples = json('src/examples.json');
const says = (folder) => ({ name }) => `| ${examples[name].map((text) => `"${text}"`).join('<br>')} | [\`${name}\`](${folder}/${name}/SKILL.md) |`;
const inCategory = (id) => skills.filter((skill) => skill.category === id);
fill('README.md', {
  examples: `| You say | Your AI uses |\n|---|---|\n${categories.map(({ id, title }) => `| **${title}** | |\n${inCategory(id).map(says('skills')).join('\n')}`).join('\n')}`,
  skills: categories.map(({ id, title, text }) => `### ${title}\n\n${text}.\n\n| Skill | What it does |\n|---|---|\n${skills.filter((skill) => skill.category === id).map((skill) => `| [\`${skill.name}\`](skills/${skill.name}/SKILL.md) | ${does(skill)} |`).join('\n')}`).join('\n\n'),
});
fill('docs/ai-tools.md', { tools: `These are ${namedTools.length} named AI tools, and one shared target: \`${sharedTarget.project}/\`, for tools that are not on the list (\`--agent ${sharedTarget.id}\`). A named tool is a tool whose folder we know. It does not mean that we tested the skills in it.\n\n| AI tool | \`--agent\` | Folder in the project |\n|---|---|---|\n${namedTools.map(({ id, name, project }) => `| ${name} | \`${id}\` | \`${project}/\` |`).join('\n')}` });

fill('docs/guide.md', { examples: categories.map(({ id, title }) => `### ${title}\n\n| You say | Your AI uses |\n|---|---|\n${inCategory(id).map(says('../skills')).join('\n')}`).join('\n\n') });

let old = 0;
for (const [path, text] of files) {
  const full = join(ROOT, path);
  if (existsSync(full) && readFileSync(full, 'utf8').replace(/\r\n/g, '\n') === text) continue;
  old += 1;
  if (check) { console.error(`Not up to date: ${path}`); continue; }
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, text);
  console.log(`Wrote ${path}`);
}
if (check && old) { console.error('Run: npm run build'); process.exit(1); }
console.log(`${skills.length} skills in ${categories.length} categories, ${files.size - skills.length} generated files up to date.`);
