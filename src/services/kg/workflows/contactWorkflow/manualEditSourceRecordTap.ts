// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared tap that records a `manual` source-record row after a user edits
 * a Contact (Story 52.1 / 52.5). `kg:entity:update` already did this;
 * `kg:workflow:updateContact` (the primary UI path) must too — otherwise
 * EntityProjectionService.applySurvivorship overlays Apple/LinkedIn/Gmail
 * payloads over the stored edit and the list/search views hide the change.
 *
 * Accumulate rather than replace: a single-field edit must not wipe fields
 * from an earlier manual edit. Never throws — a raw-layer hiccup must not
 * break the caller's update return path.
 */

import { logger } from '../../../../utils/logger';
import type {
  ContactSourceRecord,
  ContactSourceRecordInput,
} from '../../../../repositories/ContactSourceRecordRepository';
import type { FieldPin } from '../../../../repositories/FieldPinRepository';
import type { SurvivorshipService } from '../survivorship/SurvivorshipService';
import { buildManualSourceRecordInput } from './sourceRecordTap';

export interface ManualEditSourceRecordRepos {
  contactSourceRecordRepository?: {
    getByConnectorRemoteId(
      connector: string,
      remoteId: string
    ): { payload?: unknown } | null | undefined;
    upsert(input: ContactSourceRecordInput, connector: string): void;
    getLiveByEntity(entityId: string): ContactSourceRecord[];
  } | null;
  fieldProvenanceRepository?: {
    replaceForEntity(
      entityId: string,
      rows: Array<{
        field: string;
        source: string;
        confidence: number;
        set_at: number;
      }>
    ): void;
  } | null;
  survivorshipService?: Pick<SurvivorshipService, 'computeGoldenView'> | null;
  fieldPinRepository?: {
    getByEntity(entityId: string): FieldPin[];
  } | null;
}

/**
 * Keys that must never enter the `manual` payload.
 *
 * These are not independently stored fields — ContactHydrationService
 * recomputes them from relations on every projection, and
 * EntityProjectionService.applySurvivorship runs *after* hydration. Recording
 * one here lets a stale value win the overlay forever: edit a contact
 * (capturing `company: 'Acme'`), later change employer via
 * `contact:changeCompany` — which only rewrites the works_at relation, never
 * properties or the source record — and every read then renders
 * `company: 'Acme'` beside a company_id pointing at the new company.
 *
 * `emails`/`phones`/`tags` are additionally MULTI_FIELDS, whose survivorship
 * strategy maps runners-up into an array, so a manual `tags: ['vip']` would
 * project as `[['vip']]`.
 */
export const HYDRATION_OWNED_FIELDS: readonly string[] = [
  'company',
  'company_id',
  'current_position',
  'emails',
  'phones',
  'meeting_ids',
  'tags',
];

/**
 * Drop hydration/relation-owned keys from an incoming patch. Strips the patch
 * only — keys already stored in an earlier payload are left untouched, so this
 * never retroactively rewrites history.
 */
export function stripHydrationOwnedFields(
  patch: unknown
): Record<string, unknown> {
  if (!patch || typeof patch !== 'object') return {};
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
    if (!HYDRATION_OWNED_FIELDS.includes(key)) result[key] = value;
  }
  return result;
}

/**
 * A stored payload is readable when it is absent (no prior write) or a plain
 * object. `ContactSourceRecordRepository` parses the column with
 * `safeJsonParse`, which returns `null` for malformed JSON — that case must
 * abort the write rather than merge onto `{}`.
 */
function isReadablePayload(payload: unknown): boolean {
  return payload === undefined || (!!payload && typeof payload === 'object');
}

/** Shallow-merge a manual-edit patch onto the existing manual payload. */
export function mergeManualEditPayload(
  existingPayload: unknown,
  patch: unknown
): Record<string, unknown> {
  const existing =
    existingPayload && typeof existingPayload === 'object'
      ? (existingPayload as Record<string, unknown>)
      : {};
  const next =
    patch && typeof patch === 'object'
      ? (patch as Record<string, unknown>)
      : {};
  return { ...existing, ...next };
}

/**
 * Best-effort tap: write/accumulate the `manual` source record, then
 * refresh field provenance from the full source-record set. Returns the
 * merged payload when the source-record write succeeded, otherwise null.
 */
export function writeManualEditSourceRecord(
  repos: ManualEditSourceRecordRepos,
  entityId: string,
  patch: unknown,
  logContext: string
): Record<string, unknown> | null {
  const repo = repos.contactSourceRecordRepository;
  if (!repo) return null;

  // Relation-derived keys must never be recorded, and an empty effective patch
  // must not touch the row at all: re-upserting bumps observed_at, which
  // re-stamps set_at on every manual-owned provenance row for edits that
  // changed no contact field (an email- or phone-only update), and for a
  // contact with no source records it would create a junk `{}` row that
  // permanently defeats the zero-record short-circuit in SurvivorshipService.
  const effectivePatch = stripHydrationOwnedFields(patch);
  if (Object.keys(effectivePatch).length === 0) return null;

  let mergedPayload: Record<string, unknown>;
  try {
    const existing = repo.getByConnectorRemoteId('manual', entityId);
    // "No prior record" is legitimately empty and merges fine. "A prior record
    // exists but its payload is unreadable" must not: merging onto `{}` would
    // silently destroy every previously accumulated manual field, which is the
    // opposite of this tap's accumulate-never-replace contract.
    if (existing && !isReadablePayload(existing.payload)) {
      logger.error(`${logContext}: manual source record payload unreadable`, {
        entityId,
      });
      return null;
    }
    mergedPayload = mergeManualEditPayload(existing?.payload, effectivePatch);
    repo.upsert(
      buildManualSourceRecordInput(entityId, mergedPayload, Date.now()),
      'manual'
    );
  } catch (error) {
    // Not a warn: nothing reachable here is an expected condition. The
    // connector is hardcoded 'manual' on both sides and remoteId === entityId,
    // so the repository's guard errors are unreachable — only genuine DB
    // faults throw, and they silently revert the user's edit on next render.
    logger.error(`${logContext}: source record write failed`, {
      entityId,
      error: (error as Error).message,
    });
    return null;
  }

  writeFieldProvenance(repos, entityId, mergedPayload, logContext);
  return mergedPayload;
}

function writeFieldProvenance(
  repos: ManualEditSourceRecordRepos,
  entityId: string,
  existingProperties: Record<string, unknown>,
  logContext: string
): void {
  if (!repos.fieldProvenanceRepository || !repos.survivorshipService) return;
  try {
    const records =
      repos.contactSourceRecordRepository?.getLiveByEntity(entityId) ?? [];
    const pins = repos.fieldPinRepository?.getByEntity(entityId) ?? [];
    // Nothing to weigh: survivorship short-circuits to "no provenance",
    // which would wipe the set below.
    if (records.length === 0 && pins.length === 0) return;
    const { provenance } = repos.survivorshipService.computeGoldenView(
      entityId,
      records,
      { existingProperties, pins }
    );
    // DW-363: a full recompute over every live record and pin replaces the
    // set, so a field whose winning record was tombstoned loses its row.
    repos.fieldProvenanceRepository.replaceForEntity(
      entityId,
      provenance.map((p) => ({
        field: p.field,
        source: p.source,
        confidence: p.confidence,
        set_at: p.setAt,
      }))
    );
  } catch (error) {
    logger.warn(`${logContext}: field provenance write failed`, {
      entityId,
      error: (error as Error).message,
    });
  }
}
