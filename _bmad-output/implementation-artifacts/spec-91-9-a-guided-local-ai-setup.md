---
title: 'Story 91.9: A guided local AI setup'
type: 'feature'
created: '2026-12-10'
status: 'done'
baseline_commit: 'f48161235676267046e1949a9570573d474afa32'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-91-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
final_revision: 'af4a2e9148bd1e6270b09f488b7b4886744f6944'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A user whose local AI is not ready has no guide: the chat, palette and assistant-guide "Set up local AI" links open the old AI Providers card (DW-1010, DW-1100), which reports Ollama flags instead of walking through install, start and model.

**Approach:** A reusable local AI guide built on Story 90.7's `SetupList`/`SetupRow`: three rows (install, start, model) derived from the one AD-29 status (UX-DR47), a 3 s live recheck while visible and focused, "Check again", and "Use this model". It mounts in Settings → AI Providers as an in-shell view (UX-DR11, like 92.4's assistant guide). Epic 93 mounts the same component at `/onboarding/local-ai` with its own footer.

## Boundaries & Constraints

**Always:**

- Rows come from a pure `deriveLocalAIGuideRows(status, {online, platform})` per the EXPERIENCE table: not_installed (install In progress, ollama.com as plain text, no action; start/model Waiting), not_running (install Done; start Needs attention "Not running", how to start it per platform, contacts work without it; model Waiting), ollama_outdated (install Needs attention: version too old, update from ollama.com, contacts work without it; start Done; model Waiting), model_missing (model In progress naming the tag and `ollama pull <tag>`), other_model_available (model Needs attention naming the found model and the default; one action "Use this model"), ready (all Done, model row names the model in use; no "Check again"). `null` (first check): all Waiting, install says "Checking".
- `os_unsupported` / `below_memory_floor`: the existing `localAiStatus.sentence.*` statement replaces the rows and "Check again" (UX-DR48).
- Model tags and versions come from the status (`model`, `foundModel`, `ollamaVersion`, `minVersion`), interpolated; never written in i18n values (UX-DR49).
- Offline (`navigator.onLine` + `online`/`offline` events): the install row when `not_installed` and the model row when `model_missing` add "needs an internet connection". Nothing else changes, nothing is announced for it.
- Recheck every 3 s only while `document.visibilityState === 'visible'` and `document.hasFocus()`, through `ai:getLocalAIStatus {recheck: true}`; skipped while a read is in flight. While checking the last known state stays (no flash).
- One polite live region in the guide. An automatic check or a status event announces only a change of state/model/found model, one sentence (the `localAiStatus` sentence). The first known status is not announced. "Check again" always answers: a change → the new sentence; none → "No change." plus the current sentence; the same text twice is announced twice.
- "Use this model" calls a new `ai:adoptFoundLocalModel {model}`. Main (`AIProviderManager.adoptFoundLocalModel`) does a fresh status read; only when it is `other_model_available` with that `found_model` it saves `ai.model` through `SettingsService.setSetting`, then rereads and returns the status. Otherwise it writes nothing and returns the fresh status.
- Settings: an outline "Set up local AI" button in the AI Providers Ollama card opens the guide; the panel stays mounted but `hidden`. Title `h2` (`tabIndex=-1`) focused on open; footer Back ("Back to Settings") restores the panel and focuses the opener; no Continue. Deep links (chat, palette, assistant guide) open AI Providers with the guide open: router state `openLocalAIGuide` / navigate detail `{tab: 'aiProviders', guide: 'localAi'}`.
- Focus: when the focused "Use this model" or "Check again" disappears, focus goes to "Check again" if present, else the title. Otherwise status changes never move focus.
- Strings under `onboarding.localAi.*`, en and fr.

**Never:** probe Ollama from the renderer or add a second poller; install Ollama or download a model; touch `/onboarding/local-ai` (Epic 93); build 91.10's Settings rework, model picker or delete the old Ollama card; edit 90.7's `setup/*` files; a new route.

**Decisions (agent, delegated build, 2026-12-10):**

- D1. The shell's live region is not rendered yet (`statusSlice` comment), so the guide owns one polite region (DW-1170 tracks moving it to the shell region).
- D2. DW-1031 (Skill Pack install command on Windows) is not about Ollama; it stays open.

## I/O & Edge-Case Matrix

| Scenario                   | Input / State                                       | Expected Output / Behavior                                                     | Error Handling                                      |
| -------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------- |
| Use this model             | `other_model_available`, found `llama3.2:3b`        | `ai.model` = `llama3.2:3b`, status `ready`, model row Done "Using llama3.2:3b" | N/A                                                 |
| Stale pick                 | renderer shows found X, fresh read is `not_running` | no write, guide shows `not_running`                                            | IPC failure → state unchanged, button enabled again |
| Check again, no change     | `model_missing` stays                               | announces "No change. Local AI needs the model … "                             | read fails → "No change." + last sentence           |
| Auto recheck change        | `not_running` → `model_missing`                     | one sentence announced; focus stays                                            | N/A                                                 |
| Hidden or unfocused window | visibility hidden or no focus                       | no recheck IPC                                                                 | N/A                                                 |
| Offline, not installed     | `navigator.onLine` false                            | install row adds internet line                                                 | N/A                                                 |
| Below floor                | `below_memory_floor`                                | one statement, no rows, no Check again                                         | N/A                                                 |

</frozen-after-approval>

## Code Map

- `src/services/ai/AIProviderManager.ts` -- `getLocalAIStatus`, `localAIStatus.invalidate()`, `settingsService` (facade `setSetting({key, value, category})`); add `adoptFoundLocalModel(model)`.
- `src/services/ai/LocalAIStatusService.ts` -- fresh read resolves `ai.model` per probe; no change expected.
- `src/electron/handlers/migrated/localAIStatusHandlers.ts` -- register `ai:adoptFoundLocalModel` (rate limit 30/min, `requiresAIProviderManager`). `'ai:'` prefix already allowlisted.
- `src/electron/validation/intelligenceSchemas.ts` -- `aiAdoptFoundLocalModelSchema` in `aiSchemas`.
- `src/renderer/src/ipc/operations/intelligenceOperations.ts` -- op type; `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` update.
- `src/renderer/src/hooks/ai/useLocalAIStatus.ts` -- add `recheck()` and `applyStatus()`; keep existing behaviour.
- `src/renderer/src/components/ai/LocalAIStatusNotice.tsx` -- reuse `localAIStatusSentence` and the `STATES_WITHOUT_SETUP` idea.
- `src/renderer/src/components/setup/` -- `SetupList`, `SetupRow`, `RowActionButton` (read-only).
- `src/renderer/src/components/assistant/AssistantGuide.tsx` + `settings/panels/useAssistantGuideView.tsx` -- in-shell layout and Back/focus pattern to mirror; `handleSetUpLocalAi` repoint.
- `src/renderer/src/components/settings/panels/AIProvidersPanel.tsx` -- mount point.
- `src/renderer/src/pages/settings/{settingsNavigation.ts,useSettingsNavigateListener.ts,index.tsx,SettingsTabs.tsx}` -- guide request plumbing.
- `src/renderer/src/components/AIAssistant/components/AIContextualChat.tsx`, `CommandPalette/useCommandPaletteLogic.ts` -- repoint links.
- `src/renderer/src/utils/platform.ts` -- platform for the start-row wording.

## Tasks & Acceptance

**Execution:**

- [x] `AIProviderManager.ts`, schema, handler, operations, snapshot -- `ai:adoptFoundLocalModel`.
- [x] NEW `src/renderer/src/components/ai/localAIGuide/` -- `localAIGuideRows.ts` (pure), `useOnlineStatus.ts`, `useLocalAIGuideStatus.ts` (recheck loop, announcements, adopt), `LocalAIGuide.tsx` (title, lede, rows/statement, Check again, live region, `footer` slot).
- [x] `useLocalAIStatus.ts` -- `recheck`, `applyStatus`.
- [x] Settings mount + navigation plumbing + three link repoints.
- [x] `src/renderer/src/i18n/locales/{en,fr}.json` -- `onboarding.localAi.*` and the Back label.
- [x] Tests: rows matrix; guide (statement states, Check again answers, interval gated by visibility/focus with fake timers, announcement only on change, offline line, Use this model, focus fallback); handler + manager (writes only on matching fresh status); Settings open/Back/deep link; chat/palette link targets.
- [x] `deferred-work.md` -- DW-1010, DW-1100 done; DW-1170 logged.

**Acceptance Criteria:**

- Given Settings → AI Providers, when "Set up local AI" is pressed, then the guide shows three rows mapped from the status, the title has focus, Back returns to the panel and focuses the opener, and there is no Continue.
- Given the chat's or the palette's "Set up local AI" link, when activated, then Settings opens on AI Providers with the guide open.

## Implementation Notes

- `adoptFoundLocalModel` calls `localAIStatus.invalidate()` before the reread, so a background read started under the old `ai.model` cannot answer for it.
- "Check again" compares against the status at press time and suppresses the automatic announcement while its read is in flight, so a change event that lands before the reply is announced once, not twice and not as "No change".
- `aiProvidersRouterState` (91.4) is replaced by `localAIGuideRouterState`; `navigateToAiProviders()` and `focusSettingsTab()` lost their last callers and were removed.
- "Use this model" uses `aria-disabled` (not `disabled`) while pending, so a focused button keeps focus.

## Spec Change Log

## Review Triage Log

| #   | Layer                              | Finding                                                                                                                     | Verdict | Route / evidence                                                                                                   |
| --- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------ |
| 1   | blind, edge-case                   | Tick and "Check again" share one in-flight/suppression boolean: overlapping reads, double announcement on two quick presses | medium  | patch: counters for reads and manual checks in flight; test added                                                  |
| 2   | blind                              | A failed "Use this model" save says nothing                                                                                 | low     | rejected: needs a settings write failure; the state stays and the button re-enables; an announcement adds a branch |
| 3   | blind, edge-case, verification-gap | Assistant guide's local-AI link focuses the tab trigger, then the guide title takes focus; stale comment and test           | low     | patch: redundant `focusSettingsTab` call removed, comment and test updated                                         |
| 4   | blind                              | Regaining focus waits up to 3 s before a recheck                                                                            | low     | rejected: UX-DR50 asks for a 3 s cadence; an immediate tick adds a branch                                          |
| 5   | blind                              | No offline hint on `ollama_outdated`                                                                                        | false   | the frozen constraint names only the install row on `not_installed` and the model row on `model_missing`           |
| 6   | blind, edge-case                   | `rowsFor` default branch renders unknown states as ready                                                                    | low     | patch: explicit `ready` case with a `never` default                                                                |
| 7   | blind                              | `adoptFoundLocalModel` may throw from `getStatus`                                                                           | false   | `LocalAIStatusService.getStatus` never throws (documented and tested by 91.2)                                      |
| 8   | blind                              | Generation may keep the old model                                                                                           | false   | `AIProviderManager.resolveModel` reads `ai.model` per request                                                      |
| 9   | blind, edge-case                   | Empty `foundModel` shows a dead button                                                                                      | false   | the status service sets `found_model` whenever the state is `other_model_available`                                |
| 10  | blind                              | Spec, tracker and DW statuses disagree before merge                                                                         | false   | by workflow: they flip in the PR that lands the change                                                             |
| 11  | blind                              | Hidden legacy Ollama card shows stale flags after Back                                                                      | low     | patch: Back reloads the card's status                                                                              |
| 12  | blind                              | "Use this model" shows no visible pending state                                                                             | low     | rejected: one local IPC round trip; a spinner adds UI state                                                        |
| 13  | blind                              | Commands are plain words in the sentence, no copy                                                                           | low     | rejected: sample copy; a copy affordance is new UI outside the ACs                                                 |
| 14  | blind                              | French "Utilise {{model}}." and "Arrêté" read oddly                                                                         | low     | patch: "Modèle utilisé : {{model}}.", "Non lancé"                                                                  |
| 15  | edge-case                          | Blur toward blank space keeps the focus record, so a later removal steals focus                                             | low     | patch: clear the record when the element is still connected                                                        |
| 16  | edge-case                          | Deep link while the guide is open does not refocus the title                                                                | low     | rejected: needs a second link press from outside Settings while the guide is open; a refocus adds a branch         |
| 17  | edge-case                          | `navigateToAiProviders` has no production caller                                                                            | low     | patch: deleted with its tests                                                                                      |
| 18  | verification-gap                   | No test for a focused "Check again" disappearing on `ready`                                                                 | medium  | patch: test added                                                                                                  |
| 19  | verification-gap                   | No test for live `online`/`offline` events                                                                                  | medium  | patch: test added                                                                                                  |

## Design Notes

- Split the guide in two: `LocalAIGuideBody` (rows or statement, "Check again", the recheck loop, focus fallback; takes an `announce(text)` prop) and a thin Settings wrapper `LocalAIGuide` (h2 title, lede, footer Back, and the one polite region per D1). Epic 93 will pass the onboarding frame's `announce` (`onboardingFrameContext.ts`) to the body, so the body must render no live region itself.
- The wrapper's region keys each message by an incrementing id (as `statusSlice` does) so the same text twice is announced twice.
- `found_model` is the raw `/api/tags` name; save exactly that string so the next probe's `tags.some(t => t.name === model)` matches (`normalizeOllamaTag` only appends `:latest` to tags without a colon). Cover adopt→ready with a test that runs the real `LocalAIStatusService` behind a stubbed fetch.
- Start/stop the 3 s interval on `visibilitychange` and window `focus`/`blur` too; jsdom's `document.hasFocus()` must be stubbed in fake-timer tests.
- The deep-link request is a one-shot `{requestId}` prop `index.tsx → SettingsTabs → AIProvidersPanel`, dropped when the tab changes (like `privacyTarget`). Update `agentAccessAuditNavigation.test.tsx`, `AIContextualChat.localAi.test.tsx` and palette tests that assert the old target. Keep the `useAssistantGuideView.tsx` edit minimal (another builder works near it).
- Update `onboarding.localAi.lede` (en, fr) to say PersonalFLOW uses Ollama on this computer and neither installs nor starts it.
- Sample copy: the mock `_bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-11-26/mockups/key-local-ai-summary.html` (rows: "Install Ollama", "Start Ollama", "Choose a model"; "Found on this computer.", "Ollama is running.", "Waiting for install.", "Waiting for Ollama to start.").
- New DW entries may use only DW-1170..DW-1179 (DW-1170 is the shell live region move).

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run <new and touched test files> tests/unit/architecture/ipc-contract-integrity.test.ts` -- expected: green

**Manual checks:**

- Guide in en/fr at Settings width; dark mode.
