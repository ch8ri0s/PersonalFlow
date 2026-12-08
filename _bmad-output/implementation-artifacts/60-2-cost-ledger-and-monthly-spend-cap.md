# Story 60.2: Cost Ledger & Monthly Spend Cap

Status: backlog

> **Held 2026-12-08: re-plan before use.** Epic 60 is deferred past the Contact-Focused Release (`planning-artifacts/sprint-change-proposal-2026-12-08.md`). Do not start this story from the text below. Corrections verified against code on 2026-12-08:
>
> - Replace "two-lock egress with `hasConsent`" with the activation gate (see 60-1 AC5) plus `verifyRequest` plus the cap. Gate order in 60-3 stays: consent, then cap and ledger (one transaction), then allowlist, then send.
> - Migration filename and number come from the migration directory at build time (latest is `20261127000000`). Follow the self-contained native-ESM migration rules in `src/database/CLAUDE.md`.
> - Depends on the re-planned 60-1.

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a cost-conscious user,
I want every Parallel API call priced into a local ledger with a monthly spend cap I control,
so that web research can never generate surprise costs — the cap is a hard guard, not a dashboard.

**Epic context:** Story 60.2 builds the **money-safety layer** for Epic 60. Story 60.1 shipped the connection + consent + egress plumbing; 60.2 adds the local cost ledger and the atomic spend-cap guard that every future outbound Parallel call site (the research send in 60.3, and Monitor polling in Epic 47) MUST pass through. No research is sent in this story — it wires the ledger + cap chokepoint and the spend-display UI so 60.3 can gate its send on them.

**Audience:** Backend (new migration + plugin-internal ledger service + IPC) + the Parallel settings section from 60.1 (spend display + editable cap).

**Non-negotiable:** the cap is a **hard block**, evaluated BEFORE any network send, and the cap-check + ledger-write are **atomic in one SQLite transaction** so overshoot is bounded to already-in-flight requests. "Visibility ≠ control" — the number on screen is a side effect; the transaction is the guard.

## Acceptance Criteria

1. **AC1 — `parallel_cost_ledger` table (FR-PE17).** A new migration `src/database/migrations/<timestamp>-add-parallel-cost-ledger.ts` (follow the `import type Database from 'better-sqlite3-multiple-ciphers'` + synchronous `db.exec()` pattern of `20260220000000-add-workflow-activity-tables.ts`) creates `parallel_cost_ledger` with snake_case columns: `id TEXT PRIMARY KEY`, `timestamp TEXT NOT NULL`, `action_type TEXT NOT NULL` (e.g. `'research'`, `'monitor'`), `processor TEXT NOT NULL` (the Parallel API tier/endpoint used), `cost_usd REAL NOT NULL`, `entity_id TEXT` (nullable reference to the researched contact), `created_at TEXT NOT NULL DEFAULT (datetime('now'))`. Index on `(timestamp)` (for month-window sums). Include a `down()` that drops the index then the table + a migration test in `tests/unit/database/migrations.test.ts`.

2. **AC2 — Single ledger chokepoint (FR-PE17).** A new plugin-internal `src/plugins/parallel/services/ParallelCostLedger.ts` (using the injected `context.db: IDatabaseAccess` — NOT a `src/repositories` import, which the plugin boundary forbids) exposes the ONE method all cost-recording call sites must use: `recordCostOrBlock(input: { actionType: string; processor: string; costUsd: number; entityId?: string }): { allowed: boolean; monthTotalUsd: number; capUsd: number }`. Any future outbound-cost call site (Story 60.3, Epic 47) records through this method — no other code inserts into `parallel_cost_ledger`.

3. **AC3 — Atomic cap-check + ledger-write (FR-PE18).** `recordCostOrBlock` runs inside a single `IDatabaseAccess.withTransaction` (synchronous callback per project convention): it (a) sums `cost_usd` for the current calendar month, (b) if `monthSum + costUsd > capUsd` returns `{ allowed: false, … }` and writes NO row, (c) otherwise inserts the ledger row and returns `{ allowed: true, … }`. Because check and insert share one transaction, concurrent calls cannot both slip past the cap — overshoot is bounded to requests already in flight (not yet recorded). The estimated per-request cost is charged at reserve time (v1: estimated == charged; reconciliation of actual cost is out of scope).

4. **AC4 — Monthly cap setting, editable, modest default (FR-PE18).** The cap is stored as a setting (`parallel.spend_cap_usd`, default `5`) read via `SettingsService`/`context.settingsService`. It is editable from the Parallel settings section. `recordCostOrBlock` reads the current cap on every call (never caches a stale value). No cap value below `0` is accepted; missing/invalid → default `5`.

5. **AC5 — Spend display in settings (UX-PE4).** **Given** the Parallel section (from 60.1), **when** the user views it, **then** it shows the current calendar month's cumulative spend and a per-action cost history (from the ledger), plus the editable monthly cap. All snake_case→camelCase transformation happens ONLY at the IPC handler (NFR-PE8); all strings i18n (NFR-PE7).

6. **AC6 — Hard block on cap reached (FR-PE18).** **Given** the month's cap is reached, **when** any outbound Parallel call is attempted, **then** `recordCostOrBlock` returns `{ allowed: false }` BEFORE any network send occurs, and the caller surfaces a user-readable "monthly spend cap reached" message with the reason. (In this story the only caller is a test harness / the 60.3 seam; 60.3 wires the real research send behind it.)

7. **AC7 — Month rollover (FR-PE18).** **Given** a new calendar month, **when** the first call is attempted, **then** the month-sum window resets automatically (sum filters `timestamp >= start-of-current-month`), historical rows are retained (never deleted), and the cap applies fresh. The month boundary uses the same clock/timezone convention as `datetime('now')` used elsewhere.

8. **AC8 — IPC surface (NFR-PE8).** New `parallel:` channels registered through the plugin's `registerParallelHandlers` (extending 60.1): `parallel:getSpend` → `{ month_total_usd, cap_usd, month_start }`; `parallel:getLedger` (paginated per-action history); `parallel:setSpendCap` (`{ cap_usd }`, validated ≥ 0). Snake_case payloads; Zod schemas under `schemas.parallel.*`. Adding these channels updates the IPC contract snapshot + handler count test (fix both in the same PR).

## Tasks / Subtasks

- [ ] **Task 1 — Migration** (AC: 1)
  - [ ] 1.1 Create `src/database/migrations/<timestamp>-add-parallel-cost-ledger.ts` (`up`/`down`, synchronous `db.exec`, `import type Database from 'better-sqlite3-multiple-ciphers'`). Columns + `(timestamp)` index per AC1.
  - [ ] 1.2 Add a migration test (table creation + rollback) to `tests/unit/database/migrations.test.ts`.

- [ ] **Task 2 — `ParallelCostLedger` chokepoint** (AC: 2, 3, 4, 7)
  - [ ] 2.1 Create `src/plugins/parallel/services/ParallelCostLedger.ts` constructed with `context.db` (`IDatabaseAccess`) and `context.settingsService`.
  - [ ] 2.2 Implement `recordCostOrBlock(input)` inside one `db.withTransaction(...)` (synchronous callback; may need a cast per the IDatabaseAccess convention). Read cap via `settingsService.getSetting('parallel.spend_cap_usd')` with default 5. Sum current-month `cost_usd`. Block-or-insert per AC3. Return `{ allowed, monthTotalUsd, capUsd }`.
  - [ ] 2.3 Month-window helper: compute start-of-month string compatible with the stored `timestamp` format; use `all(...)[0]` for the SUM read (IDatabaseAccess has no `get`).
  - [ ] 2.4 `getMonthSpend(): { monthTotalUsd, capUsd, monthStart }` and `getLedger({ limit, offset }): LedgerRow[]` read methods for the IPC layer.
  - [ ] 2.5 `setSpendCap(capUsd)` validates `capUsd >= 0` and writes the setting.
  - [ ] 2.6 Construct `ParallelCostLedger` in `ParallelPlugin.onLoad` and pass it into the handler services object.

- [ ] **Task 3 — IPC** (AC: 5, 6, 8)
  - [ ] 3.1 Extend `src/plugins/parallel/handlers/parallelHandlers.ts` with `parallel:getSpend`, `parallel:getLedger`, `parallel:setSpendCap` (factory.register; return channels into `registeredChannels`).
  - [ ] 3.2 Zod schemas under `schemas.parallel.*` (snake_case; `cap_usd: z.number().min(0)`).
  - [ ] 3.3 snake_case→camelCase transformation only at the IPC boundary (the typed client auto-transforms).
  - [ ] 3.4 Update IPC contract snapshot + handler registration-count test.

- [ ] **Task 4 — Spend-display + cap UI** (AC: 4, 5)
  - [ ] 4.1 Extend `ParallelIntegrationSection.tsx` (from 60.1) with a spend card: current-month cumulative spend, per-action history list (stable IDs, never array indices), and an editable monthly cap `Input` with Save.
  - [ ] 4.2 i18n keys under `settings.integrations.parallel.spend.*` (en.json, fr.json, `tests/setup/i18n-setup.ts`).
  - [ ] 4.3 Accessibility: labeled input, `aria-label` on any icon-only control.

- [ ] **Task 5 — Tests** (AC: 1–8)
  - [ ] 5.1 Ledger unit tests with REAL in-memory SQLite (`vi.unmock('better-sqlite3'); vi.unmock('better-sqlite3-multiple-ciphers');`, manual `CREATE TABLE` in `beforeEach`, per the Story 15.1 test pattern): record below cap → row written + `allowed:true`; record that would exceed cap → NO row + `allowed:false`.
  - [ ] 5.2 **Atomicity test:** interleave two `recordCostOrBlock` calls near the cap boundary; assert total recorded never exceeds cap by more than one in-flight request; assert no partial rows on a blocked call.
  - [ ] 5.3 Month-rollover test: seed rows in a prior month; assert they are excluded from the current-month sum and retained in `getLedger`.
  - [ ] 5.4 Cap-setting test: default 5 when unset; reads fresh cap each call (change cap between calls, assert new value honored); rejects negative.
  - [ ] 5.5 Handler tests: `getSpend`/`getLedger`/`setSpendCap` shapes; snake_case→camelCase transform.
  - [ ] 5.6 Component test: spend card renders month total + history + editable cap; uses i18n keys.

## Dev Notes

### Previous Story Intelligence (Story 60.1)

- **Plugin shell exists.** `ParallelPlugin` (`src/plugins/parallel/index.ts`), `ParallelConnector`, `ParallelHttpClient`, `ParallelApiKeyStore`, and `registerParallelHandlers` (`src/plugins/parallel/handlers/parallelHandlers.ts`) were created in 60.1. 60.2 EXTENDS them — do not re-create. Add `ParallelCostLedger` to the services constructed in `onLoad` and threaded into the handler services object.
- **`PluginContext` gives you `db` and `settingsService`.** `context.db: IDatabaseAccess | null` and `context.settingsService: SettingsService` are already injected (`src/plugins/core/types.ts:165-200`). Use them — the plugin boundary forbids importing `src/repositories/**`, so the ledger owns its SQL via `IDatabaseAccess`, NOT a repository class.
- **Channels are `parallel:` (flat), not `kg:parallel:`.** Established in 60.1.
- **Settings via `SettingsService`, not a `Consent` entity.** Consent (60.1) lives in `ConsentService`; the spend cap is an ordinary setting (`parallel.spend_cap_usd`). Keep them distinct.
- **Two-lock egress already exists.** 60.1 wired `hasConsent('parallel')` + `NetworkAllowlistService.verifyRequest`. 60.2 adds a THIRD gate — the cap — which 60.3 evaluates before send. Order in 60.3 will be: consent → cap (`recordCostOrBlock`) → allowlist → send.

### Existing infrastructure to REUSE

| Need                     | Reuse                                                               | Source                                                                                                                                 |
| ------------------------ | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Migration pattern        | synchronous `db.exec`, `import type Database`                       | `src/database/migrations/20260220000000-add-workflow-activity-tables.ts`                                                               |
| Plugin DB access         | `context.db: IDatabaseAccess` (`withTransaction`, `prepare`, `all`) | `src/plugins/core/types.ts:165-200`; MEMORY: "IDatabaseAccess has no get — use all()[0]", "withTransaction callback stays synchronous" |
| Settings read/write      | `context.settingsService.getSetting/setSetting`                     | `SettingsService`                                                                                                                      |
| IPC handler factory      | `factory.register({ channel, schema, rateLimit, handler })`         | `src/electron/handlers/ipcHandlerFactory.ts:78`                                                                                        |
| Real-SQLite test harness | `vi.unmock(...)` + in-memory DB + `beforeEach` `CREATE TABLE`       | `_bmad-output/implementation-artifacts/15-1-activity-registry-and-first-integration.md` (Testing Standards)                            |

### Architecture decisions

- **Ledger is plugin-internal, table is global.** Migrations run at app boot regardless of plugins, so `parallel_cost_ledger` lives in `src/database/migrations/`. The _access_ is plugin-internal via `context.db` (no cross-boundary repository import).
- **Reserve-before-send, not charge-after.** The cost is known before the call (fixed per-request price), so the ledger row is written (reserved) atomically with the cap check BEFORE the network send. This is what bounds overshoot to in-flight requests. If a send later fails, the story does NOT auto-refund the row in v1 (a failed research still consumed a reserved slot — acceptable and conservative; reconciliation is a later concern). Note this trade-off in the PR.
- **Cap read fresh every call.** Never cache the cap in the ledger instance — the user may lower it mid-session and the next call must honor it (mirrors the "cloud consent is real-time" rule from Story 29.4).
- **Calendar-month window, retained history.** No row is ever deleted by cap logic; the window is a `WHERE timestamp >= <month start>` filter.

### What this story does NOT do

- No network send, no research payload — Story 60.3 calls `recordCostOrBlock` before its Task API call.
- No Monitor polling costs — Epic 47 records through the same chokepoint later.
- No cost reconciliation (actual vs estimated) — v1 treats them as equal.
- No per-provider cost breakdown beyond `action_type`/`processor`.

### Project Structure Notes

Files to CREATE:

- `src/database/migrations/<timestamp>-add-parallel-cost-ledger.ts`
- `src/plugins/parallel/services/ParallelCostLedger.ts`
- Tests under `tests/unit/plugins/parallel/**`, `tests/unit/database/migrations.test.ts` (extend)

Files to UPDATE:

- `src/plugins/parallel/index.ts` — construct `ParallelCostLedger`, thread into handler services
- `src/plugins/parallel/handlers/parallelHandlers.ts` — 3 new channels
- `src/renderer/src/components/settings/panels/ParallelIntegrationSection.tsx` — spend card + cap input
- `src/electron/validation/schemas.ts` — `schemas.parallel.*` additions
- `src/renderer/src/i18n/locales/en.json` + `fr.json`, `tests/setup/i18n-setup.ts`
- IPC contract snapshot + handler count test

### References

- Epic: `_bmad-output/planning-artifacts/epics/epic-60-parallel-contact-research.md` § "Story 60.2", FR-PE17, FR-PE18, NFR-PE7, NFR-PE8
- Previous story: `_bmad-output/implementation-artifacts/60-1-connect-parallel-ai-with-explicit-consent.md`
- Migration + real-SQLite test pattern: `_bmad-output/implementation-artifacts/15-1-activity-registry-and-first-integration.md`
- Plugin context (`db`, `settingsService`): `src/plugins/core/types.ts:165-200`
- IDatabaseAccess conventions: project MEMORY.md (`no get`, `withTransaction synchronous`, `prepare LRU-caches`)

## Open Questions for Architect (resolve before merging the story PR)

1. **Estimated-cost source.** Where does the per-request estimate come from — a static price constant in `ParallelHttpClient`, or a value returned by the Parallel API? 60.3 needs the same number for its preview. Pin one source of truth (recommend a constant in the vendor-isolated client, updated if Parallel pricing changes).
2. **Failed-send refund.** Confirm the v1 no-refund stance (a failed research keeps its reserved ledger row) is acceptable, or specify a compensating delete inside 60.3's failure path.
3. **Timezone of the month window.** `datetime('now')` is UTC in SQLite; confirm the cap window should be UTC-month vs local-month (affects rollover timing for users near month boundaries).

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
