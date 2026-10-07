// SPDX-License-Identifier: EUPL-1.2
/**
 * ConflictResolutionService -- applies a per-field resolution to an open
 * `sync_conflicts` row (Story 53.2, AC5/AC7/AC8).
 *
 * Writes go through the raw source-record layer (Story 52.1, FR-AR24) --
 * NEVER a destructive `{...incoming, ...existing}` merge onto an aggregate
 * contact (project-context: that spread-merge pattern is the stale-data-wins
 * bug). Every applied field also writes a provenance observation
 * (`source`, `prior_value`, `new_value`). After a successful resolution the
 * `sync_status` base snapshot for the ident is advanced so the resolved
 * state becomes the new base -- otherwise the next run re-detects
 * both-changed-different and re-opens the conflict (infinite loop).
 *
 * Entity-id note (Open Question 1, revisited post-53.5/53.6): the `ident`
 * the engine records for a connector-backed source is the connector's REMOTE
 * id (e.g. the Apple per-container `CNContact.identifier`), not a KG
 * `entities.id`. `resolveTargetEntityId` translates it through the 52.1 raw
 * layer -- `(connector, remote_id) -> entity_id` on `contact_source_records`
 * -- source-agnostically (an Outlook connector has the same shape), falling
 * back to treating `ident` as the entity id directly for legacy rows where it
 * WAS the entity id.
 *
 * Transactional note (review finding #3): the read-conflict / write-local /
 * write-remote / advance-base-snapshot / mark-resolved / write-provenance
 * sequence runs inside a single `IDatabaseAccess.withTransaction` boundary,
 * so a failure anywhere (including a provenance-observation write) rolls
 * back the whole resolution instead of leaving partial state -- a conflict
 * must never end up `resolved` with some fields written and others silently
 * dropped.
 *
 * @module sync/ConflictResolutionService
 */

import { randomUUID } from 'node:crypto';
import { logger } from '../../../utils/logger';
import type {
  ContactSourceRecordInput,
  ContactSourceRecordRepository,
} from '../../../repositories/ContactSourceRecordRepository';
import type { ObservationRepository } from '../../../repositories/ObservationRepository';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { SourceConnector } from '../../../types/merge-source';
import { isSourceConnector } from '../../../types/merge-source';
import { contentHash } from './contentHash';
import type {
  SyncConflictRepository,
  SyncConflictResolution,
} from './SyncConflictRepository';
import type { SyncStatusStore } from './SyncConnector.types';

export type ConflictFieldChoice = 'local' | 'remote';

/**
 * Thrown when `applyResolution` would end up with no valid per-field choice
 * -- either `perFieldChoices` was empty, or every named field is absent from
 * the payload of the side it names. Applying such a resolution would
 * silently mark a real conflict `resolved` with nothing reconciled (review
 * finding #1); the caller must retry with at least one valid choice.
 */
export class EmptyResolutionChoicesError extends Error {
  constructor(conflictId: string) {
    super(
      `sync_conflicts row ${conflictId}: applyResolution requires at least one valid per-field choice (perFieldChoices was empty, or every named field is absent from its chosen side's payload)`
    );
    this.name = 'EmptyResolutionChoicesError';
  }
}

/**
 * Thrown when a conflict's `ident` does not correspond to a live `entities`
 * row. Writing through anyway would surface a raw SQLite FK-constraint
 * violation to the IPC caller (review finding #5); this fails fast with a
 * typed, diagnosable error instead.
 */
export class ConflictTargetEntityNotFoundError extends Error {
  constructor(entityId: string, conflictId: string) {
    super(
      `sync_conflicts row ${conflictId}: no entities row for ident '${entityId}' -- refusing to write a source record / observation against a non-existent entity`
    );
    this.name = 'ConflictTargetEntityNotFoundError';
  }
}

/**
 * Thrown when a conflict's `source` has no known `SourceConnector` mapping.
 * Silently collapsing an unmapped source into `'unknown'` would let two
 * different real (future) connectors collide on the same
 * `(connector: 'unknown', remote_id)` key and clobber each other's raw
 * source record (review finding #4). Callers must add an explicit mapping
 * in `mapSyncSourceToConnector` before wiring a new connector through this
 * service.
 */
export class UnmappedSyncSourceError extends Error {
  constructor(source: string) {
    super(
      `No SourceConnector mapping for sync source '${source}' -- refusing to collapse it into 'unknown' (would silently clobber another unmapped connector's raw source record for the same entity). Add an explicit mapping in mapSyncSourceToConnector.`
    );
    this.name = 'UnmappedSyncSourceError';
  }
}

export interface ApplyResolutionInput {
  /** Which side wins for each field the caller chose to resolve. */
  perFieldChoices: Record<string, ConflictFieldChoice>;
  /**
   * Audit label for how this resolution was reached. Defaults to `'manual'`
   * (a human made per-field choices in the Review Inbox). Policy-driven
   * auto-resolution (AC3) passes `'prefer_local'`/`'prefer_remote'`.
   */
  resolution?: SyncConflictResolution;
}

export interface ApplyResolutionResult {
  /** `'resolved'` on this call, or `'already_resolved'` on a repeat call (AC7). */
  outcome: 'resolved' | 'already_resolved';
  appliedFields: string[];
}

/** Constructor dependencies (options object -- never positional, project-context). */
export interface ConflictResolutionServiceDeps {
  conflictRepo: SyncConflictRepository;
  statusRepo: SyncStatusStore;
  sourceRecordRepo: ContactSourceRecordRepository;
  observationRepo: ObservationRepository;
  /**
   * Raw DB handle used to (a) run the whole write sequence inside a single
   * transaction (review finding #3) and (b) pre-check that `conflict.ident`
   * names a live entity before writing through it (review finding #5).
   */
  db: IDatabaseAccess;
  /** Injectable for the AC8 frozen-clock test; defaults to `Date.now`. Audit-only. */
  now?: () => number;
}

/** Map a sync `source` (e.g. `apple:default`) to a `SourceConnector`. */
export function mapSyncSourceToConnector(source: string): SourceConnector {
  const prefix = source.split(':')[0]?.trim().toLowerCase() ?? '';
  const normalized = prefix === 'apple_contacts' ? 'apple' : prefix;
  if (!isSourceConnector(normalized)) {
    throw new UnmappedSyncSourceError(source);
  }
  return normalized;
}

interface TargetWrite {
  connector: SourceConnector;
  fields: Record<string, unknown>;
}

export class ConflictResolutionService {
  constructor(private readonly deps: ConflictResolutionServiceDeps) {}

  applyResolution(
    conflictId: string,
    input: ApplyResolutionInput
  ): ApplyResolutionResult {
    const conflict = this.deps.conflictRepo.getById(conflictId);
    if (!conflict) {
      throw new Error(`sync_conflicts row not found: ${conflictId}`);
    }
    // AC7: resolving the same conflict twice is a no-op on the second call.
    if (conflict.status !== 'open') {
      return { outcome: 'already_resolved', appliedFields: [] };
    }

    const entityId = this.resolveTargetEntityId(
      conflict.source,
      conflict.ident
    );

    // Review finding #5: verify the resolved target names a live entity before writing
    // through it -- otherwise the source-record/observation FK constraint
    // fails with a raw, hard-to-diagnose SQLite error further down.
    const entityRow = this.deps.db
      .prepare('SELECT 1 FROM entities WHERE id = ? LIMIT 1')
      .get(entityId) as unknown;
    if (!entityRow) {
      throw new ConflictTargetEntityNotFoundError(entityId, conflictId);
    }

    // Review finding #1: reject an empty resolution outright rather than
    // converging the base snapshot / marking the conflict resolved with
    // nothing reconciled.
    if (Object.keys(input.perFieldChoices).length === 0) {
      throw new EmptyResolutionChoicesError(conflictId);
    }

    const observedAt = this.deps.now ? this.deps.now() : Date.now();

    const local: TargetWrite = { connector: 'manual', fields: {} };
    let remote: TargetWrite | null = null;
    const appliedFields: string[] = [];

    for (const [field, choice] of Object.entries(input.perFieldChoices)) {
      const sourcePayload =
        choice === 'local' ? conflict.localPayload : conflict.remotePayload;
      // Review finding #2: a field chosen from a side that never carried it
      // must not be treated as applied -- otherwise a provenance observation
      // gets written for a value that was never actually set (JSON.stringify
      // silently drops the `undefined` value on write, but the observation
      // would still claim the field was resolved).
      if (!Object.hasOwn(sourcePayload, field)) {
        logger.warn(
          'ConflictResolutionService: skipping per-field choice for a field absent from the chosen side',
          { conflictId, field, choice }
        );
        continue;
      }

      if (choice === 'local') {
        local.fields[field] = sourcePayload[field];
      } else {
        // Lazily resolved so a purely local-only resolution against an
        // unmapped remote source never throws (review finding #4) -- the
        // mapping is only required when a remote write is actually needed.
        remote ??= {
          connector: mapSyncSourceToConnector(conflict.source),
          fields: {},
        };
        remote.fields[field] = sourcePayload[field];
      }
      appliedFields.push(field);
    }

    // Review finding #1 (continued): every named field turned out to be
    // invalid for its chosen side -- still an empty resolution.
    if (appliedFields.length === 0) {
      throw new EmptyResolutionChoicesError(conflictId);
    }

    // Review finding #3: run the whole write sequence -- source records,
    // provenance observations, the base-snapshot advance, and the
    // mark-resolved -- inside one transaction so a failure anywhere rolls
    // back the entire resolution instead of leaving partial state.
    this.deps.db.withTransaction(() => {
      if (Object.keys(local.fields).length > 0) {
        // Manual rows are keyed by the KG entity id, not the engine ident.
        this.writeTarget(entityId, local, conflictId, observedAt, entityId);
      }
      if (remote && Object.keys(remote.fields).length > 0) {
        // After merge, one entity can own several apple/gmail rows. The
        // conflict's ident is the remote_id that must receive this write —
        // getByEntity().find(connector) would pick an arbitrary sibling card.
        this.writeTarget(
          entityId,
          remote,
          conflictId,
          observedAt,
          conflict.ident
        );
      }

      // Advance the sync_status base snapshot so the resolved state becomes
      // the new agreed base (Dev Notes: skipping this re-opens the conflict
      // on the very next run). remote_ref is preserved from whatever base
      // row already exists -- resolution never repoints the remote locator.
      const existingBase = this.deps.statusRepo.getOne(
        conflict.source,
        conflict.ident
      );
      this.deps.statusRepo.upsert({
        source: conflict.source,
        ident: conflict.ident,
        remote_ref: existingBase?.remote_ref ?? null,
        remote_version: conflict.remoteVersion,
        local_version: conflict.localVersion,
        content_hash_remote: contentHash(conflict.remotePayload),
        content_hash_local: contentHash(conflict.localPayload),
        tombstoned_at: null,
      });

      this.deps.conflictRepo.markResolved(
        conflictId,
        input.resolution ?? 'manual'
      );
    });

    return { outcome: 'resolved', appliedFields };
  }

  /**
   * Translate a conflict's `ident` to the KG `entities.id` its writes must
   * target. Post-Epic-53 the engine records the connector's REMOTE id as the
   * ident (e.g. the Apple per-container CNContact identifier), so the 52.1
   * raw layer's `(connector, remote_id) -> entity_id` mapping is consulted
   * first; when no source record maps it (legacy conflicts recorded before
   * the connector cutover, where the ident WAS the entity id), the ident is
   * used as the entity id directly. An unmapped source (no `SourceConnector`
   * for it yet) simply skips the lookup -- rejecting here would break
   * purely-local resolutions that never need the connector mapping (review
   * finding #4's lazy-mapping semantics).
   */
  private resolveTargetEntityId(source: string, ident: string): string {
    let connector: SourceConnector | null = null;
    try {
      connector = mapSyncSourceToConnector(source);
    } catch (error) {
      if (!(error instanceof UnmappedSyncSourceError)) throw error;
    }
    if (connector) {
      const record = this.deps.sourceRecordRepo.getByConnectorRemoteId(
        connector,
        ident
      );
      if (record) return record.entityId;
    }
    return ident;
  }

  /**
   * Merge `target.fields` onto the connector's existing raw source record
   * (never replace wholesale -- a resolution for field A must not erase a
   * field B the record already held) and write one provenance observation
   * per field with its prior/new value.
   *
   * `remoteIdHint` is the `(connector, remote_id)` key for this write: the
   * conflict ident on the remote side, the KG entity id on the manual side.
   * Looking up by entity+connector alone is ambiguous after a merge
   * re-homes a second card onto the survivor.
   *
   * Both the source-record write and every provenance-observation write are
   * allowed to propagate their errors -- the caller wraps this in a
   * transaction (review finding #3), so any failure here rolls back the
   * whole resolution rather than leaving a conflict marked `resolved` with
   * some fields silently missing their provenance trail.
   */
  private writeTarget(
    entityId: string,
    target: TargetWrite,
    conflictId: string,
    observedAt: number,
    remoteIdHint: string
  ): void {
    const existing =
      this.deps.sourceRecordRepo.getByConnectorRemoteId(
        target.connector,
        remoteIdHint
      ) ??
      this.deps.sourceRecordRepo
        .getByEntity(entityId)
        .find((r) => r.connector === target.connector);
    const existingPayload =
      existing?.payload && typeof existing.payload === 'object'
        ? (existing.payload as Record<string, unknown>)
        : {};
    const remoteId = existing?.remoteId ?? remoteIdHint;
    const mergedPayload = { ...existingPayload, ...target.fields };

    const input: ContactSourceRecordInput = {
      entityId,
      connector: target.connector,
      source: target.connector,
      remoteId,
      payload: mergedPayload,
      provenance: {
        source: target.connector,
        method: 'sync-conflict-resolution',
        conflict_id: conflictId,
        observed_at: observedAt,
      },
      observedAt,
    };

    try {
      this.deps.sourceRecordRepo.upsert(input, target.connector);
    } catch (error) {
      logger.error('ConflictResolutionService: source-record write failed', {
        entityId,
        connector: target.connector,
        conflictId,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }

    for (const field of Object.keys(target.fields)) {
      const priorValue = existingPayload[field];
      const newValue = target.fields[field];
      try {
        this.deps.observationRepo.create({
          id: randomUUID(),
          entity_id: entityId,
          observation_type: 'sync_conflict_resolved',
          category: 'sync',
          content: `Resolved sync conflict field '${field}' from ${target.connector}`,
          properties: {
            source: target.connector,
            field,
            prior_value: priorValue ?? null,
            new_value: newValue ?? null,
            conflict_id: conflictId,
          },
          confidence: 1,
          source: target.connector,
        });
      } catch (error) {
        // Review finding #3: a provenance-observation failure must be as
        // fatal to the resolution as a source-record write failure -- the
        // story's invariant is "every applied field writes a provenance
        // observation", so silently swallowing this (as a prior revision
        // did) could leave a conflict `resolved` with an incomplete audit
        // trail. Log for diagnosis, then rethrow so the surrounding
        // transaction rolls back the whole resolution.
        logger.error(
          'ConflictResolutionService: provenance observation write failed',
          {
            entityId,
            field,
            conflictId,
            error: error instanceof Error ? error.message : 'Unknown error',
          }
        );
        throw error;
      }
    }
  }
}
