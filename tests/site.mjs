// A small site made of the templates in this repository, for the tests.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

export const root = new URL('../', import.meta.url);
export const read = (path) => readFileSync(new URL(path, root), 'utf8');
const T = { js: 'text/javascript', html: 'text/html; charset=utf-8', json: 'application/json', manifest: 'application/manifest+json', png: 'image/png' };

/** A real PNG of any size, so the tests need no picture files. */
export function png(width, height = width, alpha = false) {
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    let c = 0xffffffff; for (const byte of body) c = table[(c ^ byte) & 255] ^ (c >>> 8);
    const size = Buffer.alloc(4), sum = Buffer.alloc(4); size.writeUInt32BE(data.length); sum.writeUInt32BE((c ^ 0xffffffff) >>> 0);
    return Buffer.concat([size, body, sum]);
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = alpha ? 6 : 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array(height).fill(Buffer.concat([Buffer.from([0]), Buffer.alloc(width * (alpha ? 4 : 3), 90)]))))), chunk('IEND', Buffer.alloc(0))]);
}

const page = (title, extra = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#1d4ed8"><title>${title}</title><link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/apple.png"></head><body><h1>${title}</h1>${extra}<button id="install" hidden>Install App</button><p id="install-help" hidden>Tap Share, then Add to Home Screen.</p>
<script type="module">import { registerServiceWorker } from '/register.js'; window.offers = 0; registerServiceWorker({ onUpdate: (apply) => { window.offers += 1; window.applyUpdate = apply; } });</script></body></html>`;

export function goodFiles() {
  const get = (type, body, headers = {}) => ({ type: T[type], body, headers });
  // The start page of this site is the same for everyone, so it is on the list of the worker, with its script and the address of the app icon.
  const sw = `${read('skills/pwa-app-features/assets/share-target-sw.js')}\n${read('skills/pwa-service-worker/assets/sw.js').replace('const PUBLIC = [];', "const PUBLIC = ['./', './?source=pwa', 'register.js'];")}\n${read('skills/pwa-push/assets/push-sw.js')}`;
  return new Map(Object.entries({
    '/': get('html', page('Home')), '/about': get('html', page('About')), '/share': get('html', page('Share')),
    '/account/me': get('html', page('Private page of Ana')), '/secret-header': get('html', page('Not for caches'), { 'Cache-Control': 'private' }),
    '/offline.html': get('html', read('skills/pwa-service-worker/assets/offline.html')),
    '/sw.js': get('js', sw, { 'Cache-Control': 'no-cache' }),
    '/register.js': get('js', read('skills/pwa-updates/assets/register.js')), '/install.js': get('js', read('skills/pwa-install-prompt/assets/install.js')),
    '/outbox.js': get('js', read('skills/pwa-offline-data/assets/outbox.js')), '/live-connection.js': get('js', read('skills/pwa-offline-data/assets/live-connection.js')), '/session.js': get('js', read('skills/pwa-security/assets/session.js')),
    '/push-client.js': get('js', read('skills/pwa-push/assets/push-client.js')),
    '/manifest.webmanifest': get('manifest', read('skills/pwa-manifest/assets/manifest.webmanifest')),
    '/icons/icon-192.png': get('png', png(192)), '/icons/icon-512.png': get('png', png(512)), '/icons/maskable-512.png': get('png', png(512)), '/icons/badge-96.png': get('png', png(96)),
    '/apple.png': get('png', png(180)), '/assets/app.4f3a9c1b.js': get('js', 'window.part = "old";'),
  }));
}

/** Starts the site. `files` can be changed while it runs, `handle` answers addresses of its own. */
export async function start(files = goodFiles(), handle = () => false) {
  const hits = [];
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://x');
    hits.push(`${request.method} ${url.pathname}`);
    if (await handle(request, response, url)) return;
    const file = files.get(url.pathname);
    if (!file) { response.writeHead(404, { 'Content-Type': T.html }).end('<!doctype html><title>Not found</title><h1>Not found</h1>'); return; }
    response.writeHead(file.status || 200, { 'Content-Type': file.type, ...file.headers }).end(file.body);
  });
  const listen = (port) => new Promise((ok) => { server.listen(port, '127.0.0.1', ok); });
  await listen(0);
  server.unref(); // a failed check must not keep the file running
  const { port } = server.address();
  const stop = () => new Promise((ok) => { server.close(ok); server.closeAllConnections(); });
  return { files, hits, server, url: `http://127.0.0.1:${port}`, stop, again: () => listen(port) };
}
