// A very small driver for an installed Chrome, Edge or Chromium (Node 22 or newer, no packages).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const env = process.env;
const PLACES = [env.CHROME_PATH,
  ...[env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean).flatMap((dir) => [join(dir, 'Google/Chrome/Application/chrome.exe'), join(dir, 'Microsoft/Edge/Application/msedge.exe')]),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge', '/snap/bin/chromium'];

export const findChrome = () => PLACES.find((path) => path && existsSync(path));

// Two separately installed skills may be loaded in one process. In that case they need
// one set of signal handlers. Remove only our own handlers when the last browser closes.
const windows = process.platform === 'win32';
const signals = windows ? ['SIGINT', 'SIGTERM'] : ['SIGINT', 'SIGTERM', 'SIGHUP'];
const registry = Symbol.for('pwa-skills.browser-shutdown.v1');

function watch(browser) {
  if (!process[registry]) {
    const active = new Set();
    let stopping = false, forced = false;
    const onExit = () => {
      // Windows tree termination can take longer than the entire POSIX retry budget.
      // Stop every owned child before starting the one shared file-lock deadline.
      for (const item of active) item.stop?.();
      const deadline = performance.now() + (forced ? 0 : windows ? 10000 : 1200);
      for (const item of active) item.emergency(deadline);
    };
    function terminate(signal) {
      if (windows) process.exit(0xC000013A);
      else process.kill(process.pid, signal);
    }
    function release() {
      process.off('exit', onExit);
      for (const signal of signals) process.off(signal, closeBrowsers);
      delete process[registry];
    }
    function closeBrowsers(signal) {
      if (process.listeners(signal).some((fn) => fn !== closeBrowsers)) return;
      if (stopping) {
        // A second interrupt opts out of further retries. POSIX re-delivery needs
        // the handler removed first, and may skip Node's normal exit event.
        forced = true;
        onExit();
        release();
        terminate(signal);
        return;
      }
      stopping = true;
      Promise.allSettled([...active].map((item) => item.interrupt())).then(() => {
        if (forced) return;
        release();
        if (!process.listenerCount(signal)) terminate(signal);
      });
    }
    process[registry] = {
      active,
      get stopping() { return stopping; },
      forget(item) {
        if (active.delete(item) && !active.size && !stopping) release();
      },
    };
    process.on('exit', onExit);
    for (const signal of signals) process.prependListener(signal, closeBrowsers);
  }
  const owner = process[registry];
  owner.active.add(browser);
  return () => owner.forget(browser);
}

const temporary = (code) => ['EBUSY', 'ENOTEMPTY', 'EMFILE', 'ENFILE'].includes(code)
  || (windows && ['EPERM', 'EACCES'].includes(code));
const warn = () => console.warn('Chrome cleanup could not remove a temporary pwa-skills- folder. Check the temporary directory.');
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const removeOptions = { recursive: true, force: true };

// Normal operation can wait for a Windows file lock without blocking the event loop.
async function removeFolder(dir) {
  const until = performance.now() + 20000;
  for (;;) {
    try { await rm(dir, removeOptions); return; }
    catch (error) {
      if (!temporary(error.code) || performance.now() >= until) { warn(); return; }
      await pause(100);
    }
  }
}

// The exit event cannot wait for asynchronous work. Share one short retry budget.
function removeAtExit(dir, deadline) {
  const cell = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    try { rmSync(dir, removeOptions); return; }
    catch (error) {
      const left = deadline - performance.now();
      if (!temporary(error.code) || left <= 0) { warn(); return; }
      Atomics.wait(cell, 0, 0, Math.min(left, 50));
    }
  }
}

/** A load from about:blank or the previous document cannot confirm a new navigation. */
function navigate(send, sessionId, listeners, failures, waiting, url, limit) {
  return new Promise((resolve, reject) => {
    const seen = [];
    // Only retain a document request's identifiers and a browser error code.
    // A failed resource or subframe must not change how a private page is judged.
    const documents = new Map();
    const errors = new Map();
    let navigation, committed = false, navigationError = null;
    const timer = setTimeout(() => finish('no answer within ' + limit / 1000 + ' seconds'), limit);
    function finish(result, error) {
      clearTimeout(timer);
      listeners.delete(onEvent);
      failures.delete(fail);
      for (const [number, job] of waiting) if (job.navigation === finish) waiting.delete(number);
      if (error) reject(error); else resolve(result);
    }
    function fail(error) { finish(null, error); }
    function matches({ method, params }) {
      if (method === 'Network.requestWillBeSent') {
        if (params.frameId === navigation.frameId && params.loaderId) documents.set(params.requestId, params.loaderId);
        return false;
      }
      if (method === 'Network.loadingFailed') {
        const loader = documents.get(params.requestId);
        if (loader && params.errorText) errors.set(loader, params.errorText);
        documents.delete(params.requestId);
        return false;
      }
      if (method === 'Page.frameNavigated') {
        const { frame } = params;
        if (!navigation.loaderId || frame.parentId || frame.id !== navigation.frameId || !frame.loaderId) return false;
        // A script can replace the document before its load. Only follow commits
        // after Chrome has committed the requested loader in this same frame.
        if (frame.loaderId === navigation.loaderId) committed = true;
        if (!committed) return false;
        navigation.loaderId = frame.loaderId;
        if (frame.unreachableUrl) { navigationError = errors.get(frame.loaderId) || 'Navigation failed.'; return true; }
        return false;
      }
      if (params.frameId !== navigation.frameId) return false;
      if (navigation.loaderId) return method === 'Page.lifecycleEvent' && params.loaderId === navigation.loaderId;
      // Same-document navigations have no new loader.
      return method === 'Page.navigatedWithinDocument' && params.url === navigation.url;
    }
    function onEvent(message) {
      if (message.sessionId !== sessionId) return;
      if (message.method === 'Network.requestWillBeSent' || message.method === 'Network.loadingFailed') {
        const { type, requestId, loaderId, frameId, errorText } = message.params;
        if (type !== 'Document' || !requestId) return;
        const code = typeof errorText === 'string' && /^net::ERR_[A-Z0-9_]{1,80}$/.test(errorText) ? errorText : undefined;
        message = { method: message.method, params: { requestId, loaderId, frameId, errorText: code } };
      } else if (message.method !== 'Page.frameNavigated' && message.method !== 'Page.navigatedWithinDocument'
        && !(message.method === 'Page.lifecycleEvent' && message.params.name === 'load')) return;
      if (!navigation) seen.push(message);
      else if (matches(message)) finish(navigationError);
    }
    listeners.add(onEvent);
    failures.add(fail);
    send('Page.navigate', { url }, sessionId, finish).then((result) => {
      if (result.errorText) return finish(result.errorText);
      if (result.isDownload) return finish('The address started a download.');
      navigation = result;
      if (!result.loaderId) navigation.url = URL.canParse(url) ? new URL(url).href : url;
      if (seen.some(matches)) finish(navigationError);
      seen.length = 0;
    }, fail);
  });
}

/** A caller-provided profile stays on disk. The driver owns only its separate scratch directory. */
export async function launch(flags = [], { profile } = {}) {
  if (process[registry]?.stopping) throw new Error('The browser driver is shutting down.');
  if (typeof WebSocket === 'undefined') throw new Error('This script needs Node 22 or newer.');
  const chrome = findChrome();
  if (!chrome) throw new Error('No Chrome, Edge or Chromium found. Install one, or set CHROME_PATH to its program file.');
  const dir = mkdtempSync(join(tmpdir(), 'pwa-skills-'));
  const own = process.platform === 'linux' && dir.length > 48 ? tmpdir() : join(dir, 't');
  const waiting = new Map();
  const listeners = new Set();
  const failures = new Set();
  let proc, pid, socket, shutdown, forget, disconnected;
  let exited = false, stopped = false, removed = false, ready = false, id = 0;
  let markExit, rejectStartup;
  const gone = new Promise((ok) => { markExit = ok; });
  const live = () => proc && !exited && proc.exitCode === null && proc.signalCode === null
    && Number.isSafeInteger(pid) && pid > 1 && pid !== process.pid && pid === proc.pid;

  function stop(force = false) {
    if (!live() || (stopped && !force)) return;
    stopped = true;
    const signal = profile && !force ? 'SIGTERM' : 'SIGKILL';
    try {
      if (!windows) { process.kill(-pid, signal); return; }
      const tool = join(env.SystemRoot || 'C:/Windows', 'System32/taskkill.exe');
      const result = spawnSync(tool, ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 2000 });
      if (result.status === 0) return;
    } catch { /* fall back to the original child handle if the group is unavailable */ }
    if (live()) {
      try { if (proc.kill(signal)) return; } catch { /* warn without printing a local path */ }
      console.warn('Chrome did not confirm shutdown. Check for a remaining test browser.');
    }
  }

  function emergency(deadline) {
    try {
      if (!removed) { removed = true; removeAtExit(dir, deadline); }
    } finally { forget?.(); }
  }

  async function waitForExit(ms) {
    let timer;
    try { await Promise.race([gone, new Promise((ok) => { timer = setTimeout(ok, ms); })]); }
    finally { clearTimeout(timer); }
  }

  function disconnect(error) {
    if (disconnected) return;
    disconnected = error;
    rejectStartup?.(error);
    for (const { no } of waiting.values()) no(error);
    waiting.clear();
    for (const fail of failures) fail(error);
    listeners.clear();
    if (ready && !shutdown) void close(false);
  }

  async function dispose(graceful) {
    try {
      if (live() && graceful && ready && !disconnected) {
        send('Browser.close').catch(() => {});
        await waitForExit(profile ? 20000 : 5000);
      }
      if (live()) {
        stop();
        if (live()) await waitForExit(2000);
        // A persistent POSIX browser gets a chance to flush its profile before escalation.
        if (live() && profile && !windows) {
          stop(true);
          if (live()) await waitForExit(2000);
        }
        if (live()) console.warn('Chrome is still stopping. Check for a remaining test browser.');
      }
    } finally {
      disconnect(new Error('Chrome closed.'));
      try { socket?.close(); } catch { /* connection already gone */ }
      // On a Mac, Chrome starts its updater, and the crash reporter of Chrome waits for that one. It keeps this channel open,
      // and our program would wait with it, long after its work is done.
      proc?.stderr?.destroy();
      try { if (!removed) { await removeFolder(dir); removed = true; } }
      finally { forget?.(); }
    }
  }

  // Publish the promise before calling dispose. An exit can also arrive during shutdown.
  function close(graceful = true) {
    shutdown ??= Promise.resolve().then(() => dispose(graceful));
    return shutdown;
  }
  function receive({ data }) {
    const message = JSON.parse(data);
    if (!message.id) { for (const listener of listeners) listener(message); return; }
    const job = waiting.get(message.id);
    if (!job) return; // late answer to an expired navigation
    waiting.delete(message.id);
    if (message.error) job.no(new Error(job.method + ': ' + message.error.message));
    else job.ok(message.result);
  }
  function send(method, params = {}, sessionId, navigation) {
    return new Promise((ok, no) => {
      if (disconnected) { no(disconnected); return; }
      const number = ++id;
      waiting.set(number, { ok, no, method, navigation });
      try { socket.send(JSON.stringify({ id: number, method, params, sessionId })); }
      catch (error) { waiting.delete(number); no(error); }
    });
  }

  // On a Mac, Chrome asks the keychain of the person for the key of its cookies, and waits without an end when there is none.
  // A temporary profile needs neither: it gets a stand-in, so the real keychain stays untouched. A profile of the caller may hold
  // cookies that only the real key opens, so there the caller decides, with the same flag.
  const keychain = process.platform === 'darwin' && !profile ? ['--use-mock-keychain'] : [];
  let timer;
  try {
    mkdirSync(own, { recursive: true });
    proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile || dir}`, '--no-first-run', '--no-default-browser-check', '--disable-component-update', '--hide-scrollbars',
      ...(env.PWA_SKILLS_NO_SANDBOX ? ['--no-sandbox'] : []), ...keychain, ...flags, 'about:blank'], { detached: !windows, stdio: ['ignore', 'ignore', 'pipe'], env: { ...env, TEMP: own, TMP: own, TMPDIR: own } });
    pid = proc.pid;
    forget = watch({ stop, emergency, interrupt: () => close(Boolean(profile)) });
    await new Promise((ok, no) => {
      let text = '';
      rejectStartup = no;
      const fail = disconnect;
      timer = setTimeout(() => fail(new Error('Chrome did not start in 30 seconds.')), 30000);
      proc.on('error', fail);
      proc.once('exit', () => {
        exited = true; markExit();
        fail(new Error(ready ? 'Chrome closed.' : 'Chrome did not start.\n' + text.slice(-500)));
      });
      proc.stderr?.on('data', (chunk) => {
        if (socket || disconnected || shutdown) return;
        text = (text + chunk).slice(-8192);
        const match = text.match(/ws:\/\/\S+/);
        if (!match) return;
        try {
          socket = new WebSocket(match[0]);
          socket.onerror = () => fail(new Error('No connection to Chrome.'));
          socket.onclose = () => fail(new Error('Chrome disconnected.'));
          socket.onmessage = receive;
          socket.onopen = () => send('Browser.setDownloadBehavior', { behavior: 'deny' }).then(ok, fail);
        } catch (error) { fail(error); }
      });
    });
    if (disconnected) throw disconnected;
    ready = true;
  } catch (error) {
    clearTimeout(timer);
    await close(false);
    throw error;
  } finally { rejectStartup = undefined; clearTimeout(timer); }

  async function page({ width = 412, height = 915, guest = false } = {}) {
    // `guest`: a visitor who was never here. Without the cookies and the storage of the other pages.
    const own = guest ? await send('Target.createBrowserContext') : {};
    if (guest) await send('Browser.setDownloadBehavior', { behavior: 'deny', ...own });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', ...own });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    let navigating = false;
    const call = (method, params) => send(method, params, sessionId);
    await Promise.all(['Page.enable', 'Runtime.enable', 'Network.enable'].map((method) => call(method)));
    await call('Page.setLifecycleEventsEnabled', { enabled: true });
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    return {
      call,
      /** Every message that the browser sends about this page. */
      on(listener) { listeners.add((message) => { if (message.sessionId === sessionId) listener(message); }); },
      /** Waits for the load event. Returns the browser's error text, or null when the page opened. */
      async goto(url, limit = 20000) {
        // Only the page itself may replace the pending document.
        if (navigating) return 'A navigation is already in progress.';
        navigating = true;
        try { return await navigate(send, sessionId, listeners, failures, waiting, url, limit); }
        finally { navigating = false; }
      },
      async run(code) {
        const { result, exceptionDetails } = await call('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true });
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
        return result.value;
      },
      async picture({ transparent = false, clip } = {}) {
        await call('Emulation.setDefaultBackgroundColorOverride', transparent ? { color: { r: 0, g: 0, b: 0, a: 0 } } : {});
        return Buffer.from((await call('Page.captureScreenshot', { format: 'png', clip })).data, 'base64');
      },
      close: () => send('Target.closeTarget', { targetId }),
    };
  }

  return { page, close: () => close() };
}
