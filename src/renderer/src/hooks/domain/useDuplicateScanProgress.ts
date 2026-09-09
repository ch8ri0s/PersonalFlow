// SPDX-License-Identifier: EUPL-1.2
/**
 * PERF-02 — determinate progress for an in-flight duplicate scan.
 *
 * The scan runs entirely in the main process, so the renderer learns about it
 * through the activity registry's progress feed. This hook keeps only the
 * deduplication workflow's latest tick and drops it as soon as the scan
 * reaches a terminal state, so callers fall back to their idle layout without
 * needing a separate "scan finished" signal.
 *
 * Shared by every surface that can start a find-all scan (Contact
 * Intelligence and the Duplicates page), since a single AbortController in
 * the main process means there is only ever one scan to report on.
 */

import { useEffect, useState } from 'react';
import {
  subscribeToActivityProgress,
  type ActivityProgressEvent,
} from '../../ipc/activityProgressSubscription';

/** Workflow type the deduplication orchestrator registers under. */
const DEDUPLICATION_WORKFLOW = 'deduplication';

const TERMINAL_STATUSES = new Set(['completed', 'failed', 'cancelled']);

export interface DuplicateScanProgress {
  /** Whole-pipeline completion, clamped to 0–100. */
  percent: number;
  /** Human-readable stage label ('Scan' / 'Compare' / 'Group'), if known. */
  stage: string | null;
}

export function useDuplicateScanProgress(): DuplicateScanProgress | null {
  const [progress, setProgress] = useState<DuplicateScanProgress | null>(null);

  useEffect(() => {
    return subscribeToActivityProgress((event: ActivityProgressEvent) => {
      if (event.workflowType !== DEDUPLICATION_WORKFLOW) return;

      if (TERMINAL_STATUSES.has(event.status)) {
        setProgress(null);
        return;
      }

      setProgress({
        percent: Math.min(100, Math.max(0, Math.round(event.progressPercent))),
        stage: event.currentStage,
      });
    });
  }, []);

  return progress;
}
