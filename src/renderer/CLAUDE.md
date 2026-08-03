# Renderer — React Frontend

App code lives in `src/renderer/src/**` (`components/`, `pages/`, `hooks/`, `stores/`, `ipc/`). Everything here is `camelCase` — the preload transform delivers camelCase from snake_case backend data. All user-facing strings via `useTranslation()`; stable React keys (never array indices).

## Accessibility checklist (canonical — root `CLAUDE.md` points here)

Dialogs: `DialogDescription` (even `sr-only`) + `aria-labelledby` + focus trap + Escape close. Buttons: accessible names, `aria-label` on icon-only. Lists: semantic HTML, `aria-current`, `aria-expanded`. Color: never sole indicator. Keyboard: Tab-focusable + visible indicators. See also `REVIEW.md`.

## Modal Data Flow (CRITICAL)

Multi-step modals MUST collect data through the step flow:

1. Step keeps data in local state → 2. step's `handleNext()` packages a stepData object → 3. `onNext(stepData)` passes it to the modal → 4. modal merges into contactData → 5. modal calls `handleSubmit()` on the last step.

**Common bug — footer button bypass**:

```typescript
// WRONG — bypasses step data collection (step data never flushed!)
<Button onClick={() => { if (isLastStep) handleSubmit(); else handleNext(); }}>

// CORRECT — handleNext() calls handleSubmit() on the last step
<Button onClick={() => { if (mode === 'update') handleSubmit(); else handleNext(); }}>
```

## Data & IPC

- Call the backend via `window.api.*`; handle `{ data, error }` — check `error.code` (e.g. `NOT_FOUND`) and toast + navigate; never assume `data`.
- Live views must react to `kg:change` broadcasts. If a mutation doesn't refresh a view, the handler probably forgot to broadcast (see `src/services/CLAUDE.md`) — fix the broadcast, don't poll.
- Renderer caches must not gate fetches; a cache is a fallback, not a guard.
- Renderer crypto: `globalThis.crypto.randomUUID()`, not `crypto.randomUUID()`.

## Gates & testing

- `npm run check:components` enforces component size limits in CI — split components before they hit it.
- Component tests use the vitest `happy-dom` project; render via `render` from `src/utils/test-utils.tsx` (a `customRender` re-export) or `src/renderer/src/test-utils/render.tsx`. `@tests/helpers/renderWithProviders` does NOT exist.
- Storybook: `npm run storybook`. E2E: Playwright in `tests/e2e/` (`npm run test:e2e`).

## Troubleshooting

- Undefined property errors → handle loading states (`if (!contact) return <LoadingSpinner />`)
- Infinite re-render → memoize computed values (`useMemo`)
- Hot reload dead → `pkill -f electron && npm run dev`; white screen on launch → `npm run build:electron`
