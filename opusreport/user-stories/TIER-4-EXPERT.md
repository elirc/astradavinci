# Tier 4 — Expert ⭐⭐⭐⭐

Four stories, 1–2 weeks each. Distributed systems thinking, security-sensitive work, and changes that are hard to reverse. Attempt these after the earlier tiers — each one assumes comfort with the codebase.

**Back to** [the backlog index](../USER-STORIES.md) · **Previous:** [Tier 3](TIER-3-ADVANCED.md)

---

## US-22 — Edit the same project from two windows at once

| | |
| --- | --- |
| **Difficulty** | ⭐⭐⭐⭐ Expert |
| **Effort** | ~2 weeks |
| **Concepts** | CRDTs, Yjs, WebSocket protocols, awareness, operational transform, eventual consistency |
| **Touches** | new `server/collab.mjs`, new `src/collab.ts`, `server/index.mjs`, `src/App.tsx`, `server/store.mjs` |
| **Depends on** | US-08, US-12 |

### Story

> As someone with the shot list open on a second monitor while editing in Resolve, I want both windows to stay in sync automatically, so that I never lose work to a "this project changed in another tab" error.

### Why this one

The app currently *detects* concurrent editing and refuses:

```js
if (p.revision !== old.revision) throw new AppError('This project changed in another tab. Reload it before saving.', 409);
```

That is correct and safe — last-writer-wins would silently destroy work. But it means two windows cannot usefully coexist, which is a real workflow problem for a dual-monitor editing setup.

This teaches **conflict-free replicated data types**, one of the most genuinely difficult and rewarding topics in distributed systems. The insight: instead of detecting conflicts and rejecting, design a data structure where concurrent edits *cannot* conflict.

> ⚠️ **Attempt this only after you understand `server/store.mjs` thoroughly.** It rewrites how the project's source of truth works. Build it behind a feature flag and keep the existing revision-based path intact.

### Acceptance criteria

- [ ] Two browser windows edit the same project with changes appearing within ~200 ms
- [ ] Concurrent edits to *different* scenes both survive
- [ ] Concurrent edits to the *same* text field converge to an identical result in both windows
- [ ] Offline edits merge correctly on reconnection
- [ ] Presence indicators show who is editing which scene
- [ ] The CRDT state persists and survives a server restart
- [ ] Document size stays bounded — garbage collection is configured
- [ ] Falls back to the existing revision-locking model if collaboration is disabled

### Implementation plan

**1. Understand why CRDTs, not locking.** Three approaches to concurrent edits:

| Approach | Behaviour | Trade-off |
| --- | --- | --- |
| **Pessimistic locking** | One editor at a time | Simple, blocks legitimate work |
| **Optimistic + reject** *(current)* | Detect and 409 | Safe, forces manual reconciliation |
| **Operational Transform** | Transform ops against concurrent ops | Powerful; notoriously hard to get right |
| **CRDT** | Data structure converges by construction | Larger metadata; correct by design |

Yjs is a mature, well-tested CRDT implementation. Use it — do not write your own. Writing one is a research project.

**2. Map the project onto Yjs types.** This mapping is the core design work:

```ts
const doc = new Y.Doc();

const meta   = doc.getMap('meta');        // title, idea, fps, aspectRatio
const scenes = doc.getArray('scenes');    // Y.Array of Y.Map — order is CRDT-managed
const notes  = doc.getMap('reviewNotes');

// Each scene is a Y.Map; its text fields are Y.Text for character-level merging
const scene = new Y.Map();
scene.set('title', new Y.Text('Opening shot'));
scene.set('narration', new Y.Text('Mars had been silent...'));
scene.set('duration', 6);                 // plain number: last-writer-wins is fine
```

The key decisions:

- **`Y.Text` for prose** — two people typing in the same narration merge character by character
- **Plain values for scalars** — `duration: 6`; last-writer-wins is the correct semantic
- **`Y.Array` for scene order** — handles concurrent insert/reorder without duplication
- **Assets stay outside the CRDT** — they are server-owned file identities, already immutable

**3. Do not put assets in the CRDT.** `server/store.mjs` explicitly guards this:

```js
const fileIdentity = assets => assets.map(({ sceneId, source, license, prompt, ...rest }) => rest);
if (JSON.stringify(fileIdentity(p.assets)) !== JSON.stringify(fileIdentity(old.assets)))
  throw new AppError('Use the asset import controls to change files.');
```

File identity is server-authoritative and must remain so. Only `sceneId`, `source`, `license`, and `prompt` are user-editable — put *those* in the CRDT, keyed by asset ID.

**4. Build the WebSocket sync server.** Start from `y-websocket`'s protocol rather than inventing one:

```js
import { WebSocketServer } from 'ws';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';

const documents = new Map();   // projectId -> { doc, awareness, connections }
```

Attach to the existing HTTP server in `server/index.mjs` via the `upgrade` event so it shares the port and the loopback binding.

**Critically: apply the same origin checks to the upgrade request.** WebSocket handshakes are *not* subject to CORS, and the existing middleware in `app.mjs` will not run for them. This is a real security trap:

```js
server.on('upgrade', (request, socket, head) => {
  const host = request.headers.host || '';
  const origin = request.headers.origin;
  if (!/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/.test(host) || (origin && origin !== `http://${host}`)) {
    socket.destroy();
    return;
  }
  // ... proceed
});
```

**5. Persist the document.** Yjs updates are binary deltas. Store them, and periodically compact:

```js
doc.on('update', (update, origin) => {
  pendingUpdates.push(update);
  scheduleFlush(projectId);        // debounce ~2s
});

// On flush: append updates to data/projects/<id>/collab.bin
// Periodically: Y.encodeStateAsUpdate(doc) to compact the log
```

On load, replay the log into a fresh `Y.Doc`.

**6. Bridge CRDT state to the existing manifest.** This is the hardest integration point. The rest of the app — export, readiness, FCPXML, the Python helper — all consume the validated JSON manifest. So:

```js
// On a debounced interval, materialise the CRDT into the manifest
const snapshot = { ...doc.toJSON(), assets: currentAssets, schemaVersion: 2 };
const validated = normalizeProject(snapshot);   // Zod still enforces meaning
await store.save(projectId, validated);
```

Keep `server/schema.mjs` as the validation authority. The CRDT guarantees *convergence*; Zod guarantees *validity*. Both are needed — a CRDT will happily converge on a scene with a negative duration.

**7. Add awareness (presence).** Yjs's awareness protocol is separate from document state and is not persisted:

```ts
awareness.setLocalStateField('user', {
  name: 'This window',
  color: '#e7bc6a',
  sceneId: currentSceneId,
});
```

Render a small indicator on the scene another window is viewing.

**8. Configure garbage collection.** A CRDT accumulates tombstones for deleted content. Without GC, a heavily edited document grows without bound:

```js
const doc = new Y.Doc({ gc: true });
```

Note that GC is incompatible with full version history in Yjs — you cannot have both. The server already keeps 50 revisions, so let the store own history and let the CRDT own live state.

**9. Feature-flag it.** `ASTRA_COLLAB=1`. Default off. The revision-locking path must keep working untouched.

### Testing

- Two windows, edit different scenes simultaneously — both persist
- Two windows, type into the same narration field simultaneously — both converge to identical text
- Disconnect one window (DevTools → Network → Offline), edit both, reconnect — verify merge
- Restart the server — document state survives
- Edit for an extended session; confirm the persisted document does not grow unboundedly
- Confirm a cross-origin WebSocket upgrade is rejected
- Confirm all 47 existing server tests still pass with the flag off

### Pitfalls

- **Never let the CRDT bypass Zod.** Convergent nonsense is still nonsense.
- Yjs documents are binary. Do not attempt to store them as JSON.
- The `origin` parameter in `doc.on('update', (update, origin))` distinguishes local from remote changes. Getting this wrong causes infinite echo loops.
- React integration needs care — Yjs mutates in place. Use `y-react` or subscribe to `observeDeep` and force a re-render with a version counter.
- Two windows on the *same machine* also both hold the app lock from `server/instance.mjs`. That lock is per *process*, not per tab, so it is fine — but re-read `instance.mjs` to confirm your mental model.

### Concepts to read up on

`CRDT` · `operational transform` · `eventual consistency` · `Yjs` · `Y.Text vs Y.Map vs Y.Array` · `awareness protocol` · `vector clocks` · `tombstones and garbage collection` · `WebSocket upgrade security`

---

## US-23 — Prove the archive parser cannot be broken

| | |
| --- | --- |
| **Difficulty** | ⭐⭐⭐⭐ Expert |
| **Effort** | ~1 week |
| **Concepts** | Property-based testing, fuzzing, invariants, shrinking, corpus management, security testing |
| **Touches** | new `tests/archive.property.test.mjs`, new `tests/fuzz/`, `package.json`, CI |
| **Depends on** | — |

### Story

> As the person whose project files this code protects, I want the archive parser tested against inputs no human would think to write, so that a malformed or malicious ZIP can never corrupt or escape the data directory.

### Why this one

`server/archive.mjs` is the most security-sensitive code in the repo — it parses untrusted binary input and writes to the filesystem. It is also already the most carefully written module, defending against path traversal, symlinks, Windows reserved names, case collisions, zip bombs, and declared-size lies.

Its tests are **example-based**: each known attack has a test. That proves the defenses work against *attacks someone thought of*. Property-based testing proves invariants hold across *inputs nobody thought of* — a categorically stronger guarantee.

This is the best story in the backlog for learning testing philosophy, because the target code is genuinely worth protecting.

### Acceptance criteria

- [ ] Property tests generate thousands of malformed archives per run
- [ ] Invariants hold for every generated input
- [ ] A fuzzing harness runs against a seed corpus
- [ ] Any crash reproduces as a minimal, committed regression test
- [ ] No input causes an unhandled rejection, an escape from `.staging`, or unbounded memory growth
- [ ] Property tests run in CI within a fixed time budget
- [ ] Findings documented — including "no bugs found," which is a valid outcome

### Implementation plan

**1. Install fast-check:**

```bash
npm.cmd install --save-dev fast-check
```

**2. State the invariants.** This is the intellectual work — everything else is mechanics. For `importArchive`, regardless of input:

| # | Invariant |
| --- | --- |
| I1 | It either returns a valid project or throws an `AppError`. Never anything else. |
| I2 | No file is ever written outside `<dataRoot>/.staging/restore-*` before commit. |
| I3 | On any failure, no `.staging` directory remains. |
| I4 | No existing project is modified, regardless of outcome. |
| I5 | Peak memory stays bounded relative to declared entry sizes. |
| I6 | It always terminates — no infinite loop on crafted input. |
| I7 | A successful import's assets match their manifest checksums exactly. |

Invariants I1–I4 are the security-critical ones.

**3. Build ZIP generators.** Generate *structurally plausible but semantically hostile* archives — random bytes are almost always rejected at the header and teach nothing:

```js
import fc from 'fast-check';

const hostileName = fc.oneof(
  fc.constant('../escape.png'),
  fc.constant('..\\escape.png'),
  fc.constant('/absolute.png'),
  fc.constant('assets/../../escape.png'),
  fc.constant('assets/CON.png'),
  fc.constant('assets/trailing .png'),
  fc.constant('assets/trailing.png.'),
  fc.constant('assets/\0null.png'),
  fc.constant('assets/' + 'a'.repeat(500) + '.png'),
  fc.constant('ASSETS/Shot.PNG'),                  // case collision
  fc.string({ minLength: 1, maxLength: 60 }),
  fc.unicodeString({ minLength: 1, maxLength: 60 }),
);

const archiveSpec = fc.record({
  entries: fc.array(fc.record({
    name: hostileName,
    declaredSize: fc.integer({ min: -1, max: 2 ** 34 }),   // includes lies and overflow
    actualBytes: fc.uint8Array({ maxLength: 4096 }),
    isDirectory: fc.boolean(),
    externalAttributes: fc.integer({ min: 0, max: 0xffffffff }),   // symlink/special bits
    encrypted: fc.boolean(),
  }), { maxLength: 30 }),
  manifest: fc.oneof(
    fc.constant(null),
    fc.constant('not json'),
    fc.json(),
    validManifestArbitrary,
  ),
});
```

Note `declaredSize` deliberately includes negatives and values beyond `Number.MAX_SAFE_INTEGER` — `indexEntries` already checks `Number.isSafeInteger`, and this proves it.

**4. Write a low-level ZIP writer.** `archiver` produces *valid* archives; you need to write deliberately invalid ones — mismatched declared vs actual sizes, bad CRCs, a central directory disagreeing with local headers. Write the byte structures manually. This is a day of work and teaches the ZIP format properly.

**5. Assert invariants, not outputs:**

```js
test('importArchive never escapes the staging directory', async () => {
  await fc.assert(
    fc.asyncProperty(archiveSpec, async spec => {
      const dataRoot = await makeTempStore();
      const before = await snapshotTree(dataRoot);
      const zipPath = await writeHostileZip(spec);

      try {
        await importArchive(store, zipPath);
      } catch (error) {
        // I1: only AppError is acceptable
        if (!(error instanceof AppError)) throw error;
      }

      const after = await snapshotTree(dataRoot);
      // I2 + I4: only new project dirs may appear; nothing else changed
      assert.ok(onlyAddedProjectDirectories(before, after));
      // I3: no staging remains
      assert.equal((await listStaging(dataRoot)).length, 0);
    }),
    { numRuns: 500 },
  );
});
```

**6. Let shrinking work for you.** When fast-check finds a failure it automatically minimises the input. A 30-entry archive that fails reduces to the one entry that matters — often a one-line reproduction. This is the feature that makes property testing practical.

**7. Commit every finding as a regression test.** A shrunk counterexample becomes a permanent example-based test in `tests/server.test.mjs`, alongside the existing attack tests.

**8. Add continuous fuzzing.** Property testing explores randomly; fuzzing is coverage-guided:

```js
// tests/fuzz/archive-fuzz.mjs — run with a time budget
// Seed corpus: tests/fuzz/corpus/ containing valid + known-bad archives
// Mutate: flip bytes, truncate, splice headers, duplicate central directory entries
```

Run for a fixed duration nightly rather than on every push.

**9. Apply the same treatment to other parsers.** Once the technique is clear, `signature()` in `server/media.mjs` is an excellent second target — it parses JPEG, PNG, WebP, and BMP headers by hand, including a JPEG marker-walking loop that is a natural place for an infinite loop on crafted input:

```js
while (cursor + 4 < data.length) {
  if (data[cursor] !== 255) break;
  const marker = data[cursor + 1];
  if (marker === 255) { cursor++; continue; }
  const size = data.readUInt16BE(cursor + 2);
  if (size < 2) break;              // <- this guard prevents the infinite loop
  cursor += size + 2;
}
```

Property-test that this always terminates for arbitrary `Uint8Array` input.

**10. Budget CI time.** Property tests are slow. Run 100 iterations on push, 5,000 nightly:

```js
{ numRuns: process.env.CI_NIGHTLY ? 5000 : 100 }
```

### Testing

The tests *are* the deliverable. Validate the harness itself by **deliberately weakening a defense** — comment out the `..` check in `validateName` and confirm a property test catches it within a few dozen runs. A harness that does not catch a real removed defense is not testing anything.

### Pitfalls

- **Generating pure random bytes wastes runs.** Almost all get rejected at the ZIP header. Generate structurally valid archives with hostile *content*.
- Filesystem property tests are slow and leave debris. Use a fresh temp directory per run and clean up in `finally`.
- Non-deterministic tests are worthless. Log fast-check's seed on failure so any run reproduces exactly.
- Windows path semantics differ from POSIX. Run on both if you can; the code already targets Windows specifically.
- Do not test that specific *error messages* appear — test that *some* `AppError` is thrown. Message assertions make the suite brittle.

### Concepts to read up on

`property-based testing` · `fast-check` · `shrinking` · `invariants vs examples` · `coverage-guided fuzzing` · `AFL / libFuzzer` · `ZIP file format` · `zip slip` · `differential testing`

---

## US-24 — Share the workspace with a collaborator safely

| | |
| --- | --- |
| **Difficulty** | ⭐⭐⭐⭐ Expert |
| **Effort** | ~2 weeks |
| **Concepts** | Argon2id, session management, httpOnly cookies, CSRF tokens, RBAC, timing attacks, rate limiting |
| **Touches** | new `server/auth.mjs`, new `server/sessions.mjs`, `server/app.mjs`, `src/App.tsx`, new login UI, migrations |
| **Depends on** | US-18 |

### Story

> As someone who wants a collaborator to review my shot list from another machine on my network, I want real authentication and per-project permissions, so that opening access does not mean opening everything to anyone who finds the port.

### Why this one

The app is deliberately single-user. `README.md` is explicit:

> *It has no public-host authentication or multi-user access controls; do not expose it through a public port or tunnel.*

That is the correct decision for v0.2, and this story does **not** overrule it. What it teaches is *what the missing layer would actually involve* — which is far more than "add a login page."

> ⚠️ **Read this framing first.** Authentication is the area where confident amateurs cause real harm. The goal here is to learn the mechanisms and, importantly, to develop respect for how much they entail. If you build this, keep it LAN-only. Do not put it on the public internet.

### Acceptance criteria

- [ ] Passwords hashed with Argon2id at documented parameters
- [ ] Sessions are server-side, referenced by an opaque httpOnly cookie
- [ ] Cookie is `HttpOnly`, `SameSite=Strict`, `Secure` when not on localhost
- [ ] CSRF protection via double-submit token, layered on the existing origin checks
- [ ] Login rate-limited with exponential backoff per account and per IP
- [ ] Timing-safe comparison everywhere secrets are compared
- [ ] Roles: `owner`, `editor`, `viewer` — enforced server-side on every route
- [ ] Sessions can be listed and revoked; logout invalidates server-side
- [ ] Existing single-user mode remains the default

### Implementation plan

**1. Understand the threat model before writing code.** Write it down:

| Threat | Mitigation |
| --- | --- |
| Password guessing | Argon2id + rate limiting + backoff |
| Stolen session cookie | httpOnly, SameSite=Strict, short expiry, rotation |
| CSRF | Origin check *(exists)* + double-submit token |
| Session fixation | Regenerate session ID on login |
| User enumeration | Identical response and timing for unknown user vs wrong password |
| Privilege escalation | Authorization checked server-side per route, never client-side |
| Database theft | Argon2id makes offline cracking expensive |

**2. Hash with Argon2id.** Node 22 has `crypto.scrypt` built in, but Argon2id is the current recommendation:

```bash
npm.cmd install @node-rs/argon2
```

```js
import { hash, verify, Algorithm } from '@node-rs/argon2';

const OPTIONS = { algorithm: Algorithm.Argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
// 19 MiB / 2 iterations / 1 lane — OWASP's current minimum
```

Store the full encoded string (`$argon2id$v=19$m=19456,t=2,p=1$...`) — it embeds the parameters, so you can raise them later and rehash on next login.

**3. Prevent user enumeration.** The subtle part:

```js
const DUMMY_HASH = await hash('placeholder', OPTIONS);   // computed once at startup

const user = await findUser(username);
// Always run a verification, even for unknown users, so timing does not differ
const ok = await verify(user?.passwordHash ?? DUMMY_HASH, password, OPTIONS);
if (!user || !ok) throw new AppError('Incorrect username or password.', 401);
```

Identical message, identical work. A naive early return leaks which usernames exist.

**4. Server-side sessions, not JWTs.** For this application, sessions are simply better:

| | Session | JWT |
| --- | --- | --- |
| Revocation | Immediate | Requires a blocklist (which is a session store) |
| Size | 32-byte opaque ID | Hundreds of bytes, sent every request |
| Secret rotation | Trivial | Invalidates all tokens |

JWTs solve stateless horizontal scaling. This app is one process on one machine. Use sessions.

```js
const sessionId = randomBytes(32).toString('base64url');
// Store only a HASH of the session ID in the database — treat it like a password
const lookupKey = createHash('sha256').update(sessionId).digest('hex');
```

**5. Set the cookie correctly.** Every attribute matters:

```js
res.cookie('astra_session', sessionId, {
  httpOnly: true,                       // JavaScript cannot read it — blocks XSS theft
  sameSite: 'strict',                   // not sent cross-site — primary CSRF defense
  secure: !isLoopback(req),             // HTTPS only, except on localhost
  maxAge: 12 * 60 * 60 * 1000,
  path: '/',
});
```

**6. Add CSRF tokens** as defense in depth. `SameSite=Strict` plus the existing origin check is already strong, but layering is the point:

```js
// On session creation, generate a CSRF token; expose it via a readable (non-httpOnly)
// cookie or a GET endpoint. Client echoes it in an X-CSRF-Token header on mutations.
if (!timingSafeEqual(Buffer.from(headerToken), Buffer.from(session.csrfToken))) {
  throw new AppError('Invalid request token. Reload the page.', 403);
}
```

Use `crypto.timingSafeEqual`, never `===`. It throws on length mismatch, so compare lengths first — carefully.

**7. Rate limit login attempts** on two axes:

```js
// Per account: exponential backoff — 1s, 2s, 4s, 8s ... capped
// Per IP: token bucket, e.g. 20 attempts per 15 minutes
// Lock the account after N failures with an out-of-band unlock path
```

Per-account only enables denial of service against a known user; per-IP only is defeated by rotation. You need both.

**8. Design authorization as data, then enforce it centrally:**

```js
const CAPABILITIES = {
  owner:  ['read', 'write', 'delete', 'export', 'manage-access'],
  editor: ['read', 'write', 'export'],
  viewer: ['read', 'export'],
};

function requireCapability(capability) {
  return async (req, _res, next) => {
    const role = await getRole(req.session.userId, req.params.id);
    if (!CAPABILITIES[role]?.includes(capability)) {
      // 404, not 403 — do not reveal that a project exists
      return next(new AppError('Project not found', 404));
    }
    next();
  };
}
```

Apply to **every** project route. The most common authorization bug is a single endpoint that forgot the check — write a test that enumerates the router's routes and asserts each has one.

**9. Never trust the client for authorization.** Hiding a button is UX. The server must independently enforce every rule. Test by calling the API directly with a viewer's session.

**10. Keep single-user mode the default.** `ASTRA_AUTH=1` to enable. With it off, behaviour is exactly as today.

### Testing

- Log in with correct and incorrect passwords; measure response times — they should be indistinguishable
- Confirm unknown username and wrong password are identical in message and timing
- Assert the session cookie carries `HttpOnly` and `SameSite=Strict`
- Attempt every mutating route with a `viewer` session — all must fail
- Attempt a mutation without the CSRF header — must fail
- Confirm logout invalidates the session server-side (reuse the old cookie → rejected)
- Hammer login 100 times; confirm backoff engages
- Confirm session ID rotates on login (session fixation)

### Pitfalls

- **Never roll your own crypto.** Use vetted libraries for hashing, tokens, and comparison.
- `crypto.timingSafeEqual` throws on differing lengths — that itself leaks length. Compare hashes of equal length instead.
- Storing raw session IDs in the database means a database leak is a full account takeover. Hash them.
- `SameSite=Strict` breaks inbound links from other sites. Acceptable here; understand the trade-off.
- Argon2 parameters must be tuned to the machine — target ~100 ms per hash. Too low is insecure; too high is a self-inflicted DoS.
- **This does not make the app safe to expose publicly.** Public exposure also needs TLS, security headers, dependency monitoring, audit logging, and an incident plan.

### Concepts to read up on

`Argon2id` · `OWASP password storage cheat sheet` · `session fixation` · `httpOnly / SameSite / Secure` · `double-submit cookie` · `timing attacks` · `user enumeration` · `RBAC vs ABAC` · `principle of least privilege` · `defense in depth`

---

## US-25 — Catch visual and accessibility regressions automatically

| | |
| --- | --- |
| **Difficulty** | ⭐⭐⭐⭐ Expert |
| **Effort** | ~1 week |
| **Concepts** | Screenshot diffing, `axe-core`, deterministic rendering, CI gating, flake management |
| **Touches** | `playwright.config.ts`, new `tests/visual/`, new `tests/a11y/`, CI, new snapshot baselines |
| **Depends on** | US-04, US-10 |

### Story

> As a developer changing CSS or markup, I want automated checks that catch unintended visual changes and accessibility violations, so that a small style tweak cannot silently break a layout or lock out a keyboard user.

### Why this one

`docs/VALIDATION.md` records that screenshots were **inspected manually** at desktop and 390 px mobile. That is diligent — and unrepeatable. Nothing catches it if the next CSS change breaks the mobile sidebar.

Combined with the theme work in **US-03** (which doubles the visual surface) and the live regions in **US-04**, this becomes essential rather than nice-to-have. It teaches the hardest part of visual testing: **making rendering deterministic**, which is where most teams give up.

### Acceptance criteria

- [ ] Screenshot tests cover 6+ key views at desktop, tablet, and mobile widths
- [ ] Both light and dark themes covered
- [ ] `axe-core` runs against every view with zero critical/serious violations
- [ ] Keyboard-only traversal is asserted for the main workflow
- [ ] Rendering is deterministic — the same commit produces byte-identical screenshots
- [ ] Diffs are reviewable as images in CI artifacts
- [ ] Baseline updates are explicit and reviewed, never automatic
- [ ] The whole suite runs in under 5 minutes

### Implementation plan

**1. Determinism first.** Everything else is wasted effort without it. Sources of flake, in order of nastiness:

| Source | Fix |
| --- | --- |
| Animations / transitions | Disable globally via injected CSS |
| Timestamps ("2 minutes ago") | Freeze the clock |
| Random IDs (`crypto.randomUUID`) | Seed fixtures with fixed IDs |
| Font loading | `await document.fonts.ready` |
| Scrollbar width | Fixed viewport, hide scrollbars |
| Image decode timing | `await page.waitForLoadState('networkidle')` |
| Caret blink | Blur focus before capture |

```ts
// tests/visual/setup.ts
export async function stabilise(page: Page) {
  await page.addStyleTag({ content: `
    *, *::before, *::after {
      animation-duration: 0s !important;
      animation-delay: 0s !important;
      transition-duration: 0s !important;
      transition-delay: 0s !important;
      caret-color: transparent !important;
    }
    ::-webkit-scrollbar { display: none; }
  ` });
  await page.clock.setFixedTime(new Date('2026-01-01T12:00:00Z'));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState('networkidle');
}
```

**2. Seed a deterministic fixture project.** The sample project uses `randomUUID()` for scene and asset IDs, and `createdAt: new Date()`. Both break snapshots. Add a test-only seeding path that produces fixed IDs and timestamps — the fixture server at `tests/browser/server.mjs` is the right place.

**3. Configure Playwright snapshots** in `playwright.config.ts`:

```ts
expect: {
  timeout: 30000,
  toHaveScreenshot: {
    maxDiffPixelRatio: 0.01,     // 1% tolerance for antialiasing
    animations: 'disabled',
    caret: 'hide',
    scale: 'css',
  },
},
projects: [
  { name: 'desktop', use: { viewport: { width: 1440, height: 1000 }, channel: 'msedge' } },
  { name: 'tablet',  use: { viewport: { width: 834, height: 1112 }, channel: 'msedge' } },
  { name: 'mobile',  use: { viewport: { width: 390, height: 844 }, channel: 'msedge' } },
],
```

`maxDiffPixelRatio` is a judgement call: too tight and antialiasing causes constant false failures; too loose and real regressions slip through. 1% is a reasonable start.

**4. Write the visual tests:**

```ts
for (const theme of ['light', 'dark'] as const) {
  for (const view of ['storyboard', 'production', 'assets', 'learn', 'copilot', 'resolve']) {
    test(`${view} — ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme });
      await page.goto(`/?view=${view}`);          // needs US-13's URL state
      await stabilise(page);
      await expect(page).toHaveScreenshot(`${view}-${theme}.png`, { fullPage: true });
    });
  }
}
```

**5. Prefer component-level snapshots where possible.** Full-page shots fail for unrelated reasons — a change in the sidebar breaks all six views. Scoping to a region isolates the signal:

```ts
await expect(page.locator('.production-readiness')).toHaveScreenshot('readiness-panel.png');
```

**6. Add `axe-core`:**

```bash
npm.cmd install --save-dev @axe-core/playwright
```

```ts
import AxeBuilder from '@axe-core/playwright';

test(`${view} has no serious accessibility violations`, async ({ page }) => {
  await page.goto(`/?view=${view}`);
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();

  const serious = results.violations.filter(v => ['critical', 'serious'].includes(v.impact!));
  expect(serious, formatViolations(serious)).toEqual([]);
});
```

Format failures usefully — raw axe output is dense. Print the rule, the impact, the selector, and the help URL.

**7. Understand axe's limits.** It catches roughly 30–50% of accessibility issues — contrast, missing labels, ARIA misuse, heading order. It **cannot** tell you whether your live region announcements make sense, whether focus order is logical, or whether an interaction is usable. Automated a11y testing is a floor, not a ceiling. Keep testing manually with a screen reader (**US-04**).

**8. Test keyboard traversal explicitly** — axe will not do this:

```ts
test('the main workflow is reachable by keyboard alone', async ({ page }) => {
  await page.goto('/');
  const reached: string[] = [];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    reached.push(await page.evaluate(() =>
      document.activeElement?.getAttribute('aria-label')
      ?? document.activeElement?.textContent?.trim().slice(0, 40)
      ?? document.activeElement?.tagName
      ?? ''));
  }
  expect(reached).toContain('Save project');
  expect(reached.some(l => l.includes('Storyboard'))).toBe(true);
  // No focus should land on a hidden element
  expect(reached.filter(Boolean).length).toBe(reached.length);
});
```

**9. Handle baselines properly.** Snapshots are **platform-specific** — font rendering differs between Windows, macOS, and Linux, and between local Edge and CI Edge. Options:

| Approach | Trade-off |
| --- | --- |
| Commit local baselines, run visual tests locally only | Simple; matches the project's existing browser-test stance |
| Generate baselines in a Docker container | Consistent everywhere; adds infrastructure |
| Commit CI-generated baselines, update via a CI job | Correct; requires a workflow to regenerate |

Given `README.md` already treats browser checks as a local command, **committing local baselines and running visual tests locally** is the consistent choice. Run `axe` in CI (it is platform-independent) and screenshots locally.

**10. Make updates deliberate.** `--update-snapshots` should never run automatically:

```json
"test:visual": "playwright test tests/visual",
"test:visual:update": "playwright test tests/visual --update-snapshots"
```

Review updated PNGs in the diff like any other change. A blindly-accepted baseline is worse than no test.

### Testing

Validate the harness by breaking things on purpose:

- Change a padding value by 4 px → the visual test must fail, and the diff image must show it
- Remove an `aria-label` → axe must fail
- Add `tabindex="-1"` to a nav button → the keyboard test must fail
- Run the suite three times on an unchanged commit → three passes, zero flakes

That last one is the real acceptance criterion. **A flaky visual suite gets disabled within a month**, and then you have maintenance cost with no benefit.

### Pitfalls

- **Flake is fatal.** Chase every intermittent failure to root cause. Do not paper over it by raising the diff threshold.
- Full-page screenshots of scrollable content are especially flaky. Prefer scoped locators.
- `networkidle` can hang on an app with an open SSE connection (**US-08**). Use a specific element wait instead.
- Snapshot files are binary and bloat git history. Consider Git LFS if the count grows.
- Do not snapshot content that legitimately varies (durations, timestamps) — mask those regions with Playwright's `mask` option.

### Concepts to read up on

`visual regression testing` · `perceptual diffing` · `deterministic rendering` · `axe-core` · `WCAG 2.1 AA` · `flaky test management` · `Playwright masking` · `Git LFS`

---

## Closing note

You have reached the end of the backlog. A few honest observations:

**These four stories are disproportionately hard.** US-22 (CRDTs) and US-24 (auth) in particular are areas where production systems have shipped serious bugs written by experienced teams. Building them here — on a local, single-user, low-stakes application — is exactly the right place to learn them. Building them for real users without deeper study is not.

**US-23 is the one to do first.** It requires no new architecture, targets code that is already excellent, and teaches a testing mindset that improves everything else you write. It is also the only story in this tier that makes the existing application meaningfully safer.

**US-22 and US-24 are arguably out of scope for this product.** The app is deliberately single-user and loopback-only, and the engineering review recommended treating multi-user as a *new product* rather than a next version. They are included here as **learning exercises** — build them behind feature flags, keep the existing paths intact, and treat them as a way to understand what those layers cost.

And the point from the index still stands: none of this matters more than testing the Resolve handoff and finishing an actual video.

---

**Back to** [the backlog index](../USER-STORIES.md)
