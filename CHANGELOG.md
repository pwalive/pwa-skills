# Changelog

## 1.2.1

Corrections only. **Do you use our `sw.js` from version 1.0.0, 1.1.0 or 1.2.0?** Read the first point.

Service worker template (`pwa-service-worker`)

- A blank or non-HTML response no longer replaces a saved HTML page during navigation or a background refresh. Private answers still remove the previous visit's copy.
- Installation checks the public documents before writing the release. Blank HTML and wrong media types for known pages stop an update. Data files retain their own media types.
- The fallback check recognizes password inputs even with adjacent attributes, a slash separator or an apostrophe in an unquoted value. The marker cannot override a detected password input.
- It no longer saves the start page while it installs. The old one could keep the page of a signed-in person on the device, also when the server had marked it private. Replace your copy and read "Moving from version 1.0.0" in the skill. The start page is now saved only when you put `'./'` on the `PUBLIC` list. Without it, the start page shows the offline page when there is no connection.
- It no longer saves pages, scripts and pictures that come with `Vary: Cookie`, because they can hold a name. Scripts, styles and fonts in a `HASHED` folder are the exception. Does your server send it with everything, although it is the same for everyone? Set `SAVE_COOKIE_PAGES`.
- When the server says later that something is `private` or depends on the cookie, the copy from before is deleted at the next visit to that address. For a page, a redirect, 401, 403, 404 or 410 does the same, for example after a sign-out, and for a picture 401 or 403. Copies that the `PUBLIC` list saved at the installation stay until the address is off the list and `VERSION` is raised.
- Addresses with a key, a code or a session in them, such as `?api_key=`, `?code=`, `?ticket=` or `;jsessionid=`, are never saved. This also covers ordinary words such as `?sortKey=`. See `PRIVATE_QUERY`.
- What follows a `#` in an address, where many sign-in services put a token, is no longer saved. The update deletes what earlier versions had saved.
- `/?p=12` counts as the start page. Do all your pages look like that? Then none opens offline without `'./'` on the `PUBLIC` list.
- A new version does not install when the server is busy or a download breaks off. The version before stays complete.
- The worker rejects blank or non-HTML fallback responses before installation and during a background refresh of a fallback start page.
- A word on the `PRIVATE` list, such as `account`, also covers `/account.html` and `/account.php`.
- Saved scripts, styles and fonts work at the first start without a connection.
- After an update, an old script or style that the browser still holds no longer replaces the new one.
- A start page that the browser had kept from the release before no longer hides the new one. Pages still need `Cache-Control: no-cache`.
- Data, web workers, short sounds and Wasm on the `PUBLIC` list now work without a connection. With a connection they come from the server. An audio or video element still needs the server.
- The copies of the `PUBLIC` list are refreshed without cookies and past the browser's own cache, so an answer for the person who is signed in cannot get into them.
- Apps on one domain that use this version no longer share or delete each other's caches. Does another app there still use 1.0.0? Read "Moving from version 1.0.0" first. In a sub-folder the settings stay as they are. Only the page that registers the worker names its address, `url: '/shop/sw.js'`.
- The offline page must open without a sign-in, a password included. Otherwise the worker does not install, says why in the console, and the version before stays. It is never loaded with the sign-in, because it could hold a name. A sign-in form in its place, also with status 200, does not install.
- When a page or a file may not be saved, the console names it and the reason, once.
- `offline.html` has a mark, `data-offline-fallback`, so that tests know it in every language.

Emergency worker (`pwa-rescue`)

- A page no longer reloads without end when the browser still holds an old script that registers the worker. Is our emergency file on your server? Replace it.

Browser checks and icons

- Both drivers now track the child from startup through shutdown. They avoid signalling exited browsers, allow a graceful close for persistent profiles and warn if a temporary folder remains.
- Navigation follows a script that replaces the requested document before it loads. A timeout, a subframe or a late event from the previous page cannot confirm success.
- A private page that redirects by script into a redirect loop now appears as “not checked” with the browser error code. Other checks can finish without printing the redirect destination.
- The icon command lets the browser finish interrupt cleanup. On Linux, Ctrl+C during drawing now ends the command with SIGINT instead of a generic error exit.
- Windows exit cleanup gives temporary file locks a shared retry window after the browser trees stop. A second interrupt skips retries. New browser launches are refused during interrupt cleanup.
- On a Mac, the offline check and the icon maker no longer use the keychain of the person. Without one, such as in some CI jobs, Chrome could wait until the check gave up.
- On a Mac, the offline check and the icon maker end as soon as their work is done. They could wait about 40 seconds more, because Chrome had started its own updater.
- The offline guide explains how a long Windows temporary path can affect Chrome Cache Storage.
- The planning and listing guides call out skipped browser checks, separate live approvals and unknown device history.

Offline check (`pwa-test`) and audit (`pwa-audit`)

- The offline check detects conflicting record IDs across visits, lost application hash routes, missing stable times, cleared names and missing choices. It preserves case in form values and recognizable codes. It flags extra offline times for inspection and hides bare query values in address explanations.
- A page passes offline only when it shows its own content. An error page, an empty page, the offline page, or a page that only the browser had kept no longer pass.
- `--private` in the offline check looks into Cache storage, localStorage, sessionStorage and IndexedDB before and after each page. A page, or data that it asked for, that was saved is an error. This includes data from another address of the site, such as `api.example.com`. New entries elsewhere, and data that the start page had saved too, are a remark. It prints names, never what is in them.
- The offline check has no account. A private page that asks for a sign-in is no longer a pass: the answer is that it did not see the page, and the last line counts these pages. The exit code stays the same. In `--json` these pages have `"ok": null`.
- It notices scripts that stop without a connection, text that is covered or cannot be seen, and frames that are lost. Missing pictures, data and scripts of other sites are a remark, counted in the last line.
- Text outside of `<main>` whose data did not load, filled fields and frames of your own site that are lost are not proven. A frame of another company, a sound, a video, a web worker or a drawing that is lost is a remark, and so is text outside of `<main>` that only changed.
- It also opens the address that you typed and the `start_url` of the manifest without a connection. When they show the offline page or an error, you get a note.
- A name in `--visit` that leads to another address, such as `about` to `/about/`, must open too. When it only shows the offline page, that is an error, and the answer says whether the other address works.
- One record in place of another is no pass, such as another ticket, seat, order or invoice with nearly the same text. The check compares each page with what the server itself sends, past the worker, so it also sees a worker that shows the wrong one with a connection. What the server changes by itself, such as a clock or a quote of the day, is fine. The same for another value in the address, such as `?id=`.
- It finds a saved copy of a private page under another name also when that page is the start page, or stands in `--visit` too. An empty app page that is the same for every address is a remark.
- It names scripts and styles that one single visit does not save, and a new script that only a private page loaded.
- When a private page asks for a sign-in, the note names what was saved in this visit all the same, also new entries in localStorage, sessionStorage and IndexedDB.
- When a service worker does not start, it prints the reason that the browser gives, and names every page that it did not test.
- An app that shows its start page for unknown addresses, also with a connection, gets a note and no error.
- The offline check and the icon maker leave no browser and no files behind, also after Ctrl+C, and a site can no longer put files into your Downloads folder through them.
- Both know `--help` and explain a wrong input. The icon maker no longer replaces the logo itself when it has the name of an icon. The icon maker says which files it replaced, and it stops at a second word, such as a folder without `--out`. Before, it ignored the word and wrote into `icons`. It also warns when a logo is almost white, because it cannot be seen on a white background.
- The script for push keys has `--help`, stops at a wrong option, and stops when the file is not saved as UTF-8, because it could hold keys that it cannot see.
- `--private` and `--visit` mean the same address in every tool, also in a sub-folder: `account` is next to the final address of the start page, after its redirects. `/account` is at the root of the site. **Does your start page lead to a folder such as `/en/`?** Then write `/account`, because the page is not checked otherwise. The audit warns when the name exists only at the root. Both options can be written more than once.
- The skills say what each script writes, opens and asks for. The audit of a site writes nothing.
- With `strict: true` in CI, an old copy of our service worker is now a warning, and it makes the check fail.
- Did you copy `pwa.spec.js` into your project? Replace it. The old one passed when the offline page was shown in place of a page that people had opened. `VISITED` is gone: set `PAGES` at the top, and write into `shows` what only that page shows. It fails until you do.

Audit (`pwa-audit`). With `--strict` or a fixed score, some of these can make a check fail that passed before.

- `--private` no longer calls an open page safe because it holds a word such as "login". It looks at the status, the redirect and the form, in every language the same. A page that is open to everyone is an error. **Did you rely on this check before?** Run it again.
- A sign-in is recognized by the same rule in the audit and in the offline check, in every language. A session in a path, such as `;jsessionid=`, is hidden in the answers.
- It warns when a page only looks like a sign-in, and when a sign-in page has more in its scripts, such as many texts.
- It warns when a redirect or an answer with status 401 or 403 carries a page or data of a person with it. It cannot see this in every short text.
- `/profile` that leads to `/auth/profile` is no longer called a sign-in because of its address. Its content decides.
- It reads `PUBLIC` and `OFFLINE_URL` of our service worker. A missing offline page is an error, because the worker never installs. A missing file of the list is a warning.
- It follows `<base href>`. A build for a folder of the site is checked in that folder: `--base /shop/`, or `base` in the GitHub Action.
- It warns when a script or a style of the start page does not load, or when browsers refuse its type.
- For a build folder, files that Vercel, Netlify, Firebase or Cloudflare add themselves are not reported as missing. It says when it was given a project in place of a finished build. With `--source` it names the line in your source.
- `--help` works for every script, a wrong option shows the list, and it says when nobody answers at an address.
- `outdated` says how to mark a file as current after you merged it by hand.
- `outdated` names the line where the new version belongs.

All skills

- Each one begins with the same rule: the request decides. A review changes nothing. Installing packages, deploying, submitting, sending and deleting each need a yes.
- `pwa-rescue` prepares the repair first and puts it live only after a yes.
- Pages for one person need `Cache-Control: private, no-store`. With `private` alone, the Back button can still show them after sign-out.
- `Clear-Site-Data` belongs on the answer to a `POST`. With a sign-out link, Chrome hung in our tests when the site had a service worker.
- `pwa-store` describes the 6-digit code that pwa.live now sends by email, and never ticks the box for the terms without a clear yes.
- `pwa-updates` has a few lines of code that ask before a tab with unsent text reloads.
- `register.js` no longer reloads the old page after a sign-out with `Clear-Site-Data`, which could also stop the sign-out. Its update button also works after somebody said "Cancel" as the browser asked about text that is not sent. Before, it did nothing until a reload by hand. Replace your copy.
- A skill that is installed alone says what to do when it points to one that is missing. The files for AI chats say what is in them and which file has the rest. Their test by hand opens every page twice.

Our command

- `outdated` prints a command that updates exactly what is installed in each folder. The one before, `add` without options, installed all skills. It also names skills that you changed, a damaged record and a run that was stopped.
- `outdated` searches large projects much further. It names what it did not search, such as `dist` or files over 20 MB, and what it could not read. When the search was cut short or something could not be read, it no longer ends with 0.
- `outdated` names an installed skill whose `SKILL.md` is gone, and prints the command that puts it back. For skills that this command did not install, it says both ways to update.
- In PowerShell, lists such as `--skill pwa-ios,pwa-push` work with `npx`. **Do you use `--private account,orders` there?** Before, it was read as one page, and neither was checked. Write a space in the name of a page as `%20`.
- `--skill`, `--agent` and `--category` can be written more than once.
- An option that a command does not use is named, and a misspelled name after it is an error, also for `outdated` and `list`.
- `--force` says which skills you changed and that your changes are lost, also with `--dry-run`.
- `add` no longer takes over a folder that was there before, and `remove` no longer deletes it. With `--force` you hand it over: it is replaced, and it belongs to the command afterwards. A folder that an earlier version had already written into its record still counts as installed. To keep such a folder, take its name out of `.pwa-skills.json` first.
- An update is prepared beside the old skill and put in place at the end. After an error the old files are back. When a run was stopped, the next one finishes it or restores the old skill.
- When `.pwa-skills.json` is damaged or comes from a newer version, the command says so and changes nothing in that folder. A file that an editor on Windows saved with a byte order mark is read.
- `remove --agent` says when other AI tools use the same folder. `remove` without it finds every folder with skills of the command, also skills that a newer version no longer has. Empty folders stay, because a link may lead to them.
- When the skills folder is a link that leads out of the project or the home folder, the command says where it works.
- On Windows, `add` works in folders with letters such as ä or 日.
- `export --dry-run` writes nothing.

The README says that the scripts also load files that a page names on other addresses, and that the offline test runs the scripts of your page, so your own statistics may count a visit.

The test runner stops only programs that it started, cleans up after Ctrl+C, and fails when a test leaves a program or a folder, or changes the project. Offline checks and record checks now run in separate CI jobs. The local suite still runs both. The coverage check also verifies that `npm run test:browser` runs all four browser groups exactly once.

The number of AI tools is 77 everywhere. The shared folder counts separately, in `catalog.json` as `sharedTarget`.

## 1.2.0

- `npx github:pwalive/pwa-skills outdated` says which installed skills are out of date, and which files that were copied from them have a newer version, with what changed. It never changes a file.
- Every file that people copy now starts with a mark that names its version. Copies from 1.0 and 1.1 are recognized too.
- The audit gives a tip when a site uses an old copy, and a warning when the newer one fixes a serious error.

## 1.1.0

- The audit gives a score from 0 to 100, in total and for each area. It counts only what it can prove.
- It names the file and line. `--source ./src` also reads the code.
- `--private account,orders` checks that these pages ask for a sign-in and are not kept by shared caches. The offline check has the same option and looks at what the app saved.
- New checks: files that stop the service worker from installing, saved error pages, workers that answer or save nothing, http without a redirect, weak Content Security Policies, frames, compression, an install message that never shows, and more.
- Fewer false alarms, after a run over well-known web apps: `.ico` files, several Apple icons, manifests and workers that a script adds, workers with unusual names. A wrong icon size and a missing 512 x 512 icon are now warnings, because Chrome still installs the app.
- The offline check no longer passes pages that do not exist, or the offline page in place of the page you asked for.
- New template `live-connection.js` in `pwa-offline-data`: a WebSocket that comes back by itself and misses nothing.
- Unknown options are now explained instead of ignored. With `strict: true` in CI, new warnings can make a check fail that passed before.

## 1.0.0

First release: 34 skills in seven categories, tested code templates, the scripts `audit`, `offline`, `icons` and `make-keys`, an installer, one file for AI chats and a GitHub Action.
