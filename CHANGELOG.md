# Changelog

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
