---
title: 'The assistant can tell me why it cannot reach PersonalFLOW'
type: 'feature'
created: '2026-12-11'
status: 'done'
baseline_commit: '4f5ec1b72b3510fc5e7cf35446d6819b31df0287'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-92-context.md'
  - '{project-root}/tests/CLAUDE.md'
final_revision: 'facddf6167bdfd33ced6b916f4c8b2bbd766b88e'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** FR-L30 needs every "cannot serve" case to reach the assistant as a short message that says what the user must do. Most of this already exists from Stories 70.5, 70.6 and 71.3: `start-personalflow`, the proxy refusals and the gate refusals. Four gaps remain:

- The ledger's mid-session revoke text ("Access for this assistant was turned off in PersonalFLOW.") does not say what to do.
- No test pins the three cases end to end through the real proxy.
- Nothing enforces "no network" on the proxy bundle.
- The Q3 ChatGPT check is not written into any release doc.

**Approach:** Pin and close the gaps; do not rebuild.

- Reuse the shared `CONSENT_REVOKED_MESSAGE`.
- Pin every relayable refusal in one table-driven unit test.
- Add the access-off and not-granted cases to the existing proxy-to-ledger e2e integration test.
- Make the proxy bundle check refuse network modules.
- Assert that the catalog has no bulk-export surface.
- Write the Q3 release smoke step, with its "not supported" fallback, into `docs/deployment-guide.md`.

## Boundaries & Constraints

**Always:**

- Refusal texts are static: no host, tool, path, stack or contact data.
- Proxy-side texts stay byte-for-byte: `PROXY_REFUSAL_MESSAGES` and `startPersonalflow.ts` `MCP_DISABLED_MESSAGE`. The committed skill embeds them.
- `start-personalflow` acts only on request. Its description says to call it only after a not-running answer **and** when the user asks to open the app (FR-L30 "at the user's request"). This description is proxy-side and not in the skill or the catalog snapshot.
- No contact data is served while the app is closed. The proxy bundle never carries a DB or service module (existing check).

**Never:**

- No new IPC channel, renderer string, migration or setting.
- Do not touch PR #1196's files: `src/mcp/skill/*`, `src/mcp/catalog/entries.ts`, `src/mcp/proxy/catalogSnapshot.json`, `src/mcp/plugins/contacts/tools/findContacts.ts`, `AgentReadService.ts`, `agentDispatcher.ts`, `dispatcherSeams.ts`.
- Stay out of `eslint.config.js`.
- Do not change AD-30's gate order (DW-1072 stands).

**Decisions (unattended run, recorded without the owner):**

- D1. Keep the two `MCP_DISABLED` texts, proxy and main/headless. Both say what to do, and unifying them would force a skill regeneration inside #1196's files. The test pins both.
- D2. "Short" means at most 240 characters on a single line.
- D3. `find-contacts` `limit` has no maximum. With a blank query, one call can return every in-scope contact up to the 1 MiB frame. This is not fixed here because the files belong to #1196. It is logged as DW-1190, and the bulk-export test exempts that tool by naming the DW.
- D4. The skill's "there is no approval prompt" sentence is stale since 92.7. Logged as DW-1191, because the skill files belong to #1196.
- D5. The Q3 release step is manual and is reported as not verified.

## I/O & Edge-Case Matrix

| Scenario                              | State                            | Assistant receives                                                                                 |
| ------------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------- |
| Access off                            | `mcp_enabled` false, app running | `MCP_DISABLED` + text naming Settings → Integrations → AI Agent Access                             |
| Not granted (unknown or pending host) | No grant for `--host`            | `HOST_NOT_ENABLED` + "enable it in Settings…"; a pending row is written (92.7)                     |
| Revoked mid-session                   | Ledger session revoked           | `CONSENT_REVOKED` + the shared text naming what to do (was: no action)                             |
| Not running                           | No descriptor/ledger             | `LEDGER_NOT_RUNNING` + "Open PersonalFLOW (or call start-personalflow)"; `tools/list` still served |
| Start while closed                    | `start-personalflow`, no ledger  | Static starting/unavailable text, never contact data                                               |

</frozen-after-approval>

## Code Map

- `src/mcp/proxy/startPersonalflow.ts`: `START_PERSONALFLOW_TOOL` description (user-request wording). Its message constants are unchanged.
- `src/mcp/proxy/toolRelay.ts`: `PROXY_REFUSAL_MESSAGES`. Read only, embedded in the skill.
- `src/mcp/hostGrantMessages.ts`: shared gate texts (`HOST_NOT_ENABLED`, `LEGACY_HOST_NO_GRANT`, `HOST_UNCONFIRMED`, `CONSENT_REVOKED`).
- `src/mcp/consent.ts`: main/headless `MCP_DISABLED_MESSAGE` and `MCP_ENABLED_UNREADABLE_MESSAGE`.
- `src/electron/main/agentLedger/ledgerConnection.ts`: local `CONSENT_REVOKED_MESSAGE` (line ~76) and `revokedResult()`, which has no `withAgentMarker`, unlike its siblings. `LEDGER_QUITTING_MESSAGE`.
- `scripts/check-mcp-proxy-bundle.cjs`: `FORBIDDEN_REQUIRES`. Today's bundle requires only `node:child_process|crypto|fs|net|path|process` plus ajv runtime; it has no `listen(`, `createServer` or `fetch(`.
- `tests/unit/mcp/proxy/bundleCheck.test.ts`: the bundle check cases.
- `tests/integration/mcp/proxyLedger.e2e.integration.test.ts`: the real bundle, ledger and dispatcher. The seed grants `claude-code` and sets `mcp_enabled` true.
- `tests/unit/electron/main/agentLedger/agentLedgerServer.test.ts:120`: already asserts that the ledger binds a path. Cite it; do not duplicate it.
- `src/shared/agentLedger/wire.ts`: `LEDGER_MAX_FRAME_BYTES` (1 MiB).

## Tasks & Acceptance

**Execution:**

- [x] `src/electron/main/agentLedger/ledgerConnection.ts`: drop the local `CONSENT_REVOKED_MESSAGE` and import it from `src/mcp/hostGrantMessages.ts`. Wrap `revokedResult()` in `withAgentMarker`, matching its siblings. A revoke mid-session then says what to do and carries the marker.
- [x] `src/mcp/hostGrantMessages.ts`: `CONSENT_REVOKED_MESSAGE` names where to re-enable (Settings → Integrations → AI Agent Access) and keeps "do not retry".
- [x] `src/mcp/proxy/startPersonalflow.ts`: the description says to call the tool only after a not-running answer when the user asks to open PersonalFLOW (FR-L30).
- [x] `scripts/check-mcp-proxy-bundle.cjs`: flag `http`, `https`, `http2`, `dgram` and `tls` (bare or `node:`) as "network module", plus output text containing `.listen(`, `createServer(` or a global `fetch(` (NFR-CF6). Add the cases in `bundleCheck.test.ts`.
- [x] `tests/unit/mcp/relayableRefusals.test.ts` (new): table-driven over every relayable refusal, grouped by FR-L30 case. Assert single line, at most 240 characters, an action phrase, and no path, stack or `{`. Drive each case through its real producer: the main gate (`createHostGrantGate`), the headless gate, the ledger refusal, the proxy relay with the ledger down, and `startPersonalflow`. With the ledger down, every snapshot tool answers `LEDGER_NOT_RUNNING` and never echoes its arguments.
- [x] `tests/unit/mcp/noBulkExport.test.ts` (new): no catalog tool name or description offers export, dump, backup or "all contacts". Every list-shaped tool declares a bound, with `find-contacts` exempt and the exemption naming DW-1190. `LEDGER_MAX_FRAME_BYTES` is 1 MiB.
- [x] `tests/integration/mcp/proxyLedger.e2e.integration.test.ts`: add two cases through the real proxy. Not granted: `--host codex-cli` gets `HOST_NOT_ENABLED` with the shared text. Access off: flip `mcp_enabled` false, expect `MCP_DISABLED` naming Settings, restore it in `finally`. Also: with the app down, `start-personalflow` under plain Node returns static text and no seeded name.
- [x] `docs/deployment-guide.md` §6: a "Release smoke test: assistants (manual, macOS)" step that adapts Q3 B1–B4 to the packaged app and states both fallbacks.
- [x] `_bmad-output/implementation-artifacts/deferred-work.md`: append DW-1190 and DW-1191 in a new section at the end.

**Acceptance Criteria:**

- Given each FR-L30 case, when the assistant calls a tool, then it receives the typed code and a short, static message naming the user's action, pinned by a unit test and, for all three cases, by the proxy e2e test.
- Given a proxy bundle that pulls in an HTTP, TLS or UDP module or a listener, when the bundle check runs, then it reports a "network module" violation.
- Given the release, when the smoke test runs, then `docs/deployment-guide.md` holds the ChatGPT step and the "listed as not supported" wording.

## Implementation Notes

- "Declares a bound" (noBulkExport): a list-shaped read tool is one with a `limit` or `page_size` argument; its bound is a JSON Schema `maximum` or a "max N" in that argument's description (the handlers clamp to it: `search-graph`, `query-entities`). Read tools with no count argument must be entity-scoped (a required argument) or listed with their bound (`crm-summary`, `find-duplicates` at 50 pairs).
- The relayable-refusal ledger cases bind a Unix socket in a mkdtemp directory, like `agentLedgerServer.test.ts`; a sandbox without local binding fails them with `listen EPERM`.
- In the e2e, the modern (`2026-07-28`) `_meta` also carries `serverInfo`, so the HOST_NOT_ENABLED case asserts `_meta.via` rather than the whole `_meta`.

## Spec Change Log

## Review Triage Log

| #   | Layer              | Finding                                                                                                                                        | Verdict     | Route                   | Evidence                                                                                                                                                                       |
| --- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | blind, edge, verif | `globalThis.fetch(` / `window.fetch(` pass the network check                                                                                   | low         | patch                   | The lookbehind skipped any `.fetch(`. Added an owner-object pattern and two test rows.                                                                                         |
| 2   | blind, edge, verif | `import("node:http")` and backtick requires pass                                                                                               | low         | patch                   | The regex matched only `require("…")`. It now matches `require` or `import` with any quote; two test rows added.                                                               |
| 3   | blind, edge        | `node:net` can dial a remote TCP host; `undici`/`ws` not listed                                                                                | low         | reject                  | `node:net` is the ledger transport. Telling a socket path from a host in minified text needs a parser. A bundled `undici` or `ws` pulls in `tls` or `http`, which are flagged. |
| 4   | edge               | `.listen(` or `fetch(` inside a comment or string makes a false positive                                                                       | maybe-false | reject                  | Today's real bundle passes (`bundleCheck.test.ts` builds it). If it ever trips, the build fails loudly; nothing ships wrong.                                                   |
| 5   | blind              | `LEDGER_NOT_RUNNING` and `LEDGER_QUITTING` texts say "(or call start-personalflow)", while the description now says only at the user's request | low         | defer (DW-1192)         | Real tension. The frozen constraint keeps the proxy texts byte-for-byte (the skill embeds them). The skill already says "offer to open the app".                               |
| 6   | blind              | The skill has no not-running guidance                                                                                                          | false       | reject                  | `SKILL.template.md:133` says "On `LEDGER_NOT_RUNNING`, offer to open the app with `start-personalflow`".                                                                       |
| 7   | blind, edge        | `noBulkExport` trusts a "max N" in a description without checking the handler clamps                                                           | low         | reject                  | The test documents that rule. A handler test per tool is more complexity than a guard test needs; `search-graph` and `query-entities` already clamp.                           |
| 8   | blind, edge        | `COUNT_ARGS` misses `max_results` / `top_k`; a required blank string counts as scoping; `exclusiveMaximum` not read                            | low         | reject                  | No catalog tool uses those shapes today. Widening the heuristics adds branches for cases nobody meets.                                                                         |
| 9   | edge               | The exemption comparison depends on order                                                                                                      | low         | patch                   | Now compares sorted lists.                                                                                                                                                     |
| 10  | blind, edge        | The e2e `MCP_DISABLED` case set the setting outside `try` and never checked the restore                                                        | low         | patch                   | Moved into `try`; the restore now asserts `success`.                                                                                                                           |
| 11  | blind              | The e2e leaves a pending `codex-cli` row                                                                                                       | false       | reject                  | No other case in the file uses `codex-cli` or counts grants.                                                                                                                   |
| 12  | edge               | 92.10 cases cascade if the 70.6 quit test fails before restarting the ledger                                                                   | low         | reject                  | Pre-existing structure. The cascade still points at the first failure.                                                                                                         |
| 13  | blind              | The table coverage check only checks its own labels; the ledger-side `PROTOCOL_MISMATCH` text is absent; `ACTION` accepts bare "try again"     | low         | reject                  | The proxy maps every ledger code to `PROXY_REFUSAL_MESSAGES`, and the table covers each of them. "Try again" is the action for a timeout.                                      |
| 14  | blind              | The smoke test's FR-L30 step has no checkbox and no check that tools answer after a start; the 92.7 approval prompt is not mentioned           | low         | patch                   | Added B5 with the after-start check, and the approval note at step 2.                                                                                                          |
| 15  | blind              | `sprint-status` row is `in-progress`; spec not in diff                                                                                         | false       | reject                  | Row and spec flip to `done` with the PR; the spec is committed with it.                                                                                                        |
| 16  | edge               | `relayableRefusals` quit-notice test can leave a drain unawaited if it throws early                                                            | maybe-false | reject                  | It would only be low (a hung test hits its timeout).                                                                                                                           |
| 17  | blind              | No test that the old revoke text is gone; `BULK_WORDING` skips argument descriptions                                                           | low         | reject                  | The constant is imported from one place and pinned by exact match; argument text is not where an export surface would be named.                                                |
| 18  | blind, edge        | `self.fetch(`, `fetch (` with whitespace and `new WebSocket(` pass the network check                                                           | low         | patch                   | The fetch rule now matches bare fetch or fetch on globalThis, window or self, with optional whitespace; a `new WebSocket(` rule was added; `client.fetch(` still passes.       |
| 19  | edge               | The no-echo loop sent the same four argument names to every tool                                                                               | medium      | patch                   | Each tool's arguments are now built from its own `inputSchema.properties`, every value set to the sentinel.                                                                    |
| 20  | blind, edge        | The relayable-refusals header claimed "every refusal"; the "covers every FR-L30 case" test was vacuous                                         | low         | patch                   | The header is narrowed to the cases covered and names the ones left out; the vacuous test is deleted.                                                                          |
| 21  | blind, edge        | Any required argument counted as entity scope, so a free-text `query` passed                                                                   | low         | patch                   | Scope now requires an id-shaped key (`id`, `*_id`, `*_ids`).                                                                                                                   |
| 22  | blind              | The skill's CONSENT_REVOKED and MCP_DISABLED paragraphs don't say where to re-enable                                                           | low         | defer (DW-1191 widened) | The skill files belong to PR #1196.                                                                                                                                            |
| 23  | blind              | "Not a release gate" contradicts the release-note fallback it forces                                                                           | low         | patch                   | Reworded: a failure changes the release notes and the picker, not whether the release ships.                                                                                   |

## Verification

**Commands:**

- `npx vitest run tests/unit/mcp tests/unit/electron/main/agentLedger`: expected to pass.
- `npx vitest run --project node-db tests/integration/mcp/proxyLedger.e2e.integration.test.ts`: expected to pass.
- `npm run typecheck && npm run lint`: expected to be clean.

**Manual checks:**

- The ChatGPT desktop Q3 run at release. Not verifiable in CI.
