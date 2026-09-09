# AstraDaVinci — Executive Summary

**Prepared:** 9 September 2026 · **Version reviewed:** 0.2.0 · **Branch:** `main` @ `fc75d92`

---

## In one paragraph

AstraDaVinci is a personal, locally-run web app that teaches its user video editing *by having them actually finish videos*. It organises the whole pipeline — idea, script, shot list, media, editing handoff, review of the finished render, and YouTube publishing prep — and hands the heavy editing work to DaVinci Resolve. It is **built, working, and independently verified today**: all 66 automated tests pass, the production build is clean, and there are zero known vulnerabilities in shipped dependencies. It is genuinely ready for its intended user to attempt a real 60-second film.

**Status: Working software. One material unknown blocks confidence.**

---

## The verdict

| Question | Answer |
| --- | --- |
| Does it work? | Yes. Verified independently, not just claimed. |
| Is it finished for its stated scope? | Yes, for v0.2. |
| Is it safe to use? | Yes. Security posture is unusually strong for a personal tool. |
| Can it be handed to another engineer? | **Not easily.** See "The maintainability problem." |
| Is it a product? | Not yet. It is a personal tool, by design. |

---

## What I verified myself

I did not take the project's own documentation at its word. I re-ran everything:

| Check | Claimed | Actual |
| --- | --- | --- |
| Backend & storage tests | 47 pass | **47 pass** ✅ |
| Resolve helper tests | 17 pass | **17 pass** ✅ |
| Full browser workflows | 2 pass | **2 pass** ✅ |
| Production build | passes, ~282 KB | **passes, 282.13 KB** ✅ |
| Dependency vulnerabilities | zero | **zero** ✅ |

Every number in the project's own validation record was accurate. **That matters more than the numbers themselves** — it tells you the documentation can be trusted, which is rare and is a real asset here.

---

## The one big risk

> **The app's central promise — handing a finished edit plan to DaVinci Resolve — has never been tested against DaVinci Resolve.**

Resolve is not installed on the development machine. The handoff file format has been validated against Apple's published specification and has thorough offline tests, but no one has ever pressed "Import" in Resolve and watched what happened. The optional Studio automation script is tested entirely against a *simulated* Resolve.

This is not a hidden defect — the project documents it openly and repeatedly, which is to its credit. But it means the riskiest assumption in the product is also the only one that has not been exercised.

**Everything else is downstream of this.** If the handoff works, the product works. If it doesn't, the fix could be anywhere from a one-line format tweak to a rethink of the export strategy — and there is currently no way to know which.

**Recommendation:** Before any further feature work, install Resolve, export the sample project's kit, import it, and watch the timeline. This is a half-day task that converts the project's largest unknown into a known.

A second, smaller unknown: the Claude assistant integration has never been run against a signed-in Claude installation. The Codex integration has been verified live.

---

## The maintainability problem

The code works well but is written in a heavily compressed style — very long lines, minimal whitespace. Concretely: one line in the main interface file is **7,725 characters long**; one line in the stylesheet is **33,300 characters long**.

Why this matters commercially:

- **Code review is impractical.** Change-tracking tools show a single enormous line changing, revealing nothing about what actually changed.
- **A second engineer cannot realistically be added.** Onboarding cost is far higher than the modest size of the codebase (~275 KB of source) would suggest.
- **The author is the only person who can maintain this.** Currently a single contributor, three commits.

This is a deliberate stylistic choice, not sloppiness — the logic underneath is careful and well-structured. But it caps the project at "one person's tool" until addressed. Reformatting is low-risk and largely automatable.

---

## What's genuinely impressive

- **Data safety.** Atomic saves, checksums on every file, 50 revisions of history, automatic backups, single-writer locking, and full ZIP backup/restore. Losing work here would take real effort.
- **Security discipline.** Careful defenses against malicious archive imports, path traversal, and credential leakage. Assistant credentials never reach the browser; API-key overrides are actively stripped so the tool can never silently switch to paid billing.
- **Honesty as a design principle.** The app labels what it has actually verified versus what it merely believes. It refuses to display a fabricated "remaining usage" number. It won't claim to have inspected video it hasn't seen. This restraint is unusual and is the reason the documentation could be trusted above.
- **Zero recurring cost.** No paid APIs, no media generation services, no subscriptions beyond ones the user already holds.

---

## Decision points

| # | Decision | Recommendation |
| --- | --- | --- |
| 1 | Validate the Resolve handoff? | **Yes — do this first, before anything else.** Half a day. Converts the project's biggest unknown into a known. |
| 2 | Reformat the source for readability? | **Yes, if anyone else will ever touch this.** Largely automatable, low risk. |
| 3 | Add more features? | **Not yet.** Scope is complete for v0.2. Finish one real video first — that is the design's own stated success measure. |
| 4 | Make this multi-user / hosted? | **No, not without a rewrite.** It is deliberately single-user and loopback-only. There is no authentication layer to extend. Treat multi-user as a new product, not a next version. |
| 5 | Update dependencies? | **Soon, not urgently.** Zero vulnerabilities today, but several libraries are a full major version behind and the gap is widening. |

---

## Bottom line

This is a well-built, carefully-engineered personal tool that does what it set out to do. The engineering quality is above what the modest size would suggest, and its honesty about its own limits is a genuine strength.

It is held back by one untested assumption and one stylistic choice. Both are cheap to fix. Neither requires new features.

**The next milestone is not a feature. It is finishing a video.**
