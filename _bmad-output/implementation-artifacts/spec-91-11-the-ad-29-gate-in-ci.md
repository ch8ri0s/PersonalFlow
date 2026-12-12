---
title: 'Story 91.11: The AD-29 gate in CI'
type: 'chore'
created: '2026-12-11'
status: 'done'
baseline_commit: '4f5ec1b72b3510fc5e7cf35446d6819b31df0287'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-91-context.md'
  - '{project-root}/tests/CLAUDE.md'
final_revision: 'd129855f31c40c2483f5740ca053ba20b86bd347'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** AD-29 says one port talks to Ollama, but nothing stops a second path from coming back: a new `ollama` import, a `'text-generation'` pipeline or a hard-coded `11434` would pass CI today. Not every generation-dependent service is proven to degrade on a status other than `ready`.

**Approach:** One ESLint `no-restricted-syntax` gate over `src/**` (static, dynamic and `require` imports of `TextGenerationService`, `ai-sdk-ollama`, `ollama`, `@ai-sdk/*`; the `'text-generation'` literal; any `11434` literal), exempting only the port file that owns the client and the constant module. An architecture test pins the rule (fails if it is removed or loosened) and scans what ESLint does not lint. Add the missing not-ready tests.

## Boundaries & Constraints

**Always:**

- Exempt files: `src/services/ai/OllamaProvider.ts` (the only `ai-sdk-ollama` importer) and `src/services/ai/ollamaConfig.ts` (the only `11434`). `AIProviderManager.ts` is the port too but needs no exemption, so it gets none.
- Flat config replaces a rule key per file: the AD-29 selectors live in one const, spread into the renderer `window.kg` block too.
- Existing dev offenders on the bundled path 91.3 kept on purpose (`TransformersFacade.ts` import, `TransformersPipelineManager.ts` `'text-generation'`): one-line `eslint-disable-next-line` with the reason and DW id, mirrored in the scan's allowlist. The scan fails when an allowance no longer matches anything (stale allowances cannot linger). Never in `eslint-suppressions.json`.
- ADR-008 gets a gate row and a compatibility-layer row with the exit condition (AD-20).
- A not-ready test drives the one status read (or the readiness gate derived from it) to a state other than `ready`. A fake `available: false` or a thrown "unreachable" error alone does not count.

**Never:** delete the bundled generation code (Epic 94 / 91.6); retire the IPC channel `kg:intelligence:generateText`; touch 92.10's MCP files; settle DW-721 / DW-582 / DW-825 / DW-760.

**Decisions (agent, delegated build, 2026-12-11):**

- D1. Scope is shipped code: `src/**` and `extensions/**` (ts/tsx/js/mjs/cjs/mts/cts/json). Tests and fixtures are out: they pin the URL (27 `11434` fixtures), mock pipeline tasks and drive the bundled service for the 91.6 harness. `scripts/` is out too, except that the dead `scripts/download-gemma-model.mjs` (unreferenced; `npm run download-gemma` uses the `.cjs`) is deleted.
- D2. `no-restricted-syntax` rather than `no-restricted-imports`: one rule covers `import()`, `require()` and literals, and needs re-spreading into only one block instead of seven.

## I/O & Edge-Case Matrix

| Scenario          | Input / State                                                                                                     | Expected Output / Behavior             | Error Handling |
| ----------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------- | -------------- |
| New Ollama client | `import { Ollama } from 'ollama'` / `await import('ai-sdk-ollama')` / `require('@ai-sdk/openai')` in any src file | lint error AD-29                       | N/A            |
| Bundled generator | `import { TextGenerationService } from '…/TextGenerationService'`                                                 | lint error                             | N/A            |
| Pipeline task     | `pipeline('text-generation', …)`                                                                                  | lint error                             | N/A            |
| Port literal      | `11434`, `'http://127.0.0.1:11434'`, template with 11434                                                          | lint error                             | N/A            |
| Port / constants  | same code in `OllamaProvider.ts` / `ollamaConfig.ts`                                                              | no AD-29 error; other rules still fire | N/A            |
| Not linted file   | `.js`/`.cjs`/`.mjs`, preload, `extensions/**`                                                                     | architecture scan fails                | N/A            |
| Comment mention   | `TextGenerationService` in a doc comment                                                                          | allowed                                | N/A            |

</frozen-after-approval>

## Code Map

- `eslint.config.js` -- the `src/**` `node:` block (~324) and renderer `window.kg` block (~530, the only `no-restricted-syntax` today); global ignores (`**/*.js`, `scripts/`, `tests/`, preload).
- `tests/unit/architecture/services-no-electron-import.test.ts` -- `ESLint.lintText` pin pattern to copy. `_helpers/walkFiles.ts` -- fs walk that bypasses the fs mock.
- `src/services/kg/transformers/TransformersFacade.ts:40`, `src/services/kg/transformers/pipeline/TransformersPipelineManager.ts:201` -- allowances.
- `docs/architecture-decisions/ADR-008-architecture-governance.md` -- gate table, compatibility-layer table.
- AC2 coverage (real callers of the port, from grep of `generateText|generateObject|classifySender|extractEntities|analyzeForDuplication|chat` and the readiness helpers):

| Service                                                            | Test                                                                                                  | State                                 |          |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- | ------------------------------------- | -------- |
| Chat runtime (`ChatHandlerRuntime`)                                | `tests/unit/electron/handlers/chatHandlers.test.ts:179,633`                                           | `not_running`                         | existing |
| `ChatExtractionService` / `ChatEnhancedExtraction`                 | `tests/unit/services/kg/chat/ChatExtractionService.test.ts:481`, `ChatEnhancedExtraction.test.ts:188` | readiness false                       | existing |
| `NLQueryService`                                                   | `tests/unit/handlers/intelligenceNLQueryHandler.test.ts:265`, `NLQueryService.test.ts:554`            | not ready, read throws                | existing |
| `EntityExtractionService` + `LLMExtractionHelpers` (both paths)    | `tests/unit/services/kg/intelligence/EntityExtractionService.llm.test.ts:395`                         | `not_running`, read throws            | existing |
| `DuplicationIntelligenceService` (incl. `ai.useRegistryForDedup`)  | `DuplicationIntelligenceService.llm.test.ts:203`                                                      | 5 states + throw                      | existing |
| `OllamaPromptServices` (extraction, sender, dedup prompt services) | `tests/unit/services/ai/AIProviderManager.port.test.ts:147`                                           | `not_running`, `model_missing`, throw | existing |
| LinkedIn enrichment                                                | `enrichLinkedInProfile.localMode.test.ts:168`                                                         | real status read, Ollama down         | existing |
| `GmailScanLlmFallback`                                             | `tests/unit/plugins/gmail/services/GmailScanLlmFallback.test.ts`                                      | —                                     | **add**  |

## Tasks & Acceptance

**Execution:**

- [x] `eslint.config.js` -- `AD29_RESTRICTED_SYNTAX` const; `src/**` block (ignores exempt files and tests); spread into renderer block.
- [x] `TransformersFacade.ts`, `TransformersPipelineManager.ts` -- commented allowance (DW-1250).
- [x] `scripts/download-gemma-model.mjs` -- delete (D1).
- [x] `tests/unit/architecture/ad29-single-generation-port.test.ts` -- lintText probes for every banned form at a path in every block region; exempt files clean and keep other rules; tree scan with allowlist and stale-allowance check.
- [x] `tests/unit/plugins/gmail/services/GmailScanLlmFallback.test.ts` -- not-ready case over the real manager.
- [x] ADR-008 rows; `deferred-work.md` DW-1250..; tracker row and this spec → done in the PR.

**Acceptance Criteria:**

- Given code outside the port and the constant module, when CI runs, then it fails on the forbidden imports, the `'text-generation'` task and the `11434` literal (AD-20).
- Given each generation-dependent service, when tests run, then each has a test with status not `ready`.

## Implementation Notes

- The tree scan parses every shipped file with the TypeScript compiler (comments are not tokens), so it needs no comment stripping and covers files ESLint lints too; the exempt files are skipped whole, mirroring the ESLint `ignores`.
- esquery regexes cannot contain `/`, so `AD29_MODULE_REGEX` writes it as `\x2F`. `Literal[value=11434]` also catches `11_434`.
- Fixed in passing: the existing `setup()` helper in `GmailScanLlmFallback.test.ts` was typed `ReturnType<typeof vi.fn>` and failed `tsconfig.test.json`; it now takes `SenderClassifierPort['classifySender']`.

## Spec Change Log

## Review Triage Log

| #   | Layer            | Finding                                                                                                                                     | Verdict | Route / evidence                                                                                                        |
| --- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------- |
| 1   | blind            | `scripts/download-gemma-model.cjs` and `setup-enhanced-models.cjs` still build bundled generation pipelines, outside the scan               | low     | defer: D1 excludes `scripts/`; the `.cjs` feeds the nightly prompt eval until 91.6. Recorded in DW-1250                 |
| 2   | blind            | Only `'text-generation'` is banned; `'text2text-generation'` passes                                                                         | low     | patch: both task names banned in ESLint and the scan, with a probe                                                      |
| 3   | blind            | The two exemptions skip every AD-29 check, not only the one each file needs                                                                 | low     | rejected: the AC exempts "the port and the constant module" as files; per-check exemptions add a block per file         |
| 4   | blind            | `11434` substring matching flags look-alikes (`114345`)                                                                                     | low     | patch: digit-boundary match in both places, look-alikes in the allowed probe lines                                      |
| 5   | blind, edge-case | Lint probes sample block regions; a future block that forgets the spread drops the lint error; no probe in `hooks/` or `handlers/migrated/` | low     | patch: probes added for both; `calculateConfigForFile` over every file rejected, since the tree scan still fails closed |
| 6   | blind            | ESLint misses ``import(`ollama`)``; the scan catches it                                                                                     | low     | rejected: exotic, and the tree scan (CI-blocking) catches it                                                            |
| 7   | blind            | The Gmail fallback counts a call when the port refuses without generating                                                                   | low     | defer: existing behaviour on a path with no production caller; noted in DW-1251                                         |
| 8   | blind            | `statusReader as never` in the Gmail test                                                                                                   | low     | rejected: same pattern as `AIProviderManager.port.test.ts`                                                              |
| 9   | blind            | DW-1252 location list incomplete                                                                                                            | low     | patch: snapshot, types, tests added to the entry                                                                        |
| 10  | edge-case        | The Vercel `ai` SDK is not banned                                                                                                           | medium  | patch: `ai` and `ai/*` added to both module sets with a probe                                                           |
| 11  | edge-case        | Code can reach the bundled generator through `TransformersFacade.generateText` / `TransformersProvider.chat` without importing it           | low     | defer: the AC bans imports, not calls; deleting the delegates is part of DW-1250 (noted there)                          |
| 12  | edge-case        | `.swift` / `.html` / `.sh` under `src/` are not scanned                                                                                     | low     | rejected: none mentions 11434 (grep); the Swift helpers never talk to Ollama                                            |
| 13  | edge-case        | Scanner misses `` `text-generation${x}` `` heads and `/11434/` regex literals                                                               | low     | rejected: unlikely forms in non-linted files only                                                                       |
| 14  | edge-case        | Gmail test's `getStatus` assertion is vacuous (`initialize()` reads the status)                                                             | medium  | patch: `mockClear()` after `initialize()`                                                                               |
| 15  | edge-case        | Gmail test covers only three non-ready states                                                                                               | low     | patch: all seven non-ready states                                                                                       |
| 16  | edge-case        | Spec claims probes "in every block region"                                                                                                  | low     | patch: covered by #5                                                                                                    |
| 17  | verification-gap | No gaps found                                                                                                                               | —       | —                                                                                                                       |

## Verification

**Commands:**

- `npm run typecheck` -- no errors
- `npm run lint` -- no errors; red-check: a temporary offender makes it fail
- `npx vitest run tests/unit/architecture/ad29-single-generation-port.test.ts tests/unit/architecture/services-no-electron-import.test.ts tests/unit/plugins/gmail/services/GmailScanLlmFallback.test.ts` -- green
