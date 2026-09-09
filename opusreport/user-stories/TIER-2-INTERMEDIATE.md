# Tier 2 — Intermediate ⭐⭐

Seven stories, 1–2 days each. Multiple files, real design trade-offs, some redesign of existing behaviour.

**Back to** [the backlog index](../USER-STORIES.md) · **Previous:** [Tier 1](TIER-1-FOUNDATION.md)

---

## US-08 — See AI task progress the instant it changes

| | |
| --- | --- |
| **Difficulty** | ⭐⭐ Intermediate |
| **Effort** | ~1.5 days |
| **Concepts** | Server-Sent Events, streaming HTTP responses, `EventSource`, reconnection, backpressure |
| **Touches** | `server/app.mjs`, `src/App.tsx`, `src/workspace.ts`, `tests/server.test.mjs` |
| **Depends on** | — |
| **Unblocks** | US-22 |

### Story

> As someone waiting on an AI task, I want the status to update the moment it changes, so that I am not watching a stale screen wondering whether anything is happening.

### Why this one

`src/App.tsx` currently polls:

```tsx
const interval = window.setInterval(() => { if (view === 'copilot') void refresh(); }, 3500);
```

Every 3.5 seconds, only while the Copilot view is open. So a task that completes in 200 ms can appear stuck for over three seconds, and a task that completes while you are on another view goes unnoticed until you navigate back.

SSE is the right tool here: **one-directional, server-to-client, text-based, and it reconnects automatically.** WebSockets would be overkill — you never need client-to-server messages on this channel. Choosing the simpler protocol *is* the lesson.

### Acceptance criteria

- [ ] `GET /api/projects/:id/events` streams `text/event-stream`
- [ ] Job state changes push within ~100 ms
- [ ] The client reconnects automatically after a dropped connection
- [ ] Polling is removed entirely
- [ ] Heartbeats keep the connection alive through proxies/timeouts
- [ ] Disconnects clean up listeners — no leaks after 100 connect/disconnect cycles
- [ ] Server shutdown closes all streams cleanly

### Implementation plan

**1. Add an event bus** in `server/app.mjs`, inside `createApp` alongside the existing `controllers` Map:

```js
import { EventEmitter } from 'node:events';

const bus = new EventEmitter();
bus.setMaxListeners(50); // otherwise Node warns at 11 concurrent streams
```

**2. Emit on every job state transition.** The job lifecycle already funnels through `store.saveJob`. Wrap those call sites:

```js
const publishJob = async (projectId, job) => {
  await store.saveJob(projectId, job);
  bus.emit(`project:${projectId}`, { type: 'job', job });
};
```

Replace each `await store.saveJob(p.id, job)` in the `POST /jobs` handler and the cancel route with `await publishJob(...)`.

**3. Implement the SSE endpoint.** The header block matters — get any of these wrong and it will buffer:

```js
app.get('/api/projects/:id/events', async (req, res) => {
  await store.read(req.params.id);            // 404s for unknown projects

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',                // disable proxy buffering
  });
  res.flushHeaders();

  const send = (payload) => {
    res.write(`event: ${payload.type}\n`);
    res.write(`data: ${JSON.stringify(payload)}\n\n`);   // blank line terminates
  };

  send({ type: 'hello', revision: 0 });

  const channel = `project:${req.params.id}`;
  const onEvent = (payload) => send(payload);
  bus.on(channel, onEvent);

  const heartbeat = setInterval(() => res.write(': ping\n\n'), 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    bus.off(channel, onEvent);
  });
});
```

> The **two** trailing newlines are the message terminator. One newline and nothing is ever delivered. The `: ping` line is an SSE comment — ignored by the client but keeps the socket warm.

**4. Register it before the `/api` 404 handler**, and exclude it from the `express.json` body parser (it has no body).

**5. Consume it on the client.** Replace the polling effect in `App.tsx`:

```tsx
useEffect(() => {
  if (!project?.id) return;
  const source = new EventSource(`/api/projects/${project.id}/events`);

  source.addEventListener('job', event => {
    const { job } = JSON.parse((event as MessageEvent).data);
    setJobs(previous => {
      const next = previous.filter(j => j.id !== job.id);
      return [job, ...next].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });
  });

  source.onerror = () => { /* EventSource retries on its own; do not close here */ };

  return () => source.close();
}, [project?.id]);
```

Keep one initial `GET /jobs` fetch for the backlog — SSE only carries changes from the moment you connect.

**6. Close streams on shutdown.** The `close` function returned by `createApp` aborts job controllers; extend it to end all open SSE responses, or `server.close()` will hang waiting on keep-alive connections.

**7. Note the connection limit.** HTTP/1.1 allows ~6 connections per origin per browser. One SSE stream per tab is fine; one per component is not. Keep it at the `App` level.

### Testing

```js
test('job state changes stream over SSE', async () => {
  const response = await fetch(`${base}/api/projects/${id}/events`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  await fetch(`${base}/api/projects/${id}/jobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'codex', task: 'test' }),
  });

  let buffer = '';
  while (!buffer.includes('event: job')) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
  }
  assert.match(buffer, /event: job/);
  await reader.cancel();
});
```

Also verify manually: open DevTools → Network → the events request → **EventStream** tab shows messages arriving live.

### Pitfalls

- **Buffering is the classic failure.** If nothing arrives, check `flushHeaders()`, the double newline, and any compression middleware. `compression` will happily buffer an event stream forever.
- **Leaked listeners.** Every `bus.on` needs a matching `off` in `req.on('close')`. Test by connecting and disconnecting 100 times, then checking `bus.listenerCount()`.
- **`EventSource` auto-reconnects** with its own backoff. Do not call `.close()` in `onerror` or you defeat it.
- `EventSource` cannot send custom headers. Fine here — same-origin cookies and the existing host check cover it.

### Concepts to read up on

`Server-Sent Events` · `text/event-stream` · `EventSource` · `Last-Event-ID` · `HTTP keep-alive` · `head-of-line blocking` · `SSE vs WebSocket vs long polling`

---

## US-09 — Reorder scenes by dragging them

| | |
| --- | --- |
| **Difficulty** | ⭐⭐ Intermediate |
| **Effort** | ~2 days |
| **Concepts** | Pointer events, drag-and-drop, accessible reordering, optimistic UI, `prefers-reduced-motion` |
| **Touches** | `src/App.tsx`, new `src/SceneList.tsx`, `src/styles.css` |
| **Depends on** | US-01 (strongly recommended) |

### Story

> As someone restructuring a story, I want to drag scenes into a new order, so that reordering feels like handling physical cards rather than clicking arrows repeatedly.

### Why this one

Reordering today uses `moveScene(id, direction)` with up/down arrow buttons — a swap of adjacent array elements. Moving scene 10 to position 1 takes **nine clicks**.

This teaches pointer events and, more importantly, that **drag-and-drop is an enhancement, never the only path.** The arrow buttons must stay.

### Acceptance criteria

- [ ] Scenes reorder by dragging with mouse and touch
- [ ] A clear drop indicator shows where the scene will land
- [ ] Arrow buttons continue to work unchanged
- [ ] Keyboard reordering works: focus a scene, `Space` to lift, arrows to move, `Space` to drop, `Escape` to cancel
- [ ] Screen readers announce each move ("Scene 3 moved to position 1 of 10")
- [ ] Reorder marks the project dirty; no server call until save
- [ ] Animations respect `prefers-reduced-motion`

### Implementation plan

**1. Choose your approach.**

| Option | Verdict |
| --- | --- |
| HTML5 Drag and Drop API | ❌ Avoid. No touch support, unstyleable drag image, notoriously inconsistent |
| **Pointer Events, hand-rolled** | ✅ **Recommended** — unified mouse/touch/pen, full control, best learning |
| `@dnd-kit/core` | ✅ Reasonable — excellent a11y built in; less learning, faster result |

Hand-roll it with Pointer Events. That is where the learning is; the library is the fallback if you run short on time.

**2. Track drag state:**

```tsx
interface DragState {
  id: string;
  startIndex: number;
  overIndex: number;
  pointerY: number;
  offsetY: number;
}
const [drag, setDrag] = useState<DragState | null>(null);
```

**3. Start the drag on `pointerdown` on a dedicated handle.** Capture the pointer so events keep flowing even if it leaves the element:

```tsx
const onPointerDown = (event: React.PointerEvent, id: string, index: number) => {
  if (event.button !== 0) return;                      // left button only
  (event.target as Element).setPointerCapture(event.pointerId);
  const rect = event.currentTarget.getBoundingClientRect();
  setDrag({ id, startIndex: index, overIndex: index, pointerY: event.clientY, offsetY: event.clientY - rect.top });
};
```

> `setPointerCapture` is the key API. Without it, moving faster than the browser repaints drops the drag.

**4. Compute the target index on `pointermove`.** Measure once at drag start, not on every move:

```tsx
const rects = useRef<DOMRect[]>([]);
// on pointerdown: rects.current = itemRefs.current.map(el => el.getBoundingClientRect());

const overIndex = rects.current.findIndex(r => event.clientY < r.top + r.height / 2);
```

Reading layout inside `pointermove` forces synchronous reflow on every frame — the most common cause of janky drag.

**5. Commit on `pointerup`:**

```tsx
const scenes = [...project.scenes];
const [moved] = scenes.splice(drag.startIndex, 1);
scenes.splice(drag.overIndex, 0, moved);
change({ scenes });     // marks dirty; saved on next explicit save
setDrag(null);
```

Use `splice`-based move, **not** the adjacent swap that `moveScene` uses — swapping repeatedly produces wrong results for multi-position moves.

**6. Add keyboard reordering.** This is the part most implementations skip:

```tsx
const [lifted, setLifted] = useState<string | null>(null);

// Space/Enter toggles lift; ArrowUp/Down move while lifted; Escape cancels
```

Set `aria-grabbed` on the lifted item and announce every move through the live region from **US-04**.

**7. Style the states.** Use `transform: translateY()` for movement — it is compositor-only and does not trigger layout. Gate transitions:

```css
@media (prefers-reduced-motion: no-preference) {
  .scene-row { transition: transform 160ms ease; }
}
```

### Testing

- Drag with a mouse; drag with touch emulation in DevTools; drag with a stylus if available
- Drag scene 10 above scene 1 — confirm the order, not just adjacent swap
- Reorder entirely by keyboard, then verify a screen reader announces positions
- Drag, then press `Escape` mid-drag — the original order must be restored
- Playwright: `page.mouse.down()` → `move()` → `up()`, then assert the resulting order

### Pitfalls

- **`touch-action: none`** is required on the drag handle or the browser will scroll instead of dragging.
- **Never key a list item by array index** while reordering — React will reuse the wrong DOM nodes. Scene IDs are UUIDs; use those.
- Auto-scroll when dragging near a viewport edge is a genuinely fiddly extra. Ship without it first.
- Long lists benefit from virtualization (**US-16**), but the two features interact badly. Do drag first.

### Concepts to read up on

`Pointer Events API` · `setPointerCapture` · `touch-action` · `layout thrashing` · `compositor-only properties` · `aria-grabbed` · `optimistic UI`

---

## US-10 — Trust the interface the way we trust the server

| | |
| --- | --- |
| **Difficulty** | ⭐⭐ Intermediate |
| **Effort** | ~2 days |
| **Concepts** | Vitest, React Testing Library, user-centric queries, MSW, test philosophy |
| **Touches** | `vitest.config.ts`, `src/**/*.test.tsx`, `package.json`, `.github/workflows/ci.yml` |
| **Depends on** | US-01 |
| **Unblocks** | US-25 |

### Story

> As a developer changing the interface, I want fast tests that fail when I break behaviour, so that I can refactor without manually clicking through every view.

### Why this one

Finding **F2** from the engineering review: **zero frontend unit tests.** All UI confidence rests on two Playwright specs that take ~1.2 minutes and exercise only the happy path.

The server has 47 focused tests and is refactored confidently. The frontend has none and is not. This story closes that gap and teaches the most valuable testing idea in modern frontend work: **test what the user does, not what the component contains.**

### Acceptance criteria

- [ ] `npm run test:unit` runs Vitest in under 10 seconds
- [ ] At least 20 component tests across 5+ components
- [ ] Tests query by role and label, never by CSS class or test ID where a role exists
- [ ] Network calls are intercepted with MSW, not by mocking `fetch` directly
- [ ] `PlanReview` staleness logic is covered — it is the subtlest logic in the UI
- [ ] CI runs unit tests

### Implementation plan

**1. Install**

```bash
npm.cmd install --save-dev vitest @vitest/ui jsdom \
  @testing-library/react @testing-library/user-event @testing-library/jest-dom msw
```

**2. Create `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
```

`src/test-setup.ts`:

```ts
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
afterEach(cleanup);
```

**3. Add scripts.** Note the existing `test` script uses `node --test` for server tests — keep them separate:

```json
"test:unit": "vitest run",
"test:unit:watch": "vitest",
"test:all": "npm run test && npm run test:unit"
```

**4. Learn the query priority.** This is the core lesson:

| Priority | Query | Why |
| --- | --- | --- |
| 1 | `getByRole` | How assistive tech sees it |
| 2 | `getByLabelText` | How form controls are identified |
| 3 | `getByText` | How sighted users find content |
| 4 | `getByTestId` | Escape hatch only |

A test that passes with `getByRole('button', { name: /save/i })` proves the button is *reachable*. A test using `.querySelector('.btn-save')` proves nothing about usability.

**5. Start with `Field.tsx`** — small, pure, and it does non-obvious `cloneElement` ARIA wiring:

```tsx
test('associates the label and hint with its control', () => {
  render(<Field label="Scene title" hint="Keep it short"><input /></Field>);
  const input = screen.getByRole('textbox', { name: 'Scene title' });
  expect(input).toHaveAccessibleDescription('Keep it short');
});

test('does not override an explicit aria-label', () => {
  render(<Field label="Outer"><input aria-label="Inner" /></Field>);
  expect(screen.getByRole('textbox', { name: 'Inner' })).toBeInTheDocument();
});
```

**6. Set up MSW** for components that fetch:

```ts
// src/test-server.ts
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

export const server = setupServer(
  http.get('/api/projects/:id/readiness', () =>
    HttpResponse.json({ checks: [], ready: true, counts: {}, totalDuration: 0 })),
);
```

MSW intercepts at the network layer, so your component uses real `fetch` and real `api()`. Mocking the `api` module instead would let a broken URL pass.

**7. Cover `PlanReview` staleness.** This is the highest-value target — subtle logic, real consequences:

```tsx
const stale = !!preview && (dirty || project.revision !== preview.baseRevision || text !== previewText);
```

Three independent ways to go stale. Test each:

```tsx
test('blocks applying a proposal after the project revision changes', async () => {
  const user = userEvent.setup();
  const { rerender } = render(<PlanReview {...props} project={{ ...project, revision: 1 }} />);
  await user.click(screen.getByRole('button', { name: /review proposal/i }));
  rerender(<PlanReview {...props} project={{ ...project, revision: 2 }} />);
  expect(screen.getByRole('button', { name: /apply/i })).toBeDisabled();
  expect(screen.getByText(/review the proposal again/i)).toBeInTheDocument();
});
```

**8. Cover `sceneTake` in `workspace.ts`** — pure function, easy, and its fallback rule ("latest assigned asset when none selected") is real business logic mirrored in three places across the codebase.

**9. Suggested coverage targets**

| Component | Tests |
| --- | --- |
| `Field` | 3 — label wiring, hint description, explicit `aria-label` |
| `workspace.ts` | 5 — `sceneTake` fallbacks, `time()` formatting, `api()` error extraction |
| `PlanReview` | 5 — preview, three staleness paths, apply |
| `MediaControls` | 4 — take selection, trim warning, metadata display |
| `AsyncState` (US-05) | 5 — one per state |

**10. Add to CI** after the lint step.

### Testing

Meta-test: comment out a line of logic and confirm a test fails. A test suite that stays green when you break the code is worse than none.

### Pitfalls

- **`userEvent` over `fireEvent`.** `fireEvent.click` dispatches one event; `userEvent.click` simulates the full sequence (pointerdown, mousedown, focus, pointerup, mouseup, click). Only the latter catches focus bugs.
- **`await userEvent.setup()` per test**, and `await` every interaction — v14+ is fully async.
- jsdom has no layout engine. `getBoundingClientRect` returns zeros. Anything measurement-based (US-09, US-16) belongs in Playwright.
- Do not test implementation details. Asserting on `useState` values couples tests to refactors.

### Concepts to read up on

`testing library query priority` · `implementation detail testing` · `MSW` · `user-event vs fire-event` · `accessible name computation` · `test pyramid vs testing trophy`

---

## US-11 — Scrub to the middle of a long video instantly

| | |
| --- | --- |
| **Difficulty** | ⭐⭐ Intermediate |
| **Effort** | ~1 day |
| **Concepts** | HTTP Range requests, `206 Partial Content`, `Accept-Ranges`, streaming, `Content-Range` |
| **Touches** | `server/app.mjs`, `tests/server.test.mjs` |
| **Depends on** | — |

### Story

> As someone reviewing a 500 MB final render, I want to jump to the two-minute mark instantly, so that I can check a specific moment without downloading the whole file.

### Why this one

The asset route currently ends with:

```js
res.sendFile(path.join(store.dir(p.id), 'assets', assetDiskName(a)));
```

Express's `sendFile` **does** handle ranges — so seeking mostly works today. That makes this an ideal learning story: implement it manually to understand what the framework has been doing, then decide whether to keep your version.

The app allows 2 GB uploads and the review workflow centres on watching a real render. Range handling is load-bearing here, not decorative.

### Acceptance criteria

- [ ] Responses include `Accept-Ranges: bytes`
- [ ] A `Range: bytes=N-M` request returns `206` with correct `Content-Range` and `Content-Length`
- [ ] Open-ended (`bytes=500-`) and suffix (`bytes=-500`) ranges work
- [ ] Unsatisfiable ranges return `416` with `Content-Range: bytes */<size>`
- [ ] Malformed `Range` headers fall back to a normal `200`
- [ ] Multi-range requests are rejected or coalesced deliberately
- [ ] Existing CSP sandbox and MIME allow-listing are preserved

### Implementation plan

**1. Understand the protocol.**

```
GET /file          →  200 OK, Accept-Ranges: bytes, Content-Length: 1000000
GET /file          →  Range: bytes=500-999
                   ←  206 Partial Content
                      Content-Range: bytes 500-999/1000000
                      Content-Length: 500
```

`Content-Range` is **inclusive on both ends**. `bytes 0-499/1000` is 500 bytes. Off-by-one here corrupts video in ways that look like codec bugs.

**2. Rewrite the handler:**

```js
app.get('/api/projects/:id/assets/:assetId/file', async (req, res) => {
  const p = await store.read(req.params.id);
  const a = p.assets.find(x => x.id === req.params.assetId);
  if (!a) throw new AppError('Asset not found', 404);

  const safeType = kinds[path.extname(a.filename).toLowerCase()]?.[1];
  const file = path.join(store.dir(p.id), 'assets', assetDiskName(a));
  const stat = await fs.stat(file);

  res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
  res.type(safeType || 'application/octet-stream');
  if (!safeType) res.attachment(a.filename);

  const range = parseRange(req.headers.range, stat.size);

  if (range === 'invalid') {
    res.setHeader('Content-Range', `bytes */${stat.size}`);
    return res.status(416).end();
  }

  if (!range) {
    res.setHeader('Content-Length', stat.size);
    return createReadStream(file).pipe(res);
  }

  const { start, end } = range;
  res.status(206);
  res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
  res.setHeader('Content-Length', end - start + 1);
  createReadStream(file, { start, end }).pipe(res);
});
```

**3. Write the parser carefully** — this is the substance of the story:

```js
function parseRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;                       // malformed → ignore, send 200

  const [, rawStart, rawEnd] = match;
  if (rawStart === '' && rawEnd === '') return null;

  let start, end;
  if (rawStart === '') {
    // Suffix range: last N bytes
    const suffix = Number(rawEnd);
    if (suffix === 0) return 'invalid';
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd === '' ? size - 1 : Number(rawEnd);
  }

  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return 'invalid';
  if (start > end || start >= size) return 'invalid';
  return { start, end: Math.min(end, size - 1) };
}
```

> Note the three distinct outcomes: `null` (no/ignorable range → 200), `'invalid'` (→ 416), and a range object (→ 206). Conflating them is the usual bug.

**4. Handle client aborts.** Seeking cancels in-flight requests constantly:

```js
const stream = createReadStream(file, { start, end });
res.on('close', () => stream.destroy());
stream.on('error', () => res.destroy());
```

Without this you leak file descriptors — and on Windows, an open handle blocks the file from being deleted.

**5. Reject multi-range** (`bytes=0-99,200-299`). It requires `multipart/byteranges` and no video player uses it. The regex above already rejects it, which is the correct trade-off — but understand *why* you are declining.

### Testing

```js
test('a byte range returns 206 with an exact slice', async () => {
  const full = await fetch(url);
  const bytes = Buffer.from(await full.arrayBuffer());

  const partial = await fetch(url, { headers: { Range: 'bytes=10-19' } });
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get('content-range'), `bytes 10-19/${bytes.length}`);
  assert.equal(partial.headers.get('content-length'), '10');
  assert.deepEqual(Buffer.from(await partial.arrayBuffer()), bytes.subarray(10, 20));
});

test('an unsatisfiable range returns 416', async () => {
  const response = await fetch(url, { headers: { Range: 'bytes=999999999-' } });
  assert.equal(response.status, 416);
  assert.match(response.headers.get('content-range'), /^bytes \*\/\d+$/);
});
```

Also test suffix ranges, open-ended ranges, and a malformed header falling back to 200. Manually: load a long video, drag the scrubber to the end, and watch DevTools show a `206` rather than a full re-download.

### Pitfalls

- **Inclusive end.** `Content-Length` is `end - start + 1`. This is the number-one bug in range implementations.
- `Content-Range` on a **416** uses `*` for the range: `bytes */1000`.
- Do not set `Content-Length` and also let the stream write more bytes — Node will error.
- Safari is aggressive with ranges, often opening with `bytes=0-1` to probe. Handle tiny ranges correctly.

### Concepts to read up on

`RFC 9110 range requests` · `206 Partial Content` · `416 Range Not Satisfiable` · `Accept-Ranges` · `byte serving` · `progressive download vs streaming`

---

## US-12 — Undo a mistake without reloading

| | |
| --- | --- |
| **Difficulty** | ⭐⭐ Intermediate |
| **Effort** | ~2 days |
| **Concepts** | Command pattern, `useReducer`, immutable updates, history stacks, structural sharing |
| **Touches** | `src/App.tsx`, new `src/history.ts`, new `src/projectReducer.ts` |
| **Depends on** | — |
| **Unblocks** | US-22 |

### Story

> As someone editing a shot list, I want `Ctrl+Z` to undo my last change, so that a mis-drag or accidental delete does not cost me work.

### Why this one

Server-side revision history exists (50 revisions) — but it only captures **saved** states. In-session edits have no undo at all. Delete a scene by accident and your only recovery is discarding every unsaved change.

This teaches the command pattern and `useReducer` — the natural next step beyond scattered `useState` calls. `App.tsx` currently has ~24 of them.

### Acceptance criteria

- [ ] `Ctrl+Z` undoes, `Ctrl+Shift+Z` and `Ctrl+Y` redo
- [ ] History holds at least 50 in-session steps
- [ ] Redo is cleared when a new edit occurs after an undo
- [ ] Typing coalesces — a sentence is one undo step, not one per keystroke
- [ ] Saving clears history (the server becomes the source of truth)
- [ ] Undo/redo buttons show what will be undone ("Undo delete scene")
- [ ] Memory stays bounded with 200 scenes and 500 assets

### Implementation plan

**1. Model edits as actions**, not raw state writes — in `src/projectReducer.ts`:

```ts
export type ProjectAction =
  | { type: 'scene/update'; id: string; patch: Partial<Scene>; label: string }
  | { type: 'scene/add'; scene: Scene }
  | { type: 'scene/remove'; id: string }
  | { type: 'scene/reorder'; from: number; to: number }
  | { type: 'project/update'; patch: Partial<Project>; label: string };

export function projectReducer(state: Project, action: ProjectAction): Project {
  switch (action.type) {
    case 'scene/update':
      return { ...state, scenes: state.scenes.map(s => s.id === action.id ? { ...s, ...action.patch } : s) };
    case 'scene/remove':
      return {
        ...state,
        scenes: state.scenes.filter(s => s.id !== action.id),
        assets: state.assets.map(a => a.sceneId === action.id ? { ...a, sceneId: '' } : a),
        reviewNotes: state.reviewNotes.map(n => n.sceneId === action.id ? { ...n, sceneId: '' } : n),
      };
    // ...
  }
}
```

Note `scene/remove` reproduces the cascading cleanup already in `deleteScene`. Centralising it is a side benefit.

**2. Wrap the reducer with history** in `src/history.ts`:

```ts
export interface History<T> { past: T[]; present: T; future: T[]; labels: string[] }

const LIMIT = 50;

export function withHistory<T, A extends { type: string; label?: string }>(
  reducer: (state: T, action: A) => T,
) {
  return (history: History<T>, action: A | { type: 'undo' } | { type: 'redo' } | { type: 'reset'; state: T }): History<T> => {
    switch (action.type) {
      case 'undo': {
        if (!history.past.length) return history;
        const previous = history.past.at(-1)!;
        return {
          past: history.past.slice(0, -1),
          present: previous,
          future: [history.present, ...history.future],
          labels: history.labels.slice(0, -1),
        };
      }
      case 'redo': {
        if (!history.future.length) return history;
        const [next, ...rest] = history.future;
        return { past: [...history.past, history.present], present: next, future: rest, labels: history.labels };
      }
      case 'reset':
        return { past: [], present: (action as { state: T }).state, future: [], labels: [] };
      default: {
        const next = reducer(history.present, action as A);
        if (next === history.present) return history;      // no-op, do not record
        return {
          past: [...history.past, history.present].slice(-LIMIT),
          present: next,
          future: [],                                       // new edit clears redo
          labels: [...history.labels, (action as A).label ?? action.type].slice(-LIMIT),
        };
      }
    }
  };
}
```

**3. Understand why memory is fine.** Storing 50 whole `Project` objects sounds expensive, but reducers use **structural sharing** — an untouched scene is the *same object reference* across every snapshot. Only the changed path is new. 50 snapshots of a 200-scene project cost roughly one project plus 50 small deltas.

> This is the conceptual heart of the story. Immutable updates make history cheap.

**4. Coalesce typing.** Without this, undo after typing a sentence removes one character:

```ts
const shouldMerge = (previous: ProjectAction | null, next: ProjectAction) =>
  previous?.type === 'scene/update'
  && next.type === 'scene/update'
  && previous.id === next.id
  && Object.keys(previous.patch)[0] === Object.keys(next.patch)[0]
  && Date.now() - lastEditAt < 600;
```

When merging, replace the top of `past` instead of pushing.

**5. Wire the shortcuts** through the US-06 registry (or a direct listener if that story is not done). Remember `Ctrl+Z` inside a focused `<textarea>` should use the browser's **native** text undo — check `isTyping(event.target)` and let it through.

**6. Reset history on save and on project switch.** After a successful `PUT`, dispatch `{ type: 'reset', state: savedProject }` — the server's saved revision is now the baseline.

**7. Label actions for the UI:** "Undo delete scene", "Redo reorder scenes". Pull from `history.labels.at(-1)`.

### Testing

Unit-test the reducer (pure function, trivial to test):

```ts
test('a new edit after undo clears the redo stack', () => {
  let h = { past: [], present: project, future: [], labels: [] };
  h = reduce(h, addScene);
  h = reduce(h, { type: 'undo' });
  expect(h.future).toHaveLength(1);
  h = reduce(h, renameScene);
  expect(h.future).toHaveLength(0);
});
```

Then E2E: delete a scene, `Ctrl+Z`, confirm it returns with its asset assignments intact.

### Pitfalls

- **Undo must not un-save.** History is in-session only. Server revisions are separate — do not blur them.
- Actions that hit the server (asset upload, delete) **cannot** be undone client-side. Either exclude them from history or make undo re-issue a server call. Excluding them is simpler and honest.
- `structuredClone` in a reducer destroys structural sharing and makes history genuinely expensive. Use spread updates.
- Reducers must stay pure — no `Date.now()`, no `crypto.randomUUID()` inside. Generate IDs in the action creator.

### Concepts to read up on

`command pattern` · `useReducer` · `structural sharing` · `persistent data structures` · `undo coalescing` · `memento pattern` · `Immer`

---

## US-13 — Find any scene or asset instantly, and share the link

| | |
| --- | --- |
| **Difficulty** | ⭐⭐ Intermediate |
| **Effort** | ~1.5 days |
| **Concepts** | Debouncing, `URLSearchParams`, History API, derived state, deep linking |
| **Touches** | `src/App.tsx`, new `src/useUrlState.ts`, new `src/SearchBar.tsx` |
| **Depends on** | — |

### Story

> As someone with a 40-scene project, I want to search scenes and assets and have the URL reflect where I am, so that I can find things fast and reopen exactly this view later.

### Why this one

The app has **no routing at all** — `view`, `sceneId`, and `lessonId` are `useState` only. Reload and you are back at the Storyboard. You cannot bookmark a scene or send yourself a link.

This teaches **the URL as state**, which is one of the most underrated ideas in web development, plus the difference between debouncing and throttling.

### Acceptance criteria

- [ ] A search box filters scenes and assets by title, narration, prompt, and filename
- [ ] Input is debounced (~250 ms); typing never stutters
- [ ] URL reflects `view`, `scene`, and `q` — e.g. `/?view=storyboard&scene=abc&q=garden`
- [ ] Reloading restores the exact view
- [ ] Back/forward buttons work
- [ ] Matches are highlighted
- [ ] No results shows a useful empty state
- [ ] Typing search does **not** create a history entry per keystroke

### Implementation plan

**1. Build a URL state hook** in `src/useUrlState.ts`:

```ts
export function useUrlState<T extends Record<string, string>>(defaults: T) {
  const [state, setState] = useState<T>(() => {
    const params = new URLSearchParams(window.location.search);
    return Object.fromEntries(
      Object.entries(defaults).map(([k, v]) => [k, params.get(k) ?? v]),
    ) as T;
  });

  const update = useCallback((patch: Partial<T>, replace = false) => {
    setState(previous => {
      const next = { ...previous, ...patch };
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(next)) if (v && v !== defaults[k]) params.set(k, v);
      const url = params.toString() ? `?${params}` : window.location.pathname;
      replace ? window.history.replaceState(null, '', url)
              : window.history.pushState(null, '', url);
      return next;
    });
  }, [defaults]);

  useEffect(() => {
    const onPop = () => {
      const params = new URLSearchParams(window.location.search);
      setState(Object.fromEntries(
        Object.entries(defaults).map(([k, v]) => [k, params.get(k) ?? v]),
      ) as T);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [defaults]);

  return [state, update] as const;
}
```

> **`pushState` vs `replaceState` is the design decision here.** Navigation (changing view) should `push` — back should return you. Search keystrokes should `replace` — otherwise typing "garden" leaves six history entries and back becomes useless.

Omitting default values keeps URLs clean.

**2. Debounce the query.** Debounce = wait until input stops. Throttle = fire at most every N ms. Search wants **debounce**:

```ts
export function useDebounced<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
```

Keep the input **controlled by the immediate value** (so typing feels instant) and filter by the debounced value.

**3. Filter as derived state — never store it:**

```ts
const query = debouncedQuery.trim().toLowerCase();
const visibleScenes = useMemo(() => {
  if (!query) return project.scenes;
  return project.scenes.filter(s =>
    [s.title, s.narration, s.visualPrompt, s.purpose, s.camera]
      .some(field => field.toLowerCase().includes(query)));
}, [project.scenes, query]);
```

Storing filtered results in state creates two sources of truth that drift. Derive it.

**4. Highlight matches** without `dangerouslySetInnerHTML`:

```tsx
function Highlight({ text, query }: { text: string; query: string }) {
  if (!query) return <>{text}</>;
  const parts = text.split(new RegExp(`(${escapeRegExp(query)})`, 'ig'));
  return <>{parts.map((part, i) =>
    part.toLowerCase() === query.toLowerCase() ? <mark key={i}>{part}</mark> : part)}</>;
}
```

`escapeRegExp` is mandatory — a user typing `(` would otherwise throw.

**5. Add the search input with proper semantics:**

```tsx
<input type="search" role="searchbox" aria-label="Search scenes and assets"
       value={rawQuery} onChange={e => setRawQuery(e.target.value)} />
<p aria-live="polite">{visibleScenes.length} scenes match</p>
```

The live region reuses **US-04**.

**6. Migrate `view`, `sceneId`, `lessonId`** from `useState` to `useUrlState`. Validate on read — a URL with `?scene=deleted-id` must fall back gracefully, not crash.

### Testing

- Type a query, reload — results persist
- Navigate views, press back — returns to the previous view, not the previous keystroke
- Search for `(` — must not throw
- Open a URL with a nonexistent scene ID — falls back to the first scene
- Playwright: `await page.goto('/?view=production&q=mars')` and assert state

### Pitfalls

- **`pushState` on every keystroke** destroys the back button. This is the mistake to avoid.
- Vite's dev server serves the SPA at `/` — query strings work, but path-based routes need `historyApiFallback`. In production, `server/index.mjs` already falls back to `index.html`, so paths would work too.
- Debounce delay under ~150 ms defeats the purpose; over ~400 ms feels laggy. 250 ms is the sweet spot.
- Do not debounce the *controlled input value* — only the derived query. Debouncing the input makes typing feel broken.

### Concepts to read up on

`History API` · `pushState vs replaceState` · `debounce vs throttle` · `derived state` · `URL as single source of truth` · `deep linking` · `regex escaping`

---

## US-14 — Verify a 2 GB file without freezing the browser

| | |
| --- | --- |
| **Difficulty** | ⭐⭐ Intermediate |
| **Effort** | ~1.5 days |
| **Concepts** | Web Workers, `postMessage`, transferable objects, `SubtleCrypto`, streaming file reads |
| **Touches** | new `src/checksum.worker.ts`, `src/workspace.ts`, `src/App.tsx`, `vite.config.ts` |
| **Depends on** | — |

### Story

> As someone importing a large video, I want the app to verify the file's checksum before uploading without the interface locking up, so that I know the file arrived intact and I can keep working while it happens.

### Why this one

The server computes SHA-256 for every asset (`server/media.mjs`), but the client sends bytes blind. If a file is corrupt on disk, you discover it after a 2 GB upload.

Computing SHA-256 on the main thread for 2 GB would freeze the tab for many seconds. This is the canonical Web Worker use case, and it teaches the most important concept in browser performance: **the main thread is for the user interface, nothing else.**

### Acceptance criteria

- [ ] Checksums compute in a Worker; the UI stays fully responsive
- [ ] Progress reports during hashing
- [ ] Files are read in chunks — never loaded whole into memory
- [ ] The client checksum is sent and compared server-side
- [ ] A mismatch fails the upload with a clear message
- [ ] Falls back gracefully where Workers or `crypto.subtle` are unavailable
- [ ] Hashing can be cancelled

### Implementation plan

**1. Know the constraint.** `crypto.subtle.digest()` is one-shot — it takes a whole buffer and has no streaming/incremental API. For 2 GB that means 2 GB in memory. So either:

| Approach | Trade-off |
| --- | --- |
| `crypto.subtle.digest` on the whole file | ❌ 2 GB in RAM |
| A JS SHA-256 that supports chunked update | ✅ Constant memory, slower per byte |
| Hash only the first + last N MB plus size | ✅ Fast, weaker guarantee |

Use a chunked implementation (`hash-wasm` is excellent and WASM-fast), or implement SHA-256 yourself if the goal is learning. `hash-wasm` is the pragmatic choice.

**2. Create `src/checksum.worker.ts`:**

```ts
import { createSHA256 } from 'hash-wasm';

const CHUNK = 8 * 1024 * 1024; // 8 MiB

self.onmessage = async (event: MessageEvent<{ file: File; id: string }>) => {
  const { file, id } = event.data;
  try {
    const hasher = await createSHA256();
    hasher.init();
    let offset = 0;
    while (offset < file.size) {
      const slice = file.slice(offset, offset + CHUNK);
      const buffer = await slice.arrayBuffer();
      hasher.update(new Uint8Array(buffer));
      offset += CHUNK;
      self.postMessage({ id, type: 'progress', percent: Math.round(offset / file.size * 100) });
    }
    self.postMessage({ id, type: 'done', sha256: hasher.digest('hex') });
  } catch (error) {
    self.postMessage({ id, type: 'error', message: (error as Error).message });
  }
};
```

`file.slice()` returns a `Blob` that references disk — it does not copy. Only the 8 MiB chunk is ever resident.

**3. Vite handles workers natively.** No config needed:

```ts
const worker = new Worker(new URL('./checksum.worker.ts', import.meta.url), { type: 'module' });
```

The `new URL(..., import.meta.url)` form is what lets Vite find and bundle it. A plain string path will not work in production.

**4. Wrap it in a promise API** in `src/workspace.ts`:

```ts
export function checksumFile(file: File, onProgress: (p: number) => void, signal?: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    const worker = new Worker(new URL('./checksum.worker.ts', import.meta.url), { type: 'module' });
    const id = crypto.randomUUID();
    const finish = (fn: () => void) => { worker.terminate(); fn(); };

    worker.onmessage = ({ data }) => {
      if (data.id !== id) return;
      if (data.type === 'progress') onProgress(data.percent);
      if (data.type === 'done') finish(() => resolve(data.sha256));
      if (data.type === 'error') finish(() => reject(new Error(data.message)));
    };
    worker.onerror = event => finish(() => reject(new Error(event.message)));
    signal?.addEventListener('abort', () => finish(() => reject(new Error('Cancelled'))), { once: true });

    worker.postMessage({ file, id });
  });
}
```

> `File` objects are **structured-cloneable** — you can `postMessage` them directly with no copy of the underlying bytes. This surprises people.

**5. Verify server-side.** In the upload handler in `server/app.mjs`, `inspectMedia` already returns `sha256`. Compare against a client-supplied field:

```js
const claimed = req.body.sha256;
if (claimed && claimed.toLowerCase() !== inspected.sha256) {
  throw new AppError('This file changed or was corrupted in transfer. Try importing it again.');
}
```

Note the honest framing: this detects **accidental** corruption, not tampering. A malicious client can send a matching hash for bad bytes. The server's own hash remains authoritative.

**6. Update the upload flow.** Hash → show progress → upload with the hash in the form data. Two progress phases ("Verifying… 40%", then "Uploading… 40%") — label them distinctly or users think it restarted.

**7. Feature-detect and degrade:**

```ts
const canHash = typeof Worker !== 'undefined' && typeof crypto?.subtle !== 'undefined';
```

`crypto.subtle` is unavailable on non-secure origins. `127.0.0.1` **counts as secure**, so this app is fine — but understand the rule.

### Testing

- Hash a large file and interact with the UI throughout — no jank
- Compare the worker's output against `certutil -hashfile <file> SHA256` on Windows
- Corrupt a file mid-flight (hard to do naturally — temporarily alter the client hash) and confirm rejection
- Cancel mid-hash; confirm the worker terminates (check DevTools → Sources → Threads)
- Performance panel: main thread should show idle time during hashing

### Pitfalls

- **`worker.terminate()` on every exit path.** Leaked workers hold memory and keep running.
- Workers have no DOM access. No `window`, no `document`, no `localStorage`.
- Vite dev mode serves workers as modules; some older browsers need `{ type: 'classic' }` and a bundled worker. Test the production build.
- Reading the whole file with `FileReader.readAsArrayBuffer` defeats the entire purpose. Always slice.

### Concepts to read up on

`Web Workers` · `structured clone algorithm` · `transferable objects` · `SubtleCrypto` · `Blob.slice` · `secure contexts` · `main thread blocking` · `long tasks`

---

**Next:** [Tier 3 — Advanced](TIER-3-ADVANCED.md)
