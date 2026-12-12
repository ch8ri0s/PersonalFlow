---
title: 'Story 92.4: Pick an assistant in Settings'
type: 'feature'
created: '2026-12-08'
status: 'done'
baseline_commit: '808737e69a5ceac449c43bd8ed67f67aa63c83f1'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-92-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
final_revision: '01a6ddcd014cddaf6adc2c11d28489558b725324'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Users cannot see which assistants can connect to PersonalFLOW or what each needs (FR-L24). Settings only offers raw snippets and a grant matrix.

**Approach:** A reusable assistant guide built on the 90.7 `ChoiceRow` picker variant. It lists the 92.1 host-table rows for this platform plus "Other assistant", with a status and a "what it needs" line for each. It mounts in Settings → Integrations as an in-shell view (UX-DR11). Epic 93 mounts the same component at `/onboarding/assistant`.

## Boundaries & Constraints

**Always:**

- The named entries come from `ASSISTANT_HOST_TABLE` through a new read-only IPC `kg:settings:listAssistants`, never from a list in the renderer. Main returns rows for `process.platform` in snake_case: `{host_id, label_host_id, verification, registration: 'self'|'manual', entry_present: null}`. A platform with no table location returns `[]`.
- The status comes from a pure `deriveAssistantEntries({rows, grants})`: Connected > Manual setup > Not verified > Supported. Connected means an `enabled` grant on the row's `host_id` (`codex-cli` for ChatGPT) and `entry_present !== false`. "Other assistant" always comes last, with Not verified. Untested means `not-verified` or Other.
- Routing is pure data: Supported or Not verified → `confirm`; Manual or Other → `copyableSetup`; Connected → `result`.
- Strings live under `onboarding.assistant.*` (en and fr). The ChatGPT macOS "needs" line says the Free plan works. The Windows line states no plan.
- The "not tested" note is visible only on the focused or picked entry. Elsewhere it is `srOnly`, but always stays in `aria-describedby`. One `cannotConnect` line sits under the list.
- Footer (divider + Back) is sticky at the bottom; the focused entry calls `scrollIntoView({block:'nearest'})`. Title `h2`, `tabIndex=-1`, focused on open; Back restores Settings and focuses the opener.
- Leaving the guide without picking writes nothing.

**Never:** read or write assistant config files (92.3/AD-30); write consent (92.5); confirm dialog, copyable setup or result rows (92.5/92.6); edit `assistantHostTable.ts` or the 90.7 `setup/*` files; a new route.

**Decisions (made by the agent under the delegated build, 2026-12-08):**

- D1. In Settings, every pick opens the existing AI Agent Access snippet area (today's real connect path, which writes nothing): back to Settings with the snippet section scrolled into view and focused. The route value is still computed and passed out, ready for 92.5/92.6.
- D2. `entry_present` is always `null` until 92.3's file check exists. Until then an enabled grant alone counts as Connected.
- D3. No table row is `manual` today: every row with a location returns `self`. A fixture row covers "Manual setup wins over Not verified".
- D4. Linux shows only "Other assistant".

## I/O & Edge-Case Matrix

| Scenario                | Input / State                     | Expected Output / Behavior                                                          | Error Handling                        |
| ----------------------- | --------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------- |
| macOS, no grants        | darwin rows verified              | Claude Desktop Supported; ChatGPT desktop Supported (Free plan); Other Not verified | N/A                                   |
| Windows                 | win32 rows not-verified           | both named Not verified, note on focus; ChatGPT line has no plan wording            | N/A                                   |
| Connected               | `codex-cli` grant enabled         | ChatGPT desktop Connected, route `result`                                           | pending/revoked grant → not Connected |
| Manual + untested       | fixture row manual + not-verified | status Manual setup, detail adds copy-in line, note kept                            | N/A                                   |
| Linux                   | `[]` rows                         | only Other + cannot-connect line                                                    | N/A                                   |
| IPC or grant read fails | error result                      | table rows still render; grant failure → no Connected                               | list failure → Other only             |

</frozen-after-approval>

## Code Map

- `src/electron/mcp/assistantHostTable.ts` -- `ASSISTANT_HOST_TABLE`, `resolveHostConfigLocation` (read-only; `isTablePlatform` is private, so use `row.platforms[platform]` guarded by `darwin|win32`).
- `src/electron/handlers/migrated/settingsHandlers.ts` -- add `kg:settings:listAssistants` next to `getDatabaseInfo` (rate limit 60/min, no service requirement). Put the pure row builder in a new `src/electron/mcp/assistantPickerRows.ts` (`listAssistantPickerRows(platform)`).
- `src/electron/validation/settingsSchemas.ts` -- empty strict schema `listAssistants`.
- `src/renderer/src/ipc/operations/settingsOperations.ts` -- `AssistantPickerRow` type + `listAssistants` op (the settings client is untransformed, so keep snake_case).
- `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` -- update for the new channel.
- `src/renderer/src/hooks/privacy/useAgentHostGrants.ts` -- read-only grants source (`grants`, `status`).
- `src/renderer/src/components/setup/` (90.7) -- `ChoiceList`, `ChoiceRow` (`variant="picker"`, `state="idle"`, `status={mark,words}`, `noteVisibility`), `setupText`, `setupCn`.
- NEW `src/renderer/src/components/assistant/` -- `assistantEntries.ts` (pure derive and route), `AssistantPicker.tsx` (list, focus tracking via `focusin`/`focusout` + `closest('li')`, cannot-connect line), `AssistantGuide.tsx` (title, lede, scroll list, sticky footer with Back), `useAssistantPickerData.ts` (IPC + grants).
- `src/renderer/src/components/settings/panels/IntegrationsPanel.tsx` + `MCPSettingsSection.tsx` / `.parts.tsx` -- "Pick an assistant" button in the AI Agent Access card; IntegrationsPanel swaps to the guide view; Back restores the panel. A pick (D1) scrolls to and focuses the snippet area (add an `id`/ref target with `tabIndex=-1`).
- `src/renderer/src/utils/platform.ts` -- renderer platform for the "needs" wording (UX-DR10).

## Tasks & Acceptance

**Execution:**

- [x] `src/electron/mcp/assistantPickerRows.ts` + handler + schema + operations + snapshot -- typed read-only channel built from the table.
- [x] `src/renderer/src/components/assistant/assistantEntries.ts` -- status precedence, untested flag, route, needs-key selection.
- [x] `AssistantPicker.tsx`, `AssistantGuide.tsx`, `useAssistantPickerData.ts` -- UI and data per the constraints.
- [x] Settings mount (IntegrationsPanel, MCPSettingsSection) -- open, Back, D1 pick target.
- [x] `src/renderer/src/i18n/locales/{en,fr}.json` -- `onboarding.assistant.{title,lede,back,other,statuses.*,needs.*,manualSetupDetail,notTested,cannotConnect,open}` plus the Settings button label.
- [x] Tests: `tests/unit/electron/mcp/assistantPickerRows.test.ts` (darwin/win32/linux pinned), handler test, `tests/unit/components/assistant/assistantEntries.test.ts` (matrix), `AssistantPicker.test.tsx` / `AssistantGuide.test.tsx` (order, statuses, note visible only on focus/pick and always in describedby, scrollIntoView on focus, footer outside the list, title focused, Back, zero settings/privacy writes on open→Back), IntegrationsPanel/MCP section test for open and D1.

**Acceptance Criteria:**

- Given Settings → Integrations, when "Pick an assistant" is activated, then the guide shows Claude Desktop, ChatGPT desktop, then "Other assistant" last, each with a status and a "needs" line, and focus is on its title.
- Given an untested entry, when it is focused, then its "not tested" note becomes visible and the other notes stay sr-only.
- Given the guide, when the user presses Back without picking, then Settings returns, no write IPC ran, and focus is on the opener.

## Implementation Notes

- New channel `kg:settings:listAssistants` lives in the existing settings handler group (no new registerHandlers entry); rows are built by `listAssistantPickerRows(platform)` in `src/electron/mcp/assistantPickerRows.ts`.
- The guide waits for both the rows and the grants before rendering, so a Connected entry never flashes as Supported.
- IntegrationsPanel keeps the panel mounted but `hidden` while the guide shows (`useAssistantGuideView.tsx`), so Back keeps panel state and focus returns to the opener. Most of the IntegrationsPanel diff is re-indentation (`git diff -w`).
- The Settings button reuses `onboarding.assistant.open`. The ChatGPT entry name comes from the existing host label key (`ChatGPT Desktop`).
- `npm run typecheck:renderer` fails locally only on `better-sqlite3-multiple-ciphers` typings resolved from the outer checkout's `node_modules` (environment, not this change); main typecheck passes.
- Not checked by hand: 716px window in en/fr (jsdom proves structure only).

## Spec Change Log

## Review Triage Log

| #   | Layer            | Finding                                                                  | Verdict | Route / evidence                                                                                       |
| --- | ---------------- | ------------------------------------------------------------------------ | ------- | ------------------------------------------------------------------------------------------------------ |
| 1   | blind            | Every pick goes to the same snippet area; entry/route unused             | false   | Intended: decision D1 sends every pick to the snippet area; route is passed out for 92.5/92.6          |
| 2   | blind            | Lede "Nothing changes until you confirm" promises a missing confirm step | medium  | patch: lede reworded (en, fr)                                                                          |
| 3   | blind            | Loading state renders an empty `aria-busy` block                         | low     | rejected: both reads are local IPC and settle in milliseconds; a loading UI adds a branch              |
| 4   | blind            | Escape does not go Back                                                  | low     | rejected: not an AC; Back button and Settings navigation remain                                        |
| 5   | blind            | `registration` hard-coded `self` instead of a table field                | false   | Decision D3; editing 92.1's table is out of bounds; fixture covers Manual                              |
| 6   | blind            | Picker row type declared twice (main and renderer), can drift            | low     | patch: one shared type in `agentSurfaceTypes.ts`                                                       |
| 7   | blind            | Rows filtered by main platform, wording by renderer platform             | low     | rejected: preload always sets `window.electron.platform`; both read the same process platform          |
| 8   | blind            | Linux gives no reason the named assistants are missing                   | low     | rejected: Linux is not a target platform (D4)                                                          |
| 9   | blind            | `scroll-mb-[88px]` tied to this footer's height                          | low     | rejected: Epic 93 mounts its own footer and can adjust; adding a prop is new surface                   |
| 10  | blind            | "Back keeps panel state" untested                                        | low     | rejected: focus-return and zero-write tests cover the AC; state retention is a side effect of `hidden` |
| 11  | blind            | `manualSetupDetail` wording; no en/fr parity check for most keys         | false   | Wording follows UX-DR29 sample copy; the repo's locale-parity architecture test covers every key       |
| 12  | blind            | IntegrationsPanel fully re-indented                                      | low     | rejected: cosmetic; noted for reviewers (`git diff -w`)                                                |
| 13  | edge-case        | Mac Contacts welcome modal can open over the guide mid-connect           | low     | rejected: needs a connect in flight while opening the guide; modal remains usable and dismissible      |
| 14  | edge-case        | Duplicate `host_id` or `other` id breaks keys                            | false   | `assertOneIdPerConfigEntry` CI gate rejects duplicate ids; no table id is `other`                      |
| 15  | edge-case        | Malformed rows only checked with `Array.isArray`                         | false   | Rows come from our own typed main handler, not external input                                          |
| 16  | verification-gap | Grant-loading gate not pinned by a test                                  | medium  | patch: deferred-grants test added                                                                      |

## Design Notes

The picker is self-contained (props: `rows`, `grants`, `platform`, `onPick`, `labelledBy`) so Epic 93 can reuse it with its own footer. The 716px height and French wrapping are checked manually or via CDP. jsdom cannot prove layout, so the tests assert structure only.

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run tests/unit/components/assistant tests/unit/electron/mcp tests/unit/handlers/settingsHandlers.database.test.ts tests/unit/architecture/ipc-contract-integrity.test.ts <settings panel tests>` -- expected: green

**Manual checks:**

- 716px window, en and fr: footer stays in view, focused entry scrolls above it.
