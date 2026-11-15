// SPDX-License-Identifier: EUPL-1.2
/**
 * Host composition of the frozen `SyncEngine` for plugin contact sync
 * (Story 54.2). A plugin hands over only a `SyncConnector` factory; the host
 * builds everything else, mirroring the Apple composition
 * (`composeAppleSyncEngine.ts`):
 *
 *  - `SyncStatusRepository` base snapshot + `PolicyDrivenConflictSink`
 *    (no per-source policy is configured, so conflicts stay open for review);
 *  - a `SourceRecordLocalStore` scoped to the request's `source`, whose new
 *    idents become contacts through the contact workflow (the injected
 *    `contactCreator` port — see `contactSyncEntityResolver`). A run with no
 *    cursor yet is a first sync: its contacts skip the per-contact duplicate
 *    scan (the first-sync sweep covers them); every later run's contacts get
 *    that scan;
 *  - the per-source cursor from `SyncCursorStore`, handed to the connector
 *    factory and saved again ONLY when the engine returns a new one;
 *  - the `kg:change` port, fired with Apple's rule (`applied > 0`, or a
 *    conflict auto-resolved this run);
 *  - `onFirstSync(source)`, fired once — fire-and-forget — when a source with
 *    no cursor completes a run that saved one and applied changes.
 *
 * Story 54.3 adds the read-side helpers a resync-first connector needs: the
 * live-record count (the empty-full-listing guard), the photo-pending list
 * and photo store (fill-only, downscaled through the injected
 * `toJpegDataUri` port, never seen by change detection), and a read-only
 * health readout.
 *
 * Every request is scoped to the bound provenance connector: a source outside
 * `<connector>:` is refused, so a plugin can only ever write its own
 * connector's raw records.
 *
 * Engine frozen (ADR-E2): nothing under `src/services/kg/sync/**` changes.
 *
 * @module services/kg/integrations/contactSync/createContactSyncAccess
 */

import { logger } from '../../../../utils/logger';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type { SourceConnector } from '../../../../types/merge-source';
import { SyncEngine } from '../../sync/SyncEngine';
import { PolicyDrivenConflictSink } from '../../sync/PolicyDrivenConflictSink';
import { ConflictResolutionService } from '../../sync/ConflictResolutionService';
import type {
  SyncConnector,
  SyncRunSummary,
} from '../../sync/SyncConnector.types';
import { ContactSourceRecordRepository } from '../../../../repositories/ContactSourceRecordRepository';
import { SyncStatusRepository } from '../../../../repositories/SyncStatusRepository';
import { SyncConflictRepository } from '../../../../repositories/SyncConflictRepository';
import { ObservationRepository } from '../../../../repositories/ObservationRepository';
import { SyncCursorStore } from '../../../../repositories/SyncCursorStore';
import {
  SourceRecordLocalStore,
  isSourceRecordTombstoned,
} from './SourceRecordLocalStore';
import {
  createContactSyncEntityResolver,
  type ContactSyncContactCreator,
} from './contactSyncEntityResolver';
import type { GraphChangePort } from '../../graphChange/GraphChangePort';

/** One engine run over a single delta stream. */
export interface ContactSyncRequest {
  /** Sync scope, prefixed `<connector>:` (e.g. `outlook:<account id>`). */
  readonly source: string;
  /** Build the run's connector from the persisted cursor (null = none). */
  makeConnector(cursor: string | null): SyncConnector;
}

/** Structurally the plugin-facing `PluginContactSyncAccess`. */
export interface ContactSyncAccess {
  runSync(request: ContactSyncRequest): Promise<SyncRunSummary>;
  lastCompletedAt(source: string): string | null;
  liveRecordCount(source: string): number;
  listPhotoPending(source: string, limit: number): ContactSyncPhotoPending[];
  setPhoto(
    source: string,
    ident: string,
    changeKey: string,
    bytes: Uint8Array | null
  ): boolean;
  notifyPhotosStored(source: string, count: number): void;
  getHealth(source: string): ContactSyncHealth;
}

/** One photo-pending record: its ident and the change key to record. */
export interface ContactSyncPhotoPending {
  ident: string;
  change_key: string;
}

/** Host-side sync-health counters for one source. */
export interface ContactSyncHealth {
  last_completed_at: string | null;
  cursor: string | null;
  open_conflicts: number;
  quarantined: number;
  photos_pending: number;
}

/** Downscale image bytes to a small JPEG data URI; null when undecodable. */
export type ContactPhotoEncoder = (bytes: Uint8Array) => string | null;

export interface ContactSyncAccessDeps {
  db: IDatabaseAccess;
  /** Creates a new ident's contact through the contact workflow. */
  contactCreator: ContactSyncContactCreator;
  /** Provenance connector this access is bound to. */
  connector: SourceConnector;
  /** `source` stamped on a created contact (a contact-form source value). */
  entitySource: string;
  /**
   * AD-28 (Story 80.3): announces a run (or photo pass) that changed contact
   * data. Omitted → nothing is announced (MCP, CLI, tests).
   */
  graphChangePort?: GraphChangePort;
  /** Called once per source after its first cursor-saving, applying run. */
  onFirstSync?: (source: string) => Promise<void> | void;
  /**
   * Photo downscaler (Electron `nativeImage` in production). Without one,
   * every photo is recorded as absent.
   */
  toJpegDataUri?: ContactPhotoEncoder;
}

interface EngineComposition {
  engine: SyncEngine;
  sink: PolicyDrivenConflictSink;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function composeEngine(
  deps: ContactSyncAccessDeps,
  source: string,
  isFirstSyncRun: boolean
): EngineComposition {
  const statusRepo = new SyncStatusRepository(deps.db);
  const sourceRecordRepo = new ContactSourceRecordRepository(deps.db);
  const conflictRepo = new SyncConflictRepository(deps.db);
  const resolutionService = new ConflictResolutionService({
    conflictRepo,
    statusRepo,
    sourceRecordRepo,
    observationRepo: new ObservationRepository(deps.db),
    db: deps.db,
  });
  const sink = new PolicyDrivenConflictSink({
    conflictRepo,
    resolutionService,
    policyConfig: {},
  });
  const localStore = new SourceRecordLocalStore({
    sourceRecordRepo,
    entityResolver: createContactSyncEntityResolver({
      sourceRecordRepo,
      contactCreator: deps.contactCreator,
      source,
      entitySource: deps.entitySource,
      isFirstSyncRun,
    }),
    connector: deps.connector,
    source,
  });
  const engine = new SyncEngine({
    statusRepo,
    localStore,
    sink,
    // The engine only passes synchronous callbacks to this runner.
    withTransaction: <T>(fn: () => T): T => deps.db.withTransaction(fn),
  });
  return { engine, sink };
}

/**
 * Entity types a changing sync run can touch, announced once each: the
 * contact workflow also find-or-creates the `works_at` Company, and the
 * renderer refreshes per type (it subscribes to no Email / Phone type).
 */
const CONTACT_SYNC_CHANGED_TYPES = ['Contact', 'Company'] as const;

function notifyChanged(deps: ContactSyncAccessDeps): void {
  const port = deps.graphChangePort;
  if (!port) return;
  try {
    for (const entity_type of CONTACT_SYNC_CHANGED_TYPES) {
      // The engine applies raw records and aggregate recomputes without
      // collecting entity ids; the renderer invalidates per type, so a
      // synthetic per-connector id keeps the payload non-empty.
      port.emit({
        entity_type,
        operation: 'updated',
        entity_ids: [`${deps.connector}-sync`],
      });
    }
  } catch (error) {
    // A failing listener never fails the committed sync run.
    logger.warn('Contact sync change announcement failed', {
      connector: deps.connector,
      error: describeError(error),
    });
  }
}

function startFirstSync(deps: ContactSyncAccessDeps, source: string): void {
  const onFirstSync = deps.onFirstSync;
  if (!onFirstSync) return;
  // Fire-and-forget: the sync result never waits on the dedup sweep.
  void Promise.resolve()
    .then(() => onFirstSync(source))
    .catch((error: unknown) => {
      logger.warn('First-sync follow-up failed', {
        connector: deps.connector,
        error: describeError(error),
      });
    });
}

function encodePhoto(
  deps: ContactSyncAccessDeps,
  bytes: Uint8Array | null
): string | null {
  if (!bytes || bytes.length === 0 || !deps.toJpegDataUri) return null;
  try {
    return deps.toJpegDataUri(bytes);
  } catch (error) {
    // Never log the bytes: only that the image could not be decoded.
    logger.warn('Contact photo could not be decoded', {
      connector: deps.connector,
      error: describeError(error),
    });
    return null;
  }
}

export function createContactSyncAccess(
  deps: ContactSyncAccessDeps
): ContactSyncAccess {
  const cursorStore = new SyncCursorStore(deps.db);
  const sourceRecords = new ContactSourceRecordRepository(deps.db);
  const prefix = `${deps.connector}:`;

  const assertInScope = (source: string): void => {
    if (!source.startsWith(prefix) || source.length === prefix.length) {
      throw new Error(
        `Contact sync source "${source}" is outside the "${prefix}" scope`
      );
    }
  };

  return {
    async runSync(request) {
      const { source } = request;
      assertInScope(source);
      const cursorBefore = cursorStore.load(source);
      const { engine, sink } = composeEngine(
        deps,
        source,
        cursorBefore === null
      );

      const summary = await engine.run(request.makeConnector(cursorBefore));

      if (summary.newToken !== undefined) {
        cursorStore.save(source, summary.newToken);
      }
      if (summary.applied > 0 || sink.autoResolvedCount > 0) {
        notifyChanged(deps);
      }
      if (
        cursorBefore === null &&
        summary.newToken !== undefined &&
        summary.applied > 0
      ) {
        startFirstSync(deps, source);
      }
      return summary;
    },

    lastCompletedAt(source) {
      assertInScope(source);
      return cursorStore.loadLastCompletedAt(source);
    },

    liveRecordCount(source) {
      assertInScope(source);
      return sourceRecords.countLiveBySource(source);
    },

    listPhotoPending(source, limit) {
      assertInScope(source);
      return sourceRecords.listPhotoPending(source, limit);
    },

    setPhoto(source, ident, changeKey, bytes) {
      assertInScope(source);
      const existing = sourceRecords.getBySourceRemoteId(source, ident);
      if (!existing || isSourceRecordTombstoned(existing)) return false;
      const avatarUrl = encodePhoto(deps, bytes);
      const before = (existing.payload as Record<string, unknown> | null)
        ?.avatar_url;
      sourceRecords.setPayloadFields(source, ident, {
        photo_change_key: changeKey,
        avatar_url: avatarUrl ?? undefined,
      });
      return (before ?? null) !== avatarUrl;
    },

    notifyPhotosStored(source, count) {
      assertInScope(source);
      if (count > 0) notifyChanged(deps);
    },

    getHealth(source) {
      assertInScope(source);
      return {
        last_completed_at: cursorStore.loadLastCompletedAt(source),
        cursor: cursorStore.load(source),
        open_conflicts: new SyncConflictRepository(deps.db).listOpen({
          source,
        }).length,
        quarantined: new SyncStatusRepository(deps.db).countQuarantined(source),
        photos_pending: sourceRecords.countPhotoPending(source),
      };
    },
  };
}
