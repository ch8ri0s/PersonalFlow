// SPDX-License-Identifier: EUPL-1.2
/**
 * Runtime guard for the gap-analysis payload — Story 49.3.
 *
 * The panel's `Record<GapType, …>` maps are only exhaustive at compile time.
 * The payload crosses IPC untyped, so a gap type or severity this renderer does
 * not know yet (a newer backend, an MCP-side addition) would reach those maps
 * as `undefined` and crash the Information tab. Unknown items are dropped and
 * logged once per value; the rest of the list renders.
 */
import { logger } from '../../../utils/logger';
import type {
  GapSeverity,
  GapSignalView,
  GapType,
} from '../../../ipc/operations/intelligenceOperations';

// `satisfies Record<…>` keeps these lists exhaustive over the unions.
const GAP_TYPE_FLAGS = {
  missing_email: true,
  missing_phone: true,
  missing_company_relation: true,
  missing_linkedin: true,
  stale_interaction: true,
  orphan: true,
  incomplete_role: true,
} as const satisfies Record<GapType, true>;

const SEVERITY_FLAGS = {
  high: true,
  medium: true,
  low: true,
} as const satisfies Record<GapSeverity, true>;

const KNOWN_GAP_TYPES: ReadonlySet<string> = new Set(
  Object.keys(GAP_TYPE_FLAGS)
);
const KNOWN_SEVERITIES: ReadonlySet<string> = new Set(
  Object.keys(SEVERITY_FLAGS)
);

function isKnownGap(item: unknown): item is GapSignalView {
  if (typeof item !== 'object' || item === null) return false;
  const { gapType, severity } = item as Record<string, unknown>;
  return (
    typeof gapType === 'string' &&
    KNOWN_GAP_TYPES.has(gapType) &&
    typeof severity === 'string' &&
    KNOWN_SEVERITIES.has(severity)
  );
}

function describeUnknown(item: unknown): string {
  if (typeof item !== 'object' || item === null) return typeof item;
  const { gapType, severity } = item as Record<string, unknown>;
  return `${String(gapType)}/${String(severity)}`;
}

/**
 * Keeps the items whose `gapType` and `severity` this renderer knows, in
 * received order. `warned` holds the values already logged, so a value is
 * reported once per caller rather than on every refetch.
 */
export function filterKnownGaps(
  items: readonly unknown[],
  warned: Set<string>
): GapSignalView[] {
  const known: GapSignalView[] = [];
  for (const item of items) {
    if (isKnownGap(item)) {
      known.push(item);
      continue;
    }
    const value = describeUnknown(item);
    if (!warned.has(value)) {
      warned.add(value);
      logger.warn('ProfileGaps: dropped a gap the renderer does not know', {
        value,
      });
    }
  }
  return known;
}

/** What the panel shows of a known gap list (Story 49.4). */
export interface VisibleGaps {
  /** Gaps no dismissal or snooze hides, in received order. */
  open: GapSignalView[];
  /**
   * Dispositions hiding gaps, counted once each: the gaps grouped under a
   * hidden `orphan` are hidden by that one disposition.
   */
  hiddenCount: number;
  /** Whether `orphan` is present and hidden. */
  orphanHidden: boolean;
  /** Whether `orphan` is present at all, hidden or not. */
  hasOrphan: boolean;
}

/** Split a known gap list (requested with `includeDismissed`) into open and hidden. */
export function splitDispositions(
  known: readonly GapSignalView[]
): VisibleGaps {
  const open = known.filter((g) => !g.disposition);
  const orphan = known.find((g) => g.gapType === 'orphan');
  const orphanHidden = Boolean(orphan?.disposition);
  return {
    open,
    hiddenCount: orphanHidden ? 1 : known.length - open.length,
    orphanHidden,
    hasOrphan: orphan !== undefined,
  };
}
