// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedInDmaSnapshotDiff — Story 59.3.
 *
 * Pure, I/O-free diff between two DMA CONNECTIONS observation maps — `prev`
 * (a connection's last COMPLETE-snapshot observation) and `next` (the
 * current complete snapshot) — keyed by the connection's stable `remote_id`.
 *
 * Key constraint (judgment call, documented here because it shapes every
 * rule below): `contact_source_records.upsert` OVERWRITES the previous
 * payload per (connector, remote_id) — see `LinkedInDmaSnapshotIngest.ts`'s
 * module doc. A post-hoc reader over "the latest two complete snapshots"
 * is therefore impossible; by seal time the previous snapshot's values are
 * already gone. `LinkedInDmaSnapshotIngest` instead captures each
 * connection's PRIOR value in memory during the pull (it already reads
 * `existing` before upserting) and calls `diffSnapshots` immediately after
 * the seal, in-process. This module only compares the two maps it's given —
 * it has no opinion on how they were built.
 */

import { normalizeCompanyName } from '../../../utils/normalizationUtils';

/** One connection's company/position as observed by a single snapshot. */
export interface DmaConnectionView {
  remoteId: string;
  entityId: string;
  company: string | null;
  position: string | null;
  /** ISO timestamp of the OBSERVING snapshot's `pulled_at`. */
  snapshotDate: string;
}

/** A detected company/position delta for one connection between two
 * observations. camelCase — this is the in-process value object; the
 * suggestion payload it feeds (`LinkedInDmaJobChangeEmitter`) is snake_case. */
export interface JobChange {
  remoteId: string;
  entityId: string;
  oldCompany: string | null;
  oldPosition: string | null;
  newCompany: string | null;
  newPosition: string | null;
  prevSnapshotDate: string;
  nextSnapshotDate: string;
}

/**
 * Position/title normalizer — trim, locale-lowercase, collapse internal
 * whitespace. Deliberately NOT `normalizeCompanyName`: that strips legal
 * entity suffixes ("Inc.", "GmbH", ...) which is meaningless — and would be
 * actively wrong — applied to a job title. This is a narrow, distinct
 * normalizer scoped to the position field only. Exported for tests.
 */
export function normalizePosition(value: string): string {
  return value.trim().toLocaleLowerCase().replaceAll(/\s+/g, ' ');
}

function nonEmpty(value: string | null): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * True when BOTH sides are populated AND their normalized forms differ. A
 * one-sided null/empty value is data absence, not evidence of change — a
 * snapshot's raw payload can omit a field for reasons unrelated to the
 * connection's actual company/position (judgment call: precision over
 * recall). This mirrors `computeProfileDiff`'s defensive "never propose from
 * a missing read" (`src/electron/services/linkedinTabDiff.ts`).
 */
function fieldChanged(
  prev: string | null,
  next: string | null,
  normalize: (value: string) => string
): boolean {
  if (!nonEmpty(prev) || !nonEmpty(next)) return false;
  return normalize(prev) !== normalize(next);
}

/**
 * Diff two connection-observation maps. Rules (AC2/AC8):
 * - Only `remoteId`s present in BOTH maps can ever emit — a new-only
 *   connection (in `next` but not `prev`) is not a job change, and a
 *   dropped-only connection (in `prev` but not `next`) is not a job change
 *   (never inferred as "employment ended"; never touches a relation).
 * - A qualifying delta fires when company OR position differs (normalized).
 *   If BOTH differ, exactly ONE `JobChange` carries both deltas — never two
 *   events for the same connection.
 */
export function diffSnapshots(
  prev: ReadonlyMap<string, DmaConnectionView>,
  next: ReadonlyMap<string, DmaConnectionView>
): JobChange[] {
  const changes: JobChange[] = [];

  for (const [remoteId, nextView] of next) {
    const prevView = prev.get(remoteId);
    if (!prevView) continue; // new-only connection — not a job change (AC2)

    const companyChanged = fieldChanged(
      prevView.company,
      nextView.company,
      normalizeCompanyName
    );
    const positionChanged = fieldChanged(
      prevView.position,
      nextView.position,
      normalizePosition
    );
    if (!companyChanged && !positionChanged) continue;

    changes.push({
      remoteId,
      entityId: nextView.entityId,
      oldCompany: prevView.company,
      oldPosition: prevView.position,
      newCompany: nextView.company,
      newPosition: nextView.position,
      prevSnapshotDate: prevView.snapshotDate,
      nextSnapshotDate: nextView.snapshotDate,
    });
  }

  // Dropped-only connections (present in `prev`, absent from `next`) are
  // simply never visited by the loop above — AC8: no event, no relation ever
  // touched for them.
  return changes;
}
