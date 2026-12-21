// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-358: the stored state `DuplicateScanService` scores a pair on, loaded
 * once per scan for the contacts it can pair (those in a block of two or
 * more), in chunks:
 *
 *  - the fields: each contact's STORED state (Email/Phone entities,
 *    properties, live source records), the reader the full sweep uses
 *    (`BlockingKeyService.loadStoredFieldsBatch`). A side with no stored row
 *    (a Company, a contact no longer current) falls back to its properties
 *    with their full email/phone lists (`extractScoringFields`);
 *  - the connectors of each contact's live source records, handed to the
 *    matcher as `aConnectors`/`bConnectors`, so same-source never reads the
 *    repository once per pair. Every contact of a loaded chunk gets a set,
 *    empty when it has no live record, so "loaded, none" (not same-source,
 *    DW-361) stays distinct from "not loaded".
 *
 * Both sides then go through the shared pair builder (`buildFsPair`), so the
 * scan hands the matcher the field values the sweep would for the same two
 * contacts. A failed load never aborts the scan: it is logged and the scan
 * scores the properties. A contact whose connectors were not loaded (failed
 * load, or past the deadline) gets no set, so the matcher decides its
 * same-source like the sweep does: from the repository by id when one is
 * wired, else by the `properties.source` string compare. If that per-pair
 * repository read throws too, the matcher logs it and falls back to the
 * string compare for that side (unless the other side is known to have no
 * live record), so it never aborts the scan either.
 *
 * @module workflows/duplicateScanFields
 */
import type { Entity } from '../../../types/kg';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { logger } from '../../../utils/logger';
import { yieldToEventLoop } from '../../../utils/yieldToEventLoop';
import { ContactSourceRecordRepository } from '../../../repositories/ContactSourceRecordRepository';
import { createStoredStateBlockingKeyService } from './deduplication/blocking/createStoredStateBlockingKeyService';
import {
  extractScoringFields,
  type BlockingKeyComputeInput,
} from './deduplication/blocking/contactKeyFields';
import {
  buildFsPair,
  type FsPairSide,
} from './deduplication/scoring/buildFsPair';
import type { FsComparisonRecord } from './deduplication/scoring/FellegiSunterMatcher';
import type { ScorePairIds } from './deduplication/scoring/UnifiedDedupMatcher';

/** Contacts read per stored-state chunk (the repositories' own chunk size). */
const SCAN_LOAD_CHUNK_SIZE = 500;

/** Message the scan's cancellation path recognises (see `runFullScan`). */
const CANCELLED = 'Deduplication cancelled';

/** The stored-state reads the scan needs, batched by contact id. */
export interface ScanStoredStateReader {
  loadStoredFieldsBatch(
    contactIds: readonly string[]
  ): ReadonlyMap<string, BlockingKeyComputeInput>;
  /** The connectors of each contact's live (not tombstoned) records. */
  loadLiveConnectors(
    contactIds: readonly string[]
  ): ReadonlyMap<string, ReadonlySet<string>>;
}

/** What one scan scores its pairs on, by contact id. */
export interface ScanState {
  fields: ReadonlyMap<string, BlockingKeyComputeInput>;
  connectors: ReadonlyMap<string, ReadonlySet<string>>;
}

/** Nothing loaded: properties fields; same-source left to the matcher. */
const EMPTY_SCAN_STATE: ScanState = {
  fields: new Map(),
  connectors: new Map(),
};

const NO_CONNECTORS: ReadonlySet<string> = new Set();

export interface ScanLoadOptions {
  /** Agent scan: no stored fields (they are not agent-scope filtered). */
  agentScoped?: boolean;
  signal?: AbortSignal;
  /** Epoch ms past which loading stops (the scan's own timeout). */
  deadline?: number;
}

/** Loads the stored state of the contacts one scan scores. */
export type ScanStateLoader = (
  contacts: readonly Entity[],
  options?: ScanLoadOptions
) => Promise<ScanState>;

/** The production reader: stored-state fields plus live connectors. */
function createStoredStateReader(db: IDatabaseAccess): ScanStoredStateReader {
  const sourceRecordRepo = new ContactSourceRecordRepository(db);
  const blockingKeyService = createStoredStateBlockingKeyService(
    db,
    sourceRecordRepo
  );
  return {
    loadStoredFieldsBatch: (ids) =>
      blockingKeyService.loadStoredFieldsBatch(ids),
    loadLiveConnectors: (ids) => {
      const connectors = new Map<string, Set<string>>();
      for (const record of sourceRecordRepo.getLiveByEntities(ids)) {
        const set = connectors.get(record.entityId) ?? new Set<string>();
        set.add(record.connector);
        connectors.set(record.entityId, set);
      }
      return connectors;
    },
  };
}

async function loadInChunks(
  reader: ScanStoredStateReader,
  ids: readonly string[],
  options: ScanLoadOptions
): Promise<ScanState> {
  const fields = new Map<string, BlockingKeyComputeInput>();
  const connectors = new Map<string, ReadonlySet<string>>();
  for (let i = 0; i < ids.length; i += SCAN_LOAD_CHUNK_SIZE) {
    if (i > 0) await yieldToEventLoop();
    if (options.signal?.aborted) throw new Error(CANCELLED);
    // Past the scan's timeout the block walk stops before any pair, so the
    // rest would never be read.
    if (options.deadline !== undefined && Date.now() > options.deadline) break;
    const chunk = ids.slice(i, i + SCAN_LOAD_CHUNK_SIZE);
    if (!options.agentScoped) {
      for (const [id, value] of reader.loadStoredFieldsBatch(chunk)) {
        fields.set(id, value);
      }
    }
    loadChunkConnectors(reader, chunk, connectors);
  }
  return { fields, connectors };
}

/**
 * One chunk's live connectors into `into`. DW-361: every contact of the
 * chunk gets a set — empty when it has no live record ("none", not unknown).
 */
function loadChunkConnectors(
  reader: ScanStoredStateReader,
  chunk: readonly string[],
  into: Map<string, ReadonlySet<string>>
): void {
  const loaded = reader.loadLiveConnectors(chunk);
  for (const id of chunk) into.set(id, loaded.get(id) ?? NO_CONNECTORS);
}

/**
 * The scan's loader. The reader is built on first use from `db` when not
 * injected, so constructing the scan reads nothing. Cancellation still
 * throws; any other failure is logged and yields an empty state.
 */
export function createScanStateLoader(
  db: IDatabaseAccess,
  reader: ScanStoredStateReader | null = null
): ScanStateLoader {
  let resolved = reader;
  return async (contacts, options = {}) => {
    if (contacts.length === 0) return EMPTY_SCAN_STATE;
    try {
      resolved ??= createStoredStateReader(db);
      return await loadInChunks(
        resolved,
        contacts.map((contact) => contact.id),
        options
      );
    } catch (error) {
      if (error instanceof Error && error.message === CANCELLED) throw error;
      logger.warn(
        'DuplicateScanService: stored-state load failed, scoring properties',
        { error: error instanceof Error ? error.message : String(error) }
      );
      return EMPTY_SCAN_STATE;
    }
  };
}

/** Each contact that sits in a block of two or more, once. */
export function contactsInPairs(
  blocks: ReadonlyMap<string, readonly Entity[]>
): Entity[] {
  const byId = new Map<string, Entity>();
  for (const block of blocks.values()) {
    if (block.length < 2) continue;
    for (const contact of block) byId.set(contact.id, contact);
  }
  return [...byId.values()];
}

/** The pair-builder side of a scanned contact (see module doc). */
function scanSideOf(contact: Entity, state: ScanState): FsPairSide {
  return {
    id: contact.id,
    fields:
      state.fields.get(contact.id) ??
      extractScoringFields(
        (contact.properties ?? {}) as Record<string, unknown>
      ),
    embedding: contact.embedding ?? null,
  };
}

/** A contact's `properties.source`, else its `source` column. */
function sourceOf(contact: Entity): string | null | undefined {
  return (
    (contact.properties?.source as string | null | undefined) ?? contact.source
  );
}

/**
 * The records and ids the scan hands the matcher for one pair. The
 * preloaded connector sets decide same-source: a side with no live record
 * is not same-source (DW-361), so the `properties.source` strings passed
 * here are not consulted while both sets are present.
 */
export function scanPairOf(
  contact1: Entity,
  contact2: Entity,
  state: ScanState
): { records: [FsComparisonRecord, FsComparisonRecord]; ids: ScorePairIds } {
  return {
    records: buildFsPair(
      scanSideOf(contact1, state),
      scanSideOf(contact2, state)
    ),
    ids: {
      aId: contact1.id,
      bId: contact2.id,
      aSource: sourceOf(contact1),
      bSource: sourceOf(contact2),
      aConnectors: state.connectors.get(contact1.id),
      bConnectors: state.connectors.get(contact2.id),
    },
  };
}
