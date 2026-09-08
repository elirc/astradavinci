# Validation record

Verified September 8, 2026 on Windows with Node.js 24.19.0 and Python 3.12.10.

## Automated checks

- `npm.cmd test`: **18 passed**. Real HTTP requests exercise persistence and backups, concurrent save conflicts, malformed manifests, media import/download, ZIP contents and timings, scene removal without media loss, scene-plan import, loopback/origin restrictions, provider failures, cancellation, and interrupted-task recovery. Provider tests also exercise subprocess stdin, credential-override removal, cancellation, and response parsing.
- `python -m unittest discover -s tests -p test_resolve.py -v`: **13 passed**. A fake Resolve API exercises new timeline creation, duplicate refusal, partial failures, absolute offsets, fractional-shot rounding shared with the JavaScript CSV/SRT exporter, malformed paths and media, source-rate errors, and post-save timing checks.
- `npm.cmd run build`: **passed**. TypeScript checking and the production Vite build completed.
- `npm.cmd audit --omit=dev --json`: **zero reported production vulnerabilities** at verification time.

- `npm.cmd run test:browser`: **1 end-to-end workflow passed** in Microsoft Edge. It verifies initial sample artwork, project creation, scene edits/reordering, save/reload, independent lesson progress, media upload, manual prompt exchange, invalid and valid scene-plan import, the downloaded Resolve ZIP, scene deletion without asset loss, and a 390-pixel mobile layout without horizontal overflow. No JavaScript page errors occurred. Desktop and mobile screenshots were inspected.

In total, **32 tests passed**. Browser tests use a separate project directory and a server-side account-status fixture; all application HTTP requests are real, and they do not consume AI subscription usage. Set `ASTRA_TRACE=1` when running browser tests if a Playwright trace is needed.

The ZIP downloaded by the browser test was also extracted and its included `build_timeline.py` executed in dry-run mode. It resolved all ten selected visuals and produced the expected 1,476-frame plan after the test's duration edit. This checks the actual exported package without claiming a live Resolve connection.

## Live AI check

`node tests/live-provider.mjs codex` **passed** through the actual installed Codex CLI, signed in with ChatGPT. It returned a short, relevant explanation of using Dynamic Zoom for a still image in Resolve. This verifies subscription authentication, subprocess execution, stdin context, and final-response extraction. The test is deliberately excluded from routine checks because it consumes a small amount of the subscription allowance.

This does not establish unlimited quota or guarantee future availability. The app reports failures and preserves the project when a provider's allowance or connection is unavailable. Claude Code was not found locally; that adapter still needs an installed and authenticated Pro/Max CLI for a live check.

## Resolve boundary

Resolve was not detected in the standard Windows install and scripting locations. Therefore no live Resolve timeline import, native MCP connection, media playback, or final render is claimed.

The optional Python helper is tested against a stand-in and validates returned timing during a real run. It remains experimental until verified in the user's Studio installation. The manual kit is a concrete, exportable workflow for Free or Studio; its actual editing and final-render steps require Resolve.

To finish verification on that installation: extract the sample kit, create a 24 fps project, import the ten stills, assemble according to the timing sheet, add recorded narration, inspect any helper-created timeline, render an MP4, and watch it outside Resolve. Confirm menus and capabilities against the installed release's documentation.
