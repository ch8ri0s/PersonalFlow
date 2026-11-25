---
title: 'Story 71.4 — Revoke a single agent without breaking the others (per-host matrix)'
type: 'feature'
created: '2026-11-25'
status: 'in-progress'
baseline_commit: 'ef3ed5e092841904c4dd80b1573c804d4b2498a3'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-71-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-71-3-approve-each-agent-the-first-time-it-connects.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/src/electron/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 71.3 gave each Assistant Host its own grant, but the app shows only the `legacy-unnamed` host, through three group switches. Nothing lists the other hosts, a pending or revoked host cannot be enabled, revoking a pending host writes nothing, and a revoke does not reach the host's live sessions.

**Approach:** Add a per-host matrix to the AI Agent Access panel (69.9), listing every known host from `agent_host_grants`:
- each host's state, with Enable or Revoke;
- per-tool mode (Off / Propose; Direct shown as not yet available until 79.2);
- the merge line (Off / Propose);
- redacted fields and Summaries Only;
- pending hosts with Enable and Ignore.

Every change goes through `AgentHostGrantService`, the single writer. A revoke also tells the ledger to `notify` that host's live sessions. The matrix replaces the interim `MCPPermissionToggles` (69.9 D3).

## Boundaries & Constraints

**Always:**
- **One writer, one gate.** `AgentHostGrantService` stays the single writer of grants and host `Consent`, and the hostGrantGate cache is still cleared through `onChange`. A change applies to the host's next call, with no restart (FR-11, FR-12).
- **Listing.** A new read-only `listGrants()` returns every `agent_host_grants` row whose `host_id` is a valid `AssistantHostId`, each in the existing `AgentHostGrantView` shape. It is served by a new channel, `kg:privacy:listAgentHostGrants`, which follows the IPC ritual. Tool modes stay an array: tool-keyed maps never cross the bridge.
- **Writes.**
  - Enable (from pending or revoked) uses the existing `kg:privacy:grantConsent` for `agent_host`.
  - Revoke uses `kg:privacy:revokeConsent`. After a successful revoke, the handler calls the ledger's `revokeHost(host_id)`, so live sessions get `notify` and their next call returns `CONSENT_REVOKED`.
  - Revoking a pending host records a revoked `Consent` instead of doing nothing.
  - Modes, merge line, redaction and Summaries Only go through `kg:privacy:updateAgentHostGrant`.
- **Display.**
  - Host labels come from a `hostId → i18n key` map. `legacy-unnamed` gets its own key, never a stored string.
  - Direct appears as a disabled option with "not yet available". `updateGrant` already refuses `direct`.
  - The only tools that will ever be Direct-eligible are `add-note` and `record-interaction` (AD-23, 2026-10-27).
- **Revoking one host leaves the others working** (test).
- **Audit.** Every change is audited as `consent_change`. The consent audit decoder learns the grant-change action the service already writes (today `update`) and decodes it into a readable entry, so history readers (71.6) stop seeing an unknown action.
- **Frontend rules.** `useTranslation()` en/fr for every string, `DialogDescription` on dialogs, `aria-label` on icon-only buttons, state never shown by colour alone, stable keys, and no new `check:components` violations. The matrix lives in new files.

**Decisions:**
- **Upgrade prompt dropped (Olivier, 2026-11-20, green field; recorded in 71.3).** The epic's "one-time prompt to rename or split *Unnamed host (before upgrade)*" has nothing to act on: no such grant exists. It is not built.
- **Ignore = revoke (Olivier, 2026-11-25).** Ignore on a pending host records a revoked `Consent` through the same path as Revoke. The host moves to the revoked rows, its calls get `CONSENT_REVOKED`, and Enable undoes it. No schema change.
- **Spec size:** keep whole (Olivier, 2026-11-25), one PR end to end.
- **Toggles replaced (69.9 D3).** `MCPPermissionToggles` and its group-switch path are removed. The `legacy-unnamed` host is a matrix row like any other. This also removes the 71.3 review issue where group switches overwrote per-tool modes.

**Never:**
- Direct mode (79.2), rate limits (71.8), the activity view (71.6), the first-call notice (71.9), or Sensitive toggles (72.1, done).
- A change to `hello`, the gate order, the grant schema or migration, or the audit row shape.
- Any write to `agent_host_grants` outside the service.

## I/O & Edge-Case Matrix

| Scenario | State | Action | Result |
|---|---|---|---|
| Open panel | three hosts: enabled, pending, revoked | open | three rows with state labels (not colour alone); the pending row shows Enable and Ignore |
| Enable pending | pending `codex-cli` | Enable | Consent granted; the next call runs; audited |
| Revoke enabled, live sessions | `cursor` with 2 sessions | Revoke | both sessions get `notify`; next call `CONSENT_REVOKED`; `claude-code` still runs |
| Revoke pending | pending | Revoke | revoked Consent recorded (no longer a no-op); state `revoked` |
| Re-enable revoked | revoked | Enable | state `enabled`; the next call runs |
| Change a tool mode | enabled | `add-contact` → Off | next call `TOOL_OFF`; other tools unchanged |
| Direct option | any write tool | open its mode select | Direct is disabled with "not yet available" |
| No hosts | empty table | open | empty-state text explains that hosts appear after their first call |
| Service unavailable | IPC error | open | error text, no matrix; no crash |

</frozen-after-approval>


## Code Map

- **Service:** `src/services/kg/privacy/AgentHostGrantService.ts`:
  - API: `getGrant` :136, `enableHost` :153, `revokeHost` :165, `updateGrant` :181 (refuses `direct`), private `toView` ~:372, `onChange` :119;
  - add `listGrants()` using `AgentHostGrantRepository.list()` (`src/repositories/AgentHostGrantRepository.ts:120`, unused today) and `toView`;
  - a revoke on a pending host must record the revoked Consent (today it is a no-op);
  - `ConsentService.revokeHostConsent` is at :518.
- **State:** `agentHostGrantState.ts` (`none` / `pending` / `enabled` / `revoked`).
- **Shared:** `src/shared/agentSurface/agentHostGrant.ts`: `WRITE_TOOL_MODES` :30, `MERGE_MODES` :36, `REDACTION_FIELDS` :44, `DEFAULT_REDACTED_FIELDS` :53, `TOOL_DEFAULT_OVERRIDES` :135, `TOGGLE_GROUPS` :184 (remove it with the toggles if nothing else uses it). `agentSurfaceTypes.ts:18-37` holds `ASSISTANT_HOST_IDS`, `LEGACY_UNNAMED_HOST_ID` and `isAssistantHostId`.
- **IPC:**
  - `privacyHandlers.ts`: `writeAgentHostConsent` :97-119 (add the ledger `revokeHost` after a successful revoke; import it from `'../../main/agentLedger'` under an alias such as `notifyLedgerHostRevoked`); get/update handlers :241-258 (the pattern for the new list handler).
  - Schema: `src/electron/validation/featureSchemas.ts` :139-160, :370.
  - The allowlist already covers the `kg:` prefix.
  - Update the snapshot `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap`.
- **Ledger:** `src/electron/main/agentLedger/agentLedgerLifecycle.ts:171` `revokeHost` (export in `index.ts:15`). Nothing calls it today. The cache is `src/electron/main/agentDispatcher/hostGrantSnapshots.ts:45-56` (keep).
- **Architecture test:** `tests/unit/architecture/agent-host-grants-single-writer.test.ts`:
  - `revokeHost` callers outside `agentLedger/` stay `privacyHandlers.ts` only (:145-170);
  - `loadState` callers are pinned (:176), so don't call `loadState` from handlers;
  - repository getter callers are pinned (:186).
- **Renderer:**
  - `src/renderer/src/components/settings/panels/MCPSettingsSection.tsx` (351 lines) renders `MCPPermissionToggles.tsx` (183 lines, to remove); `.parts.tsx` is 385 lines.
  - The new files (for example `AgentHostMatrix.tsx` plus parts) render in its place.
  - `privacyClient` lives in `src/renderer/src/ipc/clients.ts:757`; types in `operations/miscOperations.ts` (`AgentHostGrant` :139, `PrivacyOperations` :172-201), where `listAgentHostGrants` is added.
  - Primitives come from `src/renderer/src/ui/shadcn/` (select, switch, dialog, alert-dialog, checkbox, badge).
  - i18n goes under `settings.integrations.mcp.*` in `src/renderer/src/i18n/locales/{en,fr}.json`.
- **Audit decoder:** the consent-audit decoder that reads `consent_change` metadata. Locate it from `ConsentService` audit writes and the history reader. Its action vocabulary gains the grant-change action.
- **Tests:**
  - `tests/unit/handlers/privacyHandlers.test.ts`
  - `tests/unit/services/kg/privacy/AgentHostGrantService.test.ts`
  - `tests/unit/repositories/AgentHostGrantRepository.test.ts`
  - `tests/unit/electron/main/agentDispatcher/hostGrantGate.test.ts`
  - `tests/unit/renderer/components/settings/panels/MCPSettingsSection.test.tsx`, and `MCPPermissionToggles.test.tsx` (delete it with the component)
  - e2e: `tests/e2e/settings/settings-integrations-panel.spec.ts` (~:102)
- **Deferred items closed by this story** (`deferred-work.md`): :2925 (no enable path), :2934 (audit action vocabulary), :2952 (Ignore / revoke on a pending host).

## Tasks & Acceptance

**Execution:**
- [ ] `AgentHostGrantService.ts`, `privacyHandlers.ts`, `featureSchemas.ts` -- `listGrants()` and its channel; a pending-host revoke records the revoked Consent; ledger `revokeHost` after a successful revoke; Ignore = revoke.
- [ ] Consent audit decoder -- decode the grant-change action.
- [ ] `miscOperations.ts`, new `AgentHostMatrix*.tsx`, `MCPSettingsSection.tsx`, en/fr locales -- the matrix replaces `MCPPermissionToggles` (delete it and its test).
- [ ] Tests -- every I/O matrix row (service and handler level, plus renderer interaction tests); revoking one host leaves another working; ledger `notify` reaches only the revoked host's sessions; the architecture test still passes; the IPC snapshot is updated; e2e selector updated if needed; the three deferred-work entries are closed with pointers.

**Acceptance Criteria:**
- Given an enabled host with two live sessions, when it is revoked in the panel, then both sessions receive `notify` and their next call returns `CONSENT_REVOKED`, while another enabled host's calls still run.
- Given any change on the matrix, when it is saved, then it goes through `AgentHostGrantService` and appears in the audit as a decodable `consent_change`.

## Verification

**Commands:**
- `CI=true npx vitest run tests/unit/services/kg/privacy tests/unit/handlers/privacyHandlers.test.ts tests/unit/renderer/components/settings tests/unit/electron/main tests/unit/architecture tests/unit/repositories/AgentHostGrantRepository.test.ts` -- expected: green
- `npm run typecheck && npm run lint && npm run check:components && npm run check:circular` -- expected: clean
