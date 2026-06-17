# Story 46.8: Undo, Observation Provenance, and Audit Trail

Status: ready-for-dev

## Story

As a PersonalFLOW user,
I want to undo an approved email-metadata tag suggestion within a short window AND see the full provenance of any `tagged_with` edge that came from this workflow,
so that I can recover from mis-approvals quickly and trust the system over time as I see WHY each tag link exists.

**Epic context:** Story 46.8 is the **trust & recovery layer** that closes Epic 46. It wires together three concerns:

1. A 30-second post-approval Undo toast (frontend) that calls a new backend `kg:suggestion:undo` action which soft-deletes the just-created `tagged_with` relation(s) and reverts the suggestion from `approved` back to `pending`.
2. A provenance popover in the contact's network panel: any `tagged_with` relation with `source='email_metadata_v1'` gets a small "From email" badge; clicking it shows source plugin, supporting message count, truncated subject excerpts, approval timestamp + approver. Read-only — no body, no full thread.
3. Audit-log integration (Epic 40): every approval, dismissal, deferment, and undo flows through the existing `ai_suggestion_audit` table. A new filter `source='email_metadata_v1'` in the Audit Log view surfaces the full trail.

**Audience:** Cross-cutting. Backend adds the `undo` handler + the observation-write detail (already partially in 46.4/46.5 — finalized here). Frontend adds the toast + popover + audit filter chip.

**Privacy boundary:** Provenance display reuses the 80-char truncated subject excerpt rule from Story 46.6 (header-only, no body). The undo action does NOT delete observations — they remain as historical record per Knowledge Graph soft-delete discipline. Audit-log entries are append-only (project rule).

## Acceptance Criteria

1. **AC1 — 30-second Undo toast after approval.** Whenever the user approves an email-metadata suggestion (any of the three kinds: `tag_link`, `tag_link_cluster`, `tag_link_new_tag`) the renderer shows a toast with text "Tag link approved" + an "Undo" button. The toast persists for 30 seconds OR until the user clicks Undo OR another approval toast replaces it. Background dismissal does NOT cancel the undo window — only an explicit user click or the timer.

2. **AC2 — Undo IPC handler.** New IPC handler `kg:suggestion:undo` accepts `{ suggestionId: string, undoTokenExpiresAt: string (ISO-8601) }`. Backend verifies the token has not expired (server-side check, NOT trust the client). On valid undo:
   - Soft-delete the `tagged_with` relation(s) created by the approval (`is_current=0`, `valid_to=now`).
   - For cluster + new-tag approvals: revert ALL relations from the approval transaction atomically.
   - Revert the suggestion `status` from `approved` back to `pending`.
   - Write a new audit row with `action='undone'` (NEW action — see Task 1 for the enum extension).
   - For new-tag approvals: ALSO soft-delete the just-created `Tag` entity. (Confirms epic intent — the Tag was an artifact of the approval, not a pre-existing graph element.)
   - Emit `kg:change { entityType: 'relation', operation: 'deleted' }` + `kg:change { entityType: 'aiSuggestion', operation: 'updated' }` + (for new-tag case) `kg:change { entityType: 'entity', operation: 'deleted' }`.

3. **AC3 — Undo idempotency + window expiry handling.** Re-clicking Undo within the window is a no-op returning `{ ok: true, alreadyUndone: true }`. After the window (server's clock), the handler returns `{ ok: false, reason: 'window_expired' }` and does NOT soft-delete anything — the toast should have auto-dismissed by then but the server is the source of truth. The renderer surfaces a small error toast on `window_expired` (i18n key `suggestionsInbox.undo.windowExpired`).

4. **AC4 — Atomicity of undo transaction.** All deletes and the suggestion-status revert happen inside ONE SQLite transaction via the existing `TransactionManager`. Partial failure rolls back. `kg:change` broadcasts happen AFTER commit (per the established discipline).

5. **AC5 — Approval transaction tags written records with `source='email_metadata_v1'` observation.** Stories 46.4 and 46.5 already write source observations on each created `tagged_with` relation; Story 46.8 formalizes the OBSERVATION SHAPE so all three approval paths (single per-participant, cluster, new-tag) use the same structure:

   ```
   observation = {
     source: 'email_metadata_v1',
     source_message_ids: ['<gmail-msg-id>', ...],
     subject_excerpts: ['truncated...', ...] (max 5 entries, each ≤ 80 chars),
     approved_at: '<ISO-8601>',
     approved_by: '<userId or "default">',
     suggestion_id: '<the AISuggestion.id that produced this relation>'
   }
   ```

   Story 46.8 retrofits any inconsistency from 46.4/46.5 if their approval paths used a thinner shape. Verify and align.

6. **AC6 — Network panel "From email" badge.** Anywhere a `tagged_with` relation is rendered in the contact's network panel (search `src/renderer/src/components/intelligence/` and contact-detail components), if the relation carries `source='email_metadata_v1'` observation, render a small badge (i18n key `network.fromEmailBadge`) next to the relation row. Badge has tabIndex and is clickable.

7. **AC7 — Provenance popover.** Clicking the "From email" badge opens a popover (shadcn `<Popover>`) showing:
   - Source plugin name ("Gmail" / "Outlook" — title-cased from the `sourcePlugin` enum)
   - Supporting message count ("3 messages")
   - Up to 5 truncated subject excerpts as a bullet list
   - Approval timestamp (absolute date) + approver name
   - A link "View in audit log" that filters the audit log to this suggestion (Task 6)
     Popover is keyboard-navigable + dismissable with Escape per project a11y rules.

8. **AC8 — Audit Log filter for email-metadata source.** The existing Audit Log view (Epic 40) gets a new filter option `source='email_metadata_v1'`. Filter is exposed as a labeled select option or chip in the existing filter UI. Filtering surfaces every approval, dismissal, deferment, and undo from this workflow ordered by `created_at` descending. The existing audit row shape is reused — no new columns beyond Story 46.4's `payload_hash`.

9. **AC9 — Audit row shape.** Each `email_metadata_v1` audit row carries:
   - `suggestion_id`
   - `action: 'created' | 'approved' | 'dismissed' | 'deferred' | 'archived' | 'undone'`
   - `user_id` (when applicable)
   - `entity_id` (the resulting `tagged_with` relation ID for approvals; the new `Tag` entity ID for new-tag approvals; NULL for dismissals/defers)
   - `original_payload` (snapshot — already supported by the existing audit shape)
   - `payload_hash` (Story 46.4's column — populated for dismissals to enable the cooldown lookup; populated for undone rows to enable retroactive grouping)
   - `created_at`

10. **AC10 — Audit-action enum extension: `'undone'`.** The existing `AuditAction` type in `src/repositories/aiSuggestion/AISuggestion.types.ts` is `'created' | 'approved' | 'dismissed' | 'deferred' | 'archived' | 'entity_created'`. Extend with `'undone'`. Verify any switch/dispatch on this enum elsewhere and add the new branch (likely just the audit query renderer).

11. **AC11 — Export carries provenance observation.** When the user exports their graph (Epic 6 + Epic 10 — vCard / CSV / JSON), `tagged_with` relations carry the `source='email_metadata_v1'` observation in the exported form. Exports are self-describing. Verify the existing export code reads relation observations; if it only reads entity observations, extend.

12. **AC12 — Performance: provenance lookup ≤ 50ms p95 per contact.** When the network panel renders ≤ 200 `tagged_with` relations for a contact, the observation-fetch (one batched SQL using existing `ObservationRepository`) completes within 50ms. Bound applies on the dev-machine baseline. Existing observation lookups should already meet this; verify with an integration test.

## Tasks / Subtasks

- [ ] **Task 1 — `AuditAction` enum extension** (AC: 10)
  - [ ] 1.1 Open `src/repositories/aiSuggestion/AISuggestion.types.ts`. Extend `AuditAction` union with `| 'undone'`.
  - [ ] 1.2 Grep `'created' | 'approved'` across the codebase for related switches. Extend each with the new case (likely 1–3 sites).
  - [ ] 1.3 No DB migration — the column is `TEXT NULL` already.

- [ ] **Task 2 — Backend `undo` service method + handler** (AC: 2, 3, 4)
  - [ ] 2.1 New method `EmailMetadataTagWorkflow.undoSuggestion(suggestionId: string, undoTokenExpiresAt: string, userId?: string): Promise<{ ok: boolean; alreadyUndone?: boolean; reason?: 'window_expired' | 'not_approved' }>`.
  - [ ] 2.2 Server-side token check: parse `undoTokenExpiresAt` (ISO-8601), compare against `Date.now()`. The expiry MUST be ≤ approval timestamp + 30s — load the suggestion, find its most recent `approved` audit row, compute the bound. Reject if mismatch.
  - [ ] 2.3 Inside one transaction:
    - Load suggestion. If not `approved`, return `{ ok: false, reason: 'not_approved' }`. If most-recent audit action is already `'undone'`, return `{ ok: true, alreadyUndone: true }`.
    - Find the `tagged_with` relations created by this approval. Strategy: query `relations` joining the `observations` source observation that carries the `suggestion_id`. (This requires the AC5 observation shape to be in place — verify before testing.)
    - Soft-delete each relation: `UPDATE relations SET is_current=0, valid_to=? WHERE id=?`.
    - For `tag_link_new_tag` suggestions: also soft-delete the created `Tag` entity. Look up via the suggestion's payload `proposedNameHash` + the most-recent `entity_created` audit row.
    - Revert suggestion status: `UPDATE ai_suggestions SET status='pending', updated_at=? WHERE id=?`.
    - Insert audit row `action='undone'` with `entity_id = ARRAY of soft-deleted relation IDs` (stored as JSON in `original_payload`).
  - [ ] 2.4 After commit, emit the three `kg:change` events (AC2).
  - [ ] 2.5 IPC handler `kg:suggestion:undo` with Zod schema `{ suggestionId: string (UUID), undoTokenExpiresAt: string (ISO-8601) }`. Wraps the workflow method.

- [ ] **Task 3 — Approval-flow observation alignment** (AC: 5)
  - [ ] 3.1 Audit existing approval code from 46.4 + 46.5. If their observation writes don't include all AC5 fields, extend.
  - [ ] 3.2 Centralize via a helper `buildSourceObservation({ suggestionId, sourceMessageIds, subjectExcerpts, approvedAt, approvedBy }): Record<string, unknown>` in `src/services/kg/workflows/email-metadata/observationHelpers.ts`. All three approval paths use it.
  - [ ] 3.3 Subject excerpts arg is already truncated (the workflow uses Story 46.6's `truncateExcerpt` shape — backend port: replicate the same 80-char truncation rule, do NOT import the renderer util).

- [ ] **Task 4 — Renderer undo toast** (AC: 1, 3)
  - [ ] 4.1 Hook into the existing approval success path in `useSuggestionsInbox.ts` (or wherever approval is dispatched). On successful approval for any email-metadata suggestion, dispatch a toast with an "Undo" action.
  - [ ] 4.2 Toast lifecycle: shadcn or sonner toast (verify which the project uses) with 30s duration. The action button calls `undoSuggestion(suggestionId, undoTokenExpiresAt)`.
  - [ ] 4.3 `undoTokenExpiresAt` = `new Date(Date.now() + 30 * 1000).toISOString()`. Sent to the backend.
  - [ ] 4.4 On undo success: success toast "Tag link undone". On expiry-from-server: error toast (AC3). On any other failure: generic error toast.
  - [ ] 4.5 Toast does NOT render for non-email-metadata approvals — gate on `source_context === 'email_metadata_v1'`.

- [ ] **Task 5 — "From email" badge + provenance popover** (AC: 6, 7, 12)
  - [ ] 5.1 Find the network-panel relation row component (search `src/renderer/src/components/` for `NetworkPanel`, `RelationsList`, `TaggedWithRow`).
  - [ ] 5.2 For each `tagged_with` relation, fetch the observation list via the existing observation client/hook. If any observation has `source: 'email_metadata_v1'`, render the badge.
  - [ ] 5.3 Badge component: `src/renderer/src/components/intelligence/FromEmailBadge.tsx`. Uses shadcn `<Badge>` + `<Popover>`. tabIndex, aria-label, focus-trap inside popover.
  - [ ] 5.4 Popover content: `src/renderer/src/components/intelligence/EmailMetadataProvenancePopover.tsx`. Renders the five fields from AC7. "View in audit log" link uses the project's router to navigate to the audit page with a query param `?source=email_metadata_v1&suggestion_id=<id>`.
  - [ ] 5.5 Observation fetch: prefer a batched call at the network panel level (one query for all relations) over per-relation calls. Use the existing observation hooks.

- [ ] **Task 6 — Audit log filter** (AC: 8, 9)
  - [ ] 6.1 Find the Audit Log page (search `src/renderer/src/pages/` or `src/renderer/src/components/AuditLog/`).
  - [ ] 6.2 Add a filter option for `source='email_metadata_v1'`. If the filter UI is select-based, add an option labeled i18n key `auditLog.filters.emailMetadata`. If chip-based, add a chip.
  - [ ] 6.3 The audit query (verify via the existing audit-log hook) should accept a `source` filter. If not, extend the query.
  - [ ] 6.4 Filter persists in URL query params so the provenance popover's "View in audit log" link works (AC7).

- [ ] **Task 7 — Export integration** (AC: 11)
  - [ ] 7.1 Verify the existing graph export reads relation observations. If yes, no work needed. If no, extend the export code to include observations on each exported relation.
  - [ ] 7.2 Format-specific: vCard typically can't carry rich relation observations — export them in a custom X-PF-\* extension OR skip and just include the relation. CSV: add columns for `tag_source`, `tag_source_message_count` etc. JSON: include the full observation object.
  - [ ] 7.3 Document the export shape change in a one-liner in the export's top-of-file comment.

- [ ] **Task 8 — Unit + integration tests** (AC: all)
  - [ ] 8.1 `tests/unit/services/kg/workflows/email-metadata/undoSuggestion.test.ts` — 18 tests: undo a per-participant approval, undo a cluster approval (all relations reverted), undo a new-tag approval (Tag entity also soft-deleted), undo within window succeeds, undo outside window returns `window_expired`, undo on `pending` suggestion returns `not_approved`, double-undo is idempotent, audit row created with `action='undone'`, kg:change events emitted in correct order, transaction rolls back on mid-undo error, undo with mismatched expiry token rejected, undo preserves observations (soft-delete only, no observation cleanup).
  - [ ] 8.2 `tests/unit/renderer/components/intelligence/FromEmailBadge.test.tsx` — 6 tests: badge renders when source observation present, badge does NOT render when absent, popover opens on click, popover Escape dismisses, "View in audit log" link generates correct URL, keyboard activation (Space/Enter).
  - [ ] 8.3 `tests/unit/renderer/components/intelligence/EmailMetadataProvenancePopover.test.tsx` — 8 tests: all five field types render, message count formatted correctly (singular vs. plural), subject excerpts truncated, max 5 excerpts shown, "X messages" count even when excerpts capped at 5, approver name shown, approval date formatted in user locale, empty observations defensive fallback.
  - [ ] 8.4 `tests/integration/electron/email-metadata-undo.integration.test.ts` — 5 tests: seed an approved cluster, undo within window, verify relations soft-deleted + suggestion status='pending' + audit row written; new-tag undo soft-deletes the Tag entity; expired-window undo returns expected error; audit-log filter by `source='email_metadata_v1'` returns rows for this workflow only.
  - [ ] 8.5 Snapshot test of the audit row shape for each action type (created, approved, dismissed, deferred, undone, archived).

- [ ] **Task 9 — i18n keys + parity** (AC: 1, 3, 6, 7, 8)
  - [ ] 9.1 Add keys under `suggestionsInbox.undo.*`, `network.fromEmailBadge`, `network.provenancePopover.*`, `auditLog.filters.emailMetadata` to `en.json` and `fr.json`. Snapshot parity test if not already covered.

## Dev Notes

### Why server-side undo-window check is non-negotiable

Trust-the-client undo windows are spoofable. A renderer that sends `undoTokenExpiresAt: '2099-01-01'` should be rejected by the server. The server computes the bound from the approval audit row's `created_at + 30s` — that's the source of truth. The token in the request is documentation, not authorization.

### Why undo doesn't delete observations

PersonalFLOW's KG discipline (CLAUDE.md → Soft Delete): observations are immutable. The relation gets `is_current=0` and `valid_to=now`. The original `source='email_metadata_v1'` observation is preserved as a record of "this relation existed once with this provenance." Future audit queries can find soft-deleted relations and reconstruct the history.

### The Tag-entity soft-delete on new-tag undo

A `tag_link_new_tag` approval is unique: it creates both relations AND a new `Tag` entity. Undoing must roll back both. The Tag entity soft-delete uses the same `is_current=0` mechanism. If the user later re-creates the same tag name manually, that's a fresh entity — no automatic resurrection of the soft-deleted one (consistent with project soft-delete rules).

### Observation-shape alignment

Stories 46.4 and 46.5 wrote source observations as part of their approval transactions. Story 46.8 is the formal alignment pass: a centralized `buildSourceObservation` helper guarantees the same fields show up on every approval path. If any of 46.4/46.5's approval code wrote a thinner observation, this story refactors it to the canonical shape.

### Provenance popover privacy

Same redaction rule as Story 46.6 — truncate at 80 chars per excerpt, max 5 excerpts shown. The popover is read-only. No link to "open the original email" — the workflow doesn't track that level of detail and shouldn't (privacy + simplicity).

### Audit Log integration with Epic 40

Epic 40 (Universal Audit Log) likely owns the audit-log page. Story 46.8's contribution is the new `source` filter option + the `'undone'` action being recognized as a renderable action with an appropriate icon/label. If Epic 40 is still in draft, fall back to the existing `AISuggestionAuditRepository` query path — the audit data is already there even without a dedicated UI page.

### Library/version notes

- Toast library — confirm shadcn `useToast` or `sonner`. Most projects ship one or the other. Look at any existing toast usage in `useSuggestionsInbox.ts` to confirm.
- No new dependencies.

### Testing strategy

- The integration test is the highest-value test in this story — it exercises the full approval-undo round trip against a real SQLite DB and proves observation writes + soft-deletes + audit-row insertion are all consistent.
- Per-component renderer tests cover the UI surfaces.
- Snapshot the audit row shape per action type to catch accidental shape drift.

### What this story does NOT do

- ❌ No bulk-undo (undo only single approvals at a time — the toast pattern is single-suggestion).
- ❌ No undo-beyond-30s (a "restore from audit log" workflow is a future story, not Epic 46).
- ❌ No telemetry events — defer to a generic audit-log telemetry follow-up.
- ❌ No changes to other AI suggestion sources (Gmail companies, duplicates) — those have their own flows.

### Project Structure Notes

Files to CREATE:

- `src/services/kg/workflows/email-metadata/observationHelpers.ts`
- `src/renderer/src/components/intelligence/FromEmailBadge.tsx`
- `src/renderer/src/components/intelligence/EmailMetadataProvenancePopover.tsx`
- Tests across `tests/unit/services/`, `tests/unit/renderer/components/intelligence/`, `tests/integration/electron/`

Files to UPDATE:

- `src/repositories/aiSuggestion/AISuggestion.types.ts` — extend `AuditAction` with `'undone'`.
- `src/services/kg/workflows/EmailMetadataTagWorkflow.ts` — add `undoSuggestion`, centralize observation writes via the new helper.
- `src/electron/handlers/migrated/emailMetadataWorkflowHandlers.ts` — new `kg:suggestion:undo` handler.
- Three-mirror update for the new channel: preload allowlist, channelRegistry, securityConfig.
- Renderer toast wiring (existing approval success path in `useSuggestionsInbox.ts` or equivalent).
- Network-panel relation row component — render the badge.
- Audit Log page — new filter.
- Export code — observation pass-through.
- `src/renderer/src/i18n/locales/en.json` AND `fr.json` — new keys.

### Previous Story Intelligence

- Stories 46.4 + 46.5 wrote source observations during approval. Verify shape, extend if needed (AC5).
- The `payload_hash` column from Story 46.4 is used for the undone-row recording (AC9) for retroactive grouping by suggestion identity.
- The kg:change event discipline (entityType exact, operation exact) is enforced backend-side in every previous story — undo emits three events because three entity types changed.

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-46-email-metadata-tag-linking.md` § "Story 46.8"
- AI suggestion audit repo: `src/repositories/aiSuggestion/AISuggestionAuditRepository.ts`
- AI suggestion types (enum extension target): `src/repositories/aiSuggestion/AISuggestion.types.ts`
- Soft-delete discipline: CLAUDE.md → "Soft Delete"
- Universal audit log (Epic 40 — may be draft): `_bmad-output/planning-artifacts/epics/epic-40-universal-audit-log.md`
- Export code: search `src/electron/services/` for `export` / vCard / CSV
- MEMORY.md → "Backend mutations must broadcast kg:change to refresh live views"
- MEMORY.md → "kg:change payload field typos are silently discarded"
- MEMORY.md → "ServiceResult.data optional after success check" — undo's nested service calls need the standard guard pattern

## Open Questions for Architect

1. **30-second undo window — server clock vs. client clock.** Story chose server clock (computed from the approval audit row). Confirm this is acceptable — the alternative (trust client `undoTokenExpiresAt` after a signed-token check) is more flexible but adds crypto. Server-clock is simpler.
2. **Tag-entity soft-delete on new-tag undo** — does the existing `EntityService.deleteEntity` API soft-delete by default? Verify, otherwise we need to write the `is_current=0` update directly.
3. **Audit Log page status.** If Epic 40 is still in draft, where does the audit filter UI go? Possibly fold a minimal filter into the existing settings → audit / privacy view rather than waiting for Epic 40.
4. **Export shape for relation observations.** CSV column names? vCard X-PF-\* extensions? Confirm with the team that owns export.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
