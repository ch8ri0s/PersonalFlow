# Story 46.2: Database Schema — Scan State + 6-Month Interaction Store

Status: draft

## Story

As a developer,
I want a dedicated SQLite schema for Outlook Web scan state and sender interaction history,
so that the scan orchestrator (Story 46.5) can resume interrupted scans, and the ranking step (Story 46.6) has a 6-month rolling interaction count to work with.

**Epic context:** This is a pure data-layer story — no UI, no IPC changes, just a migration and its repository. It must land before Stories 46.3, 46.5, and 46.6 can be implemented.

**Schema design rationale:**
- `outlook_web_scan_state` mirrors `gmail_scan_state` (singleton row, `id = 1`). Tracks the current scan's progress so a crash or app close during scan doesn't lose all progress.
- `outlook_sender_interactions` is the rolling 6-month tally. Each unique sender email is one row. `interaction_count` is weighted: sent reply = 2 points, received non-noise = 1 point. `last_interaction_at` drives recency scoring in `SuggestionScoringService`. The table is pruned to interactions within the last 6 months on each scan completion.
- No `gmail_*` tables are touched.

## Acceptance Criteria

1. **AC1 — Migration file created.** A new migration at `src/database/migrations/20260516000000-add-outlook-web-scan-tables.ts` (timestamp = story authoring date; adjust if another migration is added on the same day) creates both tables via `db.exec()` with `CREATE TABLE IF NOT EXISTS`.

2. **AC2 — `outlook_web_scan_state` schema.**
   ```sql
   CREATE TABLE IF NOT EXISTS outlook_web_scan_state (
     id INTEGER PRIMARY KEY DEFAULT 1,
     status TEXT NOT NULL DEFAULT 'idle',
     started_at TEXT,
     folder TEXT,                      -- 'inbox' | 'sent' | null (current folder being scanned)
     rows_extracted INTEGER DEFAULT 0, -- cumulative rows extracted this scan
     rows_classified INTEGER DEFAULT 0,
     last_error TEXT,
     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   INSERT OR IGNORE INTO outlook_web_scan_state (id) VALUES (1);
   ```
   - Singleton enforced by `id PRIMARY KEY DEFAULT 1` + `INSERT OR IGNORE`.
   - `folder` column tracks which folder the scan was processing when interrupted, enabling resume.

3. **AC3 — `outlook_sender_interactions` schema.**
   ```sql
   CREATE TABLE IF NOT EXISTS outlook_sender_interactions (
     email TEXT PRIMARY KEY,
     display_name TEXT,
     interaction_count INTEGER NOT NULL DEFAULT 0,
     reply_count INTEGER NOT NULL DEFAULT 0,   -- sent-folder rows (weight 2x)
     first_seen_at TEXT NOT NULL,
     last_interaction_at TEXT NOT NULL,
     is_contact INTEGER NOT NULL DEFAULT 0,    -- 1 if email matches a KG entity
     updated_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX IF NOT EXISTS idx_outlook_sender_last_interaction
     ON outlook_sender_interactions (last_interaction_at DESC);
   CREATE INDEX IF NOT EXISTS idx_outlook_sender_is_contact
     ON outlook_sender_interactions (is_contact, interaction_count DESC);
   ```
   - `interaction_count` = total weighted count (reply_count * 2 + non-reply received count). The ranking query reads this column directly.
   - `reply_count` stored separately so ranking can apply different weights without recomputing from raw events.
   - `is_contact` is a denormalized flag refreshed at scan start (join against KG entities) to avoid re-querying KG during ranking.

4. **AC4 — `down()` migration reverses cleanly.**
   ```sql
   DROP TABLE IF EXISTS outlook_sender_interactions;
   DROP TABLE IF EXISTS outlook_web_scan_state;
   ```
   Migration rollback leaves no orphan indexes (SQLite drops indexes with their table).

5. **AC5 — OutlookWebScanStateRepository.** A new repository at `src/repositories/OutlookWebScanStateRepository.ts`:
   - Extends `BaseRepository` (or follows its exact pattern) per project repository conventions.
   - Methods:
     - `getState(): ScanState` — reads the singleton row.
     - `updateState(partial: Partial<ScanState>): void` — `UPDATE ... SET updated_at = datetime('now')` plus provided columns.
     - `resetState(): void` — sets all columns to defaults (status='idle', counts=0, folder=null, errors=null).
   - `ScanState` interface defined in same file (snake_case — backend convention):
     ```typescript
     interface ScanState {
       status: 'idle' | 'scanning' | 'completed' | 'error';
       started_at: string | null;
       folder: 'inbox' | 'sent' | null;
       rows_extracted: number;
       rows_classified: number;
       last_error: string | null;
       updated_at: string;
     }
     ```

6. **AC6 — OutlookSenderInteractionRepository.** A new repository at `src/repositories/OutlookSenderInteractionRepository.ts`:
   - Methods:
     - `upsertInteraction(email: string, displayName: string, isReply: boolean): void` — `INSERT INTO ... ON CONFLICT(email) DO UPDATE SET interaction_count = interaction_count + ?, reply_count = reply_count + ?, last_interaction_at = ?, updated_at = datetime('now')`. Weight: reply = 2, received = 1.
     - `refreshIsContactFlags(knownEmails: Set<string>): void` — bulk UPDATE to set `is_contact` based on KG entity email set. Called at scan start.
     - `getTopNonContacts(limit: number, sinceDate: string): SenderRow[]` — returns rows where `is_contact = 0` AND `last_interaction_at >= sinceDate`, ordered by `interaction_count DESC`. `sinceDate` = 6 months ago ISO string.
     - `pruneOlderThan(beforeDate: string): number` — deletes rows where `last_interaction_at < beforeDate`. Returns count deleted.
     - `clearAll(): void` — `DELETE FROM outlook_sender_interactions`. Used by disconnect flow.
   - `SenderRow` interface (snake_case):
     ```typescript
     interface SenderRow {
       email: string;
       display_name: string | null;
       interaction_count: number;
       reply_count: number;
       first_seen_at: string;
       last_interaction_at: string;
       is_contact: number; // 0 | 1
     }
     ```

7. **AC7 — Repositories registered in RepositoryManager.** Both new repositories are instantiated and exposed via `RepositoryManager` following the existing pattern (`src/repositories/RepositoryManager.ts`). Type safety: no `any` casts.

8. **AC8 — Unit tests for both repositories.**
   - `OutlookWebScanStateRepository`: test `getState` default, `updateState` partial update, `resetState` idempotency.
   - `OutlookSenderInteractionRepository`: test upsert (new row, existing row increments correctly), `getTopNonContacts` ordering and filtering, `pruneOlderThan` count, `clearAll`.
   - Use in-memory SQLite (`:memory:`) seeded by running the migration up.

## Tasks / Subtasks

- [ ] **Task 1 — Migration** (AC: 1, 2, 3, 4)
  - [ ] 1.1 Create `src/database/migrations/20260516000000-add-outlook-web-scan-tables.ts`
  - [ ] 1.2 Implement `up()` creating both tables + indexes + seed row
  - [ ] 1.3 Implement `down()` dropping both tables
  - [ ] 1.4 Run `npm run migration:up` locally to verify it applies cleanly

- [ ] **Task 2 — OutlookWebScanStateRepository** (AC: 5, 7)
  - [ ] 2.1 Create `src/repositories/OutlookWebScanStateRepository.ts`
  - [ ] 2.2 Implement `getState`, `updateState`, `resetState`
  - [ ] 2.3 Register in `RepositoryManager`

- [ ] **Task 3 — OutlookSenderInteractionRepository** (AC: 6, 7)
  - [ ] 3.1 Create `src/repositories/OutlookSenderInteractionRepository.ts`
  - [ ] 3.2 Implement `upsertInteraction` with weighted counting
  - [ ] 3.3 Implement `refreshIsContactFlags`
  - [ ] 3.4 Implement `getTopNonContacts`
  - [ ] 3.5 Implement `pruneOlderThan` + `clearAll`
  - [ ] 3.6 Register in `RepositoryManager`

- [ ] **Task 4 — Unit tests** (AC: 8)
  - [ ] 4.1 `tests/unit/repositories/outlookWebScanStateRepository.test.ts`
  - [ ] 4.2 `tests/unit/repositories/outlookSenderInteractionRepository.test.ts`

## Dev Notes

**Weighted count design:** The `interaction_count` column stores the pre-computed weighted total (replies count double). This avoids a join or formula at query time. The `reply_count` column is kept separately so the weight can be changed in a future migration without re-scraping 6 months of history.

**`is_contact` denormalization:** refreshed via `refreshIsContactFlags` at the start of each scan (Story 46.5 calls this). It's a read-at-scan-time snapshot, not live. A contact added to KG after the last scan won't have `is_contact = 1` until the next scan runs — acceptable given the weekly cadence.

**Pruning strategy:** `pruneOlderThan` is called at scan completion (Story 46.5) with `beforeDate = 6 months ago`. This keeps the table bounded without a scheduled maintenance job. Expected table size: a few hundred rows for active users — trivial for SQLite.
