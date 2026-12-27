#!/usr/bin/env node
/*
 * Checks a PWA from the outside and says what to fix. No packages, Node 20 or newer.
 *   node pwa-audit.mjs https://example.com/          a live site
 *   node pwa-audit.mjs ./dist                        a finished build on this computer
 *   Options: --json   --markdown   --strict (warnings fail too)
 * It reads files and headers. It does not run the site: use the pwa-test skill for real offline tests.
 * Exit code: 0 no errors, 1 errors found, 2 the check could not run.
 */
import { createServer } from 'node:http';
import { existsSync, realpathSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const target = args.find((arg) => !arg.startsWith('--'));
const GUIDE = 'https://www.pwa.live/learn/';
const found = [];
/** level: error (breaks something), warning (should be better), ok, skipped (could not be checked) */
const add = (level, area, title, fix = '', guide = '') => found.push({ level, area, title, fix, guide: guide && `${GUIDE}${guide}/` });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ico': 'image/x-icon' };
async function serve(folder) {
  const root = realpathSync(folder);
  const server = createServer((request, response) => {
    let path;
    try { path = resolve(join(root, decodeURIComponent(new URL(request.url, 'http://x').pathname))); } catch { response.writeHead(400).end(); return; }
    if (path !== root && !path.startsWith(root + sep)) { response.writeHead(403).end(); return; }
    if (existsSync(path) && statSync(path).isDirectory()) path = join(path, 'index.html');
    if (!existsSync(path)) { response.writeHead(404).end('Not found'); return; }
    response.writeHead(200, { 'Content-Type': MIME[extname(path).toLowerCase()] || 'application/octet-stream' }).end(readFileSync(path));
  });
  await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); });
  return server;
}

const LIMIT = 8 * 1024 * 1024;
async function get(url) {
  try {
    const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'pwa-skills-audit', Accept: '*/*' } });
    const parts = [];
    let size = 0;
    for await (const part of response.body ?? []) { size += part.length; if (size > LIMIT) break; parts.push(part); }
    const body = Buffer.concat(parts);
    return { ok: response.ok, status: response.status, url: response.url, headers: response.headers, body, text: body.toString('utf8') };
  } catch (error) { return { ok: false, status: 0, url: String(url), headers: new Headers(), body: Buffer.alloc(0), text: '', error: error.cause?.code || error.message }; }
}

const attributes = (tag) => Object.fromEntries([...tag.matchAll(/([a-z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)].map(([, name, a, b, c]) => [name.toLowerCase(), (a ?? b ?? c).replace(/&amp;/g, '&')]));
const tags = (html, name) => [...html.replace(/<!--[\s\S]*?-->/g, '').matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map(([tag]) => attributes(tag));
const inside = (url, scope) => url.origin === scope.origin && url.pathname.startsWith(scope.pathname);

/** Reads the real size from the file, because a wrong `sizes` value silently hides an icon. */
function picture(body) {
  if (body.length > 26 && body.readUInt32BE(0) === 0x89504e47) return { type: 'image/png', width: body.readUInt32BE(16), height: body.readUInt32BE(20), alpha: [4, 6].includes(body[25]) || body.includes('tRNS') };
  if (body.toString('latin1', 0, 4) === 'RIFF' && body.toString('latin1', 8, 12) === 'WEBP') {
    const kind = body.toString('latin1', 12, 16);
    if (kind === 'VP8X') return { type: 'image/webp', width: 1 + body.readUIntLE(24, 3), height: 1 + body.readUIntLE(27, 3) };
    if (kind === 'VP8L') { const bits = body.readUInt32LE(21); return { type: 'image/webp', width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) }; }
    return { type: 'image/webp', width: body.readUInt16LE(26) & 0x3fff, height: body.readUInt16LE(28) & 0x3fff };
  }
  if (body.length > 4 && body.readUInt16BE(0) === 0xffd8) {
    for (let at = 2; at + 9 < body.length && body[at] === 0xff;) {
      const mark = body[at + 1];
      if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return { type: 'image/jpeg', width: body.readUInt16BE(at + 7), height: body.readUInt16BE(at + 5) };
      at += 2 + body.readUInt16BE(at + 2);
    }
    return { type: 'image/jpeg' };
  }
  if (/<svg[\s>]/i.test(body.toString('utf8', 0, 2000))) return { type: 'image/svg+xml', any: true };
  return null;
}

async function checkImages(list, base, area) {
  return Promise.all(list.map(async (item) => {
    const response = await get(new URL(item.src, base));
    const real = response.ok ? picture(response.body) : null;
    const name = String(item.src).slice(0, 90);
    if (!response.ok) { add('error', area, `${name} does not load (${response.status || response.error}).`, 'Fix the address or add the file.'); return null; }
    if (!real) { add('error', area, `${name} is not a picture.`, 'The server probably answers with a web page. Check the address.'); return null; }
    const sizes = String(item.sizes || '').toLowerCase().split(/\s+/).filter(Boolean);
    if (real.width && sizes.length && !sizes.includes('any') && !sizes.includes(`${real.width}x${real.height}`)) add('error', area, `${name} says ${sizes.join(' ')} but is ${real.width}x${real.height}.`, 'Write the real size, or export the picture again.', 'icons-and-maskable-icons');
    if (item.type && item.type !== real.type) add('warning', area, `${name} says ${item.type} but is ${real.type}.`, 'Write the real type.');
    return { ...item, real };
  }));
}

async function checkManifest(page, scopeOfPage) {
  const link = tags(page.text, 'link').find((tag) => /(^|\s)manifest(\s|$)/i.test(tag.rel || '') && tag.href);
  if (!link) { add('error', 'Manifest', 'The page has no manifest link.', 'Add <link rel="manifest" href="/manifest.webmanifest"> to every page.', 'web-app-manifest'); return null; }
  const response = await get(new URL(link.href, page.url));
  if (!response.ok) { add('error', 'Manifest', `The manifest does not load (${response.status || response.error}).`, `Check ${response.url}. A sign-in wall in front of it needs crossorigin="use-credentials" on the link.`, 'web-app-manifest'); return null; }
  let manifest;
  try { manifest = JSON.parse(response.text.replace(/^\uFEFF/, '')); if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw new Error('it is not an object'); } catch (error) { add('error', 'Manifest', `The manifest is not valid JSON: ${error.message}`, 'Remove comments and trailing commas.', 'web-app-manifest'); return null; }
  add('ok', 'Manifest', 'The manifest loads.');
  const type = (response.headers.get('content-type') || '').split(';')[0];
  if (!/json/.test(type)) add('warning', 'Manifest', `The manifest is sent as ${type || 'no type'}.`, 'Send it as application/manifest+json.');
  if (!manifest.name && !manifest.short_name) add('error', 'Manifest', 'The app has no name.', 'Add name, and short_name with 12 characters or fewer.', 'web-app-manifest');
  else if (String(manifest.short_name || manifest.name).length > 12) add('warning', 'Manifest', `"${manifest.short_name || manifest.name}" may be cut under the icon.`, 'Use a short_name with 12 characters or fewer.');

  let begin = null;
  try { begin = new URL(manifest.start_url || page.url, response.url); } catch { add('error', 'Manifest', 'start_url is not a valid address.', 'Use a path such as "/".', 'manifest-id-scope-start-url'); }
  let scope = null;
  if (begin) {
    if (!manifest.start_url) add('error', 'Manifest', 'start_url is missing.', 'Add "start_url": "/".', 'manifest-id-scope-start-url');
    try { scope = new URL(manifest.scope || '.', manifest.scope ? response.url : begin); } catch { add('error', 'Manifest', 'scope is not a valid address.', 'Use a path such as "/".', 'manifest-id-scope-start-url'); }
    if (begin.origin !== scopeOfPage.origin) add('error', 'Manifest', 'start_url is on another domain, so the browser ignores it.', 'Use an address on this domain.', 'manifest-id-scope-start-url');
    else {
      if (scope && !inside(begin, scope)) add('error', 'Manifest', 'start_url is outside scope.', 'Make scope a folder that contains start_url.', 'manifest-id-scope-start-url');
      const opened = await get(begin);
      if (!opened.ok) add('error', 'Manifest', `The start page does not open (${opened.status || opened.error}).`, 'start_url must open for everyone, also signed out.', 'manifest-id-scope-start-url');
      else if (scope && !inside(new URL(opened.url), scope)) add('error', 'Manifest', `The start page redirects out of the app to ${opened.url}.`, 'Point start_url at a page inside scope that opens for everyone.', 'manifest-id-scope-start-url');
    }
    if (scope && scope.origin === scopeOfPage.origin && !inside(new URL(page.url), scope)) add('warning', 'Manifest', 'This page is outside the scope of its own app.', 'Check scope, or remove the manifest link here.', 'manifest-id-scope-start-url');
  }
  if (!manifest.id) add('warning', 'Manifest', 'id is missing, so changing start_url later creates a second app.', `Add "id": ${JSON.stringify(manifest.start_url || '/')} (the current start_url, so people who installed it keep their app).`, 'manifest-id-scope-start-url');
  const modes = ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'];
  if (![manifest.display, ...(Array.isArray(manifest.display_override) ? manifest.display_override : [])].some((mode) => modes.includes(mode))) add('error', 'Manifest', `display is ${manifest.display || 'missing'}, so the site opens as a normal tab.`, 'Add "display": "standalone".', 'display-modes');
  if (manifest.prefer_related_applications === true) add('error', 'Manifest', 'prefer_related_applications is true, so browsers do not offer the web app.', 'Remove it.', 'install-criteria');
  if (!manifest.description) add('warning', 'Manifest', 'description is missing.', 'Say in one or two sentences what the app does. The install window shows it.', 'richer-install-ui');
  for (const name of ['theme_color', 'background_color']) if (!manifest[name]) add('warning', 'Manifest', `${name} is missing.`, 'Add it: it colors the start screen and the title bar.', 'web-app-manifest');

  const icons = Array.isArray(manifest.icons) ? manifest.icons.filter((icon) => icon && icon.src) : [];
  const checked = (await checkImages(icons, response.url, 'Icons')).filter(Boolean);
  const purpose = (icon) => String(icon.purpose || 'any').toLowerCase().split(/\s+/);
  const normal = checked.filter((icon) => purpose(icon).includes('any'));
  for (const size of [192, 512]) if (!normal.some(({ real }) => real.any || (real.width >= size && real.width === real.height))) add('error', 'Icons', `There is no square ${size} x ${size} icon.`, `Add a ${size} x ${size} PNG with purpose "any".`, 'icons-and-maskable-icons');
  if (!checked.some((icon) => purpose(icon).includes('maskable'))) add('warning', 'Icons', 'There is no maskable icon, so Android puts the logo on a white shape.', 'Add a 512 x 512 icon with purpose "maskable" and the logo inside the middle 80%.', 'icons-and-maskable-icons');
  if (checked.some((icon) => purpose(icon).includes('any') && purpose(icon).includes('maskable'))) add('warning', 'Icons', 'One icon is used for both "any" and "maskable".', 'Make two files: the same picture is cut off in one place or too small in the other.', 'icons-and-maskable-icons');
  if (normal.length && !found.some(({ level, area }) => area === 'Icons' && level === 'error')) add('ok', 'Icons', 'The icons load and have the right size.');

  const shots = Array.isArray(manifest.screenshots) ? manifest.screenshots.filter((shot) => shot && shot.src) : [];
  if (!shots.length) add('warning', 'Screenshots', 'There are no screenshots, so Chrome shows only a small install window.', 'Add a few with form_factor "narrow" and "wide".', 'richer-install-ui');
  for (const shot of (await checkImages(shots, response.url, 'Screenshots')).filter(Boolean)) {
    const { width, height } = shot.real;
    if (width && (Math.min(width, height) < 320 || Math.max(width, height) > 3840 || Math.max(width, height) > 2.3 * Math.min(width, height))) add('warning', 'Screenshots', `${shot.src} is ${width}x${height}, which Chrome does not accept.`, 'Each side needs 320 to 3840 pixels, and the long side at most 2.3 times the short one.', 'richer-install-ui');
  }
  for (const form of ['narrow', 'wide']) if (shots.length && !shots.some((shot) => shot.form_factor === form)) add('warning', 'Screenshots', `No screenshot has form_factor "${form}".`, `Add one for ${form === 'wide' ? 'computers' : 'phones'}.`, 'richer-install-ui');
  for (const shortcut of Array.isArray(manifest.shortcuts) ? manifest.shortcuts : []) {
    let url = null;
    try { url = new URL(shortcut.url, response.url); } catch { /* handled below */ }
    if (!url || !shortcut.name || (scope && !inside(url, scope))) add('error', 'Manifest', `The shortcut "${shortcut.name || shortcut.url}" is ignored.`, 'It needs a name and an address inside scope.', 'richer-install-ui');
  }
  return { manifest, scope };
}

function checkPage(page) {
  const meta = tags(page.text, 'meta');
  const viewport = meta.find((tag) => tag.name?.toLowerCase() === 'viewport')?.content || '';
  if (!/width\s*=\s*device-width/i.test(viewport)) add('error', 'Page', 'The page is not set up for phones.', 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.');
  if (/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0+)?\s*(,|$)/i.test(viewport)) add('warning', 'Page', 'People cannot zoom in.', 'Remove user-scalable=no and maximum-scale=1.');
  if (!tags(page.text, 'html')[0]?.lang) add('warning', 'Page', 'The page does not say its language.', 'Add lang="en" (or your language) to <html>.');
  if (!meta.some((tag) => tag.name?.toLowerCase() === 'theme-color')) add('warning', 'Page', 'There is no theme-color.', 'Add <meta name="theme-color" content="#1d4ed8">.');
}

async function checkAppleIcon(page) {
  const link = tags(page.text, 'link').find((tag) => /apple-touch-icon/i.test(tag.rel || '') && tag.href);
  if (!link) { add('warning', 'iPhone', 'There is no apple-touch-icon.', 'Add an opaque 180 x 180 PNG: <link rel="apple-touch-icon" href="/apple-touch-icon.png">.', 'install-on-ios'); return; }
  const response = await get(new URL(link.href, page.url));
  const real = response.ok ? picture(response.body) : null;
  if (!real) add('error', 'iPhone', 'The apple-touch-icon does not load.', 'Fix the address.', 'install-on-ios');
  else if (real.width && real.width < 180) add('warning', 'iPhone', `The apple-touch-icon is ${real.width} pixels wide.`, 'Use 180 x 180.', 'install-on-ios');
  else add('ok', 'iPhone', 'The apple-touch-icon loads.');
}

async function checkWorker(page, app, live) {
  const own = new URL(page.url).origin;
  const scripts = tags(page.text, 'script').filter((tag) => tag.src).map((tag) => new URL(tag.src, page.url)).filter((url) => url.origin === own).slice(0, 25);
  const code = [page.text, ...(await Promise.all(scripts.map(async (url) => (await get(url)).text)))].join('\n');
  const named = [...code.matchAll(/serviceWorker\s*(?:\)|\])?\s*\??\.\s*register\(\s*(?:new URL\(\s*)?["'`]([^"'`$]+)["'`]/g)].map(([, url]) => url);
  const guesses = ['/sw.js', '/service-worker.js', '/serviceworker.js', '/ngsw-worker.js', '/serwist/sw.js', '/firebase-messaging-sw.js'];
  let worker = null;
  for (const url of new Set([...named, ...guesses])) {
    let address;
    try { address = new URL(url, page.url); } catch { continue; }
    if (address.origin !== own) continue;
    const response = await get(address);
    if (response.ok && !/^\s*</.test(response.text) && /addEventListener|onfetch|importScripts|precache|import\s*["'{(]/.test(response.text)) { worker = { ...response, named: named.includes(url) }; break; }
    if (named.includes(url)) { add('error', 'Service worker', `The page registers ${url}, but that file is not a service worker (${response.status || response.error}).`, 'Check the address. Single-page apps often answer with index.html.', 'service-workers-explained'); return; }
  }
  if (!worker) { add('warning', 'Service worker', 'No service worker was found, so the app shows an error offline.', 'Add one with an offline page. If yours has an unusual address, use the offline check of the pwa-test skill.', 'service-workers-explained'); return; }
  const url = new URL(worker.url);
  const text = worker.text;
  add('ok', 'Service worker', `${url.pathname} was found${worker.named ? '' : ' by its usual name'}.`);
  if (new URL(url).origin !== own) add('error', 'Service worker', 'The file redirects to another domain.', 'Serve it from your own domain without a redirect.');
  if (!/javascript/i.test(worker.headers.get('content-type') || '')) add('error', 'Service worker', `It is sent as ${worker.headers.get('content-type') || 'no type'}, so browsers refuse it.`, 'Send it as text/javascript.', 'debugging-service-workers');
  if (live) {
    const cache = worker.headers.get('cache-control') || '';
    const age = Number(/max-age=(\d+)/.exec(cache)?.[1] ?? 0);
    if (age > 0 && !/no-cache|no-store/.test(cache)) add('warning', 'Service worker', `It may be kept for ${age} seconds, which can delay a fix.`, 'Send Cache-Control: no-cache for this file, also at the CDN.', 'service-worker-lifecycle');
    else if (!cache) add('warning', 'Service worker', 'It has no Cache-Control header, so a CDN may keep an old copy.', 'Send Cache-Control: no-cache for this file.', 'service-worker-lifecycle');
  } else add('skipped', 'Service worker', 'Caching headers depend on your server. Check the live site too.');
  const allowed = worker.headers.get('service-worker-allowed');
  const reach = new URL(allowed || './', url);
  if (app?.scope && app.scope.origin === own && !inside(app.scope, reach)) add('warning', 'Service worker', `It can only look after ${reach.pathname}, but the app covers ${app.scope.pathname}.`, 'Move the file to the root folder, or send Service-Worker-Allowed.', 'debugging-service-workers');
  const library = /workbox|serwist|precacheAndRoute|ngsw|__WB_/i.test(text);
  if (!library && !/addEventListener\(\s*["'`]fetch["'`]|onfetch\s*=/.test(text) && !/importScripts/.test(text)) add('warning', 'Service worker', 'It does not answer requests, so nothing works offline.', 'Add a fetch event with an offline page.', 'offline-fallback-page');
  const foreign = [...text.matchAll(/importScripts\(\s*["'`](https?:\/\/[^"'`]+)/g)].map(([, address]) => new URL(address)).filter((address) => address.origin !== own);
  if (foreign.length) add('warning', 'Service worker', `It loads code from ${foreign[0].hostname}, which gets full control over the site.`, 'Put that code into your own build.', 'pwa-security');
  if (!library && /caches\.open/.test(text) && !/caches\.delete|\.delete\(/.test(text)) add('warning', 'Service worker', 'Old caches are never deleted.', 'Delete them in the activate event.', 'service-worker-lifecycle');
  if (/addEventListener\(\s*["'`]push["'`]/.test(text) && !/showNotification/.test(text)) add('warning', 'Service worker', 'It receives push messages but shows no notification.', 'Show one for every push, or the browser may take the permission away.', 'web-push-notifications');
}

function checkSecurity(page, live) {
  const url = new URL(page.url);
  if (!live) { add('skipped', 'Security', 'HTTPS and security headers depend on your server. Check the live site too.'); return; }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:') { add(local ? 'skipped' : 'error', 'Security', local ? 'Localhost needs no HTTPS. The live site does.' : 'The site has no HTTPS, so it cannot be a PWA.', local ? '' : 'Turn on HTTPS and redirect HTTP to it.', local ? '' : 'pwa-security'); if (!local) return; } else {
    add('ok', 'Security', 'The site uses HTTPS.');
    if (!page.headers.get('strict-transport-security')) add('warning', 'Security', 'There is no HSTS header.', 'Send Strict-Transport-Security: max-age=31536000 once every address works with HTTPS.', 'pwa-security');
    if (/<(?:script|link|img|iframe)\b[^>]+(?:src|href)\s*=\s*["']http:\/\/(?!localhost)/i.test(page.text.replace(/<link\b[^>]*rel=["']?(?:canonical|alternate|profile|pingback)[^>]*>/gi, ''))) add('warning', 'Security', 'The page loads something over plain HTTP.', 'Change those addresses to https.', 'pwa-security');
  }
  const policy = page.headers.get('content-security-policy');
  if (!policy) add('warning', 'Security', 'There is no Content Security Policy.', 'Start with Content-Security-Policy-Report-Only and read the reports first.', 'pwa-security');
  if ((page.headers.get('x-content-type-options') || '').toLowerCase() !== 'nosniff') add('warning', 'Security', 'X-Content-Type-Options is missing.', 'Send X-Content-Type-Options: nosniff.', 'pwa-security');
}

function print(result) {
  const names = { error: 'ERROR', warning: 'WARN ', skipped: 'SKIP ', ok: 'OK   ' };
  const order = ['error', 'warning', 'skipped', 'ok'];
  const sorted = [...result.findings].sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
  if (flag('json')) { console.log(JSON.stringify(result, null, 2)); return; }
  if (flag('markdown')) {
    console.log(`## PWA Check: ${result.target}\n\n${result.errors} errors, ${result.warnings} warnings\n\n| | Area | Finding | Fix |\n|---|---|---|---|`);
    const cell = (text) => String(text).replace(/\|/g, '\\|').replace(/</g, '&lt;').replace(/\s*\n\s*/g, ' ');
    for (const item of sorted) console.log(`| ${names[item.level].trim()} | ${item.area} | ${cell(item.title)} | ${cell(item.fix)}${item.guide ? ` [Guide](${item.guide})` : ''} |`);
    return;
  }
  console.log(`PWA check of ${result.target}\n`);
  for (const item of sorted) console.log(`${names[item.level]} ${item.area}: ${item.title}${item.fix ? `\n      Fix: ${item.fix}` : ''}${item.guide ? `\n      Guide: ${item.guide}` : ''}`);
  console.log(`\n${result.errors} errors, ${result.warnings} warnings.`);
}

async function main() {
  if (!target) throw new Error('What should I check? node pwa-audit.mjs https://example.com/ or node pwa-audit.mjs ./dist');
  const live = /^https?:\/\//i.test(target);
  let server = null;
  let address = target;
  if (!live) {
    if (!existsSync(target) || !statSync(target).isDirectory()) throw new Error(`${target} is not a web address and not a folder.`);
    if (!existsSync(join(target, 'index.html'))) throw new Error(`${target} has no index.html. Give me the folder with the finished build, or a web address.`);
    server = await serve(target);
    address = `http://127.0.0.1:${server.address().port}/`;
  }
  try {
    const page = await get(new URL(address));
    if (!page.ok) throw new Error(`${target} does not open (${page.status || page.error}).`);
    if (!/<(!doctype html|html|head|body)/i.test(page.text)) throw new Error(`${target} is not a web page.`);
    checkPage(page);
    checkSecurity(page, live);
    const app = await checkManifest(page, new URL(page.url));
    await Promise.all([checkAppleIcon(page), checkWorker(page, app, live)]);
    const count = (level) => found.filter((item) => item.level === level).length;
    const result = { target, checked: new Date().toISOString(), errors: count('error'), warnings: count('warning'), findings: found };
    print(result);
    process.exitCode = result.errors || (flag('strict') && result.warnings) ? 1 : 0;
  } finally { server?.close(); server?.closeAllConnections(); }
}
main().catch((error) => { console.error(error.message); process.exitCode = 2; });
