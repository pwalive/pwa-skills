# Guide

For everyone who wants a better web app, also without knowing what a service worker is.

## Your first PWA in four steps

**1. Open your project** in your AI tool, and install the skills in that folder:

```bash
npx skills add pwalive/pwa-skills
```

**2. Start a new chat and ask:**

> I want people to install this site on their phone, and it should not break without a connection. Look at the project first and tell me your plan.

Your AI reads the project and suggests a level:

| Level | What people get |
|---|---|
| 1 Installable | An icon and an own window |
| 2 Never broken | An offline page, and visited pages open offline |
| 3 Works offline | They can read and change data without a connection |
| 4 Comes back | Notifications and badges |

Level 2 is right for most sites.

**3. Let it work.** It asks you for things that only you know, such as the logo, the name under the icon and pages that show private data. Check the list of private pages with care.

**4. Ask for proof:**

> Run the PWA audit and the offline check, and show me the results.

Then try it on your own phone. An AI cannot do that for you.

## What to say, for every skill

These are examples. Use your own words, in your own language.

<!-- examples:start -->
### Start Here

| You say | Your AI uses |
|---|---|
| "Make my site a PWA"<br>"I want an app for my customers. What do I need?" | [`pwa-start`](../skills/pwa-start/SKILL.md) |
| "Turn this website into an app without breaking it" | [`pwa-convert`](../skills/pwa-convert/SKILL.md) |
| "Add a PWA to my Next.js project"<br>"How do I do this in WordPress?" | [`pwa-frameworks`](../skills/pwa-frameworks/SKILL.md) |

### Install

| You say | Your AI uses |
|---|---|
| "Make app icons from logo.svg"<br>"My icon has a white border on Android" | [`pwa-icons`](../skills/pwa-icons/SKILL.md) |
| "Add an install button"<br>"Hardly anyone installs the app" | [`pwa-install-prompt`](../skills/pwa-install-prompt/SKILL.md) |
| "It looks wrong on my iPhone"<br>"How do people install it on an iPad?" | [`pwa-ios`](../skills/pwa-ios/SKILL.md) |
| "The installed app has the wrong name"<br>"It opens the wrong page when I tap the icon" | [`pwa-manifest`](../skills/pwa-manifest/SKILL.md) |

### Offline and Updates

| You say | Your AI uses |
|---|---|
| "The form must work in the basement without a signal"<br>"Save it now and send it when the internet is back"<br>"The chat stops after the phone was locked" | [`pwa-offline-data`](../skills/pwa-offline-data/SKILL.md) |
| "The site is blank for returning visitors, help!"<br>"Remove the old service worker for good" | [`pwa-rescue`](../skills/pwa-rescue/SKILL.md) |
| "Show a proper page when people are offline"<br>"Which files should be cached?" | [`pwa-service-worker`](../skills/pwa-service-worker/SKILL.md) |
| "Users still see last week's version"<br>"Tell people when there is a new version" | [`pwa-updates`](../skills/pwa-updates/SKILL.md) |

### Notifications and Device

| You say | Your AI uses |
|---|---|
| "Let people share photos into my app"<br>"Show a number on the app icon" | [`pwa-app-features`](../skills/pwa-app-features/SKILL.md) |
| "Send a notification when an order ships"<br>"Notifications do not arrive on iPhone" | [`pwa-push`](../skills/pwa-push/SKILL.md) |

### Quality

| You say | Your AI uses |
|---|---|
| "Can people use the app with a screen reader?" | [`pwa-accessibility`](../skills/pwa-accessibility/SKILL.md) |
| "Check my site and list what is missing for a PWA"<br>"Can someone open my customers' pages without signing in?"<br>"Are the files we copied from PWA Skills still up to date?" | [`pwa-audit`](../skills/pwa-audit/SKILL.md) |
| "Why is there no install button?"<br>"It works on my computer but not on the live site" | [`pwa-debug`](../skills/pwa-debug/SKILL.md) |
| "The app starts slowly from the icon" | [`pwa-performance`](../skills/pwa-performance/SKILL.md) |
| "Two people share a computer. Is anything left after signing out?" | [`pwa-security`](../skills/pwa-security/SKILL.md) |
| "Prove that it works offline"<br>"Add offline tests to our project" | [`pwa-test`](../skills/pwa-test/SKILL.md) |

### Publish

| You say | Your AI uses |
|---|---|
| "How many people use the installed app?" | [`pwa-analytics`](../skills/pwa-analytics/SKILL.md) |
| "Can my web app go into the App Store?"<br>"Apple rejected my app under 4.2" | [`pwa-apple-app-store`](../skills/pwa-apple-app-store/SKILL.md) |
| "The app is finished. How do I find the first users?" | [`pwa-get-listed`](../skills/pwa-get-listed/SKILL.md) |
| "Get it ready for Google Play"<br>"There is an address bar in my Android app" | [`pwa-google-play`](../skills/pwa-google-play/SKILL.md) |
| "Get it into the Microsoft Store"<br>"Make a Windows app from my site" | [`pwa-microsoft-store`](../skills/pwa-microsoft-store/SKILL.md) |
| "We move to a new domain. What happens to installed apps?" | [`pwa-migrate`](../skills/pwa-migrate/SKILL.md) |
| "Put my app on the PWA Store"<br>"List my app on pwa.live" | [`pwa-store`](../skills/pwa-store/SKILL.md) |

### By Kind of App

| You say | Your AI uses |
|---|---|
| "Guests should open their ticket without internet" | [`pwa-for-bookings`](../skills/pwa-for-bookings/SKILL.md) |
| "Readers should save articles for the train" | [`pwa-for-content`](../skills/pwa-for-content/SKILL.md) |
| "Our technicians fill in checklists where there is no signal" | [`pwa-for-field-work`](../skills/pwa-for-field-work/SKILL.md) |
| "Keep the save game when the phone closes the app" | [`pwa-for-games`](../skills/pwa-for-games/SKILL.md) |
| "Learners should finish a lesson in flight mode" | [`pwa-for-learning`](../skills/pwa-for-learning/SKILL.md) |
| "Keep the podcast playing when the screen is off" | [`pwa-for-media`](../skills/pwa-for-media/SKILL.md) |
| "Make our dashboard feel like a desktop app" | [`pwa-for-saas`](../skills/pwa-for-saas/SKILL.md) |
| "Which parts of my shop may work offline?" | [`pwa-for-shops`](../skills/pwa-for-shops/SKILL.md) |
<!-- examples:end -->

## Good questions

| Situation | Ask |
|---|---|
| Shop | "Which parts of my shop may work offline and which must not?" |
| Company tool | "Two people use the same computer. Is anything left after signing out?" |
| Game | "Keep the save game when the phone closes the app." |
| Course | "Learners should finish a lesson in flight mode." |
| Nothing works | "Returning visitors see a blank page, new visitors do not. Prepare the repair and show it to me before it goes live." |
| Only an opinion | "Study this repo, read-only, and tell me where it can improve." |
| Before launch | "Check everything a PWA needs and list what is missing, worst first." |
| After launch | "How do I find out how many people use the installed app?" |

## If something goes wrong

- **The AI does not use the skills.** Start a new chat after installing. Say "use the pwa-start skill". See also [AI tools](ai-tools.md).
- **It wants to build too much.** Say "only level 2".
- **It should not change anything.** Say "read-only". Then it reports, and says which tests it left out because they write files.
- **I see no change on my phone.** An installed app updates later. Close all its windows, or remove and install it again while testing.
- **A script says it needs Node 22 or Chrome.** Install them, or use the free [online checker](https://www.pwa.live/tools/pwa-checker/).
- **In a container, Chrome does not start.** Set `PWA_SKILLS_NO_SANDBOX=1`, only in a container you trust.

## Words

| Word | Meaning |
|---|---|
| PWA | A website that can be installed and works like an app |
| Manifest | A small file with the app's name, icons and start page |
| Service worker | A script that keeps files on the device, so the site opens offline |
| Cache | The place for those files |
| Push | A notification sent by your server |

More words: [PWA glossary](https://www.pwa.live/learn/pwa-glossary/). All guides: [Learn PWAs](https://www.pwa.live/learn/).
