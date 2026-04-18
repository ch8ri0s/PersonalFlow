# Story 23.5: Add CanIRun.ai Link to Hardware Profile

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **user viewing the hardware compatibility section in Settings**,
I want a **"Can I Run?" link that opens CanIRun.ai pre-selected to the Gemma 3 1B model**,
so that **I can verify my machine's AI capabilities with an independent, detailed hardware benchmark**.

## Acceptance Criteria

1. **Link Visible** — The HardwareProfileCard in Settings > AI shows a "Check on CanIRun.ai" link/button
2. **Correct URL** — Clicking opens `https://www.canirun.ai/model/gemma3-1b` in the system browser via `shell.openExternal()`
3. **i18n** — Link text and tooltip use translation keys (`hardware.canirunLink`, `hardware.canirunTooltip`)
4. **Accessibility** — Link has `aria-label` describing the external navigation, includes external-link icon indicator
5. **Recommendation Banner** — The `HardwareRecommendationBanner` (shown on `ollama-recommended` verdict) also includes the CanIRun.ai link alongside the "Download Ollama" button
6. **Tests Pass** — Existing HardwareProfileCard and HardwareRecommendationBanner tests updated; new tests for link rendering and click behavior

## Tasks / Subtasks

- [x] Task 1: Add CanIRun.ai link to HardwareProfileCard (AC: #1, #2, #4)
  - [x] 1.1 In `src/renderer/src/components/settings/panels/HardwareProfileCard.tsx`, add a link/button below the hardware info section
  - [x] 1.2 Use `window.kg.invoke('system:openExternal', ...)` IPC to open in system browser
  - [x] 1.3 Add external-link icon (lucide-react `ExternalLink` icon)
  - [x] 1.4 Add `aria-label` for accessibility

- [x] Task 2: Add CanIRun.ai link to HardwareRecommendationBanner (AC: #5)
  - [x] 2.1 In `src/renderer/src/components/ai/HardwareRecommendationBanner.tsx`, add "Check compatibility" link next to the "Download Ollama" button
  - [x] 2.2 Same URL and accessibility patterns as Task 1

- [x] Task 3: i18n (AC: #3)
  - [x] 3.1 Add translation keys to `src/renderer/src/i18n/locales/en.json`:
    - `hardware.canirunLink`: "Check on CanIRun.ai"
    - `hardware.canirunTooltip`: "See detailed hardware compatibility for our AI model"
  - [x] 3.2 Add French translations to `src/renderer/src/i18n/locales/fr.json`:
    - `hardware.canirunLink`: "Vérifier sur CanIRun.ai"
    - `hardware.canirunTooltip`: "Voir la compatibilité matérielle détaillée pour notre modèle IA"
  - [x] 3.3 Add keys to `tests/setup/vitest.setup.ts` i18n mock

- [x] Task 4: Tests (AC: #6)
  - [x] 4.1 New `HardwareProfileCard` tests (3 tests): link renders, correct URL on click, aria-label present
  - [x] 4.2 New `HardwareRecommendationBanner` tests (4 tests): link renders alongside Ollama button, correct URL, aria-label, hidden when showRecommendation=false
  - [x] 4.3 `npm run typecheck` and `npm run lint` pass

## Dev Notes

### URL

The CanIRun.ai model page for Gemma 3 1B is: `https://www.canirun.ai/model/gemma3-1b`

This is a public, client-side-only tool that detects hardware via browser WebGPU APIs and shows compatibility scores. No data is sent to any server.

### External Link Pattern

PersonalFLOW opens external links via Electron's `shell.openExternal()`. Check how existing external links work in the codebase:

- Story 23-0 already uses `shell.openExternal('https://ollama.com/download')` in the HardwareRecommendationBanner
- Follow the same pattern for the CanIRun.ai link

### Existing Files to Modify

| File                                                                  | Change                                                |
| --------------------------------------------------------------------- | ----------------------------------------------------- |
| `src/renderer/src/components/settings/panels/HardwareProfileCard.tsx` | Add CanIRun.ai link                                   |
| `src/renderer/src/components/ai/HardwareRecommendationBanner.tsx`     | Add CanIRun.ai link alongside Ollama button           |
| `src/renderer/src/i18n/locales/en.json`                               | Add `hardware.canirunLink`, `hardware.canirunTooltip` |
| `src/renderer/src/i18n/locales/fr.json`                               | Add French translations                               |
| `tests/setup/vitest.setup.ts`                                         | Add i18n mock keys                                    |

### Naming Conventions

- Frontend: `camelCase` — `canirunLink`, `canirunTooltip`
- i18n keys: `hardware.canirunLink`, `hardware.canirunTooltip`

### Accessibility

- External link icon (lucide-react `ExternalLink`) signals navigation away from the app
- `aria-label` must describe the destination and that it opens externally
- Link must be keyboard-focusable (use `<button>` or `<a>` element)

### Project Structure Notes

- No new files needed — only modifications to existing components
- Follows existing external link pattern from story 23-0

### References

- [Source: _bmad-output/implementation-artifacts/23-0-hardware-compatibility-gate.md] — HardwareProfileCard and HardwareRecommendationBanner implementation details
- [Source: src/renderer/src/components/settings/panels/HardwareProfileCard.tsx] — Settings hardware card
- [Source: src/renderer/src/components/ai/HardwareRecommendationBanner.tsx] — Ollama recommendation banner
- [External: https://www.canirun.ai/model/gemma3-1b] — CanIRun.ai Gemma 3 1B model page

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

None — implementation was straightforward.

### Completion Notes List

- Used `window.kg.invoke('system:openExternal', { url })` pattern (same as existing Ollama download button), not `window.open`
- Test file import paths required 4 `../` levels (not 5) from `tests/unit/components/ai/` depth
- Both component files and test files pass typecheck, lint, and all 7 new tests

### File List

- `src/renderer/src/components/settings/panels/HardwareProfileCard.tsx` — added CanIRun.ai button in HardwareDetails footer
- `src/renderer/src/components/ai/HardwareRecommendationBanner.tsx` — added CanIRun.ai button before Download Ollama button
- `src/renderer/src/i18n/locales/en.json` — added `hardware.canirunLink` and `hardware.canirunTooltip`
- `src/renderer/src/i18n/locales/fr.json` — added French translations for same keys
- `tests/unit/components/settings/panels/HardwareProfileCard.test.tsx` — new (3 tests)
- `tests/unit/components/ai/HardwareRecommendationBanner.test.tsx` — new (4 tests)

## Change Log

| Date       | Version | Description                                                                 | Author    |
| ---------- | ------- | --------------------------------------------------------------------------- | --------- |
| 2026-04-15 | 1.0     | Initial implementation — CanIRun.ai link added to both hardware UI surfaces | Dev Agent |
