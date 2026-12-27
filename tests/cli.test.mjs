import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readSkills, ROOT } from '../src/library.mjs';

const folder = () => mkdtempSync(join(tmpdir(), 'pwa-cli-'));
const run = (cwd, ...args) => spawnSync(process.execPath, [join(ROOT, 'cli/pwa-skills.mjs'), ...args], { cwd, encoding: 'utf8', env: { ...process.env, HOME: cwd, USERPROFILE: cwd } });
const total = readSkills().length;

test('list and export', () => {
  const dir = folder();
  assert.equal(JSON.parse(run(dir, 'list', '--json').stdout).length, total);
  assert.match(run(dir, 'list', '--category', 'offline').stdout, /pwa-rescue/);
  assert.equal(run(dir, 'export', '--category', 'offline', '--out', 'x/skills.md').status, 0);
  const text = readFileSync(join(dir, 'x/skills.md'), 'utf8');
  assert.match(text, /pwa-service-worker\/assets\/sw\.js/); assert.ok(!text.includes('# `pwa-push`'));
  assert.equal(run(dir, 'export', '--out', 'x/skills.md').status, 1, 'an existing file is not replaced');
});

test('add, again, change, update, remove', () => {
  const dir = folder(); mkdirSync(join(dir, '.agents/skills/my-own'), { recursive: true }); writeFileSync(join(dir, '.agents/skills/my-own/SKILL.md'), 'mine');
  assert.match(run(dir, 'add', '--dry-run').stdout, /Nothing was changed/); assert.ok(!existsSync(join(dir, '.claude')));
  assert.equal(run(dir, 'add', '--category', 'offline').status, 0);
  for (const base of ['.agents/skills', '.claude/skills']) assert.ok(existsSync(join(dir, base, 'pwa-service-worker/assets/sw.js')), base);
  assert.match(run(dir, 'add', '--category', 'offline').stdout, /same\s+pwa-rescue/);
  const mine = join(dir, '.agents/skills/pwa-updates/SKILL.md'); appendFileSync(mine, 'my note');
  assert.match(run(dir, 'add').stdout, /kept\s+pwa-updates/); assert.match(readFileSync(mine, 'utf8'), /my note/);
  assert.match(run(dir, 'remove').stdout, /kept\s+pwa-updates/);
  assert.ok(existsSync(mine)); assert.ok(!existsSync(join(dir, '.agents/skills/pwa-rescue')));
  assert.equal(run(dir, 'remove', '--force').status, 0); assert.ok(!existsSync(mine));
  assert.ok(existsSync(join(dir, '.agents/skills/my-own/SKILL.md')), 'other skills stay');
});

test('chosen tools, tools that are found, all projects', () => {
  const dir = folder();
  run(dir, 'add', '--agent', 'cursor,codex,trae', '--skill', 'pwa-ios');
  assert.ok(existsSync(join(dir, '.agents/skills/pwa-ios'))); assert.ok(existsSync(join(dir, '.trae/skills/pwa-ios'))); assert.ok(!existsSync(join(dir, '.claude')));
  const other = folder(); mkdirSync(join(other, '.claude')); mkdirSync(join(other, '.continue'));
  run(other, 'add', '--skill', 'pwa-ios'); for (const base of ['.claude', '.continue', '.agents']) assert.ok(existsSync(join(other, base, 'skills/pwa-ios/SKILL.md')), base);
  const home = folder(); run(home, 'add', '--global', '--agent', 'claude-code', '--skill', 'pwa-ios'); assert.ok(existsSync(join(home, '.claude/skills/pwa-ios')));
});

test('mistakes get a plain answer', () => {
  for (const args of [['ad'], ['add', '--skill', 'nope'], ['add', '--agent', 'nope'], ['add', '--category'], ['add', 'x']]) { const result = run(folder(), ...args); assert.equal(result.status, 1, args.join(' ')); assert.ok(!result.stderr.includes('    at '), result.stderr); }
});

test('push keys: real keys, the private one stays in the file', () => {
  const dir = folder(); const script = join(ROOT, 'skills/pwa-push/scripts/make-keys.mjs');
  const make = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: 'utf8' });
  assert.equal(make().status, 1);
  writeFileSync(join(dir, '.env'), 'A=1');
  const result = make('--subject', 'mailto:me@example.com'); assert.equal(result.status, 0, result.stderr);
  const env = Object.fromEntries(readFileSync(join(dir, '.env'), 'utf8').trim().split('\n').map((line) => line.split(/=(.*)/s)));
  assert.equal(env.A, '1'); assert.equal(Buffer.from(env.VAPID_PUBLIC_KEY, 'base64url').length, 65); assert.equal(Buffer.from(env.VAPID_PRIVATE_KEY, 'base64url').length, 32);
  assert.ok(!result.stdout.includes(env.VAPID_PRIVATE_KEY)); assert.equal(make('--subject', 'mailto:me@example.com').status, 1, 'old keys are kept');
});
