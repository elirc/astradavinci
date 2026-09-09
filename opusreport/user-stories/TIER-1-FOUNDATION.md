# Tier 1 — Foundation ⭐

Seven stories, 2–6 hours each. One concept apiece, mostly additive, low risk of breaking anything.

**Back to** [the backlog index](../USER-STORIES.md)

---

## US-01 — Format the entire codebase automatically

| | |
| --- | --- |
| **Difficulty** | ⭐ Foundation |
| **Effort** | ~3 hours |
| **Concepts** | Prettier, EditorConfig, formatting-only commits, `.git-blame-ignore-revs`, CI quality gates |
| **Touches** | `package.json`, `.prettierrc`, `.editorconfig`, `.prettierignore`, `.git-blame-ignore-revs`, `.github/workflows/ci.yml`, all of `src/` and `server/` |
| **Depends on** | — |
| **Unblocks** | US-02, US-10, US-21 |

### Story

> As a developer returning to this project after three months, I want every file formatted consistently, so that I can read a diff and understand what actually changed.

### Why this one

This is the highest-leverage change available in the entire repo. Right now:

- `src/styles.css` has a single line of **33,300 characters**
- `src/App.tsx` has a single line of **7,725 characters**, and sixteen lines over 500
- `git diff` on either file reports "one line changed" and tells you nothing

You cannot review, merge, or blame code in this state. Everything else in this backlog gets easier once this lands. It also teaches something genuinely important: **formatting is infrastructure, not taste.**

### Acceptance criteria

- [ ] `npm run format` reformats all `src/`, `server/`, `scripts/`, and `tests/` files
- [ ] `npm run format:check` exits non-zero when a file is unformatted
- [ ] No line in `src/` or `server/` exceeds 120 characters (except unavoidable URLs/data)
- [ ] All 66 existing tests still pass, unchanged
- [ ] `git blame` skips the formatting commit by default
- [ ] CI fails on unformatted code

### Implementation plan

**1. Install and configure Prettier**

```bash
npm.cmd install --save-dev prettier
```

Create `.prettierrc`:

```json
{
  "printWidth": 110,
  "singleQuote": true,
  "semi": true,
  "trailingComma": "all",
  "arrowParens": "avoid",
  "endOfLine": "lf"
}
```

`printWidth: 110` is a deliberate compromise — this codebase has long, descriptive error strings and JSX prop lists. 80 would cause excessive wrapping.

**2. Create `.prettierignore`**

```
dist/
data/
node_modules/
package-lock.json
test-results/
playwright-report/
tests/fixtures/
```

**3. Create `.editorconfig`** — so editors agree before Prettier even runs:

```ini
root = true

[*]
charset = utf-8
end_of_line = lf
insert_final_newline = true
indent_style = space
indent_size = 2
trim_trailing_whitespace = true

[*.py]
indent_size = 4

[*.md]
trim_trailing_whitespace = false
```

**4. Add scripts to `package.json`**

```json
"format": "prettier --write \"{src,server,scripts,tests}/**/*.{ts,tsx,mjs,css}\" \"*.{ts,json,md}\"",
"format:check": "prettier --check \"{src,server,scripts,tests}/**/*.{ts,tsx,mjs,css}\" \"*.{ts,json,md}\""
```

**5. Run the reformat as its own commit**

```bash
npm.cmd test                 # capture the green baseline first
npm.cmd run format
npm.cmd test                 # must still be 47/47
python -m unittest discover -s tests -p test_resolve.py
npm.cmd run build
git add -A
git commit -m "Reformat source with Prettier (formatting only, no behaviour change)"
```

> ⚠️ **Commit nothing else alongside this.** A formatting commit mixed with a logic change is unreviewable — which is the exact problem you are solving.

**6. Preserve `git blame`**

```bash
git rev-parse HEAD > .git-blame-ignore-revs
git config blame.ignoreRevsFile .git-blame-ignore-revs
git add .git-blame-ignore-revs
git commit -m "Ignore the bulk reformat in git blame"
```

GitHub honours this file automatically in its blame view.

**7. Gate it in CI** — add to `.github/workflows/ci.yml` after `npm.cmd ci`:

```yaml
      - name: Check formatting
        run: npm.cmd run format:check
```

### Testing

The test suite *is* the test. Formatting must not change behaviour:

```bash
npm.cmd test                                              # 47 pass
python -m unittest discover -s tests -p test_resolve.py   # 17 pass
npm.cmd run build                                         # clean
npm.cmd run test:browser                                  # 2 pass
```

If any test changes result, Prettier did not cause it — look for an accidental edit.

### Pitfalls

- **Do not reformat `resolve/build_timeline.py` with Prettier.** It is Python and already well formatted. Use `ruff format` if you want to touch it at all.
- **`.gitattributes` already sets `eol=lf`.** Keep Prettier's `endOfLine: "lf"` aligned or you will fight CRLF churn on Windows forever.
- **Template literals are preserved verbatim.** Prettier will not reflow the long strings in `server/handoff.mjs` — that is correct, they are output documents.
- Expect the diff to be enormous. That is the point; it happens exactly once.

### Concepts to read up on

`opinionated formatter` · `formatting-only commit` · `git blame.ignoreRevsFile` · `printWidth trade-offs` · `pre-commit hooks (husky, lint-staged)`

---

## US-02 — Catch bugs before they run

| | |
| --- | --- |
| **Difficulty** | ⭐ Foundation |
| **Effort** | ~4 hours |
| **Concepts** | ESLint flat config, typescript-eslint, `react-hooks` exhaustive-deps, rule severity tuning |
| **Touches** | `eslint.config.js`, `package.json`, `.github/workflows/ci.yml`, `tsconfig.json` |
| **Depends on** | US-01 |

### Story

> As a developer, I want static analysis to flag suspicious code as I write it, so that whole categories of bug never reach the test suite.

### Why this one

There is no linter at all right now. TypeScript `strict` is on (good), but `tsc` cannot catch React-specific mistakes — a missing `useEffect` dependency, a hook called conditionally, a floating promise. `src/App.tsx` has roughly 24 state hooks and several effects with hand-written dependency arrays; that is precisely the territory `react-hooks/exhaustive-deps` exists to police.

### Acceptance criteria

- [ ] `npm run lint` reports zero errors
- [ ] `react-hooks/rules-of-hooks` and `exhaustive-deps` are enabled
- [ ] `@typescript-eslint/no-floating-promises` is enabled for `src/`
- [ ] Server `.mjs` files are linted with Node globals, not DOM globals
- [ ] CI fails on lint errors

### Implementation plan

**1. Install**

```bash
npm.cmd install --save-dev eslint @eslint/js typescript-eslint \
  eslint-plugin-react-hooks eslint-plugin-react-refresh globals \
  eslint-config-prettier
```

**2. Create `eslint.config.js`** (flat config — the modern format)

```js
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist/', 'data/', 'node_modules/', 'test-results/', 'playwright-report/'] },

  // Browser / React source
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { project: './tsconfig.json', tsconfigRootDir: import.meta.dirname },
    },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': 'warn',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
    },
  },

  // Node server + scripts + tests
  {
    files: ['server/**/*.mjs', 'scripts/**/*.mjs', 'tests/**/*.mjs'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node, ecmaVersion: 2023, sourceType: 'module' },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'require-atomic-updates': 'error',
    },
  },

  prettier, // must be last — disables rules that fight the formatter
);
```

**3. Add scripts**

```json
"lint": "eslint .",
"lint:fix": "eslint . --fix"
```

**4. Work through the findings.** Expect real hits in `src/App.tsx` around effect dependencies. For each one, decide deliberately:

- Genuinely missing dependency → **add it** (may require `useCallback`)
- Intentional one-shot effect → add `// eslint-disable-next-line react-hooks/exhaustive-deps` **with a comment explaining why**

> Never blanket-disable `exhaustive-deps`. Every suppression should say why in plain language.

**5. Consider tightening `tsconfig.json`** while you are here:

```json
"noUnusedLocals": true,
"noUnusedParameters": true,
"noUncheckedIndexedAccess": true,
"noFallthroughCasesInSwitch": true
```

`noUncheckedIndexedAccess` is the valuable one — it will flag places like `project.scenes[0]` that assume an element exists. Expect real work; it finds real bugs.

**6. Gate in CI**, after the format check:

```yaml
      - name: Lint
        run: npm.cmd run lint
```

### Testing

```bash
npm.cmd run lint     # zero errors
npm.cmd test         # still 47 pass — lint must not change behaviour
```

Deliberately introduce a bug to prove the linter works: remove a dependency from a `useEffect` array and confirm it is flagged.

### Pitfalls

- **`recommendedTypeChecked` needs `parserOptions.project`** and is noticeably slower. Worth it for `no-floating-promises`, which catches unawaited `api()` calls.
- **`eslint-config-prettier` must be last** in the array or formatting rules will conflict.
- The codebase uses `void somePromise()` deliberately to mark intentional fire-and-forget. `no-floating-promises` accepts `void` — do not "fix" those.

### Concepts to read up on

`flat config vs eslintrc` · `rules of hooks` · `exhaustive-deps` · `floating promises` · `type-aware linting`

---

## US-03 — Let the workspace follow the system theme

| | |
| --- | --- |
| **Difficulty** | ⭐ Foundation |
| **Effort** | ~5 hours |
| **Concepts** | CSS custom properties, `prefers-color-scheme`, design tokens, `localStorage`, FOUC prevention |
| **Touches** | `src/styles.css`, `src/production.css`, `index.html`, `src/App.tsx` |
| **Depends on** | US-01 (strongly recommended) |

### Story

> As someone editing video in a dark room at night and in a bright room by day, I want the workspace to match my system theme and let me override it, so that the interface never fights my eyes.

### Why this one

The app is currently dark-only, hardcoded. `src/styles.css` already defines custom properties (`--bg`, `--panel`, `--line`, `--muted`, `--amber`, `--green`), which is most of the work — but they are redefined in a second block partway down the file, and there is no light palette at all.

This teaches the single most useful CSS skill: **separating design tokens from their use.**

### Acceptance criteria

- [ ] Every colour comes from a custom property; no raw hex outside the token block
- [ ] Light and dark palettes both defined
- [ ] Defaults to the OS preference via `prefers-color-scheme`
- [ ] A three-way toggle (Light / Dark / System) persists to `localStorage`
- [ ] No flash of wrong theme on load
- [ ] Contrast meets WCAG AA (4.5:1 body text) in both themes

### Implementation plan

**1. Audit and consolidate tokens.** Find every hardcoded colour:

```bash
grep -oE "#[0-9a-fA-F]{3,8}" src/styles.css | sort | uniq -c | sort -rn
```

Note that `:root` is currently defined **twice** in `styles.css` — merge those into one block first.

**2. Define both palettes by semantic role**, not by appearance:

```css
:root {
  color-scheme: light dark;

  /* Semantic roles — same names in both themes */
  --bg: #f7f6f3;
  --panel: #ffffff;
  --line: #dcdad4;
  --text: #1a1b19;
  --muted: #5c605a;
  --accent: #a8792a;
  --accent-strong: #8a6220;
  --positive: #2f6b4d;
  --warning: #8a5a1e;
  --danger: #a33224;
}

:root[data-theme='dark'],
:root:not([data-theme='light']) {
  --bg: #131413;
  --panel: #1b1c1b;
  --line: #2d2e2c;
  --text: #e6e4df;
  --muted: #898d85;
  --accent: #e7bc6a;
  --accent-strong: #f4ce84;
  --positive: #87bca0;
  --warning: #d9a441;
  --danger: #e08374;
}
```

Wrap the dark block's *default* application in a media query so system preference wins when no explicit choice exists:

```css
@media (prefers-color-scheme: light) {
  :root:not([data-theme='dark']) { /* light values */ }
}
```

> **Name tokens by role, never by colour.** `--accent` survives a rebrand; `--amber` does not.

**3. Prevent the flash.** Add a blocking inline script in `index.html` `<head>` — before any stylesheet:

```html
<script>
  try {
    var t = localStorage.getItem('astra-theme');
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  } catch (e) {}
</script>
```

This must be **inline and synchronous**. A deferred module runs after first paint, and you will see the flash.

**4. Build the toggle.** Add to `src/App.tsx` near the existing settings controls:

```tsx
type Theme = 'light' | 'dark' | 'system';

const [theme, setTheme] = useState<Theme>(() => {
  try { return (localStorage.getItem('astra-theme') as Theme) || 'system'; }
  catch { return 'system'; }
});

useEffect(() => {
  const root = document.documentElement;
  if (theme === 'system') { delete root.dataset.theme; }
  else { root.dataset.theme = theme; }
  try {
    if (theme === 'system') localStorage.removeItem('astra-theme');
    else localStorage.setItem('astra-theme', theme);
  } catch { /* private browsing */ }
}, [theme]);
```

Wrap every `localStorage` access in `try/catch` — it throws outright in some privacy modes.

**5. Sweep both CSS files** replacing literal colours with `var(--token)`. Do `production.css` too.

**6. Check contrast.** Chrome DevTools → Inspect → the colour swatch shows a contrast ratio. Body text needs **4.5:1**; large text and UI borders need **3:1**. The muted greys are the usual failures.

### Testing

- Toggle each of the three modes; reload after each — the choice persists
- Change your OS theme with the app in "System" mode; it should follow live (a `matchMedia` listener makes this instant, otherwise it applies on reload)
- Hard-reload in dark mode and watch for a white flash
- Add a Playwright assertion:

```ts
await page.emulateMedia({ colorScheme: 'light' });
await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(247, 246, 243)');
```

### Pitfalls

- **`color-scheme: light dark`** on `:root` also themes native scrollbars and form controls. Easy to forget; it is what makes the result feel finished.
- Images and the procedural `SceneArt` placeholders in `App.tsx` were designed against dark. Check them in light.
- `<meta name="theme-color">` in `index.html` is hardcoded to `#171918` — give it two variants with `media` attributes.

### Concepts to read up on

`design tokens` · `semantic colour naming` · `prefers-color-scheme` · `FOUC / FOIT` · `WCAG contrast ratios` · `color-scheme property`

---

## US-04 — Announce status messages to screen readers

| | |
| --- | --- |
| **Difficulty** | ⭐ Foundation |
| **Effort** | ~4 hours |
| **Concepts** | ARIA live regions, `role="status"` vs `role="alert"`, politeness levels, focus management |
| **Touches** | `src/App.tsx`, new `src/Announcer.tsx`, `src/styles.css` |
| **Depends on** | — |
| **Unblocks** | US-25 |

### Story

> As a screen reader user, I want to hear when my project saves, an upload finishes, or an error occurs, so that I am not left guessing whether an action worked.

### Why this one

`src/App.tsx` holds `notice` and `error` strings that render visually and auto-clear after 4,500 ms. A screen reader user gets **nothing** — the text appears in the DOM with no announcement, then vanishes.

`src/Field.tsx` already shows this codebase can do ARIA properly (it wires `aria-labelledby` and `aria-describedby` via `cloneElement`). This story extends that care to dynamic feedback.

### Acceptance criteria

- [ ] Success messages announce politely, without interrupting
- [ ] Errors announce assertively, interrupting current speech
- [ ] The live region exists in the DOM on first paint, before any message
- [ ] Identical consecutive messages still announce
- [ ] Visually hidden text is available to assistive tech but not sighted users
- [ ] Verified with a real screen reader

### Implementation plan

**1. Understand the core constraint.** A live region must be **present and empty** in the DOM before content is inserted. Mounting a `<div role="status">Saved</div>` conditionally does not announce — the region has to already exist for the browser to watch it.

**2. Create `src/Announcer.tsx`**

```tsx
import { useEffect, useRef, useState } from 'react';

export function Announcer({ message, tone }: { message: string; tone: 'status' | 'alert' }) {
  const [text, setText] = useState('');
  const counter = useRef(0);

  useEffect(() => {
    if (!message) { setText(''); return; }
    // Re-announce identical messages: alternate a trailing zero-width space
    // so the DOM text genuinely differs and the region fires again.
    counter.current += 1;
    setText(counter.current % 2 === 0 ? `${message}\u200B` : message);
  }, [message]);

  return (
    <div
      role={tone}
      aria-live={tone === 'alert' ? 'assertive' : 'polite'}
      aria-atomic="true"
      className="visually-hidden"
    >
      {text}
    </div>
  );
}
```

**3. Add the visually-hidden utility** to `src/styles.css`:

```css
.visually-hidden {
  position: absolute;
  width: 1px; height: 1px;
  padding: 0; margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}
```

Use `clip-path`, not `display: none` or `visibility: hidden` — both of those remove the element from the accessibility tree entirely.

**4. Mount both regions permanently** in `App`, high in the tree and never conditionally rendered:

```tsx
<Announcer message={notice} tone="status" />
<Announcer message={error} tone="alert" />
```

**5. Manage focus for the error banner.** When an error appears in the visible banner, move focus to it so keyboard users land there:

```tsx
const errorRef = useRef<HTMLDivElement>(null);
useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
// on the element: tabIndex={-1} — focusable programmatically, not in tab order
```

**6. Announce progress meaningfully.** `uploadProgress` fires on every XHR progress event — announcing each would be unusable. Throttle to milestones:

```tsx
const milestone = uploadProgress === null ? '' :
  uploadProgress >= 100 ? 'Upload complete.' :
  uploadProgress >= 50 && uploadProgress < 55 ? 'Upload halfway.' : '';
```

### Testing

**Manual, with a real screen reader** — this cannot be verified any other way:

- **Windows:** NVDA (free) or Narrator (`Win + Ctrl + Enter`)
- Save a project → hear "Project saved"
- Trigger an error (stop the server, then save) → hear it interrupt

**Automated** — assert structure, not speech:

```ts
await expect(page.locator('[role="status"]')).toHaveText(/Project saved/);
```

### Pitfalls

- **`aria-live="assertive"` interrupts.** Reserve it for genuine errors; overuse makes an app hostile.
- **Never put `aria-live` on an element you also mount conditionally.** The most common mistake in this area.
- `role="status"` implies `aria-live="polite"`; setting both is harmless and explicit.
- The existing 4,500 ms auto-clear can cut off a long announcement. Consider pausing the timer while the message is being read, or lengthening it.

### Concepts to read up on

`ARIA live regions` · `politeness levels` · `aria-atomic` · `visually hidden / sr-only` · `accessibility tree` · `focus management`

---

## US-05 — Show honest loading, empty, and error states

| | |
| --- | --- |
| **Difficulty** | ⭐ Foundation |
| **Effort** | ~5 hours |
| **Concepts** | UI state machines, discriminated unions, skeleton screens, React composition |
| **Touches** | `src/App.tsx`, `src/ProductionWorkspace.tsx`, new `src/AsyncState.tsx`, `src/styles.css` |
| **Depends on** | — |
| **Unblocks** | US-16 |

### Story

> As a user, I want to always know whether the app is loading, empty, broken, or ready, so that I never stare at a blank panel wondering if it is working.

### Why this one

The current pattern uses separate booleans — `loading`, `busy`, `error`, `notice` — which permits **impossible states**. Nothing prevents `loading === true` alongside `error !== ''`. `ReadinessPanel` in `ProductionWorkspace.tsx` already hand-rolls a three-way ternary chain for this, and that pattern is copy-pasted rather than shared.

This teaches the single most valuable modelling idea in frontend work: **make illegal states unrepresentable.**

### Acceptance criteria

- [ ] A reusable `AsyncState<T>` discriminated union exists
- [ ] Loading shows a skeleton matching the eventual layout, not a spinner
- [ ] Empty states explain what to do next, with an action
- [ ] Error states show what failed and offer retry
- [ ] `loading`/`error` cannot both be true — enforced by the type
- [ ] At least three panels migrated

### Implementation plan

**1. Model the states as a union** in `src/types.ts`:

```ts
export type AsyncState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'empty' }
  | { status: 'ready'; data: T };
```

TypeScript now makes `state.data` inaccessible unless `status === 'ready'`. The compiler enforces correct handling.

**2. Create `src/AsyncState.tsx`** with a renderer:

```tsx
interface Props<T> {
  state: AsyncState<T>;
  skeleton: ReactNode;
  empty: ReactNode;
  onRetry?: () => void;
  children: (data: T) => ReactNode;
}

export function Async<T>({ state, skeleton, empty, onRetry, children }: Props<T>) {
  switch (state.status) {
    case 'idle':
    case 'loading':
      return <div aria-busy="true">{skeleton}</div>;
    case 'error':
      return (
        <div className="inline-warning" role="alert">
          {state.message}
          {onRetry && <button className="text-button" onClick={onRetry}>Try again</button>}
        </div>
      );
    case 'empty':
      return <>{empty}</>;
    case 'ready':
      return <>{children(state.data)}</>;
  }
}
```

The `switch` with no `default` plus a union return type means TypeScript errors if you later add a state and forget to handle it. That is the payoff.

**3. Build skeletons that match real layout.** A skeleton should be the same shape as the content it replaces — otherwise the page jumps:

```css
.skeleton {
  background: linear-gradient(90deg, var(--panel) 25%, var(--line) 50%, var(--panel) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.4s infinite;
  border-radius: 6px;
}
@keyframes shimmer { to { background-position: -200% 0; } }

@media (prefers-reduced-motion: reduce) {
  .skeleton { animation: none; }
}
```

The reduced-motion query is not optional — shimmer animations trigger vestibular symptoms in some people.

**4. Migrate `ReadinessPanel` first.** It already has all four states hand-rolled, so it is the clearest win and the best proof the abstraction fits.

**5. Write empty states that teach.** The existing `Empty` component in `App.tsx` is a good base — every empty state should answer *"what do I do now?"*:

> **No assets yet.** Import images, video, or narration to attach them to your scenes. → **[Import media]**

Not: *"No results."*

**6. Distinguish "empty" from "loading".** A frequent bug: an empty array during load renders the empty state for a frame. The union prevents this — `{ status: 'loading' }` is not `{ status: 'empty' }`.

### Testing

- Throttle to "Slow 3G" in DevTools and confirm skeletons appear and match layout
- Stop the server, click retry, restart it, confirm recovery
- Create a project with no assets → the empty state offers an action
- Component tests once US-10 lands: render each of the five states, assert output

### Pitfalls

- **Skeletons that do not match cause layout shift** — worse than a spinner. Measure the real content first.
- Do not animate skeletons for content that loads in under ~200 ms; the flash is more distracting than nothing.
- Keep `aria-busy="true"` on the loading container so assistive tech knows work is in progress.

### Concepts to read up on

`discriminated unions` · `make illegal states unrepresentable` · `exhaustiveness checking` · `skeleton screens` · `cumulative layout shift` · `prefers-reduced-motion`

---

## US-06 — Discover every keyboard shortcut

| | |
| --- | --- |
| **Difficulty** | ⭐ Foundation |
| **Effort** | ~6 hours |
| **Concepts** | Global key handling, `<dialog>`, focus traps, focus restoration, keyboard event targets |
| **Touches** | `src/App.tsx`, new `src/shortcuts.ts`, new `src/ShortcutHelp.tsx`, `src/styles.css` |
| **Depends on** | — |

### Story

> As a keyboard-driven developer, I want a discoverable set of shortcuts and a `?` overlay listing them, so that I can drive the workspace without reaching for the mouse.

### Why this one

Only one shortcut exists today — `Ctrl+S`, wired directly in a `useEffect` in `App.tsx`. It works, but the pattern does not scale, and there is no way for a user to discover it.

This teaches keyboard event handling properly, plus the most commonly botched accessibility pattern in web development: **the modal dialog.**

### Acceptance criteria

- [ ] Shortcuts live in one declarative registry
- [ ] `?` opens a help overlay grouped by category
- [ ] Shortcuts never fire while typing in an input, textarea, or select
- [ ] The overlay traps focus, closes on `Escape`, and restores focus on close
- [ ] At least eight useful shortcuts, including scene navigation
- [ ] Modifier keys display correctly per platform

### Implementation plan

**1. Create a registry** in `src/shortcuts.ts`:

```ts
export interface Shortcut {
  id: string;
  keys: string;            // 'mod+s', '?', 'g then s'
  label: string;
  category: 'Project' | 'Navigation' | 'Scenes' | 'Help';
  when?: () => boolean;    // guard, e.g. a project is open
  run: () => void;
}
```

**2. Normalise key events.** `mod` maps to `Cmd` on macOS and `Ctrl` elsewhere:

```ts
export function matches(event: KeyboardEvent, keys: string): boolean {
  const parts = keys.toLowerCase().split('+');
  const key = parts.at(-1)!;
  const needMod = parts.includes('mod');
  const needShift = parts.includes('shift');
  const isMac = navigator.platform.toLowerCase().includes('mac');
  const modDown = isMac ? event.metaKey : event.ctrlKey;

  return event.key.toLowerCase() === key
    && modDown === needMod
    && event.shiftKey === needShift;
}
```

**3. Guard against typing.** This is the bug everyone hits — a shortcut firing while the user types in a textarea:

```ts
function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}
```

Unmodified keys (`?`, `j`, `k`) must respect this. `Ctrl+S` should still work while typing — save is expected to work anywhere.

**4. Single global listener**, replacing the existing `Ctrl+S` effect:

```ts
useEffect(() => {
  const onKey = (event: KeyboardEvent) => {
    for (const s of shortcuts) {
      const needsModifier = s.keys.includes('mod');
      if (!needsModifier && isTyping(event.target)) continue;
      if (!matches(event, s.keys)) continue;
      if (s.when && !s.when()) continue;
      event.preventDefault();
      s.run();
      return;
    }
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}, [shortcuts]);
```

Keep `shortcuts` stable with `useMemo` or the listener re-binds every render.

**5. Suggested set**

| Keys | Action |
| --- | --- |
| `mod+s` | Save project |
| `?` | Toggle shortcut help |
| `g` `s` | Go to Storyboard |
| `g` `p` | Go to Production |
| `g` `a` | Go to Asset library |
| `g` `l` | Go to Learn |
| `j` / `k` | Next / previous scene |
| `mod+shift+n` | New scene |
| `Escape` | Close overlay or drawer |

**6. Build the overlay with native `<dialog>`.** Calling `showModal()` gives you focus trapping, `Escape` handling, inertness of the background, and the `::backdrop` pseudo-element **for free**:

```tsx
const ref = useRef<HTMLDialogElement>(null);
useEffect(() => { open ? ref.current?.showModal() : ref.current?.close(); }, [open]);

<dialog ref={ref} onClose={onClose} aria-labelledby="sc-title">
  <h2 id="sc-title">Keyboard shortcuts</h2>
  {/* grouped list, using <kbd> elements */}
</dialog>
```

> Hand-rolling a focus trap is a classic time sink. `showModal()` does it correctly. Use it.

**7. Restore focus on close.** `<dialog>` handles this when opened via `showModal()`, but verify — if you open it from a shortcut rather than a button click, capture `document.activeElement` first and restore it manually.

### Testing

- Tab through the open overlay — focus must never escape to the page behind
- `Escape` closes it and returns focus to where you were
- Type `?` inside a textarea — the overlay must **not** open
- `Ctrl+S` inside a textarea — save **should** fire
- Playwright: `await page.keyboard.press('?')` then assert the dialog is visible

### Pitfalls

- **`event.key` vs `event.code`:** use `key` for characters (layout-aware), `code` for physical positions (WASD-style). Shortcuts want `key`.
- `?` requires Shift on most layouts — match on `event.key === '?'`, not `'/' + shiftKey`.
- Sequence shortcuts (`g` then `s`) need a short timeout buffer (~1 s) holding the first key.
- Never override browser-reserved combinations (`Ctrl+T`, `Ctrl+W`, `Ctrl+N`).

### Concepts to read up on

`KeyboardEvent.key vs code` · `focus trap` · `inert attribute` · `HTMLDialogElement.showModal` · `::backdrop` · `roving tabindex`

---

## US-07 — Stop re-downloading data that has not changed

| | |
| --- | --- |
| **Difficulty** | ⭐ Foundation |
| **Effort** | ~4 hours |
| **Concepts** | ETags, `304 Not Modified`, `Cache-Control`, conditional requests, strong vs weak validators |
| **Touches** | `server/app.mjs`, `src/workspace.ts`, `tests/server.test.mjs` |
| **Depends on** | — |

### Story

> As a user on a slower machine, I want the app to skip re-fetching data that has not changed, so that switching views feels instant.

### Why this one

`server/app.mjs` currently sets `Cache-Control: no-store` on **every** `/api` response:

```js
app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
```

That is a safe default, and correct for mutable project data. But `/api/lessons` returns a **static array** that never changes between deploys, and `/api/projects/:id` has a natural version already: `project.revision`.

This teaches HTTP caching from first principles — one of the highest-value backend skills, and one most developers only half-understand.

### Acceptance criteria

- [ ] `/api/lessons` returns a strong `ETag` and `304` on `If-None-Match`
- [ ] `/api/projects/:id` returns an ETag derived from `revision`
- [ ] `/api/projects/:id/readiness` returns an ETag derived from `revision`
- [ ] Mutable endpoints keep `no-store`
- [ ] Asset files (immutable, UUID-named) get a long `max-age` with `immutable`
- [ ] Tests assert both `200`-with-ETag and `304` paths

### Implementation plan

**1. Understand the mechanism.** Server sends `ETag: "abc"`. Browser stores it. Next request includes `If-None-Match: "abc"`. If unchanged, server replies `304` with **no body** — the browser reuses its copy. The saving is bandwidth *and* serialisation time.

**2. Add a small helper** in `server/app.mjs`:

```js
import { createHash } from 'node:crypto';

function conditional(req, res, tag, maxAge = 0) {
  const etag = `"${tag}"`;
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', maxAge ? `private, max-age=${maxAge}` : 'private, no-cache');
  if (req.headers['if-none-match'] === etag) { res.status(304).end(); return true; }
  return false;
}
```

> `no-cache` does **not** mean "do not cache". It means "cache, but revalidate before reuse". `no-store` means "do not keep this at all". This distinction trips up almost everyone.

**3. Apply to `/api/lessons`.** Compute the hash once at startup — the data is a module constant:

```js
const lessonsTag = createHash('sha256').update(JSON.stringify(lessons)).digest('hex').slice(0, 16);
app.get('/api/lessons', (req, res) => {
  if (conditional(req, res, lessonsTag, 300)) return;
  res.json(lessons);
});
```

**4. Apply to project reads.** `revision` already increments on every mutation — a perfect, cheap validator. No hashing needed:

```js
app.get('/api/projects/:id', async (req, res) => {
  const p = await store.read(req.params.id);
  if (conditional(req, res, `${p.id}-${p.revision}`)) return;
  res.json(p);
});
```

The read still happens (you need the revision), but you skip serialising and transferring the body — which for a project with 500 assets is the expensive part.

**5. Exempt mutable/streaming endpoints.** Change the blanket middleware to skip paths that set their own policy, and leave `no-store` on `/api/status`, `/api/projects/:id/jobs`, and `/api/storage/warnings`.

**6. Cache asset files aggressively.** Asset filenames are `${uuid}${ext}` and content-addressed by SHA-256 — an asset URL's bytes can never change:

```js
res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
```

**7. Make `fetch` cooperate.** In `src/workspace.ts`, `api()` uses default `fetch` caching, which mostly works — but be explicit and handle 304 (browsers usually transform it to a 200 from cache automatically; assert this rather than assume it).

### Testing

Add to `tests/server.test.mjs`:

```js
test('lessons return an ETag and 304 on revalidation', async () => {
  const first = await fetch(`${base}/api/lessons`);
  const etag = first.headers.get('etag');
  assert.ok(etag);
  const second = await fetch(`${base}/api/lessons`, { headers: { 'If-None-Match': etag } });
  assert.equal(second.status, 304);
  assert.equal(await second.text(), '');
});

test('a project ETag changes when the project is saved', async () => {
  // read, capture etag, PUT a change, read again, assert the etag differs
});
```

Verify in DevTools → Network: the second load of `/api/lessons` shows `304` and a much smaller transfer size.

### Pitfalls

- **`Vary` matters** if responses ever differ by header. Not currently an issue here, but understand why it exists.
- **Weak ETags (`W/"..."`)** signal semantic rather than byte equality. Use strong tags unless you compress conditionally.
- Do **not** ETag `/api/status` — it probes the filesystem and CLI logins and must stay fresh.
- Express 5 has built-in ETag support for `res.send`, but it hashes the body — computing the body is the cost you are trying to avoid, so the manual approach is better here.

### Concepts to read up on

`conditional requests` · `If-None-Match` · `strong vs weak validators` · `no-cache vs no-store` · `immutable responses` · `Vary header` · `stale-while-revalidate`

---

**Next:** [Tier 2 — Intermediate](TIER-2-INTERMEDIATE.md)
