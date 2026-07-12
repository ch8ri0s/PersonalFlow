# Deferred Work

## Deferred from: code review of 44-2-profile-url-display-and-search-fallback (2026-05-12)

- ✅ **HIGH — `kg:change` broadcast after entity update (was P1)** — **RESOLVED 2026-05-13** in the kg:change-broadcast follow-up PR. `entityHandlers.ts` now emits `kg:change` on `kg:entity:create`, `:update`, and `:delete` via the new shared `broadcastKgChange()` helper at `src/electron/handlers/utils/kgChangeBroadcast.ts`. Two pre-existing call sites (`mergeHandlers.ts`, `linkedinTabHandlers.ts`) refactored to use the same helper — the latter also fixed a latent typo (`action: 'updated'` was a no-op; renderer expects `operation`). Story 44.2's Save URL flow now inherits live-refresh automatically.
- ✅ **HIGH — AC6/AC7 observation write (was P10)** — **RESOLVED 2026-05-13** in the auto-observation follow-up PR. `kg:entity:update` now accepts an optional `observation: {type, category?, content, source, properties?}` payload; `entityHandlers.ts` writes via a shared `ObservationRepository` injected from `registerHandlers.ts`, then emits `kg:change` (write-before-broadcast preserves cache coherence). Failure is caught + logged at warn so the entity update return is never blocked. `saveLinkedInUrlToContact` now sends the spec-mandated observation (`linkedin_url_linked` / `linkedin_tab_save_<ISO ts>`); same call also fixed a latent silent bug (`properties:` → `data:`) that had been blocking every Save URL request since Story 44.2.
- **LOW — `saveLinkedInUrlToContact` ignores `result.data` partial-failure shape** — Typing improvement; backend currently returns `{success: true, data: ...}` without nested warnings. Track if entity-update response shape evolves.
- **LOW — AC3 multi-employment `valid_from` tiebreak** — Resolver delegates to `ContactHydrationService.getContactRelations`, which already selects from rows in a specific order. Explicit tiebreak is a hydration-service concern, not 44.2's. Track if multiple `is_current` employments become common.

## Deferred from: code review of 51-1-prompt-eval-harness-baseline-the-current-prompts (2026-07-06)

- **LOW — eval scorers/runner `.mjs` files outside type-aware ESLint scope** — `tsconfig.eslint.json` gained `eval/**/*.ts` (covers the provider), but the four scorers, `testcases.mjs`, and `run-eval.mjs` are `.mjs` and the flat config lints no `.mjs` anywhere in the repo. Consistent with existing convention; the PR-path smoke test covers scorer behavior. Revisit if a repo-wide `.mjs` lint block is ever added.

## Deferred from: code review of 51-2-local-chat-and-honest-capability-status (2026-07-06)

- **MED — `TransformersProvider.isAvailable()` always-true blinds `capabilities` to a broken pipeline** — Story 51.2's "must NOT break" list protects the always-true `isAvailable()`, so `capabilities.chat/generate/embed` report true even when the Gemma pipeline cannot load; failures surface at call time as `llm_call_failed` instead of at the gate as `provider_unavailable`. Candidate: a cheap health probe (pipeline init flag or model-cache presence) feeding `getCapabilities()` — fits Story 51.3 (validate/retry) or a dedicated follow-up.
- **LOW — non-atomic lazy init in `TransformersPipelineManager.getTextGenerationPipeline()`** — two concurrent first callers both trigger model load (double memory, second write wins). Pre-existing before 51.2; in-app usage is serial and the eval harness runs `-j 1`. Fix shape: memoize the init promise, not the pipeline instance.

## Deferred from: code review of 51-3-validate-and-retry-on-local-llm-outputs (2026-07-07)

- **MED — correction turn re-quotes untrusted model output (51.5 scope)** — `buildCorrectionMessages` places `truncate(firstAttemptRaw, 2000)` in an assistant turn; when the model's first attempt echoed profile text, injection-ish content re-enters the prompt outside the user-content boundary. Story 51.5's sanitizer must treat the correction turn as untrusted-content-carrying (code comment added at the call site).
- **LOW — retry can't fix output-length-driven failures** — the rich-profile retry re-runs at the same 512-token chat cap; a first attempt that failed because the JSON exceeded the budget fails identically on retry. Consider a raised-cap retry or truncation detection when 51.7's rich-profile fixtures make this measurable.

## Deferred from: code review of Epic 52 (52.1–52.7 dedup rework) (2026-07-10)

- **52.1 LOW — AC2 NULL-only-for-manual `remote_id` unenforced** (no CHECK/repo guard); nullable `remote_id` also defeats the idempotent upsert (SQLite NULL≠NULL). Not currently triggered. AC6 regression test proves shape-stability indirectly, not via the specified before/after read-path diff.
- **52.3 DEFER (cross-story) — AC4 same-source/keep_separate detection, AC1 live candidate-generation wiring, AC5 legacy `doubleMetaphone` swap + Stryker** all land in 52.4; 52.3 checklist overstates them as done. AC8 `field_scores` shape-compat "demonstrated in tests" has no test.
- **52.4 LOW — zombie legacy strategy fns** (`checkEmailExactMatch` etc. + `calculateMultiStrategyConfidence`) unreachable from production, called only by their own tests — undocumented dead surface from the consolidation.
- **52.5 MED (perf) — N+1 survivorship reads** in `projectContacts`/`projectMixed` (one `getByEntity` + pin fetch per contact, no batching); design doc lists as open perf question. **52.5 — `SurvivorshipConfig.fieldStrategies` per-field override is dead** (`buildDefaultRegistry` never reads it), so AC6 field-reclassification-by-config is unwired.
- **52.6 DEFER — AC1 signed-weight collapsed to binary** in `field_scores` (renders fake 100%/0%); full FS `fieldBreakdown` persistence deferred. AC7 IPC contract snapshot updated in 52.7 not 52.6 (net epic green; commit-hygiene note).
- **52.7 DEFER — missing tests the tasks name**: interrupt-mid-batch resume (5.2), `merge_history` undo after sweep (2.3/5.3), AC7 single-source golden-view unchanged-values (4.1); concurrent-creation skip + stale-`a`-snapshot + `is_current` recheck are concurrency edge gaps.

## Epic 52 review — decision-needed resolutions (2026-07-12)

Olivier's calls on the 10 decision-needed items from the review walkthrough:

**Implemented (see commits on this branch):**

- **52.3 (a) auto-band evidence gate** — auto requires a strong identity-key agreement OR ≥2 agreeing fields; a single company/name field no longer auto-merges. ✅
- **52.3 (yes) identity-key disagreement cap** — an actively disagreeing email/phone/linkedin caps the band at review. ✅
- **52.1 (9) manual source record accumulates** — a single-field edit shallow-merges onto the existing manual payload instead of replacing it. ✅
- **52.7 sweep trigger** — user-invoked `duplicate:run-historical-sweep` IPC + "Scan existing contacts" button; idempotent, re-runnable (no completion flag). ✅

**Accepted as-is (no change):**

- **52.7 (10) migration batching** — accept the Umzug single-transaction `up()` (atomic is a feature). Revisit only if real users hit large-corpus timeouts.

**DEFERRED to a single follow-up story — the non-destructive / reversible / cluster-aware thread (decision: approach (b) cluster-aware read):**
This consolidates the four interlocking architectural items (52.5 Critical re-parent, 52.5 AC3 "spans grouped people", 52.2 AC2/AC4 reversibility, 52.2 legacy-undo reconcile). The epic shipped the substrate; the end-state behavior is a follow-up. Decided direction:

- **Survivorship reads over the whole aggregate cluster** via `AggregateRecomputeService.recomputeAggregate(entityId).sourceRecords` — records stay with their original entity (non-destructive), NOT re-parented on merge. This fixes the stale-resurrection Critical AND AC3 together.
- **Merge becomes reversible without destroying data**: deleting a `keep_together` rule restores the pair as separate people (the read overlay already spans the cluster, so no snapshot restore needed).
- **Rule-deletion is the canonical undo**; the legacy snapshot-based `undoMerge` also deletes the rule (or is deprecated once rule-based reversal is wired) so the two paths can't diverge / orphan a rule.
- Fold in the deferred **52.5 N+1 read** perf work, since a cluster-aware batch read is the natural place to address it.
- Suggested story: **52.8 — cluster-aware survivorship + reversible non-destructive merge** (or an Epic 53 story if 52 is closed).
