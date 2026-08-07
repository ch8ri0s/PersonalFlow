---
title: 'Story 57.1: Extraction-Source Telemetry + Queue-Loss Warnings'
type: 'feature'
created: '2026-07-23'
status: 'done'
baseline_revision: 'f2153e5fb73b6497dc953bf75f83d005dbcce8ee'
final_revision: 'ecb0205c6'
review_loop_iteration: 0
followup_review_recommended: true
context:
  - '{project-root}/_bmad-output/implementation-artifacts/57-1-extraction-source-telemetry-and-queue-loss-warnings.md'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-57-context.md'
warnings: [oversized]
---

<intent-contract>

## Intent

**Problem:** LinkedIn captures are source-blind (no record of whether fields came from the Voyager interceptor, DOM heuristics, or a manual edit) and the extension's offline queue silently discards the oldest items past its 100-item cap (`api-client.js:354`, UU-12) — so quality decay and data loss are invisible.

**Approach:** Tag every capture payload with `extraction_source: 'voyager' | 'dom' | 'manual-edit'`, accumulate local-only rolling counters (source share + selector-failure rate, window 50) in `chrome.storage.local`, and make queue overflow record a dropped count surfaced as a visible popup banner. Purely additive instrumentation feeding the Story 57.2 diagnostics panel.

## Boundaries & Constraints

**Always:**

- Counters and overflow markers stay on-device (`chrome.storage.local`); the `extraction_source` tag travels only over the existing localhost extension↔app channel. NEVER touch the PostHog/Epic-28 path (`analytics.ts`, `analytics:*` IPC).
- All telemetry reads/writes are best-effort try/catch — a storage failure or corrupt store must never block or fail a capture (reads default to zeroed store).
- Capture correctness unchanged: field values, dedupe `'skip'`/`'check'`/`'create_anyway'` semantics, FIFO drain order, newest-wins eviction, deep-link fallback all behave exactly as before.
- Extension code is plain ESM `.js`, no license header (match `constants.js`: path comment only). Wire fields snake_case (`extraction_source`), in-memory JS camelCase (`selectorFailure`, `manualEdit`).
- `extraction_source` on the server schema is OPTIONAL (older extension builds must still validate).

**Block If:**

- Implementing this story turns out to require editing `src/shared/linkedin/profileExtractor.ts` selector logic (telemetry must not need it — that's 57.3 territory).
- The e2e-extension harness would need new network/permission surface to test overflow.

**Never:**

- No diagnostics UI/Settings panel, no renderer/IPC changes (Story 57.2). No extractor merge/delete (Story 57.3). No change to eviction policy or queue cap. No selector or Voyager-interceptor changes. No cloud telemetry emission. No server-side persistence of `extraction_source` beyond schema acceptance (lands with provenance work later).

## I/O & Edge-Case Matrix

| Scenario            | Input / State                                    | Expected Output / Behavior                                                                               | Error Handling                          |
| ------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Voyager capture     | `voyagerFresh` truthy                            | result carries `meta: { extraction_source: 'voyager', selectorFailure: false }`                          | No error expected                       |
| DOM capture, miss   | DOM fallback; name OR job_title OR company empty | `meta: { extraction_source: 'dom', selectorFailure: true }`; failure counter bumps                       | No error expected                       |
| Manual edit         | User edits any form field before send            | outgoing payload `extraction_source: 'manual-edit'`; counter bumps `manualEdit`                          | No error expected                       |
| Rolling window      | 51st capture recorded                            | oldest outcome evicted; counts reflect last 50 only                                                      | No error expected                       |
| Queue overflow      | queue(98) + 5 new contacts queued                | 3 dropped recorded (`totalDropped+=3`, `lastDroppedCount=3`, `lastOverflowAt`); banner shows "3 dropped" | Recording failure never blocks queueing |
| Below-cap queue     | queue(10) + 5 new                                | zero overflow recorded; no banner                                                                        | No error expected                       |
| Corrupt store       | `pf_capture_counters` holds garbage/missing      | `getCounters()` returns zeroed defaults; next write repairs                                              | Swallowed, capture unaffected           |
| Old extension build | Import payload without `extraction_source`       | server schema validates; import succeeds unchanged                                                       | No error expected                       |
| Banner dismiss      | User dismisses overflow banner                   | transient `lastDroppedCount` cleared; `totalDropped` history retained                                    | No error expected                       |

</intent-contract>

## Code Map

- `extensions/linkedin/content/extractor.js` -- capture DOM parser (ISOLATED world, 532 lines); `voyagerFresh` branch at 161-169, DOM fallback 170-198; writes `{ type: 'profile', data }` to `window.__personalflow_extraction_result` (517/522/526/530); data fields default `''` (133-145). Add `meta` sibling here.
- `extensions/linkedin/utils/api-client.js` -- transport; private `queueContacts()` 351-356 with silent `.slice(-MAX_QUEUE_SIZE)` at 354; `sendBatchContacts` queues offline at 223-225; uses `chrome.storage.local` globals directly; silent-catch tolerance precedent throughout.
- `extensions/linkedin/background/service-worker.js` -- `message.type` dispatch, `GET_QUEUE_COUNT` at 34 (`sendResponse({count})`, returns `true` for async); injects bundle then extractor (64-73). Add `GET_QUEUE_OVERFLOW` here.
- `extensions/linkedin/popup/popup.js` (556 lines) -- `currentContactData` (40) set in `handleProfileResult` (134); form via `readFormData()` (277-287); sends at 376/526; `#queue-badge` at 37/74-78. Strings hardcoded English (extension convention).
- `extensions/linkedin/popup/popup.html` (form 57-90, footer 126) + `popup.css` -- banner markup/styles.
- `extensions/linkedin/utils/constants.js` -- `MAX_QUEUE_SIZE=100`, `STORAGE_KEYS` (9-15); no license header. Add keys + `COUNTER_WINDOW`.
- `src/plugins/linkedin/server/linkedinApiHandlers.ts` -- `contactDataSchema` 20-59 with `source: z.string().optional()` at 58; NOT `.strict()` — Zod strips unknown keys, so the tag survives parse only if declared.
- `tests/unit/extension/` -- exists; vitest `node` project includes `tests/unit/extension/**` (vitest.config.ts:181); existing tests avoid `chrome` — new tests must stub `globalThis.chrome.storage.local`.
- `tests/e2e-extension/linkedin-capture.spec.ts` -- Playwright project `chrome-extension`, fixtures build test extension.
- `tests/unit/architecture/extension-bundle-sync.test.ts` -- guards `profileExtractor.ts`↔bundle only; `extractor.js` edits need NO rebuild.

## Tasks & Acceptance

**Execution:**

- [x] `extensions/linkedin/utils/constants.js` -- add `STORAGE_KEYS.CAPTURE_COUNTERS: 'pf_capture_counters'`, `STORAGE_KEYS.QUEUE_OVERFLOW: 'pf_queue_overflow'`, `COUNTER_WINDOW = 50` -- shared keys for telemetry store.
- [x] `extensions/linkedin/utils/telemetry.js` -- create plain-ESM module exposing `recordCapture({ extractionSource, selectorFailure })`, `getCounters()` → `{ window, counts: { voyager, dom, manualEdit }, selectorFailures, selectorFailureRate }`, `recordOverflow(droppedCount)`, `getOverflow()` → `{ totalDropped, lastDroppedCount, lastOverflowAt }`, `clearOverflowWarning()` (resets `lastDroppedCount` only). Ring buffer of last `COUNTER_WINDOW` outcomes in `chrome.storage.local`; every read/write best-effort try/catch; import-clean (no DOM) so it unit-tests in Node -- the counter store both 57.1 signals feed.
- [x] `extensions/linkedin/content/extractor.js` -- in profile path set `extraction_source` `'voyager'`/`'dom'` per branch; on DOM branch compute `selectorFailure` = (first_name AND last_name empty) OR job_title empty OR company empty; attach `meta: { extraction_source, selectorFailure }` as sibling of `data` in the result object. No selector/field-mapping changes -- source decided where the branch runs.
- [x] `extensions/linkedin/utils/api-client.js` -- in `queueContacts()` compute `dropped = Math.max(0, queue.length + contacts.length - MAX_QUEUE_SIZE)` before slicing; when `dropped > 0` call `recordOverflow(dropped)` (best-effort). Export `queueContacts` for unit testing (additive) -- makes UU-12 loss visible.
- [x] `extensions/linkedin/background/service-worker.js` -- add `GET_QUEUE_OVERFLOW` handler returning `getOverflow()` via `sendResponse`, plus `CLEAR_QUEUE_OVERFLOW` invoking `clearOverflowWarning()` -- non-racy read/dismiss channel for popup and 57.2.
- [x] `extensions/linkedin/popup/popup.js` -- keep extractor `meta` alongside `currentContactData`; at send/queue time compare `readFormData()` against originally-populated values → any diff upgrades tag to `'manual-edit'`; set `extraction_source` on the outgoing contact object (both send sites); after each completed send/queue call `recordCapture(...)`; on popup open and after queue-producing actions query `GET_QUEUE_OVERFLOW` and show banner with dropped count when `lastDroppedCount > 0`; dismiss button sends `CLEAR_QUEUE_OVERFLOW` -- whole-capture tag, counters, visible loss warning.
- [x] `extensions/linkedin/popup/popup.html` + `popup.css` -- hidden-by-default warning banner near footer/queue-badge, styled consistently, text: offline-too-long message with dropped count and remedy (open PersonalFLOW), non-color-only (warning icon + text) -- AC4 visible warning.
- [x] `src/plugins/linkedin/server/linkedinApiHandlers.ts` -- add `extraction_source: z.enum(['voyager', 'dom', 'manual-edit']).optional()` to `contactDataSchema` next to `source` -- tag validates when present, absent tolerated.
- [x] `tests/unit/extension/telemetry.test.ts` -- create: per-source counts, `selectorFailureRate`, window eviction at 51, overflow accumulation + `lastOverflowAt`, corrupt store → zeroed defaults, storage-write failure swallowed; stub `globalThis.chrome.storage.local` -- covers I/O matrix rows 1-4, 7.
- [x] `tests/unit/extension/api-client.queueOverflow.test.ts` -- create: overflow past cap records correct dropped count and keeps newest 100; below-cap records zero; recording failure doesn't throw -- covers matrix rows 5-6.
- [x] `tests/unit/electron/linkedinApiServer.test.ts` (or sibling handler test) -- add cases: payload with valid `extraction_source` passes and value survives parse; without it passes; invalid value rejected -- covers matrix row 8.
- [x] `tests/e2e-extension/linkedin-capture.spec.ts` -- extend to assert the captured payload sent to the harness carries `extraction_source`; cover banner render via popup DOM check with seeded overflow state if harness can't drive real overflow -- end-to-end tag proof.

**Acceptance Criteria:**

- Given a profile capture where `voyagerFresh` is truthy, when the payload reaches the server harness, then it carries `extraction_source: 'voyager'`; the DOM-fallback path yields `'dom'`; an edited-then-sent capture yields `'manual-edit'`.
- Given 50+ captures, when `getCounters()` is read, then counts reflect only the last 50 outcomes and `selectorFailureRate` = failures/domCaptures within the window.
- Given queueing that exceeds `MAX_QUEUE_SIZE`, when the popup next opens, then a visible banner states how many captures were dropped, dismissable without clearing `totalDropped` history.
- Given the full suite, when `npm run typecheck && npm run lint` and the affected vitest/playwright projects run, then all pass with zero warnings and `extension-bundle-sync.test.ts` stays green (no bundle rebuild expected — `extractor.js` is not bundled).

## Spec Change Log

## Review Triage Log

### 2026-07-23 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 8: (high 1, medium 1, low 6)
- defer: 2: (high 0, medium 2, low 0)
- reject: 8
- addressed_findings:
  - `[high]` `[patch]` `extraction_source` leaked into the KG as a durable Contact property on the update route (`handleContactUpdate` → `ContactUpdateWorkflow` writes `properties` wholesale, unlike the allowlisted create path), violating the spec's accepted-but-unstored contract — the handler now strips the tag before invoking the workflow; unit test asserts the workflow receives no `extraction_source`.
  - `[medium]` `[patch]` Capture counters recorded attempts rather than completed outcomes and double-counted the duplicate flow (a `'check'` send that found duplicates recorded once, then the follow-up Update/Save-as-new recorded again) — counting now fires only on terminal success/queued outcomes, deferring the duplicate case to the follow-up action.
  - `[low]` `[patch]` `resolveExtractionSource` returned `'manual-edit'` when the capture had no extractor provenance, contradicting its documented null contract — null base now short-circuits.
  - `[low]` `[patch]` `meta.selectorFailure` stayed `true` when the page-title fallback later recovered the name; it is now recomputed after that fallback. Removed the redundant `extractionSource = 'voyager'` reassignment.
  - `[low]` `[patch]` `queueContacts()` assumed a well-formed array queue and recorded overflow before the queue write could fail — added an `Array.isArray` guard and moved `recordOverflow` after the successful `chrome.storage.local.set`.
  - `[low]` `[patch]` Unreachable catch block in `getCounters` (its callee already swallows all errors) removed.
  - `[low]` `[patch]` The e2e extraction-source assertion accepted any enum value while the harness deterministically drives the DOM branch — now asserts `'dom'` exactly.
  - `[low]` `[patch]` New pure logic (`isFormEdited`, `resolveExtractionSource`) moved from `popup.js` into `popup-logic.js` with explicit args per project convention, with unit tests for the manual-edit upgrade matrix.

## Design Notes

- Extractor result today is `{ type, data }` (not `{ success, contact_data }` as older docs claim) — `meta` rides as a third sibling key so `data`'s validated field set stays clean.
- Manual-edit detection uses a send-time diff (form values vs originally populated values), not per-field change handlers — simplest whole-capture tag per the O-8 three-value model.
- Counter home is extension-resident (option A from the story): extension is the only process that knows the source; 57.2 will read via a localhost GET endpoint. `telemetry.js` stays transport-agnostic.
- `queueContacts` is currently private; exporting it for tests is acceptable (pure additive export), avoiding a brittle offline-simulation through `sendBatchContacts`.

## Verification

**Commands:**

- `npm run typecheck` -- expected: pass.
- `npm run lint` -- expected: pass, zero warnings.
- `npx vitest run tests/unit/extension tests/unit/architecture/extension-bundle-sync.test.ts tests/unit/electron/linkedinApiServer.test.ts` -- expected: all green.
- `npm run test:e2e:extension` -- expected: capture spec green incl. `extraction_source` assertion.

**Manual checks (if no CLI):**

- Load unpacked extension, capture a profile: payload in the app shows `extraction_source`; seed `pf_queue_overflow` with `lastDroppedCount > 0` and reopen popup → banner visible, dismiss clears it.

## Auto Run Result

Status: done

**Summary.** LinkedIn captures now carry an `extraction_source` provenance tag (`voyager` | `dom` | `manual-edit`), the extension accumulates local-only rolling counters (source share + selector-failure rate over the last 50 captures), and offline-queue overflow — previously a silent `.slice()` that discarded the oldest items past the 100-item cap (UU-12) — records a dropped count surfaced as a dismissable popup warning banner. All instrumentation is additive and best-effort: a telemetry failure can never block a capture. Counters stay on-device; nothing rides the PostHog/Epic-28 path. These are the two signals the Story 57.2 diagnostics panel consumes.

**Files changed.**

- `extensions/linkedin/utils/telemetry.js` (new) — local counter store: `recordCapture`, `getCounters`, `recordOverflow`, `getOverflow`, `clearOverflowWarning`; ring buffer of the last `COUNTER_WINDOW` outcomes, corrupt store → zeroed defaults.
- `extensions/linkedin/utils/constants.js` — `COUNTER_WINDOW = 50` plus the `CAPTURE_COUNTERS` / `QUEUE_OVERFLOW` storage keys.
- `extensions/linkedin/content/extractor.js` — tags the voyager vs DOM branch and computes `selectorFailure`, returned as a `meta` sibling of `data`; no selector or field-mapping changes.
- `extensions/linkedin/utils/api-client.js` — `queueContacts()` computes and records the dropped count (after the queue write succeeds), guards a corrupt queue, and is exported for tests; newest-wins eviction unchanged.
- `extensions/linkedin/background/service-worker.js` — `GET_QUEUE_OVERFLOW` / `CLEAR_QUEUE_OVERFLOW` message handlers.
- `extensions/linkedin/popup/popup.js` + `popup-logic.js` — manual-edit upgrade via a send-time form diff, `extraction_source` on both send paths, terminal-outcome-only counter recording, overflow banner wiring; the pure diff/tag logic lives in `popup-logic.js`.
- `extensions/linkedin/popup/popup.html` + `popup.css` — hidden-by-default warning banner (icon + text, `role="alert"`, labelled dismiss).
- `src/plugins/linkedin/server/linkedinApiHandlers.ts` — optional `extraction_source` on `contactDataSchema`; `handleContactUpdate` strips it so it is accepted but never persisted.
- Tests — new `tests/unit/extension/telemetry.test.ts` and `api-client.queueOverflow.test.ts`; extended `popup-logic.test.ts`, `tests/unit/electron/linkedinApiServer.test.ts`, and `tests/e2e-extension/linkedin-capture.spec.ts`.

**Review findings.** 8 patches applied (1 high, 1 medium, 6 low — see Review Triage Log), 2 deferred to `deferred-work.md`, 8 rejected as noise or spec-defined behavior. No intent gaps, no spec repairs, no loopbacks.

**Verification.** `npm run typecheck` pass; `npm run lint` pass (zero warnings); `npx vitest run tests/unit/extension tests/unit/architecture/extension-bundle-sync.test.ts tests/unit/electron/linkedinApiServer.test.ts tests/integration/linkedinApi.integration.test.ts` → 120 tests passed across 7 files; `npm run test:e2e:extension` → 6/6 passed. No bundle rebuild was owed (`src/shared/linkedin/profileExtractor.ts` untouched); `extension-bundle-sync.test.ts` stays green.

**Residual risks.** The counters are write-only until Story 57.2 ships a reader. The Voyager branch is never exercised end-to-end — the harness always takes the DOM path, and a possible MAIN/ISOLATED world-isolation cause is deferred for investigation. Extension `chrome.storage.local` writes remain non-atomic across concurrent producers (pre-existing, deferred).
