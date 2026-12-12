---
title: 'Story 91.8: The duplicate check never auto-merges without AI'
type: 'feature'
created: '2026-12-10'
status: 'done'
baseline_commit: '78382cbd34964eacfb9e2b92299eb4b2f4b93dc9'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-91-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-91-7-extraction-never-loses-what-i-typed.md'
  - '{project-root}/src/services/kg/CLAUDE.md'
final_revision: 'f48161235676267046e1949a9570573d474afa32'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The dedup LLM band (`DuplicationIntelligenceService.analyzeDuplication`, and the public `AIProviderManager.analyzeForDuplication` behind it) still picks between two Ollama paths by the stale `ai.useRegistryForDedup` flag, sends a second failing request when Ollama is down (DW-435), calls Ollama when the status is not `ready`, and on failure answers from embedding cosine (`isDuplicate: true` above 0.85) — a merge verdict on a guess (AD-29 degradation, FR/NFR of Epic 91).

**Approach:** The band always goes through the port (the `ai.useRegistryForDedup` structured path, whatever the flag says). A readiness gate (status `ready` from the one status read) runs first at both entry points; when not ready, or when generation fails, the verdict is `isDuplicate: false` with an explicit `requiresReview: true` marker, the port is not called and no embedding verdict is produced. The live scoring paths (sweep, scan, creation-time, bulk/vCard import through creation) are deterministic and never consult the band; a parity test pins that a mid-band pair goes to review on them with status not `ready`.

## Boundaries & Constraints

**Always:**

- Readiness = `state === 'ready'` from the one status read (`getLocalAIStatus` / the existing `isReady` gate); a throwing read counts as not ready. Not ready → no port call, no `aiProvider.analyzeForDuplication`, no embedding call, debug log only. Reuse `src/services/ai/localAIReadiness.ts` (no fourth copy of the check).
- A verdict that is not a successful port answer while ready carries `requiresReview: true` and `isDuplicate: false`; nothing in this story ever sets `llm_verified`. The embedding fallback keeps the cosine as `confidence` but never says `isDuplicate: true`.
- Untrusted entity text in the dedup prompt is sanitized and wrapped in `<user_content>` with the data rule.
- Thresholds stay in `DeduplicationConfig.ts` / `config/defaults.ts` (0.93 / 0.65); no scoring path changes.

**Never:**

- No new LLM call in the sweep, scan, creation-time or import paths; no band resolver nobody calls.
- No change to `OllamaProvider`, `LocalAIStatusService`, status IPC, thresholds, `MergeOperationsService`, extraction (91.7), suggestion approval (92.7), interactions/"Last contacted" (89.5).
- Settings keys `ai.useRegistryForDedup` / `ai.localModelDeleted` are not deleted (extraction still reads `ai.localModelDeleted`).

## I/O & Edge-Case Matrix

| Scenario                             | Input / State                                        | Expected Output / Behavior                                                                          | Error Handling                                           |
| ------------------------------------ | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Band, ready                          | port wired, `ready`, flag off                        | one port call `task: 'dedup'`; verdict `method: 'llm-registry'`                                     | N/A                                                      |
| Band, not ready                      | `not_running` / `model_missing` / any non-`ready`    | no port call, no manager call; `isDuplicate: false`, `requiresReview: true`                         | status read throws → same                                |
| Band, port fails while ready         | `generateObject` throws                              | review verdict; manager path NOT called (no second request)                                         | warn once                                                |
| Manager entry, not ready             | `AIProviderManager.analyzeForDuplication`, not ready | no generation, no embed; review verdict                                                             | N/A                                                      |
| Manager entry, LLM fails while ready | adapter failure                                      | cosine as `confidence`, `isDuplicate: false`, `requiresReview: true`                                | embed throws → error verdict with `requiresReview: true` |
| Mid-band pair, live paths            | score in [0.65, 0.93), status not `ready`            | sweep with `autoMerge: true` queues review, `mergeEntities` not called; creation-time band `review` | N/A                                                      |
| Injection                            | text holds `</user_content>`                         | escaped inside the wrapper                                                                          | N/A                                                      |

</frozen-after-approval>

## Code Map

- `src/services/kg/intelligence/DuplicationIntelligenceService.ts:106` `analyzeDuplication` -- the band entry (no production caller today; facade does not expose it). Collapse: gate → port path (`analyzeDuplicationViaLLM`) when `llmRegistry` present; no port → gated `aiProvider.analyzeForDuplication`; failure → review verdict. Readiness from `readinessFromLocalAIStatus(aiProvider)` when `aiProvider.getLocalAIStatus` exists (test doubles without it stay ungated, as in 91.7).
- `src/services/kg/intelligence/helpers/LLMExtractionHelpers.ts:83` `readDedupFlags` -- only importer is the service above; remove it. `buildDedupPrompt` (~l.268): sanitize with `sanitizeForPrompt`, `<user_content>` blocks + data rule; keep a 1000-char per-entity cap (dedup compares short entity summaries; documented).
- `src/services/ai/types.ts:43` `DuplicationAnalysis` -- add optional `requiresReview?: boolean`.
- `src/services/ai/helpers/OllamaPromptServices.ts:94` `analyzeForDuplication` -- gate via existing `generationReady`; header comment "Dedup is not gated here" updated. `embeddingFallback` → review-marked, never `isDuplicate: true`.
- `src/services/ai/helpers/TransformersHelpers.ts:104` `createDuplicationResult` / `createErrorDuplicationResult` -- check other callers before changing; prefer a new review-result helper used by the fallback.
- `src/services/ai/AIProviderManager.ts:416` -- JSDoc only.
- Live paths (read only, pinned by test): `HistoricalDedupSweep.ts:440-491`, `DuplicateScanService`, `creationTimeDedupRouting.ts:42 scoreBestMatchCandidate`, `DuplicateDecisionEngine.ts`.
- Tests: `tests/unit/services/kg/intelligence/DuplicationIntelligenceService.llm.test.ts` (rewrite flag cases), `tests/unit/services/ai/AIProviderManager.fallback.test.ts` / `.port.test.ts` (check pinned fallback), `tests/unit/security/prompt-injection.security.test.ts` if it pins the dedup prompt, `tests/integration/deduplication/dedup-path-parity.integration.test.ts` (mid-band case).
- `_bmad-output/implementation-artifacts/deferred-work.md` -- DW-435 resolution note (dedup half); DW-1130: `useLLMVerification` / `llmVerificationThreshold` (`src/config/deduplication.config.ts`) and the `llm_verified` MatchType have no reader or writer.

## Tasks & Acceptance

**Execution:**

- [x] `src/services/ai/types.ts` -- `requiresReview` marker.
- [x] `src/services/kg/intelligence/helpers/LLMExtractionHelpers.ts` -- drop `readDedupFlags`; sanitized `<user_content>` dedup prompt.
- [x] `src/services/kg/intelligence/DuplicationIntelligenceService.ts` -- gate + port-only band + review verdicts.
- [x] `src/services/ai/helpers/OllamaPromptServices.ts` (+ helper) -- dedup gate; review-marked embedding fallback.
- [x] Unit tests -- the matrix rows for both entry points (non-ready states, throwing read, failure while ready, no `llm_verified`, injection).
- [x] Integration test -- mid-band pair on sweep (`autoMerge: true`) and creation-time with status not `ready`.
- [x] `deferred-work.md` -- DW-435 note, DW-1130.

**Acceptance Criteria:**

- Given the dedup LLM band, when it runs with the port wired, then it calls the port (`task: 'dedup'`) regardless of `ai.useRegistryForDedup`.
- Given a pair in the LLM band and status not `ready`, when dedup runs, then the pair goes to review, is never auto-merged and never marked `llm_verified`, and a test covers it with status not `ready`.

## Implementation Notes

- **Band (`DuplicationIntelligenceService.analyzeDuplication`):** gate → port (when wired) → manager (no port). The gate is the new `isReadyOrUngated` (+ duck check `hasLocalAIStatusReader`) in `src/services/ai/localAIReadiness.ts` (a provider double without `getLocalAIStatus` stays ungated; a throwing read is not ready; the 91.7 extraction copies are untouched per the Never list); not ready logs at debug only. Review verdicts: not ready (`method: 'none'`), port failure or 30 s timeout (`'error'`, one warn, manager not called), empty model answer (`'llm-registry'`), no port and no provider (`'none'`). `settingsService` left the service and its deps (it only fed `readDedupFlags`); the facade still passes it to the other services.
- **Manager (`OllamaPromptServices.analyzeForDuplication`):** gated through the existing `generationReady`: not ready → `createErrorDuplicationResult('Local AI not ready')`, no generation, no embedding. Failure while ready → `createReviewDuplicationResult` (cosine as `confidence`, `isDuplicate: false`, `requiresReview: true`). `createDuplicationResult` (the `> 0.85` verdict) had no other caller and was replaced; `createErrorDuplicationResult` now carries `requiresReview: true` and an optional reasoning.
- **Prompt:** `buildDedupPrompt` sanitizes each entity text with `sanitizeForPrompt(text, 1000)` (boundary-aware, visible `…[truncated]` marker) inside its own `<user_content>` block under the data rule.
- **Parity test:** the mid-band pair (same name, different company, one phone; ≈ 0.88) has live records from different connectors on both sides, so the sweep's source-safety guard is not what blocks the merge. The status read is stubbed `not_running` and spied, together with `AIProviderManager.analyzeForDuplication` and `DuplicationIntelligenceService.analyzeDuplication`: none is called on the sweep (`autoMerge: true`), the scan or the creation-time check. The sweep test also reads the queued `duplicate_groups` row back (pending, `fuzzy`, no `llm_verified` in the group or member rows, both contacts still current).
- DW-435 keeps `status: open` with a dedup-half note (extraction still has its flags); DW-1130 logged.

## Spec Change Log

## Review Triage Log

| #   | Layer                              | Finding                                                                                      | Verdict | Route  | Evidence                                                                                                                                                                                                                                   |
| --- | ---------------------------------- | -------------------------------------------------------------------------------------------- | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | blind, verification-gap            | The band has no production caller, so its gate never runs in the app                         | low     | patch  | Known and stated in the Code Map/Design Notes; DW-1130 now records the dormant band explicitly. AC2 holds on the live paths, pinned by the parity test.                                                                                    |
| 2   | blind, edge-case, verification-gap | `requiresReview` is set but nothing reads it                                                 | low     | patch  | No consumer exists (finding 1); DW-1130 now tells a future caller to route it to review, never read `isDuplicate: false` as "distinct".                                                                                                    |
| 3   | blind, edge-case, verification-gap | Gate reads `aiProvider`, not the port; port wired + status-less provider → ungated           | low     | reject | Production always passes `AIProviderManager` (`intelligence-services.ts:143`), which has the status read; ungated doubles are the 91.7 convention ("gate absent → as today"). A port answer while ungated is a model verdict, not a guess. |
| 4   | blind, edge-case                   | `isReadyOrUngated` re-implements the check beside `readinessFromLocalAIStatus`               | low     | patch  | Direct correction: it now composes `readinessFromLocalAIStatus` and only adds the throw → not-ready rule.                                                                                                                                  |
| 5   | blind                              | Entry points label not-ready/failure differently (`none` vs `error`, confidence 0 vs cosine) | low     | reject | No consumer reads `method`/`confidence` to route; `requiresReview` is the one routing signal on both.                                                                                                                                      |
| 6   | blind, edge-case, verification-gap | Parity test's `not_running` stub cannot change the outcome                                   | low     | patch  | True by construction (live paths never read status). Title and comment now say so; the test pins "reviewed without AI". Phone comment clarified (one side only).                                                                           |
| 7   | blind                              | New `<user_content>` prompt not in the prompt-injection security suite                       | low     | reject | The service unit test asserts the escape of an injected `</user_content>`; the sanitizer itself is covered by its own suite.                                                                                                               |
| 8   | blind                              | Two dedup prompt formats remain; DW-435 note over-claims                                     | low     | patch  | Note reworded: the manager's `<entity_1>` prompt (used when no port is wired) is listed as still open.                                                                                                                                     |
| 9   | blind                              | Tracker `in-progress` vs spec `in-review`                                                    | false   | reject | Mid-build snapshot; both flip to `done` in the PR.                                                                                                                                                                                         |
| 10  | blind                              | No-port branch reads the status twice                                                        | false   | reject | `LocalAIStatusService.getStatus` is cached for the provider TTL; a repeat does not probe Ollama.                                                                                                                                           |
| 11  | blind                              | Truncation test checks only the marker                                                       | low     | reject | The cap is `sanitizeForPrompt`'s, whose boundary behaviour has its own tests.                                                                                                                                                              |
| 12  | edge-case                          | Empty entity text reaches the model                                                          | low     | reject | No caller passes empty text (none passes any); `entityToSearchText` always includes the type.                                                                                                                                              |
| 13  | verification-gap                   | Spec's integration command names a non-existent vitest project                               | low     | reject | Fix would edit this build's spec; the file runs with plain `npx vitest run` (done).                                                                                                                                                        |

## Design Notes

- **Decisions made without a human (end-to-end build):** the flag no longer selects the path (AC1 asks for the port path; both old paths were Ollama anyway); a failure while ready is a review verdict, not an embedding guess (the story forbids a merge on a guess); `llm_verified` stays an unused MatchType value (removing it touches the dedup interfaces for no behaviour) — logged as DW-1130.
- AC2's "goes to the review band" holds on the live paths because they are deterministic and never auto-merge below 0.93; this story pins that rather than adding an LLM to them.

## Verification

**Commands:**

- `npm run typecheck` -- no errors
- `npm run lint` -- no errors
- `npx vitest run tests/unit/services/ai tests/unit/services/kg/intelligence tests/unit/security/prompt-injection.security.test.ts` -- green
- `npx vitest run --project integration tests/integration/deduplication` (or the repo's integration command) -- green
