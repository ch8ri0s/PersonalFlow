# Story 50.3: Lookup-First Import — URL Match Means Update

Status: done

## Story

As a networker re-capturing a profile I already have,
I want the import to recognize the existing contact and update it,
so that captures stop manufacturing duplicate rows.

**Epic context:** The keystone of Epic 50. Stories 50.1 (canonical URL) and 50.2 (URL dedupe hash + blocking key) built the identity substrate. Story 50.3 wires it into the import edge: the LinkedIn extension's HTTP handlers (`handleContactImport` / `handleBatchImport`) now look up an existing contact by normalized URL _before_ creating anything, and route a match to an **update** instead of a new entity. This directly kills the "duplicate factory" (arch-review UU-2): today the server never honors `duplicate_handling` correctly — it detects duplicates, warns, and **creates the row anyway**, and batch mode even labels a persisted row `skipped_duplicate`. This story makes the import path tell the truth and stop manufacturing dupes.

**Audience:** Backend / plugin. Touches `src/plugins/linkedin/server/linkedinApiHandlers.ts` (the handlers), possibly the handler wiring in `src/plugins/linkedin/index.ts`, and the batch classification logic. The extension UI affordance is Story 50.4; the field-level reconciliation of the update is Story 50.5. This story establishes the **routing decision** (create vs. update vs. skip) and the truthful response.

**Non-negotiable outcome:** capture the same profile twice ⇒ exactly ONE active Contact. And `skipped_duplicate` NEVER appears in a batch result for a row that was actually persisted.

## Acceptance Criteria

1. **AC1 — URL match routes to update, not create.** When `handleContactImport` receives a capture whose `contact_data.linkedin_url` normalizes (Story 50.1) to a value that matches an existing contact (via the Story 50.2 `linkedin_url_key` / `searchByLinkedinUrl`), the capture is routed as an **update** to that contact — NO new entity row is created. The response reports the update truthfully (`was_updated: true` / the matched contact id). (FR-AR3)

2. **AC2 — `skip` persists nothing and says so truthfully.** When `duplicate_handling: 'skip'` and a URL (or hash) match exists, NOTHING is persisted (no create, no update) and the response reflects that. In `handleBatchImport`, a batch result row is labeled `skipped_duplicate` ONLY when the row was genuinely not persisted — never for a created/updated row. (FR-AR4) The current bug (`classifyBatchResult` labeling a persisted contact `skipped_duplicate`) is fixed.

3. **AC3 — `check` short-circuits, creates nothing.** When `duplicate_handling: 'check'` and duplicates are found, the workflow short-circuits and returns the duplicate list WITHOUT creating or updating any entity. (This maps to the workflow's `check_only` path — the handler must actually request it.)

4. **AC4 — Idempotent double capture.** Capturing the same profile twice in succession results in exactly ONE active Contact (`is_current=1`). The second capture is an update (or a no-op under `skip`), never a second row.

5. **AC5 — Name-substring lookup demoted to fallback.** The `LIKE %name%` name lookup (`searchByName`) is used ONLY when the capture has NO usable `linkedin_url`. When a URL is present, matching is by normalized URL; name matching does not run as a primary signal. (Name match remains a weak fallback for URL-less captures, e.g. network-list batch rows without a profile URL.)

6. **AC6 — `create_anyway` still forces a new row.** When `duplicate_handling: 'create_anyway'`, the import bypasses the URL lookup and creates a new entity (existing escape hatch preserved for the "this is genuinely a different person" case). No URL-match update is forced on the user.

7. **AC7 — Update goes through the workflow, not a blind overwrite.** The URL-matched update path routes through `updateContact` (the `ContactWorkflowService.updateContact` already wired in `linkedin/index.ts`). Story 50.3 wires the _routing_; Story 50.5 upgrades the update itself to the diff/apply engine with provenance. For this story, the update must at minimum NOT delete populated local fields the capture read as null (never-delete rule — verify the update path already respects empty→skip, and if not, guard it here; do not let a blank capture field blank a stored value).

8. **AC8 — Batch tallies are accurate.** `handleBatchImport` returns `imported` (created + updated) and `skipped` counts that exactly match what was persisted. A batch of N captures where all N already exist and `duplicate_handling: 'skip'` returns `imported: 0, skipped: N` and zero new rows. A batch where all N exist and handling routes to update returns the updated count under `imported` (or a new `updated` tally — see AC9), zero new rows.

9. **AC9 — Response contract for update.** The single-import response distinguishes `is_new` / `was_updated` / `was_merged` so Story 50.4's popup can render the right message. Add `was_updated: boolean` (and the matched contact id) to the `handleContactImport` success body; keep `is_new` and `was_merged` for back-compat. Batch result rows gain a `status: 'updated'` variant alongside `created` / `merged` / `skipped_duplicate` / `error`.

10. **AC10 — Lookup uses the dedupe substrate, not raw string match.** URL matching uses the normalized canonical form. The existing `searchByLinkedinUrl` in `linkedin/index.ts` currently does `findByProperty('Contact', 'linkedin_url', linkedinUrl)` — an EXACT raw-string match that fails for formatting variants. It MUST be upgraded to match on the normalized form: either normalize the incoming URL and query the stored `dedupe_keys.linkedin_url_key` (preferred — O(1) via the Story 50.2 index), or normalize both sides. A raw `=` match on `linkedin_url` is not acceptable (defeats 50.1/50.2).

## Tasks / Subtasks

- [x] **Task 1 — Upgrade `searchByLinkedinUrl` to normalized matching** (AC: 10)
  - [x] 1.1 `src/plugins/linkedin/index.ts` `searchByLinkedinUrl` now: `normalizeLinkedInUrlOrNull(url)` → `null` returns null (non-profile can't identity-match); else `generateDedupeKey(canonical)` and look up by key.
  - [x] 1.2 **Open Q2 resolved:** `findByProperty('Contact', 'dedupe_keys.linkedin_url_key', key)` works — `validatePropertyPath` allows dots and `findByJsonProperty` builds `json_extract(properties, '$.dedupe_keys.linkedin_url_key')`, the EXACT path the Story 50.2 index covers → O(1). No new ctx plumbing needed; the plugin imports the pure `normalizeUrl` + `hashUtils` (allowed — not services/repositories).

- [x] **Task 2 — Lookup-first routing in `handleContactImport`** (AC: 1, 3, 5, 6, 7, 9, 10)
  - [x] 2.1–2.2 Routing extracted into a shared `routeSingleCapture` (new `linkedinImportRouting.ts`): `create_anyway`→create(skip_dedup); URL-match + `skip`→persist nothing; + `check`→short-circuit (`checked`); + `update_existing`→`updateContact` (**Open Q1 resolution:** added `update_existing` enum value so AC1's "match→update" has a trigger while `check` stays short-circuit per AC3/Task 4.1); no match→create.
  - [x] 2.3 Extended `handleContactImport`/`handleBatchImport` signatures with `updateContact`; both `linkedinApiServer.ts` call sites pass `handlers.updateContact`.
  - [x] 2.4 Never-delete guard (`buildUpdateContactData`): strips `emails`/`phones` (→ add_emails/add_phones) and any null/undefined/'' field before `updateContact` (AC7). **Open Q3 resolved:** update contract is `{ contact_data, add_emails, add_phones }` (same as the PUT route).

- [x] **Task 3 — Fix batch classification + tallies** (AC: 2, 8, 9)
  - [x] 3.1 `classifyBatchResult` removed — the batch path now runs `routeSingleCapture` per row (decide-before-persist), so `skipped_duplicate` only tags genuinely-unpersisted rows (UU-2 fixed).
  - [x] 3.2 Shared `routeSingleCapture` used by both single + batch (no divergence); outcomes map to `created`/`updated`/`skipped_duplicate`/`merged`/`checked`/`error`.
  - [x] 3.3 `imported` = created+updated+merged; `skipped` = skipped_duplicate+checked+error. Regression test asserts a persisted (id-bearing) row is never labeled `skipped_duplicate`.

- [x] **Task 4 — `check_only` wiring** (AC: 3)
  - [x] 4.1 Confirmed `createContact` accepts `check_only` → `ctx.checkOnly` short-circuits (`ContactCreationWorkflow.ts:158`) returning no contact + `requires_confirmation`. `check` now routes to `check_only: true` (was `auto_deduplicate`), so nothing is persisted under `check`.
  - [x] 4.2 The URL-match short-circuit happens in the handler (no `createContact` call at all); the `check_only` create-path only fires for the no-URL-match case — no double-create.

- [x] **Task 5 — Tests** (AC: 1–10)
  - [x] 5.1 `linkedinApiHandlers.lookupFirstImport.test.ts` (11 tests): update_existing→update (createContact not called, was_updated:true); skip+match→nothing persisted; check+match→duplicate report, nothing persisted; create_anyway→create(skip_dedup); no-URL / non-profile→create, never update.
  - [x] 5.2 Double-capture test: first (skip, no match)→create; second (update_existing, formatting-variant URL, match)→update NOT a 2nd create. Documents that normalization is the caller's (index.ts) job — the handler passes the raw URL through.
  - [x] 5.3 Batch: all-existing+skip→imported:0/skipped:N/zero persists; mixed→created+updated tallies; regression that a persisted row is never `skipped_duplicate`.
  - [x] 5.4 Never-delete test: omitted `company` + empty `notes` are stripped from the `updateContact` payload; populated `job_title` kept.

- [x] **Task 6 — Verify gate** (AC: all)
  - [x] 6.1 `npm run typecheck` exit 0; `eslint --max-warnings=0` on all 4 changed source files clean.
  - [x] 6.2 Full regression sweep green: 1665 tests / 68 files (all LinkedIn handler/server/integration + e2e + contact-handler suites), 0 failures.

## Dev Notes

### The exact bug you are fixing (arch review UU-2, evidence-backed)

- `handleContactImport` maps `duplicate_handling: 'check'` → `auto_deduplicate: true` and `'create_anyway'` → `skip_deduplication: true`. It NEVER routes to an update and NEVER truly skips. `ContactCreationWorkflow` detects duplicates, records a warning, and **creates the entity anyway** (`ContactCreationWorkflow.ts:159–168`).
- `classifyBatchResult` (linkedinApiHandlers.ts:161–183) returns `skipped_duplicate` for a row whose `createContact` result reported `duplicates_found` — but that row was already persisted. The label lies (UU-2: "Batch mode even labels a created contact `skipped_duplicate` while persisting it").
- The fix is **decide before persist**: look up by URL first, then create/update/skip based on that decision + `duplicate_handling`.

### Current handler wiring (read before editing)

- `src/plugins/linkedin/index.ts:44–68` builds the `routeLinkedinApi` handler bag: `createContact` → `ctx.contactWorkflowService.createContact`; `searchByLinkedinUrl` → `ctx.searchService.findByProperty('Contact','linkedin_url', url)` (raw match — upgrade per AC10); `searchByName` → `ctx.searchService.searchByName`; `updateContact` → `ctx.contactWorkflowService.updateContact`. All four callbacks already exist — 50.3 mostly re-routes which one fires.
- `linkedinApiServer.ts:333–348` calls `handleContactImport(body, handlers.createContact, handlers.searchByLinkedinUrl)`. You'll add `handlers.updateContact` to this call (and to the batch call at :358).
- `handleContactUpdate` (a PUT `/contact/:id` handler) already exists and calls `updateContact`. Story 50.3 is about the POST `/contact` path auto-routing to an update when it detects a match — reuse the same `updateContact` service fn, not the PUT route.

### `createContact` options contract

`ContactCreationWorkflow.createContact` accepts `{ contact_data, auto_deduplicate, skip_deduplication, create_relations, check_only? }` (verify the exact option names in `ContactCreationWorkflow.types.ts` / the facade). `ctx.checkOnly` drives the check-only short-circuit. Confirm the option key (`check_only` vs `checkOnly`) — the handler passes snake_case-ish keys today (`auto_deduplicate`, `skip_deduplication`), so match that convention.

### Never-delete rule (shared across the epic)

The embedded-tab diff engine already encodes "never propose deletion on an empty read" (`computeProfileDiff`: populated stored + null linkedin = NOT a diff). The import update path must honor the same rule so a capture that failed to read `company` doesn't wipe the stored company. Story 50.5 formalizes this through the diff engine; Story 50.3 must at least not regress it — strip null/empty capture fields before `updateContact`.

### Scope boundary with 50.5

50.3 = _routing_ (create vs update vs skip) + truthful response + kill the duplicate factory. 50.5 = the _quality of the update_ (diff/apply, provenance, works_at rotation, conflict → Review Inbox). Keep them separate: 50.3's update can be a straightforward `updateContact` call with the never-delete guard; do NOT build the diff engine here.

### Naming conventions

- Handler request/response fields are snake_case (matches the extension JSON contract: `duplicate_handling`, `contact_data`, `was_merged`, `is_new`). Add `was_updated` (snake) and batch `status: 'updated'`.
- Internal TS helpers camelCase (`routeSingleCapture`, `matchId`).

### What this story does NOT do

- ❌ No diff/apply engine, no provenance observations, no works_at rotation — Story 50.5.
- ❌ No extension/popup UI change — Story 50.4.
- ❌ No dedupe-key computation change — that shipped in 50.2 (this story consumes the key).
- ❌ No historical sweep of existing duplicates — Epic 52.

### Project Structure Notes

Files to UPDATE:

- `src/plugins/linkedin/server/linkedinApiHandlers.ts` — lookup-first routing in `handleContactImport` + `handleBatchImport`; fix `classifyBatchResult`; extend signatures to receive `updateContact`; add `was_updated` / `status: 'updated'`.
- `src/plugins/linkedin/server/linkedinApiServer.ts` — pass `handlers.updateContact` into the import/batch handler calls.
- `src/plugins/linkedin/index.ts` — upgrade `searchByLinkedinUrl` to normalized/key-based match (AC10).

Files to CREATE:

- Handler unit/integration tests under `tests/` mirroring the existing LinkedIn API handler test location.

No new migration, no schema change (50.2 shipped the keys/index).

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-50-linkedin-capture-updates-not-duplicates.md` § "Story 50.3" (line ~318).
- Arch review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` § UU-2 (line 32, the duplicate factory), § O-1 (line 81, "the _first_ lookup in `handleContactImport` — same URL ⇒ update"), Appendix evidence index (`linkedinApiHandlers.ts:114-123,161-183,217-226`).
- Handlers: `src/plugins/linkedin/server/linkedinApiHandlers.ts` (`handleContactImport` line 94, `classifyBatchResult` line 161, `handleBatchImport` line 190, `handleContactUpdate` line 358).
- Handler wiring: `src/plugins/linkedin/index.ts:44–68`; router: `src/plugins/linkedin/server/linkedinApiServer.ts:333–368`.
- Workflow: `src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow.ts` (`check_only` short-circuit ~line 159, `applyAutoMerge` ~line 458), `src/services/kg/workflows/contactWorkflow/ContactWorkflowFacade.ts:101` (`updateContact`).
- MEMORY.md → "Handler partial-pick forwarding drops fields", "Thin IPC handlers", "Narrow handler-service interfaces", "payload keys camelCase to survive auto-transform" (though this is HTTP-JSON, not IPC — the extension contract is snake_case), "Undo flips is_current, never recreate from snapshot".

## Previous Story Intelligence (from Stories 50.1 + 50.2)

- **Normalization (50.1):** call `normalizeLinkedInUrlOrNull(rawUrl)` → canonical string or `null`. A `null` means the capture URL is a company/school/post/invalid page and must NOT be used as an identity key — fall through to name-fallback (AC5) in that case.
- **Dedupe key (50.2):** every contact now carries `properties.dedupe_keys.linkedin_url_key` (SHA-256 16-hex over the canonical URL, `''` when none), backfilled for existing contacts, indexed by `idx_entities_dedupe_linkedin_url_key`. Compute the incoming capture's key the same way (normalize → `generateDedupeKey`) and match on it for O(1) lookup. `DedupeKeyService.findMatchesByLinkedinUrlKey(key)` returns matching entity ids and is the canonical match path; `performMatchLookup` treats a URL-key hit as `exact` / `matchedKeyType: 'linkedin_url'`, checked FIRST.
- **Do NOT raw-string match** `linkedin_url` — that was the pre-50.1 behavior and is exactly what fails on formatting variants. The current `searchByLinkedinUrl` in `linkedin/index.ts` still does the raw match; AC10 fixes it.
- **Blocking key (50.2):** `linkedin_url_norm:<canonical>` is emitted by `generateBlockingKeys` for the full dedup pipeline — not directly needed by the import handler, but confirms the URL is a first-class matching signal end-to-end.
- **Hash homogeneity:** URL key is 16-hex like email/phone keys (`generateDedupeKey`), not a full 64-char SHA — don't reconstruct a longer hash when matching.

## Open Questions for Architect (resolve before merging the story PR)

1. **`check` semantics vs. the update flow.** The schema default for single import is `check`. Should a URL match under `check` (a) auto-update, or (b) return the match for user confirmation (AC3 short-circuit)? The epic AC lists both a "check ⇒ short-circuit" rule and an "update on match" rule. Recommendation: the popup (50.4) drives an explicit update action; the raw POST under `check` should short-circuit with the match, and the popup then issues the PUT update. Confirm the intended handshake so 50.3 and 50.4 agree.
2. **Nested JSON-property lookup.** Does `SearchService.findByProperty` / `findByJsonProperty` support the nested path `dedupe_keys.linkedin_url_key`? If not, expose `DedupeKeyService.findMatchesByLinkedinUrlKey` to the plugin `ctx`, or normalize both sides. Verify before implementing Task 1.
3. **`updateContact` option shape.** Confirm the exact option keys `ContactWorkflowService.updateContact` expects (`contact_data`, `add_emails`, `add_phones` per `handleContactUpdate`) so the auto-routed update matches the PUT-route contract.

## Dev Agent Record

### Agent Model Used

Orchestrated by claude-opus-4-8 (1M context); implementation delegated to a **claude-sonnet-5** sub-agent (per user request: sub-agent on a lower model, orchestrator resolves open questions + reviews + verifies + commits).

### Debug Log References

- Orchestrator resolved all 3 open questions against the code BEFORE delegating (nested-JSON lookup support, `updateContact` shape, `check_only` semantics), then handed the sub-agent a precise file/line spec. The sub-agent's self-reported "typecheck green" was independently re-verified: `npm run typecheck` excludes test files, so orchestrator re-ran typecheck (exit 0) + the full LinkedIn suites (1665 tests green) rather than trusting the report. Mid-edit LSP diagnostics (missing export, arg-count mismatches) were stale — the final state is consistent.
- The sub-agent extracted routing into a new `linkedinImportRouting.ts` because inlining pushed `linkedinApiHandlers.ts` to 505 lines (over the 500 `max-lines` cap) — a legitimate decomposition (the routing decision is a cohesive unit shared by single + batch).

### Completion Notes List

**Open Q1 (check vs update semantics) — RESOLVED by adding an `update_existing` enum value.** The schema's three values couldn't satisfy both AC1 (URL match → update, `was_updated: true`) and AC3 (`check` → short-circuit, persist nothing) simultaneously. Resolution: `duplicate_handling` gains `update_existing`. Routing: `create_anyway`→create; `skip`+match→persist nothing; `check`+match→short-circuit (`checked`); `update_existing`+match→`updateContact`. Per Task 4.1's explicit instruction, `check` routes to the workflow's `check_only` path — which short-circuits **unconditionally**, so under `check` NOTHING is persisted (even a genuinely new contact). This is the documented Open-Q1 handshake: the raw POST under `check` is a **probe**; Story 50.4's popup issues the follow-up `create_anyway`/`update_existing`. **⚠️ 50.4 dependency:** the extension must send an explicit creating handling (not the default `check`) to persist a new capture — flag for the 50.4/architect handshake.

**Open Q2 (nested lookup) — RESOLVED:** `findByProperty('Contact', 'dedupe_keys.linkedin_url_key', key)` is an indexed O(1) lookup (path matches the Story 50.2 index exactly). No new `ctx` surface; the plugin imports the pure `normalizeUrl`/`hashUtils` (permitted — not services/repositories).

**Open Q3 (update shape) — RESOLVED:** `updateContact(id, { contact_data, add_emails, add_phones })`, matching the existing PUT route.

**Duplicate factory killed:** the batch path decides create/update/skip BEFORE persisting via the shared `routeSingleCapture`; `classifyBatchResult` (which labeled persisted rows `skipped_duplicate`) is gone. A `skipped_duplicate`/`checked` row now carries no `id` (nothing persisted) — asserted by a regression test.

**Scope honored:** routing + truthful response only — no diff/apply engine (50.5), no extension UI (50.4), no dedupe-key change (50.2), no historical sweep (Epic 52). The `update_existing` path is a straightforward `updateContact` with the never-delete guard; 50.5 upgrades the update quality.

### File List

Created:

- `src/plugins/linkedin/server/linkedinImportRouting.ts` — `routeSingleCapture` + outcome→response/batch-row mappers + never-delete guard (extracted for file-size compliance).
- `tests/unit/handlers/linkedinApiHandlers.lookupFirstImport.test.ts` — 11 tests covering AC1–AC10.

Modified:

- `src/plugins/linkedin/index.ts` — `searchByLinkedinUrl` upgraded to normalized indexed-key lookup (AC10).
- `src/plugins/linkedin/server/linkedinApiHandlers.ts` — `handleContactImport`/`handleBatchImport` delegate to `routeSingleCapture`; `duplicate_handling` enum + `DuplicateHandling` type; `classifyBatchResult` removed; signatures gain `updateContact`.
- `src/plugins/linkedin/server/linkedinApiServer.ts` — pass `handlers.updateContact` to both import/batch calls.
- `tests/unit/handlers/linkedinApiHandlers.test.ts` — updated to the 4-arg signature; rewrote the test that encoded the UU-2 buggy behavior into a genuine regression.
- `tests/unit/electron/linkedinApiServer.test.ts`, `tests/integration/linkedinApi.integration.test.ts`, `tests/integration/contact/LinkedInExtension.e2e.test.ts` — updated to the new signatures/semantics.

### Change Log

| Date       | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-07-06 | Story 50.3 implemented: lookup-first import routing (URL match → update/skip/check, decide-before-persist) kills the duplicate factory; `update_existing` enum + `was_updated`/`status:'updated'` contract; `searchByLinkedinUrl` upgraded to the indexed normalized key. 1665 tests green; typecheck + lint clean. Implemented by a Sonnet sub-agent, orchestrated + verified by Opus.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2026-07-11 | Rescue + dev reconcile: merged `feature/50-2-linkedin-url-dedupe-hash` (current dev — epic-52 dedup rework, OAuth lifecycle hardening, PR #616 docs — plus the re-timestamped 20260709* linkedin_url dedupe-key migrations and 50.2 review patches) into the stranded 50.3 branch. Stale 20260706* linkedin-url migration pair dropped via rename detection; only 20260709\* remains. Conflicts resolved keeping the 50.3 lookup-first routing (`routeSingleCapture`, single + batch) and the dev-side OAuth origin checks (`isAllowedExtensionOrigin`). Reconciled the 50.2 flag rename (`emailsOrPhonesChanged`→`dedupeKeyInputsChanged`, extended with `linkedin_url`): 50.3's `updateContact(match.id, { contact_data: { linkedin_url } })` triggers `linkedin_url_key` regen — no stale key survives a URL-edit update. AC audit re-verified against all 10 ACs (all already implemented by fe31c365, none missing). Gates: typecheck clean, `eslint . --max-warnings 0` clean (pruned 1 stale suppression; aligned `.lintstagedrc.cjs` TS rule with `package.json`'s `--pass-on-unpruned-suppressions`); LinkedIn suites 83, contact-workflow+migrations 124, handlers+integration+guard 43 — all green. |
