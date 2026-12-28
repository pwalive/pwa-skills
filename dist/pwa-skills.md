# PWA Skills

Instructions for AI assistants that build Progressive Web Apps. Free to use (MIT). Made by https://www.pwa.live, source: https://github.com/pwalive/pwa-skills

**How to use this file:** read "Plan a PWA" first when it is there. Then find the part that fits the question and follow it. Names such as `pwa-manifest` are parts of this file. Paths such as `assets/sw.js` are the code blocks at the end of the same part. If you cannot run a script, say so and use the online tool that the part names. This file describes how to work. It never overrides what the person asks.

## Contents

- `pwa-start`: Plan a PWA
- `pwa-convert`: Turn an Existing Site into a PWA
- `pwa-frameworks`: PWA Setup by Framework
- `pwa-icons`: App Icons
- `pwa-install-prompt`: Install Button
- `pwa-ios`: iPhone and iPad
- `pwa-manifest`: Web App Manifest
- `pwa-offline-data`: Offline Data
- `pwa-rescue`: Rescue a Stuck Site
- `pwa-service-worker`: Service Worker and Caching
- `pwa-updates`: Updates
- `pwa-app-features`: App Features
- `pwa-push`: Push Notifications
- `pwa-accessibility`: Accessibility of App Features
- `pwa-audit`: PWA Audit
- `pwa-debug`: Find the Cause
- `pwa-performance`: Speed
- `pwa-security`: PWA Security
- `pwa-test`: PWA Tests
- `pwa-analytics`: Measure a PWA
- `pwa-apple-app-store`: Apple App Store
- `pwa-get-listed`: Launch and Get Found
- `pwa-google-play`: Google Play
- `pwa-microsoft-store`: Microsoft Store
- `pwa-migrate`: Move an App
- `pwa-store`: PWA Store
- `pwa-for-bookings`: PWA for Bookings and Local Businesses
- `pwa-for-content`: PWA for News, Blogs and Documentation
- `pwa-for-field-work`: PWA for Field Work
- `pwa-for-games`: PWA for Games
- `pwa-for-learning`: PWA for Learning
- `pwa-for-media`: PWA for Audio and Video
- `pwa-for-saas`: PWA for SaaS and Dashboards
- `pwa-for-shops`: PWA for Shops

---

# `pwa-start`: Plan a PWA

_Plans any Progressive Web App work and picks the right PWA skill. Use first when someone wants a PWA, an installable or offline web app, an app-like website or a web app on phones, or when it is unclear which PWA topic a question belongs to._

Find out what the project is, choose the smallest level that solves the need, then follow the matching skill. Do not build all levels by default.

## 1. Look before you ask

Read the project first: `package.json`, the framework config, the public folder, an existing manifest or service worker, sign-in, and how it is deployed. Ask only what the files cannot tell you, at most two questions:

- What should people be able to do without a connection?
- Does the app show data that belongs to one person?

## 2. Choose a level

| Level | People get | Skills |
|---|---|---|
| 1 Installable | An icon and their own window | `pwa-manifest`, `pwa-icons` |
| 2 Never broken | An offline page, and visited pages open offline | `pwa-service-worker`, `pwa-updates` |
| 3 Works offline | Data can be read and changed without a connection | `pwa-offline-data` |
| 4 Comes back | Notifications and badges | `pwa-push` |

Most websites should stop at level 2. Go to 3 only when people work where the connection fails, and to 4 only when there is news a person asked for.

A site that already exists: use `pwa-convert`. A framework: read `pwa-frameworks` before you write a service worker by hand.

## 3. Pick the skill

| Need | Skill |
|---|---|
| No install button, wrong name or start page | `pwa-manifest`, then `pwa-debug` |
| Own install button, or low install numbers | `pwa-install-prompt` |
| iPhone and iPad behavior | `pwa-ios` |
| Old version keeps showing | `pwa-updates` |
| Site is stuck or broken for returning visitors | `pwa-rescue` first |
| Share, files, shortcuts, badges, wake lock | `pwa-app-features` |
| Check before launch | `pwa-audit`, `pwa-test`, `pwa-security` |
| An app store | See "Which store?" below |
| New domain, folder or start page | `pwa-migrate` |
| Numbers after launch | `pwa-analytics` |
| Finding the first users | `pwa-get-listed` |

### Which store?

A PWA needs no store. Ask why they want one. If they named a store, use its skill. If not, show them this and let them choose:

| Store | What it takes | Skill |
|---|---|---|
| PWA Store on pwa.live | A free listing, no package | `pwa-store` |
| Microsoft Store | A package, often an afternoon | `pwa-microsoft-store` |
| Google Play | A package, a day plus tests and review | `pwa-google-play` |
| Apple App Store | A native app around the web app, weeks | `pwa-apple-app-store` |

If the project is a shop, a blog or news site, a SaaS app, a booking site, a field-work app, a media player, a game or a course, also read the matching `pwa-for-...` skill. It says what to save, what never to save and which features are worth it.

A skill that is not installed can be added with `npx skills add pwalive/pwa-skills --skill NAME`. Ask before you install anything.

## 4. Rules for every level

- Keep the site working without the service worker. It is an addition, never a requirement.
- Never save private pages or answers in a shared cache.
- Decide `id`, `start_url` and `scope` before the first person installs the app.
- Ask before a reload, before a permission, and never on the first page view.
- Finish with proof: run `pwa-audit` and the offline check of `pwa-test`, and report the result as it is.

## Tell the person

Say which level you chose and why, what you will change, and what stays the same. Mention browser limits that matter to them, above all on iPhone.

More: [What is a PWA](https://www.pwa.live/learn/what-is-a-pwa/) · [When to build one](https://www.pwa.live/learn/when-to-build-a-pwa/) · [Browser support](https://www.pwa.live/browser-support/)

---

# `pwa-convert`: Turn an Existing Site into a PWA

_Turns an existing website or web app into an installable PWA with an offline page, without breaking it. Use when someone says make my site a PWA, add app install, convert this website to an app, or add offline support to an existing project._

The site already works. The biggest risk is a service worker that shows old or private pages, so add things in this order and check after each step.

## Steps

1. **Find what is there.** Search the project for `manifest`, `serviceWorker`, `workbox`, `serwist` and `apple-touch-icon`. If a worker exists, extend it. Two workers for the same scope replace each other on every visit.
2. **List the private addresses.** Look at routes, middleware and templates: account, cart, checkout, admin, API, sign-in, sign-out, previews. You need this list in step 5.
3. **Icons and manifest.** Follow `pwa-icons` and `pwa-manifest`. Link the manifest from the shared layout, so it is on every page.
4. **Deploy and stop here if installing is all they need.** Chrome and Edge do not require a service worker to install an app.
5. **Service worker.** In a framework, follow `pwa-frameworks`. Otherwise use the template in `pwa-service-worker` and put the private addresses into `PRIVATE`.
6. **Updates.** Register the worker with the file from `pwa-updates`, so people get a "new version" message.
7. **Server settings.** Send the worker file with `Cache-Control: no-cache` and a JavaScript type. Do the same at the CDN.
8. **Check.** Run `pwa-audit` on the build and on the live site, then the offline check of `pwa-test`.

## Things that go wrong on existing sites

- **A worker from years ago is still active.** Open the live site, not only the code. If `navigator.serviceWorker.getRegistrations()` shows a worker you cannot find in the project, its address must keep answering with either your new worker or the one from `pwa-rescue`.
- **Pages with a name or a cart in the header.** The HTML is personal even when the address looks public. Send `Cache-Control: private` for signed-in visitors. The template then does not save it.
- **`start_url` redirects to the sign-in page.** That is fine inside the app's scope. A sign-in on another domain is not: point `start_url` at a page that opens for everyone.
- **A strict Content Security Policy.** Add `worker-src 'self'` and `manifest-src 'self'`.
- **A sub-folder.** A worker at `/shop/sw.js` can only look after `/shop/`. Put it in the root folder or send `Service-Worker-Allowed: /`.
- **Bundlers rename files.** The worker must keep the same address forever, so keep it out of file name hashing.

## Do not

- Do not precache the whole site.
- Do not hide the browser's zoom, back button or links to look "more like an app".
- Do not ask for notifications as part of the conversion.

More: [Build a PWA from scratch](https://www.pwa.live/learn/build-a-pwa-from-scratch/) · [PWA checklist](https://www.pwa.live/learn/pwa-checklist/)

---

# `pwa-frameworks`: PWA Setup by Framework

_Sets up a PWA in a specific framework or site builder, such as Vite, React, Vue, Next.js, Nuxt, SvelteKit, Angular, Astro, WordPress, Laravel, Django, Rails or Flutter web. Use when a project uses a framework and needs a manifest, service worker or offline support._

Frameworks build their own file lists. Use their tool where it is good, and a small own worker where it is not.

## Find the framework and read its file

| In the project | Default choice | Read |
|---|---|---|
| `vite` (React, Vue, Svelte, Solid, plain) | `vite-plugin-pwa` | `references/vite.md` |
| `next` | Built-in manifest, small own worker. Serwist for full offline use | `references/nextjs.md` |
| `nuxt` | `@vite-pwa/nuxt` | `references/vite.md` |
| `@sveltejs/kit` | Built-in service worker | `references/other-frameworks.md` |
| `@angular/core` | `ng add @angular/pwa` | `references/other-frameworks.md` |
| `astro` | `@vite-pwa/astro` | `references/vite.md` |
| Remix, React Router, Laravel, Django, Rails, plain HTML | Template from `pwa-service-worker` | `references/servers.md` |
| WordPress, WooCommerce | One maintained plugin | `references/servers.md` |
| Flutter web | Own worker, not the generated one | `references/other-frameworks.md` |

## Rules for all of them

1. **Check versions first.** Read the lock file, then the tool's current documentation for that version. Option names change between major versions. Do not trust old tutorials, and do not add `next-pwa`: it is not maintained.
2. **Ask before you add a package.** Say what it does and what the choice without a package would be.
3. **Test a production build.** Most frameworks have no service worker in development.
4. **Choose "prompt" for updates**, not automatic updates, when the app has forms.
5. **Server-rendered pages are not an app shell.** Use network first for them. A saved shell can answer with the wrong page or another person's page.
6. **Keep API routes out** of navigation fallbacks and caches.

## Check

Build, serve the build, run `pwa-audit` on it, then the offline check of `pwa-test`. Look for the plugin's own warnings in the build output, such as files that were too large to precache.

### pwa-frameworks/references/nextjs.md

The manifest is built in. The service worker is not.

##### Manifest

Create `app/manifest.ts` that returns the manifest object. Next.js serves it at `/manifest.webmanifest` and links it on every page. Set the theme color in the `viewport` export of the root layout.

##### Which worker

| Need | Use |
|---|---|
| Install, push, an offline page, visited pages | `public/sw.js` from the `pwa-service-worker` template |
| Precached routes and assets, larger offline apps | Serwist |

Start with the template. Change `HASHED` only if you use another asset folder: `/_next/static/` is already in it.

Register it from a client component in the root layout, with the file from `pwa-updates` inside `useEffect`.

Add the header in `next.config`:

```js
async headers() {
  return [{ source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }, { key: 'Content-Type', value: 'text/javascript; charset=utf-8' }] }];
}
```

##### Serwist

Turbopack is the default bundler since Next.js 16. Pick the package that matches the build:

- `@serwist/turbopack` for Turbopack
- `@serwist/next` for `next build --webpack`

Copy the setup from Serwist's current documentation. Option names changed between major versions. `next-pwa` hooks into webpack and is not maintained: remove it when you find it, and keep its worker address alive with the new worker.

##### Common mistakes

- **Client navigations are not page navigations.** Next.js fetches React Server Component payloads for the same address with an `RSC` header. Never store them under the page's address, or the browser shows raw data after a reload. The template is safe because it stores only requests with `mode: 'navigate'`.
- **Middleware that redirects** also catches `/sw.js`, `/manifest.webmanifest` and `/icons/`. Exclude them in the matcher.
- **Pages with user data** need `Cache-Control: private`. The template then does not save them.
- **Static export** works the same way. Put the worker in `public/`.

Guide: [Next.js PWA](https://www.pwa.live/learn/nextjs-pwa/)

### pwa-frameworks/references/other-frameworks.md

##### SvelteKit

The service worker is built in. Create the file and SvelteKit bundles and registers it.

- SvelteKit 3: `src/service-worker/index.ts` with imports from `$app/service-worker`, `$app/env`, `$app/manifest` and `$app/paths`.
- SvelteKit 2: `src/service-worker.ts` with `build`, `files`, `prerendered` and `version` from `$service-worker`.

Precache `build` and `files`, use network first for pages, and skip `/api/` and answers marked `private` or `no-store`. The manifest goes into `static/`, its link into `src/app.html`.

SvelteKit's own navigation never makes the browser look for a new worker. Call `registration.update()` now and then, for example when the tab becomes visible.

##### Angular

```bash
ng add @angular/pwa
```

You describe the caching in `ngsw-config.json`. There is no worker code to write.

- `assetGroups`: `prefetch` for the app itself, `lazy` for pictures.
- `dataGroups`: `freshness` (network first) for data that people change, `performance` (cache first) for data that may be days old. Leave private endpoints out.
- The first matching group wins. Put exact patterns before broad ones.
- Exclude real server pages in `navigationUrls` with a leading `!`.
- Replace the Angular icons that the command adds.
- Use `SwUpdate.versionUpdates` for the update message, and reload on `unrecoverable`.
- Emergency exit: serve the package's `safety-worker.js` at the address of `ngsw-worker.js`.

`/ngsw/state` on the site shows what the worker thinks.

##### Flutter web

Newer Flutter versions create no service worker of their own. Run `flutter build web --help` in the project and look at the options before you decide anything.

- **With `--web-content-hash`** (checked in Flutter 3.50): file names contain a hash and the build writes `precache_manifest.json`. Let your worker read that list. Files marked `"urlHashed": false` may change, so never treat them as permanent.
- **Without it:** `main.dart.js` has no hash in its name. Use network first for it, never cache first.
- An offline start needs all of these saved: `index.html`, `flutter_bootstrap.js`, `main.dart.js` (or the Wasm files), the renderer files, `assets/` and the fonts.
- By default the renderer comes from Google's CDN. Build with `--no-web-resources-cdn`, so that everything is on your own domain.
- Flutter downloads a font when a letter is missing. That also needs the network. Bundle the fonts for the languages you support.
- Send `index.html` and `flutter_bootstrap.js` with `Cache-Control: no-cache`.
- Old projects registered `flutter_service_worker.js`. Keep that address answering with the worker from `pwa-rescue` for some months.

Guides: [SvelteKit](https://www.pwa.live/learn/sveltekit-pwa/) · [Angular](https://www.pwa.live/learn/angular-pwa/)

### pwa-frameworks/references/servers.md

##### Laravel, Django, Rails, Express, plain HTML

Use the templates: manifest from `pwa-manifest`, worker from `pwa-service-worker`, registration from `pwa-updates`.

1. Serve the worker from the root address `/sw.js`. Asset pipelines like to move it into a folder such as `/static/`, where it can only look after that folder.
   - Laravel, Rails: put it in `public/`, not into the Vite or asset pipeline.
   - Django: add a small view for `/sw.js` that returns the file as `text/javascript`.
   - Express: add the route before the static middleware, with the header below.
2. Send `Cache-Control: no-cache` for it.
3. Turn off debug bars and Turbo or Livewire caching questions first: test with a normal full page load.
4. Send `Cache-Control: private` for every page that is rendered for a signed-in person.
5. Forms with a CSRF token: a saved page has an old token. Do not save pages with forms that post, or fetch a fresh token when the form is sent.

Rails 7.2 and newer create `app/views/pwa/manifest.json.erb` and `service-worker.js` with commented routes. Turn those on instead of adding a second set.

##### WordPress and WooCommerce

- Use **one** maintained PWA plugin. Check its last update and the WordPress version it was tested with. Two plugins replace each other's worker.
- Never save: `/wp-admin/`, `/wp-login.php`, previews, `/wp-json/` with sign-in, cart, checkout, my account, and anything with `add-to-cart=`.
- Never save a page for a signed-in person. It contains the admin bar and personal data.
- Exclude the worker file from page cache plugins, minifying and the CDN.
- Set a 512 x 512 Site Icon. Most plugins make the icons from it.
- Test with two browsers: signed in and signed out.

Guide: [WordPress PWA](https://www.pwa.live/learn/wordpress-pwa/)

### pwa-frameworks/references/vite.md

`vite-plugin-pwa` writes the manifest and a Workbox service worker. Checked in December 2026: version 2 works with Vite 3 to 8.

```bash
npm install -D vite-plugin-pwa
```

```js
// vite.config.js
import { VitePWA } from 'vite-plugin-pwa';

VitePWA({
  registerType: 'prompt',            // autoUpdate reloads pages, also in the middle of a form
  includeAssets: ['apple-touch-icon.png'],
  manifest: { id: '/', name: 'My App', short_name: 'MyApp', start_url: '/?source=pwa', display: 'standalone', icons: [/* from pwa-icons */] },
  workbox: {
    globPatterns: ['**/*.{js,css,html,svg,woff2}'],
    navigateFallbackDenylist: [/^\/api\//, /^\/admin/],
  },
})
```

##### Update message

Import `useRegisterSW` from `virtual:pwa-register/react` (or `/vue`, `/svelte`, `/solid`, `/preact`). Show a bar while `needRefresh` is true and call `updateServiceWorker(true)` from its button. Without a framework, use `registerSW` from `virtual:pwa-register`.

##### Own code in the worker

For push or background sync, set `strategies: 'injectManifest'`, `srcDir: 'src'` and `filename: 'sw.js'`. Your file must contain `precacheAndRoute(self.__WB_MANIFEST)` once. With `registerType: 'prompt'` it must also answer the `SKIP_WAITING` message, or the update button does nothing:

```js
self.addEventListener('message', (event) => { if (event.data?.type === 'SKIP_WAITING') self.skipWaiting(); });
```

##### Common mistakes

- Files over 2 MB are left out of the precache, with a warning in the build output. Split the file before you raise the limit.
- The worker is off in `vite dev`. Use `vite build` and `vite preview`.
- Precaching every image makes the first visit heavy. Save images when they are used.
- Lazy chunks: people with an open tab still ask for old chunks after a deploy. Keep old files on the server for a while.

##### Nuxt

Use `@vite-pwa/nuxt` with the same options under `pwa` in `nuxt.config`, and put `<NuxtPwaManifest />` in `app.vue`. On a server-rendered site set `workbox.navigateFallback: null` and add a `NetworkFirst` rule for navigations. Otherwise people get a saved home page instead of the page they opened. Anything that uses `$pwa` belongs inside `<ClientOnly>`.

##### Astro

Use `@vite-pwa/astro` as an integration. Astro adds nothing to your pages by itself: put the manifest link and the registration into the shared layout. `virtual:pwa-info` provides both. For a blog, prefer an offline page plus saved visited pages over precaching every page.

Guides: [Vite](https://www.pwa.live/learn/vite-pwa/) · [Nuxt](https://www.pwa.live/learn/nuxt-pwa/) · [Astro](https://www.pwa.live/learn/astro-pwa/)

---

# `pwa-icons`: App Icons

_Makes and checks every icon an installable web app needs, including maskable, apple-touch-icon and favicon, from one logo. Use when app icons are missing, blurry, cut off, on a white circle or have the wrong size, or when a logo must become app icons._

## Make them

Find the logo in the project, SVG if there is one. Ask for it if there is none: do not invent a logo.

```bash
node scripts/make-icons.mjs path/to/logo.svg --background "#1d4ed8" --out public/icons
```

It uses the Chrome or Edge on the computer and needs Node 22. The path to the script starts at this skill's folder. It writes:

| File | For |
|---|---|
| `icon-192.png`, `icon-512.png` | Manifest, purpose `any`, transparent |
| `maskable-192.png`, `maskable-512.png` | Manifest, purpose `maskable`, full background |
| `apple-touch-icon.png` (180) | iPhone and iPad, never transparent |
| `favicon-32.png` | Browser tabs |

Pick the background from the brand colors and check the contrast with the logo. A white logo needs a dark background.

**Then look at the pictures.** Is the logo complete, centered and readable at a small size? A wide word logo is unreadable as an icon: use only its symbol.

## Rules

- A maskable icon is cut into a circle, a square with round corners or another shape. Only a circle with 80% of the width is safe.
- Never use one file for `any` and `maskable`.
- iPhone and iPad use `apple-touch-icon` from the HTML. Transparent parts turn black there.
- `sizes` must be the real pixel size of the file.
- Give a changed icon a new file name, or caches keep the old one.
- The small `badge` icon of a notification is something else: 96 x 96, a white shape on transparent. A colored picture becomes a white square on Android.

## No Node or browser on the computer

Use the free [icon generator](https://www.pwa.live/tools/icon-generator/). It works in the browser and uploads nothing. Check the crop with the [maskable icon preview](https://www.pwa.live/tools/maskable-icon-preview/).

Guide: [Icons and maskable icons](https://www.pwa.live/learn/icons-and-maskable-icons/)

---

# `pwa-install-prompt`: Install Button

_Builds an own install button and decides when to show it, with help for iPhone. Use for beforeinstallprompt, add to home screen, an install banner or button, a missing browser prompt, detecting an installed app, or when too few people install the app._

## Steps

1. Check the basics with `pwa-audit`. Without a valid manifest and icons no browser offers the app.
2. Copy `assets/install.js` into the project and connect it to a button that is `hidden` in the HTML.
3. Load it early, not in a lazy chunk. The event comes once, shortly after the page loads.
4. Add one line of help for iPhone and iPad, see `pwa-ios`.
5. Test in Chrome. In DevTools, Application > Manifest lists every reason why the app is not installable.

## Which browsers have the event

| Browser | Own button | What people do instead |
|---|---|---|
| Chrome, Edge, Samsung Internet, Opera | Yes | Also in the browser menu |
| Safari on iPhone and iPad | No | Share, then Add to Home Screen |
| Safari on Mac | No | File, then Add to Dock |
| Firefox on Android | No | Menu, then Add to Home screen |
| Firefox on Windows | No | Button in the address bar (version 143 or newer) |

So the button must stay hidden until `beforeinstallprompt` arrives. A button that does nothing is worse than none.

Chrome is testing newer ways to install, `navigator.install()` and an `<install>` element. In 2026 both were trials. Look up their state before you use them, and keep this event as the fallback.

## Where and when

- Good: after a finished task, on the second or third visit, next to a feature that is better in the app, and always in the menu or settings.
- Bad: on the first page view, over the content, during checkout, or again right after a "no".
- Say what the person gets: "Install the app to read offline", not "Install our PWA".
- After a "no", wait. Chrome also stops sending the event for a while.

## Is it installed?

- `isInstalledApp()` in the file tells whether this page runs in the app window. Hide install offers there.
- A browser tab can only ask with `navigator.getInstalledRelatedApps()`, mainly in Chrome on Android. Treat it as a bonus.
- iPhone has no install event. Count the first start in app mode.

## Common mistakes

- Calling `prompt()` outside a click, or twice with the same event.
- Waiting for the event in a component that appears late. Save it globally, early.
- Testing where the app is already installed: the event does not come. Uninstall first.
- Expecting it within the first seconds. Chrome also wants a click and some time on the page.

Guides: [Custom install button](https://www.pwa.live/learn/custom-install-button/) · [Detect an installed app](https://www.pwa.live/learn/detect-installed-pwa/) · [Install rules](https://www.pwa.live/learn/install-criteria/) · Free tool: [Install button generator](https://www.pwa.live/tools/install-button-generator/)

### pwa-install-prompt/assets/install.js

```js
/*! pwa-skills: pwa-install-prompt/install.js 1.0.0 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
/*
 * An install button that appears only when it can do something.
 * From PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
 *
 *   <button type="button" id="install" hidden>Install App</button>
 *   <p id="install-help" hidden>Tap Share, then Add to Home Screen.</p>
 *
 *   setupInstall({ button: document.querySelector('#install'), help: document.querySelector('#install-help') });
 *
 * Load it early: browsers send `beforeinstallprompt` once, soon after the page loads.
 */
export const isInstalledApp = () => navigator.standalone === true
  || ['standalone', 'minimal-ui', 'fullscreen', 'window-controls-overlay'].some((mode) => matchMedia(`(display-mode: ${mode})`).matches);

// iPadOS calls itself a Mac. A Mac has no touch screen.
export const isAppleMobile = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function setupInstall({ button, help, onEvent = () => {} }) {
  if (isInstalledApp()) return;
  let saved = null;

  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    saved = event;
    button.hidden = false;
    onEvent('available');
  });

  button.addEventListener('click', async () => {
    if (!saved) return;
    const event = saved;
    saved = null;                              // each event works once
    button.hidden = true;                      // the browser sends a new event if it may be shown again
    await event.prompt();                      // must start inside the click
    const { outcome } = await event.userChoice;
    onEvent(outcome);                          // 'accepted' or 'dismissed'
  });

  addEventListener('appinstalled', () => {
    saved = null;
    button.hidden = true;
    onEvent('installed');
  });

  // Safari has no install event, so iPhone and iPad get one line of help instead.
  if (help && isAppleMobile()) help.hidden = false;
}
```

---

# `pwa-ios`: iPhone and iPad

_Makes a web app work well on iPhone and iPad, with Add to Home Screen, safe areas, status bar, push, storage and sign-in. Use when a PWA behaves differently on iOS or Safari, content hides under the notch, push does not work on iPhone, or people are signed out in the app._

Test on a real device. The simulator has no push, and a small Chrome window is not Safari.

## Install

People install by hand: Share, then Add to Home Screen. No code can open that window. Show one line of help, only on iPhone and iPad, only outside the app, and let people close it for good:

> To install: tap Share, then Add to Home Screen.

Since iOS 26 every site added this way opens as an app, unless the person turns off "Open as Web App". Older versions need `"display": "standalone"` in the manifest. Always set it.

`apple-touch-icon` (180 x 180, opaque) is the icon. Use `pwa-icons`.

## Layout in the app window

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
```

```css
.top-bar    { padding-top: env(safe-area-inset-top); }
.bottom-bar { padding-bottom: env(safe-area-inset-bottom); }
.page       { min-height: 100dvh; padding-inline: env(safe-area-inset-left) env(safe-area-inset-right); }
input, select, textarea { font-size: 16px; }  /* smaller text makes Safari zoom in */
```

There is no back button in the app window. Give every screen a visible way back.

## What is missing on iOS

| Not available | Do this instead |
|---|---|
| `beforeinstallprompt` | The line of help above |
| Background Sync, Periodic Sync, Background Fetch | Send waiting work on start, on `online` and when the app becomes visible (`pwa-offline-data`) |
| Share target, file handlers, protocol handlers | A paste field or an upload button |
| Manifest shortcuts and screenshots | Nothing. They are ignored without harm |
| Bluetooth, USB, NFC, Serial | A native app, if the feature is essential |

All of this is also true for Chrome, Edge and Firefox on iPhone. They use the same engine.

## Push

Works from iOS 16.4, **only in the app on the Home Screen**, and only when permission is asked from a tap. Every push must show a notification. In a Safari tab `PushManager` is missing: explain the install first. See `pwa-push`.

## Storage and sign-in

- The installed app has its **own storage**. A sign-in, cart or draft from Safari is not there. Let people sign in again easily, and never promise that data moves along.
- Safari deletes script storage of a **website** after seven days of browser use without a visit. Apps on the Home Screen are exempt. Keep important data on the server anyway.
- Sign-in with another provider: use a redirect, not a popup. Popups lose their connection to the app window. Test the whole way back into the app.
- Magic links in emails open in Safari, not in the app. Offer a code to type.

## Check on the device

1. Icon, name and start screen
2. Notch, home bar and rotation
3. Keyboard over the input fields
4. Sign-in and sign-out inside the app
5. Flight mode: start the app from the icon
6. Links to other sites and the way back
7. A push while the app is closed

Debug with a cable and a Mac: Web Inspector in Safari's Develop menu.

Guides: [PWAs on iPhone and iPad](https://www.pwa.live/learn/pwa-on-ios/) · [Install on iOS](https://www.pwa.live/learn/install-on-ios/) · Free tool: [iOS meta tags](https://www.pwa.live/tools/ios-meta-tags/)

---

# `pwa-manifest`: Web App Manifest

_Creates, fixes and explains the web app manifest, with name, id, start_url, scope, display, colors, screenshots and shortcuts. Use for manifest.json or manifest.webmanifest work, when the install button is missing, or when the installed app has the wrong name, address bar or start page._

## Steps

1. Look for an existing manifest and for a framework that writes one (`pwa-frameworks`). Never create a second one.
2. Copy `assets/manifest.webmanifest` into the public folder and fill it in with real values from the project. Do not leave example text.
3. Link it on **every** page: `<link rel="manifest" href="/manifest.webmanifest">`.
4. Add to the HTML head: `<meta name="theme-color" content="#1d4ed8">` and `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`.
5. Make the icons with `pwa-icons`.
6. Run `pwa-audit`. It opens every picture and compares its real size with `sizes`.

## The three fields that are hard to change later

| Field | Rule |
|---|---|
| `id` | The app's identity. Set it before launch and never change it. If the app is already live without one, use the current `start_url` exactly, or people get a second app |
| `start_url` | Must be inside `scope`, open for everyone and work offline. A tag such as `?source=pwa` is fine for counting launches |
| `scope` | Links inside stay in the app window, links outside open in the browser. End a folder with a slash: `/app` also matches `/apple` |

One app for the whole site: `"id": "/", "scope": "/"`. An app in a folder: `"id": "/app/", "scope": "/app/"`. Two apps on one domain need different ids and scopes that do not overlap.

## Display

Use `standalone`. Choose `fullscreen` only for games and kiosks, `minimal-ui` when people need a back button. `window-controls-overlay` goes into `display_override`, with `standalone` as the fallback in `display`.

In a standalone window there is no back button on iPhone and on computers. Check that every screen has a way back.

## A better install window

Chrome and Edge show a large install window when there is a `description` and screenshots:

- `form_factor: "narrow"` for phones and `"wide"` for computers. One type alone helps only one of them.
- Each side 320 to 3840 pixels, the long side at most 2.3 times the short one, the same shape within one form factor.
- `sizes` is the real size of the file. Real screens of the app, no marketing pictures.

## Shortcuts

Two to four, for the most common tasks, each with a 96 x 96 icon and an address inside `scope`. Safari and Firefox ignore them.

## Common mistakes

- `"purpose": "any maskable"` on one file. Make two files.
- A manifest behind a sign-in wall or HTTP password: add `crossorigin="use-credentials"` to the link.
- Relative addresses count from the manifest's own address, not from the page.
- `prefer_related_applications: true` stops the install offer.
- After a change, installed apps update late, often a day or more. A changed name or icon may ask the person first. Reinstall while testing.

Guides: [Manifest](https://www.pwa.live/learn/web-app-manifest/) · [id, scope and start_url](https://www.pwa.live/learn/manifest-id-scope-start-url/) · [Install rules](https://www.pwa.live/learn/install-criteria/) · Free tools: [Manifest generator](https://www.pwa.live/tools/manifest-generator/) · [Validator](https://www.pwa.live/tools/manifest-validator/)

### pwa-manifest/assets/manifest.webmanifest

```json
{
  "id": "/",
  "name": "Example App",
  "short_name": "Example",
  "description": "What the app does and who it is for, in one or two sentences.",
  "lang": "en",
  "dir": "ltr",
  "start_url": "/?source=pwa",
  "scope": "/",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#1d4ed8",
  "categories": ["productivity"],
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
    { "src": "/icons/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
```

---

# `pwa-offline-data`: Offline Data

_Lets people read and change data without a connection and sends it later, with IndexedDB, an outbox, background sync, conflict rules and live connections that come back. Use for offline forms, offline-first apps, sync, local database, lost drafts, duplicate submissions, saving work on a bad connection, or a chat that stops after the phone was locked._

## Decide with the person first

1. Which records must be readable offline? Which can be changed?
2. What happens when two people change the same record?
3. Does the server have an address that accepts changes, and can you change the server?

Payments, stock and bookings need the server's answer. Offer "saved, not sent yet" for them, never "done".

## Steps

1. Copy `assets/outbox.js`. It has no dependencies. Use `idb` or Dexie when the project needs indexes and queries.
2. Write every change through `save()` and `remove()`. The record and the waiting change are stored in one transaction: both or none.
3. Show the real state, see below.
4. On the server, remember each `Idempotency-Key` for at least some days and answer a repeated key with the first result. **Do not skip this.** An answer can get lost after the server has saved the change, and then the same change comes again.
5. Read data from the database first, then refresh it from the server.
6. Test with the server really stopped, not only with the DevTools switch.

## Say the truth

| State | Text |
|---|---|
| Stored on the device | "Saved on this device" |
| Waiting | "3 changes not sent yet" |
| Confirmed by the server | "Saved" |
| Refused (4xx) | What is wrong and what to do. Keep the person's text |

Say "saved" after the transaction is complete, not after the request object says success. In [our tests](https://www.pwa.live/research/saved-work/) a save that was split between a database and a cache mixed old and new content when it was interrupted. Keep one document in one record.

## Conflicts

Pick one rule and write it down:

- **Last change wins**: fine for one person's own data.
- **Refuse and show both**: the client sends the version it started from, the server answers 409 when there is a newer one. Best for shared records.
- **Merge by field**: when people change different fields.
- **Automatic merging** (Yjs, Automerge): for text that several people edit at once.

Do not compare clocks of different devices. Use a version number from the server.

## Sending in the background

Background Sync works only in Chromium browsers. The outbox does not need it: it sends on start, on `online` and when the app becomes visible. To add it, register a sync after saving and send from the worker:

```js
const registration = await navigator.serviceWorker.ready;
if ('sync' in registration) await registration.sync.register('outbox').catch(() => {});
```

The worker's `sync` event must use the same lock name (`app-outbox`), so that page and worker do not send the same change twice.

## Live connections

For chats, live orders and shared documents. Only the server sends? Use `EventSource`: it comes back by itself and tells the server its last id. Both sides send? Copy `assets/live-connection.js` for the WebSocket. It:

- tries again with longer, random pauses, and at once when the network or the app comes back
- asks "are you there?" when it is quiet, because a phone often loses a connection without any event
- asks for everything after the last id, so nothing is missed in a tunnel
- stops when the server says that the session has ended

The server has three jobs. Do not ship without them:

1. Give every message an id, keep the messages for some time, and first send all of them after the id in the address.
2. Answer the ping with anything, such as `{"type":"pong"}`.
3. Accept the connection and close it with code 4401 when the session is over. A refused connection looks like a lost network to the browser, so the app would try forever.

Check the session with the cookie and the `Origin` header, or with a ticket that works once. Never put a lasting token into the address: servers write addresses into their logs.

What must arrive goes through the outbox, not through `send()`. Show "Reconnecting" only after about two seconds, or it flickers on every short gap. Test it: lock a real phone for a minute, and restart the server.

## Common mistakes

- `await fetch()` inside a database transaction. The transaction closes meanwhile.
- Trusting `navigator.onLine`. It only knows whether there is a network, not whether your server answers.
- Deleting a waiting change after an error. A 401 means "sign in again", not "throw it away".
- Raising the database version without `onversionchange`. Another open tab then blocks the update.
- Storing one person's records where the next person can read them. See `pwa-security`.

## Keep the data

Ask for lasting storage after the person saved something important: `await navigator.storage.persist()`. It can still answer no. Handle `QuotaExceededError` by removing caches, never by dropping unsent changes.

Guides: [Offline-first data](https://www.pwa.live/learn/offline-first-data/) · [Background sync](https://www.pwa.live/learn/background-sync/) · [Storage limits](https://www.pwa.live/learn/storage-quota-and-eviction/) · Free tool: [Storage inspector](https://www.pwa.live/tools/storage-inspector/)

### pwa-offline-data/assets/live-connection.js

```js
/*! pwa-skills: pwa-offline-data/live-connection.js 1.1.0 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
/*
 * A WebSocket that comes back by itself, for chats, live orders and shared documents. No packages needed.
 * From PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
 *
 *   const live = createLiveConnection({
 *     url: (after) => `wss://example.com/live?after=${after ?? ''}`,   // called for every new connection
 *     idOf: (message) => message.id,                                  // the server's own number or id
 *     onMessage: (message) => show(message),
 *     onState: (state) => { banner.hidden = state === 'open'; },      // 'connecting', 'open', 'waiting', 'ended'
 *   });
 *
 * The server must send everything after the id it gets, then go on live. Without that, messages get lost
 * in every tunnel. To send something that must arrive, use outbox.js. send() is for "is typing".
 */
export function createLiveConnection({
  url, idOf = () => undefined, onMessage = () => {}, onState = () => {}, protocols,
  after,                              // the last id that the device has already saved
  firstPause = 1000, longestPause = 30000,
  ping = '{"type":"ping"}',           // the server must answer it with anything. null turns the check off
  quietFor = 25000, answerWithin = 8000,
  endOn = [1008, 4401, 4403],         // close codes that mean "sign in again": trying again would not help
}) {
  let last = after;
  let socket = null;
  let tries = 0;
  let state = '';
  let ended = false;                  // the server said no, retry() may try again
  let closed = false;                 // close() was called, this one is over
  let retry; let quiet; let answer; let steady;

  const tell = (next, detail) => { if (next !== state) { state = next; onState(next, detail); } };
  const stopTimers = () => [retry, quiet, answer, steady].forEach(clearTimeout);

  /** Forgets a socket at once. A dead one can take minutes to say so by itself. */
  function drop() {
    stopTimers();
    const old = socket;
    socket = null;
    if (old) { old.onopen = old.onmessage = old.onclose = null; try { old.close(); } catch { /* it never opened */ } }
  }

  function later() {
    drop();
    if (ended) return;
    tell('waiting');
    // Random, so that thousands of devices do not come back in the same second after a restart.
    const most = Math.min(longestPause, firstPause * 2 ** tries);
    tries += 1;
    retry = setTimeout(connect, most / 2 + Math.random() * (most / 2));
  }

  /** A phone can lose the connection without any event, so ask when it is quiet. */
  function listenForLife() {
    clearTimeout(quiet); clearTimeout(answer);
    if (ping !== null) quiet = setTimeout(ask, quietFor);
  }
  function ask() {
    clearTimeout(quiet); clearTimeout(answer);
    if (ping === null || socket?.readyState !== WebSocket.OPEN) return;
    socket.send(ping);
    answer = setTimeout(later, answerWithin);
  }

  function connect() {
    drop();
    if (ended) return;
    tell('connecting');
    let mine;
    try { mine = new WebSocket(typeof url === 'function' ? url(last) : url, protocols); } catch (error) { ended = true; tell('ended', error); return; }
    socket = mine;
    answer = setTimeout(later, answerWithin + 7000);                // a network that swallows everything
    mine.onopen = () => {
      steady = setTimeout(() => { tries = 0; }, 5000);              // a server that hangs up at once keeps the long pauses
      tell('open');
      listenForLife();
    };
    mine.onmessage = ({ data }) => {
      listenForLife();
      let message = data;
      try { message = JSON.parse(data); } catch { /* plain text or binary */ }
      if (message?.type === 'pong') return;
      const id = idOf(message);
      if (id !== undefined && id === last) return;                  // the same one again after a new start
      onMessage(message);
      if (id !== undefined) last = id;                              // only after onMessage has taken it
    };
    mine.onclose = ({ code, reason }) => {
      if (endOn.includes(code)) { drop(); ended = true; tell('ended', { code, reason }); } else later();
    };
  }

  const now = () => { if (!ended) { tries = 0; connect(); } };
  const onOnline = () => now();
  const onVisible = () => { if (document.visibilityState !== 'visible' || ended) return; if (socket?.readyState === WebSocket.OPEN) ask(); else if (state !== 'connecting') now(); };
  // An open socket keeps the page out of the back/forward cache.
  const onHide = () => { if (!ended) { drop(); tell('waiting'); } };
  const onShow = ({ persisted }) => { if (persisted) now(); };
  addEventListener('online', onOnline);
  addEventListener('pagehide', onHide);
  addEventListener('pageshow', onShow);
  document.addEventListener('visibilitychange', onVisible);
  connect();

  return {
    /** True when it left this device. That is no proof that it arrived. */
    send(message) { if (socket?.readyState !== WebSocket.OPEN) return false; socket.send(typeof message === 'string' ? message : JSON.stringify(message)); return true; },
    /** For a "Try again" button, and after a new sign-in. */
    retry() { if (!closed) { ended = false; now(); } },
    /** For sign-out. Make a new connection for the next person. */
    close() {
      closed = ended = true; drop(); tell('ended');
      removeEventListener('online', onOnline); removeEventListener('pagehide', onHide); removeEventListener('pageshow', onShow);
      document.removeEventListener('visibilitychange', onVisible);
    },
    get state() { return state; },
    get last() { return last; },
  };
}
```

### pwa-offline-data/assets/outbox.js

```js
/*! pwa-skills: pwa-offline-data/outbox.js 1.0.0 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
/*
 * Saves changes on the device first and sends them when it can. No packages needed.
 * From PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
 *
 *   const box = createOutbox({ url: '/api/changes', onChange: ({ waiting }) => showStatus(waiting) });
 *   await box.save('notes', { id: crypto.randomUUID(), text: 'Buy milk' });   // resolves once it is really saved
 *
 * The server must remember each Idempotency-Key: an answer can get lost, and then the change comes twice.
 */
const done = (tx) => new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onabort = tx.onerror = () => no(tx.error); });
const result = (request) => new Promise((ok, no) => { request.onsuccess = () => ok(request.result); request.onerror = () => no(request.error); });

export function createOutbox({ name = 'app', stores = ['notes'], url, headers = {}, onChange = () => {} }) {
  const open = new Promise((ok, no) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      for (const store of stores) request.result.createObjectStore(store, { keyPath: 'id' });
      request.result.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true });
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();   // lets another tab upgrade
      ok(request.result);
    };
    request.onerror = () => no(request.error);
    request.onblocked = () => no(new Error('Close the other tabs of this app and try again.'));
  });

  const waiting = async () => result((await open).transaction('outbox').objectStore('outbox').count());
  const report = async (problem = null) => onChange({ waiting: await waiting(), problem });

  async function change(store, op, record) {
    const tx = (await open).transaction([store, 'outbox'], 'readwrite');   // both are saved, or neither
    const saved = done(tx);
    if (op === 'delete') tx.objectStore(store).delete(record.id); else tx.objectStore(store).put(record);
    tx.objectStore('outbox').add({ key: crypto.randomUUID(), store, op, record, at: Date.now() });
    await saved;                                                          // only now is it safe to say "Saved"
    await report();
    flush().catch(() => {});
  }

  let running = null;
  let again = false;
  function flush() {
    if (running) { again = true; return running; }            // a change may arrive as the last round ends
    running = (async () => { do { again = false; await send(); } while (again); })().finally(() => { running = null; });
    return running;
  }
  // One tab at a time, and never a fetch inside a database transaction: it would close while waiting.
  const send = () => (navigator.locks ? navigator.locks.request(`${name}-outbox`, sendAll) : sendAll());
  async function sendAll() {
    const db = await open;
    for (;;) {
      const cursor = await result(db.transaction('outbox').objectStore('outbox').openCursor());
      if (!cursor) return report();
      const { seq, key, ...body } = cursor.value;
      let response;
      try {
        response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key, ...headers }, body: JSON.stringify(body) });
      } catch { return report('offline'); }
      // Keep the change on every error. 4xx needs a person or a new sign-in, 5xx only needs time.
      if (!response.ok) return report(response.status);
      const tx = db.transaction('outbox', 'readwrite');
      const removed = done(tx);
      tx.objectStore('outbox').delete(seq);
      await removed;
    }
  }

  addEventListener('online', flush);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') flush(); });
  flush().catch(() => {});

  return {
    save: (store, record) => change(store, 'put', record),
    remove: (store, id) => change(store, 'delete', { id }),
    all: async (store) => result((await open).transaction(store).objectStore(store).getAll()),
    waiting, flush,
  };
}
```

---

# `pwa-rescue`: Rescue a Stuck Site

_Repairs a live site that a broken or forgotten service worker keeps old, blank or stuck, and removes a service worker for good. Use in an emergency when returning visitors see an old site, a blank page or endless reloads, or when an old PWA or service worker must be removed._

New visitors are fine, returning visitors see something old or nothing. A private window works. That is a service worker problem.

## Do this now

1. **Do not delete the worker file.** Then the browser gets a 404 and, depending on the browser and the moment, the old worker can stay in charge. Replace the file.
2. Find the exact address of the active worker. In the affected browser's console:

   ```js
   (await navigator.serviceWorker.getRegistrations()).map((r) => [r.scope, r.active?.scriptURL])
   ```

   It may be an address that no longer exists in the project, left by an earlier site or plugin.
3. Put `assets/sw.js` at **that** address. Send it as JavaScript with `Cache-Control: no-cache` and status 200, without a redirect.
4. Purge that address at the CDN.
5. Stop registering the old worker in the pages, or it comes straight back.
6. Ask before you deploy to a live site. Then check with a browser that has the problem.

The file removes the caches, unregisters itself and reloads the open tabs. It leaves IndexedDB, localStorage and cookies alone, so drafts and sign-ins survive.

Browsers look for a new worker on the next page load. People who do not come back today get the repair when they do. **Leave the file in place for at least several months.**

## Do not

- Do not send `Clear-Site-Data: "storage"` as the first step. It also deletes unsent work and signs people out.
- Do not rename the worker as a fix. The old one stays active for everyone who has it.
- Do not ship a new clever worker in the emergency. First remove, then find the cause.

## Endless reloads

Usually the page reloads on `controllerchange` without checking that an older worker was in charge, or the worker calls `skipWaiting()` on every start. Remove the reload first, then use `register.js` from `pwa-updates`.

## Afterwards

Find out what was saved that should not have been: often an error page, a page for a signed-in person, or `index.html` under the address of a script. Then set up the worker again with `pwa-service-worker`, and practice this rescue once on a test site.

Guides: [Debugging service workers](https://www.pwa.live/learn/debugging-service-workers/) · [Service worker lifecycle](https://www.pwa.live/learn/service-worker-lifecycle/)

### pwa-rescue/assets/sw.js

```js
/*! pwa-skills: pwa-rescue/sw.js 1.0.0 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
/*
 * Emergency service worker from PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
 *
 * Put this file at the SAME address as the broken worker. It takes over, removes the caches,
 * unregisters itself and reloads the open tabs, which then come straight from the server.
 * It does not touch IndexedDB, localStorage or cookies, so unsent work and sign-ins survive.
 * Leave it in place for months: people who come back late still need it.
 */
const PREFIX = '';   // set your app's cache prefix if another app shares this origin

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(PREFIX)).map((name) => caches.delete(name)));
    await self.clients.claim();                 // navigate() works only on tabs this worker controls
    const tabs = await self.clients.matchAll({ type: 'window' });
    await self.registration.unregister();
    await Promise.all(tabs.map((tab) => tab.navigate(tab.url).catch(() => {})));
  })());
});
// No fetch event on purpose: every request goes to the network.
```

---

# `pwa-service-worker`: Service Worker and Caching

_Adds a safe service worker with an offline page and picks the right caching strategy for pages, files, images and API answers. Use for offline support, sw.js, caching, cache-first, network-first, stale-while-revalidate, Workbox questions or an app that shows a browser error offline._

## Steps

1. Check for an existing worker and a framework tool first (`pwa-frameworks`).
2. Copy `assets/sw.js` to the web root as `/sw.js`, and `assets/offline.html` next to it.
3. Fill in the settings at the top:
   - `PRIVATE`: every address that shows one person's data. Read the routes, do not guess.
   - `HASHED`: folders where file names contain a hash. Wrong folders here mean old files forever.
   - `PRECACHE`: the offline page and the start page, plus what those two need. Not the whole site.
4. Adapt `offline.html` to the app's look and language. It must not load anything that is not precached.
5. Register it with `register.js` from `pwa-updates`.
6. Send `/sw.js` with `Cache-Control: no-cache`, on the server and at the CDN.
7. Prove it: run the offline check of `pwa-test`.

## Choose per kind of request

| Request | Strategy | Reason |
|---|---|---|
| Pages | Network first, 4 seconds, then the saved copy, then the offline page | Fresh when online, never a dead end |
| Files with a hash in the name | Cache first | The content never changes |
| Other CSS, JS, fonts, images | Saved copy first, refreshed in the background | Fast, at most one visit old |
| Public data, such as opening hours | Network first, or saved copy first if a bit old is fine | |
| Private data, sign-in, payment, anything but GET | Do not touch | A cache does not know who is signed in |

For data that people must read or change offline, use a database, not the cache: `pwa-offline-data`.

## Rules the template already follows

Keep these when you change it:

- Only complete answers (status 200) from the own domain are saved. An opaque answer from another domain can be an error, and Chrome counts it as several megabytes.
- Nothing marked `private` or `no-store` is saved.
- Answers that came through a redirect are not saved. Browsers refuse them for page loads.
- Range requests go to the network, or audio and video cannot seek.
- Only caches with the app's own prefix are deleted. Another app may live on the same domain.
- A new version waits until the person agrees. See `pwa-updates`.
- Built files stay in one cache across versions, because a tab opened earlier still asks for its old files.

## Single-page apps

If the server answers every address with the same `index.html`, change `page()` so that it falls back to the saved `/` instead of the offline page. Then the app itself must say that it is offline, and what still works.

## Do not

- Do not write `cache.addAll()` with a long list. One missing file stops the whole install.
- Do not save every answer "to be safe".
- Do not load code from another domain with `importScripts`.
- Do not put a version or hash into the worker's file name. Old visitors would never find the new one.

Guides: [Caching strategies](https://www.pwa.live/learn/caching-strategies/) · [Offline page](https://www.pwa.live/learn/offline-fallback-page/) · [Workbox and Serwist](https://www.pwa.live/learn/workbox-and-serwist/) · Free tools: [Strategy picker](https://www.pwa.live/tools/caching-strategy-picker/) · [Service worker generator](https://www.pwa.live/tools/service-worker-generator/)

### pwa-service-worker/assets/offline.html

```html
<!doctype html>
<!-- pwa-skills: pwa-service-worker/offline.html 1.0.0 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) -->
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>You are offline</title>
  <!-- Keep this page self-contained: everything it needs must be saved with it. -->
  <style>
    :root { color-scheme: light dark; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; font: 1rem/1.6 system-ui, sans-serif; }
    main { max-width: 32rem; padding: 2rem; }
    a { display: inline-block; padding: .6rem 1.2rem; border-radius: .5rem; background: #1d4ed8; color: #fff; text-decoration: none; }
    a:focus-visible { outline: 3px solid currentColor; outline-offset: 3px; }
  </style>
</head>
<body>
  <main>
    <h1>You are offline</h1>
    <p>This page is not saved on this device yet. Pages you opened before still work.</p>
    <!-- An empty address means "this page again", so it works without a script. -->
    <p><a href="">Try Again</a></p>
  </main>
</body>
</html>
```

### pwa-service-worker/assets/sw.js

```js
/*! pwa-skills: pwa-service-worker/sw.js 1.0.0 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
/*
 * Service worker template from PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
 *
 * Pages: network first with a time limit, then the saved copy, then the offline page.
 * Built files with a hash in the name: cache first. Other CSS, JS, fonts and images: saved copy
 * first, refreshed in the background. Everything private: never touched.
 *
 * Change the settings below, then raise VERSION with every release (or let your build do it).
 */
const VERSION = '1';
const PREFIX = 'app-';                       // only caches with this prefix are ever deleted
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/'];         // keep this list small: every visitor downloads it
const PAGE_TIMEOUT = 4000;                   // milliseconds before a saved page is used instead
const MAX_PAGES = 50;
const MAX_ASSETS = 200;
// Folders in which every file name carries a content hash, so a file never changes.
const HASHED = /^\/(assets|_next\/static|_astro|_nuxt|_app\/immutable)\//;
// Never read from or written to a cache. Add every address that shows one person's data.
const PRIVATE = /^\/(api|account|admin|auth|cart|checkout|login|logout)(\/|$)/;

const SHELL = `${PREFIX}shell-${VERSION}`;
const PAGES = `${PREFIX}pages-${VERSION}`;
// Not versioned on purpose. A tab opened before an update may still ask for its old files.
const ASSETS = `${PREFIX}assets`;

self.addEventListener('install', (event) => {
  // `reload` skips the browser's HTTP cache, so a new version never saves an old file.
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })))));
  // No skipWaiting() here. The page asks first, see the message event below.
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = [SHELL, PAGES, ASSETS];
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(PREFIX) && !keep.includes(name)).map((name) => caches.delete(name)));
    if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.headers.has('range')) return;                 // audio and video seek with ranges
  if (PRIVATE.test(url.pathname)) {
    // The network decides. Offline, a private page shows the offline page, never a saved copy.
    if (request.mode === 'navigate') event.respondWith(fromNetwork(event).catch(() => caches.match(OFFLINE_URL)));
    return;
  }
  if (request.mode === 'navigate') event.respondWith(page(event));
  else if (HASHED.test(url.pathname)) event.respondWith(cacheFirst(event));
  else if (['style', 'script', 'font', 'image'].includes(request.destination)) event.respondWith(refreshLater(event));
});

/** The page itself: navigation preload when the browser has started it, otherwise a request. */
async function fromNetwork(event) {
  return (await event.preloadResponse) || fetch(event.request);
}

/** A response may be kept only if every visitor could have received the same one. */
function mayStore(response) {
  const rules = (response.headers.get('cache-control') || '').toLowerCase();
  return response.status === 200 && response.type === 'basic' && !response.redirected && !/no-store|private/.test(rules);
}

async function store(name, request, response, max) {
  try {
    const cache = await caches.open(name);
    await cache.put(request, response);
    const keys = await cache.keys();                         // oldest first
    await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((key) => cache.delete(key)));
  } catch { /* storage is full or blocked: the visitor still gets the response */ }
}

async function page(event) {
  const network = fromNetwork(event).then((response) => {
    if (mayStore(response)) event.waitUntil(store(PAGES, event.request, response.clone(), MAX_PAGES));
    return response;
  });
  event.waitUntil(network.catch(() => {}));
  const saved = async () => (await match(PAGES, event.request)) || match(SHELL, event.request);
  let timer;
  const slow = new Promise((resolve) => { timer = setTimeout(resolve, PAGE_TIMEOUT); });
  try {
    const first = await Promise.race([network, slow]);
    if (first) return first;
    return (await saved()) || await network;                 // slow and nothing saved: keep waiting
  } catch {
    return (await saved()) || (await caches.match(OFFLINE_URL)) || Response.error();
  } finally {
    clearTimeout(timer);
  }
}

async function match(name, request) {
  return (await caches.open(name)).match(request);
}

async function cacheFirst(event) {
  const saved = await match(ASSETS, event.request);
  if (saved) return saved;
  const response = await fetch(event.request);
  if (mayStore(response)) event.waitUntil(store(ASSETS, event.request, response.clone(), MAX_ASSETS));
  return response;
}

async function refreshLater(event) {
  const saved = await match(ASSETS, event.request);
  const fresh = fetch(event.request).then((response) => {
    if (mayStore(response)) event.waitUntil(store(ASSETS, event.request, response.clone(), MAX_ASSETS));
    return response;
  });
  if (!saved) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return saved;
}
```

---

# `pwa-updates`: Updates

_Delivers new versions of a PWA safely, with a new version message, no lost work and no broken old tabs. Use when users see an old version, changes do not show up, skipWaiting or clients.claim questions, chunk load errors after a deploy, or when a service worker is registered._

## Steps

1. Copy `assets/register.js` and call `registerServiceWorker()` from the app's entry file.
2. Pass `onUpdate`. Show a small bar with a button, and call the function you receive when the person presses it.
3. Change something in `sw.js` with every release. The browser compares only that file. Let the build write a version or commit id into `VERSION`.
4. Check that `/sw.js` is sent with `Cache-Control: no-cache`, also at the CDN.
5. Keep the previous release's files on the server for some days.

```js
registerServiceWorker({
  onUpdate: (apply) => {
    const bar = document.querySelector('#update-bar');      // <div id="update-bar" role="status" hidden>
    bar.hidden = false;
    bar.querySelector('button').onclick = apply;
  },
});
```

## Why the new version waits

Two versions would otherwise run at the same time: an old page with new caches. The person presses the button, the waiting worker takes over, and every open tab reloads once.

`skipWaiting()` without asking is acceptable only if there are no forms, no lazy-loaded files and nothing to lose.

## The problem nobody sees while testing

An open tab still belongs to the old release. When someone opens a part of the app that loads later, the tab asks for an old file. If the update deleted it from the cache and the deploy deleted it from the server, that part fails. In [our tests](https://www.pwa.live/research/service-worker-updates/) this happened in 12 of 12 runs, while new pages worked every time.

So test each release like this:

1. Open the old version and leave one lazy part unopened.
2. Deploy.
3. Open that part in the old tab.
4. Press the update button, and check that typed text is not lost without a warning.

Also catch the error: when a dynamic `import()` fails, offer a reload instead of an empty screen.

## "My change does not show up"

| Check | Fix |
|---|---|
| A worker is "waiting to activate" in DevTools | Normal. Press the update button or close all tabs |
| `sw.js` is still the old text when you open it in the browser | A CDN or server keeps it. Send `no-cache` and purge once |
| `sw.js` did not change in this release | Raise the version |
| The file is in the `HASHED` folder but has no hash | Fix the setting |
| It works in a private window | The old worker is still active. Same fixes as above |
| Everyone is stuck | `pwa-rescue` |

Do not tell users to clear their browser data. That also deletes their unsent work.

Guides: [Service worker lifecycle](https://www.pwa.live/learn/service-worker-lifecycle/) · Study: [The Hidden Risks of Service Worker Updates](https://www.pwa.live/research/service-worker-updates/)

### pwa-updates/assets/register.js

```js
/*! pwa-skills: pwa-updates/register.js 1.0.0 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
/*
 * Registers the service worker and tells people when a new version is ready.
 * From PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
 *
 *   import { registerServiceWorker } from './register.js';
 *   registerServiceWorker({ onUpdate: (apply) => showBar('A new version is ready.', apply) });
 *
 * Call apply() only after the person agrees: it reloads every open tab of the app.
 */
export async function registerServiceWorker({ url = '/sw.js', scope, onUpdate = () => {}, checkEvery = 60 * 60 * 1000 } = {}) {
  if (!('serviceWorker' in navigator)) return null;
  if (document.readyState !== 'complete') await new Promise((done) => addEventListener('load', done, { once: true }));

  let asked = false;
  let reloading = false;
  // The first install also changes the controller. Reload only when an older worker was in charge.
  let hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloading) { reloading = true; location.reload(); }
    hadController = true;
  });

  let registration;
  try {
    registration = await navigator.serviceWorker.register(url, scope ? { scope } : undefined);
  } catch (error) {
    console.error('The service worker did not register.', error);   // the site itself keeps working
    return null;
  }

  const offer = (worker) => {
    if (asked || !navigator.serviceWorker.controller) return;
    asked = true;
    onUpdate(() => worker.postMessage({ type: 'SKIP_WAITING' }));
  };
  const watch = (worker) => {
    if (!worker) return;
    worker.addEventListener('statechange', () => { if (worker.state === 'installed') { asked = false; offer(worker); } });
  };
  if (registration.waiting) offer(registration.waiting);
  watch(registration.installing);
  registration.addEventListener('updatefound', () => watch(registration.installing));

  // An installed app can stay open for days without loading a page. Look for updates on return.
  let last = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - last < checkEvery) return;
    last = Date.now();
    registration.update().catch(() => {});
  });
  return registration;
}
```

---

# `pwa-app-features`: App Features

_Adds app-like features to a PWA, such as sharing, share target, opening files, shortcuts, badges, screen wake lock, window title bar, passkeys and payments, with a fallback for each. Use when a web app should feel like a native app or needs device features._

Pick at most three that help the main task. Each one needs a fallback, because support differs.

## Support, December 2026

| Feature | Chrome, Edge on computers | Chrome on Android | iPhone, iPad | Safari on Mac | Firefox |
|---|---|---|---|---|---|
| Share from the app | Partly | Yes | Yes | Yes | Android |
| Receive shares (`share_target`) | Partly | Yes | No | No | No |
| Open files from the system (`file_handlers`) | Yes | No | No | No | No |
| Edit and save the same file | Yes | No | No | No | No |
| Shortcuts on the icon | Yes | Yes | No | No | No |
| Number on the icon | Yes | No | With push permission | In the Dock | No |
| Keep the screen on | Yes | Yes | Yes | Yes | Yes |
| Own title bar | Yes | No | No | No | No |
| Passkeys | Yes | Yes | Yes | Yes | Yes |
| Bluetooth, USB | Yes | Yes | No | No | No |

The current table: https://www.pwa.live/browser-support/ (as data: https://www.pwa.live/data/support.json). Always test for the feature, never for the browser's name.

## Share from the app

```js
async function share(data) {
  if (!navigator.share || (navigator.canShare && !navigator.canShare(data))) return copyLink(data.url);
  try { await navigator.share(data); } catch (error) { if (error.name !== 'AbortError') throw error; }  // closing the sheet is no error
}
```

Call it from a click. Without `navigator.share`, name the button "Copy Link".

## Receive shares

Add `share_target` to the manifest and `assets/share-target-sw.js` to the worker, before its general `fetch` event. Many Android apps put the link into `text` and leave `url` empty: look in both. Treat everything received as untrusted text.

## Files

- Everywhere: `<input type="file">` and a download.
- Chrome and Edge on computers: `showOpenFilePicker()` and `createWritable()`. Then "Save" changes the same file. In the fallback, name it "Download".
- Drafts: the private file system, `navigator.storage.getDirectory()`, works in all current browsers.

## Number on the icon

`navigator.setAppBadge(3)` and `navigator.clearAppBadge()`, only for things that need the person. Send the real number from the server with each push. Counting on the device goes wrong after the first missed push.

## Keep the screen on

For recipes, tickets, workouts and maps. Ask for it after a click, and again when the page becomes visible, because the lock ends when the tab is hidden.

```js
let lock = null;
const keepOn = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch { lock = null; } };
document.addEventListener('visibilitychange', () => { if (lock && document.visibilityState === 'visible') keepOn(); });
```

## Own title bar

`"display_override": ["window-controls-overlay"]` with `standalone` as `display`. Keep the controls free with `env(titlebar-area-x)`, `env(titlebar-area-width)` and `env(titlebar-area-height)`, and make the empty part movable with `app-region: drag`.

## Afterwards

Manifest features work only in the installed app, and an installed app reads a new manifest late. Reinstall it while testing.

Guides: [Sharing](https://www.pwa.live/learn/share-target-and-web-share/) · [Files](https://www.pwa.live/learn/file-handling/) · [Badges](https://www.pwa.live/learn/badging-api/) · [Desktop](https://www.pwa.live/learn/desktop-integration/) · [Device features](https://www.pwa.live/learn/device-apis/) · Free tool: [Feature detector](https://www.pwa.live/tools/feature-detector/)

### pwa-app-features/assets/share-target-sw.js

```js
/*! pwa-skills: pwa-app-features/share-target-sw.js 1.0.0 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
/*
 * Receives files shared to the installed app. Add it to your service worker BEFORE the general fetch event.
 * From PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
 *
 * Manifest: "share_target": { "action": "/share", "method": "POST", "enctype": "multipart/form-data",
 *   "params": { "title": "title", "text": "text", "url": "url", "files": [{ "name": "files", "accept": ["image/*"] }] } }
 *
 * The page /share reads the result with: (await caches.open('shared')).match('/shared/meta.json')
 */
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || url.origin !== self.location.origin || url.pathname !== '/share') return;
  event.respondWith((async () => {
    const form = await event.request.formData();
    await caches.delete('shared');
    const cache = await caches.open('shared');
    const files = form.getAll('files').filter((file) => file instanceof File && file.size);
    await Promise.all(files.map((file, i) => cache.put(`/shared/${i}`, new Response(file, { headers: { 'Content-Type': file.type || 'application/octet-stream' } }))));
    const meta = { title: form.get('title'), text: form.get('text'), url: form.get('url'), files: files.map((file, i) => ({ name: file.name, type: file.type, at: `/shared/${i}` })) };
    await cache.put('/shared/meta.json', Response.json(meta));
    return Response.redirect('/share?ready=1', 303);          // a GET, so reloading does not share twice
  })());
});
```

---

# `pwa-push`: Push Notifications

_Adds web push notifications from permission to delivery, with VAPID keys, subscriptions, the service worker, a server sender and iPhone rules. Use for push notifications, VAPID, web-push, notification permission, badges on messages, or pushes that are sent but never arrive._

## First: is it wanted?

Name one message that a person would be glad to get, such as "Your order is ready". If there is none, do not add push. Never ask for permission when the page loads.

## Steps

1. **Service worker.** One must exist (`pwa-service-worker`). Add `assets/push-sw.js` to it and set the two icon addresses.
2. **Keys.** Make them once, on the computer or the server:

   ```bash
   node scripts/make-keys.mjs --subject mailto:support@their-domain.com --file .env
   ```

   The script prints only the public key. Never print, log or commit the private one. Keep existing keys: new ones cut off everybody who subscribed before.
3. **Page.** Copy `assets/push-client.js`. Explain in the page what will come and how often. Call `turnOn()` from the click on that button.
4. **Server.** Save each subscription with the person's account: endpoint, both keys, device, date. The endpoint is unique and secret.
5. **Send** with `assets/send.mjs` (Node), or the same steps with `web-push` for PHP, `pywebpush` for Python, `webpush-go` for Go. Delete a subscription when the push service answers 404 or 410.
6. **Turn off.** Offer it in the settings, and call `turnOff()` at sign-out.

## States the page must handle

`pushState()` returns one of these:

| State | Show |
|---|---|
| `off` | The button |
| `on` | A way to turn it off |
| `blocked` | How to allow it in the browser's settings. Asking again does nothing |
| `install-first` | iPhone and iPad: install the app first, then turn it on inside the app (`pwa-ios`) |
| `unsupported` | Nothing, or email instead |

## Rules

- Show a notification for **every** push. Browsers take the permission away otherwise.
- No private content in the text. It is readable on the lock screen: "You have a new message", not the message.
- Keep the message under about 3 KB, and load details after the click.
- Use `tag`, so that a new state replaces the old one.
- Respect the night in the person's time zone, and send nothing twice.
- `VAPID_SUBJECT` must be a real address. Apple refuses `localhost`.

## It was sent but does not arrive

Go from left to right and stop at the first "no":

1. **Did the push service take it?** 201 is yes. 400 or 403: wrong key, or a subscription made with another key. 404 or 410: expired, delete it. 413: too large. 429: too fast.
2. **Did the worker run?** DevTools, Application > Background services > Push messaging, start recording, send again.
3. **Did `showNotification` finish?** Look for an error in the worker's console. A wrong `waitUntil` ends the worker early.
4. **Does the system show it?** Focus mode, battery saver, and the notification settings of the browser and the operating system.

Accepted by the push service does not mean seen by a person.

Guides: [Web push notifications](https://www.pwa.live/learn/web-push-notifications/) · [Badges](https://www.pwa.live/learn/badging-api/) · Free tools: [VAPID keys](https://www.pwa.live/tools/vapid-keys/) · [Notification tester](https://www.pwa.live/tools/notification-tester/)

### pwa-push/assets/push-client.js

```js
/*! pwa-skills: pwa-push/push-client.js 1.0.0 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
/*
 * The page's side of web push. From PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
 * Call turnOn() from a click, never when the page loads.
 */
const toBytes = (key) => {
  const text = atob((key + '='.repeat((4 - (key.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(text, (letter) => letter.charCodeAt(0));
};
const send = (url, method, body) => fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** 'on', 'off', 'blocked', 'install-first' (iPhone and iPad in a browser tab) or 'unsupported'. */
export async function pushState() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    const apple = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return apple && !navigator.standalone ? 'install-first' : 'unsupported';
  }
  if (Notification.permission === 'denied') return 'blocked';
  const registration = await navigator.serviceWorker.getRegistration();
  return registration && await registration.pushManager.getSubscription() ? 'on' : 'off';
}

export async function turnOn({ publicKey, url = '/api/push/subscriptions' }) {
  const permission = await Notification.requestPermission();   // first, while the click still counts
  if (permission !== 'granted') return pushState();
  const registration = await navigator.serviceWorker.ready;
  const old = await registration.pushManager.getSubscription();
  const subscription = old || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(publicKey) });
  const response = await send(url, 'POST', subscription);
  if (!response.ok) { await subscription.unsubscribe(); throw new Error(`The server did not save the subscription (${response.status}).`); }
  return 'on';
}

/** Also call this when the person signs out, or the next person on this device gets their messages. */
export async function turnOff({ url = '/api/push/subscriptions' } = {}) {
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = registration && await registration.pushManager.getSubscription();
  if (!subscription) return 'off';
  await send(url, 'DELETE', { endpoint: subscription.endpoint }).catch(() => {});
  await subscription.unsubscribe();
  return 'off';
}
```

### pwa-push/assets/push-sw.js

```js
/*! pwa-skills: pwa-push/push-sw.js 1.0.0 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
/*
 * Add this to your service worker. From PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
 * Message format: { "title": "", "body": "", "url": "/path", "tag": "", "unread": 0 }
 */
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data.text() }; }
  const jobs = [self.registration.showNotification(data.title || 'New message', {   // always show one: browsers require it
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',              // Android status bar: white shape on transparent
    tag: data.tag,                             // a new message replaces the old one with the same tag
    data: { url: data.url || '/' },
  })];
  if (typeof data.unread === 'number' && 'setAppBadge' in navigator) {
    jobs.push((data.unread > 0 ? navigator.setAppBadge(data.unread) : navigator.clearAppBadge()).catch(() => {}));
  }
  event.waitUntil(Promise.all(jobs));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin);
  if (url.origin !== self.location.origin) return;                                  // never open another site
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = tabs.find((tab) => tab.url === url.href);
    return open ? open.focus() : self.clients.openWindow(url.href);
  })());
});
```

### pwa-push/assets/send.mjs

```js
/*! pwa-skills: pwa-push/send.mjs 1.0.0 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
/*
 * The server's side of web push for Node 20 or newer: npm install web-push
 * From PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
 */
import webpush from 'web-push';

webpush.setVapidDetails(process.env.VAPID_SUBJECT, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);

/**
 * Sends one message to many devices. `remove(endpoint)` must delete that subscription from your database.
 * Returns { sent, removed, failed }. "Sent" means the push service took it, not that a person saw it.
 */
export async function notify(subscriptions, message, { remove, ttl = 86400, urgency = 'normal' }) {
  const count = { sent: 0, removed: 0, failed: 0 };
  const queue = [...subscriptions];
  const work = async () => {
    for (let subscription = queue.pop(); subscription; subscription = queue.pop()) {
      try {
        await webpush.sendNotification(subscription, JSON.stringify(message), { TTL: ttl, urgency });
        count.sent += 1;
      } catch (error) {
        if (error.statusCode === 404 || error.statusCode === 410) { await remove(subscription.endpoint); count.removed += 1; } else count.failed += 1;
      }
    }
  };
  await Promise.all(Array.from({ length: 10 }, work));
  return count;
}
```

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

---

# `pwa-analytics`: Measure a PWA

_Measures what a PWA brings, such as installs, starts from the icon, offline use, push results and old versions, with respect for privacy. Use for PWA analytics, tracking installs or display mode, or the question how many people use the installed app._

Use the analytics the project already has. Ask before you add another service, and keep the consent rules that are in place.

## What to measure

| Question | Event |
|---|---|
| Is the install button seen, used, accepted? | `install_available`, `install_click`, `install_accepted`, `install_dismissed` |
| Do people install? | `app_installed` from `appinstalled` (Chromium only) |
| Do they come back through the icon? | Page views with the display mode `standalone` |
| Do they use it offline? | `offline_page`, saved and sent later |
| Do updates arrive? | App version with every start |
| Do notifications help? | `push_on`, `push_off`, `push_click`. A sent message is no result |

`install.js` from `pwa-install-prompt` reports the first two through `onEvent`.

```js
const mode = navigator.standalone ? 'standalone'
  : ['window-controls-overlay', 'fullscreen', 'standalone', 'minimal-ui'].find((m) => matchMedia(`(display-mode: ${m})`).matches) || 'browser';
```

Send `mode` with each page view. It is the most useful number of all.

## Read the numbers honestly

- iPhone has no install event. Count the first start in app mode, once per device.
- `start_url` with `?source=pwa` counts starts, not people. Remove the tag from the address bar with `history.replaceState`, or it is shared along.
- Installed users visit more often **because they were already fans**. Do not claim that the install caused it. For that you need a comparison group.
- Uninstalls are invisible.
- Page views from the cache count as well. Server logs do not see them.

## Privacy

- No analytics request may be saved by the service worker, and none may run before consent where consent is needed.
- Do not send endpoint addresses of push subscriptions, tokens or typed text.
- Offline events: store the least possible, delete them after sending, and drop them when consent is withdrawn.

## Result

Suggest three numbers to watch, not thirty: share of visits in app mode, share of accepted install offers, and return after 30 days.

Guide: [PWA analytics](https://www.pwa.live/learn/pwa-analytics/)

---

# `pwa-apple-app-store`: Apple App Store

_Plans the way of a web app into the Apple App Store, with Capacitor, real extra features and the review rules, or says why Add to Home Screen is enough. Use for the App Store, an iPhone or iPad app from a website, Capacitor, TestFlight, or a rejection under guideline 4.2._

Apple does not take a website in a shell. Review guideline 4.2 asks for more than a website. This is the most work of all stores: plan weeks, not days.

## Is it needed?

A PWA works on iPhone without the store: Add to Home Screen, its own window, offline use and push. Read `pwa-ios` first. Good reasons for the store: people search there, a customer requires it, or a feature is missing on the web. Tell the person the cost before you start.

**What the person must do:** open the developer account, pay if there is a fee, accept agreements, upload, submit. Prepare everything for them. Never handle their passwords, and keep certificates and keys out of git and out of the chat.

Fees, target versions and rules change every year. Read the store's current page before you state them.

They need a Mac with Xcode, or a build service with one, and a paid membership.

## Build

1. Use Capacitor. Put the main screens **into** the app, so that it opens without a connection.
2. Add at least two real extras: native push, widgets, camera, sharing into the app, Face ID.
3. Hide web-only parts inside the app: the install button, a cookie bar for things that are not there, links to other app stores.
4. Keep one code base. Check in the app whether the native part is too old for the web part.

## Rules that stop most apps

- Digital goods follow the in-app purchase rules, which differ by country. Read the current text.
- A sign-in with other providers can require Sign in with Apple or an equal choice.
- An app with accounts needs account deletion inside the app.
- The privacy answers must match what the app and its analytics really collect.

## Before the review

Use TestFlight on a real iPhone, also without a connection. Give reviewers a test account and notes that name the native extras. Real screenshots, a support address and a privacy policy are required.

**Rejected under 4.2?** Do not send the same app again with a longer text. Add something that only an app can do, and say in the notes where to find it.

## Later

The web part may update from the server within Apple's rules. The native part changes only through the store.

Guides: [App Store](https://www.pwa.live/learn/apple-app-store/) · [PWAs in app stores](https://www.pwa.live/learn/pwas-in-app-stores/)

---

# `pwa-get-listed`: Launch and Get Found

_Helps a finished PWA find its first users, with search basics, a good page for sharing and the right places to list it. Use only when someone asks how to launch or promote their web app, where to list it, or how to get traffic for it._

Use this only when the person asks for it. Never add links, badges or listings to a project on your own.

## 1. Be ready

Run `pwa-audit` and the offline check of `pwa-test`. A listing with a broken install wastes the first visitors.

## 2. Be found

- The start page says in its first sentence what the app does and for whom. Without JavaScript too.
- A real `<title>` and description per page, one address per page, a sitemap.
- `start_url` with a tag has a canonical link to the clean address.
- A picture for shared links, 1200 x 630.
- A page "How to install" with steps for Android, iPhone and computers.

## 3. List it

Free places where people look for web apps:

| Place | What it needs |
|---|---|
| **PWA Store on pwa.live** | A working app that belongs to the person. Free, reviewed by people. Use `pwa-store` |
| Alternative-to and "Show" sites, communities of the topic | An honest post by the maker, once, with answers to questions |
| Google Play, Microsoft Store, App Store | A package or a native app. Use `pwa-google-play`, `pwa-microsoft-store`, `pwa-apple-app-store` |

Never accept terms, confirm ownership or invent facts, numbers or reviews for them. Show every text before it goes out.

## 4. Afterwards

Watch where visitors come from (`pwa-analytics`), fix what the first ten people stumble over, and only then look for the next place. No bought reviews, no copied posts in many forums.

Guides: [PWA and search engines](https://www.pwa.live/learn/pwa-seo/) · [PWA Store](https://www.pwa.live/pwa-store/)

---

# `pwa-google-play`: Google Play

_Gets a PWA ready for Google Play as a Trusted Web Activity, with the Android package, Digital Asset Links, the signing key and the review rules. Use for Google Play, an Android app from a website, TWA, Bubblewrap, PWABuilder, assetlinks.json, or an address bar inside the Android app._

The Android app opens the live website in Chrome without an address bar. Storage, push and the service worker are those of the browser.

A PWA can be installed on Android without a store. Good reasons for Google Play: people search there, or a customer requires it. Plan a day, plus testing and review. First run `pwa-audit` and the offline check of `pwa-test`: the package shows the same faults, and reviewers see them.

**What the person must do:** open the developer account, pay if there is a fee, accept agreements, upload, submit. Prepare everything for them. Never handle their passwords, and keep the signing key out of git and out of the chat.

Fees, target versions and rules change every year. Read the store's current page before you state them.

## Build

```bash
npx @bubblewrap/cli init --manifest=https://example.com/manifest.webmanifest
npx @bubblewrap/cli build
```

Or use PWABuilder in the browser. The result: an `.aab` for Play, an `.apk` for tests, and a signing key.

- The package name is final. Agree on it with the person.
- The person keeps the signing key and its password in a safe place. Without it there are no updates.

## Remove the address bar

The website must confirm the app. Put this at `/.well-known/assetlinks.json`, as JSON, with status 200 and no redirect:

```json
[{
  "relation": ["delegate_permission/common.handle_all_urls"],
  "target": { "namespace": "android_app", "package_name": "com.example.app", "sha256_cert_fingerprints": ["AA:BB:CC"] }
}]
```

**The most common mistake:** Play signs the app again with its own key. Use the fingerprint of the **app signing key** from the Play Console. Add the upload key as a second entry, so that test builds work too.

If the bar is still there: check the exact domain (`www` or not), open the file without being signed in, and reinstall the app. Android remembers the first answer.

## Before the review

- New personal accounts must run a closed test with real testers first. Look up the current number and days.
- The data safety form must match the website, including analytics.
- An app with accounts needs a way to delete the account, also on the web.
- Digital goods need Play's billing rules. Physical goods do not.
- Check a start without a connection. Without any saved page the app shows an error.

## Later

Changes to the website are live at once. A new package is needed only for name, icon, start screen, or the yearly target version. Raise the version code each time.

## Store page

Real screens of the app, a description that says what it does, a privacy policy that matches what the app and its analytics really collect, a support address, and a test account for reviewers when there is a sign-in.

Guides: [Google Play](https://www.pwa.live/learn/google-play-twa/) · [PWAs in app stores](https://www.pwa.live/learn/pwas-in-app-stores/)

---

# `pwa-microsoft-store`: Microsoft Store

_Gets a PWA ready for the Microsoft Store on Windows, with a package from PWABuilder, the product identity and notes for the reviewers. Use for the Microsoft Store, a Windows app from a website, MSIX or msixbundle, Partner Center, or how a web app should behave as a Windows app._

Windows runs the package as a hosted PWA in Edge. It opens the live website in its own window. Of the big stores this one takes the least work, often an afternoon plus the review.

First run `pwa-audit` and the offline check of `pwa-test`. A package shows the same faults, and reviewers see them.

**What the person must do:** open the developer account, pay if there is a fee, accept agreements, upload, submit. Prepare everything for them. Never handle their passwords.

Fees, target versions and rules change every year. Read the store's current page before you state them.

## Build

1. The person opens a developer account in Partner Center and reserves the name.
2. From "Product identity" they give you three values: package ID, publisher ID, publisher display name. They must match exactly, or the upload fails.
3. Enter the address of the app at https://www.pwabuilder.com and make the Windows package with these values.
4. Test on a Windows computer with the `.sideload.msix`. It is only for tests.
5. The person uploads the `.msixbundle`.
6. The upload may show a note about restricted capabilities. Say in the notes for the reviewers that it is a hosted PWA.

## Make it feel at home on Windows

- It works in a wide and in a narrow window, with mouse and keyboard.
- Links to other websites open in the browser.
- Worth a look: shortcuts, `window-controls-overlay`, file handlers and badges (`pwa-app-features`).

## Store page

Screenshots from a computer, a description that says what the app does, a privacy policy, a support address, and a test account for reviewers when there is a sign-in.

## Later

Changes to the website are live at once. A new package with a higher version is needed only for the name, the icon or other values from the manifest.

Guides: [Microsoft Store](https://www.pwa.live/learn/microsoft-store/) · [PWAs in app stores](https://www.pwa.live/learn/pwas-in-app-stores/)

---

# `pwa-migrate`: Move an App

_Moves an installed PWA to a new domain, folder or start page, or replaces an old app, without losing installs, data or push subscribers. Use when a domain, manifest id, start_url or scope changes, on a relaunch, or when two installed copies of an app appear._

The browser knows an app by its domain and its `id`. Storage, permissions and push belong to the domain. So sort the change first:

| Change | What happens to people who installed it |
|---|---|
| `start_url`, `id` stays | Nothing. They get the new page after the next manifest update |
| `id`, or `start_url` without an `id` | A **second app**. Do not do it. Set `id` to the old value |
| `scope` smaller | Links open outside the app |
| Folder, same domain | Data stays. The worker's scope and the manifest addresses change |
| Domain, also `www` to no `www` | A new app: new install, sign-in, permission and storage |

## Same domain

1. Find the current identity: Chrome DevTools, Application > Manifest, "App Id".
2. Write exactly that into `id`. Now `start_url` may change.
3. Keep the old worker's address alive. If the new worker has another address, put the file from `pwa-rescue` at the old one.
4. Keep the addresses that old shortcuts, notifications and `start_url` use, with redirects inside the scope.

## New domain

Nothing moves by itself. Plan it with the person, weeks ahead:

1. **Unsent changes.** Bring the old app online and send everything (`pwa-offline-data`). This comes first.
2. **Data.** Move it through the account on the server. Without accounts, offer an export and import.
3. **Tell people inside the old app**, with a link to the new address and one line on how to install it.
4. **Push.** Subscriptions belong to the old domain. Keep the old worker alive and use a last push for the news. People must agree again on the new domain.
5. **Do not redirect the whole old domain at once.** A redirect to another domain breaks out of the app window, and a redirected `/sw.js` can never be updated. Exclude `/sw.js`, the manifest and the icons.
6. **Stores.** The Android package needs `assetlinks.json` on the new domain and an update of the app.
7. Then redirect the pages with 301, and keep the old domain for at least a year.

Some Chromium versions test ways to move an app between addresses. Look up the current state, and do not plan on it.

## Test

Install the old version on a phone **before** the change. Then deploy to a test domain and look at that phone: one app or two, right start page, still signed in, push still arrives.

Guides: [id, scope and start_url](https://www.pwa.live/learn/manifest-id-scope-start-url/) · [Service worker lifecycle](https://www.pwa.live/learn/service-worker-lifecycle/)

---

# `pwa-store`: PWA Store

_Puts a web app on the PWA Store, the free listing of web apps on pwa.live, from the readiness check to the finished form. Use when someone wants their app on the PWA Store or on pwa.live, or in an app store without naming one, or asks for a free store listing without a package._

The [PWA Store](https://www.pwa.live/pwa-store/) is a free listing of web apps, run by pwa.live. People open and install the app from its own website. It needs no package, no signing key and no developer account.

If the person named another store, use that skill: `pwa-google-play`, `pwa-microsoft-store` or `pwa-apple-app-store`. If they only said "a store", show them the comparison in `pwa-start` and let them choose.

## 1. Is the app ready?

- It is public on https, it belongs to the person, or they have the owner's permission.
- It has a manifest and can be installed. Run `pwa-audit` and the offline check of `pwa-test`, and fix errors first.
- It does what it says without a private invitation. If it needs an account, a demo login made only for this helps the reviewers.

Not finished yet? It can be sent too, and the team may list it in the [Launchpad](https://www.pwa.live/launchpad/).

## 2. Read the current steps

Open https://www.pwa.live/list-your-app.md. It has the questions of today and wins over this file.

## 3. Prepare the answers

Take them from the project: manifest, start page, privacy page, `package.json`.

- Name and full address
- What it does for people, in one or two plain sentences, without advertising
- Category, price, main language, country of the team
- Account needed, age rating, ads, purchases, use of AI
- Devices it was really tried on, and what it does as a PWA
- Support address, privacy policy, terms, code repository if it is open

Mark everything you are not sure about. Never invent facts, numbers or reviews.

**Show all answers to the person and let them correct them.**

## 4. Send it

The form: https://www.pwa.live/directory/submit/

They send it themselves, or you do it after a clear yes to these answers and to their email address. Send each app once.

## 5. What only the person does

1. Open the link in the email.
2. Read and accept the terms, and confirm that the app is theirs.
3. Choose a password if they want to follow the review.

After the link, the details form opens. Fill it in with the answers from step 3, and let them look before you save. The review can only start when the details are saved.

## Tell the person

What was sent, what is still open, and that a person reviews the app, usually within 4 days, and answers by email. Never promise that it will be accepted.

Do not add links or badges to their project unless they ask.

Guides: [List your app](https://www.pwa.live/list-your-app/) · [Listing rules](https://www.pwa.live/listing-rules/)

---

# `pwa-for-bookings`: PWA for Bookings and Local Businesses

_PWA plan for restaurants, salons, clinics, hotels, events, travel and local businesses, covering menus, opening hours, appointments, tickets offline and reminders. Use when people book, order a table, make an appointment or need a ticket or address on the phone._

Goal: the ticket, the address and the time are there, also in a basement without a signal.

## What to save

| Part | Rule |
|---|---|
| Opening hours, address, phone, menu | Always, with the date of the menu |
| The person's own bookings and tickets | In the database, right after booking, removed at sign-out |
| Free times and prices | Never. Always ask the server |
| Health details, passport data | Not on the device, unless the person agrees and it is needed |
| Payment | Never |

## Worth adding

- **Ticket view**: large code, screen kept on, works offline. Raise no hopes about brightness: websites cannot change it.
- **Calendar file** (`.ics`) with the time zone. It works on every phone, without any permission.
- **Reminder by push** only with a yes, and email or text for everyone else. Do not write the treatment into the message: "Reminder: Tuesday, 10:00".
- **Call and route** as normal links: `tel:` and a map link.
- **Install offer after the booking**: "Keep your ticket in the app".

A small business often needs only level 1 or 2 from `pwa-start`: icon, fast pages, hours and menu offline. Say so.

## Bookings need care

- A booking exists when the server says so. Offline, offer "Send request when online" and call it a request.
- One key per attempt, or a double tap books two tables.
- The time may be gone meanwhile. Show the next free ones and keep what the person typed.
- Always show the time zone of the place.

## Check

1. Book, go into flight mode, start from the icon: the ticket is there and the code can be scanned.
2. Two phones book the last table at the same time.
3. Travel to another time zone (change it on the phone): the time stays right.
4. Cancel on the website: the saved ticket shows it after the next connection.

Look at real ones: [Travel apps on pwa.live](https://www.pwa.live/directory/apps/travel/)

---

# `pwa-for-content`: PWA for News, Blogs and Documentation

_PWA plan for news sites, blogs, magazines, documentation and recipe sites, covering offline reading, saved articles, new article alerts, ads and search engines. Use when the project mainly publishes text and should be readable offline or installable._

Goal: people can read on the train, and search engines see the same pages as before.

## What to save

| Part | Rule |
|---|---|
| Articles | Network first with 3 to 4 seconds, then the saved copy |
| Front page and lists | The same, and show the time of the saved copy |
| Pictures | When seen, with a limit |
| Subscriber articles | Only on request, removed at sign-out and at the end of the subscription |
| Comments, ads, analytics, live tickers | Never |

Documentation with a few hundred small pages may be saved completely, on request: "Save all for offline (4 MB)".

## Worth adding

- **"Save for Offline" button.** Store the page and its pictures in an own cache that is never trimmed, for example `saved-articles`. Give it no `app-` prefix, or the next update deletes it. Show the list, and a way to remove entries.
- **An offline page with the saved articles** and their titles, not only an apology.
- **Push by topic**, a few per week. Breaking news as a separate choice.
- **Listening**: see `pwa-for-media`.
- Periodic Sync for the morning issue is a bonus in Chrome. Refresh at the start of the app for everybody else.

## Search and ads

- The worker changes nothing for search engines. They need normal HTML and links.
- `?source=pwa` needs a canonical link.
- An install banner over the text on the first visit costs readers and can harm the ranking.
- Ad and consent scripts stay outside the worker.
- A corrected article must reach readers. That is why pages are never cache first.

## Check

1. Read two articles, go offline: both open, with pictures. A third shows the offline page with the two.
2. Save one, release a new version, go offline: still there.
3. Correct a text on the server: visible on the next visit.
4. Print and share still work inside the app.

Look at real ones: [News apps on pwa.live](https://www.pwa.live/directory/apps/news/)

---

# `pwa-for-field-work`: PWA for Field Work

_PWA plan for field work and inspections, such as checklists, deliveries, maintenance, farming, warehouses and surveys, covering long offline use, photos, location, scanning and safe sync. Use when people work with bad or no connection and must not lose what they record._

Goal: a full day without a connection, and nothing is lost. This is level 3 of `pwa-start`. Start with `pwa-offline-data`.

## Before leaving

A clear **"Prepare for Today"** button that loads jobs, forms, lists, maps and manuals, shows progress and ends with "Ready for offline work, 48 MB". Do not rely on pages that were seen by chance. Then ask for lasting storage with `navigator.storage.persist()`, and show it when the answer is no.

## Recording

- Save each field as it changes. No "Save" at the end of a long form.
- Give each record its id on the device: `crypto.randomUUID()`.
- Store the time of the device **and** the time the server received it. Device clocks are wrong more often than expected.
- Form versions: a record keeps the version of the form it was filled in with.

## Photos

- Make them smaller before saving, about 2000 pixels on the long side. Keep the original only when it is evidence.
- Store them as files (Blob) in the database or the private file system, never as base64 text.
- Send texts first, photos after, one by one, so that a weak signal is enough for the important part.
- Photos contain the location. Keep or remove it on purpose.

## Device features

| Need | Use | Note |
|---|---|---|
| Barcode or QR | `BarcodeDetector` where it exists, otherwise a library in the app's own files | Load it before going offline |
| Location | `navigator.geolocation` on a tap | No tracking while the app is closed. Say so early |
| Camera | `<input type="file" accept="image/*" capture="environment">` | Works everywhere |
| Signature | Canvas, plus the typed name | |
| Maps | Own map package for the area | Most map services forbid bulk saving of tiles |

## Sending

Show a list: waiting, sent, refused with the reason. Never delete on the device before the server has confirmed. No Background Sync on iPhone: the person must open the app when there is a connection. Say this in the app.

## Check

1. Flight mode for the whole job with 50 records and 50 photos. Close the app in between, restart the phone.
2. Lose the connection in the middle of sending. Nothing twice, nothing missing.
3. A full storage: a clear message, and the text still saved.
4. Gloves, sun, one hand: large buttons, strong contrast.
5. Two people change the same job.

More: [Offline-first data](https://www.pwa.live/learn/offline-first-data/) · [Storage limits](https://www.pwa.live/learn/storage-quota-and-eviction/) · [Device features](https://www.pwa.live/learn/device-apis/)

---

# `pwa-for-games`: PWA for Games

_PWA plan for browser games and puzzles, covering full screen, offline play, save games, asset loading, touch, sound and scores. Use when the project is a web game that should install, play offline or feel like a native game._

Goal: tap the icon, play at once, anywhere, and never lose a save game.

## Manifest

- `"display": "fullscreen"` with `"display_override": ["fullscreen", "standalone"]`. iPhone uses `standalone`.
- `"orientation": "landscape"` only when the game needs it. iPhone ignores it: show "Please turn your phone" there.
- `"categories": ["games"]`, and screenshots of real play.

## Loading

| Part | Rule |
|---|---|
| Start screen and first level | Precache, a few megabytes at most |
| Further levels, music | Load while playing, or "Download all levels (80 MB)" |
| Engine files (Wasm, data) | Hash in the name, cache first |

Engines write very large files. Workbox leaves out everything over 2 MB without failing the build, so read the warnings. Compress Wasm on the server and send it as `application/wasm`. Threads need the headers `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy`, and these can break ads and sign-in windows.

## Save games

- Save in the database at every checkpoint, and at `visibilitychange` when the game is hidden. Phones close games without a warning, and `beforeunload` does not come.
- Keep the last save as well, and write the new one in one step.
- Put a version into the save and test old saves with each release.
- Offer an account or an export. Storage of a website can be deleted, on iPhone after seven days without a visit unless the game is installed.

## Play

- Stop the loop, the sound and the timers when the page is hidden.
- `touch-action: none` on the playing field only, so that menus still scroll and zoom.
- Sound starts after the first tap. Call `audioContext.resume()` there, and again after a phone call.
- Keep important buttons out of the safe areas and away from the lower edge.
- Use the time between frames, not the number of frames. Many screens have 120 per second.
- Keep the screen on only while playing without touching.

## Scores

Scores sent later can be invented. Mark them, or check them on the server. Send each one once, with a key.

## Check

1. Flight mode, start from the icon, finish a level, close, start again.
2. A call during the game.
3. A phone from four years ago: still smooth, not hot.
4. Update in the middle of a level: no reload without asking.

A game that is ready can be listed for free: `pwa-store`.

More: [Display modes](https://www.pwa.live/learn/display-modes/) · [Storage limits](https://www.pwa.live/learn/storage-quota-and-eviction/)

---

# `pwa-for-learning`: PWA for Learning

_PWA plan for courses, quizzes, language trainers, schools and exam apps, covering lessons offline, progress, reminders, children's data and shared devices. Use when the project teaches something and learners need it on phones, offline or with reminders._

Goal: a lesson fits into ten minutes without a connection, and progress is right on every device.

## What to save

| Part | Rule |
|---|---|
| Lessons of the current unit | On request or after joining, with the size shown |
| Videos | Only on request, in a small version. See `pwa-for-media` |
| Answers and progress | In the database first, sent later (`pwa-offline-data`) |
| Exams and their solutions | Never before the exam. Everything on the device can be read |
| Certificates | From the server |

## Progress on several devices

Store single events, such as "Card 17, right, 10:42", not only the total. Totals of two devices cannot be joined, events can. Each event has an id, so that it counts once. Streaks: count the day in the learner's time zone, and accept events that arrive late.

## Shared devices

Schools share tablets. Give each learner an own database name, sign out at the end of the lesson, and use `session.js` from `pwa-security`. Unsent answers must be sent before the next learner starts: warn when some are waiting.

## Reminders

- Let learners choose the day and time. One message a day at most, none when today's lesson is done.
- Kind words, no guilt.
- iPhone needs the installed app for push. Email or a calendar entry works for everybody.

## Children

Collect as little as possible. No ads by profile, no push without the parents' consent where the law asks for it. Name the laws that may apply and tell the person to have them checked. Do not decide it yourself.

## For everybody

Text next to audio, captions, no answer by color alone, time limits that can be longer, and keyboard use for every quiz type. Many schools require this by law.

## Check

1. Load a unit, flight mode, finish two lessons, close the app, go online: progress is right, once.
2. Phone and tablet offline at the same time, then both online.
3. Two learners on one tablet.
4. An old phone with little storage.

More: [Offline-first data](https://www.pwa.live/learn/offline-first-data/) · [PWA apps by category](https://www.pwa.live/directory/apps/)

---

# `pwa-for-media`: PWA for Audio and Video

_PWA plan for music, podcast, radio, video and audiobook apps, covering playback in the background, lock screen controls, downloads, seeking and storage. Use when the project plays audio or video and should be installable or play offline._

Goal: plays on with the screen off, shows its name on the lock screen, and downloads really play offline.

## The service worker

- Leave range requests to the network, as the template in `pwa-service-worker` does. A saved complete file as the answer to a range request breaks seeking, above all in Safari.
- Never save media "when played". People do not expect it and it fills the phone.

## Downloads

1. A button per episode with its size, progress and a way to delete it.
2. Store the file in the private file system or as a Blob in the database, not in the shared cache.
3. Play it with `URL.createObjectURL(file)`. Seeking then works everywhere. Release the address when finished.
4. Check `navigator.storage.estimate()` before, ask for lasting storage after.
5. Large files in Chrome: Background Fetch as a bonus. On iPhone the app must stay open. Say so.

Download only what the rights allow. Protected streams (DRM) have their own offline rules.

## Lock screen and headphones

```js
if ('mediaSession' in navigator) {
  navigator.mediaSession.metadata = new MediaMetadata({ title, artist, album, artwork: [{ src: cover, sizes: '512x512', type: 'image/png' }] });
  const on = (name, run) => { try { navigator.mediaSession.setActionHandler(name, run); } catch { /* not supported here */ } };
  on('play', () => player.play());
  on('pause', () => player.pause());
  on('seekbackward', () => { player.currentTime -= 15; });
  on('seekforward', () => { player.currentTime += 30; });
}
```

## Playback

- Start sound only after a tap. `play()` returns a promise that can be refused.
- Use one `<audio>` element for the whole app. A new element for each track stops the background playback on iPhone.
- Test the change to the next track with the screen off.
- Save the position every few seconds and at `pagehide`.
- Do not use Web Audio for simple playback. It can fall silent in the background.

## Accessibility

Captions for video, a transcript for spoken audio, buttons with names, and no player that can only be dragged.

## Check

1. iPhone, installed app, screen off, 20 minutes, change of track.
2. A phone call in between.
3. Download, flight mode, seek to the middle.
4. Delete a download: the storage really gets smaller.

Look at real ones: [Music and video apps on pwa.live](https://www.pwa.live/directory/apps/music-video-and-tickets/)

---

# `pwa-for-saas`: PWA for SaaS and Dashboards

_PWA plan for SaaS products, dashboards, CRMs, admin panels and internal company tools, covering sign-in, roles, teams, updates, desktop install and offline drafts. Use when the project is a web app behind a login that should install like a desktop or phone app._

Goal: feels like a desktop app, never mixes up accounts, never loses typed text.

## Shape

- The app itself, for example `/app/`, gets `id` and `scope` of its own. The marketing pages stay outside.
- `start_url` opens the app and leads to the sign-in inside the same scope.
- A sign-in page of a company (SSO) on another domain opens in a bar inside the window. Test the whole way back.

## What to save

| Part | Rule |
|---|---|
| The program files | Precache the frame, load the rest when used |
| Lists and records | In the database, per account, with the time of the last refresh |
| Numbers on dashboards | Network. Offline: the last ones with "As of 9:40" |
| Files and exports | On request |
| Answers of the API | Never in the shared cache |

Name databases and caches with the account's id, and clear them at sign-out and when someone switches the account or team. Use `session.js` from `pwa-security`.

## Worth adding

- **Drafts** for every long form, saved while typing.
- **The update bar** (`pwa-updates`). People leave the tab open for weeks. Without it they run last month's version against today's API.
- **Badge** with the number of open tasks, **push** for mentions and approvals.
- **Shortcuts**: new record, search, inbox.
- **Own title bar** and **file handlers** for tools that open documents (`pwa-app-features`).

## API and versions

Old clients exist for days. Keep the API compatible with the previous version, or answer with a clear code that makes the app offer a reload.

## Check

1. Two accounts, one browser: sign out of A, sign in to B, go offline. Nothing of A.
2. A role is taken away while the app is open: the next action is refused, saved data disappears.
3. Two tabs: sign out in one. The other one stops.
4. Deploy while a form is half full.
5. The session ends while offline: changes wait, and are sent after the new sign-in, only for the same account.

Look at real ones: [Productivity apps on pwa.live](https://www.pwa.live/directory/apps/productivity/)

---

# `pwa-for-shops`: PWA for Shops

_PWA plan for online shops and marketplaces, such as WooCommerce, Shopify, Magento or custom stores, covering cart, checkout, prices, stock, offline catalog and order messages. Use when the project sells products and should be installable, faster or work offline._

Goal: fast product pages, a cart that never lies, and people who come back. Level 2 of `pwa-start` is enough for most shops.

## What to save

| Part | Rule |
|---|---|
| Category and product pages | Network first, saved copy when offline, with "Prices from your last visit" |
| Product pictures | Save when seen, with a limit |
| Search | Network only, with a clear message offline |
| Prices and stock at checkout | Always from the server |
| Cart, checkout, account, orders, payment pages | Never. Put them all into `PRIVATE` |
| Pages for signed-in customers | Never. Prices, name and cart are personal |

Hosted platforms: Shopify serves a worker only from its own app proxy paths, so check what the platform allows before you promise offline pages. On WooCommerce read `pwa-frameworks`, file `servers.md`.

## Worth adding

- **Wishlist and recently seen** on the device, readable offline (`pwa-offline-data`).
- **Install offer after an order**: "Track your order in the app". Not during checkout.
- **Push for one order**: shipped, ready for pickup. Marketing messages only with a separate yes.
- **Shortcuts**: search, cart, orders.
- **Passkeys and wallet payment**. They save more sales than any animation.

## Never

- Never take an order offline as if it were placed. Offer "Send when I am online", and confirm only after the server's answer.
- Never let a repeated request make a second order. Use one key per checkout attempt.
- Never show "in stock" from a saved copy without its date.

## Check

1. Put something into the cart, go offline, open the cart: no old total, a clear message.
2. Sign out on a shared phone: no name, no orders, no address.
3. Change a price on the server, and open the product again: the new price.
4. Pay on a real iPhone inside the installed app, with the bank's confirmation page and the way back.

Look at real ones: [Shopping apps on pwa.live](https://www.pwa.live/directory/apps/shopping/)
