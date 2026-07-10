# PROJECT_ANALYSIS.md — PersonalFLOW, seen through a model-benchmark lens

> Purpose: capture what a coding model must _understand_ to be productive on this
> codebase, and which real code zones make honest, auto-verifiable benchmark tasks.
> Written for Étape 1 of the model benchmark. Source of truth is the code; every
> path below was verified against the checkout on 2026-07-10 (branch `dev`).

## 1. Stack & shape

| Layer      | Technology                                                            |
| ---------- | --------------------------------------------------------------------- |
| Runtime    | Electron 42 (main + renderer + preload), Node ≥ 20                    |
| Language   | TypeScript 6 (strict), ESM                                            |
| UI         | React 19, Tailwind, shadcn/ui, i18next                                |
| Data       | SQLite (better-sqlite3 fork, encrypted) — Knowledge-Graph schema      |
| Validation | Zod                                                                   |
| Tests      | **Vitest** (unit + integration), Playwright (e2e)                     |
| Local AI   | Transformers.js (gemma-3-1b-it ONNX gen, all-MiniLM-L6-v2 embeddings) |
| Package    | `personalflow` v0.10.0 · 79 deps / 75 devDeps                         |

**Scale:** 45 migrations, 71 migrated IPC handlers, **693 `*.test.ts` files**. This is
a mature codebase with dense conventions — a model that ignores them produces code
that fails lint/typecheck even when the logic is right. That is exactly what the
benchmark should measure.

### Architecture in one breath

Knowledge-Graph-first: all data is **entities / relations / observations** plus
satellite tables. Access flows **IPC handler (factory pattern) → service facade →
repository → SQLite**. Plugins (Gmail, LinkedIn) reach core only through
`IPluginContext`. Soft delete via `is_current` flag; observations immutable.

## 2. Non-negotiable conventions (a model is judged on these)

1. **snake_case backend / camelCase frontend**, bridged by an explicit transformer
   layer. SQL, services, handlers use `first_name`, `is_current`, `linkedin_url`;
   React/hooks use `firstName`, `isCurrent`, `linkedinUrl`. Mixing them is the most
   common failure mode.
2. **Branding**: `PersonalFLOW` (capital FLOW) in all user-facing text.
3. **i18n**: every user-facing string uses a translation key via `useTranslation()`.
   No hardcoded UI text.
4. **React keys**: stable IDs, never array indices.
5. **Accessibility**: `DialogDescription` in every modal, `aria-label` on icon buttons.
6. **Options object** when a function takes > 4 params (ESLint `max-params` = 5).
7. **Imports**: production code imports **types type-only** from `*.types`; tests
   import the **facade**. Deep relative paths into `src/...` are normal.
8. **Match-side vs validation-side are deliberately NOT unified.** Two parallel
   trees exist and must stay separate:
   - `src/shared/matching/normalize/*` — dedup/match normalization (aggressive)
   - `src/shared/validation/field/*` — is-this-acceptable-to-store (Zod, strict)
     A model that "helpfully" merges them is wrong.

## 3. Test conventions (what the hidden tests will look like)

Verified from `tests/unit/shared/matching/normalize/Phone.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { PhoneNormalizer } from '../../../../../src/shared/matching/normalize';

describe('PhoneNormalizer', () => {
  const normalizer = new PhoneNormalizer();
  it('should normalize Swiss mobile with leading 0', () => {
    expect(normalizer.normalize('079 123 45 67')).toBe('+41791234567');
  });
});
```

- **Pure units** (normalizers, validators, formatters) are tested with **zero mocks** —
  import the class/function, assert on outputs. Ideal for benchmark tasks: the hidden
  test is trivially reliable and can't be gamed.
- Two homes for tests: colocated `src/**/*.test.ts` and centralized
  `tests/unit/**` (mirrors the `src/` tree). The normalizer suite lives at
  `tests/unit/shared/matching/normalize/`.
- Service/repository tests use light in-memory SQLite setup and mock helpers
  (`src/__mocks__/`, `tests/unit/helpers/`). Heavier, more mock-sensitive — usable
  for medium/hard tasks but the test harness must provide the DB scaffolding.
- Runners: `npm run test:unit` (all `tests/unit`), or `npx vitest run <file>` for a
  single suite (what the benchmark harness will call per task).

## 4. Representative code zones (candidate task material)

Ranked by how self-contained + auto-verifiable they are.

### Highly pure — best for EASY tasks (no DB, no mocks)

- `src/shared/matching/normalize/Phone.ts` — `PhoneNormalizer`, E.164 Swiss-default.
  Complex branching (00 prefixes, extensions, country codes) → rich edge cases.
- `src/shared/matching/normalize/Email.ts`, `.../Name.ts` — sibling normalizers.
- `src/utils/ServiceResultBuilder.ts` — the `ServiceResult` envelope every service
  returns. Small, pure, ubiquitous pattern.
- `src/utils/csvUtils.ts`, `src/utils/companyExtraction.ts`,
  `src/utils/contactHelpers.ts` — pure helpers.
- `src/plugins/gmail/services/emailParser.ts` — parse RFC-ish email fields (tested at
  `tests/unit/services/integrations/gmail/emailParser.test.ts`).

### One-seam units — MEDIUM tasks (light setup or one dependency)

- `src/shared/validation/field/*` — Zod field validators (`Phone`, `Email`,
  `ContactName`, `URL`, `Text`) with internal parsers. Add-a-rule / fix-a-rule shaped.
- The **snake↔camel transformer layer** — the seam every IPC payload crosses.
- Dedup **blocking-key generation** — deterministic key building over normalized
  fields (pure enough to test directly, central to the product).
- A **service-facade method** returning `ServiceResult` — tests the envelope + a repo.

### Cross-cutting — HARD tasks (strict conventions, edge cases)

- **Deduplication matcher** — explainable Fellegi–Sunter scoring + thresholds.
  Config canon: `src/services/kg/workflows/deduplication/config/DeduplicationConfig.ts`
  (auto-merge `0.93` / review `0.65`). Field weights are **log-odds**, mapped to [0,1].
- **Merge semantics** — `MergeOperationsService` decides stored VALUES;
  `GoldenRecordBuilder` writes provenance. They can disagree; MergeOperations wins.
- **LinkedIn profile extraction** — `src/shared/linkedin/profileExtractor/*`
  (DOM → structured profile). Shared with the browser extension bundle.
- **IPC handler flow** — factory-pattern handler → facade → repo, `kg:*` channels,
  must broadcast `kg:change` on mutations.

## 5. Realistic task types for this project (what a model actually does here)

Derived from the zones above; these map onto the benchmark's difficulty gradient.

| Type                                         | Realistic example                                                        | Difficulty |
| -------------------------------------------- | ------------------------------------------------------------------------ | ---------- |
| Add a pure utility / extend a normalizer     | "Support Belgian `+32` numbers in `PhoneNormalizer`"                     | Easy       |
| Small correctness fix                        | "`normalizeAllUnique` should preserve first-seen order"                  | Easy       |
| Add a validation rule (Zod)                  | "Reject disposable-domain emails in the field validator"                 | Medium     |
| Localized refactor                           | "Extract country-code parsing into a table-driven helper, keep behavior" | Medium     |
| Fix an injected bug across a seam            | "Transformer drops `linkedin_url`; make the round-trip lossless"         | Medium     |
| Feature touching a service + result envelope | "Add a `mergePreview` method returning a `ServiceResult`"                | Hard       |
| Convention-strict cross-cut                  | "New dedup blocking key on normalized email-local-part, wired to config" | Hard       |

## 6. What makes a _good_ benchmark task here (design rules)

1. **Prefer pure units** for verification reliability; reserve DB-backed units for a
   couple of medium/hard tasks where the harness supplies the SQLite scaffold.
2. **Hidden tests assert behavior**, never implementation — the model gets the prose
   spec + relevant source, never the test file (anti-hardcoding).
3. **Freeze context**: copy the exact source files the model may need into the task's
   `context/`, so all models see identical inputs.
4. **Convention traps are fair game** — snake/camel, match-vs-validation separation,
   `ServiceResult` shape, options-object — because that's the real cost of onboarding
   a model onto _this_ code.
5. Every task ships a **reference solution** proving the hidden tests pass, then the
   reference is withheld from the model context.

```

```
