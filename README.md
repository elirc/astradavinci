# AstraDaVinci

A personal, local web app for learning DaVinci Resolve while making short films. Plan a story, organize its assets, practice the next editing skill, ask a subscribed AI assistant for help, and take a portable editing kit into Resolve.

## Run locally

Requires Node.js 22.12 or newer. On Windows PowerShell, use `npm.cmd` to avoid local script-execution-policy issues.

```powershell
npm.cmd install
npm.cmd run dev
```

Open **http://127.0.0.1:4317**. The first launch creates **The last garden on Mars**, a 60-second, ten-shot practice project with original procedural PNG artwork and a narration script. No API key or paid media generator is required.

For a compiled build:

```powershell
npm.cmd run build
npm.cmd start
```

## What works

- Create, edit, save, and reopen projects with a versioned manifest, revision conflict detection, and backup of the previous saved plan.
- Edit and reorder scenes; track their visuals, narration, movement, and production status.
- Import and preview images, video, and audio with source/license notes. Each upload is retained as a separate asset variant. Files are limited to 100 MB each.
- Learn editing, keyframes, pacing, narration, mixing, color, titles, and delivery through contextual exercises. Skill confidence is separate from production progress.
- Use the local Codex or Claude Code CLI through a verified subscription login, or exchange prompts and responses manually. AI responses do not change a project until you apply a scene plan.
- Cancel AI tasks, review saved results, and restart interrupted work using the saved project context. No automatic retry or paid API fallback runs.
- Export a portable ZIP containing original assets, project.json, a narration script, exact frame timing CSV, draft SRT captions, a manual Resolve guide, and an optional Studio Python helper.

The app provides planning and text-based critique. It does not inspect the contents of media with AI, generate video or speech, or render a finished movie. Resolve handles editing and rendering. The sample is intentionally simple practice artwork, not a generated animated film.

## Existing AI subscriptions

**Codex:** install the official CLI or use the executable supplied by the Codex VS Code extension, then run `codex login` and choose ChatGPT. The app checks `codex login status` before each task, forces ChatGPT login, ignores user configuration for task execution, and uses a read-only, tool-restricted text workflow.

**Claude:** install the native Claude Code CLI and sign in with your Pro/Max subscription. The app verifies `claude auth status --json` and uses print mode with tools disabled. Claude is optional; manual exchange works even when it is not installed.

Provider CLIs retain their own credentials. The browser never receives them. API-key environment variables are removed from spawned AI processes, and the app rejects unverified/API-key login modes. Remaining allowance is shown as unknown rather than estimated. CLI usage still consumes your provider's subscription allowance; check the provider's usage screen and billing settings for account-level limits and any extra usage settings.

Current provider behavior and documentation are recorded in [AI integration notes](docs/AI-INTEGRATION.md). Verify plan terms before changing adapters.

## Make your first film

Follow [FIRST-VIDEO.md](docs/FIRST-VIDEO.md). The default handoff supports a manual Free or Studio workflow. The optional Python helper requires compatible Resolve Studio and is experimental until tested against your local installation.

Blackmagic announced native AI assistant/MCP support in **Resolve Studio 21.1**. This app does not yet connect to that native MCP server. The standard Resolve installation was absent on the development machine, so live import, native assistant integration, playback, and rendering could not be tested here. See [verified feasibility and limits](docs/FEASIBILITY.md).

## Local storage and configuration

Projects live in `data/projects/<id>/project.json`, with imported files under `assets/` and AI results under `jobs/`. The prior plan is retained as `project.json.bak`. Back up the entire project folder or download its ZIP before moving machines. A JSON-only import restores the plan; reattach media from the extracted kit. Removing an asset from the project leaves its original local file on disk for recovery, but excludes it from exports.

The server binds to loopback and rejects cross-site requests. This version is for one person on their own computer; do not expose it on a public port. Personal projects, media, credentials, dependencies, and builds are excluded from Git.

Optional process environment variables (no `.env` loader is required):

| Variable | Purpose |
| --- | --- |
| `PORT` | Local port, default `4317` |
| `ASTRA_DATA_DIR` | Custom project storage directory, default `data/` |
| `ASTRA_CODEX_BIN` | Absolute path to a native Codex executable |
| `ASTRA_CLAUDE_BIN` | Absolute path to a native Claude executable |
| `ASTRA_RESOLVE_BIN` | Custom Resolve executable path for installation detection |

## Validation

```powershell
npm.cmd test
python -m unittest discover -s tests -p test_resolve.py -v
npm.cmd run build
npm.cmd run test:browser
```

Browser tests use installed Microsoft Edge. If Edge is unavailable, install a Playwright browser and adjust the test configuration. The explicit live check below consumes a small amount of the selected subscription and is excluded from normal tests:

```powershell
node tests/live-provider.mjs codex
```

See [VALIDATION.md](docs/VALIDATION.md) for the checks performed on this build and the user-side Resolve checks still required.

## Implementation

React + TypeScript + Vite serve the interface. Express provides the local API; Zod validates manifests, filesystem writes save them atomically, and separate adapters handle AI and Resolve exports. No cloud database or API-key service is required. The complete original build brief is in [PROMPT.md](PROMPT.md).
