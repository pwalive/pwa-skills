---
name: pwa-audit
description: Checks a PWA, live or as a finished build, and lists what to fix for manifest, icons, screenshots, service worker, iPhone and security. Use for a PWA audit, review or check before launch, for a replacement of the old Lighthouse PWA score, or as a check in CI.
license: MIT
metadata:
  author: pwa.live
  version: "1.0.0"
  category: quality
---

# PWA Audit

Lighthouse has had no PWA category since version 12. This check looks at the files and headers directly.

## Run it

```bash
node scripts/pwa-audit.mjs https://example.com/     # a live site
node scripts/pwa-audit.mjs ./dist                   # a finished build
```

The path starts at this skill's folder. It needs Node 20 and no packages. Options: `--markdown` for a report, `--json` for programs, `--strict` so that warnings fail too. Exit code 1 means errors, 2 means that the check could not run.

Check only sites that belong to the person or that they may test. The script loads the page, its scripts and pictures, like a normal visit.

## Then

1. Fix every **error** first. They stop the install or break the app.
2. Go through the **warnings** with the person. Some may be fine for their case. Say which ones you leave and why.
3. For **skipped** checks, run it again on the live site.
4. Run it again after the fixes, and show the new result.

| Area | Skill for the fix |
|---|---|
| Manifest, Screenshots | `pwa-manifest` |
| Icons | `pwa-icons` |
| Service worker | `pwa-service-worker`, `pwa-updates` |
| iPhone | `pwa-ios` |
| Security | `pwa-security` |

## What it cannot see

It does not run the page. So it cannot prove that the app works offline, looks right or can be used with a keyboard. Continue with:

- `pwa-test`: a real offline test in a real browser
- `pwa-accessibility` and `pwa-performance`
- One install on a real phone

Never report "the PWA is fine" from this script alone.

## Report

```markdown
## PWA Check: example.com, 27 December 2026
Result: 2 errors, 3 warnings
1. [Error] What is wrong. Who notices it. How to fix it.
Not checked: offline use, real devices
```

## In GitHub Actions

```yaml
- run: npm run build
- uses: pwalive/pwa-skills@v1
  with:
    target: ./dist
```

Second opinion in the browser: [PWA checker](https://www.pwa.live/tools/pwa-checker/) · [Security scanner](https://www.pwa.live/tools/pwa-security-scanner/) · Guide: [PWA checklist](https://www.pwa.live/learn/pwa-checklist/)
