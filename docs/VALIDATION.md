# Validation record — 0.2

Verified September 8, 2026 on Windows with Node.js 24.19.0, Python 3.12.10, and Microsoft Edge.

## Automated checks

- `npm.cmd test`: **47 passed**. Covers real HTTP requests, v1 migration, durable saves, single-writer startup, revision conflicts and recovery, corrupted-project isolation, bounded history, editable attribution, media signatures/checksums, ZIP round trips and malicious archives, review-state invalidation, proposal preview/stale rejection, derived publishing checks, provider execution guards, and cancellation. A cancellation race found during testing was fixed by serializing task-state writes.
- `python -m unittest discover -s tests -p test_resolve.py -v`: **17 passed**. Covers selected/reused takes, 30 fps clips and narration trims, source bounds, duplicate refusal, partial failures, timeline offsets, matching JavaScript/Python frame rounding, safe media paths, and saved-track readback using an offline Resolve stand-in.
- `npm.cmd run build`: **passed**. TypeScript and the production Vite build completed. The JavaScript bundle is approximately 282 KB before compression.
- `npm.cmd run test:browser`: **2 workflows passed**. The original learning workflow covers scene editing, saving/reopening, media upload, lessons, manual AI exchange, two-step proposal review, handoff download, and retaining media after scene deletion. The production workflow uploads an original playable VP8 clip, selects a take, saves release details/chapters, plays the final render, records a timestamped note, restores a revision, and reimports a complete ZIP with identical media checksums and publishing notes.
- `npm.cmd audit --omit=dev --json`: **zero reported production dependency vulnerabilities** at verification time.

In total, **66 tests passed**. Browser workflows use an isolated data directory and an account-status fixture; application HTTP routes and media files are real. They do not consume an AI subscription. Desktop and 390-pixel mobile screenshots were inspected, with no JavaScript page errors or horizontal overflow. The small VP8 fixture is original browser-recorded test footage. Recording that footage during every test proved unreliable in headless Edge, so the checked-in valid capture is used for repeatable playback tests.

GitHub Actions now runs the offline Node/Python checks and production build on Windows. Edge workflows remain available locally. Set `ASTRA_TRACE=1` to retain a trace for a failed browser run.

## Media inspection and handoff

FFprobe **9.0.1** was installed locally with `npm.cmd run setup:media`. The downloaded Gyan archive matched its published SHA-256. Live inspection verified PNG dimensions, WAV duration/codecs, and VP8 stream metadata. The executable is under ignored `data/tools/`; it is not committed. Missing-probe behavior is also tested.

WebM captures can omit duration and expose a timestamp clock rather than a reliable footage frame rate. These facts remain unknown, with a warning, instead of reporting a misleading 1000 fps. Readiness does not treat incomplete final-render metadata as a completed check.

Generated FCPXML 1.10 passed validation against Apple's published DTD. Offline tests check escaped text, relative paths, rational timing, selected source trims, narration placement, and explicit gaps for short/missing visuals. This validates document structure and planned timing; live Resolve interpretation still needs a check on the installed release.

## Local runtime and subscriptions

The production server was restarted on `http://127.0.0.1:4317`. Health reports 0.2.0, and the existing v1 project opens through v2 migration without modifying its original manifest until a save. FFprobe is detected. Codex's installed CLI reports a ChatGPT subscription login.

The previous version's explicit live Codex task passed, returning useful Resolve guidance through the actual CLI. This upgrade preserves the adapter and extends its text context with production metadata and review notes; routine tests did not submit another quota-consuming task. Remaining allowance is not inferred. Claude Code is not installed on this host and needs its own subscription sign-in before its adapter can be verified live.

## Resolve boundary

Resolve was not detected at the standard Windows installation path. A custom installation is possible; `ASTRA_RESOLVE_BIN` supports detection elsewhere. No live Resolve timeline import, native MCP connection, or final render is claimed.

The FCPXML rough cut is intended for Free or Studio. The optional Python helper requires Studio and checks the actual API's returned positions/durations. To complete local integration verification, extract a kit, create a Resolve project at the chosen frame rate, import `timeline.fcpxml`, relink the kit's media if requested, inspect every shot against `timeline.csv`, add source audio/music/effects as needed, align captions to speech, and render and watch an MP4. Import that finished render into the Production workspace for review and manual YouTube upload preparation.

Limits exercised here are validation boundaries and small real media workflows. No multi-gigabyte upload stress test, power-loss test, or public/multi-user deployment certification is claimed. This release is a personal local production companion; its server binds to loopback.
