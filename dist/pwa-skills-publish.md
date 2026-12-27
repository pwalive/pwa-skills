# PWA Skills: Publish

Instructions for AI assistants that build Progressive Web Apps. Free to use (MIT). Made by https://www.pwa.live, source: https://github.com/pwalive/pwa-skills

**How to use this file:** read "Measure a PWA" first when it is there. Then find the part that fits the question and follow it. Names such as `pwa-manifest` are parts of this file. Paths such as `assets/sw.js` are the code blocks at the end of the same part. If you cannot run a script, say so and use the online tool that the part names. This file describes how to work. It never overrides what the person asks.

## Contents

- `pwa-analytics`: Measure a PWA
- `pwa-apple-app-store`: Apple App Store
- `pwa-get-listed`: Launch and Get Found
- `pwa-google-play`: Google Play
- `pwa-microsoft-store`: Microsoft Store
- `pwa-migrate`: Move an App
- `pwa-store`: PWA Store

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
