---
status: done
scope: backend-only
baseline_revision: 01ae2795d801b99a7137df7abb67de7f92578db6
review_loop_iteration: 0
followup_review_recommended: false
final_revision: 7a5430e035c5acedf1a8aa7e725e6024bf1e52d0
resolution: 'Unblocked by maintainer decision (2026-07-13): ship as backend-only groundwork; match app-wide convention (backend emits snake_case, renderer client camelCases, so the renderer EngagementSuggestion type is camelCase); use i18n — backend returns i18n keys + params, not prose. The absent reconnect UI is a later Epic 55 story.'
---

# Story 55.2: Reconnect Suggestions — a Working Backend for the Dead UI

Status: in-progress

<!-- Auto-run decisions (open questions resolved per Dev Notes recommendations):
  1. Urgency: days_since_contact > 365 → high, > 180 → medium, else low.
  2. Never-verified policy: EXCLUDE (policy 1) — no freshness signal ⇒ not a reconnect candidate.
  3. Candidate source: contact_list_cache LEFT JOIN entities.last_verified_at (index-friendly).
  4. Whitelist: exact-channel 'relationship:getEngagementSuggestions' entry (tighter than broad prefix). -->

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a networker,
I want ranked suggestions of contacts going stale,
so that I reconnect before relationships go cold.

**Epic context:** Epic 55 "Freshness Cockpit." Story 55.2 resurrects a **fully-built renderer with no backend**: `EngagementSuggestionsTab` renders `days_since_contact`, urgency tiers, and reconnect-action buttons, driven by `relationship:getEngagementSuggestions` — a channel that **no main-process handler answers**. The call rejects at runtime. This story implements the handler + service end-to-end, ranking by the existing exponential recency decay (`SuggestionScoringService`, 90-day half-life) over verification recency (`last_verified_at`, delivered by Story 55.1) plus interaction recency (`last_interaction_date`, delivered by Story 55.4 — but this story must NOT depend on 55.4; it degrades gracefully to verification-only ranking when interaction data is absent).

**Audience:** Backend-heavy (new service + handler + IPC wiring + contract-test updates). Zero new renderer components — the UI already exists and expects a specific snake_case shape.

**The load-bearing constraint:** the renderer consumes `EngagementSuggestion` in **snake_case** (the `relationshipClient` does not camel-transform). Return the exact shape the tab reads or the UI silently renders nothing (MEMORY: "client transform must match consumer key shape").

## Acceptance Criteria

1. **AC1 — `relationship:getEngagementSuggestions` answered end-to-end.** A new handler + backing service implement the channel. Given a request `{ limit?: number; urgency?: string }`, it returns `{ success: true, data: EngagementSuggestion[] }`. The dead call in `useConnectionRecommendations.ts:77` now resolves with real data. (FR-AR26)

2. **AC2 — Ranked by the existing 90-day-half-life decay.** Ranking reuses `SuggestionScoringService` (`src/services/kg/integrations/SuggestionScoringService.ts`) — do NOT write a second decay function. The "recency" fed to `computeRecencyScore(lastSeenAt)` is the **most recent of** the contact's `last_verified_at` and `last_interaction_date`; contacts are ordered by ascending recency score (stalest first = lowest score). (FR-AR26)

3. **AC3 — Graceful degradation without interaction data.** When `last_interaction_date` is NULL for a contact (55.4 not yet landed, or no interactions), ranking uses `last_verified_at` alone. When both are NULL, the contact ranks as maximally stale (or is excluded if it was never verified/interacted — see Dev Notes for the chosen policy). No dependency on Story 55.4; full verification+interaction ranking activates automatically once 55.4 populates the column. (FR-AR26)

4. **AC4 — The tab renders real data.** The returned `EngagementSuggestion` objects populate: `contact_id`, `contact_name`, `urgency` (`high`/`medium`/`low`), `title`, `description`, `context.days_since_contact`, `context.last_interaction`, and `recommended_actions[]` (channel + action). Urgency tiers derive from the staleness score / `days_since_contact` (thresholds defined in the service, documented). `suggestion_type` is `'reconnect'`. (FR-AR26)

5. **AC5 — Security whitelist gap closed.** `relationship:*` (or the specific channel) is added to `channelWhitelist` in `src/electron/handlers/securityConfig.ts` — it is currently **absent** even though the prefix is already in the preload allowlist (`channels.ts`) and `channelRegistry.ts`. Without this, the contract test's security-whitelist assertion fails once the handler registers.

6. **AC6 — Contract snapshot + handler-count test updated in the SAME PR.** Regenerate `tests/unit/architecture/ipc-contract-integrity.test.ts` snapshot (`vitest -u`) and confirm the diff is **only** `relationship:getEngagementSuggestions`. Remove `'relationship:'` from the `LEGACY_OR_RESERVED_PREFIXES` allow-set in that test (L226) now that the prefix has a live handler. Add a registration/handler-count assertion for the new handler file. (MEMORY.md rule: new IPC channel updates the contract-integrity snapshot AND the handler-count test in the same PR.)

7. **AC7 — Deterministic, no LLM.** The ranker is pure/deterministic (like `SuggestionScoringService`). No AI model call. Unit-testable with seeded timestamps.

## Tasks / Subtasks

- [ ] **Task 1 — Reconnect ranking service** (AC: 1, 2, 3, 4, 7)
  - [ ] 1.1 Create a service (e.g. `src/services/kg/relationship/EngagementSuggestionService.ts`, or extend the relationship intelligence service already threaded as `kgRelationshipService` in `registerHandlers.ts:445`). Inject `SuggestionScoringService` (construct `new SuggestionScoringService()` — it's dependency-free).
  - [ ] 1.2 Query candidate contacts with their `last_verified_at` (entities column from 55.1) and `last_interaction_date` (from `contact_list_cache`, may be NULL). Prefer reading from `contact_list_cache` (has `name`, `last_interaction_date`, `last_interaction_type`) joined to `entities.last_verified_at`, so the query is index-friendly.
  - [ ] 1.3 For each candidate: `recencySignal = max(last_verified_at, last_interaction_date)`; `score = scorer.computeRecencyScore(recencySignal)`; `days_since_contact = floor((now - recencySignal)/day)`. Order ascending by score (stalest first). Apply `limit` (default from request, else a sane cap).
  - [ ] 1.4 Map score/days → `urgency`: define explicit thresholds (e.g. `days > 365 → high`, `> 180 → medium`, else `low` — align with the 6-month / 12-month semantics used elsewhere in the epic; document the exact cutoffs). If the request carries `urgency`, filter to that tier.
  - [ ] 1.5 Build `recommended_actions` from available channels (email if contact has an email, phone if phone, linkedin if `linkedin_url`, meeting otherwise). Keep it data-driven; the tab renders up to 2.
  - [ ] 1.6 Return `EngagementSuggestion[]` in **snake_case** exactly matching `connectionRecommendationTypes.ts` (`suggestion_type:'reconnect'`, `context.days_since_contact`, `context.last_interaction`, etc.).
- [ ] **Task 2 — Handler + services-types** (AC: 1, 5)
  - [ ] 2.1 Create `src/electron/handlers/migrated/relationshipHandlers.ts` exporting `registerRelationshipHandlers(factory, services)`. `factory.register({ channel: 'relationship:getEngagementSuggestions', schema: <Zod {limit?, urgency?}>, rateLimit: { maxRequests, windowMs }, handler })`. Handler calls the Task 1 service, returns `{ success, data }`. Follow the shape in `duplicateHandlers.ts:33-98` / `networkHandlers.ts:26-44`.
  - [ ] 2.2 Add `relationship-services.types.ts` declaring the `RelationshipHandlerServices` dependency interface (thin — only what the handler needs; MEMORY: narrow handler-service interfaces).
  - [ ] 2.3 Wire `registerRelationshipHandlers` into `src/electron/handlers/registerHandlers.ts` (intelligence group, ~L162-176), passing the services object.
- [ ] **Task 3 — Whitelist + type surface** (AC: 5)
  - [ ] 3.1 Add the channel/prefix to `channelWhitelist` in `src/electron/handlers/securityConfig.ts` (the missing mirror; prefix already present in `channels.ts` and `channelRegistry.ts` — so no new prefix, no three-mirror dance beyond this one gap).
  - [ ] 3.2 (Optional, type-only) tighten `getEngagementSuggestions` return in `src/renderer/src/ipc/operations/intelligenceOperations.ts:229` from `ServiceResult<unknown>` to `ServiceResult<EngagementSuggestion[]>`. Do NOT add a `window.kg.relationship` namespace — the client uses generic `invoke`, so surface #2 (`kg-api-domains.d.ts`) is not required.
- [ ] **Task 4 — Tests** (AC: 2, 3, 6, 7)
  - [ ] 4.1 Service unit test (real in-memory SQLite): seed contacts with varied `last_verified_at` / `last_interaction_date`; assert stalest-first ordering, correct `days_since_contact`, urgency tiers, and graceful degradation when interaction is NULL (verification-only) and when both NULL.
  - [ ] 4.2 Handler test: registration assertion (handler-count) + a happy-path invoke returning the snake_case shape.
  - [ ] 4.3 Contract: `vitest -u` for the ipc-contract-integrity snapshot; verify single-channel diff; remove `'relationship:'` from the legacy/reserved set; assert security-whitelist passes.

## Dev Notes

### Previous Story Intelligence (Story 55.1)

- 55.1 adds `entities.last_verified_at` (nullable DATETIME), backfilled from `linkedin_diff_checked`/`linkedin_diff_applied` observations, surfaced to the renderer as `lastVerifiedAt` via the explicit `entityToContact.ts` projection. This story READS that column for the verification-recency half of the ranking.
- 55.1 established a dedicated verify write path (repo method separate from the generic update allowlist) — you only read here, no write.
- 55.1 may add `idx_entities_last_verified`. Reuse it; don't duplicate.
- If 55.1 has not merged yet, coordinate: this story's query references `last_verified_at`. It can be developed against a branch that includes 55.1's migration.

### Why the UI is dead (evidence)

`docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` UU-6: "`EngagementSuggestionsTab` renders `days_since_contact` and reconnect actions, but `getEngagementSuggestions`/`getConnectionRecommendations` exist only in renderer code — no handler, no service, not in preload channels. Dead shell." O-3 notes `SuggestionScoringService`'s exponential decay "is already written and reusable for ranking."

### Read-first files

- `src/renderer/src/components/intelligence/components/EngagementSuggestionsTab.tsx` — the consumer. Presentational; receives `suggestions` prop. Reads `contact_id`, `contact_name`, `urgency`, `title`, `description`, `context.days_since_contact`, `recommended_actions[]` (renders up to 2). **Note:** the action buttons currently have no `onClick` — they are display-only. Wiring an action (`updateRecommendationStatus`) is OUT of scope; producing the data is in scope.
- `src/renderer/src/hooks/intelligence/useConnectionRecommendations.ts:77` — the dead call: `relationshipClient.getEngagementSuggestions({ limit, urgency: 'medium' })`. Also calls `getConnectionRecommendations` (still dead — OUT of scope; it logs a warn and renders nothing, which is acceptable).
- `src/renderer/src/components/intelligence/types/connectionRecommendationTypes.ts:55-79` — the `EngagementSuggestion` contract (snake_case). Match it exactly.
- `src/services/kg/integrations/SuggestionScoringService.ts` — REUSE. `computeRecencyScore(lastSeenAt): number` (90-day half-life, `Math.exp((-LN2*daysAgo)/90)`). Curve: today=1.0, 30d=0.79, 90d=0.50, 365d=0.06. Also `computeFrequencyScore`/`computeScore` if you later fold in interaction frequency.
- `src/electron/handlers/migrated/duplicateHandlers.ts` / `networkHandlers.ts` — handler `factory.register` shape.
- `src/electron/handlers/registerHandlers.ts` — registration hub (services threaded, `kgRelationshipService` L445).
- `src/electron/handlers/securityConfig.ts` — `channelWhitelist` (the missing mirror for `relationship:`).
- `tests/unit/architecture/ipc-contract-integrity.test.ts` — scans `src/electron/handlers/migrated` + `src/plugins` for `channel:` literals; snapshot at `__snapshots__/ipc-contract-integrity.test.ts.snap`; `LEGACY_OR_RESERVED_PREFIXES` at L226 holds `'relationship:'` today.

### The three IPC mirrors (mostly already satisfied)

MEMORY "new prefix = three synchronized updates": (a) `ALLOWED_CHANNEL_PREFIXES` in `src/main/preload/helpers/channels.ts` — already has `relationship:`; (b) `PRELOAD_PREFIXES` in `src/electron/handlers/channelRegistry.ts:47` — already has it; (c) `channelWhitelist` in `src/electron/handlers/securityConfig.ts` — **MISSING, add it (AC5)**. Since the prefix already exists in (a)/(b), you are NOT introducing a new prefix — just closing gap (c).

### Degradation & "never verified" policy (decide + document)

Two reasonable policies when both `last_verified_at` and `last_interaction_date` are NULL:

1. **Exclude** — a contact with zero freshness signal isn't a "reconnect" candidate (nothing to be stale relative to). Simpler, avoids noise.
2. **Include as maximally stale** — use `created_at` as the fallback signal so brand-new-but-never-verified contacts surface.
   Recommend policy 1 for v1 (matches "reconnect before relationships go cold" — you need a prior touch). State the choice in the service doc-block and cover it in tests.

### Naming conventions

- Service/handler internals: `snake_case` SQL, `camelCase` TS methods. Handler dependency interface: narrow.
- **Returned payload: snake_case** (the renderer does not transform this client). This is the one place to resist the usual camelCase instinct.

### Testing standards

- Vitest + real in-memory SQLite. Seed deterministic timestamps (freeze `Date.now()` via the project's clock/util if available, else pass timestamps relative to a fixed base).
- Assert the snake_case keys literally (a camelCase leak here is the classic silent-empty-UI bug).

### What this story does NOT do

- ❌ No new renderer components; no changes to `EngagementSuggestionsTab`.
- ❌ Does NOT implement `getConnectionRecommendations` / `updateRecommendationStatus` / other `RelationshipIntelligenceOperations` methods (all still dead — separate scope).
- ❌ Does NOT create the interaction data (55.4) — only reads it if present.
- ❌ No dashboard tile / sort (55.3).

### Project Structure Notes

CREATE:

- `src/services/kg/relationship/EngagementSuggestionService.ts` (or extend existing relationship service)
- `src/electron/handlers/migrated/relationshipHandlers.ts`
- `src/electron/handlers/migrated/relationship-services.types.ts`
- Tests under `tests/unit/` (service + handler) and contract snapshot update.

UPDATE:

- `src/electron/handlers/registerHandlers.ts` (wire the new register fn)
- `src/electron/handlers/securityConfig.ts` (whitelist)
- `tests/unit/architecture/ipc-contract-integrity.test.ts` (remove `relationship:` from legacy set; regenerate snapshot)
- (optional) `src/renderer/src/ipc/operations/intelligenceOperations.ts` (return type)

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-55-freshness-cockpit.md` § "Story 55.2" (L788-801); FR-AR26 (L75).
- Architecture review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` UU-6, O-3.
- MEMORY.md → "client transform must match consumer key shape"; "new prefix = three synchronized updates"; "contract test scans plugin handler dirs"; "registration ≠ reachability"; "Narrow handler-service interfaces"; "Thin IPC handlers".

## Open Questions for Architect (resolve before merging the story PR)

1. **Urgency thresholds.** Exact day cutoffs for high/medium/low. Recommend aligning with the 6-month (unverified) / 12-month (outdated-info insight) boundaries used in 55.3 so the surfaces agree.
2. **Never-verified policy.** Exclude vs. include-with-`created_at`-fallback (Dev Notes). Pick one.
3. **Candidate source.** Read from `contact_list_cache` (fast, denormalized name/interaction) joined to `entities.last_verified_at`, or straight from `entities`? Cache-join is recommended for the <200ms budget shared with 55.3 — confirm the cache is authoritative enough for this ranking.
4. **Does `relationship:` stay a broad prefix or become an exact-channel whitelist entry?** Broad `relationship:*` opens the door for future methods (getConnectionRecommendations) but whitelists dead channels; an exact entry is tighter. Recommend exact-channel for now.

## Review Triage Log

### 2026-07-13 — Review pass

- intent_gap: 1: (high 1)
- bad_spec: 1: (high 1)
- patch: 5: (medium 2, low 3)
- defer: 3: (low 3)
- reject: 2
- addressed_findings:
  - none — the intent_gap dominates the cascade; code was NOT patched or committed. All lower findings are moot until the intent decision lands.

**intent_gap (HIGH):** Story premise invalid. `EngagementSuggestionsTab` / `ConnectionRecommendationsPanel` / `RecommendationCard` are **not on disk** (verified: `find src/renderer -iname '*EngagementSuggestion*'` → none; `useConnectionRecommendations` is imported by no component). The story exists to "resurrect a fully-built renderer with no backend," but that renderer has been removed. The backend has zero live consumers → zombie feature.

**bad_spec (HIGH):** The spec's load-bearing constraint ("return snake_case because `relationshipClient` does NOT camel-transform") is false. `relationshipClient` = `createIPCClient('relationship', defaultConfig)` and `transformIPCResponse` runs `deepTransformKeysToCamel` on `result.data`. So the deliberately snake_case payload arrives camelCased; the tightened `ServiceResult<EngagementSuggestion[]>` (snake_case type) then misrepresents the runtime shape. Contract direction (snake vs camel) needs a decision.

**patch (deferred behind the gate, NOT applied):**

- `[medium]` Future-dated `last_verified_at`/`last_interaction_date` not clamped to `now` → `max()` picks the future value → genuinely-stale contact scores 1.0 and never surfaces. (`EngagementSuggestionService`)
- `[medium]` `urgency` Zod `z.enum` hard-rejects an unknown value instead of ignoring the filter (`.catch(undefined)`).
- `[low]` Description hardcodes "since your last **verified** contact" even when the signal is interaction-only.
- `[low]` `context.last_interaction` is set to `recencyIso`, which may be a verification timestamp, not an interaction one.
- `[low]` In-file `EngagementSuggestion` comment claims "mirrors the renderer contract EXACTLY" but it narrows `suggestion_type` and omits `context.trigger_event`/`relevant_content`.

**i18n note (folds into intent):** the backend bakes user-facing English prose (`title`, `description`, action labels) into the payload — a CLAUDE.md i18n violation and a sign the backend shouldn't generate display strings for an absent UI. Reinforces that the render layer must be designed first.

**defer (pre-existing, not this story):** OR-across-two-tables predicate can't use an index (the "index-friendly / <200ms" claim is unsupported at scale); cache-lag can exclude a just-verified contact not yet in `contact_list_cache`; the orphan hook requests `urgency:'medium'`, which would drop the most-urgent `high` tier if ever wired.

**reject:** two-clock-read on sort-key vs displayed-days (harmless, frozen in tests); both-signals-unparseable row silently dropped (`last_interaction_date` is TEXT/ISO in practice, `last_verified_at` is ISO from 55.1 — misparse path not reachable with real data).

### 2026-07-13 — Review pass (follow-up on done spec)

- intent_gap: 0
- bad_spec: 0
- patch: 3: (medium 1, low 2)
- defer: 7: (medium 3, low 4)
- reject: 3
- addressed_findings:
  - `[medium]` `[patch]` **Handler happy-path test was RED on the branch.** 55.5's repoint of the candidate query to `entities.last_interaction_at` was never mirrored into `relationshipHandlers.test.ts`'s hand-rolled `entities` schema (only `last_verified_at`), so the SELECT errored and the handler returned `success:false`. Added `last_interaction_at DATETIME` to the test's `CREATE TABLE`; 3/3 handler tests now pass. (Verified pre-existing at clean HEAD — not introduced by this pass.)
  - `[low]` `[patch]` **AC7 determinism gap.** The recency-score sort had no tiebreaker, so equal-score contacts ordered by arbitrary SQLite row order at the `limit` boundary. Added a `contact_id` secondary sort key.
  - `[low]` `[patch]` **Doc-block inaccuracy.** The header claimed future signals are "clamped to now" but the code _rejects_ them (`rejectFuture` → null). Corrected the comment and documented the tiebreaker.

## Auto Run Result

### 2026-07-13 — Follow-up review pass (re-review of `done` spec)

Triggered by a `/bmad-dev-auto 55-2` invocation. Reviewed Story 55.2's own contribution (commit `b13a6e0ad`) with Blind Hunter (`bmad-review-adversarial-general`) and Edge Case Hunter (`bmad-review-edge-case-hunter`) at Opus capability, then reconciled every finding against the CURRENT on-disk code (which 55.5 had further modified). Note: `sprint-status.yaml` listed 55.2 as `ready-for-dev`, but the code is committed and already merged into `dev` — that tracker line was stale.

**Key reconciliation:** the reviewers' single HIGH finding — the interaction axis reading the dead `contact_list_cache.last_interaction_date` — was already fixed in-tree by 55.5's repoint to `entities.last_interaction_at`. Not a live defect.

**Patches applied (3):**

- Fixed a genuinely-RED test: `relationshipHandlers.test.ts`'s synthetic `entities` schema was missing `last_interaction_at`, so the happy-path test errored on the branch. Added the column.
- Added a `contact_id` sort tiebreaker so equal-score ordering is deterministic (AC7).
- Corrected the service doc-block ("clamped" → "rejected") and documented the tiebreaker.

**Files changed:**

- `src/services/kg/relationship/EngagementSuggestionService.ts` — sort tiebreaker + doc-block accuracy (behavior unchanged except deterministic tie ordering).
- `tests/unit/handlers/relationshipHandlers.test.ts` — added `last_interaction_at` to synthetic schema (test fix).
- `_bmad-output/implementation-artifacts/deferred-work.md` — 7 deferred findings recorded.

**Deferred (7):** verification-vs-interaction ranking semantics; silent drop of future/unparseable-signal candidates (no log); synthetic-schema test fidelity (migration-backed fixtures); non-ISO local-time parse in `toMs`; no minimum-staleness floor; OR-across-two-columns index defeat + score-before-limit; over-wide renderer `EngagementSuggestion` type. See `deferred-work.md`.

**Rejected (3):** interaction-column HIGH (already fixed by 55.5); two-clock read on sort-key vs displayed-days (harmless, frozen in tests); backend/renderer type-mirror drift (accepted backend-only-groundwork risk, subsumed by the over-wide-type defer).

**Verification:** all 21 targeted tests green (service 11, handler 3, contract 7); `EngagementSuggestionService.ts` typecheck + `eslint --max-warnings=0` clean; contract snapshot unchanged (still the single `relationship:getEngagementSuggestions` channel). Pre-existing branch-wide type errors in unrelated files (`entityToContact.test.ts` `deleted_at`, `SuggestionCard.test.tsx` jest-dom, encrypted-SQLite fork type split) are not caused by this pass.

**Residual risk:** low. Changes are localized; behavior is unchanged except deterministic tie-ordering. The substantive design questions (verification-vs-interaction weighting, staleness floor) are deferred product decisions with no live UI consumer today.

**Follow-up review recommended:** false — three localized, verified fixes; no independent re-review warranted.

### 2026-07-13 — Resolution (backend-only, convention + i18n)

Maintainer resolved the intent gap: **ship as backend-only groundwork**, match the app-wide IPC convention, and localize via i18n. Re-derived accordingly:

- **Convention:** the service still emits **snake_case** at the IPC boundary; the renderer `relationshipClient` applies the standard camelCase transform, so `EngagementSuggestion` in `connectionRecommendationTypes.ts` is now **camelCase** (`contactId`, `daysSinceContact`, …) and the operation return type follows. Type now matches runtime — the earlier snake/camel contradiction is gone.
- **i18n:** no user-facing prose in the payload. The backend returns `title_key`, `description_key`, `description_params` (`{name, days}`), and per-action `action_key`; keys added to `en.json`/`fr.json` under `suggestions.reconnect.*` and `suggestions.action.*` (en/fr parity validated). Resolves the i18n finding.
- **Patches folded in from the review:** future-dated freshness signals are now **rejected** (not clamped to now — clamping would still make a stale contact look fresh) so ranking falls back to the trustworthy signal; `context.recency_source` (`'verification'|'interaction'`) reports which signal drove the score; `context.last_interaction` now carries the **actual** interaction date (null when verification-only), not the recency signal; handler `urgency` uses `.catch(undefined)` so an unknown tier drops the filter instead of hard-failing.
- **Deferred (unchanged):** the OR-across-two-tables candidate query is a scan (fine at personal-CRM scale); cache-lag exclusion; the orphan hook's `urgency:'medium'` request — all recorded below and irrelevant until a UI is (re)built.

**Verification:** `npm run typecheck` clean (main + renderer); `eslint --max-warnings=0` clean on all changed production files; `validate-i18n` en/fr parity OK; tests green — service **10**, handler **3**, contract **7**. Contract snapshot diff still = only `relationship:getEngagementSuggestions`.

### 2026-07-13 — Original blocker (now resolved)

Status: **blocked** (superseded)

**Blocking condition:** intent gap — Story 55.2 is specified as "a working backend for the dead UI," but the UI (`EngagementSuggestionsTab` and the connection-recommendations panel/cards) has been **removed from the codebase**. The backend was implemented and fully passes its own ACs, but it has no live consumer, and the spec's snake_case contract premise is contradicted by the renderer client's camelCase transform. Completing this meaningfully requires a human decision:

1. Is Epic 55's reconnect UI being restored (and in which story), or is 55.2 intended as backend-only groundwork?
2. Contract direction: emit snake_case + disable transform for this channel, OR emit snake_case + flip the renderer `EngagementSuggestion` type to camelCase (matching the app-wide transform convention)?
3. Should the backend generate display prose at all, or return structured data for the (future) UI to render + localize?

**Work preserved (NOT committed):** the full backend implementation (service + handler + narrow types + tests + whitelist + contract-snapshot update) is saved as a patch at `{CLAUDE_JOB_DIR}/tmp/story-55-2-backend-work.patch`. It typechecks clean, lints clean, and its 22 targeted tests pass in isolation. It was deliberately left uncommitted so PR #624 (Story 55.1) stays pristine and no zombie feature ships.

**Verification performed:** `npm run typecheck` clean; `eslint --max-warnings=0` clean on the 6 production files; 28 affected tests green (service 8, handler 3, contract 7, registry 10); snapshot diff = only `relationship:getEngagementSuggestions`. UI-absence and camelCase-transform facts independently confirmed via `find`/`grep` and `createIPCClient.ts`.

**Residual risk if shipped as-is:** a tested-but-unconsumed backend whose declared type (snake_case) disagrees with its runtime shape (camelCased by the client) — a trap for whoever later rebuilds the UI.

## Dev Agent Record

### Agent Model Used

claude-opus-4-8[1m] (implementation subagent: personalflow-backend; review: bmad-review-adversarial-general + bmad-review-edge-case-hunter)

### Debug Log References

### Completion Notes List

### File List

## Review Findings

### 2026-07-14 — Code review (PR #639, Sonnet layers: Blind Hunter + Edge Case Hunter + Acceptance Auditor)

Reviewed the PR #639 code delta (Story 55.2 AC7 tiebreaker + doc-block; `UnifiedDedupMatcher` null-source guard; handler-test schema fix). Triage: 0 decision-needed, 4 patch, 1 defer, 0 dismissed. The merged code is correct for real data; findings are test-coverage + robustness/terminology polish.

- [x] [Review][Patch] `[medium]` No null-source regression test for the dedup guard — the `null.trim()` crash-fix has no test asserting null `aSource`/`bSource` does not throw; a future revert to `!== undefined` would silently reintroduce the scan-aborting crash [tests/unit/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher.test.ts]
- [x] [Review][Patch] `[medium]` No tie-ordering test for the AC7 tiebreaker — every existing ranking test uses distinct scores, so the `|| contact_id` branch is never exercised [tests/unit/services/kg/relationship/EngagementSuggestionService.test.ts]
- [x] [Review][Patch] `[low]` Tiebreaker uses locale-dependent `localeCompare` (contradicts the "fully deterministic (AC7)" doc claim across ICU/locale variants; also a throw-path if `contact_id` were null). Use a locale-independent primitive compare (`a < b ? -1 : a > b ? 1 : 0`) [src/services/kg/relationship/EngagementSuggestionService.ts:173]
- [x] [Review][Patch] `[low]` Sibling test still titled/commented "clamps a future-dated signal to now" while the code (and the corrected doc-block) _rejects_ future signals [tests/unit/services/kg/relationship/EngagementSuggestionService.test.ts:173]
- [x] [Review][Defer] `[low]` Empty/whitespace-only `source` treated as same-source (`'' != null` passes the guard); pre-existing under the prior `!== undefined` too, and only ever downgrades a match band (conservative) [src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher.ts:221] — deferred, pre-existing
