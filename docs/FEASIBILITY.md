# Integration feasibility

Verified 2026-09-08. Product releases and subscription terms can change; these notes distinguish documented capabilities from this app's tested behavior.

## Resolve release and AI assistance

Blackmagic's homepage advertises **DaVinci Resolve 21.1**, a downloadable update with AI assistant integration. The official company announcement identifies **Studio 21.1** integrations with Claude, Claude Code, and ChatGPT Codex for project analysis, media organization, settings, and batch rendering. The earlier “agent mode” claim therefore has a real basis in assistant integration. It does not establish unrestricted automation or an image/video generation entitlement. [Blackmagic homepage](https://www.blackmagicdesign.com/), [Blackmagic's company announcement](https://hk.linkedin.com/company/blackmagic-design).

The published 21 toolset includes IntelliSearch, CineFocus, speech generation, and IntelliScript. IntelliScript assembles an edit by comparing a screenplay with transcribed source audio. These capabilities belong to Resolve and its edition requirements; they are not benefits supplied by a Claude or Codex subscription. [Official What's New](https://www.blackmagicdesign.com/products/davinciresolve/whatsnew).

The **21.1 release notes, updated September 8, 2026**, explicitly confirm a native MCP server, built-in Python console support, removal of Python 2, and a Studio requirement for advanced scripting. That establishes native assistant support, but the notes alone are not a sufficient protocol contract to implement or certify the new connection here. Inspect **File > Setup AI Assistants** and the installed **Help > Developer Documentation** in Studio 21.1 before implementing that adapter. No native MCP connection is claimed by this version of the app. [Official 21.1 release notes](https://www.blackmagicdesign.com/support/content/readme/baf7c071c0524fbf8ccc961925c9f443).

## Free, Studio, and Windows

Blackmagic offers Resolve for Windows, macOS, and Linux. Its Studio page advertises Python/Lua scripting and integration APIs, while Free supports editing and finishing up to UHD at 60 fps. A 1080p/24 fps still-image film with ordinary audio mixing can use the manual Free workflow. Advanced neural features and external automation must not be assumed available in Free. [Official edition comparison](https://www.blackmagicdesign.com/products/davinciresolve/studio).

Older forum guidance describes limited in-app scripting in Free; this is not a promise about 21.1. This app gates its optional external Python helper to Studio, and avoids unofficial bridges that depend on historical Free behavior. Consult the installed release's scripting README for Python/runtime requirements. [Blackmagic scripting documentation discussion](https://forum.blackmagicdesign.com/viewtopic.php?f=32&t=90087), [historical Free scripting discussion](https://forum.blackmagicdesign.com/viewtopic.php?f=21&t=205175).

The 21.1 Windows baseline lists Windows 10 Creators Update, 16 GB RAM (32 GB for Fusion), and a GPU with 4 GB VRAM supporting OpenCL 1.2 or CUDA 12.8. Advanced AI calls for 16 GB VRAM; background rendering calls for 32 GB RAM and 12 GB VRAM. Those requirements do not imply that headless operation is available on this machine. [Official 21.1 requirements](https://www.blackmagicdesign.com/support/content/readme/baf7c071c0524fbf8ccc961925c9f443).

The standard Windows installation and scripting directories were absent in this workspace's host inspection:

```text
C:\Program Files\Blackmagic Design\DaVinci Resolve
C:\ProgramData\Blackmagic Design\DaVinci Resolve\Support\Developer\Scripting
```

This is a detection result, not proof that no custom installation exists. Installed version, license, GPU compatibility, native MCP, image importing, playback, and final rendering remain unverified locally. Headless/background rendering is neither required nor implemented.

## First handoff

Version 0.2 exports a complete project package with source assets, selected takes, source trims, FCPXML, scene timing, narration/subtitles, and an assembly guide. Set the Resolve timeline to the project's chosen frame rate before importing. CSV remains a timing reference; `timeline.fcpxml` is the rough-cut interchange document.

The FCPXML 1.10 generator has offline timing/path tests and its output was validated against Apple's published DTD. Blackmagic documents FCPXML timeline import, and Apple allows relative media URLs. This establishes a documented interchange format, not a verified live Resolve import on this host. Extract the complete kit, use File > Import > Timeline, relink its assets if asked, then inspect the timeline against the CSV. Missing or short visuals leave explicit gaps without moving later scenes. Source video audio is excluded; selected narration is separate. Music, SFX, effects, and final mixing remain in Resolve. [Blackmagic Editor's Guide](https://documents.blackmagicdesign.com/UserManuals/DaVinci-Resolve-18-Editors-Guide.pdf), [Apple document structure](https://developer.apple.com/documentation/professional-video-applications/creating-fcpxml-documents), [relative media URLs](https://developer.apple.com/documentation/professional-video-applications/media-rep).

An optional **experimental Studio helper**, `resolve/build_timeline.py`, uses `ImportMedia`, `CreateEmptyTimeline`, and `AppendToTimeline`. The documented positioned append accepts source-frame bounds, media type, track index, and timeline record frame. [Blackmagic API discussion](https://forum.blackmagicdesign.com/viewtopic.php?f=12&t=195379).

The helper reads exported `project.json` beside it. Running it without arguments prints the plan without connecting to Resolve. `--apply` uses an open Studio project already configured to the manifest's frame rate (24, 25, 30, 50, or 60 fps). It creates a separate bin and timeline for the plan revision and refuses a repeated import. Existing timelines and project settings are preserved. A failed run leaves its new partial result for inspection and blocks blind retries.

To investigate a failed import or a source-bound compatibility change, use a fresh empty Resolve project at the manifest's frame rate. Alternatively, finish the preserved partial timeline manually using the timing sheet. Changing a command-line option does not bypass the repeated-import check in the original project.

The helper uses explicitly selected image/video and narration takes; a blank selection falls back to the newest asset assigned to that scene. Selected assets may be reused in other scenes. It applies visual and narration source in-points. Video must match the project frame rate; short narration is allowed, while a visual trim beyond its source is rejected. Source audio, music, SFX, motion, transitions, subtitles and final render settings are completed manually. Set the intended project resolution before applying. Still duration and source end-frame semantics are checked against Resolve's actual returned clip durations. The `--end-frame-mode inclusive` compatibility option is available only for a build whose observed behavior requires it; no automatic retry changes that setting.

Each shot duration is independently rounded to the nearest whole frame before positions are accumulated. The helper, CSV timing sheet and SRT use the same convention, including fractional shot durations.

Every appended clip's timeline-absolute position and duration is checked, followed by saved-track readback. This detects source-rate, duration, and dropped-clip failures; it cannot certify the rendered visual or audio result. Watch the resulting timeline before exporting.

## Validation boundary

`python -m unittest discover -s tests -p test_resolve.py -v` exercises the helper with an injected Resolve stand-in: absolute timeline offsets, narration limits, untouched manual edits, repeat refusal, partial failure, source paths, duration mismatch, and post-save verification. With Node and the app dependencies installed, the suite also invokes the actual JavaScript CSV/SRT exporters and compares their fractional-shot boundaries with the Python helper. These are **offline contract tests**, not live Resolve tests. The user-side completion check is to import the sample, inspect all cuts and audio, export an MP4, and play that export outside Resolve.

The app's AI adapters and manual prompt exchange are separate from the Resolve adapter. They should retain project context while letting either subscribed assistant help plan, teach, and critique; no separately billed API or generation service is necessary for the manual first-film workflow.
