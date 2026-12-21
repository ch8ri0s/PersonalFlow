---
title: 'Story 91.10: Local AI in Settings'
type: 'feature'
created: '2026-12-10'
status: 'done'
baseline_commit: 'af4a2e9148bd1e6270b09f488b7b4886744f6944'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-91-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
final_revision: 'd6f23f946d601e3a8bcac0630a48892abb4996b5'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Settings → AI Providers still shows the old Ollama card (running / not running from the legacy `ai:getOllamaStatus` adapter, an "Install Ollama" link). It does not say the AD-29 state, does not name the model, and offers no way to change the model.

**Approach:** Replace the card with one local AI section: the AD-29 status in one sentence, the model in use, a model picker (default, `qwen3.5:9b-q4_K_M` at 16 GB or more, eligible installed models), and the "Set up local AI" guide link. `os_unsupported` / `below_memory_floor` show only the guide's statement. Delete the old card, its hook, the `ai:getOllamaStatus` channel and orphaned i18n keys.

## Boundaries & Constraints

**Always:**

- The sentence is `localAIStatusSentence(status)` (shared with the guide and chat). In `STATEMENT_STATES` the section shows only that statement: no model line, no picker, no setup link (UX-DR48). `null` status: nothing but the title.
- Model tags come over IPC (default, alternative, installed names, `ai.model`), interpolated; never in i18n values (UX-DR49). The 16 GB gate is a new constant in `ollamaConfig.ts`, compared against nominal `total_memory_gb`.
- Installed models come from an on-demand `LocalAIStatusService` method that shares `findUsableModel`'s rule (size ≤ half nominal memory, `tools` capability, at most `OLLAMA_MAX_SHOW_PROBES` probes). The status read itself does not change.
- New `ai:getLocalModelChoices` → `{current, choices: [{model, kind: 'default'|'alternative'|'installed'}]}`. New `ai:setLocalModel {model}`: main recomputes the choices; a model not among them or equal to the current `ai.model` writes nothing; otherwise `ai.model` is saved through the same helper as `adoptFoundLocalModel` (setSetting, invalidate, reread). Returns the fresh status.
- The renderer never probes Ollama and adds no poller: status from `useLocalAIStatus` (change events), choices re-read on mount, on a status change of state/model/version, and on Back from the guide.
- Picker: native radio `fieldset` + `legend`; a pick saves at once; radios `aria-disabled` while a save is pending. Focus never moves on status changes.
- Strings en + fr; remove every orphaned key.

**Never:** a second poller or renderer probe; touch the guide's rows, the onboarding mount (Epic 93) or the dedup "AI & Automation" tab; retire the DW-823 channels (cloud keys, hardware, local model); change the tab id `aiProviders` or the 91.9 deep links.

**Decisions (agent, delegated build, 2026-12-10):**

- D1. "Settings → AI" is the existing `aiProviders` tab (all 91.9 links target it). Its label becomes "Local AI" / "IA locale" and its search description is updated: there are no providers to choose any more.
- D2. A current `ai.model` that is not among the choices (removed, or too big now) is still listed, checked, so the radio group always shows the truth.
- D3. Open decisions DW-721, DW-582, DW-825, DW-760 are not touched by this story.

## I/O & Edge-Case Matrix

| Scenario                  | Input / State                    | Expected Output / Behavior                               | Error Handling                                                |
| ------------------------- | -------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------- |
| 8 GB Apple Silicon, ready | `total_memory_gb` 8              | choices: default (+ eligible installed); no 9b           | N/A                                                           |
| 16 GB machine             | `total_memory_gb` 16             | 9b listed "better answers, slower"                       | N/A                                                           |
| Pick 9b                   | current default                  | `ai.model` = 9b once; status → `model_missing` naming 9b | IPC failure → selection reverts to current, radios re-enabled |
| Pick current              | same model                       | no write                                                 | N/A                                                           |
| Stale pick                | model no longer eligible in main | no write, fresh status returned                          | N/A                                                           |
| Ollama not running        | no tags                          | default (+ 9b at 16 GB) only                             | N/A                                                           |
| Below floor / old OS      | statement state                  | statement only                                           | N/A                                                           |

</frozen-after-approval>

## Code Map

- `src/services/ai/ollamaConfig.ts` -- add `OLLAMA_ALTERNATIVE_MODEL_MIN_MEMORY_GB = 16`.
- `src/services/ai/LocalAIStatusService.ts` -- `findUsableModel` (line ~523): extract the fit+tools filter; add `listUsableModels()` (tags probe → eligible names; `[]` when Ollama does not answer).
- `src/services/ai/AIProviderManager.ts` -- `adoptFoundLocalModel` (~208): extract save helper; add `getLocalModelChoices()`, `setLocalModel(model)`.
- `src/electron/handlers/migrated/localAIStatusHandlers.ts` -- register the two channels; delete `ai:getOllamaStatus` and `OLLAMA_RUNNING_STATES`. `aiProviderHandlers.ts:263` comment.
- `src/electron/validation/intelligenceSchemas.ts` -- schemas; drop `getOllamaStatus`.
- `src/renderer/src/ipc/operations/intelligenceOperations.ts` -- op types; drop `getOllamaStatus`.
- `tests/unit/contracts/ipc/cases/app.cases.ts` + `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` -- channel cases.
- `src/renderer/src/components/ai/LocalAIStatusNotice.tsx` (`localAIStatusSentence`), `components/ai/localAIGuide/localAIGuideRows.ts` (`STATEMENT_STATES`) -- reuse, no change.
- `src/renderer/src/components/settings/panels/AIProvidersPanel.tsx` -- rewrite body; keep `localAIGuideRequest` + `useLocalAIGuideView` (opener ref, Back). Delete `AIProvidersPanel.sections.tsx`, `useAIProvidersPanel.ts`.
- `src/renderer/src/pages/settings/useSettingsLogic.ts` -- aiProviders search keywords.
- `src/renderer/src/i18n/locales/{en,fr}.json` -- remove `settings.aiProviders.ollama.*`; add `settings.aiProviders.localAi.*`; `settings.tabs.aiProviders`, `settings.items.aiProviders`.
- Tests: `tests/unit/components/settings/panels/AIProvidersPanel.test.tsx`, `tests/unit/electron/handlers/aiProviderHandlers.test.ts`, `tests/unit/handlers/aiHardwareHandlers.test.ts`, `tests/unit/pages/settings/agentAccessAuditNavigation.test.tsx` (mock path), `tests/e2e/settings/settings-ai-mode.spec.ts`, status service + manager tests.

## Tasks & Acceptance

**Execution:**

- [x] Backend: constant, `listUsableModels`, manager methods + helper, handlers, schemas, delete `ai:getOllamaStatus`.
- [x] Renderer: ops, new `useLocalModelChoices` hook, panel rewrite, delete old card files, keywords.
- [x] i18n en/fr.
- [x] Tests: service listing (fit, tools, cap, not running); manager choices (gate at 15/16 GB, current not listed) and set (no write on current/ineligible, write once otherwise); handlers; panel (sentence, model line, picker gate, pick saves + applies status, failure reverts, statement states hide picker and link, guide open/Back); contract cases; e2e spec rewritten.
- [x] `deferred-work.md` -- new entries only in DW-1210..1219 if needed (none needed).

**Acceptance Criteria:**

- Given Settings → AI, when it renders, then it shows the AD-29 status in one sentence, the model in use and the "Set up local AI" link, and no old Ollama, provider, bundled-model or hardware card.
- Given the model choice, when I pick the default, the 9b alternative (listed only at 16 GB or more) or an eligible installed model, then it is saved once as `ai.model`.
- Given `os_unsupported` or `below_memory_floor`, when Settings renders, then the guide's statement replaces the model line, picker and setup link.

## Implementation Notes

- `listUsableModels(exclude)` shares `usableModels()` with `findUsableModel` (fit ≤ half nominal memory, `tools`, ≤ `OLLAMA_MAX_SHOW_PROBES`); it returns `[]` with no network on `os_unsupported` / below the floor and never touches the status cache or listeners. The manager excludes the default and 9b tags before the probe cap, so the 9b can never appear as `installed` below 16 GB.
- `saveLocalModel` (setSetting → invalidate → reread) is shared by `adoptFoundLocalModel` and `setLocalModel`; a failed write returns the pre-write status.
- D2 is applied in the renderer (`toLocalModelOptions`, kind `current`, "(in use)"): main reports `current` separately and lists only selectable choices.
- The orphaned `settings.items.aiProviders.title` key was removed with `settings.aiProviders.ollama.*`.

## Spec Change Log

## Review Triage Log

| #   | Layer                       | Finding                                                                                                                                                                                                   | Verdict | Route / evidence                                                                                                                                                                  |
| --- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | blind, edge-case            | After a pick, the status-key effect's reload makes `select`'s reload stale; pick clears while `current` is old, so the old radio flickers back (also on a failed re-read, and a re-click is then a no-op) | medium  | patch: on success set `lastKeyRef` to the applied status key and `data.current` to the saved model before `applyStatus`; test added                                               |
| 2   | blind                       | 16 GB gate leaks: status read may find the 9b below 16 GB                                                                                                                                                 | low     | rejected: below 16 GB only an 8 GB Apple Silicon passes the floor, whose 4 GiB budget the 9b (~6.6 GB) never fits                                                                 |
| 3   | blind                       | A pick probes Ollama several times                                                                                                                                                                        | low     | rejected: loopback calls on a user click; caching choices adds state                                                                                                              |
| 4   | blind, edge-case            | Failed save / failed choices read show nothing; picker absent if the first read fails                                                                                                                     | low     | rejected: same stance as 91.9 #2; the state stays, the radios re-enable, Back re-reads                                                                                            |
| 5   | blind, edge-case            | Setup link hidden while the status is `null` (AC1)                                                                                                                                                        | low     | rejected: the frozen boundary says a `null` status shows only the title; `useLocalAIStatus` fills it on the next change event, and AC1 describes the section once a status exists |
| 6   | edge-case, verification-gap | Deep link in a statement state: Back finds no opener, focus drops to body                                                                                                                                 | low     | rejected: chat, palette and assistant-guide links hide the setup link in statement states, so the case needs a stale deep link; a fallback ref adds a parameter to 91.9's hook    |
| 7   | edge-case                   | Arrow keys in the native radio group save each step                                                                                                                                                       | low     | rejected: selection-follows-focus is the WAI-ARIA radio pattern; pending blocks further saves                                                                                     |
| 8   | edge-case                   | Two `onChange` before re-render send two saves                                                                                                                                                            | low     | rejected: a native radio fires one change per user action; main ignores the current model                                                                                         |
| 9   | edge-case                   | Picker lists at most 8 installed models                                                                                                                                                                   | low     | defer: DW-1210                                                                                                                                                                    |
| 10  | blind                       | `ai:setLocalModel` returns success when nothing was written                                                                                                                                               | low     | rejected: the returned fresh status is the answer, as for `adoptFoundLocalModel`                                                                                                  |
| 11  | blind                       | Choice types duplicated main/renderer                                                                                                                                                                     | low     | rejected: the renderer cannot import the service; `LocalAIStatus` follows the same mirror pattern, pinned by the contract test                                                    |
| 12  | blind                       | "Model in use" and checked radio differ by normalization                                                                                                                                                  | false   | both are `normalizeOllamaTag`'d in main (`evaluate`, `getLocalModelChoices`); the post-save window is closed by #1                                                                |
| 13  | blind                       | Missing hook / picker / e2e write-path tests                                                                                                                                                              | low     | rejected beyond #1 and #14: the panel tests drive the hook and picker through the real components                                                                                 |
| 14  | verification-gap            | Re-read on a model-only or version-only status change untested                                                                                                                                            | medium  | patch: two emissions added to the test                                                                                                                                            |
| 15  | blind                       | Tracker row left `in-progress`, spec file missing from branch                                                                                                                                             | false   | by workflow: both land and flip to done in the PR                                                                                                                                 |
| 16  | blind                       | `LocalAIStatusReader` name used by three interfaces                                                                                                                                                       | low     | rejected: pre-existing; this diff adds a member to the one it owns                                                                                                                |
| 17  | blind                       | Old `AIProvidersPanel` names and a needless `prettier-ignore`                                                                                                                                             | low     | patch for `prettier-ignore`; rename rejected (D1 keeps the id and 91.9 plumbing)                                                                                                  |

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run <touched test files> tests/unit/architecture/ipc-contract-integrity.test.ts tests/unit/contracts/ipc` -- expected: green
