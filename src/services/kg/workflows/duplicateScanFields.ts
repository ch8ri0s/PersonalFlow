// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-358: the fields `DuplicateScanService` scores a contact on — its STORED
 * state (Email/Phone entities, properties, live source records), the reader
 * the full sweep uses (`BlockingKeyService.loadStoredFieldsBatch`), loaded
 * once per scan for every contact it scores. A side with no stored row (a
 * Company, a contact no longer current) falls back to its properties with
 * their full email/phone lists (`extractScoringFields`). Both sides then go
 * through the shared pair builder (`buildFsPair`), so the scan hands the
 * matcher the records the sweep would for the same two contacts.
 *
 * @module workflows/duplicateScanFields
 */
import type { Entity } from '../../../types/kg';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { createStoredStateBlockingKeyService } from './deduplication/blocking/createStoredStateBlockingKeyService';
import type { BlockingKeyService } from './deduplication/blocking/BlockingKeyService';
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

/** The stored-state reader the scan needs. */
export type StoredFieldsReader = Pick<
  BlockingKeyService,
  'loadStoredFieldsBatch'
>;

/** Stored-state fields by contact id, for the contacts a scan scores. */
export type ScanFields = ReadonlyMap<string, BlockingKeyComputeInput>;

/** No stored state: every side falls back to its properties. */
export const NO_SCAN_FIELDS: ScanFields = new Map();

/** One batched stored-state read for the contacts a scan scores. */
export function loadScanFields(
  reader: StoredFieldsReader,
  contacts: readonly Entity[]
): ScanFields {
  if (contacts.length === 0) return NO_SCAN_FIELDS;
  return reader.loadStoredFieldsBatch(contacts.map((contact) => contact.id));
}

/** Loads the stored-state fields of the contacts one scan scores. */
export type ScanFieldsLoader = (
  contacts: readonly Entity[],
  agentScoped?: boolean
) => ScanFields;

/**
 * The scan's loader: one batched read per scan through `reader`, built on
 * first use from `db` when not injected (constructing the scan reads
 * nothing). An agent-scoped scan stays on the properties: the stored state
 * reads Email/Phone entities and source records with no agent-scope filter,
 * and the scan's match reasons carry the compared values.
 */
export function createScanFieldsLoader(
  db: IDatabaseAccess,
  reader?: StoredFieldsReader
): ScanFieldsLoader {
  let resolved = reader ?? null;
  return (contacts, agentScoped = false) => {
    if (agentScoped) return NO_SCAN_FIELDS;
    resolved ??= createStoredStateBlockingKeyService(db);
    return loadScanFields(resolved, contacts);
  };
}

/** The pair-builder side of a scanned contact (see module doc). */
export function scanSideOf(contact: Entity, fields: ScanFields): FsPairSide {
  return {
    id: contact.id,
    fields:
      fields.get(contact.id) ??
      extractScoringFields(
        (contact.properties ?? {}) as Record<string, unknown>
      ),
    embedding: contact.embedding ?? null,
  };
}

/** A contact's `properties.source`, else its `source` column. */
function sourceOf(contact: Entity): string | undefined {
  return (contact.properties?.source as string | undefined) ?? contact.source;
}

/**
 * The records and ids the scan hands the matcher for one pair. The
 * `properties.source` strings are still passed: the matcher uses them only
 * when a side has no live source record (DW-358).
 */
export function scanPairOf(
  contact1: Entity,
  contact2: Entity,
  fields: ScanFields
): { records: [FsComparisonRecord, FsComparisonRecord]; ids: ScorePairIds } {
  return {
    records: buildFsPair(
      scanSideOf(contact1, fields),
      scanSideOf(contact2, fields)
    ),
    ids: {
      aId: contact1.id,
      bId: contact2.id,
      aSource: sourceOf(contact1),
      bSource: sourceOf(contact2),
    },
  };
}
