---
title: 'Story 91.2: One status read with eight states'
type: 'feature'
created: '2026-12-08'
status: 'done'
baseline_commit: 'f4415437e30c93b9af6ee7833dd2ff9faff431df'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-91-context.md'
  - '{project-root}/src/electron/CLAUDE.md'
final_revision: 'a2e5fc0f432879cd84ecb7891ffeb1085cbeec9f'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Three places probe Ollama on their own (`OllamaProvider.isAvailable`, `ai:getOllamaStatus`, `hasOllamaFallback`), each only asking "does `/api/tags` answer". Nothing tells not-installed from not-running, an old Ollama, a missing model or a too-small machine, so capability reporting says chat works while every call fails (DW-395), and a natural-language query that hits the 120 s request timeout reports a parse error instead of "no provider".

**Approach:** One status read inside the AI port (`LocalAIStatusService`, owned by `AIProviderManager`) is the only Ollama prober and poller. It returns one of the eight FR-L18 states with the facts behind it. The renderer reads it through one typed IPC channel (with a recheck flag) and a change event. Capability reporting, the provider's availability and the fallback check derive from it. A failed or timed-out call after `ready` surfaces as the typed unavailable error and invalidates the cached status. `OLLAMA_HOST` is honoured only when loopback.

## Boundaries & Constraints

**Always:**

- States, evaluated in this order: `os_unsupported` (macOS < 14 = Darwin < 23, Windows < build 19045, any platform other than darwin/win32/linux) → `below_memory_floor` (no Ollama probe at all) → `/api/version` fails: `not_running` if Ollama is on disk, else `not_installed` → version < `OLLAMA_MIN_VERSION`: `ollama_outdated` → `/api/tags` has the resolved `ai.model`: `ready` → another installed model whose `/api/show` capabilities include `tools` and that fits memory: `other_model_available` (names it) → else `model_missing` (names the required tag).
- Memory floor: 8 GB on Apple Silicon (darwin with arm64 arch or an "Apple" CPU model, so Rosetta still counts), 16 GB elsewhere. Nominal memory = `Math.ceil(os.totalmem() / GiB)` (reported memory is always at or below installed: firmware and iGPU reservations), so 7.9 GiB passes an 8 GB floor and 7.0 GiB does not; 15.4 GiB passes a 16 GB floor and 15.0 GiB does not.
- A model "fits" when its `/api/tags` `size` is at most half the nominal memory (reproduces "9b only at 16 GB"). Candidates: `OLLAMA_ALTERNATIVE_MODEL` first, then the rest by name; at most 8 `/api/show` calls per read, sent in parallel. A bare tag without `:` matches `<name>:latest` in both the configured model and candidates. Every probe has a 2 s timeout; fetch is `globalThis.fetch` resolved at call time.
- When the previous state was `ready`, a failed `/api/version` is retried once before reporting `not_running`/`not_installed`.
- Install on disk: macOS `/Applications/Ollama.app`, `~/Applications/Ollama.app`, `/usr/local/bin/ollama`, `/opt/homebrew/bin/ollama`; Windows `%LOCALAPPDATA%\Programs\Ollama\ollama.exe`; Linux `/usr/local/bin/ollama`, `/usr/bin/ollama`; plus `ollama`(`.exe`) on any `PATH` entry.
- `ollamaConfig.ts` reads `OLLAMA_HOST` once at module load. Accepted hosts: `localhost`, `127.0.0.1`, `::1` (bare, `host:port`, `[::1]:port`, or with `http://`); port defaults to 11434. Anything else (including `0.0.0.0`, a LAN address, `https`, a path) is ignored, the base URL stays `http://127.0.0.1:11434`, and every status carries `host_override_ignored` with the reason. `[::1]` is added to `NetworkAllowlistService` (`local`) so the IPv6 loopback passes the guard.
- Status result (snake_case): `state`, `model` (in use when ready / required tag otherwise), `found_model` (only for `other_model_available`), `ollama_version`, `min_version`, `total_memory_gb`, `memory_floor_gb`, `base_url`, `host_override_ignored`, `checked_at`.
- Cached for the provider TTL; concurrent reads share one in-flight read; `recheck` forces a fresh read. A change of `state`, `model` or `found_model` emits a change event; main broadcasts it to the renderer.
- `OllamaProvider.run` maps its own timeout abort (only when its timeout signal fired, never a caller's abort) to `AIModeProviderUnavailableError('ollama','ollama_timeout')`; connection, timeout and model-missing failures invalidate the cached status. `NLQueryService` then returns `NO_PROVIDER`.
- `canChat`, `capabilities.chat/generate`, `OllamaProvider.isAvailable/getModelInfo.available` and the delete-local-model fallback check equal `state === 'ready'`, read from the cache (only a stale cache triggers a read; nothing but `recheck` forces one). The status service's background refresh is the only interval (`PROVIDER_RETRY_INTERVAL_MS`, `unref`'d, stopped in `cleanup`); the manager's periodic retry no longer touches Ollama. Embedding capability stays on Transformers health.
- New IPC: `ai:getLocalAIStatus` (`{ recheck?: boolean }`, rate limit 120/min so the 3 s recheck of 91.9/91.10 fits) and event `ai:localAIStatusChanged`; every mirror in one change (schema, handler, allowlist event, typed operations + event payload, contract snapshot, handler tests). The invoke result and the event payload reach the renderer in the same camelCase shape (typed client and event client both convert).

**Never:**

- No other code fetches Ollama: `hasOllamaFallback` and the `OllamaProvider.isAvailable` probe are removed. `ai:getOllamaStatus` stays only as a no-probe adapter over the status read (moved to `aiProviderHandlers`) so its two legacy Settings readers stay untouched; Story 91.3 owns those files in parallel and 91.10 deletes the panels and the channel.
- No UI, i18n status copy, 3 s renderer polling, "Use this model" action or setup guide (91.9/91.10); no starting Ollama; no pre-gating generation requests on the status; no bundled/cloud removal (91.3); no CI gate (91.11).

## I/O & Edge-Case Matrix

| Scenario                  | Input / State                                            | Expected Output / Behavior                                      | Error Handling |
| ------------------------- | -------------------------------------------------------- | --------------------------------------------------------------- | -------------- |
| Floor boundary            | Apple Silicon 7.9 / 7.0 GiB; Intel 15.4 / 15.0 GiB       | passes / `below_memory_floor` each                              | N/A            |
| Below floor, Ollama up    | Intel, 8 GiB, fake Ollama ready                          | `below_memory_floor`, no fetch                                  | N/A            |
| Other model               | default tag absent; `llama3.1:8b` has `tools`, fits      | `other_model_available`, `found_model='llama3.1:8b'`            | N/A            |
| Flap guard                | previous `ready`; version probe fails once then succeeds | `ready`                                                         | N/A            |
| NL query timeout          | request aborts at 120 s                                  | `NO_PROVIDER`, status invalidated                               | no parse error |
| `OLLAMA_HOST=192.168.1.5` | module load                                              | base URL default, `host_override_ignored.reason='not_loopback'` | N/A            |

</frozen-after-approval>

## Code Map

- `src/services/ai/ollamaConfig.ts` -- add `OLLAMA_HOST` resolution (`resolveOllamaBaseUrl(env)` pure + module-load constant), `OLLAMA_HOST_IGNORED`, memory floors, OS minimums, install paths stay in the status service.
- `src/services/ai/OllamaProvider.ts` -- delete `isAvailable` probe body (delegate to a status getter passed in options); map timeout; call `onUnavailable` hook to invalidate status.
- `src/services/ai/AIProviderManager.ts` -- own `LocalAIStatusService`; `getLocalAIStatus({recheck})`, `onLocalAIStatusChange(listener)`; `canChat`/`getCapabilities` from status; periodic retry no longer probes Ollama (status service refreshes on its own interval = `PROVIDER_RETRY_INTERVAL_MS`, stopped in `cleanup`).
- `src/services/ai/types.ts` -- add `'ollama_timeout'` reason; `LocalAIState` / `LocalAIStatus` types (or in the new service file, exported via `index.ts`).
- `src/electron/handlers/migrated/aiHandlers.ts:351-375` -- move `ai:getOllamaStatus` out (it has no manager). `aiProviderHandlers.ts:186-197,237-240` -- remove `hasOllamaFallback`, use `aiProviderManager.getLocalAIStatus()`; register `ai:getLocalAIStatus` and the `ai:getOllamaStatus` adapter (`installed`/`running` derived from the state; requires `aiProviderManager`).
- `src/electron/validation/intelligenceSchemas.ts:267` -- swap schema. `src/shared/ipcChannelAllowlist.ts:183` -- add event. `src/electron/initialization/intelligence-services.ts:92-103` -- subscribe and broadcast via `getMainWindow()` (pattern: `agentActivityBroadcast.ts`).
- Renderer: `ipc/operations/intelligenceOperations.ts:335` (op + typed camelCase result), `ipc/events/aiEvents.ts` (payload). Do NOT touch `useAIProvidersPanel.ts` / `HardwareProfileCard.tsx` / `AIProvidersPanel*` (Story 91.3 files).
- `src/services/kg/privacy/NetworkAllowlistService.ts:148` + `en.json`/`fr.json` `privacy.allowlist.loopbackIpv6`.
- Tests to update: `tests/unit/handlers/aiHardwareHandlers.test.ts:350`, `aiHandlers.test.ts:57`, `AIProvidersPanel*.test.tsx`, `HardwareProfileCard.test.tsx`, `tests/unit/services/ai/AIProviderManager.capabilities.test.ts`, `OllamaProvider.test.ts`, `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap`. Fetch stub helper: `tests/helpers/ollamaFetchStub.ts`.

## Tasks & Acceptance

**Execution:**

- [x] `src/services/ai/ollamaConfig.ts` -- `OLLAMA_HOST` loopback parsing, floors, OS minimums -- one constant module.
- [x] `src/services/ai/LocalAIStatusService.ts` (new) -- the read, injectable `fetch`/`fs`/`os`/`env`/clock for tests, cache + in-flight dedupe + retry-once + change listeners + interval.
- [x] `src/services/ai/OllamaProvider.ts`, `AIProviderManager.ts`, `types.ts`, `index.ts` -- wire status, timeout mapping, invalidation, derived capabilities.
- [x] IPC mirrors (handlers, schema, allowlist, operations, events, snapshot, broadcast); `ai:getOllamaStatus` adapter.
- [x] `NetworkAllowlistService.ts` + locales -- `[::1]`.
- [x] Tests: `tests/unit/services/ai/LocalAIStatusService.test.ts` (one per state against a fake Ollama, floor boundary, retry-once, below-floor-skips-probe, other-model fit/tools filter), `ollamaConfig` `OLLAMA_HOST` cases, provider timeout → `ollama_timeout` + invalidation, NL query timeout → `NO_PROVIDER`, capabilities from status, handler channel + recheck, updated suites.

**Acceptance Criteria:**

- Given the source tree, when grepping `src` for `/api/tags`, `/api/version`, `/api/show`, then only `LocalAIStatusService.ts` matches (generation goes through `ai-sdk-ollama` in `OllamaProvider`).
- Given a status change, when the cache refreshes, then `ai:localAIStatusChanged` reaches the main window with the new status.
- Given Ollama running without `ai.model` pulled, when capabilities are read, then `chat` is false (DW-395 closed).

## Design Notes

- "Fits the memory floor" for a candidate model is this story's rule: `/api/tags` size <= half the nominal memory. Derived from the pinned tags: `qwen3.5:4b-q4_K_M` (~3.4 GB) fits 8 GB, `qwen3.5:9b-q4_K_M` (~6.6 GB) fits 16 GB but not 8 GB, matching the PRD's "9b at 16 GB or more". 91.6 may revisit it in the constant module.
- Check order puts the two terminal machine states first, so `below_memory_floor` holds "whatever Ollama's state" without touching the network.

## Implementation Notes

- The two local AI handlers live in `handlers/migrated/localAIStatusHandlers.ts`, registered from `registerAiProviderHandlers` (keeps `aiProviderHandlers.ts` under the 600-line lint cap and shrinks the overlap with Story 91.3). No new handler group in `registerHandlers.ts`.
- `AIProviderManager` takes an optional 4th constructor argument (`LocalAIStatusReader`) so tests inject a status; production builds `LocalAIStatusService`. `isProviderAvailable('ollama')` reads the status cache directly (no second TTL). `reloadMode()` invalidates the status (the cached one names the old `ai.model`).
- Active-provider selection (startup, periodic retry) reads only the last status (`getCachedStatus`) and re-runs on status change; `initialize()` starts the first read in the background, so startup never waits on Ollama.
- A failed generation call invalidates the status and starts one background (non-forced) read, so the change event reaches the renderer without waiting for the interval.
- `/api/version` answering but `/api/tags` failing reports `not_running` (not specified by the spec).
- Status nullables are `null` (not omitted) on the wire: `found_model`, `ollama_version`, `host_override_ignored`. `host_override_ignored` = `{ value, reason }`, reasons `not_loopback | unsupported_scheme | has_path | invalid_port | unparseable`.
- Renderer: a separate `localAIStatusEvents` client (prefix `ai`, `transformToCamelCase: true`); the existing `aiEvents` keeps its snake_case payloads.

## Spec Change Log

## Review Triage Log

Pass 1 (blind hunter BH, edge-case hunter EC, verification gap VG):

| #   | Finding                                                                                                                      | Verdict | Evidence                                                                                                                               | Route                                     |
| --- | ---------------------------------------------------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| 1   | BH1/EC1/EC2: invalidate() during an in-flight read is lost (stale cleared unconditionally; getStatus returns the older read) | medium  | `read()` set `stale=false` after any read; `onGenerationUnavailable` hit the in-flight read and `ready` stayed cached for the TTL      | patch (epoch counter, chain a fresh read) |
| 2   | BH2/EC12: legacy `ai:getOllamaStatus` reports installed=false on os_unsupported / below_memory_floor                         | low     | True, but local AI is unavailable there anyway; correcting it needs a probe outside the status read (frozen Never). Panels go in 91.10 | reject                                    |
| 3   | BH3: legacy channel errors without a manager                                                                                 | false   | Both readers use `result?.data?.running` / `result?.success` and fall back silently; the manager is always wired in production         | reject                                    |
| 4   | BH4: flap-guard retry is immediate; hung daemon ~8 s read                                                                    | low     | Retry-once is the spec rule; probes are bounded at 2 s each and the cache serves between reads                                         | reject                                    |
| 5   | BH5: `isLocalAIReady` duplicates `canChat()`                                                                                 | low     | Two copies of the readiness rule (handler + manager)                                                                                   | patch (direct deletion)                   |
| 6   | BH6/EC11: 8-probe cap can skip a usable 9th model                                                                            | low     | Cap is frozen intent (bounded cost); needs more than 8 fitting models with tools sorted late                                           | reject                                    |
| 7   | BH7: `ai.model` exempt from tools/size checks                                                                                | false   | Frozen intent: `ready` = resolved `ai.model` pulled; the user chose that model                                                         | reject                                    |
| 8   | BH8/EC8: `OLLAMA_HOST=0.0.0.0:<port>` probes the default port                                                                | low     | Frozen intent ignores non-loopback hosts; only custom ports break and the status says why                                              | defer (DW-721, product call)              |
| 9   | BH9/EC9: `0.0.0.0` dev builds / rc suffix vs min version                                                                     | low     | Developer-only builds; rc of the exact minimum is negligible                                                                           | reject                                    |
| 10  | BH10: renderer status type hand-copied                                                                                       | low     | Matches the repo's renderer-type pattern; no named caller diverges today                                                               | reject                                    |
| 11  | BH11/EC4: startup change event dropped before the window exists                                                              | low     | `getMainWindow()` null at first read; consumers must pull on mount                                                                     | patch (doc comments)                      |
| 12  | BH12: change detection ignores `ollama_version`                                                                              | low     | Upgrade while staying ready emits nothing                                                                                              | patch (one comparison)                    |
| 13  | BH13/EC13: `getModelInfo()` can trigger a status read                                                                        | low     | `getAIStatus()` already reads via `getCapabilities()`; no new stall                                                                    | reject                                    |
| 14  | BH14/EC5/EC6: last-resort fallback un-normalized model; memoryFacts can throw again                                          | low     | Direct corrections                                                                                                                     | patch                                     |
| 15  | BH15: tests miss version-ok/tags-fail, NaN size, invalidate-in-flight                                                        | low     | Branches unexercised                                                                                                                   | patch (tags-fail + in-flight tests)       |
| 16  | EC3: preferredProvider 'ollama' never reselected on change                                                                   | low     | Production always passes 'auto'                                                                                                        | reject                                    |
| 17  | EC7: cleanup() keeps listeners                                                                                               | low     | Cleanup runs at quit; reads stop with the interval                                                                                     | reject                                    |
| 18  | EC10: quoted Windows PATH entries missed                                                                                     | low     | Direct correction (strip quotes)                                                                                                       | patch                                     |
| 19  | VG1: startup promotion to 'ollama' via onChange unverified                                                                   | medium  | Pre-verified by VG                                                                                                                     | patch (test)                              |
| 20  | VG2: initialize() start()/first read unverified                                                                              | medium  | Pre-verified by VG                                                                                                                     | patch (test)                              |
| 21  | VG3: production broadcast wiring untested                                                                                    | medium  | Pre-verified; no renderer consumer until 91.9                                                                                          | defer (DW-722)                            |
| 22  | VG4: deleteLocalModel allowed path (ready) untested                                                                          | medium  | Pre-verified by VG                                                                                                                     | patch (test)                              |

Patches landed in `3cd222f52`; full verification re-run green (346 files, 5979 tests).

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run tests/unit/services/ai tests/unit/handlers tests/unit/electron tests/unit/architecture tests/unit/services/kg/intelligence tests/unit/services/kg/privacy tests/unit/components/settings/panels tests/unit/ipc tests/unit/shared` -- expected: green
- `grep -rnE "api/(tags|version|show)|11434" src --include=*.ts | grep -v test` -- expected: only `LocalAIStatusService.ts` and `ollamaConfig.ts`
