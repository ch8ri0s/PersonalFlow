# Contract-check report — `docs/04-specification/patterns/component-patterns.md`

> **Tribe:** Personal CRM / Local-first Desktop (PersonalFLOW).
> **Source spec class:** pattern-catalog (not a slice spec).
> **Audited on:** 2026-05-21.
> **Charter rule applied:** _every declarative line either becomes a fact or gets deleted._

## Executive verdict

The document is an **illustrative pattern catalog**, not an enforceable specification. It mixes four genuinely-checkable numerical guardrails with ~14 prose/code-example items that read as taxonomic guidance. Only **4 of 18 declarative statements** are facts as written; **9 are commentary** that belong below the fold; **5 should be deleted** as aspirational or as code-example illustrations leaking into the spec.

More consequentially: against PersonalFLOW's six universal no-go categories, the doc carries facts for **performance/SLO only (and even those are pattern-shaped, not budget-shaped)**. Five of the six universal no-go categories (accessibility, privacy, audit trail, domain conformance, backward compatibility) have **no claim** in this guide — a serious gap for a component-patterns reference that's expected to govern UI code.

## Segmented + tagged statements

| # | Statement | Tag | Verification method / Note |
|---|-----------|-----|---------------------------|
| 1 | "This guide establishes reusable component patterns for PersonalFLOW to ensure consistent, maintainable, and scalable component architecture." | → commentary | Scope-setting prose. Move under `## Commentary`. Suggested rewrite: name the components it covers and the components it explicitly does NOT cover. |
| 2 | "Each component should have one clear purpose" (SRP) | → commentary | Aspirational restatement of SRP, not mechanically checkable. Worth keeping as an organizing principle in commentary. |
| 3 | "Container Components: Handle data fetching and state management" | → commentary | Taxonomic definition. Not verifiable as-is. Move to commentary. |
| 4 | "Presentation Components: Focus on UI rendering and user interaction" | → commentary | Same as #3. |
| 5 | "Hook Components: Encapsulate reusable logic" | → commentary | Same as #3. |
| 6 | "Layout Components: Define structure and positioning" | → commentary | Same as #3. |
| 7 | "Maximum 500 lines per component file" | → fact | `unit test` — enforced by `scripts/check-component-sizes.cjs:LIMITS.MAX_LINES` + npm script `check:components`. Wire into CI. |
| 8 | "Maximum 100 lines per function" | → fact | `unit test` — enforced by `scripts/check-component-sizes.cjs:LIMITS.MAX_FUNCTION_LINES`. Same npm hook. |
| 9 | "Maximum 10 props per component" | → fact | `unit test` — enforced by `scripts/check-component-sizes.cjs:LIMITS.MAX_PROPS`. (No native ESLint rule; the project's hand-rolled script is the gate.) |
| 10 | "Maximum 6 levels of JSX nesting" | → fact | `unit test` — enforced by `scripts/check-component-sizes.cjs:LIMITS.MAX_JSX_DEPTH`. |
| 11 | "Container-Presentation Pattern" with the worked example | → commentary | Pattern recommendation. Not a contractual rule. Move under `## Patterns reference`. |
| 12 | "Custom Hook Pattern: Extract complex logic into reusable hooks" | → commentary | Same. |
| 13 | "Compound Component Pattern: For components with tightly related sub-components" | → commentary | Same. |
| 14 | "Render Props Pattern: For flexible component composition" | → commentary | Same. |
| 15 | "Higher-Order Component (HOC) Pattern: For cross-cutting concerns" | → commentary | Same. The HOC section's `withErrorBoundary` example is illustrative; the rule that EVERY top-level page must wrap in an error boundary would be a fact — but it isn't stated. |
| 16 | Directory layout under `src/components/` (ui / forms / layout / features) | → delete | Implementation detail; not enforced. If you want it enforced, write a `check:component-layout.cjs` invariant and re-promote to `→ fact`. As stated, it's a screenshot of a current layout. |
| 17 | "Well-defined prop interface" guidance (with `data: any` / `config: object` shown as anti-patterns) | → commentary | Already covered by `@typescript-eslint/no-explicit-any` — that's the real gate. Suggested rewrite: cite the lint rule. |
| 18 | "This pattern library ensures consistent, maintainable component development across PersonalFLOW while promoting code reusability and testability." | → delete | Closing aspirational sentence. No enforceable substance. |

### Totals

- **4 facts** (verification distribution: 4 × `unit test` — all four route to one existing script, `scripts/check-component-sizes.cjs`)
- **11 commentary** (catalog/taxonomy/rationale that belongs below the fold but worth keeping)
- **3 deleted** (aspirational closing, implementation-detail directory tree without a check, top-line guide intro)

**Net: 4 verifiable claims to encode in beat 2.** All four already have an automated check in the repo (`npm run check:components`). The gate isn't wired into CI yet (per `.github/workflows/optimized-unified-ci-cd.yml` it's not in the Quality job — only `check:legacy` is, plus the new `check:repo-coverage` from PR #472).

## Red flags

The PersonalFLOW universal no-go preset requires a claim in each of six categories. **Five are missing entirely** from this document:

1. **Accessibility** — **MISSING.** A component-patterns guide is the *natural home* for the accessibility contract (every modal has `DialogDescription` + `aria-labelledby` + focus trap + Escape; icon-only buttons have `aria-label`; lists use stable IDs not array indices). None of this appears in the doc. → Add a `## Accessibility contract` section that bullets the PersonalFLOW preset rules and names the check (axe-core component + e2e CI).
2. **Privacy** — **MISSING.** Form patterns + memoization patterns + data-fetching hooks all touch PII. The doc should reference the "no PII in logs" rule from the preset and name the log-scanner test. As-is, a developer following the `useContact` example doesn't see any constraint on what may be logged.
3. **Audit trail** — **MISSING.** The `handleSave` example in `useContactEditing` writes data without any mention of the immutable-observation rule. A developer copying this pattern wouldn't know that every state change writes a new observation row.
4. **Domain conformance** — **MISSING.** No reference to the `snake_case` ↔ `camelCase` transformer layer — even though the `useContactForm` example uses `first_name`, `last_name`, `email` (backend-shape) inside a React form, contradicting the project's camelCase rule for frontend state. Either the example is wrong, or the rule has an exception this doc should name. Either way: red flag.
5. **Backward compatibility** — **MISSING.** The "Component Organization" tree (statement #16) is a snapshot, not a versioned contract. No mention of i18n key stability or React key stability (both from the preset's slice-specific no-gos).
6. **Performance / SLO** — **PARTIAL.** Memoization + Virtual Scrolling patterns ARE described — but the doc gives no budget. PersonalFLOW preset specifies FCP < 1.5 s, IPC read p95 < 50 ms, etc. The patterns describe how to optimize; the budget is what makes them enforceable. → Add a one-line reference to the preset's budgets.

### Other smells worth a same-commit fix

- **#9 "Maximum 10 props per component" routes to a non-standard check** — only the project's custom script enforces it; ESLint has no built-in equivalent. Either (a) document this explicitly so future contributors know `npm run check:components` is the gate, or (b) consider whether 10 props is the right cap (the average UI library settles around 7-12; PersonalFLOW's `ContactDetailPresentation` example already has 4 — room exists). Either way, **the script that enforces it isn't currently wired into CI** (Quality job runs `check:legacy` and `check:repo-coverage`, not `check:components`). That's a latent contract.
- **The `useContact` example uses `result.success`** (the `ServiceResult<T>` shape from `standards.md`) — good. But the destructured shape `result.data` is referenced without the `else` branch on `result.success === false` showing how to surface `result.error`. A developer copying this would write a code path that drops the typed error. Minor — but the spec implies this is the canonical example.
- **`MOCK_DATA` is imported from `'../../utils/test-mocks'`** in the testing examples. The repo's actual mock convention lives in `tests/helpers/` and `tests/__mocks__/`. The example's import path is inconsistent with the codebase. → Suggested rewrite: use one of the real helper paths.
- **`jest.fn()` / `jest.clearAllMocks()`** in the testing examples — but the project is on **Vitest 4**, not Jest. The example uses the wrong runtime. → Rewrite to `vi.fn()` / `vi.clearAllMocks()`.
- **`window.api.invoke('contact:getById', contactId)`** — the actual channel is namespaced `kg:entity:get` or `kg:contact:*` per the project's IPC convention. The example uses a fictional unprefixed channel that doesn't exist in the codebase. → Rewrite against a real channel.

## Cleaned-doc rewrite

A minimal rewrite that keeps the catalog value but separates the fold:

- **Above the fold:** the four numeric guardrails (statements 7-10) tagged with their verification method inline, plus a new `## Universal no-go coverage` section that calls out where each preset rule applies in component code (cross-references `kg-development-patterns.md` and `naming-conventions.md`).
- **Below the fold (`## Patterns reference`):** statements 11-15 as cataloged examples, with a note that these are illustrations rather than enforced rules.
- **`## Commentary`:** taxonomic definitions (2-6).
- **`## Removed during contract-check`:** statements 16 (directory tree), 17's vague phrasing (cite the lint rule instead), and 18 (closing line).

A draft of the rewrite lives at the end of this file — see `## Cleaned doc (draft)` below.

## Cleaned doc (draft)

```markdown
# Component Composition Patterns — cleaned

## Numeric guardrails (enforced)

1. Maximum 500 lines per component file.
   `→ fact: unit test (scripts/check-component-sizes.cjs:LIMITS.MAX_LINES, npm run check:components)`
2. Maximum 100 lines per function.
   `→ fact: unit test (scripts/check-component-sizes.cjs:LIMITS.MAX_FUNCTION_LINES)`
3. Maximum 10 props per component.
   `→ fact: unit test (scripts/check-component-sizes.cjs:LIMITS.MAX_PROPS — project-specific gate; no ESLint built-in)`
4. Maximum 6 levels of JSX nesting.
   `→ fact: unit test (scripts/check-component-sizes.cjs:LIMITS.MAX_JSX_DEPTH)`

**FIX (same commit per THE NON-NEGOTIABLE):** wire `check:components` into the
Quality job in `.github/workflows/optimized-unified-ci-cd.yml`, slotted next to
the new `check:repo-coverage` step.

## Universal no-go coverage (cross-cutting — component layer)

See `facts-first-sectors/references/personalflow/no-go-preset.md` for full
PersonalFLOW preset. The component layer is the natural home for these
specific rules; this guide MUST reference them or they will drift:

- **Accessibility** — `axe-core check` on every reachable component; Dialog
  hygiene (`DialogDescription` + `aria-labelledby` + focus trap + Escape);
  icon-only buttons have `aria-label`; stable IDs as React keys never
  array indices; every user-visible string through `useTranslation()`.
- **Privacy** — components MAY NOT log PII (names, emails, phones,
  LinkedIn URLs, free-form notes). `log scanner test` is the gate.
- **Audit trail** — components that trigger state changes invoke services
  that write an immutable observation row; no in-place observation update.
- **Domain conformance** — backend payloads cross the IPC seam in
  `snake_case`; the transformer converts to `camelCase` for React state.
  Forms work in camelCase; the transformer converts on submit. See
  `naming-conventions.md`.
- **Performance / SLO** — components must support the global budgets:
  IPC read p95 < 50 ms, FCP < 1.5 s, list rendering on a 50k-entity graph
  uses virtualization (see Patterns reference below).
- **Backward compatibility** — i18n keys are renames-only-with-migration;
  React keys are stable across reorderings.

## Patterns reference (illustrative, not enforced)

The patterns below are catalog entries — pick the one that fits the slice.
None of these are gated; they exist to remove decision friction.

1. Container / Presentation
2. Custom Hook
3. Compound Component
4. Render Props
5. Higher-Order Component
6. Page Layout / Card Layout
7. Controlled Form (use Zod at the IPC seam, not in the form)
8. Memoization (`React.memo` + `useMemo` + `useCallback`)
9. Virtual Scrolling (`react-window` for lists > ~200 items)

## Commentary

(Taxonomic definitions from the original doc — moved here because they
shape vocabulary but don't enforce anything.)

- Each component should have one clear purpose (SRP).
- Container components handle data fetching and state.
- Presentation components focus on UI.
- Hook components encapsulate reusable logic.
- Layout components define structure.

## Removed during contract-check

- The closing line ("This pattern library ensures consistent, maintainable
  component development...") — aspirational, no enforceable substance.
- The "Component Organization" directory tree — a snapshot of current
  layout, not a versioned contract. If you want it enforced, write a
  `check:component-layout.cjs` invariant.
- The "Prop Patterns" `data: any` / `config: object` anti-example —
  already covered by `@typescript-eslint/no-explicit-any`. Replace with
  a one-line cite.

## Code-example fixes (same commit)

- Testing examples use `jest.fn()` / `jest.clearAllMocks()` — project
  uses Vitest 4. Rewrite to `vi.fn()` / `vi.clearAllMocks()`.
- `useContact` uses `window.api.invoke('contact:getById', contactId)` —
  not a real channel. Rewrite to the canonical KG IPC shape.
- `useContactForm` uses backend-shape (`first_name`, `last_name`) inside
  React form state. Convert to camelCase form-state + transform on
  submit, or document the exception.
- `MOCK_DATA` is imported from `'../../utils/test-mocks'` — the repo
  uses `tests/helpers/` and `tests/__mocks__/`. Fix the import path.
```

---

> Cleaned doc is ready. Feed this into `/tasks` (spec-kit) or hand it to your superpowers pass for beat 3. Re-run `/softcom-check` anytime to catch drift.
