---
title: 'Story 54.2 — Outlook contacts sync into the shared engine (per-folder Graph delta, manual Sync now)'
type: 'feature'
created: '2026-10-09'
status: 'done'
baseline_commit: 'f41f55a076bfa5de327e09ab61138293ce5a00cd'
route: 'dispatch'
review_loop_iteration: 2
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-54-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A connected Outlook account syncs nothing yet: there is no Graph client, sync connector or LocalStore. Outlook is therefore not a contact source, and the frozen engine's provider neutrality (ADR-E2) has never been tested against a real Graph connector.

**Approach:**

- An Outlook `SyncConnector` translates Microsoft Graph contact delta pages, one delta stream per contact folder, into the engine's `ConnectorEvent` stream.
- The host composes the frozen `SyncEngine` over the raw source-record layer and hands the plugin one run capability through `PluginContext`.
- The user runs a sync with "Sync now". After the first sync of an account, the existing dedup sweep runs once.

**Precedence:** this spec governs. It refines `54-2-per-folder-delta-sync-into-the-engine.md`, as corrected by Story 54.0 (`specs/012-sync-source-scoping/spec.md`) and the 54.1 owner decisions.

**Decisions (owner, 2026-10-09):**

- Automatic triggers (interval, app focus, auto-sync setting, progress event) are split out to deferred-work.
- Delete-synced-data was already split out at kickoff.
- Survivorship rank is `manual > apple_contacts > outlook > linkedin > gmail > unknown`.
- First-sync provisioning follows Apple parity, then runs the dedup sweep once. _(Superseded in part by the loop-2 decisions below.)_
- **Loop 2 (owner, 2026-10-09):**
  - New Outlook contacts are created **through the contact workflow** (`ContactCreationWorkflow.createContact`). Emails, phones and company therefore land as `has_email`/`has_phone`/`works_at` relations and show in the Contacts list, detail, search and Gmail matching. This is a create-time snapshot; later Outlook edits to those fields stay deferred.
  - Validator gaps (owner, 2026-10-09):
    - The contact form schema accepts `'outlook'` as a source.
    - Sync creates contacts that carry only one name (given name, surname or display name) through a caller opt-in (`allow_partial_name`); the both-names rule stays for every other caller.
    - A record with no name at all still fails as an item.
  - Entity reuse is by the **same Outlook record only** (immutable Graph id). There is no natural-key matching. Two different Outlook contacts that share a name or an email become two contacts, and the post-first-sync dedup sweep decides about real duplicates.

## Boundaries & Constraints

**Always:**

- **Engine frozen (ADR-E2):** no file under `src/services/kg/sync/**` changes. A gap is escalated, never forked.
- **Strict plugin boundary:**
  - No `src/services` or `src/repositories` import from `src/plugins/outlook/**`, type-only included.
  - `outlook-boundary.test.ts` gets no allow-list.
  - Engine types reach the plugin as type-only re-exports in `src/plugins/core/types.ts`.
  - The engine is composed host-side and injected as `ctx.contactSync`. The plugin never constructs a core service.
- **Source scoping (54.0):**
  - `connector = 'outlook'`; `source = 'outlook:<Graph user id>'`, taken from the entity's `user_id`.
  - One `sync_cursors` row per source. Its token is a versioned JSON object: one `deltaLink` per folder plus the folder-delta link.
  - Idents are Graph contact `id`s in a flat space. The folder id goes in `remoteRef` and the `changeKey` in `remoteVersion`.
- **Re-walk rule:** a `410` or `syncStateNotFound` from any folder, or a removed folder, makes that run re-walk every folder from empty with `isFullResync()` returning `true`.
- **Graph only:** `https://graph.microsoft.com/v1.0`, scope `Contacts.Read`.
  - `$select` is exactly `id,changeKey,parentFolderId,givenName,surname,displayName,emailAddresses,businessPhones,homePhones,mobilePhone,companyName,jobTitle`, the fields the Outlook consent manifest discloses.
  - The payload uses Apple's raw-record keys: `first_name`, `last_name`, `organization`, `job_title`, and `methods` entries `{method_type:'email'|'phone', value, label}`.
  - The payload carries no Graph metadata (`changeKey`, `parentFolderId`, `@odata.*`), because `contentHash` would treat it as content.
- **Tokens:** every token comes through `OutlookOAuthService.getValidAccessToken`.
  - A consent refusal returns a skip with reason `consent`, not an error.
  - `OAUTH_REAUTH_REQUIRED` sets the entity to `status:'error'` and returns a skip with reason `reauth`.
- **Graph client:** at most 4 requests in flight per account. Honour `Retry-After` on 429 and 503; otherwise use capped exponential backoff with jitter. Every request has a timeout. Sync is single-flight per account: a second "Sync now" awaits the run in flight.
- **Entity provisioning (loop 2):**
  1. Reuse the entity of this source's record for the same ident.
  2. Otherwise create the contact through the contact workflow, with `source:'outlook'`, names, company, job title, and every email and phone the workflow's validator accepts.
  3. A field the validator would reject is dropped, never the contact.
- **First-sync dedup:** run `DuplicateDetectionService.runHistoricalSweep()` once per source, after the first run of that source that saves a cursor and applies more than 0 changes.
  - Fire-and-forget, never blocking the sync result.
  - Skipped when a historical sweep is already active; never abort a sweep the user started.
- **Conventions:**
  - License headers: Commercial on `src/plugins/outlook/**`, EUPL-1.2 elsewhere.
  - snake_case IPC payloads; en and fr i18n; the a11y checklist.
  - New channels `outlook:sync` and `outlook:getSyncStatus`. The contract snapshot diff contains only `outlook:*`.

**Never:**

- No write-back:
  - `upload` and `deleteRemote` throw `NotSupportedInReadOnlyMode` with `TODO(Story 54.4)`.
  - No `Contacts.ReadWrite`.
  - The KG-edit source-record tap never writes an `outlook` record.
- No automatic triggers, auto-sync setting or progress push event (all deferred).
- No photos, and no resync hardening beyond the re-walk rule (Story 54.3). No webhooks, no EWS.
- No migration or new table; the story's `outlook_delta_tokens` is superseded by `sync_cursors`.
- No delete-synced-data control.
- No edits to the Gmail, LinkedIn, Apple or Calendar plugins.

## I/O & Edge-Case Matrix

| Scenario             | Input / State                                                            | Expected Output / Behavior                                                                                                                                                           | Error Handling                   |
| -------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| First sync           | Connected, consent, no cursor                                            | Walk `contactFolders/delta`, then each folder's `contacts/delta` to its `deltaLink`. Records go to `source:'outlook:<uid>'`. Cursor saved; one `kg:change`; dedup sweep starts once. | —                                |
| Incremental          | Cursor present                                                           | Resume every folder from its link; apply changes only; no sweep                                                                                                                      | —                                |
| Replay               | Entity repeats across pages or folders                                   | Converges with zero extra writes                                                                                                                                                     | —                                |
| Removal              | `{id, "@removed":{…}}`                                                   | Tombstone (record kept, `provenance.deleted`)                                                                                                                                        | —                                |
| Folder move          | `@removed` in folder A, same id live in folder B, in one run             | One live record, no tombstone                                                                                                                                                        | —                                |
| Partial update       | Update entry missing selected props                                      | Refetch `/me/contacts/{id}?$select=…`                                                                                                                                                | 404 → treat as removed           |
| Token expired        | 410 / `syncStateNotFound`, any folder                                    | Full re-walk of all folders, `isFullResync()` true                                                                                                                                   | —                                |
| Throttled            | 429 or 503 with `Retry-After: 2`                                         | Wait, retry; at most 4 in flight                                                                                                                                                     | Exhausted → run fails, no cursor |
| Consent off          | Gate refuses                                                             | No Graph call; `{skipped:'consent'}`                                                                                                                                                 | —                                |
| Reauth               | Refresh returns `invalid_grant`                                          | Entity → `error`; `{skipped:'reauth'}`                                                                                                                                               | —                                |
| Not ready            | Unconfigured / not connected                                             | `{skipped:'not_connected'}`                                                                                                                                                          | —                                |
| Double click         | Sync now while running                                                   | Both callers get the same run's summary                                                                                                                                              | —                                |
| Account changed      | Entity `user_id` differs                                                 | New source `outlook:<new uid>`; old source untouched                                                                                                                                 | —                                |
| Mid-walk failure     | Network error                                                            | No cursor saved; next run resumes the old one                                                                                                                                        | —                                |
| Sweep busy           | Historical sweep active at first-sync end                                | Sweep skipped (logged)                                                                                                                                                               | —                                |
| Shared name or email | Two different Outlook contacts named "Marie Dupont", or sharing `info@…` | Two contacts; the dedup sweep may flag them                                                                                                                                          | —                                |
| Malformed field      | A phone or email the contact validator rejects                           | The contact is created without that field; the others are kept                                                                                                                       | Field dropped and logged         |
| Contact data shown   | A synced Outlook contact with email, phone and company                   | The Contacts list row shows its primary email, primary phone and current company (relation-backed)                                                                                   | —                                |

</frozen-after-approval>

## Code Map

- [spec-54-2-attempt-2.patch](spec-54-2-attempt-2.patch) — **starting point (loop 2).** This is run 1 plus every [L1] amendment, reviewed. It passed every gate and 10,257 tests, and applies cleanly to the baseline. `git apply` it, then make the **[L2]** changes in Tasks. Supersedes:
- [spec-54-2-attempt-1.patch](spec-54-2-attempt-1.patch) — _(superseded)_ run 1. It implements every task as first specified, passed typecheck, lint, the size/circular/i18n gates and 10,094 tests, and applies cleanly to the baseline. `git apply` it first, then make the loop-1 amendments in Tasks (marked **[L1]**). The Review Triage Log lists its verified defects.
- **Contact creation (loop 2):**
  - `src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow.ts:145-203` `createContact(options)`. It validates (`ValidationService.validateContactForm` → `validateContactFormData`, `src/services/kg/schemas/ContactValidationSchemas.ts:611`, with `allowPartialData:false` and the region rules), then inside an async `TransactionManager` transaction it dedups (skipped with `skip_deduplication:true`), creates the entity, generates dedupe keys and creates relations (`create_relations`).
  - Afterwards `runBackgroundDuplicateCheck` (:682) fires for EVERY created contact, whatever `skip_deduplication` says. Add an opt-out (e.g. `background_duplicate_check?: boolean`, default `true`) so sync does not queue N scans; the first-sync sweep covers dedup.
  - The create path also runs `sourceRecordTap`, which returns `null` for `outlook`, so no stray record is written.
  - Host access: `integration-services.ts:57-70,266` (`setContactWorkflowService` / lazy getter). Wire a provisioning port into `createContactSyncAccess` from the composition root; it resolves lazily because sync runs long after start-up.
- **Why relations:** the Contacts list reads `primary_email`/`primary_phone`/`current_company` only from relation-derived cache columns (`EntityCacheService.ts:121-171`, `ContactListService.ts:107-108`). Plain entity properties never appear there.
- **Microsoft Graph facts (verified against Microsoft Learn, 2026-10-09):**
  - Contact delta is documented only per folder: `GET /me/contactFolders/{id}/contacts/delta`. `/me/contacts/delta` works but is undocumented, and Microsoft staff advise against relying on it. `contactFolders/delta` and `/me/contactFolders` list the folders _inside_ the default Contacts folder, never the default folder itself.
  - The default folder's id: `GET /me/contacts?$top=1&$select=parentFolderId` (list contacts = the default folder). Fallback: the `parentFolderId` of a folder-delta entry whose parent is not itself a listed folder. An empty default folder with no child folders has nothing to sync; resolve again next run.
  - Contact ids change when a contact moves folders unless every request sends `Prefer: IdType="ImmutableId"` (immutable for the item's lifetime in that mailbox). Delta requests, link follow-ups and refetches all need it.
  - `GET /me/contacts/{id}` reads a contact in any folder.
- **Engine (read-only reference):**
  - `src/services/kg/sync/SyncConnector.types.ts:21-140` — `RawRecord`, `ConnectorEvent`, `SyncConnector`, `LocalStore`. The engine calls `listChanges()` with no argument, so the connector holds its start cursor.
  - `src/services/kg/sync/SyncEngine.ts:59-128,187-245`:
    - The engine throws when the LocalStore source and the connector source differ.
    - `newToken` is set only when `failed === 0`.
    - A full resync skips the remote StorageEmpty check and sweeps every unseen ident (`syncEngineState.ts:202-212`).
- **Composition precedent:** `src/plugins/apple-contacts/sync/composeAppleSyncEngine.ts`.
  - :160-276 — natural-key guard and resolver.
  - :323-445 — status repo, `PolicyDrivenConflictSink`, `SyncCursorStore` load and save-when-defined.
  - Plugin `index.ts:459-467` — the `kg:change` rule (`applied > 0` or auto-resolved). Do not edit.
- **LocalStore model:** `src/plugins/apple-contacts/sync/AppleLocalStore.ts:60-206` (`version = contentHash(payload)`; tombstone re-upserts with `provenance.deleted`). Raw-record keys come from `AppleSyncConnector.ts:160-175`; `ContactMethod` is defined at `src/types/database.ts:94`.
- **Repositories:**
  - `ContactSourceRecordRepository.ts:47-157,243-254` — `upsert(input, expectedConnector)` keyed `(source, remote_id)`; requires `entityId`.
  - `SyncCursorStore.ts:28-88` — `load`, `save`, `loadLastCompletedAt`.
- **Outlook as a connector and merge source:** `src/types/merge-source.ts:3-82`. Rank sites:
  - `candidateOrdering.ts:25-31`
  - `deduplication/config/defaults.ts:156-162` (+ `config/validators.ts:81-86`)
  - `SurvivorshipService.ts:74-76`
- **Conflict mapping:** `ConflictResolutionService.ts:137-144` maps `outlook:<uid>` automatically once the union includes `'outlook'`, with no edit there. `ConflictResolutionService.test.ts:84-88,349-365` assert that `'outlook:default'` is unmapped and must flip.
- **KG-edit tap:** `sourceRecordTap.ts:19-75` — `mapSourceToConnector('outlook')` must return `null`.
- **Plugin context:**
  - `src/plugins/core/types.ts:97-300`, `index.ts` — `PluginContext`; the `captureReconciler` injected-capability precedent is at :178-187, :291.
  - `src/electron/initialization/integration-services.ts:184-331` — host injection and `buildElectronContext`.
- **Dedup:**
  - `DuplicateDetectionService.runHistoricalSweep` (`DuplicateDetectionService.ts:554`) — whole KG; auto-merges ≥ 0.93 for pairs with disjoint connectors; review band → pending `duplicate_groups`.
  - `src/electron/handlers/migrated/dedupJobControllers.ts:27-44` — `beginDedupJob` aborts the active same-kind job, so add a read-only `isDedupJobActive(kind)`.
  - DI: `workflow-services.ts:183`, `serviceInitialization.ts:210`.
- **Outlook plugin (54.1):**
  - `OutlookOAuthService.getValidAccessToken` — consent-gated; reauth comes back as `error:'OAUTH_REAUTH_REQUIRED'` with no code.
  - `outlookOAuthEntities.ts` — `user_id`, `markError`.
  - `outlookHandlers.ts`, `index.ts` — the registration and rollback pattern.
  - `outlookOAuthHelpers.ts:142-159` — the timeout pattern.
- **Graph patterns to copy, not import:** `LinkedInDmaSnapshotClient.ts:282,402` (`Retry-After`) and `MicrosoftCalendarConnector.ts:279-336` (paging).
- **Contract:** `tests/unit/services/kg/sync/contract/graph-delta.contract.test.ts` with `fixtures/FakeGraphDeltaConnector.ts` (one source, many folders, flat idents). Mirror it as `apple-connector-engine.contract.test.ts` does.
- **Renderer:**
  - `IntegrationCard.tsx:259-262` renders `status.lastSync`. Map it in `integrationStatusChannels.ts:128-146` and `useOutlookIntegrationStatus.ts`. `useIntegrationStatus` is size-baselined and must not grow.
  - The panel slot is `IntegrationDetailDialog.tsx:305-310`. The dialog is at 394 of 400 warn lines: add the slot only.

## Tasks & Acceptance

**Execution:**

- [x] `merge-source.ts`, `candidateOrdering.ts`, `deduplication/config/defaults.ts` (+ validator), `SurvivorshipService.ts` -- add `outlook` and rank it after `apple_contacts` -- Outlook provenance.
- [x] `sourceRecordTap.ts` -- return `null` for `outlook` -- read-only v1.
- [x] `src/plugins/core/types.ts`, `index.ts` -- type-only re-exports (`SyncConnector`, `ConnectorEvent`, `RawRecord`, `SyncRunSummary`), plus `PluginContactSyncAccess { runSync({source, makeConnector(cursor)}), lastCompletedAt(source) }` and `contactSync: … | null` -- boundary bridge.
- [x] `src/services/kg/integrations/contactSync/` (new) -- `SourceRecordLocalStore` (takes connector and source), `createContactSyncEntityResolver`, and `createContactSyncAccess` -- host engine composition.
  - `createContactSyncAccess` composes the engine as Apple does.
  - It saves `newToken` only when it is defined.
  - It broadcasts `kg:change` using Apple's rule.
  - It calls `onFirstSync(source)` when the cursor was null before the run, a cursor was saved, and `applied > 0`.
- [x] `dedupJobControllers.ts`, `integration-services.ts` -- add `isDedupJobActive`; wire `contactSync` with an `onFirstSync` that runs the sweep under `beginDedupJob` / `endDedupJob` unless a sweep is active -- composition root.
- [x] `src/plugins/outlook/services/graph/OutlookGraphClient.ts` -- `getPaged`, `getContact`, the 4-slot limiter, retry/backoff, timeouts, `GraphGoneError` -- throttling.
- [x] `src/plugins/outlook/sync/outlookContactMapper.ts`, `OutlookSyncConnector.ts` -- folder enumeration, per-folder walk, token JSON, re-walk rule, netted removals, partial refetch, inert writes -- translator.
- [x] `src/plugins/outlook/sync/OutlookSyncRunner.ts`, `handlers/outlookHandlers.ts`, `index.ts` -- single-flight gate chain (configured → connected → token → `user_id`); `outlook:sync` (summary or skip) and `outlook:getSyncStatus` (`last_completed_at`, last counts, `in_progress`); lifecycle and rollback -- entry point.
- [x] `src/electron/handlers/securityConfig.ts`, contract snapshot -- audit `outlook:sync` -- IPC contract.
- [x] `src/renderer/src/components/settings/panels/OutlookSyncSection.tsx` (new), the dialog slot, `useOutlookIntegrationStatus.ts`, `integrationStatusChannels.ts`, en/fr -- Sync now (busy state), last sync, skip reasons -- UI.
- [x] Tests:
  - Graph client, mapper (`$select` equals the manifest fields; neutral projection), and connector (one test per matrix row).
  - The mirrored graph-delta contract on the real `SyncEngine`.
  - `SourceRecordLocalStore`, resolver, and composition (cursor rule, `onFirstSync` once, sweep skip).
  - Runner (coalescing), handlers, renderer section, tap, survivorship order.
- [x] **[L1]** `OutlookGraphClient.ts`, `OutlookSyncConnector.ts`, `tests/unit/plugins/outlook/sync/fakes/FakeGraphMailbox.ts` -- documented endpoints only: every folder, the default included, walks `/me/contactFolders/{id}/contacts/delta`. The default folder's id is resolved as in the Code Map facts and kept in the cursor (`default_folder_id`); the cursor's `folders` map is keyed by real folder ids. The fake rejects `/me/contacts/delta` -- no reliance on an undocumented route.
- [x] **[L1]** `OutlookGraphClient.ts` + the fake -- send `Prefer: IdType="ImmutableId"` on every request. The fake mints a new id on a folder move when the header is absent -- the folder-move matrix row must hold against real Graph semantics.
- [x] **[L1]** `OutlookGraphClient.ts` -- never retry before `Retry-After` elapses (no cap on it). When it exceeds 5 minutes, fail the run as throttled (no cursor) instead of waiting. A 2xx whose body cannot be read is a retryable failure. `getContact` answers `null` only on a real 404, and a refetched body without `id` is an error -- an unreadable response must never tombstone a live contact.
- [x] **[L1]** `outlookContactMapper.ts`, `OutlookSyncConnector.ts` -- an entry without `changeKey` counts as partial and is refetched. A refetch still without one fails that item; never emit an event with no `remoteVersion` (the engine would later read the record as never-present remotely and try to upload it).
- [x] **[L1]** `contactSyncEntityResolver.ts` -- validate the seeded email with the same zod `.email()` rule the Contact schema uses (drop an invalid seed; never fail the item for it), and truncate seeded names to the schema's maximum. The natural-key name index de-duplicates entity ids, so one entity's several records do not read as ambiguous.
- [x] **[L1]** `contactSyncWiring.ts` -- after the first-sync sweep, broadcast `kg:change` for contacts when it auto-merged or queued anything.
- [x] **[L1]** `useOutlookSync.ts`, `OutlookSyncSection.tsx`, en/fr -- reload the integration status after a `reauth` skip too, so the card stops claiming "connected". Drop the section's own last-sync line (the dialog's generic "Last synced" row shows it). Give `partial` `_one`/`_other` plural keys.
- [x] **[L1]** `deduplication/config/types.ts`, `OutlookConnector.ts` -- the `sourcePriority` `@default` doc lists `outlook`. `fetchData`'s message and the `TODO(Story 54.2)` notes point at `outlook:sync` -- stale developer docs.
- [x] **[L1]** Tests that pin what run 1 left unverified:
  - a first run that applies but saves no cursor does not start the sweep;
  - `ElectronAdapter` calls `setContactSyncSweepRunner` with the real duplicate-detection service;
  - the real `outlookClient` turns `outlook:getSyncStatus` / `outlook:sync` snake_case into camelCase;
  - a non-default folder's 410 during a full pass fails the run with no cursor saved;
  - `getStatus()` reports `in_progress: true` while a run is held open;
  - each [L1] behaviour above.

- [x] **[L2]** `contactSyncEntityResolver.ts`, `createContactSyncAccess.ts`, `contactSyncWiring.ts`, `ContactCreationWorkflow.ts` -- provision through the contact workflow:
  - Reuse only this source's record for the same ident; remove the email and name natural-key index entirely.
  - Otherwise call `createContact` with:
    - `contact_data` built from the payload: names, `company` ← `organization`, `job_title`, and every email/phone (the first is primary);
    - `source:'outlook'`;
    - `skip_deduplication:true`, `create_relations:true`, and the new `background_duplicate_check:false`.
  - Pre-check each email and phone with the validator's own rules and drop a rejected one (log the field name, never its value).
  - If the form still refuses, the item fails (retried, then quarantined) with the validator's reason logged.
  - Validator gaps found during loop 2 (owner-approved defaults):
    - Add `'outlook'` to `createContactFormSchema`'s `source` enum (`ContactValidationSchemas.ts:377`); otherwise every Outlook create fails.
    - Add `allow_partial_name?: boolean` (default `false`) to `ContactCreationWorkflowOptions`. It passes `allowPartialData` for the two name fields only, and sync sets it: under `allowPartialData:false` the form requires both names, so single-name contacts ("Mom", "Dentist") would otherwise fail every run and be quarantined.
    - Names stay capped at the schema's 100 characters.
  - Replace the `entityService.createEntity` seed path (`buildProvisionedContact`) -- relation-backed contact data, no cross-person merges.
- [x] **[L2]** Fold in the patch findings from the loop-1 review (see that triage section):
  - a test for an incremental-run 404 on a known folder (full re-walk; its contacts tombstoned);
  - a test that the completion is published even when the section unmounts mid-run;
  - assert `lastCompletedAt` is a valid ISO time that advances;
  - assert the wiring stamps `source:'outlook'`;
  - keep the "sign-in expired" explanation visible after the status reload (e.g. also raise it as a toast);
  - word the completed notice as changes, not "added or updated";
  - drop the unused `last_result` from `outlook:getSyncStatus`.
- [x] **[L2]** Read-back test with real migrations and the real `ContactCreationWorkflow`/entity services (an integration test if that is where real services run). One Outlook sync must yield a Contacts-list row with `primary_email`, `primary_phone` and `current_company`. Two different Outlook contacts sharing a name or an email must yield two contacts. A malformed phone must drop only that field -- the AC1 proof the mocked tests could not give.

**Acceptance Criteria:**

- Given a connected account with consent, when the user clicks Sync now, then Outlook contacts appear in Contacts (name, emails, phones, company, title), and the card shows the last sync time without a reload.
- Given the diff, when `git diff --stat origin/dev -- src/services/kg/sync` runs, then it is empty, and the Outlook connector passes the mirrored graph-delta matrix on the unmodified engine.
- Given the tree, when the outlook-boundary, types-purity, consent-single-writer and ipc-contract-integrity tests run, then they pass with no new allow-list, and the snapshot diff contains only `outlook:*`.

## Implementation Notes

- **Where things live.** Host composition: `src/services/kg/integrations/contactSync/` (`SourceRecordLocalStore`, `contactSyncEntityResolver`, `createContactSyncAccess`). Composition root: `src/electron/initialization/contactSyncWiring.ts` binds plugin name → connector (`outlook` → `outlook`; every other plugin gets `contactSync: null`) and owns the `kg:change` broadcast and the first-sync sweep. `integration-services.ts` only wires `contactSync`; `ElectronAdapter` hands the sweep its runner via `setContactSyncSweepRunner` because duplicate detection initializes after the plugins load.
- **Scope guard.** `runSync`/`lastCompletedAt` refuse any source not prefixed `<connector>:`, so a plugin can only write its own connector's raw records.
- **Provisioned Contact.** Apple parity for matching (same ident → natural key → create). The created Contact also seeds `company`, `job_title` and the first valid `email`/`phone`, because the read-time golden view only overlays raw-record keys and the AC requires emails, phones and company to show. These seeds are a create-time snapshot.
- **Resolver index.** Natural-key candidates are read once per run and extended with each resolved ident (a first sync of N contacts reads the table once instead of N times).
- **410 recovery.** Outlook re-walks inside the same run (re-walk rule) instead of failing and resyncing on the next run like the 53.3 fixture; ids the abandoned pass yielded live but the re-walk no longer lists are reported deleted. The mirrored contract (`tests/unit/plugins/outlook/sync/outlook-connector-engine.contract.test.ts`) documents both differences, including that a (production-impossible) local-only record is never swept and its upload is refused.
- **Display name.** When both `givenName` and `surname` are empty, `displayName` becomes `first_name` (the payload keeps Apple's keys only).
- **UI.** `OutlookSyncSection` brings its own separator so the dialog slot stays three lines (dialog stays under its 400-line cap). A completed run publishes to `outlookSyncCompletionStore`; `useOutlookIntegrationStatus` reloads and `fetchOutlookStatus` maps `last_completed_at` to `lastSync`.
- **Left as-is.** `OutlookConnector.fetchData` (connector-registry path) still returns `OUTLOOK_SYNC_UNAVAILABLE_ERROR` ("not available yet (Story 54.2)"); sync runs through `outlook:sync`, the file is outside this spec, and its test pins the text.
- **Residual.** A first run that applies changes but fails an item (no cursor), followed by a cursor-saving run that applies 0, never triggers the first-sync sweep. Not exercised against a live Graph tenant.
- **Loop 2 (2026-10-09).** Supersedes the "Provisioned Contact" and "Resolver index" bullets above. New contacts are created through `ContactCreationWorkflow.createContact` (relations; `'outlook'` form source; `allow_partial_name`; `background_duplicate_check`), and reuse is by this source's record for the same Graph id only. The natural-key index is gone. `spec-54-2-attempt-*.patch` are local planning artifacts, not committed.
- **Loop 1 (2026-10-09).** Review found two spec-level Graph gaps (undocumented default-folder delta route; no immutable ids). Run 1 was saved as `spec-54-2-attempt-1.patch` and reverted; re-derivation starts from that patch plus the **[L1]** tasks.

## Spec Change Log

### 2026-10-09 — Loop 1 (bad_spec: Graph request semantics)

- **Triggering findings:**
  - The default folder synced through `/me/contacts/delta`. That route works but is undocumented, and Microsoft staff advise against it (blind-hunter, medium).
  - No `Prefer: IdType="ImmutableId"` header was sent, so Graph re-ids a contact moved between folders and the folder-move matrix row cannot hold live. The test fake kept ids stable, encoding the wrong model (blind-hunter, medium).
  - The Code Map pinned neither point.
- **Amended:**
  - Code Map: the attempt patch as starting point, plus verified Graph facts.
  - Tasks: the **[L1]** items, which fold in every patch-routed finding below.
  - Design Notes: token example.
  - Verification: live-tenant manual checks.
- **Known-bad states avoided:**
  - sync of the default folder silently depending on an unsupported route;
  - tombstone and re-provision churn, or duplicate contacts, on every folder move;
  - early retries inside a Graph throttle window;
  - a live contact tombstoned by an unreadable response;
  - contacts quarantined forever over an email the regex accepts but zod rejects.
- **KEEP (worked in run 1; preserve through re-derivation; start from `spec-54-2-attempt-1.patch`):**
  - Host composition in `src/services/kg/integrations/contactSync/`:
    - the `<connector>:` scope guard;
    - `PolicyDrivenConflictSink` with an empty policy;
    - cursor saved only when the engine returns one;
    - Apple's `kg:change` rule;
    - fire-and-forget `onFirstSync`.
  - `contactSyncWiring.ts`: the plugin→connector map, the `setContactSyncSweepRunner` lazy hand-off, and the `isDedupJobActive` step-aside.
  - `OutlookGraphClient`: the 4-slot limiter, `toGraphUrl` root guard, `GraphGoneError` code family, and injectable fetch/sleep/random/timeout.
  - The connector:
    - versioned cursor parse/serialize;
    - `RewalkRequired`;
    - netted removals;
    - `yieldedLive` bookkeeping for an abandoned pass;
    - the full-pass 404 skip of a non-default folder;
    - concurrent partial refetch.
  - The mapper's `OUTLOOK_CONTACT_SELECT` and neutral projection.
  - Runner: single-flight, the gate chain, skip reasons, `markError` on reauth.
  - Renderer:
    - the live-region section;
    - joining a run already in flight;
    - `outlookClient` with `transformToCamelCase`;
    - the completion-store reload.
  - Tests: `FakeGraphMailbox`, the mirrored contract on the real engine, and the in-memory SQLite composition tests.

### 2026-10-09 — Loop 2 (intent_gap resolved by the owner)

- **Triggering findings (loop-1 review):**
  - AC1 failed in the real app: seeded properties never reach the relation-backed Contacts list.
  - Apple-parity natural-key reuse merged distinct Outlook people.
- **Owner decisions:** create through the contact workflow; reuse by Graph id only (recorded in the frozen block).
- **Amended:**
  - Frozen block: decisions, the provisioning rule, three matrix rows.
  - Code Map: the attempt-2 starting point, contact-creation facts.
  - Tasks: the **[L2]** items.
- **Known-bad states avoided:**
  - Outlook contacts showing names only;
  - two people fused into one contact with no review;
  - N background duplicate scans on a first sync;
  - a contact failing forever over one malformed phone.
- **KEEP:**
  - everything listed in the loop-1 KEEP, plus every [L1] behaviour in `spec-54-2-attempt-2.patch`: immutable ids, documented folder routes with default-folder resolution, uncapped `Retry-After` with the 5-minute fail-fast, unreadable-body retries, the `changeKey` guard, the post-sweep `kg:change`, the reauth reload, plural keys, and the camelCase/wiring/`in_progress` pins;
  - the `FakeGraphMailbox` HTTP-level fake with its id-on-move model.

## Review Triage Log

### 2026-10-09 — Review pass (run 1)

Reviewed the run-1 diff against `f41f55a076bfa5de327e09ab61138293ce5a00cd` with three layers (blind-hunter, edge-case-hunter, verification-gap), plus a peer handoff (`.scratch/HANDOFF-from-tiny-eagle-54-2-review-input.md`, treated as input and verified the same way). 2 bad_spec entries triggered loop 1. Patch-routed findings are folded into the **[L1]** tasks.

**bad_spec**

- `[medium]` `[bad_spec]` (blind-hunter) Default folder via `/me/contacts/delta`.
  - Microsoft Learn documents contact delta only per folder.
  - Microsoft staff (Q&A 1634378) confirm `/me/contacts/delta` works but is undocumented and advise using the documented route.
- `[medium]` `[bad_spec]` (blind-hunter ×2) No `Prefer: IdType="ImmutableId"`.
  - Microsoft Learn: by default a contact's id changes when it moves containers.
  - The client sends only Authorization and Accept, and `FakeGraphMailbox.move()` keeps the id.

**patch** (folded into [L1])

- `[medium]` (blind-hunter + edge-case-hunter) An unreadable 2xx refetch body tombstones a live contact. `attempt()` returns `readBody()` → null on parse failure, and `getContact` maps null to "removed" (`resolveEntry`).
- `[medium]` (blind-hunter) The seed `EMAIL_SHAPE` is weaker than the Contact schema's zod `.email()`, and names have a 100-character limit. `createEntity` then rejects the item on every run until it is quarantined.
- `[medium]` (blind-hunter) `Retry-After` is capped at `maxBackoffMs` (`Math.min`). This breaks the frozen "Honour `Retry-After`" rule by retrying inside the throttle window.
- `[medium]` (verification-gap) `setContactSyncSweepRunner` in `ElectronAdapter` is not pinned. Removing it keeps every test green, and the sweep then silently never runs.
- `[medium]` (verification-gap) The `outlookClient` camelCase transform is not pinned. Every consumer test mocks the client with camelCase data, yet the AC's "last sync" depends on the transform.
- `[medium]` (verification-gap) A 410 on a non-default folder during a full pass is not pinned. Narrowing `onFolderFailure` stays green and would silently drop the folder.
- `[low]` (verification-gap) The `newToken` part of the first-sync condition is not pinned (a mutation stays green).
- `[low]` (verification-gap) `getStatus().in_progress` mid-run is not pinned.
- `[low]` (blind-hunter + edge-case-hunter) After a `reauth` skip the entity is `error`, but the card is not reloaded and keeps saying connected.
- `[low]` (blind-hunter) The first-sync sweep never broadcasts `kg:change`; the sweep services emit none (grep).
- `[low]` (blind-hunter + edge-case-hunter) `partial` has no `_one`/`_other` plural keys, so the UI reads "1 contacts".
- `[low]` (blind-hunter) "Last synced" appears twice in the Outlook dialog: the generic row at `IntegrationDetailDialog.tsx:190-199` and the section's own line.
- `[low]` (blind-hunter) Stale docs: `config/types.ts:526` `@default`, and `OutlookConnector.fetchData`'s "not available yet (Story 54.2)".
- `[low]` (edge-case-hunter) The name index counts one entity's several records as ambiguous, provisioning a duplicate.
- `[low]` (edge-case-hunter + peer) An entry without `changeKey` stores `remote_version` null (`syncEngineState.ts:162`); `basePresentRemote` then reads the record as never-present and an upload is attempted.

**defer**

- `[medium]` (edge-case-hunter ×2) Seeded company/email/phone are a create-time snapshot.
  - The read-time golden view surfaces only the raw-record keys, not `methods`/`organization`.
  - Apple's engine path has the same projection gap, so this predates the story.
- `[low]` (peer) The detail dialog shows "Auto-sync enabled" for every connected non-Apple service (`IntegrationDetailDialog.tsx:286-300`). It is false for Outlook, and was already shown in 54.1.
- `[maybe-false → medium, unverified]` (blind-hunter) If Graph omits null-valued properties in delta entries, `isPartialEntry` refetches almost every contact. To settle: record a live contacts-delta response.

**reject**

- `[low]` (blind-hunter + edge-case-hunter) The first-sync sweep is skipped when the first cursor-saving run applies 0. It needs an item that keeps failing on first sync; the seed fix removes the main cause, the user can run the sweep manually, and the frozen trigger wording defines the condition.
- `[low]` (blind-hunter + edge-case-hunter) Quarantined Outlook items are not shown and have no retry. That needs 5 failing runs; the sync-health readout is Story 54.3.
- `[low]` (blind-hunter) `not_connected` covers the "no db" and "no `user_id`" states. Neither happens in production: db is always wired, and `markConnected` sets `user_id`.
- `[low]` (blind-hunter + edge-case-hunter) A Graph 401/403 is reported as a generic failure. Uncommon (a token revoked server-side); the fix adds an error class and branches. 54.3 hardening.
- `[low]` (blind-hunter) The method shape uses `label`, not Apple's `subtype`/`is_primary`. The frozen intent names `label`, nothing reads Outlook labels in 54.2, and the display-name fallback that ignores the email name is rare.
- `[low]` (blind-hunter + edge-case-hunter) A folder that 404s mid-way through a full pass leaves its already-yielded contacts live. Rare timing; the fix needs per-folder tracking.
- `[low]` (blind-hunter) A run cannot be cancelled. Rare; the fix needs `AbortSignal` plumbing.
- `[low]` (edge-case-hunter) A cursor holding a Graph-rejected link wedges the sync. Links come from Graph itself; 54.3 resync hardening.
- `[low]` (edge-case-hunter) A missing-credentials token error shows a generic failure. `onCredentialsMissing` already sets the entity to disconnected.
- `[low]` (edge-case-hunter) Consent withdrawn during the apply phase. The data was fetched under consent, and the window is only the apply phase.
- `[low]` (edge-case-hunter) A plugin reload mid-run starts a concurrent engine. Rare.
- `[low]` (edge-case-hunter) The conflicts count is not shown. Conflicts are unreachable read-only: nothing else writes `outlook:<uid>` records.
- `[low]` (edge-case-hunter) Reopening the panel between `inProgress` and the join starts an extra incremental run. Harmless.
- `[low]` (edge-case-hunter) A natural-key match can point at a soft-deleted entity. Rare.
- `[false]` (edge-case-hunter) "The same ident under another account's source." Graph ids are unique per mailbox, so a cross-account collision is not realistic.
- `[low]` (edge-case-hunter, claim) The sweep step-aside is never retried. The frozen intent mandates the step-aside.
- `[low]` (edge-case-hunter, deletion) Remote-choice resolution of an `outlook:*` conflict writes an unscoped row. Conflicts are unreachable read-only, and the engine-side fix is PersonalFlow-567.
- `[low]` (peer) A failed upsert after `createEntity` orphans a contact. Repo upserts rarely fail.

### 2026-10-09 — Review pass (loop 1)

Reviewed the loop-1 diff (`spec-54-2-attempt-2.patch`, 61 files) with blind-hunter, edge-case-hunter and verification-gap. **2 intent_gap entries** sent the run back to the owner. The code was reverted and saved as `spec-54-2-attempt-2.patch`.

**intent_gap**

- `[high]` (blind-hunter) **AC1 fails in the real app.**
  - The provisioned Contact's seeded `email`, `phone` and `company` are plain entity properties.
  - The Contacts list reads email, phone and company only from relation-derived cache columns: `EntityCacheService.ts:121-171` (`has_email`, `has_phone`, `works_at`) and `ContactListService.ts:107-108`, with no fallback to properties.
  - So an Outlook-only contact shows only its name. The tests checked only the `createEntity` payload (recording entity service).
  - The root cause is the frozen "create a minimal Contact" rule set against AC1.
- `[medium]` (blind-hunter) **Apple-parity natural-key reuse merges distinct Outlook people.**
  - Two different contacts that share a normalized full name, or an email such as `info@…`, in one first sync collapse into one entity: the second sees `byName = {E1}`, which reads as "unambiguous".
  - Immutable ids remove the reason Apple added this step (ident drift at cutover).
  - The root cause is the frozen provisioning step 2.

**patch** (to fold into the next derivation)

- `[medium]` (verification-gap) No test covers an incremental-run 404 on a known folder, so the folder-removal half of the re-walk rule is unpinned. Narrowing `onFolderFailure` stays green, and the folder's contacts would then stay live.
- `[low]` (verification-gap) No test covers the completion still being published after the section unmounts mid-run.
- `[low]` (verification-gap) `lastCompletedAt` is only checked as `any(String)`.
- `[low]` (verification-gap) The wiring's `entitySource: 'outlook'` is unasserted.
- `[low]` (verification-gap + blind-hunter + edge-case-hunter) The "sign-in expired" notice vanishes. After a `reauth` skip the card reloads as not connected and `OutlookSyncSection` unmounts (`IntegrationDetailDialog.tsx:314`).
- `[low]` (blind-hunter) "Contacts added or updated: N" also counts removals, because `DELETE_LOCAL` is counted in `applied`.
- `[low]` (blind-hunter) `outlook:getSyncStatus.last_result` has no reader and goes stale.

**defer**

- `[maybe-false → medium, unverified]` (blind-hunter) `contactFolders/delta` may list hidden or system folders (e.g. a recipient cache), and any folder answering 400/403 fails every run. To settle: record one live `contactFolders/delta` listing.
- `[low]` (edge-case-hunter) oauth-core token refresh has no timeout. Inside a limiter slot, a hung refresh leaves the single-flight run stuck in "Syncing…" until restart. The missing timeout predates this story.

**carried** (same claim, already logged in run 1)

- The first-sync sweep is skipped when the first cursor-saving run applies 0 (reject).
- A missing-credentials token error (reject).
- A Graph 401 (reject).
- Cursor wedge (reject).
- The join race on reopen (reject).
- Quarantine visibility (reject).
- Consent withdrawn mid-apply (reject).
- Plugin reload mid-run (reject).
- Seeds are a create-time snapshot (defer, already filed).
- Unscoped conflict `writeTarget` (reject).

**reject**

- `[low]` (blind-hunter) A move that spans two runs, because it happened mid-walk, tombstones a live contact. The window is narrow. The proposed `getContact` probe would also keep contacts the user deleted into Deleted Items. 54.3.
- `[low]` (blind-hunter) Every request re-reads the token and the consent gate. These are local reads (safeStorage is memory-cached); a performance-only cost.
- `[low]` (blind-hunter) Throttling is not remembered across runs, and the UI says "check your connection". Needs `Retry-After` over 5 minutes; the fix adds a skip reason, IPC types and i18n.
- `[low]` (blind-hunter) A contact deleted in Outlook stays in PersonalFLOW. The frozen matrix specifies the tombstone ("record kept").
- `[low]` (blind-hunter) The first-sync gate uses the cursor token, not `last_completed_at`. Nothing clears the Outlook cursor in 54.2, so the case is unreachable.
- `[low]` (blind-hunter) The background sweep auto-merges without disclosure. That is the owner's choice ("matcher thresholds decide merges").
- `[low]` (blind-hunter) More than 4 requests in flight across a failed run and an immediate re-click. Rare.
- `[low]` (blind-hunter) Spec/diff drift (stale Implementation Notes line, untracked patch references). The fix edits this build's spec.
- `[low]` (edge-case-hunter) A persistent 4xx on one refetch fails every run. Unlikely; the fix adds per-item error branching.
- `[low]` (edge-case-hunter) The stored `default_folder_id` 404s. The default Contacts folder cannot be deleted.
- `[low]` (edge-case-hunter) Deleting every Outlook contact trips StorageEmpty on every run. That is the engine's deliberate rail; rare.
- `[low]` (edge-case-hunter) Case-only edits go undetected. The engine's `contentHash` lowercases strings (frozen engine); rare.
- `[false]` (edge-case-hunter) "Reconnect a different account mid-run." Connect is not offered while connected, and Disconnect fails the in-flight token acquisition.

### 2026-10-09 — Review pass (loop 2)

Reviewed the loop-2 diff with blind-hunter, edge-case-hunter and verification-gap. There were no intent_gap or bad_spec entries, so patch and defer were processed normally and the patches went back to the loop-2 implementer.

**patch**

- `[medium]` (verification-gap) The host wiring is unpinned. Nothing exercises `buildElectronContext`'s lazy `getContactWorkflow` closure or `ElectronAdapter`'s `setContactWorkflowService` call: the wiring and read-back tests inject their own getter, and `ElectronAdapter.test` mocks the setter without asserting it. Capturing the service eagerly, or dropping the setter, leaves every test green and would fail every Outlook create.
- `[medium]` (edge-case-hunter, finding + claim) Contacts created after the first sync are never dedup-checked. Every sync create passes `skip_deduplication:true` and `background_duplicate_check:false`, but the sweep runs only after a source's first cursor-saving run. Keep the per-contact background check for every run except the source's first; the sweep covers that one.
- `[low]` (blind-hunter) The resolver repeats the form's limits (5 methods, 200 characters) as literals. A schema change would make sync silently drop valid values, or fail items.
- `[low]` (blind-hunter) The Sync now button sets `disabled` while busy, so Chromium moves focus off it and keyboard and screen-reader users lose their place.

**carried** (same claim, already logged)

- The first-sync sweep is skipped when the first runs fail an item (reject). Loop 2 made a nameless record an item failure on purpose. The mapper's `displayName` fallback keeps truly nameless Outlook contacts rare, and the user can still run the sweep manually.
- Quarantine visibility (reject).
- The join race on reopen (reject).
- A missing-credentials error or a Graph 401 (reject).
- Consent withdrawn mid-apply (reject).
- Plugin reload mid-run (reject).
- A failed upsert after creation orphans a contact (reject).
- The default-folder id guess or 404 (reject).
- A folder 404 mid-pass (reject).
- The throttled message (reject).
- The sweep step-aside, or a lost sweep, is never retried (reject).

**reject**

- `[low]` (blind-hunter) No run-level time budget or cancel. Needs a long `Retry-After`; the fix adds a deadline and `AbortSignal` plumbing.
- `[low]` (blind-hunter) The spec's Implementation Notes and the attempt-patch references are stale. The fix edits this build's spec (handled as a note at presentation).
- `[low]` (blind-hunter) The `deferred-work` projection entry describes pre-loop-2 seeding. Its point, that later Outlook edits don't propagate, still holds.
- `[low]` (blind-hunter) Story status differs between the spec and `sprint-status.yaml`. Step 5 syncs it.
- `[low]` (blind-hunter) The optional `first_name`/`last_name` type loosens compile-time checks for other callers. The runtime validator still enforces both names for them.
- `[low]` (blind-hunter) The `displayName` fallback lands whole in `first_name`. Rare (no given name and no surname); splitting names is heuristic.
- `[low]` (blind-hunter) The completion message implies later edits reach contacts, and the read-back test has small gaps. Covered by the filed projection deferral.
- `[low]` (blind-hunter) The aborted message blames Outlook for a local-side abort. The local side cannot suddenly empty in 54.2.
- `[low]` (edge-case-hunter) A folder that 404s without being deleted (eventual consistency). Rare.
- `[maybe-false → low]` (edge-case-hunter) Outlook-created contacts get no `entity_field_provenance` rows because the tap returns `null`. Engine-written records (Apple too) take the same path. To settle: check `recordFieldProvenance`'s consumers.
- `[low]` (edge-case-hunter, claim) `unversionedEvent` relies on the engine's invalid-event guard. The item still fails before anything is applied.

## Design Notes

**Why one source per account, not one per folder:**

- The engine persists one cursor per run.
- The 53.3 Graph fixture already models many folders under one flat source.
- Per-folder sources would split a contact that moves folders.
- The source-prefix policy fallback (PersonalFlow-567) has not landed.

The price is the re-walk rule. The token looks like this:

```json
{
  "v": 1,
  "default_folder_id": "AAMkDef…",
  "folders_delta": "…/me/contactFolders/delta?$deltatoken=…",
  "folders": {
    "AAMkDef…": "…/me/contactFolders/AAMkDef…/contacts/delta?$deltatoken=…",
    "AAMk…": "…/contactFolders/AAMk…/contacts/delta?$deltatoken=…"
  }
}
```

(Loop 1: real folder ids replace the `default` key, and the default folder uses the documented folder-scoped route.)

**Netted removals:** creates and updates are yielded as the walk goes. Removals are held until every folder has been walked, and any whose id was seen live in this run are dropped. That makes a folder move independent of walk order.

**Residuals for 54.3** (PersonalFlow-4rq, PersonalFlow-icx):

- No ratio rail on a full re-walk.
- A "removed, reason changed" entry is tombstoned unless the id reappears in the run.
- Nested child folders are not enumerated.

## Verification

**Commands:**

- `npm run typecheck && npm run lint` -- expected: exit 0
- `npm run check:components && npm run check:circular && npm run validate:i18n` -- expected: pass, baseline unchanged
- `npx vitest run tests/unit/plugins tests/unit/architecture tests/unit/services/kg tests/unit/hooks tests/unit/components/settings tests/unit/shared tests/unit/electron tests/unit/handlers` -- expected: pass (run directly, never through npm test wrappers)
- `git diff --stat origin/dev -- src/services/kg/sync` -- expected: empty

**Manual checks (a real Microsoft 365 account, `MICROSOFT_CLIENT_ID` set):**

- Connect, then Sync now: contacts from the default folder and from a custom folder appear with name, email, phone, company and title.
- Move a contact between folders in Outlook, then Sync now: still one contact, never deleted.
- Sync now again with no changes: "already up to date", no new contacts.
