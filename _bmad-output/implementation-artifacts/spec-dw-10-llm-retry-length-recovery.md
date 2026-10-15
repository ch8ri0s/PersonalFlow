---
title: 'DW-10: Truncation-aware raised-budget retry for local rich-profile extraction'
type: 'bugfix'
created: '2026-10-14'
status: 'done'
baseline_revision: '451c8bbc384559f1981eaf512d3b8f3be53be1f6'
review_loop_iteration: 1
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/implementation-artifacts/51-3-validate-and-retry-on-local-llm-outputs.md'
  - '{project-root}/eval/prompts/README.md'
warnings: ['oversized']
deferred:
  - summary: >-
      The nightly prompt-eval job cannot complete: its 30-minute job timeout is below the eval's real runtime, so neither rich_profile_f1 nor the DW-10 long-career fixture is ever measured in CI.
    evidence: |-
      .github/workflows/nightly-prompt-eval.yml:26 sets timeout-minutes: 30 and its header (line 4) still claims ~3 min over ~57 fixtures; the local run takes ~19 min over 62 fixtures. gh run list: 2026-10-07 and 10-08 cancelled, 10-09..10-14 failed — all before this change. Pre-existing; DW-10 adds about one extra generation.
    location: >-
      .github/workflows/nightly-prompt-eval.yml:26
    severity: medium
  - summary: >-
      AI utility-process RPC timers start before the child dequeues a request, so embed/generate calls queued behind a long generation time out while still waiting and their work is discarded.
    evidence: |-
      AIProcessManager.send() arms setTimeout before postMessage; handleAIProcessRequest.ts runs embed and generate through one serial inference queue; a timed-out generation keeps running. A 512-token generation (~20-40s measured) already exceeds the 30s embed timeout, so this predates DW-10; the 1024-token truncation retry lengthens one queued job on that path. Fix needs a dequeue-ack or queue-aware deadline.
    location: >-
      src/services/ai/process/AIProcessManager.ts (send) + src/services/ai/process/handleAIProcessRequest.ts
    severity: medium
  - summary: >-
      eval:ratchet fails linkedin_text_field_accuracy (0.3333 vs committed baseline 0.4583, tolerance 0.10) on current dev.
    evidence: |-
      The 2026-10-06 run at base SHA 451c8bbc already scored 0.3333, before this change; the four zero-scoring linkedin-text fixtures all end in schema_validation_failed, a content-failure path DW-10 does not alter. Needs triage of the schema-failure cause (e.g. models emitting null/number values the strict schema rejects) or a reviewed baseline update.
    location: >-
      eval/prompts/baselines/baseline.json (linkedin_text_field_accuracy)
    severity: medium
  - summary: >-
      The eval cannot tie the long-career fixture's score to the raised-budget retry, and the macro-averaged rich_profile_f1 (±0.10, still bootstrap/null) cannot flag a single-fixture DW-10 regression.
    evidence: |-
      One fixture of 10 falling from 0.615 to 0 moves the macro mean by ~0.06, inside tolerance; the eval provider output carries no per-call budget or retry signal; baseline.json still has rich_profile_f1 score null / bootstrap true. Options: per-fixture assertion for rp-long-career-output-budget in testcases.mjs, or retry/budget metadata in the provider output.
    location: >-
      eval/prompts/testcases.mjs + eval/prompts/providers/localModelProvider.ts
    severity: low
  - summary: >-
      Rich-profile extraction failures are invisible in logs: the extractor logs nothing on its failure branch and kg:linkedin-tab:enrich collapses failures to LINKEDIN_TAB_ENRICH_FAILED without logging error/detail.
    evidence: |-
      Pre-existing since Story 51.3 (only successful retries are logged). Consequence for DW-10: how often the 1024 retry still truncates or times out cannot be observed in real use, so RICH_PROFILE_TRUNCATION_RETRY_MAX_NEW_TOKENS cannot be tuned from telemetry. A warn on the failure branch with { first_attempt_truncated, error } (no raw text) would close it.
    location: >-
      src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.ts (failure branch) + src/electron/handlers/migrated/linkedinTabHandlers.ts
    severity: low
---

<intent-contract>

## Intent

**Problem:** The rich-profile validate-and-retry (Story 51.3) re-runs `chat()` at the same fixed 512-token cap (`TransformersProvider.ts:198`), so a first attempt that failed because the JSON was cut off by the output budget fails identically on retry. Verified on the real model at HEAD: a 7-role profile truncates at 513 output tokens on both attempts → `no_json_in_response`.

**Approach:** Detect truncation (first attempt has an opening `{` but no balanced closing object) and, only in that case, retry with a raised `max_new_tokens` budget threaded as an optional `ChatOptions` argument through every `chat()` hop (extractor port → enricher → `AIProviderManager` → `TransformersProvider`). Add a long-career fixture to the 51.7 rich-profile eval so the truncation path is measurable.

## Boundaries & Constraints

**Always:**
- The raised budget applies ONLY to the retry of a truncated first attempt. First attempts and retries of non-truncated failures (schema miss, prose-only, balanced-but-invalid JSON) keep the default 512 budget.
- Still exactly one retry; infra throws still map to `llm_call_failed`; `RichProfileFailure` codes unchanged (a final truncated reply still classifies as `no_json_in_response`).
- `ChatOptions` is an optional, additive argument — every existing `chat(messages)` caller/implementer keeps compiling and behaving identically.
- The 51.5 sanitization of the quoted first-attempt raw in the correction turn stays intact.
- The eval chat port mirrors `TransformersProvider.chat()` exactly (same default + honours the option) so the eval measures shipped behaviour.

**Never:**
- No change to `validateAndRetry.ts` (the generic helper) or to entity extraction (`EntityExtractionService`).
- Do not raise the default first-attempt chat budget; do not honour `ChatOptions` on the Ollama or cloud paths (no fixed small cap there — passing a budget could LOWER their limit).
- No new `RichProfileFailure` code; no edits to `baseline.json` or the deferred-work ledger.

## I/O & Edge-Case Matrix

| Scenario | First reply | Retry call budget | Outcome |
|---|---|---|---|
| Truncated → complete | `{"first_name":"Ada","experiences":[{"comp` | raised (1024) | success, chat called twice |
| Fenced + truncated | ```` ```json\n{"first_name": "Ada", ```` (no closing brace/fence) | raised | as above |
| Unterminated string | `{"about": "long text…` | raised | as above |
| Truncated twice | unbalanced both times | raised | `no_json_in_response`; `detail` names the incomplete object |
| Schema miss | balanced JSON failing Zod | default (no option) | unchanged 51.3 behaviour |
| Prose only | `I could not find a profile.` | default | unchanged |
| Balanced invalid JSON | `{"first_name": "Ada",}` | default | unchanged |

</intent-contract>

## Code Map

- `src/services/ai/types.ts:13-16,100` -- `Message`; `AIProvider.chat?(messages)` → add `ChatOptions { max_new_tokens?: number }` + `LOCAL_CHAT_MAX_NEW_TOKENS = 512` (file already exports runtime error classes, so a const is fine; eval imports it).
- `src/services/ai/AIProviderManager.ts:393-421` -- `chat(messages)`: thread `options` into `provider.chat!(messages, options)` for the local/ollama branch; cloud `chatViaRegistry` branch ignores it (document why). The same doc block's bullet at :386-387 ("mode='local' → TransformersProvider.chat(), unimplemented until #565; canChat() reports false") is stale and contradicts shipped behaviour — correct it in the same edit.
- `src/services/kg/transformers/pipeline/TransformersPipelineManager.ts:147-155` -- READ-ONLY: in production, local generation runs in the AI utility process — `callIsolatedGenerate` forwards `{ messages, options }` (incl. `max_new_tokens`) to `isolated.generate`.
- `src/services/ai/process/AIProcessManager.ts:113-119` + `protocol.ts:43` -- `generate(payload)` uses ONE fixed `generateTimeoutMs` (default `AI_PROCESS_GENERATE_TIMEOUT_MS` = 60s) whatever the requested budget. The child serves requests through one serial queue (`handleAIProcessRequest.ts`); a timed-out generation keeps running and blocks queued embed/generate calls. Measured locally on the real model: 512-token first attempt 19–23s, 623-token retry 30–43s → a retry that uses the full 1024 budget (~50–70s) can exceed 60s and surface as `llm_call_failed`.
- `src/services/ai/process/__tests__/AIProcessManager.test.ts` -- colocated tests; `FakeChild` harness; `generateTimeoutMs`/`pingTimeoutMs` are injectable options (see the ping-timeout test at :207).
- `tests/unit/eval/localModelProvider.hermeticity.test.ts:56-64,92-111` -- mocks `TextGenerationService` (`generateChat = vi.fn()`) and drives `callApi`; template for an eval chat-port forwarding test.
- `src/services/ai/TransformersProvider.ts:177-209` -- `chat()`; hardcoded `max_new_tokens: 512` at :198 → `options?.max_new_tokens ?? LOCAL_CHAT_MAX_NEW_TOKENS`; update docstring.
- `src/services/ai/OllamaProvider.ts:149` -- READ-ONLY: `chat(messages)` ignores extra args (Ollama default `num_predict` is unbounded).
- `src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.ts` -- `ProfileChatPort` (:36-38) gains `options?`; `extractRichProfile` (:75-129) calls `validateAndRetry` with a `Message[]` prompt; `parseProfileJson` (:208-214) throws one message for both no-brace and unbalanced; `buildCorrectionMessages` (:244-262); `extractJsonObject`/`scanBalancedObject` (:277-304) already return `null` on unbalanced input — reuse for detection.
- `src/services/kg/transformers/helpers/validateAndRetry.ts` -- READ-ONLY reuse: generic over `TPrompt`; `buildRetryPrompt(original, errorSummary, firstAttemptRaw)` is the hook — make `TPrompt = { messages, options? }` so the retry request carries its own budget with zero helper change.
- `src/services/kg/intelligence/linkedin/LinkedInProfileEnricher.ts:30-33,55-59` -- `AIProviderManagerLike.chat` + default adapter → forward `options`.
- `src/services/kg/IntelligenceServiceFacade.ts:259-262` -- production adapter `chat: (messages) => ai.chat(messages)` → forward `options` (else the fix is inert in prod).
- `eval/prompts/providers/localModelProvider.ts:87-99` -- eval `chatPort` hardcodes 512 → accept `options`, default `LOCAL_CHAT_MAX_NEW_TOKENS`.
- `eval/prompts/fixtures/rich-profile/profiles.json` -- 9 fixtures, max expected JSON 329 Gemma tokens (pretty) — none can exceed 512, so DW-10 is unmeasurable today.
- `eval/prompts/README.md:41` -- rich-profile row says 9 fixtures.
- Tests: `tests/unit/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.test.ts` (retry suite :283-392, `fakeChatSequence` helper), `tests/unit/services/ai/TransformersProvider.chat.test.ts` (pins 512 at :63), `tests/unit/services/ai/AIProviderManager.modeEnforcement.test.ts` (`makeManager`, mock providers), `tests/unit/services/kg/intelligence/linkedin/LinkedInProfileEnricher.test.ts`, `tests/unit/services/kg/intelligence/linkedin/enrichLinkedInProfile.localMode.test.ts` (real facade→pipeline chain, HF pipeline mocked — the outermost-surface harness), `tests/unit/eval/promptEvalHarness.smoke.test.ts` (fixture counts derived from files; closed-key check).

## Tasks & Acceptance

**Execution:**
- [x] `src/services/ai/types.ts` -- add `ChatOptions` + `LOCAL_CHAT_MAX_NEW_TOKENS`; `chat?(messages, options?: ChatOptions)` -- shared contract for the budget hint.
- [x] `src/services/ai/TransformersProvider.ts` -- honour `options.max_new_tokens`, default to the constant -- the cap that DW-10 names.
- [x] `src/services/ai/AIProviderManager.ts` -- forward `options` to the active provider; document cloud ignores it; correct the stale `mode='local'` doc bullet -- manager hop.
- [x] `src/services/ai/process/protocol.ts`, `src/services/ai/process/AIProcessManager.ts` -- add `AI_PROCESS_GENERATE_TIMEOUT_BUDGET_TOKENS = 512` (the output budget the base generate timeout covers); `generate(payload)` scales its RPC timeout linearly when `payload.options.max_new_tokens` is a finite number above it — `Math.ceil(generateTimeoutMs × max_new_tokens / 512)` (1024 → 2×, 768 → 1.5×) — never below the base; an absent/non-number/≤512 budget keeps the base -- the raised retry budget must be usable on the production isolated path, not just in-process.
- [x] `src/services/kg/intelligence/linkedin/LinkedInProfileEnricher.ts`, `src/services/kg/IntelligenceServiceFacade.ts` -- forward `options` through both adapters -- production hops.
- [x] `src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.ts` -- port gains `options?`; export `isTruncatedJsonObject(raw)` (has `{`, `extractJsonObject` returns null) and `RICH_PROFILE_TRUNCATION_RETRY_MAX_NEW_TOKENS = 1024` with derivation; run `validateAndRetry` over `{ messages, options? }` where the retry request carries the raised budget only when the first raw is truncated; `parseProfileJson` throws a distinct "incomplete JSON object (cut off before its closing brace)" message so the correction turn and `detail` name the cause; add `{ first_attempt_truncated: boolean }` to the existing recovered-after-retry info log (an observed fact true in every `ai.mode` — not "raised budget used", which Ollama/cloud silently ignore) -- the fix.
- [x] `tests/unit/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.test.ts` -- cover every I/O-matrix row with a truncated-first-attempt fixture (budget per call asserted via `chat.mock.calls[i][1]`) + `isTruncatedJsonObject` cases (complete, no brace, unbalanced, unterminated string, braces inside strings, fenced complete, fenced unterminated, empty); clear the mocked `logger.info` in a `beforeEach` so every log assertion sees only its own test's call; pin budgets behaviourally through the calls, never with constant-only assertions like `expect(CONST).toBe(n)` -- I/O matrix.
- [x] `src/services/ai/process/__tests__/AIProcessManager.test.ts` -- with a small injected `generateTimeoutMs` (e.g. 20ms): a generate carrying `max_new_tokens: 1024` is still pending after the base timeout and rejects with the timeout error only after 2×; no budget / `max_new_tokens: 512` rejects at the base exactly as before -- timeout scaling pinned.
- [x] `tests/unit/eval/localModelProvider.chatPort.test.ts` (new; reuse `localModelProvider.hermeticity.test.ts` mocks) -- drive `callApi` with `capability: 'rich_profile'` while the mocked `generateChat` resolves a truncated reply then a complete one; assert call 0 carries `max_new_tokens: LOCAL_CHAT_MAX_NEW_TOKENS` and call 1 `RICH_PROFILE_TRUNCATION_RETRY_MAX_NEW_TOKENS` -- the eval port cannot silently drift back to a fixed 512.
- [x] `tests/unit/services/ai/TransformersProvider.chat.test.ts`, `tests/unit/services/ai/AIProviderManager.modeEnforcement.test.ts`, `tests/unit/services/kg/intelligence/linkedin/LinkedInProfileEnricher.test.ts` -- per-hop forwarding: provider default 512 vs explicit 1024 reaches the pipeline; manager passes options to the active provider; enricher default adapter forwards options -- each hop pinned.
- [x] `tests/unit/services/kg/intelligence/linkedin/enrichLinkedInProfile.localMode.test.ts` -- outermost surface: truncated-then-valid pipeline replies through the real facade chain -- AC1.
- [x] `eval/prompts/providers/localModelProvider.ts` -- eval chat port honours `options`, default from the shared constant -- eval mirrors shipped path.
- [x] `eval/prompts/fixtures/rich-profile/profiles.json`, `eval/prompts/README.md` -- add `rp-long-career-output-budget` (7 roles, 3 schools, 10 skills; expected JSON ≈813 Gemma tokens pretty-printed) and update the fixture count/description — set the README totals to the real count (62 test cases in the 2026-10-14 run, incl. 10 injection cases), do not just increment the stale `~57` -- makes the truncation path measurable in the nightly.

**Acceptance Criteria:**
- Given local mode and a Gemma pipeline whose first reply is a JSON object cut off mid-way and whose second reply is complete, when `IntelligenceServiceFacade.enrichLinkedInProfile` runs, then it returns `success: true` with the profile, the pipeline is called exactly twice, the first call uses `max_new_tokens: 512` and the second `max_new_tokens: 1024`.
- Given local mode and a first reply that fails only schema validation, when `enrichLinkedInProfile` runs, then the retry pipeline call still uses `max_new_tokens: 512`.
- Given any existing `chat(messages)` caller with no options, when it calls the manager or the Transformers provider, then generation uses 512 exactly as before.
- Given production isolated inference (`AIProcessManager`) with base generate timeout T, when a generate request carries `max_new_tokens: 1024`, then the RPC waits up to 2T before rejecting; when it carries no budget or ≤ 512, then it rejects at T exactly as before.
- Given the cached Gemma model, when the shipped extractor runs `rp-long-career-output-budget` through an instrumented chat port (the eval chat-port shape), then a truncated first attempt is followed by a retry call carrying `max_new_tokens: 1024` (before this change: a second 512 call); and when `npm run eval:prompts` runs, then it completes with the new fixture scored under `rich_profile_f1`. The per-fixture outcome, `rich_profile_f1`, and the 9-fixture subset vs the 2026-10-06 run (0.1236) are recorded in the Auto Run Result — reported honestly, never gated on exact model text (1B q4 is non-deterministic).

## Spec Change Log

### 2026-10-14 — Loopback 1 (bad_spec: isolated-process generate timeout)

- **Triggering finding:** Blind Hunter #1 (+ Intent Alignment #1) — production local generation runs in the AI utility process under a fixed 60s generate timeout (`AIProcessManager.ts:113-119`, `protocol.ts:43`) that the spec's Code Map never mentioned; a retry using the raised 1024 budget (~50–70s at measured ~14–25 tok/s) can time out → `llm_call_failed` plus an abandoned generation blocking the child's serial queue.
- **Amended:** Code Map (isolated-generate hop, `AIProcessManager` timeout, stale `AIProviderManager` doc bullet, eval-port test template); Tasks (timeout scaling in `protocol.ts`/`AIProcessManager.ts` + its test; eval chat-port forwarding test; log meta key `first_attempt_truncated`; logger `beforeEach` clear; no constant-only assertions; README real totals; doc-bullet fix); new AC for the timeout; Design Notes ("Why scale the isolated-process timeout"); Verification (adds `src/services/ai/process`; eval re-run only if behaviour differs from attempt 1). The review's patch-level findings are folded in here because the loopback re-derives the code.
- **Known-bad state avoided:** the DW-10 fix working in-process (unit tests, eval) yet failing in the shipped app exactly on the long profiles it targets.
- **KEEP (attempt 1 worked — reproduce it; reference diff at `.scratch/dw10/attempt-1.patch`, git-ignored):**
  - `ChatOptions { max_new_tokens?: number }` + `LOCAL_CHAT_MAX_NEW_TOKENS = 512` in `src/services/ai/types.ts`, with `AIProvider.chat?(messages, options?)`.
  - `AIProviderManager.chat(messages, options?)` forwards to `provider.chat!(messages, options)`; the cloud `chatViaRegistry` branch drops it, documented.
  - `TransformersProvider.chat`: `max_new_tokens: options?.max_new_tokens ?? LOCAL_CHAT_MAX_NEW_TOKENS`.
  - Enricher default adapter and `IntelligenceServiceFacade` adapter forward `(messages, options)`.
  - Extractor: `ProfileChatRequest { messages; options? }` as the `validateAndRetry` prompt type; `generate: (req) => this.chatPort.chat(req.messages, req.options)`; `buildRetryPrompt` closure sets the raised budget only when `isTruncatedJsonObject(firstAttemptRaw)`; `isTruncatedJsonObject = raw.includes('{') && extractJsonObject(raw) === null`; `parseProfileJson` message `incomplete JSON object (cut off before its closing brace)`; `RICH_PROFILE_TRUNCATION_RETRY_MAX_NEW_TOKENS = 1024` with its derivation docstring.
  - Eval chat port `(messages, options?)` defaulting to `LOCAL_CHAT_MAX_NEW_TOKENS`; the `rp-long-career-output-budget` fixture exactly as in attempt 1.
  - Tests: the `it.each` I/O-matrix suites, `isTruncatedJsonObject` table, per-hop forwarding tests, and the two facade-surface tests in `enrichLinkedInProfile.localMode.test.ts`.
- **Attempt-1 eval evidence (same extractor/port/fixture behaviour as KEEP):** `npm run eval:prompts` 2026-10-14 — `rich_profile_f1` 0.1716 over 10; `rp-long-career-output-budget` success, F1 0.615 (6/7 roles); original 9 fixtures 0.1224 vs 0.1236 on 2026-10-06 (flat); all other metrics identical. Instrumented probe at baseline: 512 → 513 tokens truncated, retry 512 → truncated, `no_json_in_response`; with attempt 1: 512 → truncated, retry 1024 → 623 tokens complete, success (2/2 reps).

## Review Triage Log

### 2026-10-14 — Review pass
- verdicts: 26 findings — high 0, medium 4, low 14, false 8, maybe-false 0
- findings:
  - `[medium]` `[bad_spec]` Blind#1 1024-token retry can exceed the isolated AI process's fixed 60s generate timeout — verified `TransformersPipelineManager.ts:151-154` → `AIProcessManager.generate` uses `generateTimeoutMs` (60s); probe measured 30–43s for a 623-token retry, so a full 1024 retry (~50–70s) times out → `llm_call_failed` + abandoned queued generation. Amendment: timeout scales with `max_new_tokens` (Tasks/AC/Design Notes).
  - `[false]` `[reject]` Blind#2 1024 sizing undercounts real output (908 full-key) — the docstring's 813/830 basis is accurate as stated, and the real model's complete retry on that fixture was 623 tokens (probe, 2 reps), below the stated basis.
  - `[low]` `[reject]` Blind#3 truncation retry should ask for compact JSON — an alternative prompt design, not a defect: profiles beyond ~1024 tokens still fail typed exactly as before; the fix adds a prompt branch with eval-quality risk; uncommon in everyday use.
  - `[low]` `[defer]` Blind#4 eval cannot catch a DW-10 regression (±0.10 macro tolerance, no per-fixture retry/budget metadata) — real, but the macro-average ratchet granularity is pre-existing 51.7 design; the eval-port drift part is handled by the V1 group (moot this pass; processed when no bad_spec is pending).
  - `[low]` `[patch]` Blind#5 production failure path invisible / `raised_retry_budget: true` logged on providers that ignore it — the part caused by this change (misleading key) is folded into the amendment as `first_attempt_truncated`; extractor failure paths never logging and the IPC handler dropping `detail` are pre-existing (unchanged by this story).
  - `[low]` `[reject]` Blind#6 `isTruncatedJsonObject` mislabels finished replies (`{key}` in prose + fenced `[]`; closed fence around an unbalanced object) — real but rare; a false positive only buys a larger retry budget and a still-apt "missing closing brace" correction; proposed guards (closed-fence / trailing `}` checks) add branches and would misclassify genuine truncations that stop right after an inner object's `}`.
  - `[low]` `[patch]` Blind#7 stale `mode='local' … unimplemented until #565` bullet in the `AIProviderManager.chat` doc block the diff edits — contradicts the added paragraph; folded into the amendment (direct correction).
  - `[false]` `[reject]` Blind#8 retry replaces instead of merging caller options — `ChatOptions` has only `max_new_tokens` and the first request never carries options, so no field can be lost.
  - `[false]` `[reject]` Blind#9 `max_new_tokens` not validated (0/NaN/negative) — the only non-undefined value any caller passes is the constant 1024; no reachable path supplies invalid values (upper-bound/timeout concern is Blind#1).
  - `[low]` `[patch]` Blind#10 mocked `logger.info` never cleared, so later `toHaveBeenLastCalledWith` rows can pass on an earlier call — verified no `clearMocks` in `vitest.config.ts`; folded into the amendment (`beforeEach` clear).
  - `[low]` `[patch]` Blind#11 constant-only assertions (`LOCAL_CHAT_MAX_NEW_TOKENS === 512`, raised budget `=== 1024`) guard no behaviour — folded into the amendment (pin budgets via calls only).
  - `[medium]` `[patch]` Blind#12 eval chat port's option forwarding untested — grouped with V1; folded into the amendment (new `localModelProvider.chatPort.test.ts`).
  - `[low]` `[reject]` Edge#1 stray unescaped quote in a full-length reply reads as truncated — same root cause as Blind#6; content error gets a larger budget only; the trailing-`}` guard would break genuine truncations ending on an inner `}`.
  - `[low]` `[reject]` Edge#2 ``` inside a string value cuts the fence body short → false "truncated" — same root cause as Blind#6; rare, harmless beyond retry budget.
  - `[low]` `[reject]` Edge#3 leading prose with a balanced `{…}` before a truncated object → not detected, retried at 512 — pre-existing first-object extraction behaviour; rare; fix adds branches; outcome equals pre-change behaviour.
  - `[false]` `[reject]` Edge#4 non-string chat reply makes `raw.includes` throw — `ProfileChatPort.chat` is `Promise<string>` and every implementation returns a string or throws (TransformersProvider throws on empty data); even so the result is a typed `llm_call_failed`.
  - `[false]` `[reject]` Edge#5 0/NaN/negative/Infinity `max_new_tokens` — unreachable; only the constant 1024 is ever passed.
  - `[false]` `[reject]` Edge#6 Gemma may emit compact JSON (487 tokens) so the long fixture never truncates — refuted by the real model: first attempts truncated at 513 tokens in 3/3 probe runs.
  - `[low]` `[patch]` Edge#7 `raised_retry_budget` telemetry overstates on Ollama/cloud — grouped with Blind#5; folded into the amendment (`first_attempt_truncated`).
  - `[medium]` `[patch]` V1 eval chat port's per-call budget forwarding is pinned by no test (pre-verified gap) — grouped with Blind#12; folded into the amendment.
  - `[medium]` `[bad_spec]` Intent#1 real model and the production chain are never exercised together — grouped with Blind#1: the unexercised production hop (isolated AI process) is exactly where the timeout defect lives; amendment adds the timeout scaling + its test.
  - `[low]` `[defer]` Intent#2 eval cannot tell a recovered truncation from a first attempt that fit — grouped with Blind#4 (pre-existing eval-output granularity; moot this pass).
  - `[false]` `[reject]` Intent#3 no before-run / Auto Run Result recorded — a baseline probe exists (512/512 truncated → `no_json_in_response`) and is now in the Spec Change Log; the Auto Run Result is written at finalize.
  - `[false]` `[reject]` Intent#4 unrequested prompt-text change ("incomplete JSON object") with unmeasured effect — the spec's Tasks call for it; it only alters truncated-reply retries, and the eval shows the 9 original fixtures flat (0.1224 vs 0.1236).
  - `[low]` `[reject]` Intent#5 detection edge cases (stray `{` in prose; closed fence then later `{`) — same root cause and reasoning as Blind#6.
  - `[low]` `[patch]` Intent#6 README fixture total bumped to a stale `~58` (actual 62) — folded into the amendment (set real totals).

### 2026-10-14 — Review pass
- verdicts: 28 findings — high 0, medium 5, low 10, false 13, maybe-false 0
- findings:
  - `[medium]` `[defer]` Blind#1 nightly prompt-eval job cannot finish (`timeout-minutes: 30`, header still "~3 min over ~57"), so the new fixture never runs in CI — verified `.github/workflows/nightly-prompt-eval.yml:4,26`; `gh run list` shows every recent run cancelled (10-07, 10-08) or failed (10-09…10-14) BEFORE this change; the extra retry adds ~1 generation. Pre-existing → deferred.
  - `[medium]` `[defer]` Blind#2 requests queued in the AI child behind the longer 1024 retry hit their unscaled 30s/60s timers — real: `send()` starts the timer before `postMessage` and the child runs one serial queue, so queue wait counts; but a 512-token generation (~20–40s measured) already exceeds the 30s embed timeout, and a timed-out generation kept occupying the queue before this change. Pre-existing timer design, lengthened only on the truncated path; fix needs a dequeue-ack protocol → deferred.
  - `[false]` `[reject]` Blind#3 scaled timeout has no upper bound / `payload.options` may be undefined — the largest budget any caller sends is 1024 (→ 2×); `GeneratePayload.options` is required and its only producer (`callIsolatedGenerate`) always passes the options object.
  - `[low]` `[defer]` Blind#4 eval README overstates what the eval shows (bootstrap metric, ±0.10 macro tolerance, in-process eval never touches the AI-process timeout) — carried: same claim as pass-1 Blind#4, code reads the same; recorded in `deferred` once (pass-1 defer was moot).
  - `[low]` `[patch]` Blind#5 nothing logged when the raised-budget path fails; IPC handler drops `detail` — carried: same claim as pass-1 Blind#5 (failure-path logging recorded there as pre-existing); no further patch. The pre-existing observability gap is recorded in `deferred`.
  - `[low]` `[patch]` Blind#6 sibling doc comments (`types.ts:131` `canChat?`, `AIProviderManager.ts:329` `supportsChatInterface()`, `:358` `canChat()`) still say "until #565", contradicting the corrected `chat()` bullet — patched: implementer rewrote all three to shipped behaviour (doc-only).
  - `[false]` `[reject]` Blind#7 `ChatOptions` honoured only by convention; real `OllamaProvider` untested; cloud test brittle — `OllamaProvider.chat(messages)` (`OllamaProvider.ts:149`) takes no second parameter, so nothing reaches Ollama today; the "ignore" contract is documented on `ChatOptions`; the cloud assertion encodes the documented contract.
  - `[false]` `[reject]` Blind#8 worst-case user wait (~70–95s, 180s at timeouts) never budgeted — the added wait occurs only on the truncated path, which previously ended in failure after ~40–46s; success after a longer wait is strictly better, and the cost is documented in Design Notes.
  - `[false]` `[reject]` Blind#9 truncation retry pays for an unneeded correction turn / should pick budget upfront — real-model probe: the retry with the correction turn produced complete JSON in 3/3 runs (no fragment continuation); added prefill is small. Upfront sizing is an enhancement, not a defect.
  - `[low]` `[patch]` Blind#10 docstring "truncated at 513 tokens under the 512 default" reads as an off-by-one (513 was a re-tokenized count incl. BOS) — patched: reworded to "hit the 512-token cap and was cut off mid-object".
  - `[low]` `[reject]` Edge#1 closed fence around an unbalanced object classified truncated — carried: same claim as pass-1 Blind#6.
  - `[low]` `[reject]` Edge#2 prose with a stray unmatched `{` classified truncated — carried: same claim as pass-1 Intent#5.
  - `[false]` `[reject]` Edge#3 non-string chat reply makes `raw.includes` throw — carried: same claim as pass-1 Edge#4.
  - `[false]` `[reject]` Edge#4 `max_new_tokens` > ~18.3M overflows the timer to 1ms — unreachable: the largest budget any caller sends is 1024.
  - `[medium]` `[defer]` Edge#5 queued embed/generate requests time out behind a 1024 retry — grouped with Blind#2 (same root cause: RPC timers include child queue wait); deferred.
  - `[false]` `[reject]` Edge#6 `TransformersProvider` accepts 0/NaN/negative `max_new_tokens` — carried: same claim as pass-1 Edge#5.
  - `[false]` `[reject]` Edge#7 eval chat port accepts 0/NaN/negative budgets — unreachable: the extractor only ever passes `undefined` or the constant 1024.
  - `[low]` `[reject]` Edge#8 scaling applies to every generate above 512, so 768-token entity extraction waits 90s before hang detection — real and intended (Design Notes side effect); hangs are rare and the opt-in-hint alternative adds a parameter across the stack.
  - `[low]` `[reject]` Edge#9 `{` checked on the whole raw while extraction scans only the first fence body (`` ```note``` `` then a complete object → "truncated") — carried: same claim as pass-1 Blind#6 case (i).
  - `[medium]` `[patch]` V1 generate-timeout floor untested at production budgets below 512 (pre-verified gap; dropping the `<= 512` floor passed every row) — patched: implementer added `{ max_new_tokens: 120 }` and `{ max_new_tokens: 200 }` rows expecting the base; both fail with the floor removed (verified by the implementer), pass with it.
  - `[medium]` `[defer]` V-other `eval:ratchet` FAILs `linkedin_text_field_accuracy` 0.3333 vs baseline 0.4583 ± 0.10 — pre-existing: the 2026-10-06 run at the same base SHA already scored 0.3333; all four zero-scoring fixtures fail on `schema_validation_failed`, a path DW-10 leaves unchanged. Deferred.
  - `[low]` `[defer]` Intent#1 eval implements "make measurable" (E2) not "show the mechanism fired" (E3) — carried: same claim as pass-1 Intent#2 (grouped with Blind#4).
  - `[false]` `[reject]` Intent#2 the recorded eval run predates the final source edits — the auditor itself diffed the eval-relevant files: only the log-key rename differs; a reviewer-side probe on the final code reconfirmed 512 → truncated, 1024 → complete, success.
  - `[false]` `[reject]` Intent#3 production hops (manager → provider → pipeline manager → isolated process) only mock-tested; no test follows options into the isolated payload — not carried (pass-1 Intent#1's timeout defect is fixed). The isolated payload forwarding is pre-existing verbatim (`TransformersPipelineManager.ts:147-155`), the timeout policy is unit-pinned on that payload shape, and no defect exists at the seam.
  - `[false]` `[reject]` Intent#4 shared `AIProvider.chat` contract widened; Ollama only mock-tested — same refutation as Blind#7.
  - `[false]` `[reject]` Intent#5 unrequested prompt-text change — carried: same claim as pass-1 Intent#4.
  - `[low]` `[reject]` Intent#6 detection wording vs "unbalanced/unterminated" (stray `{`; balanced object followed by a truncated one) — carried: same claims as pass-1 Intent#5 / Edge#3.
  - `[false]` `[reject]` Intent#7 deliverables are not confined to `implementation_artifacts` — correct and intended: this is an ordinary code change, so no `Artifact only` receipt is asserted; the ledger is untouched as instructed.

## Design Notes

**Why carry the budget in the prompt type:** `validateAndRetry` is generic over `TPrompt` and its `buildRetryPrompt(original, errorSummary, firstAttemptRaw)` already sees the first raw — so the extractor can make the retry *request* (`{ messages, options }`) self-describing with no helper change:

```ts
buildRetryPrompt: (req, err, raw) => ({
  messages: buildCorrectionMessages(req.messages, err, raw),
  options: isTruncatedJsonObject(raw)
    ? { max_new_tokens: RICH_PROFILE_TRUNCATION_RETRY_MAX_NEW_TOKENS }
    : req.options,
}),
generate: (req) => this.chatPort.chat(req.messages, req.options),
```

**Why 1024:** the long-career fixture (a realistic senior profile: 7 roles, 3 schools, 10 skills) serializes to 813 Gemma tokens pretty-printed / 830 fenced (Gemma emits indented JSON — the probe saw 513-token truncation on it). 1024 = 2× the default leaves ~23% headroom over that, mirroring 51.3's "largest fixture + ~25%" sizing (768 for entity extraction). Cost: only on the already-failing truncated path, ~+20s at ~25 tok/s locally. A profile beyond ~1024 tokens still fails typed — no worse than today.

**Why scale the isolated-process timeout:** production local generation runs in the AI utility process, whose fixed 60s generate timeout was never tied to the output budget. Measured decode on the real model is ~14–25 tok/s incl. prefill, so 1024 tokens can need ~50–70s — the raised retry would turn into `llm_call_failed` plus an abandoned generation hogging the child's serial queue exactly when it is most needed. Scaling linearly per 512 tokens keeps today's 60s for every ≤512 call (hang detection unchanged) and gives the 1024 retry 120s. Side effect, intended: 51.3's 768-token entity extraction gets 90s instead of 60s.

**Why truncation = unbalanced object:** transformers.js does not surface a finish reason; a reply that opens `{` but never closes it at top level (including an unterminated string) is the observable signature of budget exhaustion. Balanced-but-invalid JSON or prose is a content failure — more budget would not help, so those keep 512.

## Verification

**Commands:**
- `npx vitest run tests/unit/services/kg/intelligence/linkedin tests/unit/services/ai tests/unit/security/prompt-injection.security.test.ts tests/unit/eval tests/unit/services/kg/transformers/helpers src/services/ai/process` -- expected: all pass.
- `npm run typecheck` -- expected: exit 0.
- `npm run lint` -- expected: exit 0, 0 warnings.
- `npm run check:circular` -- expected: no new cycle.
- `npm run eval:prompts` (model cached at `models/onnx-community/`, ~19 min) -- already run against attempt 1 (results in the Spec Change Log). Re-run it ONLY if the re-derived extractor prompt/retry/detection logic, the eval chat port, or the long fixture differ behaviourally from `.scratch/dw10/attempt-1.patch`; otherwise the reviewer re-confirms the long fixture against the final code with the instrumented probe `.scratch/dw10/probe.ts`.

## Auto Run Result

Status: done

**Summary:** Resolved DW-10. The local rich-profile validate-and-retry now detects a first reply cut off by the 512-token chat budget (it opens a JSON object but never closes it) and, only in that case, retries once with `max_new_tokens: 1024`. The budget travels as an optional `ChatOptions` argument through every `chat()` hop: extractor port → enricher → `IntelligenceServiceFacade` → `AIProviderManager` → `TransformersProvider`. Ollama ignores it and the cloud branch drops it. The production AI utility process now scales its generate RPC timeout with the requested budget (1024 → 120s), so the raised retry is not turned into a timeout. A long-career fixture makes the path measurable in the 51.7 eval.

**Files changed:**

- `src/services/ai/types.ts` — `ChatOptions`, `LOCAL_CHAT_MAX_NEW_TOKENS = 512`, `chat?(messages, options?)`; stale `canChat?` doc corrected.
- `src/services/ai/TransformersProvider.ts` — honours `options.max_new_tokens`, default 512.
- `src/services/ai/AIProviderManager.ts` — forwards options (cloud drops them, documented); stale `#565` doc bullets corrected.
- `src/services/ai/process/protocol.ts` — `AI_PROCESS_GENERATE_TIMEOUT_BUDGET_TOKENS = 512`.
- `src/services/ai/process/AIProcessManager.ts` — generate timeout scales linearly above 512 tokens, never below the 60s base.
- `src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.ts` — `isTruncatedJsonObject`, `RICH_PROFILE_TRUNCATION_RETRY_MAX_NEW_TOKENS = 1024` (with its derivation), self-describing retry request, distinct "incomplete JSON object" parse error, `first_attempt_truncated` on the recovery log.
- `src/services/kg/intelligence/linkedin/LinkedInProfileEnricher.ts`, `src/services/kg/IntelligenceServiceFacade.ts` — adapters forward options.
- `eval/prompts/providers/localModelProvider.ts` — eval chat port mirrors the provider (shared default plus per-call budget).
- `eval/prompts/fixtures/rich-profile/profiles.json` — new `rp-long-career-output-budget` (7 roles / 3 schools / 10 skills, ≈813 Gemma tokens pretty-printed).
- `eval/prompts/README.md` — real fixture totals (62; 10 rich-profile, 10 injection), ~19 min runtime, and a DW-10 fixture note.
- Tests: `tests/unit/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.test.ts`, `…/LinkedInProfileEnricher.test.ts`, `…/enrichLinkedInProfile.localMode.test.ts`, `tests/unit/services/ai/TransformersProvider.chat.test.ts`, `tests/unit/services/ai/AIProviderManager.modeEnforcement.test.ts`, `src/services/ai/process/__tests__/AIProcessManager.test.ts`, new `tests/unit/eval/localModelProvider.chatPort.test.ts`.

**Review findings breakdown:**

- **Pass 1** (26 findings: medium 4, low 14, false 8). One `bad_spec` caused a loopback: the isolated-process 60s generate timeout could swallow the 1024 retry. That loop's patch-level findings were folded into the spec amendment: eval chat-port test, log key, logger mock clearing, no constant-only asserts, stale doc bullet, README totals. Rejected:
  - false: 1024 sizing undercount (real retry output was 623 tokens); options replace-vs-merge (no other field exists); invalid `max_new_tokens` (unreachable); non-string reply (typed `Promise<string>`); compact-JSON fixture never truncating (3/3 real truncations); missing before-run (probe recorded); unrequested prompt-text change (spec'd, eval flat).
  - low: compact-JSON correction (alternative design; adds prompt risk); detection false positives on closed-fence / stray `{` / ``` in strings / leading balanced prose (cost is only retry budget; the proposed guards would misclassify real truncations that end on an inner `}`).
- **Pass 2** (28 findings: medium 5, low 10, false 13).
  - Patches applied (high 0, medium 1, low 2): timeout-floor test rows for 120/200 (medium); sibling `#565` doc comments (low); "513 tokens" docstring wording (low).
  - Deferred (5, recorded in frontmatter `deferred`): nightly eval job timeout already kills every run (medium, pre-existing); AI-process timers count queue wait (medium, pre-existing); `linkedin_text_field_accuracy` ratchet FAIL (medium, pre-existing since the 2026-10-06 run); eval cannot tie the long-fixture score to the retry (low); failure-path logging gap (low, pre-existing).
  - Rejected: unbounded timeout / overflow (max caller budget is 1024); `ChatOptions` convention / Ollama (real `OllamaProvider.chat` takes no options); worst-case wait (it only occurs on a path that previously failed); unneeded correction turn (3/3 retries complete); 90s hang detection for 768-token extraction (intended, documented); stale eval run (only a log-key rename differs; re-probed); production chain mock-only (verbatim pre-existing passthrough); `Artifact only` scope (ordinary change, not asserted); plus carried rows from pass 1.

**Follow-up review recommended:** false. This pass patched 0 high and 1 medium (plus 2 low), and the loopback's risk (isolated-process timeout) is fixed and pinned by tests.

**Verification performed:**

- `npx vitest run tests/unit/services/kg/intelligence/linkedin tests/unit/services/ai tests/unit/security/prompt-injection.security.test.ts tests/unit/eval tests/unit/services/kg/transformers/helpers src/services/ai/process` → 35 files, 360 tests passed. All 7 I/O-matrix rows are covered by tests that ran and passed.
- `npm run typecheck` → exit 0. `npm run lint` → exit 0, 0 warnings. `npm run check:circular` → no cycles.
- Real-model probe (cached Gemma 3 1B q4, shipped extractor, eval-shaped chat port) on `rp-long-career-output-budget`:
  - Baseline `451c8bbc`: 512 → 513 tokens (truncated); retry at 512 → truncated; result `no_json_in_response`.
  - Final code: 512 → truncated; retry at 1024 → 623 tokens, complete; success with 6 roles. Repeated 4×. Under machine load the retry took 55s, which validates the timeout scaling.
- `npm run eval:prompts` (2026-10-14, against attempt 1; eval-relevant code is identical to final apart from a log-key rename):
  - `rich_profile_f1` 0.1716 over 10 fixtures; the long fixture succeeds with F1 0.615.
  - The original 9 fixtures score 0.1224, vs 0.1236 on 2026-10-06 (flat).
  - `extraction_f1` 0.7333, `dedup_accuracy` 0.5833, `classification_accuracy` 0.25, `linkedin_text_field_accuracy` 0.3333 and `injection_resistance` 0.7 are all identical to the 2026-10-06 run.

**Residual risks:**

- Profiles whose JSON exceeds ~1024 tokens still fail (typed `no_json_in_response`, no worse than before).
- Detection false positives (closed fence around a broken object, a stray `{` in prose) spend the raised budget on a content failure; accepted.
- The 768-token entity extraction now has a 90s generate timeout instead of 60s (intended).
- The DW-10 fixture is not measured in CI until the nightly job's 30-minute timeout is fixed (deferred).
- Environment notes:
  - Untracked `models/onnx-community` is a pre-existing local symlink to the app's model cache. The gitignore pattern has a trailing slash, so it doesn't match a symlink. It was left in place.
  - A peer process regenerated `assets/`/favicon icons (`prepare-icon`) mid-run. Those were not part of this change and were not committed.
