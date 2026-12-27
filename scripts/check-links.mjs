#!/usr/bin/env node
// Opens every web address in the skills and the documentation. Needs the network, so it is not part of `npm test`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { filesIn, ROOT } from '../src/library.mjs';

const pages = [...filesIn(join(ROOT, 'skills')), ...filesIn(join(ROOT, 'docs')), join(ROOT, 'README.md')].filter((path) => path.endsWith('.md'));
const found = new Map();
for (const path of pages) for (const [url] of readFileSync(path, 'utf8').matchAll(/https:\/\/[^\s)"'`<>|]+/g)) { const clean = url.replace(/[.,:]+$/, ''); if (!/example\.(com|org)|their-domain|github\.com\/pwalive|img\.shields/.test(clean)) found.set(clean, path.slice(ROOT.length)); }
const queue = [...found]; let bad = 0;
const work = async () => { for (let item = queue.pop(); item; item = queue.pop()) { const [url, path] = item; try { const response = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'Mozilla/5.0 (link check)' } }); if (!response.ok) throw new Error(response.status); } catch (error) { bad += 1; console.error(`${error.message}  ${url}  (${path})`); } } };
await Promise.all(Array.from({ length: 6 }, work));
console.log(`${found.size} addresses, ${bad} do not open.`);
process.exitCode = bad ? 1 : 0;
