// These cases run the shipped driver against fake process, clock and DevTools endpoints.
// No OS signals, tasks or filesystem changes are made by this test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../skills/pwa-test/scripts/chrome.mjs', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '').replace(/^export /gm, '') + '\nthis.launch = launch';
const tick = () => new Promise((ok) => setImmediate(ok));

function machine(options = {}) {
  const calls = [];
  const clock = options.clock ?? { now: 0 };
  const jobs = new Set();
  const timer = (fn, ms) => {
    const job = { fn, at: clock.now + ms, unref() { return this; } };
    jobs.add(job);
    return job;
  };
  async function advance(ms) {
    const until = clock.now + ms;
    await tick();
    for (let step = 0; step < 500; step++) {
      const job = [...jobs].sort((a, b) => a.at - b.at)[0];
      if (!job || job.at > until) { clock.now = until; return; }
      clock.now = job.at; jobs.delete(job); job.fn(); await tick();
    }
    assert.fail('clock did not settle');
  }
  const host = options.host || Object.assign(new EventEmitter(), {
    pid: 100, platform: options.platform || 'linux', env: { CHROME_PATH: 'stub' },
    kill(pid, signal) {
      calls.push(['signal', pid, signal]);
      if (pid < 0 && !(options.ignoreTerm && signal === 'SIGTERM')) finish(null, signal);
    },
    exit(code) { calls.push(['exit', code]); },
  });
  const child = Object.assign(new EventEmitter(), {
    pid: options.pid ?? 3456, stderr: Object.assign(new EventEmitter(), { destroy() { calls.push(['let go']); } }), exitCode: null, signalCode: null,
    kill(sig = 'SIGTERM') { calls.push(['child', sig]); finish(null, sig); return true; },
  });
  function finish(code, signal = null) {
    child.exitCode = code; child.signalCode = signal;
    child.emit('exit', code, signal);
  }
  const spawn = (exe, args, opts) => {
    calls.push(['spawn', opts.detached, args.find((s) => s.startsWith('--user-data-dir=')), args]);
    if (options.syncError) throw new Error('cannot spawn');
    if (options.noPid) child.pid = undefined;
    queueMicrotask(() => {
      if (options.noPid) return child.emit('error', new Error('not started'));
      child.emit('spawn');
      if (!options.noAddress) child.stderr.emit('data', 'DevTools listening on ws://127.0.0.1:1/devtools/browser/fake\n');
    });
    return child;
  };
  let socket;
  const event = (method, params, sessionId = 'session') => socket.onmessage({ data: JSON.stringify({ method, params, sessionId }) });
  class WebSocket {
    constructor() {
      socket = this;
      if (options.badAddress) throw new Error('bad address');
      if (!options.stalled) queueMicrotask(() => options.connectError ? this.onerror() : this.onopen());
    }
    send(text) {
      const { id, method, params } = JSON.parse(text);
      calls.push(['send', method]);
      if (method === 'Browser.close') {
        if (!options.hung) queueMicrotask(() => finish(0));
        return;
      }
      if (method === 'Page.navigate' && options.noReply) return;
      if (method === 'Browser.setDownloadBehavior' && options.noSetup) return;
      const result = method === 'Target.createTarget' ? { targetId: 'tab' }
        : method === 'Target.attachToTarget' ? { sessionId: 'session' }
        : method === 'Page.navigate' ? options.reply || { frameId: 'top', loaderId: 'new' } : {};
      queueMicrotask(() => {
        if (method === 'Page.navigate') options.early?.(event, params);
        const message = options.denyFailed && method === 'Browser.setDownloadBehavior' ? { id, error: { message: 'denial failed' } } : { id, result };
        this.onmessage({ data: JSON.stringify(message) });
      });
    }
    close() { calls.push(['disconnect']); }
  }
  let attempts = 0;
  const remove = (style, path) => {
    calls.push([style, path]); attempts++;
    if (options.rmError && attempts <= (options.failures ?? Infinity)) throw Object.assign(new Error('private path'), { code: options.rmError });
  };
  const box = {
    process: host, WebSocket, spawn, URL, performance: { now: () => clock.now }, Date: { now: () => clock.now },
    spawnSync(exe, args) { calls.push(['tree', ...args]); clock.now += options.treeMs || 0; finish(0); return { status: 0 }; },
    console: { warn: (s) => calls.push(['warn', s]), error: (s) => calls.push(['warn', s]) },
    existsSync: () => true, tmpdir: () => 'tmp', join: (...v) => v.join('/'),
    mkdtempSync: () => 'owned', mkdirSync() {}, rmSync: (p) => remove('sync', p), rm: async (p) => remove('async', p),
    setTimeout: timer, clearTimeout: (job) => jobs.delete(job), Atomics: { wait(a, i, v, ms) { clock.now += ms; } },
  };
  runInNewContext(source, box);
  const entries = (k) => calls.filter(([name]) => name === k);
  const stopped = () => calls.filter(([name, pid]) => name === 'child' || name === 'tree' || (name === 'signal' && pid < 0));
  return { launch: box.launch, entries, stopped, host, finish, event, child, advance, jobs,
    disconnect: () => socket.onclose?.(), attempts: () => attempts, elapsed: () => clock.now };
}

test('an exited browser no longer owns a group or a tree', async () => {
  for (const platform of ['linux', 'darwin', 'win32']) for (const code of [null, 0]) {
    const m = machine({ platform }); const browser = await m.launch();
    m.finish(code, code === null ? 'SIGKILL' : null);
    m.host.emit('exit');
    assert.deepEqual(m.stopped(), []);
    await browser.close();
    assert.equal(m.entries('send').filter(([, name]) => name === 'Browser.close').length, 0);
  }
});

test('only on a Mac the browser gets a stand-in for the keychain, before the flags of the caller', async () => {
  for (const platform of ['linux', 'darwin', 'win32']) {
    const m = machine({ platform }); const browser = await m.launch(['--own-flag']); const args = m.entries('spawn')[0][3];
    assert.equal(args.includes('--use-mock-keychain'), platform === 'darwin', platform); assert.equal(args.slice(-2).join(' '), '--own-flag about:blank');
    await browser.close();
  }
});

test('a profile of the caller keeps the real keychain, unless the caller asks for the stand-in', async () => {
  for (const platform of ['linux', 'darwin', 'win32']) for (const flags of [[], ['--use-mock-keychain']]) {
    const m = machine({ platform }); const browser = await m.launch(flags, { profile: 'keep' }); const args = m.entries('spawn')[0][3];
    assert.ok(args.includes('--user-data-dir=keep')); assert.equal(args.filter((flag) => flag === '--use-mock-keychain').length, flags.length, platform);
    await browser.close();
  }
});

test('after the close nothing of the browser can hold our program, also when its crash reporter stays', async () => {
  for (const platform of ['linux', 'darwin', 'win32']) for (const hung of [false, true]) {
    const m = machine({ platform, hung }); const browser = await m.launch();
    assert.equal(m.entries('let go').length, 0, 'an open browser can still tell us why it stops');
    const done = browser.close(); await m.advance(25000); await done;
    assert.equal(m.entries('let go').length, 1, platform);
  }
  const m = machine({ connectError: true }); await assert.rejects(m.launch()); assert.equal(m.entries('let go').length, 1);
});

test('launch failures clean the owned directory and remove timers and hooks', async () => {
  for (const flag of ['syncError', 'noPid', 'connectError', 'badAddress', 'denyFailed', 'stalled', 'noSetup', 'noAddress']) {
    const m = machine({ [flag]: true });
    const result = assert.rejects(m.launch());
    await m.advance(35000); await result;
    assert.equal(m.attempts(), 1, flag);
    assert.equal(m.host.listenerCount('exit'), 0, flag);
    assert.equal(m.jobs.size, 0, flag);
    assert.equal(m.stopped().length, ['syncError', 'noPid'].includes(flag) ? 0 : 1, flag);
  }
});

test('no taskkill before a PID, no kill after signal exit', async () => {
  const m = machine({ platform: 'win32', noPid: true });
  const failed = assert.rejects(m.launch());
  m.host.emit('exit'); await failed;
  assert.deepEqual(m.stopped(), []); assert.equal(m.jobs.size, 0);
});

test('normal close is graceful and idempotent, a hung close uses owned tree cleanup', async () => {
  for (const platform of ['linux', 'darwin', 'win32']) for (const hung of [false, true]) {
    const m = machine({ platform, hung });
    const b = await m.launch([], { profile: 'keep' });
    const done = Promise.all([b.close(), b.close()]);
    await m.advance(25000); await done;
    assert.equal(m.entries('spawn')[0][1], platform !== 'win32');
    assert.equal(m.entries('send').filter(([, name]) => name === 'Browser.close').length, 1);
    assert.equal(m.attempts(), 1);
    assert.deepEqual(m.entries('async'), [['async', 'owned']]);
    assert.equal(m.jobs.size, 0);
    if (!hung) assert.deepEqual(m.stopped(), []);
    else if (platform === 'win32') assert.deepEqual(m.stopped(), [['tree', '/pid', '3456', '/T', '/F']]);
    else assert.deepEqual(m.stopped(), [['signal', -3456, 'SIGTERM']]);
  }
});

test('only transient errors are retried, normal cleanup never sleeps synchronously', async () => {
  const locked = machine({ rmError: 'EBUSY', failures: 2 });
  const b = await locked.launch(); const done = b.close();
  await tick(); assert.equal(locked.attempts(), 1);
  await locked.advance(1000); await done;
  assert.equal(locked.attempts(), 3);
  assert.equal(locked.entries('sync').length, 0);
  const permanent = machine({ rmError: 'EROFS' }); await (await permanent.launch()).close();
  assert.equal(permanent.attempts(), 1); assert.equal(permanent.entries('warn').length, 1);
  assert.doesNotMatch(String(permanent.entries('warn')), /private path/);
  const busy = machine({ rmError: 'EBUSY' }); await busy.launch(); busy.host.emit('exit');
  assert.ok(busy.elapsed() <= 1500); assert.equal(busy.entries('warn').length, 1);
});

test('only a still-live profile can be forced after graceful close and TERM both fail', async () => {
  const m = machine({ hung: true, ignoreTerm: true });
  const browser = await m.launch([], { profile: 'keep' });
  const done = browser.close();
  await m.advance(19999); assert.deepEqual(m.stopped(), []);
  await m.advance(2200); await done;
  assert.deepEqual(m.stopped(), [['signal', -3456, 'SIGTERM'], ['signal', -3456, 'SIGKILL']]);
  assert.deepEqual(m.entries('async'), [['async', 'owned']]);
});

test('separate driver imports share hooks and release them after the last close', async () => {
  const first = machine();
  const second = machine({ host: first.host });
  const one = await first.launch(); const two = await second.launch();
  const counts = () => ['exit', 'SIGHUP', 'SIGTERM', 'SIGINT'].map((name) => first.host.listenerCount(name));
  assert.deepEqual(counts(), [1, 1, 1, 1]);
  await one.close(); assert.deepEqual(counts(), [1, 1, 1, 1]);
  assert.equal(second.attempts(), 0);
  await two.close(); assert.deepEqual(counts(), [0, 0, 0, 0]);
});

test('SIGHUP respects even a similarly named application handler and a one-shot handler', async () => {
  for (const type of ['on', 'once']) {
    const m = machine(); let handled = 0;
    m.host[type]('SIGHUP', function closeBrowsers() { handled++; });
    const b = await m.launch(); m.host.emit('SIGHUP', 'SIGHUP');
    assert.equal(handled, 1); assert.deepEqual(m.stopped(), []); assert.equal(m.attempts(), 0);
    await b.close();
    assert.equal(m.host.listenerCount('SIGHUP'), type === 'once' ? 0 : 1);
  }
  const m = machine(); await m.launch();
  m.host.emit('SIGHUP', 'SIGHUP'); await m.advance(3000);
  assert.equal(m.attempts(), 1);
  assert.deepEqual(m.entries('signal').at(-1), ['signal', 100, 'SIGHUP']);
  assert.equal(m.host.listenerCount('exit'), 0);
});

const load = (event, frameId = 'top', loaderId = 'new') => event('Page.lifecycleEvent', { frameId, loaderId, name: 'load' });
const commit = (event, loaderId, id = 'top', fields = {}) => event('Page.frameNavigated', { frame: { id, loaderId, ...fields } });

test('a replacement chain starts at the requested commit and keeps only its latest loader', async () => {
  for (const early of [false, true]) {
    const redirect = (emit) => {
      commit(emit, 'old'); load(emit, 'top', 'old');
      commit(emit, 'new'); commit(emit, 'first-hop'); commit(emit, 'last-hop');
      commit(emit, 'sub', 'child', { parentId: 'top' }); load(emit, 'child', 'sub');
      load(emit); load(emit, 'top', 'first-hop');
    };
    const m = machine({ early: early ? redirect : undefined });
    const b = await m.launch(); const p = await b.page();
    const answer = p.goto('https://example.com/', 60);
    await tick(); if (!early) redirect(m.event);
    assert.equal(m.jobs.size, 1, 'an old loader cannot finish this request');
    load(m.event, 'top', 'last-hop'); await m.advance(65);
    assert.equal(await answer, null); await b.close();
  }
});

test('an unrelated commit, an unloaded replacement and an error document cannot pass', async () => {
  for (const scenario of ['unrelated', 'incomplete', 'unreachable']) {
    const m = machine(); const b = await m.launch(); const page = await b.page();
    const answer = page.goto('https://example.com/', 60); await tick();
    if (scenario !== 'unrelated') commit(m.event, 'new');
    commit(m.event, 'next', 'top', scenario === 'unreachable' ? { unreachableUrl: 'https://example.com/missing?private=value' } : {});
    if (scenario !== 'incomplete') load(m.event, 'top', 'next');
    else load(m.event);
    await m.advance(65);
    assert.match(await answer, scenario === 'unreachable' ? /failed/i : /within/);
    assert.doesNotMatch(await answer, /private|value/);
    await b.close();
  }
});

test('a script replacement reports its own document error, including events before the command reply', async () => {
  for (const early of [true, false]) for (const code of ['ERR_TOO_MANY_REDIRECTS', 'ERR_INVALID_AUTH_CREDENTIALS', 'ERR_ABORTED', 'ERR_CONNECTION_REFUSED']) {
    const events = (emit) => {
      commit(emit, 'new');
      emit('Network.requestWillBeSent', { type: 'Document', frameId: 'top', requestId: 'req', loaderId: 'next' });
      emit('Network.loadingFailed', { type: 'Document', requestId: 'req', errorText: 'net::' + code });
      commit(emit, 'next', 'top', { unreachableUrl: 'https://example.com/?secret=value' });
    };
    const m = machine({ early: early ? events : undefined }); const b = await m.launch(); const p = await b.page();
    const answer = p.goto('https://example.com/', 60);
    await tick(); if (!early) events(m.event);
    await m.advance(70);
    assert.equal(await answer, 'net::' + code);
    assert.equal(m.jobs.size, 0); await b.close();
  }
});

test('stale, foreign and untrusted failures cannot supply a private-page exception', async () => {
  for (const mismatch of ['session', 'frame', 'loader', 'request', 'type', 'missing', 'text', 'array']) {
    const m = machine(); const b = await m.launch(); const p = await b.page();
    const result = p.goto('https://example.com/', 50); await tick(); commit(m.event, 'new');
    if (mismatch !== 'missing') m.event('Network.requestWillBeSent', {
      type: mismatch === 'type' ? 'Script' : 'Document', frameId: mismatch === 'frame' ? 'child' : 'top',
      requestId: 'req', loaderId: mismatch === 'loader' ? 'old' : 'next',
    });
    m.event('Network.loadingFailed', { type: 'Document', requestId: mismatch === 'request' ? 'other' : 'req',
      errorText: mismatch === 'array' ? ['net::ERR_ABORTED'] : 'net::ERR_ABORTED' + (mismatch === 'text' ? ' https://example.com/?private=secret' : ''),
    }, mismatch === 'session' ? 'other' : 'session');
    commit(m.event, 'next', 'top', { unreachableUrl: 'https://example.com/?private=secret' });
    assert.equal(await result, 'Navigation failed.', mismatch); await b.close();
  }
});

test('a failed request alone neither ends a navigation nor supplies the next one with an error', async () => {
  const m = machine(); const b = await m.launch(); const p = await b.page();
  const first = p.goto('https://example.com/', 60); await tick(); commit(m.event, 'new');
  m.event('Network.requestWillBeSent', { type: 'Document', frameId: 'top', requestId: 'req', loaderId: 'next' });
  m.event('Network.loadingFailed', { type: 'Document', requestId: 'req', errorText: 'net::ERR_ABORTED' });
  commit(m.event, 'final'); load(m.event, 'top', 'final');
  assert.equal(await first, null);
  const second = p.goto('https://example.com/other', 60); await tick(); commit(m.event, 'new');
  commit(m.event, 'next', 'top', { unreachableUrl: 'https://example.com/?secret=value' });
  assert.equal(await second, 'Navigation failed.');
  assert.equal(m.jobs.size, 0); await b.close();
});

test('a second goto on the same tab cannot supply the first one with a false success', async () => {
  const m = machine(); const b = await m.launch(); const page = await b.page();
  const pending = page.goto('https://example.com/', 60); await tick(); commit(m.event, 'new');
  const second = page.goto('https://example.com/other', 60);
  await m.advance(65);
  assert.match(await pending, /within/);
  assert.match(await second, /already in progress/);
  assert.equal(m.entries('send').filter(([, method]) => method === 'Page.navigate').length, 1);
  const retry = page.goto('https://example.com/other', 60); await tick(); load(m.event);
  assert.equal(await retry, null); await b.close();
});

test('Windows cleanup still retries after a slow tree stop and releases a late file lock', async () => {
  const m = machine({ platform: 'win32', treeMs: 1900, rmError: 'EBUSY', failures: 130 });
  await m.launch(); m.host.emit('exit');
  assert.equal(m.entries('tree').length, 1);
  assert.equal(m.attempts(), 131);
  assert.deepEqual(m.entries('warn'), []);
  const locked = machine({ platform: 'win32', treeMs: 1900, rmError: 'EPERM' });
  await locked.launch(); locked.host.emit('exit');
  assert.equal(locked.elapsed(), 11900);
  assert.equal(locked.entries('warn').length, 1);
});

test('two Windows browsers share one lock deadline after both tree stops', async () => {
  const options = { platform: 'win32', treeMs: 1900, rmError: 'EBUSY', clock: { now: 0 } };
  const m = machine(options); const other = machine({ ...options, host: m.host, pid: 5678 });
  await m.launch(); await other.launch(); m.host.emit('exit');
  assert.equal(m.entries('tree').length, 1);
  assert.equal(other.entries('tree').length, 1);
  assert.equal(m.elapsed(), 13800);
  assert.equal(m.entries('warn').length, 1);
  assert.equal(other.entries('warn').length, 1);
});

test('starting another driver during interrupt cleanup cannot swallow the signal', async () => {
  const first = machine({ platform: 'win32', rmError: 'EBUSY', failures: 2 });
  const second = machine({ host: first.host });
  await first.launch(); first.host.emit('SIGINT', 'SIGINT');
  await assert.rejects(second.launch(), /shutting down/);
  assert.deepEqual(second.entries('spawn'), []);
  await first.advance(350);
  assert.deepEqual(first.entries('exit'), [['exit', 0xC000013A]]);
  assert.equal(first.host.listenerCount('SIGINT'), 0);
});

test('a second interrupt does not wait for a slow cleanup', async () => {
  for (const platform of ['linux', 'win32']) {
    const m = machine({ platform, rmError: 'EBUSY', failures: 3 });
    await m.launch(); m.host.emit('SIGINT', 'SIGINT'); await tick();
    m.host.emit('SIGINT', 'SIGINT');
    const exits = () => platform === 'win32' ? m.entries('exit') : m.entries('signal').filter(([, pid]) => pid === 100);
    assert.equal(exits().length, 1);
    await m.advance(500); assert.equal(exits().length, 1);
  }
});
test('a stale load or missing load is a navigation failure', async () => {
  for (const options of [{}, { noReply: true }, { reply: { frameId: 'top' }, early(event) {
    event('Page.navigatedWithinDocument', { frameId: 'top', url: 'https://example.com/#wrong' });
  } }, { early(event) {
    event('Page.loadEventFired', {}); load(event, 'other'); load(event, 'top', 'old');
    event('Page.lifecycleEvent', { frameId: 'top', loaderId: 'new', name: 'load' }, 'other');
  } }]) {
    const m = machine(options); const b = await m.launch(); const page = await b.page();
    const attempt = page.goto('https://example.com/', 50);
    await m.advance(60); assert.match(String(await attempt), /within/);
    assert.equal(m.jobs.size, 0); await b.close();
  }
});
test('a matching load before or after the command reply succeeds, a fragment uses its own event', async () => {
  for (const early of [true, false]) {
    const m = machine({ early: early ? (emit) => load(emit) : null });
    const b = await m.launch(); const p = await b.page(); const request = p.goto('https://example.com/');
    await tick(); if (!early) load(m.event);
    await m.advance(1); assert.equal(m.jobs.size, 0); assert.equal(await request, null); await b.close();
  }
  const m = machine({ reply: { frameId: 'top' }, early: (emit, { url }) => emit('Page.navigatedWithinDocument', { frameId: 'top', url }) });
  const b = await m.launch(); const p = await b.page();
  assert.equal(await p.goto('https://example.com/#part'), null); await b.close();
});
test('transport loss settles pending navigation without waiting for a load', async () => {
  for (const noReply of [false, true]) {
    const m = machine({ noReply }); const b = await m.launch(); const p = await b.page();
    const result = assert.rejects(p.goto('https://example.com/'), /disconnect|closed/i);
    await tick(); m.disconnect(); await result; await b.close();
    assert.equal(m.jobs.size, 0);
  }
});
