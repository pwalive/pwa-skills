#!/usr/bin/env node
// Writes every generated file from skills/ and src/. With --check it only compares, for CI.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { agents, categories, json, oneFile, readSkills, ROOT } from '../src/library.mjs';

const check = process.argv.includes('--check');
const { version, description } = json('package.json');
const skills = readSkills();
const files = new Map();
const pretty = (data) => `${JSON.stringify(data, null, 2)}\n`;
const repo = 'https://github.com/pwalive/pwa-skills';
const owner = { name: 'pwa.live', url: 'https://www.pwa.live' };

files.set('catalog.json', pretty({ name: 'pwa-skills', version, description, homepage: 'https://www.pwa.live/projects/pwa-skills/', repository: repo, license: 'MIT', aiTools: agents.length,
  categories: categories.map((category) => ({ ...category, skills: skills.filter((skill) => skill.category === category.id).map(({ name, title, description: text, files: list }) => ({ name, title, description: text, files: list })) })) }));

files.set('dist/pwa-skills.md', oneFile(skills));
for (const { id, title } of categories) files.set(`dist/pwa-skills-${id}.md`, oneFile(skills.filter((skill) => skill.category === id), `PWA Skills: ${title}`));

files.set('.claude-plugin/plugin.json', pretty({ name: 'pwa-skills', version, description, author: owner, homepage: 'https://www.pwa.live/projects/pwa-skills/', repository: repo, license: 'MIT', keywords: ['pwa', 'service-worker', 'offline', 'web-push', 'manifest'] }));
files.set('.claude-plugin/marketplace.json', pretty({ name: 'pwalive', description: 'Free tools for Progressive Web Apps by pwa.live.', owner, plugins: [{ name: 'pwa-skills', source: './', description, version, category: 'development' }] }));
files.set('gemini-extension.json', pretty({ name: 'pwa-skills', version, description }));

files.set('llms.txt', `# PWA Skills\n\n> ${description} Free, MIT, by pwa.live.\n\nInstall with \`npx skills add pwalive/pwa-skills\`. One file with everything: ${repo}/blob/main/dist/pwa-skills.md\n\n${categories.map(({ id, title }) => `## ${title}\n\n${skills.filter((skill) => skill.category === id).map((skill) => `- [${skill.title}](https://raw.githubusercontent.com/pwalive/pwa-skills/main/skills/${skill.name}/SKILL.md): ${skill.description}`).join('\n')}`).join('\n\n')}\n`);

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
fill('docs/ai-tools.md', { tools: `| AI tool | \`--agent\` | Folder in the project |\n|---|---|---|\n${agents.filter(({ id }) => id !== 'universal').map(({ id, name, project }) => `| ${name} | \`${id}\` | \`${project}/\` |`).join('\n')}` });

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
console.log(`${skills.length} skills in ${categories.length} categories, ${files.size} generated files up to date.`);
