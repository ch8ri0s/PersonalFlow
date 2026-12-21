---
title: 'Story 91.7: Extraction never loses what I typed'
type: 'feature'
created: '2026-12-09'
status: 'done'
baseline_commit: 'd50afd00edbd01f65ab3b59dc76b231c483fb062'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-91-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-91-5-ask-about-my-contacts-in-plain-language.md'
final_revision: '78382cbd34964eacfb9e2b92299eb4b2f4b93dc9'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Extraction already generates through the port (91.1), but three prompt builders silently cut the text at 2000 characters, every extraction and sender classification still calls Ollama when the status is not `ready`, and in the chat (the only paste-and-extract entry point) a message that comes back with nothing extracted, fails, or exceeds the 2000-character IPC cap leaves the input box empty (FR-L27, NFR-CF7, NFR-CF8).

**Approach:** One shared chunker with a byte budget derived from `OLLAMA_NUM_CTX` replaces the three cuts, so long text is extracted chunk by chunk and merged. A readiness gate skips the model for extraction (→ `[]`, regex entities kept) and sender classification (→ `business_contact`/0) when the status is not `ready`. In the chat, a failed, clarify or over-cap extraction reply puts the sent text back in the input box (only when it is still empty), and when local AI is not ready the reply says so in one sentence.

## Boundaries & Constraints

**Always:**

- Budget per chunk, in UTF-8 bytes of the _sanitized_ chunk (every token covers ≥ 1 byte, as in 91.5): `bytes(chunk) ≤ OLLAMA_NUM_CTX − output reserve − template overhead − bytes(prompt without the text) − retry/hint reserve`. Every port call sends the output reserve as the output-token budget. A chunk is sanitized with `maxChars ≥ its length` (no cut). A sanitized chunk over budget is split again.
- Split at paragraph, then line, then sentence, then whitespace boundaries; hard split only inside a run with no boundary, never inside a surrogate pair. Concatenating the chunks gives back the whole text (boundary whitespace aside). No overlap.
- Merged entities are deduplicated by type + lower-cased trimmed name (first wins). In the prompt-service path a chunk failure fails the whole run (typed failure → `[]` + warn, as today); the registry and chat-enhanced paths keep their fall-through.
- Readiness = `state === 'ready'` from the one status read; a read that throws counts as not ready. Not ready → the port is not called and nothing is logged above debug. Gate absent (tests, old wiring) → behaves as today.
- Chat: the sent message stays in the transcript. On a failed, clarify or over-cap extraction reply the text goes back into the input only when the input is empty (a new draft is never overwritten). Not ready → reply `chat.localAiNotReadyKept`; over-cap (> `CHAT_QUERY_MAX_CHARS`) → `chat.extract.tooLong`, no IPC call. A preview card is a result: no restore.
- Untrusted text inside prompts is sanitized and wrapped as data; the `LLMExtractionHelpers` prompt moves from a `"""` fence to `<user_content>` with the data rule.
- i18n en + fr. Snake_case backend, camelCase renderer. Not-ready tests for both `EntityExtractionService` classes, chat extraction and sender classification.

**Never:**

- No change to `OllamaProvider`, `LocalAIStatusService`, the status IPC channel, the allowlists or the `kg:chat:extract` Zod cap (IPC snapshot stays). No renderer polling.
- No dedup change (`analyzeForDuplication`, dedup prompts: 91.8), no guide (91.9), no import gate (91.11), nothing in suggestion approval (92.7) or `searchContacts` (90.3).
- Never cut the text silently. Never clear or overwrite a draft.

## I/O & Edge-Case Matrix

| Scenario                           | Input / State                        | Expected Output / Behavior                                     | Error Handling                                        |
| ---------------------------------- | ------------------------------------ | -------------------------------------------------------------- | ----------------------------------------------------- |
| Fits                               | largest text within budget, `ready`  | one port call, `task: 'extraction'`                            | N/A                                                   |
| Over budget                        | one byte more                        | two calls; chunks rejoin to the text; entities merged, deduped | one chunk fails → typed failure (prompt-service path) |
| Multibyte                          | CJK/emoji text near the limit        | byte budget holds; no split inside a surrogate pair            | N/A                                                   |
| Extraction, not ready              | any state but `ready`                | port not called; LLM part `[]`; regex entities returned        | status read throws → same                             |
| Sender, not ready                  | `not_running`                        | `business_contact`/0, port not called, no throw, no warn       | N/A                                                   |
| Chat, nothing extracted, not ready | clarify reply, re-read `not_running` | `chat.localAiNotReadyKept`; text back in the empty input       | input holds a new draft → kept as is                  |
| Chat over cap                      | > 2000 chars                         | `chat.extract.tooLong`; text kept; no IPC call                 | N/A                                                   |
| Chat failure, ready                | extract IPC fails                    | generic error; text back in the empty input                    | N/A                                                   |
| Injection                          | text holds `</user_content>`         | escaped inside the wrapper in every chunk                      | N/A                                                   |

</frozen-after-approval>

## Code Map

- new `src/services/kg/transformers/helpers/extractionChunks.ts` -- pure `splitForExtraction(text, maxBytes, measure)` + `extractionChunkBudget({ fixedPromptBytes, outputTokens, reserveBytes })` over `OLLAMA_NUM_CTX` (`src/services/ai/ollamaConfig.ts`, read only) + `dedupeExtracted(entities)`.
- `src/services/kg/transformers/extraction/EntityExtractionService.ts` -- `extractEntitiesWithLLM`: chunk, `sanitizeForPrompt(chunk, chunk.length)` per chunk, run the existing `validateAndRetry` per chunk, merge. Cap and sanitize the retry `errorSummary` (model-derived). Reserve covers `JSON_HINT` from `ai/helpers/OllamaTextGenerationAdapter.ts`.
- `src/services/kg/intelligence/helpers/LLMExtractionHelpers.ts` -- `buildExtractionPrompt` drops `substring(0, 2000)`; `<user_content>` wrapper + sanitizer; chunk loop; `maxOutputTokens`. Dedup functions untouched.
- `src/services/kg/chat/ChatEnhancedExtraction.ts` -- drop `slice(0, MAX_MESSAGE_LENGTH)` (keep the fence neutralizer); chunk loop; `maxOutputTokens`; optional readiness param → `null` without a port call.
- `src/services/ai/helpers/OllamaPromptServices.ts` -- optional `isReady` ctor arg; gate `extractEntities` and `classifySender` (not `analyzeForDuplication`). `AIProviderManager.ts:137` passes `() => this.isLocalAIReady()`.
- `src/services/kg/chat/ChatExtractionService.ts` -- optional `readiness` dep passed to `tryEnhancedExtraction`. `src/electron/handlers/migrated/ChatHandlerRuntime.ts:61` passes `readinessFromLocalAIStatus(this.deps.aiProviderManager)` (`NLQueryService.ts:56`).
- `src/renderer/src/components/AIAssistant/hooks/useChatMessages.ts:514` (`sendMessage`, `replyToMessage`) -- `replyToMessage` reports whether to keep the text; restore with `setInputValue(cur => cur === '' ? text : cur)`. `chatLocalAiReply.ts` -- kept-text reply. `chatFlowHandlers.ts:140` (`handleExtractionFlow`) -- over-cap refusal. Clarify replies are built by `buildClarifyMessage` (`chatMessageBuilders.ts`).
- `src/renderer/src/i18n/locales/{en,fr}.json` -- `chat.localAiNotReadyKept`, `chat.extract.tooLong`; `tests/setup/i18n-setup.ts` if tests read them.
- Tests: `tests/unit/services/ai/TransformersService.extractEntitiesRetry.test.ts`, `tests/unit/services/kg/intelligence/EntityExtractionService.llm.test.ts`, `tests/unit/services/kg/chat/ChatEnhancedExtraction.test.ts`, `tests/unit/services/kg/chat/ChatExtractionService.test.ts`, `tests/unit/services/ai/AIProviderManager.port.test.ts`, `tests/unit/renderer/components/AIAssistant/AIContextualChat.localAi.test.tsx`; new `tests/unit/services/kg/transformers/extractionChunks.test.ts`.

## Tasks & Acceptance

**Execution:**

- [x] `extractionChunks.ts` + tests -- fits/over-by-one/multibyte/rejoin/no-boundary/dedupe.
- [x] Transformers `EntityExtractionService` -- chunked, uncut, retry summary capped.
- [x] `LLMExtractionHelpers.ts` -- wrapper, sanitizer, chunks, `maxOutputTokens`.
- [x] `ChatEnhancedExtraction.ts` + `ChatExtractionService.ts` + `ChatHandlerRuntime.ts` -- chunks, readiness.
- [x] `OllamaPromptServices.ts` + `AIProviderManager.ts` -- gate for extraction and sender classification.
- [x] Chat renderer (`useChatMessages`, `chatLocalAiReply`, `chatFlowHandlers`) + en/fr keys -- keep the text, not-ready and too-long lines.
- [x] Tests -- the I/O matrix; AC1 port calls with `task: 'extraction'` for both extraction services; not-ready tests per service.

**Acceptance Criteria:**

- Given `EntityExtractionService` (both) and chat extraction, when they run, then they go through the port (`task: 'extraction'`), not the Transformers pipeline.
- Given status not `ready`, when I paste text into the chat and ask for extraction, then the chat stays visible with its status notice and the text is still in the transcript and, when nothing was extracted, back in the input box.
- Given sender classification and status not `ready`, when it runs, then it returns the fallback without calling the port and without error.
- Given text longer than `num_ctx`, when extraction runs, then it is processed in chunks and never silently cut.

## Implementation Notes

- **Budget constants** (`extractionChunks.ts`): output reserve `EXTRACTION_MAX_OUTPUT_TOKENS = 768` (the Story 51.3 value, moved here; sent as `max_new_tokens` on the prompt-service path and as `maxOutputTokens` on the registry and chat paths), template overhead 512 tokens (same as 91.5). Chunk budget = `OLLAMA_NUM_CTX − 768 − 512 − bytes(prompt built with empty text) − reserve`; it throws `extraction_budget_exhausted` if it is not positive (configuration error, never a cut).
- **Reserves:** prompt-service path reserves the worst-case correction block (template with an empty summary + 600-byte summary cap) plus the adapter's `JSON_HINT` (now exported from `OllamaTextGenerationAdapter.ts`). The registry and chat paths send the schema as Ollama `format` (no retry, no hint), so their reserve is 0. With 8192 that leaves about 6 kB of sanitized text per chunk on the prompt-service path.
- **Retry error summary:** sanitized and capped at 300 chars / 600 bytes; over the byte cap it is replaced by a fixed sentence (the 91.5 `sanitizeValidationError` pattern), so a hostile parse error cannot close `<correction>` or blow the budget.
- **Splitter:** raw slices that partition the text (`chunks.join('') === text`); every candidate is re-measured with the caller's sanitizer (`sanitizeForPrompt(chunk, chunk.length)` or the chat fence neutralizer), because sanitizing is not additive. Packing gallops then binary-searches the number of boundary pieces per chunk (O(log n) exact measures per chunk: ~180 ms for 1 MB of space-separated words); the hard split binary-searches the prefix, backs off a trailing high surrogate and always takes at least one code point. Chunks that sanitize to empty are skipped. Chunks run sequentially (one local daemon). `extractionChunkBytes(types)` (transformers service) exposes the budget; tests pin "exactly the budget → one call, one byte more → two calls" and a full-budget retry within `num_ctx`.
- **Readiness:** `OllamaPromptServices` takes an optional `isReady` (AIProviderManager passes `isLocalAIReady`), gating `extractEntities` and `classifySender` with a debug log only. The intelligence `EntityExtractionService` also gates at the top of `extractLLMEntities` over `aiProvider.getLocalAIStatus()` when present, because the registry path (`ai.useRegistryForExtraction` / `ai.localModelDeleted`, the latter set in production by `aiProviderHandlers`) calls the port directly and the port never pre-gates. Chat: `tryEnhancedExtraction` takes an optional `ExtractionReadiness`; `ChatHandlerRuntime` passes `readinessFromLocalAIStatus(aiProviderManager)`. The helper and its types moved to the leaf `src/services/ai/localAIReadiness.ts` (re-exported from `NLQueryService`), so the runtime keeps its lazy `NLQueryService` import.
- **Chat renderer:** `handleExtractionFlow` marks its failure (including a thrown IPC call), clarify and over-cap replies with `keepInput`; `resolveSendReply` re-reads the status on a failure or an extraction clarify and swaps in `chat.localAiNotReadyKept` (extraction) or `chat.localAiNotReady` (other flows) when not ready; `replyToMessage` strips the flag and returns `keepText`; `sendMessage` restores with `cur === '' ? text : cur`. The flag is never persisted.
- DW-1090: a long paste routed to the query or enrichment flow is not restored (out of the frozen extraction-only scope).
- `sanitizeChatMessageForPrompt` no longer cuts at 2000 (the test that pinned the cut now pins the opposite). `buildDedupPrompt`'s `substring(0, 1000)` is untouched (91.8).

## Spec Change Log

## Review Triage Log

| #   | Layer            | Finding                                                                                     | Verdict | Route  | Evidence                                                                                                                                                            |
| --- | ---------------- | ------------------------------------------------------------------------------------------- | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | blind            | Merging chunk results drops a later duplicate's properties (an email found only in chunk 2) | medium  | patch  | `dedupeExtracted` kept the first entity whole; now fills missing `properties`/`fields` keys from later duplicates.                                                  |
| 2   | blind, edge-case | `source_text` of an entity from chunk k>1 is the start of the whole text                    | low     | patch  | Direct correction: the originating chunk is the source.                                                                                                             |
| 3   | blind, edge-case | No run-level deadline or chunk cap; long text means N sequential calls                      | medium  | defer  | Inherent to chunking (the intent forbids cutting); the first failing chunk already aborts the run in every path. A cap/deadline policy for bulk callers is DW-1091. |
| 4   | blind            | Chat chunking unreachable behind the 2000-char cap                                          | low     | reject | Spec decision (Design Notes): the cap stays; dense multibyte text near 2000 chars does chunk; an over-cap paste is refused with the text kept.                      |
| 5   | blind            | Readiness check written three times; duck-typed provider                                    | low     | reject | Each copy is four lines with the same semantics; the duck type keeps test doubles without `getLocalAIStatus` ungated, as the spec requires.                         |
| 6   | blind            | One extraction reads the status several times                                               | false   | reject | `LocalAIStatusService.getStatus` is cached for the provider TTL; repeats do not probe Ollama.                                                                       |
| 7   | blind            | A failure while ready does not say the text was restored                                    | low     | reject | The generic "please try again" line plus the text in the box is coherent; a new key adds copy for a rare path.                                                      |
| 8   | blind            | Cap boundary not tested exactly                                                             | low     | patch  | Test added at `CHAT_QUERY_MAX_CHARS` and +1.                                                                                                                        |
| 9   | blind            | Byte budget is conservative and there is no overlap                                         | low     | reject | Same exact upper bound as 91.5; overlap rejected in Design Notes; finding 1's merge covers split fields.                                                            |
| 10  | blind            | `keepInput` has three values, one read                                                      | low     | reject | Cosmetic; values document the reason in tests.                                                                                                                      |
| 11  | blind            | Tracker `in-progress` vs spec `in-review`                                                   | false   | reject | Mid-build snapshot; both flip to `done` in the PR.                                                                                                                  |
| 12  | blind            | New `catch` around `chatClient.extract` swallows the error; no absent-gate wiring test      | low     | patch  | Debug log added; the absent-gate path is covered by the service tests (no readiness → port called).                                                                 |
| 13  | edge-case        | Extraction rerouted to the query flow whose reply fails leaves the input empty              | low     | patch  | A rerouted failed query reply now carries `keepInput: 'error'`.                                                                                                     |
| 14  | edge-case        | A builder that throws after the IPC call loses `keepInput`                                  | low     | reject | The builders are pure mappers over a validated payload; no throwing path shown.                                                                                     |
| 15  | edge-case        | Session switch while a reply is pending restores text into the new session                  | low     | reject | Needs a send and a session switch inside one reply; the restore only fills an empty box, so nothing is overwritten.                                                 |
| 16  | edge-case        | Last registry chunk failing reruns every chunk on the prompt-service path                   | low     | reject | Pre-existing fall-through semantics; the readiness gate makes a mid-run failure rare.                                                                               |
| 17  | edge-case        | `fittingPrefixLength` can emit one unmeasured code point over budget                        | false   | reject | Only when one sanitized code point (≤ 8 bytes) exceeds a ~6 kB budget; `extractionChunkBudget` throws long before.                                                  |
| 18  | edge-case        | Chat runtime caches the extraction service by registry only                                 | low     | reject | Same caching pattern 91.5 shipped for NL query; `aiProviderManager` is wired with the services object before handlers run.                                          |
| 19  | edge-case        | Over-cap paste while not ready does not mention local AI                                    | low     | reject | The status notice above the input states it; the reply covers the over-cap refusal.                                                                                 |
| 20  | verification-gap | No test for extraction failure while `not_running`; 91.4 tests match a shared prefix        | medium  | patch  | Tests added for resolved and rejected failures; 91.4 assertions tightened to the exact line.                                                                        |

## Design Notes

- **Decisions made without a human (end-to-end build):** no chunk overlap (overlap duplicates text and entities; boundaries prefer paragraphs, so a name and its email rarely split); fail-whole on a chunk failure in the prompt-service path (51.3 forbids partial results posing as complete); the chat cap stays 2000 (raising it moves the IPC snapshot and 2000 chars already fit one chunk for Latin text); a preview card is not restored (resending would duplicate the contact).

## Verification

**Commands:**

- `npm run typecheck` -- no errors
- `npm run lint` -- no errors
- `npx vitest run tests/unit/services/ai tests/unit/services/kg/chat tests/unit/services/kg/intelligence tests/unit/services/kg/transformers tests/unit/renderer/components/AIAssistant src/renderer/src/components/AIAssistant` -- green
