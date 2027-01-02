// The list of what is tested, and the numbers in the texts. Each fault is planted in a copy of the project and must be found there.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { agents, json, namedTools, readSkills, ROOT, sharedTarget } from '../src/library.mjs';
import { problems } from '../scripts/coverage.mjs';
import { ours, programs, read, stop } from '../scripts/programs.mjs';

// A copy starts its own tests. If a guard is broken, they would start copies again, without an end.
if (process.env.PWA_SKILLS_IN_A_COPY) { console.error('This file does not run inside a copy of itself.'); process.exit(1); }
const base = mkdtempSync(join(tmpdir(), 'pwa-coverage-'));
after(() => rmSync(base, { recursive: true, force: true, maxRetries: 5 }));
let count = 0;
/** A copy of the project with one fault. `run` starts one of its own programs. */
function copy() {
  count += 1;
  const dir = join(base, String(count));
  // Node 20 on Windows gives the filter paths that begin with \\?\.
  cpSync(ROOT, dir, { recursive: true, filter: (path) => !/^(\.git|node_modules)([\\/]|$)/.test(relative(ROOT, path.replace(/^\\\\\?\\/, ''))) });
  assert.ok(!existsSync(join(dir, '.git')), 'a copy has no git');
  const change = (path, from, to) => { const text = readFileSync(join(dir, path), 'utf8'); assert.ok(text.includes(from), `${path}: ${from}`); writeFileSync(join(dir, path), text.replace(from, () => to)); };
  const run = (script, ...args) => { const env = { ...process.env, PWA_SKILLS_IN_A_COPY: '1' }; delete env.NODE_TEST_CONTEXT; const { status, stdout, stderr } = spawnSync(process.execPath, [join(dir, script), ...args], { cwd: dir, encoding: 'utf8', env }); return { status, text: `${stdout}\n${stderr}` }; };
  return { dir, change, run, write: (path, text) => writeFileSync(join(dir, path), text) };
}
const TESTS = 'tests/coverage.json';
const WORKFLOW = '.github/workflows/test.yml';

test('every test file, requirement and skill is covered, and CI runs every group', () => assert.deepEqual(problems(), []));

test('a tool is a name with a known folder, and the shared folder is not a tool', () => {
  assert.equal(namedTools.length, 77); assert.equal(sharedTarget.project, '.agents/skills'); assert.equal(agents.length, namedTools.length + 1);
  const catalog = json('catalog.json'); assert.equal(catalog.aiTools, namedTools.length); assert.deepEqual(catalog.sharedTarget, { id: 'universal', project: '.agents/skills' });
  const cli = (...args) => spawnSync(process.execPath, [join(ROOT, 'cli/pwa-skills.mjs'), ...args], { encoding: 'utf8' }).stdout;
  const [tools, shared] = cli('agents').split('\n\n'); assert.equal(tools.split('\n').length, namedTools.length); assert.ok(!/^universal/m.test(tools)); assert.match(shared, new RegExp(`^${namedTools.length} named AI tools`)); assert.match(shared, /\nuniversal +Universal +\.agents\/skills/);
  assert.equal(JSON.parse(cli('list', '--json')).length, readSkills().length);
  const table = readFileSync(join(ROOT, 'docs/ai-tools.md'), 'utf8').split('<!-- tools:start -->')[1].split('<!-- tools:end -->')[0]; assert.equal((table.match(/^\| .* \| `[\w-]+` \| `/gm) || []).length, namedTools.length); assert.match(table, /does not mean that we tested/);
});

test('the browser shortcut must cover every browser group exactly once', () => {
  const command = '"test:browser": "npm run test:runtime && npm run test:offline && npm run test:records"';
  for (const change of [
    command.replace(' && npm run test:records', ''),
    command.replace('npm run test:offline', 'npm run test:offline && npm run test:offline'),
    command.replace('npm run test:runtime', 'npm run test:core'),
    command.replace('npm run test:records', 'npm run test:records || true'),
  ]) {
    const project = copy(); project.change('package.json', command, change);
    const { status, text } = project.run('scripts/coverage.mjs');
    assert.equal(status, 1, change); assert.match(text, /test:browser/);
  }
});

test('every fault is found in a copy of the project', () => {
  const faults = [
    ['a test file that nobody registered', ({ write }) => write('tests/forgotten.test.mjs', "import { test } from 'node:test';\ntest('nobody runs me', () => { throw new Error(); });\n"), /tests\/forgotten\.test\.mjs is in no group.*Nobody runs it/],
    ['a forgotten test file with another ending', ({ write }) => write('tests/forgotten.test.js', "import { test } from 'node:test';\ntest('nobody runs me', () => {});\n"), /tests\/forgotten\.test\.js is in no group/],
    ['a forgotten test file in a folder', ({ dir, write }) => { mkdirSync(join(dir, 'tests/more')); write('tests/more/forgotten.test.mjs', "import { test } from 'node:test';\ntest('nobody runs me', () => {});\n"); }, /tests\/more\/forgotten\.test\.mjs is in no group/],
    ['a forgotten test file whose name does not say so', ({ write }) => write('tests/forgotten.mjs', "import { test } from 'node:test';\ntest('nobody runs me', () => {});\n"), /tests\/forgotten\.mjs is in no group/],
    ['a test file in two groups', ({ change }) => change(TESTS, '"files": ["browser.test.mjs"', '"files": ["cli.test.mjs", "browser.test.mjs"'), /cli\.test\.mjs is in 2 groups/],
    ['a listed file that is gone', ({ dir }) => rmSync(join(dir, 'tests/copies.test.mjs')), /names tests\/copies\.test\.mjs, which does not exist/],
    ['a test outside of tests/', ({ write }) => write('src/library.test.mjs', "import { test } from 'node:test';\ntest('nobody runs me', () => { throw new Error(); });\n"), /src\/library\.test\.mjs is a test outside of tests\/\. Nobody runs it/],
    ['a test outside of tests/ whose name does not say so', ({ write }) => write('skills/pwa-test/scripts/more.mjs', "import { test } from 'node:test';\ntest('nobody runs me', () => {});\n"), /skills\/pwa-test\/scripts\/more\.mjs is a test outside of tests\//],
    ['a CI without the job for Playwright', ({ dir, write }) => write(WORKFLOW, readFileSync(join(dir, WORKFLOW), 'utf8').split('  # The Playwright file')[0]), /CI does not run "npm run test:playwright"/],
    ['a Playwright test whose failure is hidden', ({ change }) => change(WORKFLOW, 'npm run test:playwright |', 'npm run test:playwright || true |'), /CI does not run "npm run test:playwright"/],
    ['a Playwright test in a pipe that hides its failure', ({ change }) => change(WORKFLOW, '        shell: bash\n', ''), /CI does not run "npm run test:playwright"/],
    ['a Playwright command that tests nothing', ({ change }) => change('package.json', '"node --test --test-timeout=1800000 tests/offline.test.mjs"', '"echo done"'), /CI does not run "npm run test:playwright"/],
    ['a change log for another version', ({ change }) => change('CHANGELOG.md', '## 1.', '## 9.9.9\n\n## 1.'), /CHANGELOG\.md begins with 9\.9\.9\. package\.json says 1\./],
    ['another version of a file in the README', ({ dir, write }) => write('README.md', readFileSync(join(dir, 'README.md'), 'utf8').replace(/, now \d+\.\d+\.\d+/, ', now 9.9.9')), /README\.md says that pwa-service-worker\/sw\.js is now 9\.9\.9\. It is 1\./],
    ['a link in the README to another version', ({ dir, write }) => write('README.md', readFileSync(join(dir, 'README.md'), 'utf8').replace(/\/blob\/v\d+\.\d+\.\d+/, '/blob/v9.9.9')), /README\.md says that pwa-service-worker\/sw\.js is now 9\.9\.9/],
    ['an old file in the README that is called new', ({ change }) => change('README.md', 'pwa-offline-data/live-connection.js 1.1.0', 'pwa-offline-data/live-connection.js 1.0.0'), /README\.md says that pwa-offline-data\/live-connection\.js is now 1\.0\.0\. It is 1\./],
    ['a README without the example', ({ dir, write }) => write('README.md', readFileSync(join(dir, 'README.md'), 'utf8').replace(/, now \d+\.\d+\.\d+/, '').replace(/\/blob\/v\d+\.\d+\.\d+/, '/blob/main')), /README\.md has no example/],
    ['a group that npm test does not call', ({ change }) => change('package.json', ' && npm run test:records', ''), /npm test must run the group "records" exactly once/],
    ['the second offline job is gone', ({ change }) => change(WORKFLOW, '- run: npm run test:records', '- run: echo done'), /CI does not run the group "records"/],
    ['both long suites in one job', ({ change }) => change(WORKFLOW, '- run: npm run test:offline', '- run: npm run test:offline && npm run test:records'), /separate jobs/],
    ['a group whose failure is hidden', ({ change }) => change('package.json', '"node scripts/test.mjs fast"', '"node scripts/test.mjs fast || true"'), /CI does not run the group "fast"/],
    ['a workflow that no longer tests', ({ change }) => change(WORKFLOW, '- run: npm run test:core', '# - run: npm run test:core'), /CI does not run the group "fast"[\s\S]*CI does not run the group "browser"/],
    ['a workflow that is only started by hand', ({ change }) => change('.github/workflows/test.yml', 'on:\n  push: { branches: [main] }\n  pull_request:', 'on: workflow_dispatch'), /CI does not run the group "fast"/],
    ['a job that is switched off', ({ change }) => change('.github/workflows/test.yml', '    runs-on:', '    if: ${{ false }}\n    runs-on:'), /CI does not run the group "fast"/],
    ['a step that may fail', ({ change }) => change(WORKFLOW, '      - run: npm run test:core', '      - continue-on-error: ${{ true }}\n        run: npm run test:core'), /CI does not run the group "fast"/],
    ['a group that runs twice in one job', ({ change }) => change('package.json', 'npm run test:fast &&', 'npm run test:fast && npm run test:fast &&'), /CI runs the group "fast" 2 times in one job/],
    ['a requirement without a test', ({ change }) => change(TESTS, '"exports": {', '"exports": {}, "more": {'), /The requirement exports has no test/],
    ['a requirement whose test was renamed', ({ change }) => change(TESTS, 'every fault is found', 'something else'), /The requirement coverage: no test in tests\/coverage\.test\.mjs has "something else/],
    ['a requirement whose test is only a comment', ({ change }) => change('tests/cli.test.mjs', "test('push keys: real keys", "// test('push keys: real keys"), /The skill pwa-push: no test in tests\/cli\.test\.mjs has "push keys: real keys"/],
    ['a requirement that is open and proved at once', ({ change }) => change(TESTS, '"open": {', '"open": { "request-rule": "9.0.0" }, "other": {'), /request-rule is open and has a test/],
    ['a release with an open requirement', ({ change }) => { change(TESTS, '"open": {', '"open": { "F98": "1.1.0" }, "other": {'); }, /The requirement F98 has no test\. It belongs to 1\.1\.0/],
    ['a skill without a test', ({ dir, change }) => { cpSync(join(dir, 'skills/pwa-ios'), join(dir, 'skills/pwa-new'), { recursive: true }); change('skills/pwa-new/SKILL.md', 'name: pwa-ios', 'name: pwa-new'); }, /The skill pwa-new has no test/],
    ['a listed skill that is gone', ({ change }) => change(TESTS, '"skills": {', '"skills": { "pwa-gone": { "skills.test.mjs": "follows the format" },'), /names the skill pwa-gone, which does not exist/],
    ['a skill that the catalog forgot', ({ dir, write }) => { const catalog = JSON.parse(readFileSync(join(dir, 'catalog.json'), 'utf8')); catalog.categories[0].skills.pop(); write('catalog.json', JSON.stringify(catalog)); }, /catalog\.json has 33 skills\. There are 34/],
    ['a catalog without the shared target', ({ change }) => change('catalog.json', '"sharedTarget": {', '"other": {'), /does not name the shared target/],
    ['an old number of tools in the README', ({ change }) => change('README.md', 'for 77 AI tools', 'for 78 AI tools'), /README\.md says 78 AI tools\. There are 77/],
    ['an old number of tools, without the word AI', ({ change }) => change('README.md', 'of these 77 tools', 'of these 78 tools'), /README\.md says 78 AI tools\. There are 77/],
    ['an old number of skills in the README', ({ change }) => change('README.md', 'Do all 34 skills', 'Do all 33 skills'), /README\.md says 33 skills\. There are 34/],
    ['a text that lost its number', ({ change }) => change('llms.txt', '77 AI tools', 'many AI tools'), /llms\.txt does not say how many AI tools/],
    ['an old number in the text for the picture', ({ change }) => change('README.md', '34 skills, 77 AI tools, one command', '33 skills, 77 AI tools, one command'), /picture in README\.md says 33 skills/],
    ['the old number in the catalog', ({ change }) => change('catalog.json', '"aiTools": 77', '"aiTools": 78'), /catalog\.json says 78 AI tools/],
    ['a new tool, and nobody updated the texts and pictures', ({ change }) => change('src/agents.json', '[\n', '[\n {\n  "id": "new-tool",\n  "name": "New Tool",\n  "project": ".new/skills",\n  "global": "~/.new/skills"\n },\n'), /README\.md says 77 AI tools\. There are 78[\s\S]*docs\/ai-tools\.md says 77[\s\S]*catalog\.json says 77[\s\S]*social-preview\.png says 77/],
    ['a new picture that nobody looked at', ({ write }) => write('docs/images/new.png', 'x'), /new\.png is not in tests\/coverage\.json/],
    ['a picture that was changed', ({ dir }) => appendFileSync(join(dir, 'docs/images/social-preview.png'), 'x'), /social-preview\.png was changed/],
  ];
  const same = copy().run('scripts/coverage.mjs'); assert.equal(same.status, 0, `a copy without a fault is fine\n${same.text}`);
  for (const [what, plant, words] of faults) {
    const project = copy(); plant(project);
    const { status, text } = project.run('scripts/coverage.mjs');
    assert.equal(status, 1, `${what}: not found`); assert.match(text, words, what); assert.ok(!text.includes('\n    at '), text);
    const tests = project.run('scripts/test.mjs', 'fast'); assert.equal(tests.status, 1, what); assert.ok(!/. (?:tests|pass) \d/.test(tests.text), `${what}: the tests must not start as if nothing was wrong`);
    rmSync(project.dir, { recursive: true, maxRetries: 5 });
  }
});

test('a test file in a folder, and a second job on another system, are fine', () => {
  const project = copy(); mkdirSync(join(project.dir, 'tests/more')); project.write('tests/more/extra.test.js', "import { test } from 'node:test';\ntest('one', () => {});\n");
  project.change(TESTS, '"groups": {', '"groups": {\n    "extra": { "files": ["more/extra.test.js"] },'); project.change('package.json', 'npm run test:fast &&', 'npm run test:fast && node scripts/test.mjs extra &&');
  project.write('.github/workflows/test.yml', `${readFileSync(join(project.dir, '.github/workflows/test.yml'), 'utf8').trimEnd()}\n  oldest-node:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/setup-node@v7\n        with: { node-version: 20 }\n      - run: npm run test:fast\n`);
  // Skills that somebody installed here for his own AI tool, a second checkout of it, and packages in a folder below.
  cpSync(join(ROOT, 'skills'), join(project.dir, '.claude/skills'), { recursive: true }); cpSync(join(ROOT, 'tests'), join(project.dir, '.claude/worktrees/one/tests'), { recursive: true });
  mkdirSync(join(project.dir, 'evals/node_modules/one'), { recursive: true }); project.write('evals/node_modules/one/index.test.js', "require('node:test');\n");
  const { status, text } = project.run('scripts/test.mjs', 'extra'); assert.equal(status, 0, text); assert.match(text, /1 {2}tests\/more\/extra\.test\.js/);
});

test('stale generated files are found by npm run check', () => {
  const project = copy(); project.change('src/agents.json', '"id": "adal",', '"id": "adal-2",');
  const { status, text } = project.run('scripts/build.mjs', '--check'); assert.equal(status, 1); assert.match(text, /Not up to date: docs\/ai-tools\.md/);
});

test('a suite without tests, or with only skipped ones, cannot pass', () => {
  const run = (body) => {
    const project = copy(); project.write('tests/extra.test.mjs', body);
    project.change(TESTS, '"groups": {', '"groups": {\n    "extra": { "files": ["extra.test.mjs"] },'); project.change('package.json', 'npm run test:fast &&', 'npm run test:fast && node scripts/test.mjs extra &&');
    return project.run('scripts/test.mjs', 'extra');
  };
  const good = run("import { test } from 'node:test';\ntest('one', () => {});\n"); assert.equal(good.status, 0, good.text); assert.match(good.text, /1 {2}tests\/extra\.test\.mjs/);
  for (const body of ['// all tests were taken out\n', "import { describe } from 'node:test';\ndescribe('nothing inside', () => {});\n", "import { test } from 'node:test';\ntest('one', { skip: true }, () => {});\n", "import { test } from 'node:test';\ntest('one', { ['to' + 'do']: true }, () => {});\n"]) {
    const { status, text } = run(body); assert.equal(status, 1, text); assert.match(text, /tests\/extra\.test\.mjs ran no test that passed/);
  }
  assert.equal(run("import { test } from 'node:test';\ntest('one', () => {}); test('two', () => { throw new Error('no'); });\n").status, 1);
  assert.notEqual(run("import { test } from 'node:test';\ntest('one', () => {}); test('two', async () => { await new Promise((ok) => setTimeout(ok, 500)); process.kill(process.ppid, 'SIGKILL'); await new Promise((ok) => setTimeout(ok, 500)); });\n").status, 0, 'a run that was killed half way is no success');
});

/** A copy with one more test, in a group of its own and with its own folder for temporary files. `go` runs it and tells `during` the folder of the run. */
function extra(body, minutes = 0.5) {
  const project = copy(); const temp = join(project.dir, 'temp'); mkdirSync(temp);
  project.write('tests/extra.test.mjs', `import { test } from 'node:test';\nimport { spawn, spawnSync } from 'node:child_process';\nimport { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';\nimport { tmpdir } from 'node:os';\nimport { join } from 'node:path';\nconst pause = (ms) => new Promise((ok) => { setTimeout(ok, ms); });\n${body}`);
  project.change(TESTS, '"groups": {', `"groups": {\n    "extra": { "files": ["extra.test.mjs"], "minutes": ${minutes} },`); project.change('package.json', 'npm run test:fast &&', 'npm run test:fast && node scripts/test.mjs extra &&');
  const go = async ({ during, before = [], env = {} } = {}) => {
    const own = Object.fromEntries(Object.entries({ ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp }).filter(([name]) => name !== 'NODE_TEST_CONTEXT' && !(env.PATH && name.toUpperCase() === 'PATH')));
    const child = spawn(process.execPath, [...before, join(project.dir, 'scripts/test.mjs'), 'extra'], { cwd: project.dir, env: { ...own, ...env } });
    let text = ''; for (const output of [child.stdout, child.stderr]) output.on('data', (data) => { text += data; });
    const end = new Promise((ok) => { child.on('close', ok); });
    const folder = () => readdirSync(temp).find((name) => name.startsWith('pwa-tests-') && existsSync(join(temp, name, 'started.txt')));
    if (during) { while (!folder() && child.exitCode === null) await pause(20); assert.ok(folder(), text); during(join(temp, folder())); }
    return { status: await end, text, left: readdirSync(temp) };
  };
  return { ...project, temp, go };
}
const pause = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const CLEAN = /No program, browser profile or temporary folder of the tests was found/;
/** Code for a test that starts a program, which starts another one and ends. The last one is an orphan and tells its number. */
const ORPHAN = "const { stdout } = spawnSync(process.execPath, ['-e', \"const child = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { detached: true, stdio: 'ignore' }); child.unref(); console.log(child.pid)\"], { encoding: 'utf8' }); console.log(`number ${stdout.trim()}.`);";
const isGone = (text) => assert.throws(() => process.kill(Number(/number (\d+)\./.exec(text)[1]), 0), { code: 'ESRCH' });

test('a test that leaves a server, a program, a folder or a file behind fails, and it is cleaned up', async () => {
  const server = await extra("import { createServer } from 'node:http';\ntest('one', async () => { await new Promise((ok) => createServer().listen(0, '127.0.0.1', ok)); });\n", 0.1).go();
  assert.equal(server.status, 1, server.text); assert.match(server.text, /did not end within 0\.1 minutes\. One of them hangs, or it left a server/); assert.deepEqual(server.left, []);
  const folder = await extra("test('one', () => { mkdtempSync(join(tmpdir(), 'any-name-')); });\n").go(); assert.equal(folder.status, 1, folder.text); assert.match(folder.text, /A test left a temporary folder: any-name-/); assert.deepEqual(folder.left, []);
  const program = await extra(`test('one', () => { ${ORPHAN} });\n`).go(); assert.equal(program.status, 1, program.text); assert.match(program.text, /A test left a program running\. I stopped it: .*60000/); isGone(program.text);
  // It starts others again and again, also while the runner makes its list and stops the first ones.
  const more = extra("test('one', () => { spawn(process.execPath, ['-e', \"setInterval(() => { const child = require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { detached: true, stdio: 'ignore' }); child.unref(); require('fs').appendFileSync(process.env.NUMBERS, child.pid + ' '); }, 200)\"], { detached: true, stdio: 'ignore' }).unref(); });\n");
  const numbers = join(more.dir, 'numbers'); const again = await more.go({ env: { NUMBERS: numbers } }); assert.equal(again.status, 1, again.text); assert.deepEqual(again.left, []);
  for (const number of readFileSync(numbers, 'utf8').trim().split(' ')) isGone(`number ${number}.`);
  if (process.platform === 'win32') {                                                      // the program between is not from Node, and only Windows names it as the parent
    const other = await extra("test('one', () => { const { stdout } = spawnSync('powershell', ['-NoProfile', '-Command', \"(Start-Process ping -ArgumentList '-n','60','127.0.0.1' -WindowStyle Hidden -PassThru).Id\"], { encoding: 'utf8' }); console.log(`number ${stdout.trim()}.`); });\n").go();
    assert.equal(other.status, 1, other.text); assert.match(other.text, /I stopped it: .*ping/i); isGone(other.text);
    // Programs of a program that is not from Node. First it ends together with the test, then a program holds it until the runner stops both.
    // PowerShell can need many seconds to start on a busy computer. So the test ends only when ten programs have said their number, not after a fixed time.
    const ten = "for (let i = 0; i < 200; i += 1) { let text = ''; try { text = readFileSync(process.env.NUMBERS, 'ascii'); } catch { /* not there yet */ } if (text.trim().split(/\\s+/).length >= 10) break; await pause(100); }";
    const pings = (rounds) => `spawn('powershell', ['-NoProfile', '-Command', "foreach ($i in 1..${rounds}) { (Start-Process ping -ArgumentList '-n','60','127.0.0.1' -WindowStyle Hidden -PassThru).Id | Out-File -Append -Encoding ascii $env:NUMBERS; Start-Sleep -Milliseconds 60 }; Start-Sleep 60"], { stdio: 'ignore', windowsHide: true })`;
    for (const start of [`${pings(10)}.unref()`, `spawn(process.execPath, ['-e', ${JSON.stringify(`const { spawn } = require('child_process'); ${pings(150)}; setTimeout(() => {}, 60000)`)}], { stdio: 'ignore', detached: true, windowsHide: true }).unref()`]) {
      const loop = extra(`test('one', async () => { ${start}; ${ten} });\n`);
      const written = join(loop.dir, 'numbers'); const last = await loop.go({ env: { NUMBERS: written } });
      const started = existsSync(written) ? readFileSync(written, 'utf8').trim().split(/\s+/) : []; assert.ok(started.length >= 10, `only ${started.length} programs were started, so this says nothing about the runner\n${last.text}`);
      assert.equal(last.status, 1, `the runner did not see ${started.join(' ')}\n${last.text}`); for (const number of started) isGone(`number ${number}.`);
    }
  }
  const usual = await extra("test('one', () => { for (const name of ['scoped_dir12_345', '.com.google.Chrome.aB3dE9', '.org.chromium.Chromium.scoped_dir.aB3dE9', 'node-compile-cache']) mkdirSync(join(tmpdir(), name)); });\n").go(); assert.equal(usual.status, 0, `browsers and npm make these folders\n${usual.text}`); assert.match(usual.text, CLEAN);
  // The project is compared only where git knows it. The first run has no git, and says less.
  const project = extra("test('one', () => { if (process.env.WRITE) writeFileSync('tests/left.txt', 'x'); });\n");
  const without = await project.go({ env: { WRITE: '1' } }); assert.equal(without.status, 0, without.text); assert.match(without.text, CLEAN); assert.ok(!/ git /.test(without.text), without.text);
  rmSync(join(project.dir, 'tests/left.txt')); assert.equal(spawnSync('git', ['init', '-q'], { cwd: project.dir }).status, 0); project.write('.gitignore', 'temp/\n');
  // With this setting "git status" starts a program of git that stays.
  const same = await project.go({ env: { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.fsmonitor', GIT_CONFIG_VALUE_0: 'true' } }); assert.equal(same.status, 0, same.text); assert.match(same.text, /found, and git sees no new change in the project\./);
  const monitor = (word) => spawnSync('git', ['fsmonitor--daemon', word], { cwd: project.dir }).status === 0; const stays = monitor('status'); if (stays) monitor('stop'); assert.ok(!stays, 'the runner leaves no program of git');
  const wrote = await project.go({ env: { WRITE: '1' } }); assert.equal(wrote.status, 1, wrote.text); assert.match(wrote.text, /files of the project changed while the tests ran: tests\/left\.txt\./); assert.ok(!CLEAN.test(wrote.text));
});

test('a run that is stopped cleans up too', async () => {
  // Windows has no signals between programs, so the runner gives it to itself, when the test has said its number. Twice, because npm sends it on.
  const { go, temp, dir } = extra(`test('one', async () => { mkdtempSync(join(tmpdir(), 'pwa-extra-')); ${ORPHAN} writeFileSync(process.env.READY, ''); await pause(20000); });\n`);
  const ready = join(dir, 'ready');
  const { status, text, left } = await go({ env: { READY: ready }, before: ['--import', `data:text/javascript,import { existsSync } from 'node:fs'; const timer = setInterval(() => { if (existsSync(${encodeURIComponent(JSON.stringify(ready))})) { clearInterval(timer); process.emit('SIGINT'); process.emit('SIGINT'); } }, 100);`] });
  assert.equal(status, 1, text); assert.match(text, /The run was stopped before its end\./); assert.ok(!CLEAN.test(text)); assert.ok(!text.includes('ran no test'), text); isGone(text); assert.deepEqual(left, [], temp);
});

test('a program of somebody else is named and left alone', async () => {
  const wait = "test('one', async () => { await pause(3000); });\n"; const programs = [];
  const other = (options, ...args) => { programs.push(spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)', ...args], { stdio: 'ignore', ...options })); return programs.at(-1); };
  try {
    let reader; const named = await extra(wait).go({ during(folder) { reader = other({}, join(folder, 'seen.txt')); } });
    assert.equal(named.status, 1, named.text); assert.match(named.text, new RegExp(`names the folder of the run\\. I cannot prove that a test started it, so I left it alone.*: ${reader.pid} `)); assert.equal(reader.exitCode ?? reader.signalCode, null, 'it still runs');
    if (process.platform !== 'win32') return;                                              // only Windows keeps a folder in which a program works
    let user; const held = await extra(wait).go({ during(folder) { user = other({ cwd: folder }); } });
    assert.equal(held.status, 1, held.text); assert.match(held.text, /pwa-tests-\w+ could not be deleted/); assert.ok(!CLEAN.test(held.text)); assert.equal(user.exitCode ?? user.signalCode, null, 'it still runs');
  } finally { await Promise.all(programs.map((program) => new Promise((ok) => { program.on('exit', ok); program.kill(); }))); }
});

test('a number alone does not make a program ours', () => {
  const FOLDER = 'pwa-tests-aB3dE9'; const T = 1800000000000; const s = 10000;             // far apart, because "ps" knows only seconds
  const item = (pid, parent, start, command = 'node x.js') => ({ pid, parent, start: T + start * s, command });
  const note = (pid, from, seen, end, browser) => ({ pid, from: T + from * s, seen: T + seen * s, ...(end && { end: T + end * s }), browser });
  const who = (list, notes) => ours(list, notes, FOLDER).map(({ pid }) => pid).sort((a, b) => a - b);
  assert.deepEqual(who([item(10, 1, 1)], [note(10, 1, 2)]), [10], 'a program that we wrote down');
  assert.deepEqual(who([item(10, 1, 5)], [note(10, 1, 2, 3)]), [], 'ours ended, and its number went to another program');
  assert.deepEqual(who([item(20, 10, 2)], [note(10, 1, 1, 3)]), [20], 'an orphan that began while its parent, one of ours, was running');
  assert.deepEqual(who([item(20, 10, -5), item(21, 10, 6)], [note(10, 1, 1, 3)]), [], 'orphans of other parents that had the same number before or after');
  assert.deepEqual(who([item(20, 10, 9)], [note(10, 1, 2)]), [], 'nobody knows how long the parent was running');
  assert.deepEqual(who([item(10, 1, 1), item(20, 10, 4), item(30, 20, 5), item(40, 20, -3), item(50, 1, 2)], [note(10, 1, 2)]), [10, 20, 30], 'children and their children, not an old orphan with the same number');
  const chrome = (type, folder) => `"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" ${type} --user-data-dir=${folder} about:blank`;
  assert.deepEqual(who([item(10, 1, 1, chrome('--headless=new', `C:\\Temp\\${FOLDER}\\tmp\\pwa-skills-x`)), item(11, 1, 1, `/opt/google/chrome/chrome --user-data-dir=/tmp/${FOLDER}/tmp/x`)], []), [10, 11], 'a browser with its profile in our folder');
  assert.deepEqual(who([item(10, 1, 1, chrome('', 'C:\\Users\\me\\profile')), item(11, 1, 1, `notepad.exe C:\\Temp\\${FOLDER}\\seen.txt`), item(12, 1, 1, `node x.js --user-data-dir=/tmp/${FOLDER}/x`), item(13, 1, 1, chrome('', `C:\\Temp\\${FOLDER}-2`))], []), [], 'other browsers, and other programs that name our folder');
  const updater = '"C:\\Program Files (x86)\\Google\\GoogleUpdater\\updater.exe" --wake-all';
  assert.deepEqual(who([item(10, 1, 1, chrome('', '/tmp/x')), item(20, 10, 2, updater), item(21, 9, 2, updater), item(22, 9, 2, chrome('--type=gpu', FOLDER))], [note(10, 1, 2, 0, true), note(9, 1, 1, 3, true)]), [10, 22], 'the updater of the computer, which Chrome wakes, is not ours');

  const [windows, linux] = [read('1234 99 - 1798641235123 "C:\\a b\\x.exe" -e  1\r\n7 4 - 1798641235999 \r\nno program\r\n'), read('  1234     1 Ssl  Wed Dec  2 20:05:05 2026 node -e setTimeout\n 77 1234 Z    Wed Dec 30 20:05:05 2026 [node] <defunct>\n')];
  assert.deepEqual(windows, [{ pid: 1234, parent: 99, start: 1798641235123, command: '"C:\\a b\\x.exe" -e  1' }, { pid: 7, parent: 4, start: 1798641235999, command: '' }]);
  assert.deepEqual(linux, [{ pid: 1234, parent: 1, start: new Date(2026, 11, 2, 20, 5, 5).getTime(), command: 'node -e setTimeout' }], 'a program that has ended is not in it');
  const me = programs().find(({ pid }) => pid === process.pid); assert.equal(me.parent, process.ppid); assert.match(me.command, /coverage\.test\.mjs/); assert.ok(Math.abs(me.start - performance.timeOrigin) < 3000, 'the list of this computer can be read');
  assert.equal(programs({ status: 0, stdout: '12 1 - \n' }), null, 'a list that we cannot read is no empty list'); assert.equal(programs({ status: 0, stdout: '12 1 - 1798641235123 other.exe\n' }), null, 'nor one without ourselves');
  const line = (pid) => `${pid} 1 - 1798641235123 x.exe\n`; assert.equal(programs({ status: 0, stdout: line(process.pid), pid: 12 }), null, 'nor one without the program that makes it'); assert.equal(programs({ status: 0, stdout: line(process.pid) + line(12), pid: 12 }).length, 2);
});

test('a number that went to another program is not stopped', async () => {
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' }); const end = new Promise((ok) => { child.on('exit', () => ok('stopped')); });
  try {
    const item = programs().find(({ pid }) => pid === child.pid);
    stop([{ ...item, start: item.start - 60000 }]); assert.equal(await Promise.race([end, pause(500)]), undefined, 'the program that we saw began a minute earlier, so this is another one');
    stop([item]); assert.equal(await Promise.race([end, pause(5000)]), 'stopped');
  } finally { child.kill(); }
});

test('what the runner cannot look at does not count as clean', async () => {
  const { go, temp } = extra("test('one', () => {});\n");
  const blind = await go({ env: { PATH: temp } }); assert.equal(blind.status, 1, blind.text); assert.match(blind.text, /could not list the programs/); assert.ok(!CLEAN.test(blind.text), blind.text);
  const deaf = extra("test('one', () => {});\n"); deaf.write('scripts/started.cjs', '');
  const { status, text } = await deaf.go(); assert.equal(status, 1, text); assert.match(text, /programs of this run were not written down/); assert.ok(!CLEAN.test(text), text);
});

test('one list with gaps does not hide a program that a test left', async () => {
  const gaps = extra(`test('one', () => { ${ORPHAN} });\n`);
  gaps.change('scripts/programs.mjs', 'return [process.pid, asked]', 'if (!globalThis.gap) { globalThis.gap = true; return list.filter(({ pid }) => pid === process.pid); }\n  return [process.pid, asked]');
  const { status, text } = await gaps.go(); assert.equal(status, 1, text); assert.match(text, /A test left a program running\. I stopped it: .*60000/); isGone(text);
});

test('a test that is named in the list must really run', () => {
  const project = copy(); project.write('tests/extra.test.mjs', "import { test } from 'node:test';\ntest('one', () => {});\nif (process.env.NEVER) test('F97: proof', () => {});\n");
  project.change(TESTS, '"groups": {', '"groups": {\n    "extra": { "files": ["extra.test.mjs"] },'); project.change('package.json', 'npm run test:fast &&', 'npm run test:fast && node scripts/test.mjs extra &&'); project.change(TESTS, '"requirements": {', '"requirements": {\n    "F97": { "extra.test.mjs": "F97: proof" },');
  const { status, text } = project.run('scripts/test.mjs', 'extra'); assert.equal(status, 1); assert.match(text, /F97: the test "F97: proof" in tests\/extra\.test\.mjs did not pass or did not run/);
});
