# Contributing

Thank you. The most useful help is a report from real work: which tool and model, what you asked, what the AI did, what was wrong.

## Change a skill

1. Edit `skills/<name>/SKILL.md`. The files in `dist/`, `catalog.json`, `llms.txt` and the tables are generated: do not edit them.
2. Run `npm run build` and `npm test`. The browser tests need Node 22 and Chrome or Edge.
3. In the pull request, say how you know that it is right: a specification, a browser's own documentation or a test.

## What makes a good skill

- It says what an AI would get wrong without it. Leave out what every model knows.
- One clear default, not a list of options.
- Short words and short sentences. Many readers learned English later.
- Under 200 lines. Longer parts go into `references/`, with a note when to read them.
- Code that people copy lives in `assets/` and has a test. When you change such a file, write the next release in its first line and add a row to `skills/pwa-audit/scripts/copies.mjs` that says what changed. The tests tell you when you forget it.
- The description starts with what the skill does, then "Use when" or "Use for".
- No advertising. Links to pwa.live are for reading more, never needed for the work.

## A new skill

Open an issue first. Two skills that overlap confuse the AI. Add an example of what people say to `src/examples.json`. A new one needs a category from `src/categories.json`.

## Scripts

No packages. They must work on Windows, macOS and Linux, explain errors in plain words, contact only the site they were given, and never print secrets. `chrome.mjs` exists twice on purpose, because each skill is installed alone: keep both copies the same.
