# AstraDaVinci — Product Status Report

**Prepared:** 9 September 2026 · **Version:** 0.2.0 · **Branch:** `main` @ `fc75d92` · **Reviewer:** independent code + test audit

---

## 1. What the product is

A **single-user, locally-hosted web app** that helps a software developer with no filmmaking background learn video editing *by producing real videos*, using DaVinci Resolve as the actual editing environment.

The core loop, taken from the original brief:

> Learn a concept → apply it to my current video → review the result → automate repeatable work when useful.

The app is the **planning, organising, teaching, and review** layer. Resolve does the editing, colour, audio, and rendering. The app never renders or publishes anything itself — deliberately.

**Target user:** one person (the author), on Windows, using existing Claude and Codex subscriptions, with no new recurring costs.

---

## 2. Headline status

🟢 **Shipped and working.** The complete workflow runs end-to-end. Scope for v0.2 is complete.

🟡 **One unvalidated dependency.** The Resolve handoff — the product's central hinge — has never been tested against a live Resolve installation.

I re-ran every check independently rather than trusting the project's own validation record:

| Suite | Result |
| --- | --- |
| Backend, storage, archive, providers (Node) | **47 / 47 pass** |
| Resolve timeline helper (Python) | **17 / 17 pass** |
| Full user workflows (Playwright / Edge) | **2 / 2 pass** |
| TypeScript + production build | **clean**, 282 KB bundle (85 KB gzipped) |
| Production dependency vulnerabilities | **zero** |

**66 automated tests, all passing.** Every figure in the project's own `docs/VALIDATION.md` was accurate — the documentation is trustworthy.

---

## 3. Original brief vs. delivered

Mapping `PROMPT.md` against what actually exists:

### "First working version" acceptance criteria

| Requirement | Status | Notes |
| --- | --- | --- |
| Save and reopen projects reliably | ✅ **Done** | Atomic writes, `.bak` retention, 50-revision history, single-writer lock. Heavily tested. |
| Edit and reorder scenes | ✅ **Done** | Full scene CRUD, reordering, per-scene status. |
| Track assets and missing requirements | ✅ **Done** | Import with signature + checksum verification, 24 automated readiness checks. |
| Useful lessons for the sample video | ✅ **Done** | 8 lessons across Edit, Story, Fairlight, Color, Fusion, Deliver — each with why / steps / expected result / exercise / self-check. |
| One verified AI integration + manual fallback | ✅ **Done** | Codex verified live via its CLI. Manual copy/paste exchange always available. |
| Tested Resolve handoff for the installed version/edition | 🟡 **Partial** | FCPXML validated against Apple's DTD with thorough offline tests — **but never imported into Resolve.** See §5. |

### Core product experience (brief §1–6)

| Area | Status | Notes |
| --- | --- | --- |
| 1. Project workspace | ✅ Complete | Brief, duration, audience, style, aspect ratio, fps (24/25/30/50/60). |
| 2. Story & scene planning | ✅ Complete | Premise, beats, narration, shot list, camera, audio notes, per-scene production status, reusable character/style references. |
| 3. Asset management | ✅ Complete | Images, video, narration, music, SFX. Source/licence/prompt notes. Optional FFprobe inspection for duration, dimensions, codec, frame rate. |
| 4. Learning inside the project | ✅ Complete | Lessons attach to the *next real editing task*. Skills tracked separately from production progress — matching the brief's explicit request. |
| 5. Resolve assistance & automation | 🟡 Partial | FCPXML rough cut + CSV timing + SRT captions + optional Studio Python helper. All logic verified offline; **none verified against live Resolve.** |
| 6. Review & iteration | 🟡 Partial | Timestamped review notes against the real render, resolution tracking, 24 readiness checks. **But no media is sent to AI** — critique is text-only, based on your description of what you saw. |

**Correctly deferred** (as the brief instructed): multi-agent orchestration, autonomous publishing, generative video pipelines. None present. Good scope discipline.

---

## 4. The user journey, feature by feature

Every step below is implemented and covered by an automated test.

1. **Create a project** → or start from the seeded sample, *"The last garden on Mars"* — a 60-second, ten-shot practice film with original procedurally-generated PNG artwork and a full narration script. No API key or paid generator needed.
2. **Plan the story** → scenes with duration, purpose, narration, visual prompt, camera movement, audio notes, status.
3. **Import media** → drag in images/video/audio. Files are signature-checked, checksummed, and optionally probed for duration/codec/fps.
4. **Choose takes** → pick the exact visual and narration file per scene, with source in-points, so the handoff stays stable as you add versions.
5. **Learn while doing** → lessons bind to the scene you're working on.
6. **Ask an assistant** → Codex or Claude via their CLIs, using your existing subscription. Same project context either way. Scene-plan proposals get a diff-style preview before you apply them.
7. **Export the kit** → one ZIP containing media, FCPXML rough cut, timing CSV, draft captions, script, Resolve guide, review sheet, YouTube worksheet, and the optional Python helper.
8. **Edit in Resolve** → manual work, guided by `START-HERE.md`.
9. **Review the real render** → import the exported MP4 back in, watch it, add timestamped fixes, track resolution. Selecting a *different* render resets the viewing checks — a nice touch that prevents stale sign-offs.
10. **Prepare release** → title, description, chapters, tags, thumbnail, visibility. Upload manually in YouTube Studio, then record the URL.
11. **Back up** → full ZIP restore into a new project, or roll back to any of 50 saved revisions.

---

## 5. Risks

### 🔴 R1 — The Resolve handoff is unproven *(highest priority)*

The product's entire value chain runs through one step: *export a kit → import it into Resolve → get a working rough cut*. That step has never been executed.

- Resolve is not installed on the development machine.
- The FCPXML passes Apple's published DTD and has thorough offline tests for timing, paths, escaping, trims, and gap handling.
- The optional Studio Python helper is tested against an *injected fake* Resolve object — 17 tests, zero live runs.

**Impact if wrong:** could range from a trivial format tweak to rethinking the export strategy. There is currently no way to estimate which.

**Mitigation:** install Resolve, export the sample kit, import `timeline.fcpxml`, inspect all ten shots against `timeline.csv`, render, and watch. Roughly half a day. This is the single highest-value action available.

### 🟠 R2 — Claude integration unverified live

Codex works (verified live). Claude Code isn't installed on the host, so its adapter has never run against a real signed-in session. The code paths and guards are tested; the live handshake is not.

**Mitigation:** install Claude Code, sign in, run one small task. Under an hour.

### 🟠 R3 — Single maintainer, hard-to-read source

One contributor, three commits. The source is written in a heavily compressed style that makes review and onboarding costly (details in the SWE report). Practically, no one else can pick this up as it stands.

### 🟡 R4 — Review loop is text-only

The brief asked for feedback on "notes, screenshots, or exported media." The app deliberately sends *no* image, audio, or video bytes to assistants — so critique quality depends on how well the user describes what they saw. This is honestly documented, but it is a real gap against the original intent and a natural candidate for v0.3.

### 🟡 R5 — Dependencies drifting

Zero vulnerabilities today, but several libraries are a full major version behind (Zod 3→4, Vite 7→8, TypeScript 5→7, Lucide 0.468→1.43, Archiver 7→8). Not urgent; will get harder the longer it waits.

### 🟢 R6 — Test artifacts accumulating

14 stale `data/browser-check-*` directories, ~102 MB. Untracked by Git, so harmless, but it grows with every browser test run. Trivial cleanup.

---

## 6. What this product deliberately does *not* do

Worth stating plainly, because each is a considered choice rather than a gap:

- ❌ Does not render video (Resolve does)
- ❌ Does not upload to YouTube (you do, manually)
- ❌ Does not generate images, video, or speech
- ❌ Does not send media files to AI — text and metadata only
- ❌ Does not connect to Resolve's native AI assistant / MCP service
- ❌ Does not support multiple users, remote access, or authentication — loopback-only by design
- ❌ Does not use paid APIs or silently fall back to billed usage

---

## 7. Recommended roadmap

### Now — validation, not features

1. **Live Resolve import test.** Highest-value action available. *(~half a day)*
2. **Finish one real 60-second video end-to-end.** This is the product's own stated success measure — *"whether the app helps me complete videos and gain editing skills, not how many features it contains."* Everything else is speculation until this happens.
3. **Verify the Claude adapter live.** *(~1 hour)*

### Next — durability

4. Reformat the source so a second person can read it *(see SWE report)*
5. Dependency major-version upgrades
6. Clean up test-artifact accumulation

### Later — genuine v0.3 candidates

7. **Media-aware review** — closing the R4 gap; the most valuable remaining feature from the original brief
8. **Resolve native MCP integration** — Resolve 21.1 ships one; the feasibility notes flag it as a future option pending protocol inspection
9. More lessons, driven by whatever the first real video actually exposes as gaps

---

## 8. Summary

| Dimension | Assessment |
| --- | --- |
| **Scope completeness (v0.2)** | 🟢 Complete |
| **Quality & test coverage** | 🟢 Strong — 66 passing tests, verified independently |
| **Data safety** | 🟢 Excellent |
| **Security** | 🟢 Strong for its threat model |
| **Documentation honesty** | 🟢 Exceptional — every claim checked out |
| **Core assumption validated** | 🔴 **No — Resolve handoff untested** |
| **Maintainability by others** | 🔴 Poor |
| **Ready for its user** | 🟢 Yes |

**The product is built. The next milestone is proving it works in the real world, not adding to it.**
