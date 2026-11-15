// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityAuditWriter — the single write path for entity property changes
 * (Epic 40 Story 40.2, ADR-0048).
 *
 * `writeEntityWithAudit` runs the caller's entity UPDATE and inserts one
 * `field_update` observation per changed property, on the caller's
 * connection and inside the caller's transaction. It never opens a
 * transaction: a failure of either statement throws, and the ambient
 * transaction rolls both back.
 *
 * Payload (ADR-0048): `observations` has no `source` column, so `source`
 * lives in `data` next to `list_id` (always null for built-in fields).
 *
 * Only record types (Contact, Company) are audited. Internal-state entities
 * (Integration, Consent, Setting, UserSession, ...) keep OAuth and session
 * state in `properties`, which must not be copied into an append-only log.
 */
import { randomUUID } from 'node:crypto';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { logger } from '../../../utils/logger';
import type {
  FieldUpdateData,
  FieldUpdateSource,
} from '../../../types/kg/fieldUpdate.types';

export type { FieldUpdateData, FieldUpdateSource };

export const FIELD_UPDATE_OBSERVATION_TYPE = 'field_update';

export interface EntityAuditWrite {
  entityId: string;
  entityType: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  source: FieldUpdateSource;
  /** The entity UPDATE; must match exactly one row. */
  update: { sql: string; params: unknown[] };
}

/** Entity types whose property changes are user-facing history. */
const AUDITED_ENTITY_TYPES = new Set(['contact', 'company']);

/** Derived keys rebuilt from other fields; their churn is not history. */
const UNAUDITED_PROPERTY_KEYS = new Set(['dedupe_keys']);

export function isAuditedEntityType(entityType: string): boolean {
  return AUDITED_ENTITY_TYPES.has(entityType.toLowerCase());
}

/** Locale-independent order for distinct keys (object keys never repeat). */
function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : 1;
}

/** JSON with sorted object keys, so key order never reads as a change. */
function canonical(value: unknown): string {
  return JSON.stringify(value ?? null, (_key, v: unknown) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
          byCodeUnit(a, b)
        )
      );
    }
    return v;
  });
}

/**
 * Fields whose normalised value differs between `before` and `after`
 * (absent and `null` are equal), in sorted order.
 */
export function diffProperties(
  before: Record<string, unknown>,
  after: Record<string, unknown>
): string[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys]
    .filter((key) => !UNAUDITED_PROPERTY_KEYS.has(key))
    .filter((key) => canonical(before[key]) !== canonical(after[key]))
    .sort(byCodeUnit);
}

/**
 * NFR1: p95 budget for one entity property write, in ms (Epic 40 Story
 * 40.1). Baseline and rationale:
 * docs/05-implementation/40-1-entity-write-inventory/inventory.md, which the
 * inventory guard test keeps in step with this constant.
 */
export const NFR1_P95_BUDGET_MS = 5;

const LATENCY_OP = 'writeEntityWithAudit';

function roundMs(ms: number): number {
  return Math.round(ms * 100) / 100;
}

/**
 * NFR7 (Story 40.3): one log entry per successful write, ids and counts only
 * (never field names or values: observations hold contact data). A single
 * call over the p95 budget is a signal, not a violation, so it warns.
 */
function logWriteLatency(
  entityId: string,
  fieldCount: number,
  durationMs: number
): void {
  const entry = {
    op: LATENCY_OP,
    entity_id: entityId,
    field_count: fieldCount,
    duration_ms: roundMs(durationMs),
  };
  if (durationMs > NFR1_P95_BUDGET_MS) {
    logger.warn(`${LATENCY_OP} exceeded NFR1 budget`, {
      ...entry,
      budget_ms: NFR1_P95_BUDGET_MS,
      overrun_ms: roundMs(durationMs - NFR1_P95_BUDGET_MS),
    });
    return;
  }
  logger.debug(LATENCY_OP, entry);
}

export function writeEntityWithAudit(
  txn: IDatabaseAccess,
  write: EntityAuditWrite
): string[] {
  const startedAt = performance.now();
  const changed = isAuditedEntityType(write.entityType)
    ? diffProperties(write.before, write.after)
    : [];

  const observedAt = new Date().toISOString();
  const insert = txn.prepare(
    `INSERT INTO observations (
       id, entity_id, observed_at, observer_type,
       observation_type, data, confidence, created_at
     ) VALUES (?, ?, ?, 'system', ?, ?, 1, ?)`
  );
  for (const field of changed) {
    const data: FieldUpdateData = {
      field,
      list_id: null,
      old_value: write.before[field] ?? null,
      new_value: write.after[field] ?? null,
      source: write.source,
    };
    insert.run(
      randomUUID(),
      write.entityId,
      observedAt,
      FIELD_UPDATE_OBSERVATION_TYPE,
      JSON.stringify(data),
      observedAt
    );
  }

  const result = txn.prepare(write.update.sql).run(...write.update.params);
  if (result.changes !== 1) {
    throw new Error(
      `writeEntityWithAudit: update matched no entity ${write.entityId}`
    );
  }
  logWriteLatency(
    write.entityId,
    changed.length,
    performance.now() - startedAt
  );
  return changed;
}
