// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.6 (AC1/AC7): cutover migration — copy legacy `apple_sync_state`
 * rows into the shared engine's `sync_status` base snapshot (Story 53.1,
 * FR-AR19) so the first post-cutover engine sync reconciles against
 * existing contacts instead of re-importing them as duplicates.
 *
 * Open Question resolutions applied (see story Dev Notes):
 *
 * - Q1 (`detected_changes`): DROPPED. It was the hash-fallback
 *   (`MacContactsChangeDetector`) review queue's own table — fully
 *   superseded by Story 53.2's `sync_conflicts`. No other consumer exists
 *   (grep-verified against every `src/**` import of `ChangeQueueRepository`
 *   / `detected_changes` before this migration was written).
 *
 * - Q2 (`sync_status.ident`): the legacy `apple_sync_state.apple_identifier`
 *   is used AS-IS for `ident` — NOT translated. It is a CNContact identifier
 *   captured under `shouldUnifyResults=true`; the engine's per-container
 *   connector (53.4/53.5) reads under `shouldUnifyResults=false`. For the
 *   overwhelmingly common case (a contact that lives in exactly one
 *   container — i.e. was never explicitly "linked" across address books),
 *   CNContact assigns the SAME identifier string either way, so the legacy
 *   ident already IS the per-container ident. Where that assumption doesn't
 *   hold (rare cross-container linked cards), the first resync treats the
 *   real per-container event as a new ident — a residual, documented
 *   duplicate-risk edge case the app's existing dedup workflow (auto-merge
 *   threshold 0.93) is the safety net for, not something this migration can
 *   resolve without a real per-container enumeration (which requires the
 *   live bridge, unavailable inside a migration).
 *
 * - Q3 (drop vs retain `apple_sync_state`): RETAINED, deviating from the
 *   idealized recommendation to drop it. `AppleSyncStateRepository` is still
 *   the live backing store for several surfaces this story does NOT
 *   re-point: `macContacts:getSyncStates`, `macContacts:deleteSyncState`,
 *   `macContacts:resetAllImports`, `ConflictDetectionService`
 *   (`macContacts:resolveConflict`/`resolveAllConflicts`/`getConflicts`), and
 *   `AppleContactsWriteBack`'s field-diff read of the current Apple contact.
 *   Dropping the table here would break all of those at runtime. The engine
 *   path (Story 53.5/53.6) never reads `apple_sync_state` — it is now purely
 *   a legacy read-model for the status/conflict-resolution UI until a future
 *   story re-points those surfaces too. This keeps `down()` simple (nothing
 *   to recreate) and the full test suite green.
 *
 * - Q4: n/a to this migration (health-readout channel, see
 *   `macContactHandlers.ts`).
 *
 * Idempotent: re-running `up()` re-derives the same `sync_status`/
 * `contact_source_records` rows (upsert / `ON CONFLICT DO NOTHING`).
 * Reversible: `down()` removes exactly the rows THIS migration created —
 * `sync_status` rows via a dedicated provenance side table (Patch H review
 * fix: a plain "every current apple_sync_state ident" scan would also wipe
 * pre-existing 53.5 dark-launch rows it never created) and
 * `contact_source_records` rows via the `provenance.method` tag (mirroring
 * the 52.7 backfill's own tagging convention) — and also clears the
 * engine's token/ident-map/cutover-resync-flag settings so a later
 * re-cutover isn't skipped.
 */
import type Database from 'better-sqlite3-multiple-ciphers';
import { randomUUID, createHash } from 'node:crypto';
import type { RawRecord } from '../../services/kg/sync/SyncConnector.types';

// ─── Inlined dependencies ────────────────────────────────────────────────────
// Migrations MUST be self-contained (node builtins + type-only imports only):
// they are loaded at runtime with native ESM against a fresh database, where
// cross-tree value imports (`../../services/...`) do not resolve — a fresh
// install crashes at startup with "Critical services could not be
// initialized". Everything below is inlined verbatim from its canonical
// module; a value change there needs a NEW migration, never an edit here.

// Settings keys — canonical source: plugins/apple-contacts/sync/
// AppleSyncTokenStore.ts and AppleIdentMapStore.ts. Frozen persisted keys.
const APPLE_SYNC_ENGINE_TOKEN_KEY = 'appleSync.engine.historyToken';
const APPLE_SYNC_LAST_COMPLETED_AT_KEY = 'appleSync.engine.lastSyncCompletedAt';
const APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY = 'appleSync.engine.cutoverResyncDone';
const APPLE_SYNC_IDENT_MAP_KEY = 'appleSync.engine.identMap';

// contentHash — inlined verbatim from services/kg/sync/contentHash.ts. The
// seeded sync_status hashes MUST match what the live engine computes for the
// same payload, or the first post-cutover sync misreads every contact as
// changed — keep this behaviorally identical to the canonical module.
const VOLATILE_KEY_IDENTITY = /^(?:ident|id)$/i;
const VOLATILE_KEY_TIME_AT =
  /^(?:updated?_?at|created?_?at|modified?(?:_?at)?)$/i;
const VOLATILE_KEY_TIME_SIMPLE =
  /^(?:last_?modified|last_?synced|timestamp|mtime|ctime)$/i;
const VOLATILE_KEY_VERSION =
  /^(?:version|_?rev|etag|remote_?version|local_?version)$/i;
const VOLATILE_KEY_TOKEN_REF = /^(?:remote_?ref|change_?token|sync_?token)$/i;

function isVolatileKey(key: string): boolean {
  return (
    VOLATILE_KEY_IDENTITY.test(key) ||
    VOLATILE_KEY_TIME_AT.test(key) ||
    VOLATILE_KEY_TIME_SIMPLE.test(key) ||
    VOLATILE_KEY_VERSION.test(key) ||
    VOLATILE_KEY_TOKEN_REF.test(key)
  );
}

const PHONE_KEY = /(phone|mobile|^tel$|telephone|fax)/i;

function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function normalizeValue(key: string, value: unknown): unknown {
  if (Array.isArray(value)) {
    const items = value.map((entry) => {
      const normalized = normalizeValue(key, entry);
      return normalized === undefined ? null : normalized;
    });
    items.sort((a, b) =>
      byCodeUnit(JSON.stringify(a) ?? 'null', JSON.stringify(b) ?? 'null')
    );
    return items;
  }
  if (value !== null && typeof value === 'object') {
    return normalizeObject(value as Record<string, unknown>);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (PHONE_KEY.test(key)) {
      return trimmed.replaceAll(/\D/g, '');
    }
    return trimmed.toLowerCase();
  }
  return value;
}

function normalizeObject(
  obj: Record<string, unknown>
): Record<string, unknown> {
  const entries = Object.entries(obj)
    .filter(([key]) => !isVolatileKey(key))
    .sort(([a], [b]) => byCodeUnit(a, b))
    .map(
      ([key, value]) => [key, normalizeValue(key, value)] as [string, unknown]
    )
    .filter(([, value]) => value !== undefined);
  return Object.fromEntries(entries) as Record<string, unknown>;
}

function contentHash(record: RawRecord): string {
  const normalized = normalizeObject(record);
  const json = JSON.stringify(normalized);
  return createHash('sha256').update(json).digest('hex');
}
// ─── End inlined dependencies ────────────────────────────────────────────────

const CUTOVER_PROVENANCE_METHOD = 'cutover-migration';
const CUTOVER_TOMBSTONE_PROVENANCE_METHOD = 'cutover-migration-tombstone';

/** Patch H: side table recording exactly which `sync_status` rows THIS
 * migration created (as opposed to ones already present from a 53.5
 * dark-launch run) -- `down()` reads this to delete ONLY those rows, never a
 * pre-existing dark-launch row it didn't create. */
const PROVENANCE_TABLE = '_cutover_53_6_migration_sync_status';

interface AppleSyncStateRow {
  id: string;
  contact_id: string | null;
  apple_identifier: string;
  metadata: string | null;
}

interface EntityRow {
  id: string;
  is_current: number;
  properties: string | null;
}

interface SourceRecordRow {
  id: string;
  entity_id: string;
  payload: string;
}

function tableExists(db: Database.Database, name: string): boolean {
  const row = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name = ?`)
    .get(name);
  return !!row;
}

function safeParseProperties(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * Best-effort `RawRecord` reconstruction from a KG contact's `properties`
 * JSON — used ONLY to seed `contact_source_records` for a legacy contact
 * that never got one from the 52.7 backfill (e.g. imported after that
 * migration ran but before this cutover). Field mapping mirrors
 * `AppleContactsWriteBack.FIELD_MAP` (company -> organization, bio -> note).
 * Contact methods (emails/phones) are intentionally omitted — reconstructing
 * them would require a relations-table join this migration deliberately
 * avoids; the payload only needs to be "close enough" to avoid one wasted
 * write-back round-trip at cutover, not byte-identical.
 */
function buildRawRecordFromEntityProperties(
  ident: string,
  properties: Record<string, unknown>
): RawRecord {
  return {
    ident,
    container_id: null,
    container_identifier: ident,
    first_name: (properties.first_name as string | undefined) ?? null,
    last_name: (properties.last_name as string | undefined) ?? null,
    middle_name: (properties.middle_name as string | undefined) ?? null,
    organization: (properties.company as string | undefined) ?? null,
    job_title: (properties.job_title as string | undefined) ?? null,
    department: (properties.department as string | undefined) ?? null,
    note: (properties.bio as string | undefined) ?? null,
    birthday: null,
    methods: [],
    addresses: [],
  };
}

export async function up(db: Database.Database): Promise<void> {
  console.log(
    'Cutover: migrating apple_sync_state rows into sync_status (Story 53.6)...'
  );

  if (!tableExists(db, 'apple_sync_state')) {
    console.log('apple_sync_state table not found — nothing to migrate.');
  } else if (!tableExists(db, 'sync_status')) {
    console.log(
      'sync_status table not found — skipping migration (migration ordering issue?).'
    );
  } else {
    // Patch H: provenance side table -- tracks exactly which (source, ident)
    // pairs THIS migration inserted, so down() never destroys a pre-existing
    // 53.5 dark-launch row it didn't create.
    db.exec(`
      CREATE TABLE IF NOT EXISTS ${PROVENANCE_TABLE} (
        source TEXT NOT NULL,
        ident  TEXT NOT NULL,
        PRIMARY KEY (source, ident)
      );
    `);
    migrateApple(db);
  }

  // Q1: fully remove the hash-fallback review queue's own table.
  if (tableExists(db, 'detected_changes')) {
    db.exec(`DROP TABLE IF EXISTS detected_changes;`);
    console.log(
      'Dropped detected_changes table (superseded by sync_conflicts).'
    );
  }
}

/** Bundle of prepared statements + the migration's fixed "now" timestamps,
 * threaded through the per-row helpers below so they don't each re-prepare
 * or re-derive them. */
interface MigrateContext {
  entityStmt: Database.Statement;
  sourceRecordStmt: Database.Statement | null;
  insertSourceRecordStmt: Database.Statement | null;
  upsertStatusStmt: Database.Statement;
  statusExistsStmt: Database.Statement;
  recordProvenanceStmt: Database.Statement;
  nowMs: number;
  nowIso: string;
}

type RowOutcome = 'orphan' | 'duplicate' | 'tombstoned' | 'migrated';

function buildMigrateContext(db: Database.Database): MigrateContext {
  const hasSourceRecords = tableExists(db, 'contact_source_records');
  const nowMs = Date.now();
  return {
    entityStmt: db.prepare(
      `SELECT id, is_current, properties FROM entities WHERE id = ?`
    ),
    sourceRecordStmt: hasSourceRecords
      ? db.prepare(
          `SELECT id, entity_id, payload FROM contact_source_records
           WHERE connector = 'apple' AND remote_id = ?`
        )
      : null,
    insertSourceRecordStmt: hasSourceRecords
      ? db.prepare(`
          INSERT INTO contact_source_records
            (id, entity_id, connector, remote_id, payload, provenance, observed_at, created_at, updated_at)
          VALUES (?, ?, 'apple', ?, ?, ?, ?, ?, ?)
          ON CONFLICT(connector, remote_id) DO NOTHING
        `)
      : null,
    upsertStatusStmt: db.prepare(`
      INSERT INTO sync_status
        (source, ident, remote_ref, remote_version, local_version,
         content_hash_remote, content_hash_local, tombstoned_at, updated_at)
      VALUES ('apple', ?, ?, NULL, ?, NULL, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(source, ident) DO UPDATE SET
        remote_ref = excluded.remote_ref,
        local_version = excluded.local_version,
        content_hash_remote = NULL,
        content_hash_local = excluded.content_hash_local,
        tombstoned_at = excluded.tombstoned_at,
        updated_at = CURRENT_TIMESTAMP
    `),
    statusExistsStmt: db.prepare(
      `SELECT 1 FROM sync_status WHERE source = 'apple' AND ident = ?`
    ),
    recordProvenanceStmt: db.prepare(
      `INSERT OR IGNORE INTO ${PROVENANCE_TABLE} (source, ident) VALUES ('apple', ?)`
    ),
    nowMs,
    nowIso: new Date(nowMs).toISOString(),
  };
}

/**
 * Patch E2: seed a tombstoned (deleted-provenance) source record for this
 * ident, pointing at the SAME entity. Without it, a locally-deleted-but-
 * remote-present contact has only a tombstoned sync_status row and no
 * source record; the first DropEverything resync's exact-ident lookup then
 * misses and re-adds it as a NEW duplicate entity. `resolveEntityId`'s
 * `getByConnectorRemoteId` check is NOT filtered by tombstoned status, so it
 * still re-binds to this entity instead of forking.
 */
function seedTombstoneSourceRecord(
  ident: string,
  entity: EntityRow,
  ctx: MigrateContext
): void {
  if (!ctx.insertSourceRecordStmt || ctx.sourceRecordStmt?.get(ident)) return;

  const properties = safeParseProperties(entity.properties);
  const payload = buildRawRecordFromEntityProperties(ident, properties);
  ctx.insertSourceRecordStmt.run(
    randomUUID(),
    entity.id,
    ident,
    JSON.stringify(payload),
    JSON.stringify({
      source: 'apple',
      method: CUTOVER_TOMBSTONE_PROVENANCE_METHOD,
      observed_at: ctx.nowMs,
      deleted: true,
    }),
    ctx.nowMs,
    ctx.nowMs,
    ctx.nowMs
  );
}

/**
 * Active (non-deleted) branch: reuse an existing `contact_source_records`
 * payload for this ident if one is already there (from the 52.7 backfill or
 * a prior cutover run), otherwise reconstruct + seed one from the entity's
 * KG properties. Returns the content hash to seed both
 * `content_hash_remote`/`content_hash_local` on `sync_status` with.
 */
function buildActiveRecordAndHash(
  ident: string,
  entity: EntityRow,
  ctx: MigrateContext
): string {
  const existing = ctx.sourceRecordStmt?.get(ident) as
    | SourceRecordRow
    | undefined;

  let payload: RawRecord;
  if (existing) {
    const parsed: unknown = JSON.parse(existing.payload);
    payload =
      parsed && typeof parsed === 'object' ? (parsed as RawRecord) : { ident };
  } else {
    const properties = safeParseProperties(entity.properties);
    payload = buildRawRecordFromEntityProperties(ident, properties);
    ctx.insertSourceRecordStmt?.run(
      randomUUID(),
      entity.id,
      ident,
      JSON.stringify(payload),
      JSON.stringify({
        source: 'apple',
        method: CUTOVER_PROVENANCE_METHOD,
        observed_at: ctx.nowMs,
      }),
      ctx.nowMs,
      ctx.nowMs,
      ctx.nowMs
    );
  }

  return contentHash(payload);
}

/**
 * Migrates a single `apple_sync_state` row. Returns the outcome so the
 * caller can tally counters without re-deriving the branching logic.
 *
 * Patch E3: `seenContactIds` enforces "keep only the first (canonical)
 * ident per contact_id" -- a unified card can have TWO apple_sync_state rows
 * on one contact_id (e.g. a historical double-import); migrating both would
 * double-count health/conflict readouts and leave write-back's "first
 * non-tombstoned record" pick ambiguous.
 */
function migrateOneRow(
  row: AppleSyncStateRow,
  ctx: MigrateContext,
  seenContactIds: Set<string>
): RowOutcome {
  if (!row.contact_id) return 'orphan';
  const entity = ctx.entityStmt.get(row.contact_id) as EntityRow | undefined;
  if (!entity) return 'orphan';

  if (seenContactIds.has(row.contact_id)) return 'duplicate';
  seenContactIds.add(row.contact_id);

  const ident = row.apple_identifier;
  // Patch H: record whether THIS migration is creating a NEW sync_status
  // row (vs. one already present from a 53.5 dark-launch run) BEFORE the
  // upsert below mutates it -- down() must delete only rows this run
  // actually created.
  const alreadyExisted = !!ctx.statusExistsStmt.get(ident);

  if (entity.is_current === 0) {
    // Deleted contact: tombstone the base snapshot so the engine's guarded
    // mark-and-sweep never tries to resurrect it. Patch E1: the tombstone
    // marker is an ISO string (SyncStatusRepository's Zod schema is
    // `z.string().nullable()`), never a raw epoch-ms number, or the first
    // sync reading this row throws a ZodError.
    ctx.upsertStatusStmt.run(ident, `apple:${ident}`, null, null, ctx.nowIso);
    if (!alreadyExisted) ctx.recordProvenanceStmt.run(ident);
    seedTombstoneSourceRecord(ident, entity, ctx);
    return 'tombstoned';
  }

  const hash = buildActiveRecordAndHash(ident, entity, ctx);
  ctx.upsertStatusStmt.run(ident, `apple:${ident}`, hash, hash, null);
  if (!alreadyExisted) ctx.recordProvenanceStmt.run(ident);
  return 'migrated';
}

function migrateApple(db: Database.Database): void {
  // Patch E3: deterministic ordering so "keep the first row per contact_id"
  // (the dedup guard below) is stable across re-runs -- rowid mirrors
  // original insertion order, not the random `id` UUID.
  const rows = db
    .prepare(
      `SELECT id, contact_id, apple_identifier, metadata FROM apple_sync_state ORDER BY rowid`
    )
    .all() as AppleSyncStateRow[];

  if (rows.length === 0) {
    console.log('No apple_sync_state rows to migrate.');
    return;
  }

  const ctx = buildMigrateContext(db);
  let migrated = 0;
  let tombstoned = 0;
  let skippedOrphan = 0;
  let duplicateContactRows = 0;
  const seenContactIds = new Set<string>();

  for (const row of rows) {
    const outcome = migrateOneRow(row, ctx, seenContactIds);
    switch (outcome) {
      case 'orphan':
        skippedOrphan += 1;
        break;
      case 'duplicate':
        duplicateContactRows += 1;
        break;
      case 'tombstoned':
        tombstoned += 1;
        break;
      case 'migrated':
        migrated += 1;
        break;
    }
  }

  console.log(
    `Cutover migration: ${migrated} sync_status row(s) seeded, ${tombstoned} tombstoned, ${skippedOrphan} orphaned apple_sync_state row(s) skipped, ${duplicateContactRows} duplicate-contact_id row(s) skipped (out of ${rows.length}).`
  );
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Reverting Story 53.6 cutover migration...');

  // Recreate detected_changes (empty) so the schema itself is reversible —
  // its data was the hash-fallback review queue's own, already superseded
  // by sync_conflicts; only the DDL is restored, not historical rows.
  db.exec(`
    CREATE TABLE IF NOT EXISTS detected_changes (
      id TEXT PRIMARY KEY,
      sync_state_id TEXT NOT NULL,
      contact_id TEXT,
      change_type TEXT NOT NULL CHECK(change_type IN ('field_update','company_change','new_fields','deleted')),
      field_diffs TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','ignored','applied')),
      detected_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      resolved_at DATETIME,
      FOREIGN KEY (sync_state_id) REFERENCES apple_sync_state(id) ON DELETE CASCADE,
      FOREIGN KEY (contact_id) REFERENCES entities(id) ON DELETE CASCADE
    )
  `);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_detected_changes_status ON detected_changes(status)`
  );
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_detected_changes_contact ON detected_changes(contact_id)`
  );
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_detected_changes_sync_state ON detected_changes(sync_state_id)`
  );

  // Patch H (AC7): clear the engine's cutover-boundary settings regardless
  // of whether apple_sync_state/sync_status still exist -- a rolled-back
  // migration must not leave the token/ident-map/cutover-resync flag in a
  // state that skips a genuine resync on the NEXT up().
  clearCutoverSettings(db);

  if (!tableExists(db, 'apple_sync_state') || !tableExists(db, 'sync_status')) {
    console.log(
      'apple_sync_state or sync_status not found — nothing further to revert.'
    );
    return;
  }

  // Patch H (AC7): delete ONLY the sync_status rows THIS migration created
  // (tracked in the provenance side table), never every row matching today's
  // apple_sync_state idents -- that previous approach also destroyed
  // pre-existing 53.5 dark-launch rows it never created.
  let removedStatus = 0;
  if (tableExists(db, PROVENANCE_TABLE)) {
    const seededIdents = db
      .prepare(`SELECT ident FROM ${PROVENANCE_TABLE} WHERE source = 'apple'`)
      .all() as Array<{ ident: string }>;
    const deleteStatusStmt = db.prepare(
      `DELETE FROM sync_status WHERE source = 'apple' AND ident = ?`
    );
    for (const { ident } of seededIdents) {
      const info = deleteStatusStmt.run(ident);
      removedStatus += info.changes;
    }
    db.exec(`DROP TABLE IF EXISTS ${PROVENANCE_TABLE};`);
  }

  let removedSourceRecords = 0;
  if (tableExists(db, 'contact_source_records')) {
    const info = db
      .prepare(
        `DELETE FROM contact_source_records WHERE connector = 'apple' AND json_extract(provenance, '$.method') IN (?, ?)`
      )
      .run(CUTOVER_PROVENANCE_METHOD, CUTOVER_TOMBSTONE_PROVENANCE_METHOD);
    removedSourceRecords = info.changes;
  }

  console.log(
    `Reverted cutover migration: removed ${removedStatus} sync_status row(s), ${removedSourceRecords} migration-created contact_source_records row(s).`
  );
}

/**
 * Patch H (AC7): clear the engine-owned settings the cutover go-live
 * boundary depends on (Patch A's cutover-resync flag + token, and the
 * ident-rekey map) so a rolled-back migration doesn't leave stale state a
 * later re-cutover would otherwise skip. Settings are KG `Setting` entities
 * (see `AppSettingsService`), never a plain table -- a raw, targeted DELETE
 * against `entities` is the only tool a migration has, hence scoping tightly
 * to `type = 'Setting'` and the three known keys (never a broader entity
 * delete).
 */
function clearCutoverSettings(db: Database.Database): void {
  if (!tableExists(db, 'entities')) return;
  const info = db
    .prepare(
      `DELETE FROM entities WHERE type = 'Setting' AND json_extract(properties, '$.key') IN (?, ?, ?, ?)`
    )
    .run(
      APPLE_SYNC_ENGINE_TOKEN_KEY,
      APPLE_SYNC_IDENT_MAP_KEY,
      APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY,
      APPLE_SYNC_LAST_COMPLETED_AT_KEY
    );
  if (info.changes > 0) {
    console.log(
      `Reverted cutover migration: cleared ${info.changes} engine settings entity/entities (token/ident-map/cutover-flag).`
    );
  }
}
