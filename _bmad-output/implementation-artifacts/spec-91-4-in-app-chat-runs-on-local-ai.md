---
title: 'Story 91.4: In-app chat runs on local AI'
type: 'feature'
created: '2026-12-09'
status: 'done'
baseline_commit: '30381cf35caf08897eacf04778378ea75a527e12'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-91-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-91-3-no-bundled-model-and-no-cloud-ai.md'
final_revision: 'bd7a4b5a97f68c9e6db7b31b09d4938b0e42d7a8'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Chat already generates through the port (91.1), but it never reads the 91.2 status: with Ollama missing, stopped or without the model, the chat looks normal, a question answers with a stale "Settings > AI Providers" line, and nothing tells the user what state local AI is in or where to fix it (FR-L20, NFR-CF8).

**Approach:** A renderer hook reads the one status (`ai:getLocalAIStatus` on mount, `ai:localAIStatusChanged` for changes). The chat panel shows, above its input, one sentence for the current non-ready state with a link that opens Settings → AI Providers; on `ready` it names the model in use. The sentences are shared i18n keys so 91.9/91.10 reuse them.

## Boundaries & Constraints

**Always:**

- Chat stays mounted and usable in every state. Sending is not blocked: extraction and enrichment keep their heuristic fallback without AI (91.7 owns their degraded contract); the typed draft is never cleared by a status change.
- One sentence per state, keys `localAiStatus.sentence.<state>` (en + fr). Model tags (`model`, `foundModel`) are interpolated from the status, never written into i18n values (UX-DR49).
- `os_unsupported` and `below_memory_floor` show their statement with no setup link (UX-DR48 "one statement everywhere, no install guidance"). The other five non-ready states add the link.
- The link navigates to `/settings` with router state that opens the `aiProviders` tab once Settings mounts (same pattern as `agentActivityRouterState`). `/onboarding/local-ai` is not used: it redirects to `/dashboard` after onboarding.
- No error bubble, toast or extra spinner from the status: a failed or pending status read renders nothing (the chat behaves as today). A question answered with `NL_QUERY_NO_PROVIDER` replies with a plain non-error sentence that points at the notice, not at "Settings > AI Providers".
- A send that fails (flow returns failure or throws) re-reads the status; when it is not `ready`, the reply is the non-error line `chat.localAiNotReady` instead of `chat.extractionError` (chat extraction of text over 50 characters calls the port and fails without Ollama). This also covers a failure right after `ready`.
- The notice is a polite live region announcing only state changes; the link is a real focusable control with an accessible name.

**Never:**

- No main-process change to the port, `LocalAIStatusService`, the status IPC channel or allowlists (91.1/91.2 own them). No polling from the renderer: the main process broadcasts changes.
- No guide, setup rows, "Check again", model picker or Settings redesign (91.9/91.10). No plain-language answer changes or `num_ctx` refusal (91.5). No extraction text-preservation work (91.7).

## I/O & Edge-Case Matrix

| Scenario              | Input / State                                                                    | Expected Output / Behavior                                                   | Error Handling                                        |
| --------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------- |
| Ready                 | `state: ready`, `model: qwen3.5:4b-q4_K_M`                                       | quiet line naming the model; chat works as today                             | N/A                                                   |
| Setup state           | `not_running` (or not_installed, outdated, model_missing, other_model_available) | one sentence for that state + "Set up local AI" link                         | no toast, no spinner                                  |
| Unsupported           | `os_unsupported` / `below_memory_floor`                                          | one statement, no link                                                       | N/A                                                   |
| Status changes        | `ready` → `not_running` event while open                                         | notice switches, draft text kept, change announced once                      | N/A                                                   |
| Status read fails     | `getLocalAIStatus` → `success:false` / throws                                    | no notice; chat as today                                                     | swallowed, logged at debug                            |
| Question without AI   | query flow → `NL_QUERY_NO_PROVIDER`                                              | assistant line "Answering questions needs local AI, which is not ready yet." | not the generic error message                         |
| Send fails, not ready | extract/enrich fails or throws; re-read → `not_running`                          | assistant line `chat.localAiNotReady`                                        | generic error only when re-read says `ready` or fails |
| Link clicked          | any linked state                                                                 | route `/settings`, AI Providers tab active                                   | N/A                                                   |

</frozen-after-approval>

## Code Map

- `src/renderer/src/ipc/clients.ts:687,959` -- `aiClient.getLocalAIStatus()` (ServiceResult, camelCase) and `localAIStatusEvents.on('localAIStatusChanged', cb)` (returns unsubscribe). Types `LocalAIStatus`/`LocalAIState` in `ipc/events/aiEvents.ts:47-91`. No renderer consumer exists yet.
- `src/renderer/src/hooks/ai/` (+ `index.ts`) -- add `useLocalAIStatus`. `useAIStatus.ts` is the older capability hook; leave it alone.
- `src/renderer/src/components/AIAssistant/components/AIContextualChat.tsx` -- the one chat body, rendered by `AiChatSidebar.tsx` and `AIAssistantPanel.tsx`; mount the notice between `QuickActions` and `ChatInput`.
- `components/AIAssistant/components/ChatInput.tsx` -- hardcoded placeholder and icon-only send button without `aria-label`: add `chat.inputPlaceholder` (en value byte-identical, "Ask me anything about your CRM data...") and `chat.sendLabel`.
- `components/AIAssistant/hooks/useChatMessages.ts:505-528` (`sendMessage`) and `chatMessageBuilders.ts:194` (`buildErrorMessage`) -- failure path for the not-ready reply. `EntityExtractionService.extractLLMEntities` (`kg/intelligence/EntityExtractionService.ts:258`) calls `aiProvider.extractEntities`, which throws when Ollama is down; enrichment is regex-only.
- `AIContextualChat` gains `useNavigate`: production mounts it only in the shell (inside the Router); `AIAssistantPanel` has no production mount. `AiChatSidebar.test.tsx` mocks the chat body; `AIAssistantPanel.test.tsx` already wraps in `BrowserRouter`.
- `components/AIAssistant/hooks/chatFlowHandlers.ts:58-66` -- `NL_QUERY_NO_PROVIDER` reply; update `chat.query.noProvider` copy (en + fr).
- `src/renderer/src/pages/settings/settingsNavigation.ts` -- add `aiProvidersRouterState()` / `isAiProvidersRouterState()`; `useSettingsNavigateListener.ts:68` -- apply it like Agent Activity (via `navigateToAiProviders()`), once per location key.
- `src/renderer/src/i18n/locales/{en,fr}.json` -- new `localAiStatus` namespace (7 non-ready sentences, `modelInUse`, `setupLink`); `tests/setup/i18n-setup.ts` -- add `localAiStatus: enLocale.localAiStatus`.
- Main side (read-only, already satisfies AC 1): `ChatHandlerRuntime.ts:25,201` builds chat on `deps.llmRegistry: GenerationPort` (`intelligence-services.ts:114`); the port has no model field, `AIProviderManager` reads `ai.model` per request (`:173-179`); `OllamaProvider.onUnavailable` → `AIProviderManager.onGenerationUnavailable` invalidates and rebroadcasts the status.
- Tests to extend: `tests/unit/renderer/components/AiChatSidebar.test.tsx`, `components/AIAssistant/__tests__/AIAssistantPanel.test.tsx` (mock the status client), `tests/unit/architecture/chat-locale-parity.test.ts` (auto).

## Tasks & Acceptance

**Execution:**

- [x] `src/renderer/src/hooks/ai/useLocalAIStatus.ts` -- subscribe to changes first, then read once (a late initial read never overwrites a newer event; never reset to null), unsubscribe and ignore results after unmount; return `{ status: LocalAIStatus | null }`. Export from `hooks/ai/index.ts`.
- [x] `src/renderer/src/components/ai/LocalAIStatusNotice.tsx` -- presentational: status → one sentence (+ link where allowed, model on `ready`); `role="status"`; link calls an `onOpenSetup` prop.
- [x] `AIContextualChat.tsx` -- use the hook, render the notice, wire `onOpenSetup` to `navigate('/settings', { state: aiProvidersRouterState() })`.
- [x] `settingsNavigation.ts`, `useSettingsNavigateListener.ts` -- AI Providers router state.
- [x] `chatFlowHandlers.ts`, `ChatInput.tsx` -- copy and a11y fixes above.
- [x] `useChatMessages.ts` -- on a failed or throwing send, re-read `aiClient.getLocalAIStatus()`; not `ready` → `chat.localAiNotReady` reply, else the existing error.
- [x] `deferred-work.md` -- DW-1010: chat setup link opens Settings → AI Providers; repoint it to the local AI guide once 91.9 mounts it in Settings.
- [x] `en.json`, `fr.json`, `tests/setup/i18n-setup.ts` -- keys.
- [x] Tests -- hook (initial read, change event, failed read, unmount); notice (each of the 8 states: sentence, link presence, model interpolation); chat renders notice and keeps the draft across a status change; a failed send with status `not_running` shows `chat.localAiNotReady`, not the error copy; router state opens AI Providers; query `NL_QUERY_NO_PROVIDER` copy; a chat handler test pinning that the query/extraction path calls the injected `GenerationPort` without a model override.

**Acceptance Criteria:**

- Given status `ready`, when I chat, then replies come from `ai.model` through the port and the panel names that model.
- Given any status other than `ready`, when I open the chat, then it stays visible and shows that state in one sentence, with a link to local AI setup except for `os_unsupported` / `below_memory_floor`, and there is no error, toast or endless spinner.

## Implementation Notes

- Scope gate: the spec is about 2.1k tokens, over the 1600 target; kept whole (one user goal, the caller asked for an end-to-end build).
- **Deviation (link navigation):** the setup link calls `useUIStore.navigateClassic('/settings', aiProvidersRouterState())`, not `useNavigate`. The chat panel stays mounted in Graph mode (`ShellSidePanels`), and only `navigateClassic` leaves Graph mode (AD-116), so a plain `navigate` from Graph mode would change the URL without showing Settings. This is the same pattern as `useOpenAgentActivity` + `agentActivityRouterState`. `AIContextualChat` therefore needs no Router.
- Failure discriminator: `buildErrorMessage` marks its reply `failed: true` (never persisted); `useChatMessages.replyToMessage` swaps a failed or throwing flow for `buildFailedSendReply` (`hooks/chatLocalAiReply.ts`), which re-reads the status. The `NL_QUERY_NO_PROVIDER` reply is not marked failed, so it does not re-read.
- Re-read after a failed send is a plain `getLocalAIStatus()` (no `recheck`): `OllamaProvider.onUnavailable` → `AIProviderManager.onGenerationUnavailable` calls `LocalAIStatusService.invalidate()` synchronously before the failed call returns and starts a read; a plain `getStatus()` then joins that in-flight read (same epoch) or reads again, so it never serves the cached `ready`.
- The notice keeps an empty `role="status"` region mounted (`sr-only`) while the status is `null`, so the first real state is announced; the link sits outside the live region.
- `intelligence.nlQuery.noProvider` (command palette) still says "Settings > AI Providers"; it belongs to 91.5 (plain-language questions), so it is left alone here.
- Verification env note: the first run borrowed the parent checkout's stale `node_modules` (two unrelated typecheck errors). After `npm ci` in the worktree, typecheck and lint are clean.

## Spec Change Log

## Review Triage Log

| #   | Layer            | Finding                                                                                              | Verdict | Route  | Evidence                                                                                                                                                                                                                                                    |
| --- | ---------------- | ---------------------------------------------------------------------------------------------------- | ------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | blind, edge-case | A non-AI failure (DB, validation) while status is not ready is reported as "local AI not ready"      | low     | reject | The frozen intent chooses the status re-read as the discriminator. It needs a backend failure while Ollama is already down (rare), and a precise fix would add error-code plumbing through three handlers.                                                  |
| 2   | blind, edge-case | Not-ready reply points at a notice that may be hidden (hook read failed, separate re-read succeeded) | low     | reject | `LocalAIStatusService.getStatus` emits on every state change (`:262-268`), so the hook catches up. The gap needs the hook's first IPC read to fail and the state to stay the same, which is rare, and fixing it means plumbing state between the two reads. |
| 3   | blind            | Hook never recovers from a failed first read                                                         | low     | reject | Same root cause as #2: any later change event recovers it. A retry would add a renderer poller, which the spec forbids.                                                                                                                                     |
| 4   | blind            | Live region announces the status every time the chat opens                                           | low     | reject | The first fill is announced once, politely. It is informative, not repeated, and suppressing it would need extra state.                                                                                                                                     |
| 5   | blind, edge-case | `other_model_available` with null `foundModel` renders an empty name                                 | false   | reject | `LocalAIStatusService` builds `other_model_available` only with `found_model: found` (`:327-331`).                                                                                                                                                          |
| 6   | blind            | Sentence key is a free template string, so a new state shows a raw key                               | low     | patch  | Replaced with a `Record<Exclude<LocalAIState,'ready'>, string>` map, so a missing state is now a compile error.                                                                                                                                             |
| 7   | edge-case        | A state outside the union shows a raw key                                                            | false   | reject | The typed IPC contract comes from the main-side union; with #6, the compiler checks every state the code knows.                                                                                                                                             |
| 8   | blind            | Missing tests: enrichment failure swap, null event payload, Graph mode, both router states at once   | low     | reject | Enrichment failure goes through the same `replyToMessage` path as the tested extraction failure; the other three are not reachable from production callers.                                                                                                 |
| 9   | blind            | Chat test leaks a `navigateClassic` stub through `useUIStore.setState`                               | low     | patch  | The original is now saved and restored.                                                                                                                                                                                                                     |
| 10  | blind            | Spec missing from the patch; handler tests only pin existing behaviour                               | false   | reject | The spec was untracked and left out of the review diff on purpose (it lands in the commit). AC 1 is already met in code (91.1), so pinning it is what the spec asks for.                                                                                    |
| 11  | blind            | Generic failure copy says "extraction" for every flow                                                | low     | reject | Pre-existing: the old `catch` already used `buildErrorMessage` for every flow.                                                                                                                                                                              |
| 12  | blind            | `ChatInput` still uses deprecated `onKeyPress`                                                       | low     | reject | Switching to `onKeyDown` changes Enter handling during IME composition, which is out of scope for this change.                                                                                                                                              |
| 13  | blind            | `defaultValue` duplicates the en copy                                                                | low     | reject | This repo's existing pattern in `chatFlowHandlers`.                                                                                                                                                                                                         |
| 14  | blind            | `i18n-setup.ts` comment implies `localAiStatus` replaced `errors`                                    | low     | patch  | The comment now says the removed line was a duplicate.                                                                                                                                                                                                      |
| 15  | edge-case        | Extraction port test checks only the constructor, not that no model override is passed               | false   | reject | `GenerateTextRequest` has no `model` field, so a per-call override cannot be expressed. `ai.model` is read inside `AIProviderManager`.                                                                                                                      |

## Verification

**Commands:**

- `npm run typecheck` -- no errors
- `npm run lint` -- no errors
- `npx vitest run tests/unit/renderer/components/AiChatSidebar.test.tsx src/renderer/src/components/AIAssistant tests/unit/architecture/chat-locale-parity.test.ts tests/unit/electron/handlers/chatHandlers.test.ts` plus the new test files -- green
