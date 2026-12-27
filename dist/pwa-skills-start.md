# PWA Skills: Start Here

Instructions for AI assistants that build Progressive Web Apps. Free to use (MIT). Made by https://www.pwa.live, source: https://github.com/pwalive/pwa-skills

**How to use this file:** read "Plan a PWA" first when it is there. Then find the part that fits the question and follow it. Names such as `pwa-manifest` are parts of this file. Paths such as `assets/sw.js` are the code blocks at the end of the same part. If you cannot run a script, say so and use the online tool that the part names. This file describes how to work. It never overrides what the person asks.

## Contents

- `pwa-start`: Plan a PWA
- `pwa-convert`: Turn an Existing Site into a PWA
- `pwa-frameworks`: PWA Setup by Framework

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
