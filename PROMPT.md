# DaVinci Resolve learning and video production app — build prompt

Act as my product engineer and DaVinci Resolve learning partner. Design and build a personal web app that helps me learn video editing by producing real videos, while making extensive, practical use of my existing Claude Max and Codex subscription with 20x usage.

## My context

I have a software development background but am a beginner at video editing and filmmaking. I want to create short, story-driven, AI-assisted animated videos for YouTube, initially 60–180 seconds long.

DaVinci Resolve will be my main editing, compositing, audio, and rendering environment. The web app should guide my learning, organize production, and progressively automate repetitive work.

Assume a single-user application running locally on Windows. Minimize additional recurring costs.

## Primary outcome

Help me finish my first 60-second video while understanding the creative and technical decisions behind it. Then help me produce better videos with increasing independence and automation.

The central learning loop should be:
Learn a concept → apply it to my current video → review the result → automate repeatable work when useful.

Learning and production should happen together. Do not require me to complete a long course before making anything.

## Verify the foundations

Before choosing integrations, check current official documentation and record sources and verification dates:

- Current stable DaVinci Resolve release, relevant AI features, and whether the reported “agent mode” actually exists.
- Free versus Studio requirements, Windows compatibility, and documented scripting capabilities.
- Which operations are available through Python/Lua, Fusion, supported interchange formats, or manual workflows.
- How my existing Claude and Codex subscriptions can support both building the app and powering workflows inside it.
- Supported local integration options, including Codex App Server/SDK/CLI and Claude Code/Agent SDK where applicable.

Treat claims in earlier discussions as hypotheses. Do not assume every UI feature has a scripting API, that headless rendering is available in my setup, or that my subscriptions include arbitrary API calls, image generation, video generation, or speech generation.

## Subscription strategy

Make getting value from both subscriptions a core architectural requirement.

- Prefer documented subscription-authenticated integrations where supported.
- Let me choose Claude or Codex for a task and preserve project context when switching.
- Propose sensible default roles for each, without hardcoding assumptions about which model is better.
- Use shared project files, reusable instructions, and structured outputs to reduce repeated context entry.
- Provide copy/export/import workflows when direct integration is unavailable.
- Show actual connection status and usage information when available; label unknown limits honestly.
- Support cancellation, bounded retries, and resuming interrupted work.
- Keep separately billed APIs and media services optional and clearly labeled. Do not silently switch to paid usage.

Optimize for useful completed work, not consuming tokens or running unnecessary agent loops.

## Core product experience

### 1. Project workspace

Create a project from an idea, target duration, audience, visual style, and aspect ratio. Track its script, scenes, assets, editing tasks, lessons, and exports.

### 2. Story and scene planning

Help develop a premise, story beats, narration, and an editable shot list. Each scene should capture duration, narrative purpose, visual description, asset prompts, camera movement, audio needs, and production status. Maintain reusable character and style references.

### 3. Asset management

Import and preview images, clips, narration, music, and sound effects. Associate assets with scenes and record prompts, versions, source/license notes, and missing items. Support externally generated and user-created assets so the workflow remains useful without paid generation services.

### 4. Learning inside the project

Attach short lessons to the next real editing task. For example:
“This scene needs a slow push-in. Learn keyframes, then apply them here.”

Each lesson should explain why the technique matters, give steps appropriate to my Resolve version, describe the expected result, and include a small practice task. Track demonstrated skills separately from production progress.

### 5. Resolve assistance and automation

Guide manual editing first where understanding matters. Add verified automation for repetitive operations such as organizing media, creating bins, assembling a rough timeline, and preparing renders.

Let me inspect the planned changes. Preserve manual edits and avoid duplicating clips when an operation is retried. Provide actionable instructions when a feature cannot be automated.

### 6. Review and iteration

Accept notes, screenshots, or exported media where the selected provider supports them. Give specific feedback on storytelling, pacing, continuity, readability, and audio. Tie suggestions to scenes or timecodes where evidence permits. Explain what was actually inspected.

## Architecture

Use a browser interface with a local backend or companion process for filesystem access, supported AI integrations, and Resolve communication. Keep credentials out of the browser.

Choose the simplest maintainable stack after inspecting the repository. Prefer local storage and portable project folders.

Use a versioned, validated project manifest as the production source of truth. AI should propose structured plans; deterministic application code should validate and execute supported operations.

Keep AI providers and Resolve integration behind replaceable adapters. Include clear errors, job status, logs, and recovery from disconnected services. Clearly distinguish demonstrations from working integrations.

## First working version

Build one complete workflow:
Create project → edit script and shot list → import assets → follow contextual lessons → assemble in Resolve → export a finished video.

Use a sample 60-second story with approximately 8–12 shots. Still images with simple movement and recorded narration are acceptable for the first video.

The first version must:

- Save and reopen projects reliably.
- Support editing and reordering scenes.
- Track assets and missing requirements.
- Provide useful lessons for completing the sample video.
- Demonstrate one verified AI integration with a working manual fallback.
- Provide a tested Resolve handoff appropriate to the installed version and edition.

Defer elaborate multi-agent orchestration, autonomous publishing, and advanced generative-video pipelines until this workflow works.

## How to proceed

Inspect the existing repository and available local setup. Ask only questions that materially block progress; state reasonable assumptions for everything else.

Give a concise feasibility summary, recommended architecture, and phased implementation plan. Then implement the first working version rather than stopping at a proposal.

Validate persistence, the main user workflow, provider failure handling, and the Resolve handoff. Distinguish what was tested locally from what still requires my Resolve installation or account authentication.

Deliver the runnable app, setup instructions, a sample project, and a clear walkthrough for finishing my first video.

Measure success by whether the app helps me complete videos and gain editing skills—not by how many features or agents it contains.
