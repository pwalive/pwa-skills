# Contributing

Thank you. The most useful help is a report from real work: which tool and model, what you asked, what the AI did, what was wrong.

## Change a skill

1. Edit `skills/<name>/SKILL.md`. The files in `dist/`, `catalog.json`, `llms.txt` and the tables are generated: do not edit them.
2. Leave the two paragraphs under the heading as they are: "The request decides" and "A skill named here is not installed?". `npm run build` writes them into every skill. The first comes from `src/request-rule.md`, the second from `src/library.mjs`.
3. Run `npm run build` and `npm test`. The browser tests need Node 22 and Chrome or Edge.
4. In the pull request, say how you know that it is right: a specification, a browser's own documentation or a test.

## What makes a good skill

- It says what an AI would get wrong without it. Leave out what every model knows.
- One clear default, not a list of options.
- Short words and short sentences. Many readers learned English later.
- Under 200 lines. Longer parts go into `references/`, with a note when to read them.
- Code that people copy lives in `assets/` and has a test. When you change such a file, write the next release into its mark at the top and add a row to `skills/pwa-audit/scripts/copies.mjs` that says what changed. The tests tell you when you forget it.
- The description starts with what the skill does, then "Use when" or "Use for".
- It does only what was asked. No sentence may deploy, install, send or delete something as if that was agreed. The tests find ordinary words of this kind, but no list of words is complete, so read your text with this question too. When a sentence that they find is harmless, add it to `tests/allowed-wording.json` with the reason.
- A skill that is named in backticks, such as `pwa-ios`, is a pointer. The text must still make sense when that skill is not installed.
- No advertising. Links to pwa.live are for reading more, never needed for the work.

## A new skill

Open an issue first. Two skills that overlap confuse the AI. Add an example of what people say to `src/examples.json`. A new one needs a category from `src/categories.json`.

## Tests

`tests/coverage.json` is the list of what is tested. `npm test` runs it and stops when something is missing.

Run `npm run test:core` for generated files, fast checks, browser basics and the worker. The two slower commands are `npm run test:offline` for offline behavior and `npm run test:records` for saved records and private data. CI puts these two commands in separate jobs on Windows and Linux. Each group has its own cleanup check and time budget. Locally `npm test` runs all three commands in sequence. `npm run test:browser` still runs all browser groups. Set `PWA_SKILLS_PLAYWRIGHT` to a separate folder containing `node_modules/@playwright/test` to include the copied template test locally.

- A new test file: put it into `tests/` and add its name to one group. `fast` needs no browser. The coverage checker verifies that `test:browser` runs `browser`, `worker`, `offline` and `records` once each. When adding a browser group, update the shortcut and the expected groups in `scripts/coverage.mjs` together.
- A test cleans up after itself, and writes only into the folder for temporary files. The run fails when a server, a program, a browser or a folder is left behind, or when git sees a new change in the project.
- The run stops only programs that it started itself. When another one names its folder, the run fails, names it and leaves it alone, because it cannot prove whose it is.
- A new version: `package.json`, the skills and the first heading of `CHANGELOG.md` have the same number. The example of `outdated` in the README shows the newest version of the file that it names.
- You changed `src/installer.mjs`? Also run `PWA_SKILLS_TEST_EVERYTHING=1 node --test tests/cli.test.mjs`. It stops the command at every step and takes minutes.
- A new skill: name a file and a few words from the name of a test in it.
- A new picture in `docs/images/`, or a changed one: look at it, and write down what it says.

The number of AI tools comes from `src/agents.json`. It counts the tools with a name. The shared folder, `universal`, is not a tool.

`evals/requests.json` has things that people say and the work that they allow. Try your change with one of them.

## Scripts

No packages. They must work on Windows, macOS and Linux, explain errors in plain words, contact only the site they were given and the addresses of the files that its pages name, and never print secrets. `chrome.mjs` and `routes.mjs` exist twice on purpose, because each skill is installed alone: keep both copies the same.
