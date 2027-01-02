# AI Tools

PWA Skills use the open [Agent Skills](https://agentskills.io) format: a folder with a `SKILL.md` text file. There are three ways to use them.

## 1. Tools that read skills

One command finds the tools you have:

```bash
npx skills add pwalive/pwa-skills
```

Or name one, with our own command:

```bash
npx github:pwalive/pwa-skills add --agent cursor
```

If your tool does not pick a skill by itself, add this line to `AGENTS.md` (`CLAUDE.md` for Claude Code, `GEMINI.md` for Gemini CLI):

```text
For anything about installable or offline web apps, read the pwa-start skill first and follow the skill it points to.
```

The model does not matter for the format. These tools run models from many companies, also local ones.

<!-- tools:start -->
These are 77 named AI tools, and one shared target: `.agents/skills/`, for tools that are not on the list (`--agent universal`). A named tool is a tool whose folder we know. It does not mean that we tested the skills in it.

| AI tool | `--agent` | Folder in the project |
|---|---|---|
| AdaL | `adal` | `.adal/skills/` |
| AiderDesk | `aider-desk` | `.aider-desk/skills/` |
| Amp | `amp` | `.agents/skills/` |
| Antigravity | `antigravity` | `.agents/skills/` |
| Antigravity CLI | `antigravity-cli` | `.agents/skills/` |
| AstrBot | `astrbot` | `data/skills/` |
| Augment | `augment` | `.agents/skills/` |
| Autohand Code CLI | `autohand-code` | `.agents/skills/` |
| Claude Code | `claude-code` | `.claude/skills/` |
| Cline | `cline` | `.agents/skills/` |
| Code Studio | `codestudio` | `.agents/skills/` |
| CodeArts Agent | `codearts-agent` | `.codeartsdoer/skills/` |
| CodeBuddy | `codebuddy` | `.codebuddy/skills/` |
| Codemaker | `codemaker` | `.codemaker/skills/` |
| Codex | `codex` | `.agents/skills/` |
| Command Code | `command-code` | `.agents/skills/` |
| Continue | `continue` | `.continue/skills/` |
| Cortex Code | `cortex` | `.agents/skills/` |
| Crush | `crush` | `.agents/skills/` |
| Cursor | `cursor` | `.agents/skills/` |
| Deep Agents | `deepagents` | `.agents/skills/` |
| Devin for Terminal | `devin` | `.agents/skills/` |
| Dexto | `dexto` | `.agents/skills/` |
| Droid | `droid` | `.agents/skills/` |
| Eve | `eve` | `agent/skills/` |
| Firebender | `firebender` | `.agents/skills/` |
| ForgeCode | `forgecode` | `.forge/skills/` |
| fx | `fx` | `.agents/skills/` |
| Gemini CLI | `gemini-cli` | `.agents/skills/` |
| GitHub Copilot | `github-copilot` | `.agents/skills/` |
| Goose | `goose` | `.agents/skills/` |
| Grok Build | `grok` | `.agents/skills/` |
| Hermes Agent | `hermes-agent` | `.agents/skills/` |
| IBM Bob | `bob` | `.bob/skills/` |
| inference.sh | `inference-sh` | `.inferencesh/skills/` |
| Jazz | `jazz` | `.jazz/skills/` |
| Junie | `junie` | `.agents/skills/` |
| Kilo Code | `kilo` | `.agents/skills/` |
| Kimchi | `kimchi` | `.agents/skills/` |
| Kimi Code CLI | `kimi-code-cli` | `.agents/skills/` |
| Kiro CLI | `kiro-cli` | `.agents/skills/` |
| Kode | `kode` | `.kode/skills/` |
| Lingma | `lingma` | `.lingma/skills/` |
| Loaf | `loaf` | `.agents/skills/` |
| MCPJam | `mcpjam` | `.agents/skills/` |
| MiniMax Code | `minimax-code` | `.agents/skills/` |
| Mistral Vibe | `mistral-vibe` | `.agents/skills/` |
| Moxby | `moxby` | `.moxby/skills/` |
| Mux | `mux` | `.agents/skills/` |
| Neovate | `neovate` | `.neovate/skills/` |
| Ona | `ona` | `.agents/skills/` |
| OpenClaw | `openclaw` | `.agents/skills/` |
| OpenCode | `opencode` | `.agents/skills/` |
| OpenHands | `openhands` | `.agents/skills/` |
| Pi | `pi` | `.agents/skills/` |
| Pochi | `pochi` | `.agents/skills/` |
| Posit Assistant | `posit-assistant` | `.agents/skills/` |
| PromptScript | `promptscript` | `.agents/skills/` |
| Qoder | `qoder` | `.agents/skills/` |
| Qoder CN | `qoder-cn` | `.agents/skills/` |
| Qwen Code | `qwen-code` | `.agents/skills/` |
| Reasonix | `reasonix` | `.agents/skills/` |
| Replit | `replit` | `.agents/skills/` |
| Roo Code | `roo` | `.agents/skills/` |
| Rovo Dev | `rovodev` | `.agents/skills/` |
| Sarvam Code | `sarvam-code` | `.agents/skills/` |
| Tabnine CLI | `tabnine-cli` | `.agents/skills/` |
| Terramind | `terramind` | `.terramind/skills/` |
| Tinycloud | `tinycloud` | `.tinycloud/skills/` |
| Trae | `trae` | `.trae/skills/` |
| Trae CN | `trae-cn` | `.trae/skills/` |
| Warp | `warp` | `.agents/skills/` |
| Windsurf | `windsurf` | `.agents/skills/` |
| ZCode | `zcode` | `.agents/skills/` |
| Zed | `zed` | `.agents/skills/` |
| Zencoder | `zencoder` | `.agents/skills/` |
| Zenflow | `zenflow` | `.agents/skills/` |
<!-- tools:end -->

The folders come from the [skills](https://github.com/vercel-labs/skills/blob/main/docs/agents.md) project and were read on 27 December 2026. We have not tried every tool. Is one missing or wrong? Tell us.

## 2. Tools that read rules or project files

Copy [`skills/`](../skills/) into your project, for example as `docs/pwa-skills/`, and add to your tool's rules file:

```text
For anything about installable or offline web apps, read docs/pwa-skills/pwa-start/SKILL.md first and follow the file it points to.
```

## 3. Any chat

Upload [`dist/pwa-skills.md`](../dist/pwa-skills.md), or the file of one category if your chat has a small limit:

| File | For |
|---|---|
| `pwa-skills-start.md` | Planning, converting a site, frameworks |
| `pwa-skills-install.md` | Manifest, icons, install button, iPhone |
| `pwa-skills-offline.md` | Offline, data, updates, emergencies |
| `pwa-skills-engage.md` | Push and device features |
| `pwa-skills-quality.md` | Audit, tests, security, speed |
| `pwa-skills-publish.md` | Stores, moving, first users |
| `pwa-skills-app-types.md` | Shops, SaaS, games and more |

Each file begins with what is in it, where to start, and which other skills its texts name. For your own choice: `npx github:pwalive/pwa-skills export --skill pwa-push,pwa-ios --out my-skills.md`.

A chat cannot run the scripts, and they are not in these files. Run them yourself (`npx github:pwalive/pwa-skills audit https://example.com/`) and paste the result, or use the free [online tools](https://www.pwa.live/tools/).

## Automation and APIs

`catalog.json` lists every skill with its category, description and files. `aiTools` is the number of named tools, `sharedTarget` is the folder for all others. Load the `SKILL.md` you need into the system prompt of your own agent. The texts are MIT licensed.
