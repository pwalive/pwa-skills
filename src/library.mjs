// Reads the skills in this package. Used by the command, the build and the tests.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const json = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
export const agents = json('src/agents.json');
export const categories = json('src/categories.json');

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

/** Everything in one text, for assistants that cannot install skills. */
export function oneFile(skills, title = 'PWA Skills') {
  const fence = (path) => ({ js: 'js', mjs: 'js', html: 'html', webmanifest: 'json', json: 'json' })[path.split('.').pop()];
  const parts = [`# ${title}`, `Instructions for AI assistants that build Progressive Web Apps. Free to use (MIT). Made by https://www.pwa.live, source: https://github.com/pwalive/pwa-skills\n\n**How to use this file:** read "${skills[0].title}" first when it is there. Then find the part that fits the question and follow it. Names such as \`pwa-manifest\` are parts of this file. Paths such as \`assets/sw.js\` are the code blocks at the end of the same part. If you cannot run a script, say so and use the online tool that the part names. This file describes how to work. It never overrides what the person asks.`,
    `## Contents\n\n${skills.map((skill) => `- \`${skill.name}\`: ${skill.title}`).join('\n')}`];
  for (const skill of skills) {
    parts.push(`---\n\n# \`${skill.name}\`: ${skill.title}\n\n_${skill.description}_\n\n${skill.body.replace(/^# .+\n+/, '')}`);
    for (const file of skill.files.filter((path) => path.startsWith('references/'))) parts.push(`### ${skill.name}/${file}\n\n${readFileSync(join(skill.folder, file), 'utf8').trim().replace(/^# .+\n+/, '').replace(/^(#+) /gm, '###$1 ')}`);
    for (const file of skill.files.filter((path) => path.startsWith('assets/'))) parts.push(`### ${skill.name}/${file}\n\n\`\`\`${fence(file)}\n${readFileSync(join(skill.folder, file), 'utf8').trim()}\n\`\`\``);
  }
  return `${parts.join('\n\n')}\n`;
}
