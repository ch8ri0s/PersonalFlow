# Story 55.2: Reconnect Suggestions — a Working Backend for the Dead UI

Status: ready-for-dev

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

- Epic: `_bmad-output/planning-artifacts/epics.md` § "Story 55.2" (L788-801); FR-AR26 (L75).
- Architecture review: `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` UU-6, O-3.
- MEMORY.md → "client transform must match consumer key shape"; "new prefix = three synchronized updates"; "contract test scans plugin handler dirs"; "registration ≠ reachability"; "Narrow handler-service interfaces"; "Thin IPC handlers".

## Open Questions for Architect (resolve before merging the story PR)

1. **Urgency thresholds.** Exact day cutoffs for high/medium/low. Recommend aligning with the 6-month (unverified) / 12-month (outdated-info insight) boundaries used in 55.3 so the surfaces agree.
2. **Never-verified policy.** Exclude vs. include-with-`created_at`-fallback (Dev Notes). Pick one.
3. **Candidate source.** Read from `contact_list_cache` (fast, denormalized name/interaction) joined to `entities.last_verified_at`, or straight from `entities`? Cache-join is recommended for the <200ms budget shared with 55.3 — confirm the cache is authoritative enough for this ranking.
4. **Does `relationship:` stay a broad prefix or become an exact-channel whitelist entry?** Broad `relationship:*` opens the door for future methods (getConnectionRecommendations) but whitelists dead channels; an exact entry is tighter. Recommend exact-channel for now.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
