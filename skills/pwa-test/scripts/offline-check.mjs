#!/usr/bin/env node
/*
 * Opens a site in a real browser, cuts the connection and looks at what still works. No packages.
 *   node offline-check.mjs https://example.com/ [--visit about,help/faq] [--json]
 *   node offline-check.mjs http://localhost:4173/
 * All traffic goes through a small proxy in this script. Offline means: the proxy answers nobody,
 * so pages AND the service worker lose the network, as on a train.
 * Exit code: 0 all fine, 1 something failed, 2 the check could not run.
 */
import { connect, createServer } from 'node:net';
import { launch } from './chrome.mjs';

const args = process.argv.slice(2);
const json = args.includes('--json');
const visitAt = args.indexOf('--visit');
const start = args.find((arg, i) => !arg.startsWith('--') && (visitAt < 0 || i !== visitAt + 1));
const stop = (text) => { console.error(text); process.exit(2); };
let home;
try { home = new URL(start); if (!/^https?:$/.test(home.protocol)) throw new Error(); } catch { stop('Which site? node offline-check.mjs https://example.com/'); }
const visits = visitAt < 0 ? [] : args[visitAt + 1].split(',').map((path) => new URL(path.trim(), home).href);

/** An HTTP proxy that can be switched off. Secure traffic passes through unread. */
async function startProxy() {
  const sockets = new Set();
  let online = true;
  const track = (socket) => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)); socket.on('error', () => socket.destroy()); };
  const server = createServer((client) => {
    track(client);
    if (!online) { client.destroy(); return; }
    let head = Buffer.alloc(0);
    const read = (data) => {
      head = Buffer.concat([head, data]);
      const end = head.indexOf('\r\n\r\n');
      if (end < 0) { if (head.length > 65536) client.destroy(); return; }
      client.off('data', read);
      client.pause();
      const lines = head.subarray(0, end).toString('latin1').split('\r\n');
      const [method, target] = lines[0].split(' ');
      let url;
      try { url = new URL(method === 'CONNECT' ? `https://${target}` : target); } catch { client.destroy(); return; }
      const port = Number(url.port) || (method === 'CONNECT' ? 443 : 80);
      const remote = connect({ host: url.hostname.replace(/^\[|\]$/g, ''), port }, () => {
        if (method === 'CONNECT') { client.write('HTTP/1.1 200 OK\r\n\r\n'); remote.write(head.subarray(end + 4)); } else {
          const kept = lines.slice(1).filter((line) => !/^(proxy-)?connection:/i.test(line));
          remote.write(`${method} ${url.pathname}${url.search} HTTP/1.1\r\n${kept.join('\r\n')}\r\nConnection: close\r\n\r\n`, 'latin1');
          remote.write(head.subarray(end + 4));
        }
        client.pipe(remote); remote.pipe(client);
      });
      track(remote);
      remote.on('close', () => client.destroy());
      client.on('close', () => remote.destroy());
    };
    client.on('data', read);
  });
  await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); });
  return { port: server.address().port, cut() { online = false; sockets.forEach((socket) => socket.destroy()); }, close() { sockets.forEach((socket) => socket.destroy()); server.close(); } };
}

const results = [];
const note = (name, ok, text) => results.push({ name, ok, text });
const look = `(() => ({ url: location.href, title: document.title, text: (document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 300), controlled: Boolean(navigator.serviceWorker?.controller), broken: [...document.images].filter((i) => i.complete && !i.naturalWidth && i.getAttribute('src')).length, errorPage: location.protocol === 'chrome-error:' }))()`;
const proxy = await startProxy();
let browser;
try {
  browser = await launch([`--proxy-server=127.0.0.1:${proxy.port}`, '--proxy-bypass-list=<-loopback>', '--disable-quic']);
  const page = await browser.page();
  const failed = await page.goto(home.href);
  if (failed) throw new Error(`${home.href} did not open: ${failed}`);
  const before = await page.run(look);
  const worker = await page.run(`navigator.serviceWorker ? Promise.race([navigator.serviceWorker.ready.then((r) => ({ scope: r.scope, script: r.active.scriptURL })), new Promise((ok) => setTimeout(() => ok(null), 12000))]) : null`);
  note('Service worker', Boolean(worker), worker ? `${worker.script} looks after ${worker.scope}` : 'No service worker took charge of this page within 12 seconds.');
  const { installabilityErrors } = await page.call('Page.getInstallabilityErrors');
  const problems = installabilityErrors.filter(({ errorId }) => errorId !== 'in-incognito');
  note('Installable in Chrome', !problems.length, problems.length ? problems.map(({ errorId }) => errorId).join(', ') : 'The browser reports no problem.');
  if (worker) {
    for (const url of [home.href, ...visits]) { const error = await page.goto(url); if (error) throw new Error(`${url} did not open: ${error}`); await page.run('new Promise((ok) => setTimeout(ok, 700))'); }
    proxy.cut();
    await page.call('Network.enable');
    await page.call('Network.setCacheDisabled', { cacheDisabled: false });
    for (const url of [home.href, ...visits]) {
      const error = await page.goto(url);
      const now = error ? { errorPage: true } : await page.run(look);
      const ok = !now.errorPage && now.controlled && now.text.length > 0;
      note(`Offline: ${new URL(url).pathname}`, ok, ok ? `Opens as "${now.title}"${now.broken ? `, but ${now.broken} picture${now.broken > 1 ? 's are' : ' is'} missing` : ''}.` : 'Shows the browser\'s error page or nothing.');
    }
    const strange = new URL(`never-visited-${Date.now()}`, worker.scope).href;
    const error = await page.goto(strange);
    const now = error ? { errorPage: true } : await page.run(look);
    const own = !now.errorPage && now.text.length > 0;
    note('Offline: a page never visited', own, own ? `Shows "${now.title}": ${now.text.slice(0, 80)}` : 'Shows the browser\'s error page. Add an offline page.');
    if (own && now.text === before.text) note('Offline page says so', false, 'An unknown address shows the start page, so people cannot tell that they are offline.');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
} finally {
  proxy.close();
  if (browser) await browser.close();
}
if (process.exitCode !== 2) {
  const bad = results.filter(({ ok }) => !ok).length;
  if (json) console.log(JSON.stringify({ url: home.href, ok: !bad, results }, null, 2));
  else {
    for (const { name, ok, text } of results) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}\n      ${text}`);
    console.log(bad ? `\n${bad} of ${results.length} checks failed.` : `\nAll ${results.length} checks passed.`);
  }
  process.exitCode = bad ? 1 : 0;
}
