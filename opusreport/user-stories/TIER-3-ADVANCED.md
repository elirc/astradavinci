# Tier 3 — Advanced ⭐⭐⭐

Seven stories, 2–5 days each. Architectural change, new dependencies, careful migration. Each one changes how part of the system works.

**Back to** [the backlog index](../USER-STORIES.md) · **Previous:** [Tier 2](TIER-2-INTERMEDIATE.md)

---

## US-15 — Record narration without leaving the app

| | |
| --- | --- |
| **Difficulty** | ⭐⭐⭐ Advanced |
| **Effort** | ~4 days |
| **Concepts** | `getUserMedia`, `MediaRecorder`, Web Audio API, `AnalyserNode`, Canvas rendering, permissions |
| **Touches** | new `src/Recorder.tsx`, new `src/audio.ts`, `src/App.tsx`, `server/app.mjs`, `server/media.mjs` |
| **Depends on** | — |

### Story

> As someone recording narration for ten scenes, I want to record directly against each scene in the app, so that I do not have to alt-tab to a separate recorder, export, and re-import ten times.

### Why this one

The `voiceover` lesson in `server/lessons.mjs` currently tells the user to *"record a short test in a quiet room using your available recorder, then import the WAV file."* That is a real workflow break — the app knows exactly which scene needs narration and how long it should be, but cannot help.

This is the single most *product-valuable* story in the backlog, and it teaches the browser's media stack end to end.

### Acceptance criteria

- [ ] Records microphone audio scoped to a specific scene
- [ ] A live waveform or level meter renders while recording
- [ ] Shows elapsed time against the scene's planned duration
- [ ] Playback before deciding to keep or discard
- [ ] Keeping uploads through the existing asset endpoint and auto-selects as that scene's narration take
- [ ] Permission denial is explained, not silently swallowed
- [ ] Microphone selection when multiple inputs exist
- [ ] The stream is fully stopped on unmount — no lingering recording indicator

### Implementation plan

**1. Request the microphone with useful constraints:**

```ts
const stream = await navigator.mediaDevices.getUserMedia({
  audio: {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: false,     // off: preserves natural dynamics for narration
    channelCount: 1,
    sampleRate: 48000,
  },
});
```

`autoGainControl: false` is a deliberate choice — AGC is good for conference calls and bad for performance recording, where it pumps the noise floor between phrases.

**2. Handle permission states honestly.** `getUserMedia` throws distinct errors:

| Error | Meaning | Message to show |
| --- | --- | --- |
| `NotAllowedError` | User denied, or policy blocked | "Microphone access was blocked. Allow it in your browser's site settings." |
| `NotFoundError` | No input device | "No microphone was found. Connect one and try again." |
| `NotReadableError` | Device busy (OS or another app) | "Your microphone is in use by another application." |
| `OverconstrainedError` | Constraints unsatisfiable | Retry with `{ audio: true }` |

Also query `navigator.permissions.query({ name: 'microphone' })` to show current state before prompting.

**3. Record with `MediaRecorder`:**

```ts
const mimeType = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm']
  .find(type => MediaRecorder.isTypeSupported(type));

const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 128000 });
const chunks: Blob[] = [];
recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
recorder.onstop = () => setResult(new Blob(chunks, { type: mimeType }));
recorder.start(1000);   // emit a chunk every second
```

> **Format reality check:** browsers record Opus in WebM or Ogg — **not WAV**. Check `server/app.mjs`'s `kinds` map: `.webm` currently maps to `video`, and `.ogg` maps to `audio/ogg`. You will need to either record to Ogg, or teach the server that a `.webm` upload with `kind: 'narration'` is audio-only. `server/media.mjs` already handles this partly — its `signature()` returns `matroska` for WebM, and `inspectMedia` rejects audio kinds without an audio stream. Read that logic before you start.

**4. Build the live waveform** with the Web Audio API:

```ts
const context = new AudioContext();
const source = context.createMediaStreamSource(stream);
const analyser = context.createAnalyser();
analyser.fftSize = 2048;
source.connect(analyser);   // deliberately NOT connected to destination — avoids feedback

const data = new Uint8Array(analyser.frequencyBinCount);

function draw() {
  analyser.getByteTimeDomainData(data);   // waveform; getByteFrequencyData gives spectrum
  // ... render to canvas
  frame = requestAnimationFrame(draw);
}
```

Do **not** connect the analyser to `context.destination` — that pipes the mic to the speakers and causes howling feedback.

**5. Render efficiently on Canvas.** Size the canvas for device pixel ratio or it will look blurry:

```ts
const dpr = window.devicePixelRatio || 1;
canvas.width = canvas.clientWidth * dpr;
canvas.height = canvas.clientHeight * dpr;
ctx.scale(dpr, dpr);
```

Add a clipping indicator — turn the waveform red when samples approach 0 or 255. This directly reinforces the `voiceover` lesson's guidance about avoiding clipped audio.

**6. Clean up rigorously.** This is where recorders leak:

```ts
useEffect(() => () => {
  cancelAnimationFrame(frame);
  recorder?.state !== 'inactive' && recorder.stop();
  stream?.getTracks().forEach(track => track.stop());   // <- stops the browser's recording indicator
  void context?.close();
}, []);
```

Forgetting `track.stop()` leaves the tab's recording dot lit indefinitely — users notice and distrust it.

**7. Upload through the existing path.** Reuse `uploadWithProgress` from `src/workspace.ts`:

```ts
const data = new FormData();
data.set('file', new File([blob], `scene-${index}-take-${take}.ogg`, { type: blob.type }));
data.set('kind', 'narration');
data.set('sceneId', scene.id);
data.set('source', 'Recorded in AstraDaVinci');
data.set('expectedRevision', String(project.revision));
```

The server pipeline — signature check, ffprobe, checksum — then works unchanged. After upload, set `narrationAssetId` to the new asset.

**8. Show duration against the plan.** The scene knows its planned duration. Display `0:04 / 0:06` and warn past the target. This is the feature that makes it feel purpose-built rather than a generic recorder.

### Testing

- Deny permission at the OS level; confirm a clear, actionable message
- Unplug the microphone mid-recording (`NotReadableError`)
- Record, keep, and verify the asset appears with correct metadata from ffprobe
- Unmount mid-recording; confirm the browser's recording indicator disappears
- Verify the recorded file opens in DaVinci Resolve — the actual point of the feature

### Pitfalls

- **Secure context required.** `getUserMedia` needs HTTPS or localhost. `127.0.0.1` qualifies.
- **`AudioContext` starts suspended** until a user gesture. Call `await context.resume()` inside the click handler.
- WebM/Ogg from `MediaRecorder` often lacks a duration header until finalised — `server/media.mjs` already has explicit handling for exactly this case. Read the `uncertainRate` comment there; it was written for this problem.
- Opus in Ogg is well supported by Resolve; verify before committing to a container.

### Concepts to read up on

`getUserMedia` · `MediaRecorder` · `MediaStream tracks` · `AudioContext` · `AnalyserNode` · `requestAnimationFrame` · `devicePixelRatio` · `secure contexts` · `Opus codec`

---

## US-16 — Scroll 500 assets without dropping a frame

| | |
| --- | --- |
| **Difficulty** | ⭐⭐⭐ Advanced |
| **Effort** | ~3 days |
| **Concepts** | List virtualization, performance profiling, `IntersectionObserver`, `content-visibility`, memoization |
| **Touches** | `src/App.tsx`, new `src/VirtualList.tsx`, `src/MediaControls.tsx` |
| **Depends on** | US-05 |

### Story

> As someone with a full asset library, I want the list to scroll smoothly, so that finding a file does not mean fighting a stuttering page.

### Why this one

`server/schema.mjs` caps assets at **500** and scenes at **200**. The asset library renders every asset with an `<img>` or `<video>` preview. At 500 items that is 500 DOM subtrees and 500 media elements — enough to make scrolling visibly janky and to consume serious memory.

This teaches the discipline that separates competent frontend work from guesswork: **measure first, optimise second, measure again.**

### Acceptance criteria

- [ ] Profile *before* any change and record baseline numbers
- [ ] Scrolling 500 assets holds ~60 fps
- [ ] Only visible items (plus a small overscan) exist in the DOM
- [ ] Scroll position survives filtering and returning
- [ ] Keyboard navigation and screen readers still traverse the full list
- [ ] Media previews load lazily and unload when far off-screen
- [ ] Documented before/after measurements

### Implementation plan

**1. Measure first — this step is not optional.**

Seed a project with 500 assets, then in DevTools → Performance, record a scroll and note:

| Metric | Where to find it |
| --- | --- |
| Frames per second | Frames track |
| Scripting vs rendering vs painting | Summary donut |
| Long tasks (>50 ms) | Main thread, red-flagged |
| DOM node count | Performance monitor |
| JS heap size | Memory tab |

Write these down. Without a baseline you cannot claim an improvement.

**2. Try the cheap wins first.** Do not jump to virtualization if simpler fixes suffice:

```css
.asset-card {
  content-visibility: auto;
  contain-intrinsic-size: 0 220px;   /* estimated height, prevents scrollbar jumping */
}
```

`content-visibility: auto` tells the browser to skip rendering off-screen subtrees entirely. It is one CSS line and often gets you most of the way. Also add `loading="lazy"` to images (`SceneArt` already does this) and `preload="none"` to videos.

**Re-measure.** If you are at 60 fps, stop — you are done, and you learned that the simplest tool worked.

**3. If still slow, virtualize.** The core idea: render a tall empty container, absolutely position only the visible window:

```tsx
export function VirtualList<T>({ items, itemHeight, overscan = 5, renderItem }: Props<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(600);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setHeight(entry.contentRect.height));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const start = Math.max(0, Math.floor(scrollTop / itemHeight) - overscan);
  const visible = Math.ceil(height / itemHeight) + overscan * 2;
  const slice = items.slice(start, start + visible);

  return (
    <div ref={containerRef} className="virtual-viewport"
         onScroll={e => setScrollTop(e.currentTarget.scrollTop)}>
      <div style={{ height: items.length * itemHeight, position: 'relative' }}>
        {slice.map((item, i) => (
          <div key={getKey(item)} style={{
            position: 'absolute', top: (start + i) * itemHeight,
            left: 0, right: 0, height: itemHeight,
          }}>
            {renderItem(item, start + i)}
          </div>
        ))}
      </div>
    </div>
  );
}
```

**4. Understand the accessibility cost.** Virtualization removes elements from the DOM, which means:

- Screen readers cannot perceive the full list
- `Ctrl+F` browser search finds nothing off-screen
- Tab order jumps unpredictably

Mitigate with explicit ARIA:

```tsx
<div role="listbox" aria-label="Asset library"
     aria-setsize={items.length} aria-activedescendant={activeId}>
  <div role="option" aria-posinset={start + i + 1} aria-setsize={items.length}>
```

`aria-setsize` and `aria-posinset` tell assistive tech "item 12 of 500" even though only 20 exist in the DOM. **This is the part virtualization tutorials skip, and it is the part that matters.**

**5. Memoize row components** or virtualization gains are eaten by re-renders:

```tsx
const AssetRow = memo(function AssetRow({ asset, onSelect }: Props) { /* ... */ },
  (prev, next) => prev.asset === next.asset);
```

Pass stable callbacks with `useCallback`, or every scroll re-renders every visible row.

**6. Handle variable heights** if asset cards differ (video previews are taller than images). Options: force a uniform height (simplest), measure-and-cache with a `ResizeObserver` (correct), or use `@tanstack/react-virtual` which handles it.

**7. Re-measure and document.** A short before/after table in the PR description is the deliverable.

### Testing

- Seed 500 assets — script it against the API rather than clicking
- Record a Performance profile scrolling top to bottom; compare against baseline
- Filter to 3 results, clear the filter, confirm scroll position behaves sensibly
- Navigate the entire list by keyboard only
- Screen reader: confirm it announces "12 of 500"
- Memory: heap should be roughly flat regardless of list length

### Pitfalls

- **Do not virtualize prematurely.** It costs real accessibility and complexity. `content-visibility` first.
- Index keys break badly here. Use asset IDs.
- `onScroll` fires at very high frequency — keep the handler trivial. Never read layout inside it.
- Nested scroll containers plus virtualization is a well-known source of pain. Keep one scroller.

### Concepts to read up on

`list virtualization / windowing` · `content-visibility` · `contain-intrinsic-size` · `ResizeObserver` · `IntersectionObserver` · `React.memo` · `aria-setsize / aria-posinset` · `layout thrashing`

---

## US-17 — Open the workspace with the network off

| | |
| --- | --- |
| **Difficulty** | ⭐⭐⭐ Advanced |
| **Effort** | ~3 days |
| **Concepts** | Service workers, cache strategies, PWA manifest, update lifecycle, `beforeinstallprompt` |
| **Touches** | new `src/sw.ts`, `public/manifest.webmanifest`, `index.html`, `vite.config.ts`, `src/main.tsx` |
| **Depends on** | — |

### Story

> As someone working on a laptop with flaky Wi-Fi, I want the workspace shell to load instantly and tell me clearly when the local server is unreachable, so that I am never staring at a browser error page.

### Why this one

There is a subtlety here that makes this a genuinely interesting exercise: **the "server" is on localhost.** If the Node process is stopped, the network is technically fine but the API is gone. A service worker lets you distinguish *"you are offline"* from *"the AstraDaVinci server is not running"* — and show the right message with the right fix.

This teaches the service worker lifecycle, which is the most commonly misunderstood API on the platform.

### Acceptance criteria

- [ ] The app shell loads from cache with the server stopped
- [ ] A clear, actionable message explains the server is not running
- [ ] API requests are **never** cached — they are always network-first
- [ ] Installable as a desktop PWA
- [ ] A new build prompts the user to reload rather than silently breaking
- [ ] Uninstalling / unregistering is documented and works
- [ ] Cache size stays bounded and old caches are purged on activate

### Implementation plan

**1. Understand the lifecycle first.** Nearly every service worker bug traces back to this:

```
install → waiting → activate → fetch
```

A new worker **waits** until every tab with the old one closes. Reloading is not enough — that is why "I deployed but users see the old version" is such a common complaint.

**2. Add the manifest** at `public/manifest.webmanifest`:

```json
{
  "name": "AstraDaVinci",
  "short_name": "Astra",
  "start_url": "/",
  "display": "standalone",
  "background_color": "#131413",
  "theme_color": "#171918",
  "icons": [
    { "src": "/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icon-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "/icon-maskable.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
```

Link it in `index.html`. The maskable icon matters — without it, Android crops your icon awkwardly.

**3. Choose strategies per resource type.** This is the design decision:

| Resource | Strategy | Why |
| --- | --- | --- |
| App shell (HTML/JS/CSS) | **Cache-first, versioned** | Instant load; hashed filenames make it safe |
| `/api/**` | **Network-only** | Project data must never be stale |
| `/api/projects/*/assets/*/file` | **Cache-first** | Content-addressed, immutable |
| Navigation requests | **Network, fall back to cached shell** | Enables the offline page |

**4. Write the worker** (`src/sw.ts`):

```ts
const VERSION = 'astra-v1';
const SHELL = ['/', '/index.html'];

self.addEventListener('install', (event: ExtendableEvent) => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(SHELL)));
});

self.addEventListener('activate', (event: ExtendableEvent) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event: FetchEvent) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;

  // Asset files are immutable — cache aggressively
  if (url.pathname.match(/^\/api\/projects\/[^/]+\/assets\/[^/]+\/file$/)) {
    event.respondWith(cacheFirst(event.request));
    return;
  }

  // All other API traffic: network only, with an honest failure
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(event.request).catch(() => new Response(
        JSON.stringify({ error: 'The AstraDaVinci server is not running. Start it with npm start, then retry.' }),
        { status: 503, headers: { 'Content-Type': 'application/json' } },
      )),
    );
    return;
  }

  // Navigations: network, fall back to the cached shell
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('/index.html') as Promise<Response>));
    return;
  }

  event.respondWith(cacheFirst(event.request));
});
```

That 503 body is the payoff — the existing `api()` helper in `src/workspace.ts` already reads `data.error`, so this message surfaces in the UI with no client change.

**5. Register with an update prompt** in `src/main.tsx`:

```ts
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', async () => {
    const registration = await navigator.serviceWorker.register('/sw.js', { type: 'module' });
    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      installing?.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          showUpdateBanner(() => { installing.postMessage({ type: 'SKIP_WAITING' }); });
        }
      });
    });
  });
}
```

And in the worker:

```ts
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});
```

**6. Register only in production.** A service worker in dev will serve stale modules and make you doubt your own code. Gate on `import.meta.env.PROD`.

**7. Consider `vite-plugin-pwa`** once you have hand-rolled it. It wraps Workbox and generates the precache manifest from the build. Build it manually first — the lifecycle understanding is the point.

### Testing

- Build, start, load, stop the Node server, reload → shell loads with the "server not running" message
- DevTools → Application → Service Workers: use **Update on reload** while developing
- Ship a change, reload, confirm the update banner appears
- **Unregister** and hard-reload to confirm a clean exit path
- Lighthouse → PWA audit
- Install as a desktop app and launch from the OS

### Pitfalls

- **A bad service worker can brick the app** for returning visitors, since it intercepts its own updates. Always keep an unregister path. Test it before you need it.
- Never cache `/api/status` or `/api/projects` — stale project data is far worse than a slow load.
- `skipWaiting()` without `clients.claim()` leaves tabs on mixed versions.
- Service workers require a secure context. `127.0.0.1` qualifies; a LAN IP does not.
- Vite outputs hashed filenames, so shell caching is safe — but `index.html` itself is unhashed and must be revalidated.

### Concepts to read up on

`service worker lifecycle` · `install / activate / waiting` · `skipWaiting` · `clients.claim` · `Cache Storage API` · `cache-first vs network-first` · `stale-while-revalidate` · `Workbox` · `maskable icons`

---

## US-18 — Query projects instead of scanning files

| | |
| --- | --- |
| **Difficulty** | ⭐⭐⭐ Advanced |
| **Effort** | ~5 days |
| **Concepts** | SQLite, relational modelling, transactions, migration runners, WAL, indexing |
| **Touches** | new `server/db.mjs`, new `server/migrations/`, `server/store.mjs`, `server/app.mjs`, tests |
| **Depends on** | — |
| **Unblocks** | US-24 |

### Story

> As a user with many projects, I want listing and searching to stay instant, so that opening the app does not get slower every month.

### Why this one

`Store.list()` in `server/store.mjs` currently reads and fully parses **every** `project.json` on disk, on every call — and `GET /api/projects` is called on every page load. With 50 projects averaging 2 MB, that is 100 MB of JSON parsing per request.

This is a genuinely instructive migration because the current design is **not bad** — it is simple, human-readable, and git-friendly. The lesson is understanding *when* a database earns its complexity, and how to migrate without losing data.

> ⚠️ **This is the highest-risk story in the backlog.** It touches the module that protects the user's work. Read `server/store.mjs` completely before starting — its atomic-write and locking guarantees are the thing you must not regress.

### Acceptance criteria

- [ ] SQLite stores project metadata, scenes, assets, review notes, chapters
- [ ] Original media files stay on disk — **never** as BLOBs
- [ ] A migration runner applies versioned, ordered migrations
- [ ] An importer converts existing `project.json` files without data loss
- [ ] Every existing `store` test passes unchanged
- [ ] Writes are transactional — a crash mid-save leaves no partial project
- [ ] Revision history preserved
- [ ] A documented rollback path exists

### Implementation plan

**1. Decide what belongs in the database.** Media files stay on disk — SQLite BLOBs for gigabyte video would be a serious mistake. Store paths and metadata only.

**2. Choose the driver.** `node:sqlite` is built into Node 22.5+ and this project requires ≥22.12, so no dependency is needed:

```js
import { DatabaseSync } from 'node:sqlite';
```

`better-sqlite3` is more mature but needs native compilation. Prefer the built-in.

**3. Design the schema:**

```sql
CREATE TABLE projects (
  id            TEXT PRIMARY KEY,
  revision      INTEGER NOT NULL,
  title         TEXT NOT NULL,
  idea          TEXT NOT NULL DEFAULT '',
  fps           INTEGER NOT NULL,
  aspect_ratio  TEXT NOT NULL,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  manifest      TEXT NOT NULL     -- full JSON, for fields not worth normalising
) STRICT;

CREATE TABLE scenes (
  id          TEXT PRIMARY KEY,
  project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL,
  title       TEXT NOT NULL,
  duration    REAL NOT NULL,
  narration   TEXT NOT NULL DEFAULT '',
  UNIQUE (project_id, position) DEFERRABLE INITIALLY DEFERRED
) STRICT;

CREATE INDEX idx_scenes_project ON scenes(project_id, position);
CREATE INDEX idx_projects_updated ON projects(updated_at DESC);
```

`STRICT` tables enforce column types — SQLite is otherwise dynamically typed and will happily store a string in an integer column.

> The hybrid `manifest` column is a pragmatic choice: normalise what you query (titles, positions, dates), keep the rest as JSON. Fully normalising a Zod schema this rich is weeks of work for little gain.

**4. Build a migration runner.** Migrations are the real lesson here:

```js
// server/migrations/001-initial.sql, 002-add-chapters.sql, ...

export function migrate(db) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)');
  const applied = new Set(db.prepare('SELECT version FROM schema_migrations').all().map(r => r.version));

  for (const file of readdirSync(migrationsDir).sort()) {
    const version = Number(file.slice(0, 3));
    if (applied.has(version)) continue;
    const sql = readFileSync(join(migrationsDir, file), 'utf8');
    db.exec('BEGIN');
    try {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations VALUES (?, ?)').run(version, new Date().toISOString());
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw new Error(`Migration ${file} failed: ${error.message}`);
    }
  }
}
```

Rules: migrations are **append-only**, never edited after being applied, and always run inside a transaction.

**5. Enable the right pragmas.** These are not optional:

```js
db.exec('PRAGMA journal_mode = WAL');    // concurrent reads during writes
db.exec('PRAGMA foreign_keys = ON');     // OFF by default in SQLite!
db.exec('PRAGMA synchronous = NORMAL');  // safe with WAL, much faster
db.exec('PRAGMA busy_timeout = 5000');
```

`foreign_keys = ON` must be set **per connection** — the default is off, which surprises everyone once.

**6. Write the importer.** Idempotent, and never destructive:

```js
// scripts/import-to-sqlite.mjs
// 1. Scan data/projects/*/project.json
// 2. Validate each with normalizeProject (reuse the Zod schema!)
// 3. Insert inside one transaction per project
// 4. Leave the JSON files exactly where they are
// 5. Report a summary: imported / skipped / failed
```

Keeping the JSON files is your rollback path. Do not delete them until you have run on SQLite for a while.

**7. Preserve the store's guarantees.** `Store.withLock` provides per-project serialisation; SQLite transactions provide atomicity. Keep the lock — it also serialises the filesystem work for assets, which the database does not cover.

Replace `atomicJson` for the manifest with a transaction, but **keep** `atomicJson` for job records and history snapshots initially. Migrate incrementally.

**8. Add the queries that motivated this:**

```sql
SELECT id, title, updated_at FROM projects ORDER BY updated_at DESC LIMIT 50;

SELECT p.id, p.title, s.title AS scene
FROM projects p JOIN scenes s ON s.project_id = p.id
WHERE s.narration LIKE '%' || ? || '%';
```

The second one — cross-project search — is impossible today without reading every file.

### Testing

- **Every existing test in `tests/storage-v2.test.mjs` must pass unchanged.** That suite is your specification.
- Round-trip test: import a JSON project, read it back, assert deep equality
- Crash-safety: kill the process mid-write, restart, assert no partial project
- Migration test: run the runner twice, assert idempotence
- Benchmark `list()` with 50 projects before and after; record both

### Pitfalls

- **`foreign_keys = ON` per connection.** The single most common SQLite mistake.
- Node's `node:sqlite` is synchronous. That is fine here (local, single-user) but would block the event loop under load — understand the trade-off.
- Do not store media as BLOBs. Ever.
- WAL creates `-wal` and `-shm` sidecar files. Backup procedures must copy all three, or use `VACUUM INTO`.
- Keep `server/schema.mjs` as the validation authority. The database enforces shape; Zod enforces meaning.

### Concepts to read up on

`ACID transactions` · `WAL mode` · `SQLite STRICT tables` · `schema migrations` · `forward-only migrations` · `N+1 queries` · `database indexing` · `normalisation vs document storage`

---

## US-19 — Never let the API and the client drift apart

| | |
| --- | --- |
| **Difficulty** | ⭐⭐⭐ Advanced |
| **Effort** | ~3 days |
| **Concepts** | OpenAPI 3.1, Zod→JSON Schema, code generation, contract testing, single source of truth |
| **Touches** | new `server/openapi.mjs`, `src/types.ts`, `scripts/generate-types.mjs`, `package.json`, CI |
| **Depends on** | — |

### Story

> As a developer changing an API response, I want the TypeScript types to update automatically and the build to fail if the client is out of date, so that a shape change is caught at compile time rather than at runtime.

### Why this one

There are **two** hand-maintained definitions of the same data:

- `server/schema.mjs` — Zod schemas (runtime validation)
- `src/types.ts` — TypeScript interfaces (compile-time)

They agree today. Nothing enforces that. Add a field to `projectSchema` and forget `types.ts`, and TypeScript will happily let you access a field that does not exist — or worse, not warn when one disappears.

This teaches contract-first API design and code generation, and it removes an entire category of bug permanently.

### Acceptance criteria

- [ ] `src/types.ts` is generated from the Zod schemas, not hand-written
- [ ] An OpenAPI 3.1 document is produced from the same source
- [ ] `npm run generate` regenerates types; CI fails if the committed output is stale
- [ ] The spec is browsable (Scalar or Swagger UI) at `/api/docs` in dev
- [ ] All 22 endpoints documented with request/response schemas
- [ ] Contract tests assert real responses match the spec

### Implementation plan

**1. Understand the direction.** Zod is already the source of truth for validation. Make it the source of truth for *types* and *documentation* too:

```
server/schema.mjs (Zod)
        │
        ├──> z.infer          ──> TypeScript types
        ├──> zod-to-json-schema ──> OpenAPI components
        └──> validation         ──> runtime enforcement (already exists)
```

**2. Generate types the cheap way first.** If the server were TypeScript you could `import type { Project } = z.infer<typeof projectSchema>` directly. It is `.mjs`, so use a generator script:

```bash
npm.cmd install --save-dev zod-to-json-schema json-schema-to-typescript
```

```js
// scripts/generate-types.mjs
import { zodToJsonSchema } from 'zod-to-json-schema';
import { compile } from 'json-schema-to-typescript';
import { projectSchema, sceneSchema, assetSchema } from '../server/schema.mjs';

const banner = '// GENERATED FILE — do not edit. Run `npm run generate`.\n\n';
let output = banner;

for (const [name, schema] of [['Project', projectSchema], ['Scene', sceneSchema], ['Asset', assetSchema]]) {
  const json = zodToJsonSchema(schema, { name, target: 'jsonSchema7' });
  output += await compile(json.definitions[name], name, { bannerComment: '' });
}

await writeFile('src/generated-types.ts', output);
```

**3. Keep hand-written types that are not server shapes.** `View`, `AsyncState`, and component props belong in `src/types.ts`. Generated server shapes go in `src/generated-types.ts` and get re-exported. Do not generate into a file people also edit.

**4. Build the OpenAPI document** in `server/openapi.mjs`:

```js
export function buildOpenApiDocument() {
  return {
    openapi: '3.1.0',
    info: { title: 'AstraDaVinci local API', version: '0.2.0' },
    servers: [{ url: 'http://127.0.0.1:4317' }],
    components: {
      schemas: {
        Project: zodToJsonSchema(projectSchema, { target: 'openApi3' }),
        Scene: zodToJsonSchema(sceneSchema, { target: 'openApi3' }),
        Asset: zodToJsonSchema(assetSchema, { target: 'openApi3' }),
        Error: { type: 'object', properties: { error: { type: 'string' } }, required: ['error'] },
      },
    },
    paths: {
      '/api/projects/{id}': {
        get: {
          summary: 'Read one project',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: { description: 'The project', content: { 'application/json': { schema: { $ref: '#/components/schemas/Project' } } } },
            404: { description: 'Not found', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
            409: { description: 'Unreadable manifest' },
          },
        },
      },
      // ... the other 21
    },
  };
}
```

Document the **error** responses too. The existing error handler returns consistent `{ error: string }` shapes — that is a contract worth writing down.

**5. Serve interactive docs in development only:**

```js
if (process.env.NODE_ENV !== 'production') {
  app.get('/api/openapi.json', (_req, res) => res.json(buildOpenApiDocument()));
  app.get('/api/docs', (_req, res) => res.type('html').send(scalarHtml('/api/openapi.json')));
}
```

**6. Fail CI on stale generated output.** This is what makes the whole thing work:

```yaml
      - name: Check generated types are current
        run: |
          npm.cmd run generate
          git diff --exit-code src/generated-types.ts
```

If someone changes a Zod schema without regenerating, CI fails with a clear diff.

**7. Add contract tests** — assert that real responses validate against the published spec:

```js
import Ajv from 'ajv/dist/2020.js';

test('GET /api/projects/:id matches its documented schema', async () => {
  const document = buildOpenApiDocument();
  const validate = new Ajv({ strict: false }).compile(document.components.schemas.Project);
  const response = await fetch(`${base}/api/projects/${id}`);
  assert.ok(validate(await response.json()), JSON.stringify(validate.errors));
});
```

This catches drift in the *other* direction — spec says one thing, server does another.

### Testing

- Add a field to `projectSchema`, run `npm run generate`, confirm it appears in the generated types
- Change a schema without regenerating; confirm CI fails
- Open `/api/docs` and exercise an endpoint from the UI
- Contract tests pass for every documented endpoint

### Pitfalls

- **Zod `.transform()` and `.superRefine()` do not translate to JSON Schema.** `projectSchema` uses `superRefine` heavily for cross-field rules (unique IDs, total duration). Those become documentation prose, not machine-checkable schema. Note them in `description` fields.
- OpenAPI 3.1 is JSON Schema 2020-12 compatible; 3.0 is not. Use 3.1 and an Ajv build that supports 2020-12.
- Do not generate types into a file that also holds hand-written ones. The banner comment is not enough protection.
- `z.record(z.enum([...]))` and similar generate awkward output — check the result and simplify schemas where the generated type is unusable.

### Concepts to read up on

`OpenAPI 3.1` · `JSON Schema 2020-12` · `contract testing` · `code generation` · `single source of truth` · `schema-first vs code-first` · `Ajv`

---

## US-20 — Explain what the server actually did

| | |
| --- | --- |
| **Difficulty** | ⭐⭐⭐ Advanced |
| **Effort** | ~2.5 days |
| **Concepts** | Structured logging, correlation IDs, `AsyncLocalStorage`, `Server-Timing`, log levels, redaction |
| **Touches** | new `server/logger.mjs`, `server/app.mjs`, `server/index.mjs`, all server modules |
| **Depends on** | — |

### Story

> As someone debugging a failed import, I want a structured log of exactly what the server did and how long each step took, so that I can diagnose a problem without adding `console.log` and reproducing it.

### Why this one

Observability today is `console.error(error)` in the error handler and a few `console.log` calls at startup. When a 2 GB ZIP import fails at step 7 of 12, there is no record of steps 1–6.

This teaches the difference between **logging for humans** and **logging for machines**, and introduces `AsyncLocalStorage` — a genuinely powerful Node API most developers never encounter.

### Acceptance criteria

- [ ] Structured JSON logs with consistent fields
- [ ] Every request gets a correlation ID, present in all logs for that request
- [ ] The ID is returned in an `X-Request-Id` header
- [ ] Log level configurable via `ASTRA_LOG_LEVEL`
- [ ] Slow operations timed and reported via `Server-Timing`
- [ ] File paths, tokens, and user prose are never logged in full
- [ ] Human-readable pretty output in dev, JSON in production
- [ ] Logs rotate and stay bounded

### Implementation plan

**1. Install pino** — the standard choice, and fast enough to leave on:

```bash
npm.cmd install pino
npm.cmd install --save-dev pino-pretty
```

**2. Create `server/logger.mjs`:**

```js
import pino from 'pino';
import { AsyncLocalStorage } from 'node:async_hooks';

export const requestContext = new AsyncLocalStorage();

export const logger = pino({
  level: process.env.ASTRA_LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
  redact: {
    paths: ['req.headers.cookie', 'req.headers.authorization', 'task', 'prompt', 'result', 'narration'],
    censor: '[redacted]',
  },
  mixin() {
    const store = requestContext.getStore();
    return store ? { requestId: store.requestId } : {};
  },
  transport: process.env.NODE_ENV === 'production' ? undefined : { target: 'pino-pretty' },
});
```

> The `mixin` is the clever part: **every** log line automatically carries the current request's ID, without threading a logger object through every function signature.

**3. Understand `AsyncLocalStorage`.** It maintains context across `await` boundaries — like thread-local storage, but for async call chains. Set it once per request and every downstream `logger.info()` picks it up, however deep.

**4. Add request middleware** early in `server/app.mjs`, right after the security headers:

```js
app.use((req, res, next) => {
  const requestId = randomUUID();
  res.setHeader('X-Request-Id', requestId);
  requestContext.run({ requestId, start: performance.now() }, () => {
    const done = () => {
      const ms = performance.now() - requestContext.getStore().start;
      logger.info({
        method: req.method,
        path: req.route?.path ?? req.path,   // route pattern, not the filled URL
        status: res.statusCode,
        durationMs: Math.round(ms),
      }, 'request');
      res.removeListener('finish', done);
    };
    res.on('finish', done);
    next();
  });
});
```

Log `req.route.path` (`/api/projects/:id`) rather than `req.path` (`/api/projects/abc-123`) — otherwise every request is a unique log key and aggregation is impossible.

**5. Redact carefully.** This app holds a user's creative work. Never log:

- Scene narration, prompts, notes (personal creative content)
- AI task text or results
- Full filesystem paths (log a basename or a hash)
- Anything from `providers.mjs` stderr — it may contain auth details

Log **shapes and counts**: `{ assetCount: 12, totalBytes: 4_000_000 }`, not the assets themselves.

**6. Instrument the genuinely slow paths.** `server/archive.mjs` `importArchive` is the best candidate — it has twelve distinct phases:

```js
const timer = logger.child({ operation: 'importArchive' });
const phase = (name, fn) => async (...args) => {
  const start = performance.now();
  try { return await fn(...args); }
  finally { timer.debug({ phase: name, ms: Math.round(performance.now() - start) }); }
};
```

**7. Add `Server-Timing`** so timings appear in DevTools → Network → Timing:

```js
res.setHeader('Server-Timing', `total;dur=${ms.toFixed(1)}, db;dur=${dbMs.toFixed(1)}`);
```

This is a genuinely delightful, underused feature — your server's internal timings show up in the browser's own waterfall.

**8. Write to a rotating file.** The app already writes `data/app.stdout.log`. Use pino's multistream to write both console and file, and cap size:

```js
pino.multistream([
  { stream: process.stdout },
  { stream: pino.destination({ dest: path.join(dataRoot, 'app.log'), mkdir: true, sync: false }) },
]);
```

Add a startup check that truncates or rotates when the file exceeds ~50 MB.

**9. Optionally expose `/api/logs/recent`** (dev only, loopback only) returning the last N lines as JSON, so you can surface a diagnostics panel in the UI.

### Testing

- Trigger an error; confirm the response's `X-Request-Id` appears in the log lines for that request
- Confirm a deep call (inside `store.mutate`) carries the same request ID
- Set `ASTRA_LOG_LEVEL=warn`; confirm debug lines disappear
- Grep the log for a known scene narration string — must not be present
- Check `Server-Timing` renders in DevTools

### Pitfalls

- **`AsyncLocalStorage` context is lost** across `setTimeout`/`setInterval` in some patterns and across manual `EventEmitter` boundaries. The SSE bus in US-08 is one such place — pass the ID explicitly there.
- Logging in a hot loop (per ZIP entry, per chunk) will dominate runtime. Use `trace` level and sample.
- `pino-pretty` must never run in production — it is slow and defeats structured output.
- Do not log the full error object for user-facing 400s; they are expected, not exceptional. Reserve `error` level for genuine 5xx.

### Concepts to read up on

`structured logging` · `correlation / trace IDs` · `AsyncLocalStorage` · `log levels` · `PII redaction` · `Server-Timing API` · `cardinality in metrics` · `OpenTelemetry`

---

## US-21 — Load only the code the current view needs

| | |
| --- | --- |
| **Difficulty** | ⭐⭐⭐ Advanced |
| **Effort** | ~2 days |
| **Concepts** | `React.lazy`, `Suspense`, dynamic `import()`, chunk splitting, bundle budgets, preloading |
| **Touches** | `src/App.tsx`, `vite.config.ts`, `package.json`, CI |
| **Depends on** | US-01 |

### Story

> As a user opening the app, I want the first view to appear as fast as possible, so that startup is not delayed by code for views I have not opened.

### Why this one

The production bundle is **282.13 KB (85.46 KB gzipped)** in one chunk. Everything loads up front: all seven views, `ProductionWorkspace`, `PlanReview`, and the entire `lucide-react` icon set.

For a localhost app the network cost is near zero — but **parse and execute time is not**, and that is the real lesson. This story teaches bundle analysis and the discipline of measuring what you ship.

### Acceptance criteria

- [ ] Initial chunk under 150 KB uncompressed
- [ ] Each non-default view loads as a separate chunk
- [ ] Loading a view shows a skeleton, never a blank screen
- [ ] Chunks preload on nav hover/focus so switching feels instant
- [ ] A bundle-size budget fails CI when exceeded
- [ ] Before/after measurements documented
- [ ] No layout shift when a lazy view mounts

### Implementation plan

**1. Measure first.**

```bash
npm.cmd install --save-dev rollup-plugin-visualizer
```

```ts
// vite.config.ts
import { visualizer } from 'rollup-plugin-visualizer';
export default defineConfig({
  plugins: [react(), visualizer({ filename: 'dist/stats.html', gzipSize: true })],
});
```

Build and open `dist/stats.html`. Expect `lucide-react` and `ProductionWorkspace` to be the largest contributors. **Record the numbers.**

**2. Check `lucide-react` first — it may be the whole problem.** `App.tsx` imports ~35 icons in one statement. Verify tree-shaking is actually working; if the whole library is landing in the bundle, switching to per-icon paths is a one-line fix worth more than all the code splitting:

```ts
import Film from 'lucide-react/dist/esm/icons/film';
```

**3. Split by view.** The seven views in `navItems` are the natural boundary:

```tsx
const ProductionWorkspace = lazy(() => import('./ProductionWorkspace'));
const AssetLibrary        = lazy(() => import('./views/AssetLibrary'));
const LearnView           = lazy(() => import('./views/LearnView'));
const CopilotView         = lazy(() => import('./views/CopilotView'));
const ResolveView         = lazy(() => import('./views/ResolveView'));
```

Keep **Storyboard** eager — it is the default view, and lazy-loading it just adds a round trip to first paint.

> This story is much easier after **US-03**'s sibling work in Tier 1 and the component extraction suggested in finding **F3**. `App.tsx` currently renders all views inline; you must extract them into modules before they can be split.

**4. Wrap in `Suspense` with a real skeleton** — reuse the `Async` component from **US-05**:

```tsx
<Suspense fallback={<ViewSkeleton view={view} />}>
  {view === 'production' && <ProductionWorkspace {...props} />}
  {view === 'assets' && <AssetLibrary {...props} />}
</Suspense>
```

A skeleton matching the target layout prevents the layout shift that a spinner causes.

**5. Preload on intent.** This is what makes lazy loading feel free:

```tsx
const preloaders: Record<View, () => Promise<unknown>> = {
  production: () => import('./ProductionWorkspace'),
  assets: () => import('./views/AssetLibrary'),
  // ...
};

<button
  onMouseEnter={() => void preloaders[item.id]?.()}
  onFocus={() => void preloaders[item.id]?.()}
  onClick={() => navigate(item.id)}
>
```

By the time the click lands, the chunk is usually already there. Dynamic `import()` is cached, so repeat calls are free.

**6. Configure manual chunks** for vendor code that changes rarely:

```ts
build: {
  rollupOptions: {
    output: {
      manualChunks: {
        react: ['react', 'react-dom'],
        icons: ['lucide-react'],
      },
    },
  },
  chunkSizeWarningLimit: 150,
}
```

Separating React means an app-code change does not invalidate the cached React chunk.

**7. Enforce a budget in CI:**

```bash
npm.cmd install --save-dev size-limit @size-limit/file
```

```json
"size-limit": [
  { "path": "dist/assets/index-*.js", "limit": "150 KB" },
  { "path": "dist/assets/*.css", "limit": "70 KB" }
]
```

Add `npm run size` to CI after the build. A budget that fails the build is the only kind that works — advisory budgets get ignored.

**8. Re-measure and document.** Compare initial chunk size, total transferred, and time-to-interactive in a Lighthouse run.

### Testing

- Build and confirm separate chunks in `dist/assets/`
- DevTools → Network, throttled: navigate to Production, watch the chunk load on demand
- Hover a nav item, then click — the chunk should already be cached
- Confirm no layout shift (Performance panel → Layout Shift regions)
- Break the budget deliberately; confirm CI fails

### Pitfalls

- **`React.lazy` requires a default export.** Named exports need `lazy(() => import('./X').then(m => ({ default: m.X })))`.
- Over-splitting is real. Dozens of tiny chunks means dozens of requests; each has overhead. View-level granularity is the sweet spot.
- A lazy component that throws on load needs an error boundary — `src/main.tsx` has one, but confirm it catches chunk-load failures (they fail differently from render errors).
- CSS is code-split too. Watch for a flash of unstyled content when a view's CSS arrives after its markup.

### Concepts to read up on

`code splitting` · `dynamic import` · `React.lazy and Suspense` · `tree shaking` · `manual chunks` · `performance budgets` · `preload vs prefetch` · `cumulative layout shift`

---

**Next:** [Tier 4 — Expert](TIER-4-EXPERT.md)
