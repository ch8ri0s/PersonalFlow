---
title: 'Story 91.5: Ask about my contacts in plain language'
type: 'feature'
created: '2026-12-09'
status: 'done'
baseline_commit: 'bd7a4b5a97f68c9e6db7b31b09d4938b0e42d7a8'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-91-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-91-4-in-app-chat-runs-on-local-ai.md'
final_revision: 'ca865d3997be41f1f358219ad5425c263cd260e2'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `NLQueryService` already plans questions through the port (91.1), but a phone lookup ("who has +41 (79) 123-45-67") goes to the model, whose plan regex rejects `+ ( ) /` and whose FTS never matched phones, so it does not return what deterministic search returns. With local AI not ready the palette says "Check Settings > AI Providers" or "couldn't understand", and a too-long question gets the generic parse/validation error (FR-L19, FR-L15, NFR-CF8).

**Approach:** A deterministic pre-route in `NLQueryService` answers phone and email lookups with Story 90.4's `searchContacts`, before and without the model. Plan-path `fts` also goes through `searchContacts`. Then a status gate: not `ready` → `NL_QUERY_NO_PROVIDER` without calling the port. A token budget derived from `OLLAMA_NUM_CTX` refuses an over-long question with `NL_QUERY_TOO_LONG`. The palette shows the local AI status sentence plus a setup link on `noProvider`, and both entry points show a clear "too long" sentence.

## Boundaries & Constraints

**Always:**

- Order in `query()`: budget refusal → lookup pre-route → status gate → plan through the port. A lookup answers in every local AI state.
- Lookup = the question holds an email address, or a phone run (`parseContactQuery`) with ≥ 6 digits that is not date-shaped (`2024-01-15`, `15.01.2024`). The lookup term is the email or `phone.raw`. Results = `searchService.searchContacts(term, { entity_types: ['Contact'], limit: 50 })`, the same matcher and limit as `kg:search:contacts`.
- Budget: every token covers ≥ 1 UTF-8 byte, so a request fits when `bytes(system) + bytes(worst-case prompt) + output reserve + template overhead ≤ OLLAMA_NUM_CTX`. The worst-case prompt is the retry prompt with its capped validation error. The port request sends the same output reserve as `maxOutputTokens`. Over budget → refused, never cut. An over-cap IPC input is refused client-side with the same "too long" copy (palette 500, chat 2000 chars, from one shared module).
- Prompt safety: the question sits inside `<user_question>` and goes through `sanitizeForPrompt` with `maxChars` ≥ its length (no truncation). The system prompt says the wrapped content is data. `validationError` in the retry prompt is sanitized and capped (model-derived text, not user text).
- Status gate: `ready` from `aiProviderManager.getLocalAIStatus()`. A read that throws counts as not ready. Gate absent (tests, old wiring) → the port is called as today.
- Palette `noProvider`: the `localAiStatus` sentence for the current state (`useLocalAIStatus` + `LocalAIStatusNotice`), with the link via `navigateClassic('/settings', aiProvidersRouterState())`, closing the palette. While the status is unknown or reads `ready`, it shows the updated `intelligence.nlQuery.noProvider` copy, which no longer names "Settings > AI Providers". No error styling, no toast.
- i18n en + fr for every new string. Snake_case backend, camelCase renderer.

**Never:**

- No change to the port, `OllamaProvider`, `LocalAIStatusService`, the status IPC channel or the allowlists (91.1/91.2). No renderer polling.
- No model evaluation or threshold (91.6), no setup guide (91.9), no palette re-layout: section order is Epic 90's (DW).
- Never send a phone or email lookup to the model. Never truncate the question.

## I/O & Edge-Case Matrix

| Scenario               | Input / State                                 | Expected Output / Behavior                                                       | Error Handling                    |
| ---------------------- | --------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------------- |
| Plain question, ready  | "who works at Acme?", `ready`                 | plan via `port.generateObject({task:'query'})` → executor; `answered_by: 'plan'` | N/A                               |
| Phone lookup           | "who has 079 123 45 67", any state            | same ids as `searchContacts('079 123 45 67', Contact, 50)`; port not called      | N/A                               |
| Email lookup           | "whose email is anna@example.com?"            | same ids as `searchContacts('anna@example.com', …)`; port not called             | N/A                               |
| Year / date not lookup | "who did I meet in 2024?", "since 2024-01-15" | plan path (gate applies)                                                         | N/A                               |
| Not ready              | non-lookup question, `not_running`            | `NL_QUERY_NO_PROVIDER`, port not called; palette shows status sentence + link    | status read throws → same         |
| Too long (service)     | question whose prompt exceeds the budget      | `NL_QUERY_TOO_LONG`, port not called                                             | palette/chat: "too long" sentence |
| Over IPC cap           | palette > 500 / chat > 2000 chars             | "too long" sentence, no IPC call                                                 | N/A                               |
| Injection              | question holds `</user_question>` + text      | escaped inside the wrapper                                                       | N/A                               |

</frozen-after-approval>

## Code Map

- `src/services/kg/intelligence/NLQueryService.ts` -- `query()` and `generateQueryPlan()`; add the pre-route, the gate (optional 3rd ctor arg `readiness?: { isGenerationReady(): Promise<boolean> }`) and the budget. Pass `maxOutputTokens` to both `generateObject` calls.
- new `src/services/kg/intelligence/nl-query-lookup.ts` -- pure `findLookupTerm(question): string | null` over `contacts/phoneQuery.ts` `parseContactQuery` plus a bounded email token test.
- `src/services/kg/intelligence/nl-query-prompts.ts` -- wrap and sanitize the question (`transformers/helpers/promptSafety.ts`, default cap `SANITIZE_MAX_CHARS` = 2000, so pass `maxChars`); add the data rule; sanitize and cap `validationError`; export the budget helper (`questionFitsContext`) next to the prompts it measures.
- `src/services/kg/intelligence/nl-query-types.ts` -- add `NL_QUERY_ERRORS.TOO_LONG = 'NL_QUERY_TOO_LONG'`. `NLQueryResult` gains `answered_by: 'lookup' | 'plan'`, and `query_plan` becomes `KGQueryPlan | null` (null for lookups). No renderer reads `queryPlan` (only `types/window.d.ts:166` declares it).
- `src/services/kg/intelligence/NLQueryExecutor.ts` -- `executeLookup(term)` and `executeFTS` both via `searchService.searchContacts` (on `SearchService`, `SearchServiceFacade.ts:320`). Graph seeds keep `fullTextSearch`.
- `src/services/ai/ollamaConfig.ts` -- read `OLLAMA_NUM_CTX` only; do not edit.
- `src/electron/handlers/migrated/intelligenceHandlers.ts:352-418` and `ChatHandlerRuntime.ts:160-203` -- both build `NLQueryService`; pass a readiness adapter over `services.aiProviderManager.getLocalAIStatus()`. Add `aiProviderManager` (narrow reader type) to `intelligence-services.types.ts` and `ChatHandlerDeps`; both get the full `Services` (`registerHandlers.ts:188,352`).
- new `src/shared/nlQueryLimits.ts` -- `NL_QUERY_MAX_CHARS = 500`, `CHAT_QUERY_MAX_CHARS = 2000`; `validation/intelligenceSchemas.ts:229` and `validation/chatSchemas.ts:144` use them (same values, so the IPC snapshot does not move).
- `src/renderer/src/components/CommandPalette/useCommandPaletteLogic.ts:272-335` -- over-cap → `tooLong`; `NL_QUERY_TOO_LONG` → `tooLong`. `CommandPaletteItems.tsx:244-300` (`NLQuerySection`) -- `noProvider` renders a small component using `useLocalAIStatus` and `LocalAIStatusNotice` (`components/ai/LocalAIStatusNotice.tsx`). It needs an `onOpenSetup` that closes the palette and calls `useUIStore.navigateClassic` (`useNavigate` is banned here: `tests/unit/architecture/use-navigate-graph-guard.test.ts`).
- `src/renderer/src/components/AIAssistant/hooks/chatFlowHandlers.ts:34-80` (`handleQueryFlow`) -- over-cap and `NL_QUERY_TOO_LONG` → `chat.query.tooLong` (plain assistant line, not `buildErrorMessage`). The chat reads `error_code` in snake_case; the palette reads `errorCode`.
- `src/renderer/src/types/window.d.ts:156-168` -- `queryPlan` nullable, `answeredBy`.
- `src/renderer/src/i18n/locales/{en,fr}.json` -- `intelligence.nlQuery.noProvider` (reworded), `intelligence.nlQuery.tooLong`, `chat.query.tooLong`.
- Tests: `tests/unit/services/kg/intelligence/NLQueryService.test.ts`, `NLQueryExecutor.test.ts`, `tests/unit/handlers/intelligenceNLQueryHandler.test.ts`, `src/renderer/src/components/CommandPalette/__tests__/useCommandPaletteLogic.test.ts`, the chat flow tests next to `chatFlowHandlers.ts`.

## Tasks & Acceptance

**Execution:**

- [x] `nl-query-lookup.ts` + tests -- phone (≥ 6 digits, any format), email, year, ISO and dotted date, no-lookup cases.
- [x] `nl-query-prompts.ts` + `nl-query-types.ts` -- wrapper, sanitizing, budget helper, error code, result fields.
- [x] `NLQueryExecutor.ts` -- `executeLookup`, `executeFTS` via `searchContacts`.
- [x] `NLQueryService.ts` -- order: budget → lookup → gate → plan; `maxOutputTokens`.
- [x] Handlers + service types -- readiness adapter in both constructions.
- [x] `src/shared/nlQueryLimits.ts` + both schemas.
- [x] Palette logic + `NLQuerySection` -- `tooLong`, status-aware `noProvider` with link.
- [x] `chatFlowHandlers.ts` -- `tooLong`.
- [x] `window.d.ts`, `en.json`, `fr.json`.
- [x] Tests -- the I/O matrix. Lookup parity is asserted against `searchContacts(term)` with the port never called. Gate: not ready → port not called; read throws → NO_PROVIDER. Budget: over-budget → TOO_LONG with the port never called, and the largest fitting question is accepted. Injection: the wrapper-closer stays escaped. AC1: `ready` calls `generateObject` with `task: 'query'` and `maxOutputTokens`. Palette: `noProvider` shows the state sentence and the link closes the palette and calls `navigateClassic`, over-cap shows `tooLong` with no IPC call. Chat: `NL_QUERY_TOO_LONG` → `chat.query.tooLong`.
- [x] `deferred-work.md` -- DW-1050: the palette renders the NL section above the deterministic results (FR-L15 "results first"); Epic 90 layout.

**Acceptance Criteria:**

- Given status `ready`, when I ask a plain-language question, then `NLQueryService` answers it from the graph through the port.
- Given a lookup-shaped question (phone or email), when it is answered, then it returns the same contacts as `kg:search:contacts` for that number or address, in any local AI state.
- Given status not `ready`, when I ask in the palette or the chat, then the entry point shows the state in one sentence (with a setup link where allowed) and no error.
- Given a question too long for `num_ctx` (or over the entry point's cap), when I ask it, then it is refused with a clear "too long" sentence and nothing is cut.

## Design Notes

- **Decisions made without a human (Checkpoint 1 self-approved, end-to-end build):** the 6-digit phone threshold and the date exclusion keep "2024" and ISO dates on the plan path, at the cost of not pre-routing short partial numbers ("who has 4567"); those still reach the plan path. Name lookups are not pre-routed, because name detection without a model is guesswork. They converge on the matcher through the plan's `fts` → `searchContacts`.
- The byte bound is exact as an upper bound for byte-level BPE tokenizers (the Qwen family). It refuses early on CJK-heavy text, which is acceptable for a refusal.

## Implementation Notes

- **Budget constants** (`nl-query-prompts.ts`): output reserve `NL_QUERY_MAX_OUTPUT_TOKENS = 512` (sent as `maxOutputTokens` on both calls), template overhead 512 tokens, validation error capped at 300 chars / 600 bytes after sanitizing (an error over the byte cap is replaced by a fixed sentence, so the worst-case retry prompt is `buildRetryPrompt(question, '')` + 600 bytes, an exact upper bound). The real-port test pins that the Ollama request's message bytes equal `system + prompt` (the plan schema travels as `format`, not as prompt text), so the budget counts everything sent. With `OLLAMA_NUM_CTX = 8192` an ASCII question fits up to about 3.8k characters, so the 500/2000 IPC caps bind first for Latin text; the service budget refuses multi-byte-heavy text.
- **Question-mark tolerance:** `parseContactQuery` only takes whole-token runs, so "who has 079 123 45 67?" had no phone run. `findLookupTerm` replaces `? ! ¿ ¡` with spaces before parsing (they are never phone characters); the term stays `phone.raw` without the mark, so the matcher sees what the search box would.
- **Lookup scope (review fix):** the whole question is scanned — `parseContactQuery` runs on a 64-char window at every position a run can start, a run that starts there is taken whole (its tail never counts alone), and the run with the most digits wins. Date shapes also cover date/year ranges, month-year and year-month; a run not starting with `+`, `0` or `(` needs 8 digits, so amounts ("100000", "1 000 000") stay on the plan path (this moved "find 123456" from lookup to plan). An email may carry a possessive (`anna@example.com's`).
- **Limits (review fix):** lookups use limit 50 (the contacts table's `kg:search:contacts` call, contacts only); `fts` plans use 100 (`fullTextSearch`'s default) so post-filters see as many rows as before.
- **Parity proof:** `tests/integration/kg/NLQueryLookup.parity.test.ts` (node-db) compares `executeLookup(term)` with the Contact-typed results of the real `searchContacts(term, { Contact + Company, 50 })` for a phone in another format and an email.
- **Readiness wiring:** `readinessFromLocalAIStatus(services.aiProviderManager)` in both constructions; `aiProviderManager` is optional on `IntelligenceHandlerServices` and `ChatHandlerDeps` (narrow `LocalAIStatusReader`). Both handlers still answer `NO_PROVIDER` when `llmRegistry` is absent, before the service runs; production always constructs it (`intelligence-services.ts:114`).
- **Palette link:** `handleOpenLocalAISetup` in `useCommandPaletteLogic` marks the close as navigating (focus to `#shell-main`), closes the palette and calls `navigateClassic('/settings', aiProvidersRouterState())`. The `NLQueryNoProvider` component mounts `useLocalAIStatus` only while `noProvider` is shown.
- `nlQuery.noProvider` reworded (en/fr) to drop "Settings > AI Providers"; `tests/setup/i18n-setup.ts` gains `intelligence.nlQuery` and `chat.query`.

## Spec Change Log

## Review Triage Log

| #   | Layer            | Finding                                                                      | Verdict | Route  | Evidence                                                                                                                                                                                                                                                     |
| --- | ---------------- | ---------------------------------------------------------------------------- | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | blind, edge-case | Lookup returns NO_PROVIDER when `llmRegistry` is null                        | low     | reject | `LLMProviderRegistry` is a stateless delegate built unconditionally after `AIProviderManager.initialize()` (`intelligence-services.ts:114`); a null registry needs a failed AI init, and the fix means building the executor without a port in two handlers. |
| 2   | blind, edge-case | Phone past character 64 is missed or cut to a prefix                         | medium  | patch  | `parseContactQuery` reads only `PHONE_QUERY_MAX_CHARS = 64`; "…has the phone number 079 123 45 67" yields "079 123". `findPhone` now scans from each run start.                                                                                              |
| 3   | blind, edge-case | Year ranges, month-year, grouped amounts become phone lookups                | medium  | patch  | `PHONE_RUN` accepts `-/ ` separators; "2023-2024" (8 digits) passed the date filter. Added shapes and an 8-digit floor for runs not starting with `+`, `0` or `(`.                                                                                           |
| 4   | blind            | Lookup drops the rest of the question and searches Contacts only             | low     | reject | Spec decision (frozen: lookup term + Contact); FR-L19 asks for the same _contacts_. Falling back to the model on empty results would re-add the model to lookups.                                                                                            |
| 5   | blind, verif-gap | `fts` plans capped at 50 before post-filters (was 100)                       | low     | patch  | `FullTextSearchService` defaults to `limit ?? 100`; fts plans now pass 100, lookups keep 50.                                                                                                                                                                 |
| 6   | blind            | Lookup results still labelled as semantic matches; `answeredBy` unused in UI | low     | reject | Pre-existing NL heading for every NL result; a separate heading adds UI surface not in the ACs.                                                                                                                                                              |
| 7   | blind, edge-case | Timeout, rate limit and service-unavailable show "try rephrasing"            | low     | defer  | Pre-existing mapping (before this story every non-NO_PROVIDER code was `parseError`). DW-1051.                                                                                                                                                               |
| 8   | blind            | "Too long" and generic sentences not announced to screen readers             | low     | patch  | The message divs had no live region; added `role="status"` / `aria-live="polite"`.                                                                                                                                                                           |
| 9   | blind            | Generic fallback has no setup link                                           | low     | reject | It shows only while the status is unknown or reads `ready`, where no state-specific link applies; the link appears as soon as a non-ready state is read.                                                                                                     |
| 10  | blind            | Wall-clock < 200 ms ReDoS test can flake on CI                               | low     | patch  | Self-hosted runners are slow and noisy; bound raised to 2000 ms (still catches quadratic blow-up).                                                                                                                                                           |
| 11  | blind            | Real-timer palette tests are slow                                            | low     | reject | Six cases at ~600 ms; correct and deterministic, not worth restructuring.                                                                                                                                                                                    |
| 12  | blind            | `readinessFromLocalAIStatus` doc says null, returns undefined                | low     | patch  | Comment corrected.                                                                                                                                                                                                                                           |
| 13  | edge-case        | Email with possessive (`anna@example.com's`) missed                          | low     | patch  | Trailing `'s` / `’s` now stripped before the email test.                                                                                                                                                                                                     |
| 14  | edge-case        | Status turning `ready` does not re-run the question                          | low     | reject | The palette re-queries on the next keystroke; auto re-run needs new effect plumbing for a rare race.                                                                                                                                                         |
| 15  | edge-case        | Control-character-only question reaches the model with an empty wrapper      | low     | reject | Needs a deliberately crafted input; the plan is still Zod-validated and parameterized, so the worst case is an irrelevant result.                                                                                                                            |
| 16  | edge-case        | Chat not-ready reply has no state sentence or link                           | false   | reject | 91.4's `LocalAIStatusNotice` sits above the chat input in every non-ready state with the link; the reply line points at it.                                                                                                                                  |
| 17  | verification-gap | Lookup parity test compares the stub with itself                             | medium  | patch  | Pre-verified gap; added a node-db integration test against the real `SearchServiceFacade.searchContacts` with the search box's arguments, and fixed the executor docblock.                                                                                   |

## Verification

**Commands:**

- `npm run typecheck` -- no errors
- `npm run lint` -- no errors
- `npx vitest run tests/unit/services/kg/intelligence tests/unit/handlers/intelligenceNLQueryHandler.test.ts src/renderer/src/components/CommandPalette src/renderer/src/components/AIAssistant tests/unit/architecture` -- green
