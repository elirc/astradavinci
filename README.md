# AstraDaVinci

A personal production workspace for making YouTube videos alongside DaVinci Resolve. Version 0.2 connects the brief, shot plan, media, editing handoff, final-render review, and publishing worksheet in one local app. Learn each editing skill while applying it to the video you are making.

## Run on Windows

Requires Node.js 22.12 or newer and a browser. Use `npm.cmd` in PowerShell to avoid script-execution-policy issues.

For the compiled app:

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start
```

Open **http://127.0.0.1:4317**. The first launch creates **The last garden on Mars**, a 60-second, ten-shot practice film with original PNG artwork and a narration script. No API key or paid media generator is required.

For development, stop the existing server and run:

```powershell
npm.cmd run dev
```

Only one server may write to a data directory at a time. Stop it with Ctrl+C before switching between development and production. The startup lock identifies an existing process; a second server cannot silently edit the same projects.

## A practical production workflow

- Plan scenes at 24, 25, 30, 50, or 60 fps, with a hook, script, production stage, blockers, and contextual editing lessons.
- Import images, video, and audio directly to local storage. Record or correct source, permission, and generation-prompt notes while keeping file identities intact.
- Choose a specific visual and narration take for each scene, set source in-points, and inspect available duration, dimensions, codecs, and frame rates.
- Export a portable ZIP with media, an FCPXML rough cut, exact timing CSV, draft captions, script, Resolve guide, review notes, and YouTube upload worksheet.
- Bring the rendered video back from Resolve. Review it in the app, add timestamped fixes, track their resolution, and check the actual export before publishing. Selecting a different final render resets its viewing checks.
- Prepare a title, description, chapters, tags, thumbnail, and visibility choice. Upload manually in YouTube Studio, then save the published URL and date.
- Reopen projects, recover earlier saved revisions, or restore a complete ZIP into a new independent project.

Start with [your first 60-second film](docs/FIRST-VIDEO.md), then follow the [repeatable five-minute production workflow](docs/PRODUCTION-WORKFLOW.md).

The FCPXML handoff is intended for Resolve Free or Studio. It creates a starting cut from the selected media; Resolve handles final timing, motion, audio, color, titles, and rendering. FCPXML import has not been verified against a live Resolve installation here. Keep the extracted kit in a permanent folder and inspect its imported timeline before editing. The optional Python helper has separate Studio requirements. See [feasibility and integration limits](docs/FEASIBILITY.md).

## Optional media inspection

FFprobe adds local duration, dimension, codec, and frame-rate inspection. On Windows x64:

```powershell
npm.cmd run setup:media
```

This optional installer downloads the Gyan FFmpeg essentials archive over HTTPS, compares its SHA-256 with the publisher's checksum, and installs only `ffprobe.exe` under the selected data directory's `tools/` folder. It records the source and checksum in `ffprobe-source.json`; it does not change your system PATH. Restart the app afterward and import media to inspect it. Existing assets are not automatically reprobed.

Alternatively, use an installed FFprobe executable:

```powershell
$env:ASTRA_FFPROBE_BIN = 'C:\Tools\ffmpeg\bin\ffprobe.exe'
npm.cmd start
```

Without FFprobe, uploads still receive file-signature and checksum checks, but some duration and codec facts remain unknown. Metadata is distinct from watching the finished video. Browser playback depends on the browser's supported codecs; use Resolve or a local player when needed.

## Existing AI subscriptions

**Codex:** install the official CLI or use the executable supplied by the Codex VS Code extension, then run `codex login` and choose ChatGPT. The app checks `codex login status` before each task, forces ChatGPT login, ignores user configuration for task execution, and uses a read-only, tool-restricted text workflow.

**Claude:** install the native Claude Code CLI and sign in with your Pro/Max subscription. The app verifies `claude auth status --json` and uses print mode with tools disabled. Claude is optional; manual exchange works even when it is not installed.

Both assistants receive the same saved project context. Ask one bounded question, review the response, and use the proposal preview before applying a replacement scene plan. A stale proposal is rejected if the project changed in another tab. Copy/paste exchange remains available through your subscribed apps.

Provider CLIs retain their own credentials; the browser never receives them. The adapter removes API-key overrides and rejects unverified or API-key login modes. It sends project text and asset metadata, including your notes, to the selected provider. It does not send image, audio, or video bytes, analyze media with AI, generate a movie, or render one.

Local limits are two simultaneous tasks, four minutes per provider task, an 8,000-character task request, and 200,000 characters for a retained response or pasted scene proposal. Provider context limits and subscription allowances also apply. Tasks can be cancelled; interrupted work keeps its saved context for a deliberate retry. No automatic retry or paid API fallback runs. Remaining subscription allowance is reported as unknown; check the provider's usage and billing settings for your account limits and any extra usage settings.

Current adapter behavior and documentation are recorded in [AI integration notes](docs/AI-INTEGRATION.md). Verify plan terms before changing adapters.

## Backups, recovery, and limits

The interface labels sizes as GB/MB; the enforced sizes use binary units:

| Limit | Current value |
| --- | --- |
| Each imported media file | 2 GiB |
| ZIP upload and expanded restore contents | 4 GiB each; exports reserve space for the archive container |
| Project manifest / JSON plan | 8 MiB |
| Scenes / assets per project | 200 / 500 |
| Timeline duration | Up to one hour |
| ZIP entries | 600 |
| Saved revision history | Current revision plus 49 earlier snapshots |

For larger productions, keep camera originals separately backed up and prepare smaller editing copies for the app. The limits apply to the portable kit as a whole, including the selected render and other imported assets.

Projects live in `data/projects/<id>/project.json`, with originals under `assets/`, saved AI results under `jobs/`, and previous manifests under `history/`. Saves flush a temporary manifest before replacing the current file; `project.json.bak` also retains the preceding saved plan. A conflict from another tab requires reloading before saving or restoring.

In **Production**, download a project backup and keep it on another drive. Importing that complete ZIP restores its current manifest and included media under a **new project ID**, checking paths, sizes, and checksums. Importing JSON restores the plan alone and clears missing media selections. ZIPs include assets currently listed in the project; they do not include revision history, AI task history, or originals previously removed from the asset list. Stop the app and copy the entire data directory when you need all of those records.

History restoration creates a new revision and checks that the historical media still exists. Removed assets and originals belonging to later revisions stay on disk; restoration never rewrites them. An unreadable project is isolated so healthy projects can still open. Its files are preserved for explicit recovery from a ZIP, `project.json.bak`, or the history folder. Save a copy of that directory before manually repairing a manifest.

Back up the Resolve project separately as well: the app's kit does not contain your `.drp`, Resolve project library, or final timeline edits.

## Local configuration and deployment boundary

This app is for one person on their own computer. It binds to loopback, rejects cross-site requests, and enforces one writer per data directory. It has no public-host authentication or multi-user access controls; do not expose it through a public port or tunnel. Personal media, project data, credentials, dependencies, and compiled builds are excluded from Git.

Optional process environment variables:

| Variable | Purpose |
| --- | --- |
| `PORT` | Local port, default `4317` |
| `ASTRA_DATA_DIR` | Project storage directory, default `data/` |
| `ASTRA_FFPROBE_BIN` | Absolute path to a custom FFprobe executable |
| `ASTRA_CODEX_BIN` | Absolute path to a native Codex executable |
| `ASTRA_CLAUDE_BIN` | Absolute path to a native Claude executable |
| `ASTRA_RESOLVE_BIN` | Custom Resolve executable path for installation detection |

Set variables in the terminal before starting the server; there is no `.env` loader. Use the same `ASTRA_DATA_DIR` when installing optional media tooling and running the app. Installation detection is distinct from an active Resolve connection. This version does not connect to Resolve's native AI assistant/MCP service or upload to YouTube.

## Checks and implementation

```powershell
npm.cmd test
python -m unittest discover -s tests -p test_resolve.py -v
npm.cmd run build
npm.cmd run test:browser
```

Routine tests use offline fixtures and do not consume account usage. Browser tests use installed Microsoft Edge and a separate local fixture server. Run the build first. GitHub Actions runs the Node tests, Python helper tests, and TypeScript/production build on Windows; browser checks remain a local command. See [VALIDATION.md](docs/VALIDATION.md) for the checks actually completed and the live Resolve checks still required.

React, TypeScript, and Vite provide the interface. Express serves the local API, Zod validates manifests, and separate modules handle persistence, archive restoration, media inspection, AI adapters, and Resolve exports. The original brief is in [PROMPT.md](PROMPT.md).
