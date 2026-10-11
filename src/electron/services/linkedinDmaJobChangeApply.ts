// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * linkedinDmaJobChangeApply — Story 59.3 approve-side applier.
 *
 * Mirrors `applyConfirmedConflict` (`linkedinCaptureReconcileConflicts.ts`,
 * Story 50.5) exactly: push a confirmed job-change suggestion's new
 * company/position through the shared diff/apply engine
 * (`applyProfileDiff`) so accepting a LinkedIn-DMA-observed change rotates
 * `works_at` and records provenance through the SAME engine every other
 * LinkedIn update path uses. NEVER hand-rolls the relation rotation (AC4).
 */
import { logger } from '../../utils/logger';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import {
  applyProfileDiff,
  type ApplyDiffDeps,
  type ApplyDiffResult,
} from './linkedinTabDiff';

/** `sourceLabel` written on every observation this apply produces — the
 * EXACT literal `LinkedInDmaSnapshotIngest` already stamps on
 * `contact_source_records` provenance (AC4: identical literal end to end,
 * for auditability). */
const SOURCE_LABEL = 'linkedin_dma';

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function nonEmpty(value: string | null): value is string {
  return value !== null && value.trim() !== '';
}

/**
 * Apply a confirmed Story 59.3 job-change suggestion. Handles BOTH payload
 * shapes it can be approved from:
 *  - a standalone `linkedin_dma_job_change` payload (top-level `entity_id`);
 *  - a Story 55.6 hint the diff coalesced evidence into (no top-level
 *    `entity_id` — falls back to `contact_id`).
 * Evidence always lives under `payload.linkedin_dma` in either case.
 */
export async function applyDmaJobChange(
  payload: Record<string, unknown>,
  deps: ApplyDiffDeps
): Promise<ServiceResult<ApplyDiffResult>> {
  const entityId =
    stringOrNull(payload.entity_id) ?? stringOrNull(payload.contact_id);

  const evidence = payload.linkedin_dma;
  const hasEvidenceObject = typeof evidence === 'object' && evidence !== null;
  const evidenceRecord = hasEvidenceObject
    ? (evidence as Record<string, unknown>)
    : {};
  const newCompany = stringOrNull(evidenceRecord.new_company);
  const newPosition = stringOrNull(evidenceRecord.new_position);

  const hasUsableValue = nonEmpty(newCompany) || nonEmpty(newPosition);

  if (!entityId || !hasEvidenceObject || !hasUsableValue) {
    logger.warn(
      'applyDmaJobChange: malformed linkedin_dma job-change payload',
      { payload }
    );
    return {
      success: false,
      error: 'LINKEDIN_DMA_JOB_CHANGE_PAYLOAD_INVALID',
    };
  }

  return applyProfileDiff(
    {
      contactId: entityId,
      applyCompany: newCompany ?? undefined,
      applyJobTitle: newPosition ?? undefined,
      // AC4: the EXACT literal — this is the provenance marker that ties an
      // applied change back to a LinkedIn-DMA snapshot observation.
      sourceLabel: SOURCE_LABEL,
    },
    deps
  );
}
