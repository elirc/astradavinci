# AstraDaVinci — Learning Backlog: 25 User Stories

**Created:** 9 September 2026 · **Base version:** 0.2.0 @ `fc75d92`

A curated backlog of 25 user stories designed to **teach web development** while genuinely improving this application. Every story is grounded in the real codebase — real file paths, real current behaviour, real gaps.

> **These are specifications, not code.** Nothing here has been built. Each story ships with a full implementation plan so you can pick one up and start.

---

## How to use this backlog

Each story follows the same template:

| Section | Purpose |
| --- | --- |
| **Story** | The user-facing goal, in standard form |
| **Why this one** | What it teaches, tied to this codebase's actual state |
| **Acceptance criteria** | Checklist that defines "done" |
| **Implementation plan** | Ordered steps with file paths and code sketches |
| **Testing** | How to prove it works |
| **Pitfalls** | Where people usually get this wrong |
| **Concepts to read up on** | Terms to search when you get stuck |

Difficulty legend:

| Badge | Tier | Typical effort | What it demands |
| --- | --- | --- | --- |
| ⭐ | **Foundation** | 2–6 hours | One concept, mostly additive, low blast radius |
| ⭐⭐ | **Intermediate** | 1–2 days | Multiple files, some redesign, real trade-offs |
| ⭐⭐⭐ | **Advanced** | 2–5 days | Architectural change, new dependency, careful migration |
| ⭐⭐⭐⭐ | **Expert** | 1–2 weeks | Distributed/systems thinking, security-sensitive, hard to reverse |

---

## The 25 stories

### ⭐ Tier 1 — Foundation → [`user-stories/TIER-1-FOUNDATION.md`](user-stories/TIER-1-FOUNDATION.md)

| # | Story | Concepts taught |
| --- | --- | --- |
| **US-01** | Format the entire codebase automatically | Prettier, EditorConfig, `.git-blame-ignore-revs`, CI gates |
| **US-02** | Catch bugs before they run | ESLint flat config, typescript-eslint, react-hooks rules |
| **US-03** | Let the workspace follow the system theme | CSS custom properties, `prefers-color-scheme`, design tokens |
| **US-04** | Announce status messages to screen readers | ARIA live regions, roles, focus management |
| **US-05** | Show honest loading, empty, and error states | UI state machines, skeleton screens, React composition |
| **US-06** | Discover every keyboard shortcut | Global key handling, focus traps, modal dialogs, `<dialog>` |
| **US-07** | Stop re-downloading data that has not changed | ETags, `304 Not Modified`, `Cache-Control`, conditional requests |

### ⭐⭐ Tier 2 — Intermediate → [`user-stories/TIER-2-INTERMEDIATE.md`](user-stories/TIER-2-INTERMEDIATE.md)

| # | Story | Concepts taught |
| --- | --- | --- |
| **US-08** | See AI task progress the instant it changes | Server-Sent Events, streaming HTTP, `EventSource`, reconnection |
| **US-09** | Reorder scenes by dragging them | Pointer events, drag-and-drop, accessible alternatives, optimistic UI |
| **US-10** | Trust the interface the way we trust the server | Vitest, React Testing Library, user-centric queries, MSW |
| **US-11** | Scrub to the middle of a long video instantly | HTTP Range requests, `206 Partial Content`, streaming |
| **US-12** | Undo a mistake without reloading | Command pattern, `useReducer`, immutable history |
| **US-13** | Find any scene or asset instantly, and share the link | Debouncing, `URLSearchParams`, deep linking, derived state |
| **US-14** | Verify a 2 GB file without freezing the browser | Web Workers, `postMessage`, transferables, `SubtleCrypto` |

### ⭐⭐⭐ Tier 3 — Advanced → [`user-stories/TIER-3-ADVANCED.md`](user-stories/TIER-3-ADVANCED.md)

| # | Story | Concepts taught |
| --- | --- | --- |
| **US-15** | Record narration without leaving the app | `MediaRecorder`, `getUserMedia`, Web Audio API, Canvas |
| **US-16** | Scroll 500 assets without dropping a frame | List virtualization, performance profiling, `IntersectionObserver` |
| **US-17** | Open the workspace with the network off | Service workers, cache strategies, PWA manifest, update flows |
| **US-18** | Query projects instead of scanning files | SQLite, relational modelling, transactions, migration runners |
| **US-19** | Never let the API and the client drift apart | OpenAPI 3.1, Zod→JSON Schema, code generation, contract tests |
| **US-20** | Explain what the server actually did | Structured logging, correlation IDs, `Server-Timing`, metrics |
| **US-21** | Load only the code the current view needs | `React.lazy`, `Suspense`, dynamic `import()`, bundle budgets |

### ⭐⭐⭐⭐ Tier 4 — Expert → [`user-stories/TIER-4-EXPERT.md`](user-stories/TIER-4-EXPERT.md)

| # | Story | Concepts taught |
| --- | --- | --- |
| **US-22** | Edit the same project from two windows at once | CRDTs, Yjs, WebSocket protocols, awareness, persistence |
| **US-23** | Prove the archive parser cannot be broken | Property-based testing, fuzzing, invariants, security testing |
| **US-24** | Share the workspace with a collaborator safely | Argon2, sessions, httpOnly cookies, CSRF tokens, RBAC |
| **US-25** | Catch visual and accessibility regressions automatically | Screenshot diffing, `axe-core`, deterministic rendering, CI gating |

---

## Suggested learning paths

You do not have to go in order. Pick the track that matches what you want to learn.

### Track A — "Make this maintainable" *(recommended first)*
`US-01` → `US-02` → `US-10` → `US-05` → `US-21`

Addresses the real findings from the engineering review. US-01 in particular unblocks everything else — the codebase is currently written in a minified style that makes review and merging impractical.

### Track B — "Learn the browser platform"
`US-03` → `US-06` → `US-09` → `US-14` → `US-15` → `US-17`

Media APIs, workers, service workers, pointer events. The most *fun* track, and the most directly useful to a video app.

### Track C — "Learn HTTP and the network properly"
`US-07` → `US-11` → `US-08` → `US-20` → `US-19`

Caching, range requests, streaming, observability, contracts. This is the track that separates people who "use fetch" from people who understand the protocol.

### Track D — "Learn data and persistence"
`US-12` → `US-18` → `US-22`

From in-memory undo, to a real database, to conflict-free distributed state. Steepest curve, deepest payoff.

### Track E — "Learn to build things that stay correct"
`US-10` → `US-23` → `US-25` → `US-24`

Testing philosophy from component tests through fuzzing to security. `US-23` is unusually well-suited to this codebase — `server/archive.mjs` is already the most adversarially-designed module in the repo.

---

## Dependency graph

Stories that genuinely require another to land first:

```
US-01 (format) ──┬──> US-02 (lint)
                 ├──> US-10 (component tests)
                 └──> US-21 (code splitting)

US-05 (UI states) ──> US-16 (virtualization)
US-10 (tests) ──────> US-25 (visual + a11y CI)
US-08 (SSE) ────────> US-22 (CRDT collaboration)
US-18 (SQLite) ─────> US-24 (multi-user auth)
US-04 (live regions) ─> US-25 (a11y CI)
```

Everything else is independent and can be picked up in any order.

---

## Coverage map

What this backlog deliberately exercises, and where the current codebase stands:

| Web development area | Current state | Covered by |
| --- | --- | --- |
| Code formatting & linting | ❌ None configured | US-01, US-02 |
| CSS architecture & theming | ⚠️ Minified single-line CSS | US-03 |
| Accessibility | ⚠️ Partial (`Field.tsx` does ARIA well) | US-04, US-06, US-25 |
| UI state modelling | ⚠️ Ad-hoc booleans | US-05, US-12 |
| Frontend testing | ❌ Zero component tests | US-10, US-25 |
| HTTP caching | ❌ `no-store` everywhere | US-07 |
| Streaming & range requests | ⚠️ `sendFile` only | US-11 |
| Real-time / push | ⚠️ 3.5 s polling | US-08, US-22 |
| Concurrency & workers | ❌ Main thread only | US-14 |
| Media APIs | ⚠️ Playback only | US-15 |
| Rendering performance | ❌ Unmeasured | US-16, US-21 |
| Offline / PWA | ❌ None | US-17 |
| Databases & migrations | ⚠️ JSON files | US-18 |
| API contracts | ⚠️ Zod server-side only | US-19 |
| Observability | ⚠️ `console.error` | US-20 |
| Distributed state | ❌ None | US-22 |
| Security testing | ⚠️ Good defenses, example-based tests | US-23 |
| AuthN / AuthZ | ❌ None (by design) | US-24 |
| URL as state | ❌ No routing | US-13 |
| Drag & drop | ❌ Arrow buttons only | US-09 |

---

## Deliberately not covered

Worth knowing these exist, but they don't fit this app:

- **Server-side rendering / hydration** — meaningless for a loopback single-user tool
- **GraphQL** — the REST surface is 22 endpoints and stable; GraphQL would be pure ceremony here
- **Internationalization (i18n)** — single-user, single-language by design. If you want the practice, `react-intl` over `server/lessons.mjs` is a decent exercise
- **Horizontal scaling, load balancing, container orchestration** — this is one process on one laptop
- **OAuth / third-party identity** — US-24 covers local auth, which is the appropriate scope
- **Edge functions / CDN** — no deployment target

---

## A note on scope discipline

The original project brief closes with this:

> *Measure success by whether the app helps me complete videos and gain editing skills — not by how many features it contains.*

That still holds. This backlog exists to **teach web development**, and its stories are real improvements — but none of them are more important than the two things the engineering review flagged:

1. Testing the Resolve handoff against a live Resolve installation
2. Finishing one actual video end-to-end

Do those first. Then come back and pick a track.
