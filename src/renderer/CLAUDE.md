# Renderer — React Frontend

App code lives in `src/renderer/src/**` (`components/`, `pages/`, `hooks/`, `stores/`, `ipc/`). Everything here is `camelCase` — the typed IPC clients in `src/renderer/src/ipc/` (plus residual preload helpers) deliver camelCase from snake_case backend data (AD-5). All user-facing strings via `useTranslation()`; stable React keys (never array indices).

## Accessibility checklist (canonical — root `CLAUDE.md` points here)

Dialogs: `DialogDescription` (even `sr-only`) + `aria-labelledby` + focus trap + Escape close. Buttons: accessible names, `aria-label` on icon-only. Lists: semantic HTML, `aria-current`, `aria-expanded`. Color: never sole indicator. Keyboard: Tab-focusable + visible indicators. See also `REVIEW.md`.

**The graph's Escape is one `window` capture listener** (`useGraphEscape`), so it runs before your handler and `stopPropagation()` shields nothing. A layer in front of or beside the graph must register presence (`useModalPresence` / `useLayerPresence`) or carry a yield marker (`data-shell-panel`, `data-shell-popover`, `role="menu"`, or `role="dialog"` without `data-graph-overlay`). Text fields outside graph overlays keep their Escape; never add a second graph Escape listener (DW-249).

## Modal Data Flow

Multi-step modals collect data through the step flow (a footer button that submits directly skips the step's data):

1. Step keeps data in local state → 2. step's `handleNext()` packages a stepData object → 3. `onNext(stepData)` passes it to the modal → 4. modal merges into contactData → 5. modal calls `handleSubmit()` on the last step.

**Common bug — footer button bypass**:

```typescript
// WRONG — bypasses step data collection (step data never flushed!)
<Button onClick={() => { if (isLastStep) handleSubmit(); else handleNext(); }}>

// CORRECT — handleNext() calls handleSubmit() on the last step
<Button onClick={() => { if (mode === 'update') handleSubmit(); else handleNext(); }}>
```

## Data & IPC

- Call the backend via a typed client from `src/renderer/src/ipc/clients` (ESLint's `no-restricted-syntax` blocks raw `window.kg.*` outside `src/renderer/src/ipc/**`); handle the `ServiceResult` `{ success, data, error, code }` — check `result.success`; on failure `error` is a message string and the machine code is the sibling `result.code` (e.g. `NOT_FOUND`), so branch on `result.code`, then toast + navigate; never assume `data`.
- **`window.api` does not exist.** `preload.ts` exposes exactly two globals: `kg` (the full API) and `electron` (`{ platform }` only — no `invoke`). A `.d.ts` declaring anything else is wrong, not a contract; verify against the `contextBridge.exposeInMainWorld` calls before believing it.
- Live views must react to `kg:change` broadcasts. If a mutation doesn't refresh a view, the writing service probably isn't emitting through the `GraphChangePort` (see `src/services/CLAUDE.md`) — fix the emission, don't poll. A coalesced change lists every id in `entityIds`; match per-record with `changeTouches`.
- Renderer caches must not gate fetches; a cache is a fallback, not a guard.
- Renderer crypto: `globalThis.crypto.randomUUID()`, not `crypto.randomUUID()`.

## Gates & testing

- `npm run check:components` enforces component size limits (ADR-0036), locally and in the PR `Quality` job. The 500-line **file** limit counts code lines only (blank and comment lines excluded) and is enforced outright. The 100-line **function** limit is ratcheted: `.component-size-baseline.json` freezes the pre-existing oversized functions, and the check fails on a NEW over-limit function or a baselined one GROWING. The baseline may only shrink — after reducing one, run `npm run check:components -- --update-baseline` (the check prints which entries are tightenable).
- Component tests use the vitest `happy-dom` project; render helpers (real paths): see `tests/CLAUDE.md` § Helpers.
- Storybook: `npm run storybook`. E2E: Playwright in `tests/e2e/` (`npm run test:e2e`).

## Troubleshooting

- Undefined property errors → handle loading states (`if (!contact) return <LoadingSpinner />`)
- Infinite re-render → memoize computed values (`useMemo`)
- Hot reload dead → `pkill -f electron && npm run dev`; white screen on launch → `npm run build:electron`
