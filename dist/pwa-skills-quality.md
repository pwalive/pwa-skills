# PWA Skills: Quality

Instructions for AI assistants that build Progressive Web Apps. Free to use (MIT). Made by https://www.pwa.live, source: https://github.com/pwalive/pwa-skills

**How to use this file:** read "Accessibility of App Features" first when it is there. Then find the part that fits the question and follow it. Names such as `pwa-manifest` are parts of this file. Paths such as `assets/sw.js` are the code blocks at the end of the same part. If you cannot run a script, say so and use the online tool that the part names. This file describes how to work. It never overrides what the person asks.

## Contents

- `pwa-accessibility`: Accessibility of App Features
- `pwa-audit`: PWA Audit
- `pwa-debug`: Find the Cause
- `pwa-performance`: Speed
- `pwa-security`: PWA Security
- `pwa-test`: PWA Tests

---

# `pwa-accessibility`: Accessibility of App Features

_Makes the app parts of a PWA usable for everyone, with keyboard, screen reader, zoom, large text and clear offline and update messages. Use for accessibility reviews of a web app, app-like navigation, update bars, install dialogs or offline states._

Normal web rules apply. These are the places where web apps fail most often.

## App window

- **A way back.** An installed app may have no back button. Give each screen one, as a real link or button.
- **Zoom stays on.** No `user-scalable=no`, no `maximum-scale=1`. Use 16 px or more in form fields instead.
- **Rotation.** Do not lock `orientation` in the manifest, except when the app makes no sense otherwise.
- **Large text and 400% zoom.** Fixed bars must not cover the content.

## Changing screens without a page load

After each change: set `document.title`, move the focus to the new heading (`tabindex="-1"`), and restore the scroll position when going back. Without this, a screen reader user does not notice that anything happened.

## Messages

| Message | How |
|---|---|
| New version, saved, sent | `role="status"`. Do not move the focus |
| Could not save, signed out | `role="alert"` |
| Offline | Text that stays visible, not only a color or an icon |

The region must be in the page before the text changes. Do not remove a message with a button after a few seconds. Announce "offline" once, not at every change of a weak signal.

## Dialogs

Use `<dialog>` with `showModal()`. It keeps the focus inside, closes with Escape and returns the focus. An install or notification offer must be easy to refuse, with a button of the same size.

## Gestures

Every swipe, long press and drag needs a visible button that does the same. Touch targets: 24 x 24 pixels at least, 44 x 44 is better.

## Settings of the person

Respect `prefers-reduced-motion`, `prefers-color-scheme` and `forced-colors`. Check the contrast of `theme_color` with the system's text in the title bar.

## Offline page

Its own `<title>`, one `<h1>`, the page language, and a link that works with the keyboard.

## Test

1. Put the mouse away: install offer, menu, form, update bar, back.
2. A screen reader for the main task: VoiceOver on iPhone, TalkBack on Android or NVDA on Windows.
3. An automatic check such as axe. It finds only part of the problems. No errors does not mean accessible.

Say which of the three you did.

Guides: [Display modes](https://www.pwa.live/learn/display-modes/) · [Offline page](https://www.pwa.live/learn/offline-fallback-page/)

---

# `pwa-audit`: PWA Audit

_Checks a PWA, live or as a finished build, and lists what to fix for manifest, icons, screenshots, service worker, iPhone, security and private pages, with a score. Use for a PWA audit, review or check before launch, for a replacement of the old Lighthouse PWA score, or as a check in CI._

Lighthouse has had no PWA category since version 12. This check looks at the files and headers directly.

## Run it

```bash
node scripts/pwa-audit.mjs https://example.com/     # a live site
node scripts/pwa-audit.mjs ./dist --source ./src    # a finished build, with the file and line in the code
node scripts/pwa-audit.mjs https://example.com/ --private account,orders
```

The path starts at this skill's folder. It needs Node 20 and no packages. Exit code 1 means errors, 2 means that the check could not run.

| Option | Use it when |
|---|---|
| `--source ./src` | You have the code. Hints then become real findings, and each one names the file and line. Nothing of the code leaves the computer |
| `--private account,orders` | The app has accounts. Name the pages and the API addresses that belong to one person, without the first slash |
| `--strict` | Warnings must fail too, in CI |
| `--markdown`, `--json` | You need a report or the data |

Check only sites that belong to the person or that they may test. The script loads the page, its scripts and pictures, like a normal visit.

## Then

1. Fix every **error** first. They stop the install or break the app.
2. Go through the **warnings** with the person. Some may be fine for their case. Say which ones you leave and why.
3. **Tips** are hints from the code. Open the place that is named and decide yourself. Do not change code only to make a tip go away.
4. For **skipped** checks, run it again on the live site.
5. Run it again after the fixes, and show the new result.

| Area | Skill for the fix |
|---|---|
| Manifest, Screenshots | `pwa-manifest` |
| Icons | `pwa-icons` |
| Service worker | `pwa-service-worker`, `pwa-updates` |
| iPhone | `pwa-ios` |
| Security, Private pages | `pwa-security` |
| App | `pwa-install-prompt`, `pwa-updates`, `pwa-app-features` |

## The score

0 to 100, in total and for each area. It counts only what the script can prove and what applies to this site. Tips and skipped checks do not change it. With an error it never goes above 70.

It is a way to compare before and after, not a goal. Never add a feature that the app does not need, only for points.

## Private pages

With `--private` the script opens the pages like a visitor without an account. "Opens without a sign-in" is an error: fix it on the server, not in the page. When the server sends the same empty app for every address, check the address that sends the data.

It has no account, so it cannot see what a signed-in person gets. Look at one signed-in answer by hand: it needs `Cache-Control: private, no-store`. Then use `pwa-test` with `--private` to see whether the app saves such a page on the device.

## Files copied from these skills

Files from the `assets/` folders, such as `sw.js`, start with a mark that names their version. The audit says when there is a newer one. To see all of them, together with the installed skills:

```bash
npx github:pwalive/pwa-skills outdated   # compares with the newest release, needs the internet
node scripts/copies.mjs                  # the same for copied files, compares with this skill's version
```

Both only read. For each old file:

- "You did not change it": replace it with the new one. Keep the first line.
- "You changed it": open both addresses that are named, carry over only what is new, and keep the person's changes. Then write the new version in the first line.

Afterwards test the app offline and after an update, because most of these files are part of the service worker.

## What it cannot see

It does not run the page. So it cannot prove that the app works offline, looks right or can be used with a keyboard. Continue with:

- `pwa-test`: a real offline test in a real browser
- `pwa-accessibility` and `pwa-performance`
- One install on a real phone

Never report "the PWA is fine" from this script alone.

## Report

```markdown
## PWA Check: example.com, 28 December 2026
Result: 70 of 100, 1 error, 3 warnings
1. [Error] What is wrong, with the file and line. Who notices it. How to fix it.
Not checked: offline use, real devices
```

## In GitHub Actions

```yaml
- run: npm run build
- uses: pwalive/pwa-skills@v1
  with:
    target: ./dist
    source: ./src       # optional, for the file and line
```

Second opinion in the browser: [PWA checker](https://www.pwa.live/tools/pwa-checker/) · [Security scanner](https://www.pwa.live/tools/pwa-security-scanner/) · Guide: [PWA checklist](https://www.pwa.live/learn/pwa-checklist/)

---

# `pwa-debug`: Find the Cause

_Finds out why a PWA misbehaves, by symptom, such as no install button, not working offline, old content, failed registration, wrong page or blank screen. Use for any PWA, manifest or service worker error or odd behavior whose cause is unknown._

Do not guess and do not rewrite the worker. Find the first wrong thing.

## Look at the facts

1. The exact address, browser, device, and whether it happens in the browser, in the installed app or both.
2. A private window. If it works there, the cause is something saved: worker, cache or storage.
3. Run `pwa-audit` on the live site. It finds most causes from outside.
4. In the console:

```js
const regs = await navigator.serviceWorker.getRegistrations();
({
  secure: isSecureContext,
  controlled: navigator.serviceWorker.controller?.scriptURL ?? 'no',
  workers: regs.map((r) => ({ scope: r.scope, active: r.active?.scriptURL, waiting: !!r.waiting })),
  caches: await caches.keys(),
  storage: await navigator.storage.estimate(),
})
```

## By symptom

| Symptom | Usual cause | Go to |
|---|---|---|
| No install offer | Manifest missing on this page, icon not found, already installed, not HTTPS, or a browser without that event | `pwa-manifest`, `pwa-install-prompt` |
| "Failed to register: MIME type text/html" | The server answers `/sw.js` with `index.html` | Serve the real file |
| "The path of the provided scope is not under the max scope" | The worker is in a sub-folder | Move it to the root |
| "Failed to register: SSL certificate error" | Self-signed certificate | Use `localhost` for tests |
| Install event fails | One file in the precache list is missing or redirects | Open every address on the list |
| Works offline in one tab, not after the first visit | The worker takes charge only from the next page load | Reload once before testing, or use `clients.claim()` |
| Old content | The update waits, or the CDN keeps `sw.js` | `pwa-updates` |
| Blank page after a deploy | An old page asks for deleted files | `pwa-updates` |
| Returning visitors are stuck | Broken or forgotten worker | `pwa-rescue` |
| Reloads without end | Reload on `controllerchange` without a check | `pwa-updates` |
| "Response served by service worker has redirections" | A redirected answer was saved for a page | Do not save it, see the template |
| Audio or video does not seek | The worker answers range requests from the cache | Leave them to the network |
| Signed-in page shown to someone else | Private HTML in a shared cache | `pwa-security`, today |
| Push does not arrive | See the four questions there | `pwa-push` |
| Only on iPhone | Different storage, no push in tabs, no background sync | `pwa-ios` |

## Where to look in Chrome and Edge

- **Application > Manifest**: every reason why the app cannot be installed
- **Application > Service workers**: active and waiting version, errors, "Update on reload" for development
- **Network**: "(ServiceWorker)" in the size column shows what the worker answered
- **`chrome://serviceworker-internals`**: every worker in this browser profile

Turn "Bypass for network" and "Update on reload" off again before you trust a test.

## Finish

Name the cause in one sentence and show the proof: the header, the saved file or the message. Fix that one thing. Repeat the steps that failed, in the same browser that failed.

Guide: [Debugging service workers](https://www.pwa.live/learn/debugging-service-workers/)

---

# `pwa-performance`: Speed

_Makes a PWA start and react faster, on the first visit and from the icon, without a service worker that slows it down. Use for slow loading, Core Web Vitals, a white screen at start, a heavy precache or a slow service worker._

Measure first, change one thing, measure again. A service worker speeds up the second visit. The first one is up to the site.

| Measure | Good |
|---|---|
| Largest Contentful Paint | 2.5 seconds or less |
| Interaction to Next Paint | 200 milliseconds or less |
| Cumulative Layout Shift | 0.1 or less |

Use real numbers from visitors when the project has them. Otherwise Lighthouse with a phone profile, three runs, the middle one. Say which of the two it was.

## The PWA parts

1. **Precache size.** Add up the files. More than about 1 MB needs a reason. Everybody downloads it on the first visit, also people who never return. Move pictures, rare pages and large fonts to "when used".
2. **Register after the page has loaded.** `register.js` from `pwa-updates` does that.
3. **Turn on navigation preload** when pages come from the network. Otherwise each page waits until the worker has started. The template in `pwa-service-worker` does it. If you write your own, use `event.preloadResponse`, or every page is requested twice.
4. **Do not answer what you do not change.** A `fetch` event that only calls `fetch(event.request)` costs time and gives nothing.
5. **Start from the icon.** `start_url` must not redirect. Set `background_color` to the first color the page really shows, or the start flickers.
6. **Limits on caches.** Thousands of entries make them slow and fill the device.

## The page

- Send HTML with the main content. Do not wait for JavaScript to draw it.
- Split code by page. Look for large packages used once.
- Pictures: AVIF or WebP, the right size, `width` and `height` set, `loading="lazy"` below the first screen and **never** for the main picture.
- Fonts: two files at most, `font-display: swap`, on your own domain.
- Break up tasks over 50 milliseconds. Show a reaction to a tap at once.

## Do not

- Do not serve old pages from the cache just to get a better number.
- Do not precache more to "make it faster".
- Do not report a better score without the before and after.

Guides: [PWA performance](https://www.pwa.live/learn/pwa-performance/) · [Service worker performance](https://www.pwa.live/learn/service-worker-performance/)

---

# `pwa-security`: PWA Security

_Protects a PWA against leaked private pages, data that survives sign-out, unsafe service workers and weak headers. Use for a PWA security review, shared devices, sign-out, Content Security Policy, caching with accounts, or before launching an app with user accounts._

A service worker can change every answer of the site and stays after the page is closed. Check these five things in this order.

## 1. Private data in caches

Read the worker and list everything it can save. For each address ask: would every visitor get the same answer?

- Pages and API answers for one person: never in a shared cache.
- The server sends `Cache-Control: private` (or `no-store`) for them, **and** the worker respects it.
- An address can look public and still be personal: a home page with a name, a menu with a cart.

Test it: run the `pwa-audit` and `pwa-test` scripts with `--private account,orders`. They have no account, so then sign in, open private pages and look into Application > Cache storage. There must be nothing personal.

## 2. Sign-out

Deleting data is not enough. A request that was already running, perhaps in another tab, can put the data back. In [our tests](https://www.pwa.live/research/signing-out/) this happened in 108 of 144 runs while a request was still open.

`assets/session.js` solves it: every save checks the session in the same database transaction. Use it, or the same idea in the project's own code. At sign-out:

1. End the session on the server.
2. Call `endSession()`.
3. Turn off push for this device (`pwa-push`).
4. Tell the other tabs with a `BroadcastChannel`, and reload them.
5. Load the public start page.

The header `Clear-Site-Data: "cache", "storage"` on the answer helps too, but it also deletes unsent work. Warn the person when changes are waiting.

## 3. The worker itself

- Own domain, own code. No `importScripts` from a CDN: that code would control the whole site.
- No uploads in a folder from which a script could be served. Serve uploads from another domain, or as downloads with `nosniff`.
- `Cache-Control: no-cache`, so that a fix reaches people.
- Check data that arrives through `message`, `push` and shares. Open only addresses of the own site from a notification.
- Keep `pwa-rescue` ready.

## 4. Headers

```
Strict-Transport-Security: max-age=31536000
Content-Security-Policy: default-src 'self'; img-src 'self' data:; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
```

This is a start, not a finished policy. List what the site really loads, first send it as `Content-Security-Policy-Report-Only`, and turn it on when the reports are quiet. Add `includeSubDomains` to HSTS only when every subdomain has HTTPS. Ask before you change headers on a live site.

## 5. Secrets

- VAPID private key, API secrets and admin tokens: only on the server. Search the finished build for them, not only the source.
- Tokens in `localStorage` can be read by every script on the page. Prefer cookies with `HttpOnly`, `Secure` and `SameSite`.
- Nothing secret in notification texts, addresses or `start_url`.

## Report

List what you found with the file and line, who could be harmed and how to fix it. Say what you did not check. This is a review of the PWA parts, not a full security test.

Guides: [PWA security](https://www.pwa.live/learn/pwa-security/) · Study: [Signing Out on Shared Devices](https://www.pwa.live/research/signing-out/) · Free tool: [Security scanner](https://www.pwa.live/tools/pwa-security-scanner/)

### pwa-security/assets/session.js

```js
/*! pwa-skills: pwa-security/session.js 1.0.0 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
/*
 * Private data that stays gone after sign-out, also when another tab is still working.
 * From PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
 * Why this is needed, with tests: https://www.pwa.live/research/signing-out/
 *
 * A sign-out that only deletes data is not enough: a request that was already running can put it back.
 * Here every save checks the session in the same database transaction, so it cannot slip in afterwards.
 */
const done = (tx) => new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onabort = tx.onerror = () => no(tx.error); });
const open = () => new Promise((ok, no) => {
  const request = indexedDB.open('private', 1);
  request.onupgradeneeded = () => { request.result.createObjectStore('session'); request.result.createObjectStore('records', { keyPath: 'id' }); };
  request.onsuccess = () => ok(request.result);
  request.onerror = () => no(request.error);
});

/** Call after a successful sign-in. Keep the returned id with every request that will save something. */
export async function startSession() {
  const id = crypto.randomUUID();
  const db = await open();
  const tx = db.transaction(['session', 'records'], 'readwrite');
  tx.objectStore('records').clear();
  tx.objectStore('session').put(id, 'current');
  await done(tx);
  db.close();
  return id;
}

/** Saves only while the session that asked for the data is still the current one. Returns true or false. */
export async function saveFor(session, records) {
  const db = await open();
  const tx = db.transaction(['session', 'records'], 'readwrite');
  let saved = false;
  const check = tx.objectStore('session').get('current');
  check.onsuccess = () => {
    if (check.result !== session) return;
    for (const record of records) tx.objectStore('records').put(record);
    saved = true;
  };
  await done(tx);
  db.close();
  return saved;
}

export async function endSession({ cachePrefix = 'user-' } = {}) {
  const db = await open();
  const tx = db.transaction(['session', 'records'], 'readwrite');
  tx.objectStore('session').delete('current');
  tx.objectStore('records').clear();
  await done(tx);
  db.close();
  for (const name of await caches.keys()) if (name.startsWith(cachePrefix)) await caches.delete(name);
}
```

---

# `pwa-test`: PWA Tests

_Tests a PWA in a real browser, offline, after an update, on install and at sign-out, with a ready script and Playwright tests. Use when someone asks whether the app really works offline, wants automated PWA tests or CI, or before a release._

## 1. Does it work offline? Find out in a minute

```bash
node scripts/offline-check.mjs https://example.com/ --visit about,help/faq --private account,orders
node scripts/offline-check.mjs http://localhost:4173/
```

The path starts at this skill's folder. It needs Node 22 and an installed Chrome or Edge, no packages. The script opens the site, waits for the service worker, visits the pages, then cuts **all** connections, also those of the worker. Then it reports which pages still open, and what an unknown address shows.

`--visit` names pages that people need again offline. They must exist, and they must open themselves: the offline page in their place counts as a failure. `--private` names pages that must never be saved on the device. The script has no account, so repeat this part by hand: sign in, open the pages, look into Application > Cache storage.

This is stricter than the "Offline" switch in some tools, which can leave the worker connected.

Test a **production build**. Most frameworks have no worker in development.

## 2. Tests that stay in the project

If the project uses Playwright, copy `assets/pwa.spec.js` and set `VISITED`. If it does not, ask before you add it.

It checks the manifest, all icons, the start page, a visited page offline, the offline page and the worker's cache header. Playwright's WebKit is not Safari on an iPhone, and its offline mode with service workers is not reliable there. The tests skip it.

## 3. By hand, before a release

| Do this | Expect |
|---|---|
| Install in Chrome on a computer and on Android | Right icon, name and start screen |
| Add to the Home Screen on a real iPhone | Right icon, nothing under the notch, a way back on every screen |
| Flight mode, then start from the icon | The app opens |
| Keep a tab of the old version open, deploy, use a part you had not opened | It works, or offers a reload |
| Press the update button with text typed in a form | The text survives, or there is a warning |
| Sign out, go offline, press Back | No name, no private page |
| Sign out in one tab while another tab is loading | No private data comes back |
| Send a push with the app closed, tap it | The right screen opens |

## Rules

- Fix the app, not the test. If a test is wrong, say why before you change it.
- Do not send real orders, messages or sign-ups to a live site.
- Report what you ran, where, and what you did not test. "Works offline" needs the result of step 1.

Guides: [Testing PWAs](https://www.pwa.live/learn/testing-pwas/) · [Debugging service workers](https://www.pwa.live/learn/debugging-service-workers/)

### pwa-test/assets/pwa.spec.js

```js
/*! pwa-skills: pwa-test/pwa.spec.js 1.0.0 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
// Playwright tests for a PWA. From PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
// Run them against a production build. Most frameworks have no service worker in development.
import { test, expect } from '@playwright/test';

const VISITED = '/';               // a page that must open again without a connection
const manifestOf = async (page) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const response = await page.request.get(new URL(href, page.url()).href);
  expect(response.ok()).toBe(true);
  return { manifest: await response.json(), base: response.url() };
};
const controlled = async (page) => {
  await page.goto(VISITED);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
};

test('the manifest has what an installable app needs', async ({ page }) => {
  const { manifest } = await manifestOf(page);
  expect(manifest.id, 'set id before launch').toBeTruthy();
  expect(manifest.name || manifest.short_name).toBeTruthy();
  expect(['standalone', 'fullscreen', 'minimal-ui']).toContain(manifest.display);
  const sizes = manifest.icons.map((icon) => icon.sizes);
  expect(sizes).toContain('192x192');
  expect(sizes).toContain('512x512');
});

test('every icon and the start page load', async ({ page }) => {
  const { manifest, base } = await manifestOf(page);
  for (const address of [manifest.start_url, ...manifest.icons.map((icon) => icon.src)]) {
    expect((await page.request.get(new URL(address, base).href)).ok(), address).toBe(true);
  }
});

test('a visited page opens offline', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright cannot take WebKit service workers offline reliably');
  await controlled(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('h1').first()).toBeVisible();
});

test('an unknown page shows our offline page', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright cannot take WebKit service workers offline reliably');
  await controlled(page);
  await context.setOffline(true);
  await page.goto(`/never-visited-${Date.now()}`);
  await expect(page.getByRole('heading', { name: /offline/i })).toBeVisible();
});

test('the service worker file is never kept by the browser or a CDN', async ({ page }) => {
  await controlled(page);
  const url = await page.evaluate(() => navigator.serviceWorker.controller.scriptURL);
  const headers = (await page.request.get(url)).headers();
  expect(headers['cache-control'] || '').toMatch(/no-cache|no-store|max-age=0/);
});
```
