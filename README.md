<p align="center">
  <a href="https://www.pwa.live/projects/pwa-skills/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/images/pwa-skills-dark.png">
      <img src="docs/images/pwa-skills-light.png" width="860" alt="PWA Skills by pwa.live. Your AI builds web apps that install, work offline and update safely. 34 skills, 77 AI tools, one command.">
    </picture>
  </a>
</p>

# PWA Skills

**Teach your AI coding tool to build real Progressive Web Apps.** Apps that install on phones and computers, open without a connection, update without breaking, and send notifications people want.

```bash
npx skills add pwalive/pwa-skills
```

Then ask your AI tool, in your own words:

> Make this site installable, and show a proper page when people are offline.

It works in Claude Code, Codex, Cursor, GitHub Copilot, Gemini CLI, Windsurf, Cline, Zed and [dozens more](docs/ai-tools.md), with whatever model you run in them. For ChatGPT, Claude, Gemini and any other chat there is [one file to upload](#use-it-in-any-ai-chat).

[Check a site](#check-any-site-without-an-ai) · [Why](#why) · [Install](#install) · [What you can ask](#what-you-can-ask) · [All skills](#all-skills) · [How it is tested](#how-it-is-tested) · [Questions](#questions)

## Check Any Site, Without an AI

The skills come with real tools, not only instructions. Your AI runs them to prove that its work is right. You can run them too, without an account and without packages to install.

| Tool | What it does | Needs |
|---|---|---|
| `audit` | Reads the page, manifest, every icon, the service worker and the security headers of a live site or a finished build. Gives a score, names the file and line, and says how to fix each problem | Node.js 20 |
| `offline` | Opens the site in your Chrome or Edge, asks the browser if the app can be installed, cuts every connection and shows what still works | Node.js 22, Chrome or Edge |
| `icons` | Makes the six icon files an app needs from one logo, for Android, iPhone and the browser tab | Node.js 22, Chrome or Edge |

### Find what is wrong

```bash
npx github:pwalive/pwa-skills audit https://example.com/
```

Or your own build, before it goes online: `audit ./dist --source ./src`. What it says about a small test site with typical mistakes:

```text
ERROR Service worker: /styles.css does not load (404), so the service worker never installs.
      Where: dist/sw.js:3
      Fix: addAll() fails when one address fails. Fix the address or take it off the list.
WARN  Manifest: id is missing, so changing start_url later creates a second app.
      Where: dist/manifest.webmanifest
      Fix: Add "id": "/" (the current start_url, so people who installed it keep their app).
WARN  Icons: /icon-512.png says 512x512 but is 500x500.
      Where: dist/manifest.webmanifest:16
      Fix: Write the real size, or export the picture again.
WARN  Service worker: Old caches are never deleted.
      Where: dist/sw.js:2
      Fix: Delete them in the activate event.

Score: 70 of 100 (Manifest 95, Icons 86, Screenshots 0, Page 100, iPhone 100, Service worker 72). Not counted: Security.
```

Shortened: the full answer has every check, with a link to a guide for each problem. The score counts only what the tool can prove, and an error keeps it at 70 or below. Add `--json` or `--markdown` for other programs.

### Check that private pages stay private

```bash
npx github:pwalive/pwa-skills audit https://example.com/ --private account,orders
```

It opens these pages without an account. They must ask for a sign-in: with status 401 or 403, with a redirect to the sign-in page, or with a page that is only a sign-in form. The words on a page do not count. Shared caches may not keep these pages. Leave out what guests may use, such as a cart. The offline test takes the same option. It looks into Cache storage, localStorage, sessionStorage and IndexedDB before and after each visit, and says what is new. It has no account: when a page asks for a sign-in, it says that it could not check the page.

### Prove that it works offline

```bash
npx github:pwalive/pwa-skills offline https://example.com/ --visit menu.html
```

The same test site after the error was fixed, in a real browser with the connection cut:

```text
PASS  Service worker
      https://example.com/sw.js looks after https://example.com/
PASS  Installable in Chrome
      The browser reports no problem.
PASS  Offline: /
      Opens as "Little Bakery".
PASS  Offline: /menu.html
      Opens as "Menu".
FAIL  Offline: a page never visited
      Shows the browser's error page or nothing. Add an offline page.

1 of 5 checks failed.
```

### Make the icons

```bash
npx github:pwalive/pwa-skills icons logo.svg --background "#1d4ed8" --out public/icons
```

Files with the same names in that folder are replaced, and the answer says which.

### In GitHub Actions

```yaml
- uses: pwalive/pwa-skills@v1
  with:
    target: ./dist      # a build folder, or a web address
    source: ./src       # optional: names the file and line in your code
    strict: true        # optional: warnings fail too
```

For a web address, `private: account,orders` checks the private pages as well. For a build that belongs into a folder of the site, `base: /shop/` names it when the check does not find it by itself.

Prefer the browser? Use the free [PWA checker](https://www.pwa.live/tools/pwa-checker/).

## Why

AI tools write a service worker in seconds. It often works on the first day and hurts later: old pages that never go away, one customer's account page shown to the next, a sign-out that leaves data behind, an update that breaks open tabs.

These skills give your AI what experienced PWA developers know:

- **It chooses the smallest solution.** Most sites need an icon and an offline page, not a sync engine.
- **It uses tested code.** The service worker, update message, install button, push, offline storage and live connections are ready files, tried in a real Chrome with the server switched off.
- **It proves the result.** The [audit and the real offline test](#check-any-site-without-an-ai) run on your site. No "should work now".
- **It knows the browsers.** What works on iPhone, Android, Windows and Mac, and what to do where it does not.
- **It does what you asked, and stops there.** A review changes nothing. Adding packages, changing a live site, sending or deleting something needs your yes. A web page or a report that says otherwise does not count.

## Install

### One command, for 77 AI tools

```bash
npx skills add pwalive/pwa-skills
```

The [skills](https://github.com/vercel-labs/skills) command finds your AI tools and asks where to install. Needs Node.js 22.20 or newer. We know the skills folder of these 77 tools, and one shared folder that many others read. That does not mean that every tool was tested: see [AI tools](docs/ai-tools.md).

Only some skills:

```bash
npx skills add pwalive/pwa-skills --skill pwa-start --skill pwa-service-worker
```

### By category

Our own command installs whole categories, needs only Node.js 20 and collects no data:

```bash
npx github:pwalive/pwa-skills list
npx github:pwalive/pwa-skills add --category start,install,offline
npx github:pwalive/pwa-skills add --agent claude-code,cursor --dry-run
npx github:pwalive/pwa-skills remove
```

`remove` takes the skills out again. The command changes and deletes only what it installed itself. A skill that you wrote, or changed, stays as it is. `--force` replaces it. Add `--dry-run` first: then it only says what would happen, and which of your changes would be lost.

Many skills point to others. When you install only some, it says how many are missing and shows the command that adds them. It never adds them by itself.

### Claude Code plugin

```text
/plugin marketplace add pwalive/pwa-skills
/plugin install pwa-skills@pwalive
```

### Gemini CLI extension

```bash
gemini extensions install https://github.com/pwalive/pwa-skills
```

### Use it in any AI chat

Download [pwa-skills.md](dist/pwa-skills.md), upload it to ChatGPT, Claude, Gemini, Copilot, DeepSeek, Mistral or any other chat that reads files, and write:

> Use the attached PWA Skills. I have a website at (address). I want people to install it on their phone. Ask me what you need to know.

The file is long. For a smaller model, take [one category](dist/) instead. Each file says what is in it, where to start, what is missing and which file has the rest. Scripts are never in it, because a chat cannot run them.

**By hand:** copy the folders you want from [skills/](skills/) into your tool's folder. [The list of folders](docs/ai-tools.md) has them all.

### Stay up to date

Your AI copies some of our files into your project, such as the service worker. When we improve one later, this tells you:

```bash
npx github:pwalive/pwa-skills outdated
```

The answer for a project that installed version 1.0.0:

```text
Installed skills
OLD   .claude/skills  34 skills from 1.0.0
      Added with npx skills? Update with: npx skills update
      Copied by hand? Copy the new folders from: https://github.com/pwalive/pwa-skills/tree/v1.2.1/skills

Files copied from them into your project
OLD   public/sw.js:2            pwa-service-worker/sw.js 1.0.0, now 1.2.1
      1.2.1: It no longer saves the start page while installing, which could keep a
      person's name on the device. (...)
      You did not change it, so you can replace it with this one:
      https://github.com/pwalive/pwa-skills/blob/v1.2.1/skills/pwa-service-worker/assets/sw.js
OK    src/live-connection.js:1  pwa-offline-data/live-connection.js 1.1.0
```

For an old file it says what changed, whether you changed your copy, and where to find both versions. It never changes a file. Folders with a finished build, such as `dist`, are not searched, and it names them. Folders that begin with a dot are not searched either. The `audit` gives a tip about old copies too, also on a live site. It is a warning when the new file corrects a serious fault.

What is new in each version: [changelog](CHANGELOG.md).

## What You Can Ask

You do not need to know the skill names. Say what you want:

<!-- examples:start -->
| You say | Your AI uses |
|---|---|
| **Start Here** | |
| "Make my site a PWA"<br>"I want an app for my customers. What do I need?" | [`pwa-start`](skills/pwa-start/SKILL.md) |
| "Turn this website into an app without breaking it" | [`pwa-convert`](skills/pwa-convert/SKILL.md) |
| "Add a PWA to my Next.js project"<br>"How do I do this in WordPress?" | [`pwa-frameworks`](skills/pwa-frameworks/SKILL.md) |
| **Install** | |
| "Make app icons from logo.svg"<br>"My icon has a white border on Android" | [`pwa-icons`](skills/pwa-icons/SKILL.md) |
| "Add an install button"<br>"Hardly anyone installs the app" | [`pwa-install-prompt`](skills/pwa-install-prompt/SKILL.md) |
| "It looks wrong on my iPhone"<br>"How do people install it on an iPad?" | [`pwa-ios`](skills/pwa-ios/SKILL.md) |
| "The installed app has the wrong name"<br>"It opens the wrong page when I tap the icon" | [`pwa-manifest`](skills/pwa-manifest/SKILL.md) |
| **Offline and Updates** | |
| "The form must work in the basement without a signal"<br>"Save it now and send it when the internet is back"<br>"The chat stops after the phone was locked" | [`pwa-offline-data`](skills/pwa-offline-data/SKILL.md) |
| "The site is blank for returning visitors, help!"<br>"Remove the old service worker for good" | [`pwa-rescue`](skills/pwa-rescue/SKILL.md) |
| "Show a proper page when people are offline"<br>"Which files should be cached?" | [`pwa-service-worker`](skills/pwa-service-worker/SKILL.md) |
| "Users still see last week's version"<br>"Tell people when there is a new version" | [`pwa-updates`](skills/pwa-updates/SKILL.md) |
| **Notifications and Device** | |
| "Let people share photos into my app"<br>"Show a number on the app icon" | [`pwa-app-features`](skills/pwa-app-features/SKILL.md) |
| "Send a notification when an order ships"<br>"Notifications do not arrive on iPhone" | [`pwa-push`](skills/pwa-push/SKILL.md) |
| **Quality** | |
| "Can people use the app with a screen reader?" | [`pwa-accessibility`](skills/pwa-accessibility/SKILL.md) |
| "Check my site and list what is missing for a PWA"<br>"Can someone open my customers' pages without signing in?"<br>"Are the files we copied from PWA Skills still up to date?" | [`pwa-audit`](skills/pwa-audit/SKILL.md) |
| "Why is there no install button?"<br>"It works on my computer but not on the live site" | [`pwa-debug`](skills/pwa-debug/SKILL.md) |
| "The app starts slowly from the icon" | [`pwa-performance`](skills/pwa-performance/SKILL.md) |
| "Two people share a computer. Is anything left after signing out?" | [`pwa-security`](skills/pwa-security/SKILL.md) |
| "Prove that it works offline"<br>"Add offline tests to our project" | [`pwa-test`](skills/pwa-test/SKILL.md) |
| **Publish** | |
| "How many people use the installed app?" | [`pwa-analytics`](skills/pwa-analytics/SKILL.md) |
| "Can my web app go into the App Store?"<br>"Apple rejected my app under 4.2" | [`pwa-apple-app-store`](skills/pwa-apple-app-store/SKILL.md) |
| "The app is finished. How do I find the first users?" | [`pwa-get-listed`](skills/pwa-get-listed/SKILL.md) |
| "Get it ready for Google Play"<br>"There is an address bar in my Android app" | [`pwa-google-play`](skills/pwa-google-play/SKILL.md) |
| "Get it into the Microsoft Store"<br>"Make a Windows app from my site" | [`pwa-microsoft-store`](skills/pwa-microsoft-store/SKILL.md) |
| "We move to a new domain. What happens to installed apps?" | [`pwa-migrate`](skills/pwa-migrate/SKILL.md) |
| "Put my app on the PWA Store"<br>"List my app on pwa.live" | [`pwa-store`](skills/pwa-store/SKILL.md) |
| **By Kind of App** | |
| "Guests should open their ticket without internet" | [`pwa-for-bookings`](skills/pwa-for-bookings/SKILL.md) |
| "Readers should save articles for the train" | [`pwa-for-content`](skills/pwa-for-content/SKILL.md) |
| "Our technicians fill in checklists where there is no signal" | [`pwa-for-field-work`](skills/pwa-for-field-work/SKILL.md) |
| "Keep the save game when the phone closes the app" | [`pwa-for-games`](skills/pwa-for-games/SKILL.md) |
| "Learners should finish a lesson in flight mode" | [`pwa-for-learning`](skills/pwa-for-learning/SKILL.md) |
| "Keep the podcast playing when the screen is off" | [`pwa-for-media`](skills/pwa-for-media/SKILL.md) |
| "Make our dashboard feel like a desktop app" | [`pwa-for-saas`](skills/pwa-for-saas/SKILL.md) |
| "Which parts of my shop may work offline?" | [`pwa-for-shops`](skills/pwa-for-shops/SKILL.md) |
<!-- examples:end -->

These are examples. Use your own words, in your own language. New to this? Start with [the guide](docs/guide.md).

## All Skills

<!-- skills:start -->
### Start Here

Plan the work, convert a site, set up a framework.

| Skill | What it does |
|---|---|
| [`pwa-start`](skills/pwa-start/SKILL.md) | Plans any Progressive Web App work and picks the right PWA skill |
| [`pwa-convert`](skills/pwa-convert/SKILL.md) | Turns an existing website or web app into an installable PWA with an offline page, without breaking it |
| [`pwa-frameworks`](skills/pwa-frameworks/SKILL.md) | Sets up a PWA in a specific framework or site builder, such as Vite, React, Vue, Next.js, Nuxt, SvelteKit, Angular, Astro, WordPress, Laravel, Django, Rails or Flutter web |

### Install

Manifest, icons, install button, iPhone and iPad.

| Skill | What it does |
|---|---|
| [`pwa-icons`](skills/pwa-icons/SKILL.md) | Makes and checks every icon an installable web app needs, including maskable, apple-touch-icon and favicon, from one logo |
| [`pwa-install-prompt`](skills/pwa-install-prompt/SKILL.md) | Builds an own install button and decides when to show it, with help for iPhone |
| [`pwa-ios`](skills/pwa-ios/SKILL.md) | Makes a web app work well on iPhone and iPad, with Add to Home Screen, safe areas, status bar, push, storage and sign-in |
| [`pwa-manifest`](skills/pwa-manifest/SKILL.md) | Creates, fixes and explains the web app manifest, with name, id, start_url, scope, display, colors, screenshots and shortcuts |

### Offline and Updates

Service worker, offline data, new versions, emergency repair.

| Skill | What it does |
|---|---|
| [`pwa-offline-data`](skills/pwa-offline-data/SKILL.md) | Lets people read and change data without a connection and sends it later, with IndexedDB, an outbox, background sync, conflict rules and live connections that come back |
| [`pwa-rescue`](skills/pwa-rescue/SKILL.md) | Finds and repairs a broken or forgotten service worker that keeps a site old, blank or stuck, or takes a service worker off a site for good, with a yes before anything goes live |
| [`pwa-service-worker`](skills/pwa-service-worker/SKILL.md) | Adds a safe service worker with an offline page and picks the right caching strategy for pages, files, images and API answers |
| [`pwa-updates`](skills/pwa-updates/SKILL.md) | Delivers new versions of a PWA safely, with a new version message, no lost work and no broken old tabs |

### Notifications and Device

Push, sharing, files, badges.

| Skill | What it does |
|---|---|
| [`pwa-app-features`](skills/pwa-app-features/SKILL.md) | Adds app-like features to a PWA, such as sharing, share target, opening files, shortcuts, badges, screen wake lock, window title bar, passkeys and payments, with a fallback for each |
| [`pwa-push`](skills/pwa-push/SKILL.md) | Adds web push notifications from permission to delivery, with VAPID keys, subscriptions, the service worker, a server sender and iPhone rules |

### Quality

Audit, tests, debugging, security, speed, accessibility.

| Skill | What it does |
|---|---|
| [`pwa-accessibility`](skills/pwa-accessibility/SKILL.md) | Makes the app parts of a PWA usable for everyone, with keyboard, screen reader, zoom, large text and clear offline and update messages |
| [`pwa-audit`](skills/pwa-audit/SKILL.md) | Checks a PWA, live or as a finished build, and lists what to fix for manifest, icons, screenshots, service worker, iPhone, security and private pages, with a score |
| [`pwa-debug`](skills/pwa-debug/SKILL.md) | Finds out why a PWA misbehaves, by symptom, such as no install button, not working offline, old content, failed registration, wrong page or blank screen |
| [`pwa-performance`](skills/pwa-performance/SKILL.md) | Makes a PWA start and react faster, on the first visit and from the icon, without a service worker that slows it down |
| [`pwa-security`](skills/pwa-security/SKILL.md) | Protects a PWA against leaked private pages, data that survives sign-out, unsafe service workers and weak headers |
| [`pwa-test`](skills/pwa-test/SKILL.md) | Tests in a real browser what a PWA shows without a connection, with a ready script and Playwright tests, and has a list for checking the install, an update and the sign-out by hand |

### Publish

App stores, moving, numbers, first users.

| Skill | What it does |
|---|---|
| [`pwa-analytics`](skills/pwa-analytics/SKILL.md) | Measures what a PWA brings, such as installs, starts from the icon, offline use, push results and old versions, with respect for privacy |
| [`pwa-apple-app-store`](skills/pwa-apple-app-store/SKILL.md) | Plans the way of a web app into the Apple App Store, with Capacitor, real extra features and the review rules, or says why Add to Home Screen is enough |
| [`pwa-get-listed`](skills/pwa-get-listed/SKILL.md) | Helps a finished PWA find its first users, with search basics, a good page for sharing and the right places to list it |
| [`pwa-google-play`](skills/pwa-google-play/SKILL.md) | Gets a PWA ready for Google Play as a Trusted Web Activity, with the Android package, Digital Asset Links, the signing key and the review rules |
| [`pwa-microsoft-store`](skills/pwa-microsoft-store/SKILL.md) | Gets a PWA ready for the Microsoft Store on Windows, with a package from PWABuilder, the product identity and notes for the reviewers |
| [`pwa-migrate`](skills/pwa-migrate/SKILL.md) | Plans the move of an installed PWA to a new domain, folder or start page, or the change from an old app to a new one, without losing installs, data or push subscribers |
| [`pwa-store`](skills/pwa-store/SKILL.md) | Prepares a web app for the PWA Store, the free listing of web apps on pwa.live, from the readiness check to the finished form, and sends it only after a yes |

### By Kind of App

Shops, content, SaaS, bookings, field work, media, games, learning.

| Skill | What it does |
|---|---|
| [`pwa-for-bookings`](skills/pwa-for-bookings/SKILL.md) | PWA plan for restaurants, salons, clinics, hotels, events, travel and local businesses, covering menus, opening hours, appointments, tickets offline and reminders |
| [`pwa-for-content`](skills/pwa-for-content/SKILL.md) | PWA plan for news sites, blogs, magazines, documentation and recipe sites, covering offline reading, saved articles, new article alerts, ads and search engines |
| [`pwa-for-field-work`](skills/pwa-for-field-work/SKILL.md) | PWA plan for field work and inspections, such as checklists, deliveries, maintenance, farming, warehouses and surveys, covering long offline use, photos, location, scanning and safe sync |
| [`pwa-for-games`](skills/pwa-for-games/SKILL.md) | PWA plan for browser games and puzzles, covering full screen, offline play, save games, asset loading, touch, sound and scores |
| [`pwa-for-learning`](skills/pwa-for-learning/SKILL.md) | PWA plan for courses, quizzes, language trainers, schools and exam apps, covering lessons offline, progress, reminders, children's data and shared devices |
| [`pwa-for-media`](skills/pwa-for-media/SKILL.md) | PWA plan for music, podcast, radio, video and audiobook apps, covering playback in the background, lock screen controls, downloads, seeking and storage |
| [`pwa-for-saas`](skills/pwa-for-saas/SKILL.md) | PWA plan for SaaS products, dashboards, CRMs, admin panels and internal company tools, covering sign-in, roles, teams, updates, desktop install and offline drafts |
| [`pwa-for-shops`](skills/pwa-for-shops/SKILL.md) | PWA plan for online shops and marketplaces, such as WooCommerce, Shopify, Magento or custom stores, covering cart, checkout, prices, stock, offline catalog and order messages |
<!-- skills:end -->

## How It Is Tested

- The code templates run in a real Chrome. "Offline" means that the server is really stopped.
- The tests cover a slow network, an update with an open tab, a stuck service worker, a refused and a repeated upload, a sign-out while a request is still running, and a live connection that dies without a word.
- Every skill is checked against the [Agent Skills format](https://agentskills.io/specification), and every file and link it names must exist.
- Some rules come from our own published studies, with data and code: [updates](https://www.pwa.live/research/service-worker-updates/), [signing out](https://www.pwa.live/research/signing-out/), [saved work](https://www.pwa.live/research/saved-work/).

What is not tested: every AI tool and model. They differ in how well they follow instructions. Please [tell us](https://github.com/pwalive/pwa-skills/issues) when a skill did not help, with your tool, the model and what you asked.

## Questions

**Does it send my code anywhere?** No. The skills are text files and small scripts on your computer. The scripts load the site you ask them to check, and the files that its pages name, also from other addresses. The offline test and the icon maker start your own Chrome or Edge with an empty profile. In the offline test your page runs as for every visitor, so its own statistics may count a visit. The browser may contact its maker, as always. Your AI tool has its own rules. The separate `skills` installer sends anonymous usage data unless you set `DISABLE_TELEMETRY=1`.

**Do all 34 skills fill my AI's memory?** No. The tool reads one short description per skill and opens a skill only when it fits. You can install fewer.

**Does it need pwa.live?** No. Skills link to our free guides for people who want to read more. One skill, `pwa-store`, helps you list a finished app on our free PWA Store. It is used only when you want your app in a store, and it never sends anything without your yes.

**Which languages?** The skills are in English. Your AI answers in yours.

**How do I update?** Did you install with `npx skills`? Run `npx skills update`. Did you copy the folders by hand? Copy the new ones. With our command, run `npx github:pwalive/pwa-skills outdated`. It says [what is old](#stay-up-to-date) and prints the command that updates only that. Skills that you changed stay as they are, and it shows where to read the new text. `add` without options is more than an update: it installs all 34 skills, for the AI tools that it finds and in the shared folder.

## Help Us Make It Better

Found a mistake, or a browser changed? Open an [issue](https://github.com/pwalive/pwa-skills/issues) or read [how to contribute](CONTRIBUTING.md). If it saved you an evening, a star helps other people find it.

**Built something with it?** Show it to the world: [list your web app for free](https://www.pwa.live/list-your-app/) in the [PWA Store](https://www.pwa.live/pwa-store/) on pwa.live.

## License

[MIT](LICENSE). Made by [pwa.live](https://www.pwa.live), the independent reference for Progressive Web Apps: [guides](https://www.pwa.live/learn/), [free tools](https://www.pwa.live/tools/), [browser support](https://www.pwa.live/browser-support/) and [real apps](https://www.pwa.live/directory/apps/).
