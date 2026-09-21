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
    getByEntity(entityId: string): ContactSourceRecord[];
  } | null;
  fieldProvenanceRepository?: {
    upsertBatch(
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

  let mergedPayload: Record<string, unknown>;
  try {
    const existing = repo.getByConnectorRemoteId('manual', entityId);
    mergedPayload = mergeManualEditPayload(existing?.payload, patch);
    repo.upsert(
      buildManualSourceRecordInput(entityId, mergedPayload, Date.now()),
      'manual'
    );
  } catch (error) {
    logger.warn(`${logContext}: source record write failed`, {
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
      repos.contactSourceRecordRepository?.getByEntity(entityId) ?? [];
    const pins = repos.fieldPinRepository?.getByEntity(entityId) ?? [];
    const { provenance } = repos.survivorshipService.computeGoldenView(
      entityId,
      records,
      { existingProperties, pins }
    );
    repos.fieldProvenanceRepository.upsertBatch(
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
