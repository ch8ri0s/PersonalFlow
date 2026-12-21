// SPDX-License-Identifier: EUPL-1.2
/**
 * useActivityCenter - Provides activity state for sidebar display
 * Story 15.2 Task 1: Fetches active/recent activities and subscribes to real-time updates.
 *
 * Transforms snake_case backend data to camelCase frontend format.
 * Debounces progress updates to max 1 render/sec per activity.
 */

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useToast } from '../app/useToast';
import { useServiceReadiness } from '../app/useServiceReadiness';
import { activityDirectClient } from '../../ipc/clients';
import { useHiddenSources } from '../app/useHiddenSources';

/**
 * Story 89.2 (AD-31): workflows only a hidden source produces. Their stored
 * rows are not listed, counted or retried (`data_source_scan` comes only from
 * the Gmail plugin's scan orchestrator, and its retry needs that plugin).
 */
const SOURCE_ONLY_WORKFLOWS: Readonly<Record<string, string>> = {
  gmail_scan: 'gmail',
  data_source_scan: 'gmail',
};

/** True when `workflowType` is produced only by a source that is hidden. */
export function isHiddenSourceWorkflow(
  workflowType: string,
  isHidden: (source: string) => boolean
): boolean {
  const source = SOURCE_ONLY_WORKFLOWS[workflowType];
  return source !== undefined && isHidden(source);
}

// ── Frontend Types (camelCase) ──────────────────────────────────────────────

export interface StageTimestamp {
  stageIndex: number;
  completedAt: string;
}

export type NotificationTier = 'silent' | 'toast' | 'persistent';

export interface ActivityItem {
  id: string;
  workflowType: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  title: string;
  notificationTier: NotificationTier;
  currentStage: string | null;
  totalStages: number;
  completedStages: number;
  progressPercent: number;
  itemsTotal: number;
  itemsProcessed: number;
  startedAt: string | null;
  completedAt: string | null;
  estimatedRemainingSeconds: number | null;
  errorMessage: string | null;
  /** DW-280 — machine failure code (e.g. `CONSENT_REQUIRED`), when one exists. */
  errorCode: string | null;
  retryCount: number;
  context: Record<string, unknown> | null;
}

export interface UseActivityCenterReturn {
  activities: ActivityItem[];
  activeCount: number;
  recentActivities: ActivityItem[];
  cancelActivity: (id: string) => Promise<void>;
  retryActivity: (id: string) => Promise<void>;
  dismissActivity: (id: string) => void;
  getStageTimestamps: (activityId: string) => StageTimestamp[];
  isLoading: boolean;
}

// ── Transformer ─────────────────────────────────────────────────────────────

/** Backend ActivitySummary shape (matches window.d.ts) */
interface BackendActivitySummary {
  id: string;
  workflowType: string;
  status: ActivityItem['status'];
  title: string;
  notificationTier?: NotificationTier;
  currentStage: string | null;
  totalStages: number;
  completedStages: number;
  progressPercent: number;
  itemsTotal: number;
  itemsProcessed: number;
  startedAt: string | null;
  completedAt: string | null;
  estimatedRemainingSeconds: number | null;
  errorMessage: string | null;
  retryCount: number;
  context: Record<string, unknown> | null;
}

/** Backend ActivityProgressEvent shape (matches window.d.ts) */
interface BackendProgressEvent {
  activityId: string;
  workflowType: string;
  status: ActivityItem['status'];
  title: string;
  notificationTier?: NotificationTier;
  currentStage: string | null;
  totalStages: number;
  completedStages: number;
  progressPercent: number;
  itemsTotal: number;
  itemsProcessed: number;
  estimatedRemainingSeconds: number | null;
  errorMessage: string | null;
  errorCode?: string | null;
}

/**
 * Persisted failure code: `failActivity` stores it in `context.error_code`.
 * `activityDirectClient` deep-camelCases responses, so the history read
 * delivers it as `context.errorCode`; `error_code` covers an untransformed row.
 * (Retry strips the stored snake_case key server-side; the camelCase key only
 * exists in the renderer.)
 */
function readContextErrorCode(
  context: Record<string, unknown> | null
): string | null {
  const code = context?.errorCode ?? context?.error_code;
  return typeof code === 'string' ? code : null;
}

/** Transform ActivitySummary (from getActive/getRecent) to frontend ActivityItem */
function transformSummary(raw: BackendActivitySummary): ActivityItem {
  return {
    id: raw.id,
    workflowType: raw.workflowType,
    status: raw.status,
    title: raw.title,
    notificationTier: raw.notificationTier ?? 'toast',
    currentStage: raw.currentStage,
    totalStages: raw.totalStages,
    completedStages: raw.completedStages,
    progressPercent: raw.progressPercent,
    itemsTotal: raw.itemsTotal,
    itemsProcessed: raw.itemsProcessed,
    startedAt: raw.startedAt,
    completedAt: raw.completedAt,
    estimatedRemainingSeconds: raw.estimatedRemainingSeconds,
    errorMessage: raw.errorMessage,
    errorCode: readContextErrorCode(raw.context),
    retryCount: raw.retryCount,
    context: raw.context,
  };
}

/** Transform ActivityProgressEvent (from onProgress) to frontend ActivityItem */
function transformProgressEvent(event: BackendProgressEvent): ActivityItem {
  return {
    id: event.activityId,
    workflowType: event.workflowType,
    status: event.status,
    title: event.title,
    notificationTier: event.notificationTier ?? 'toast',
    currentStage: event.currentStage,
    totalStages: event.totalStages,
    completedStages: event.completedStages,
    progressPercent: event.progressPercent,
    itemsTotal: event.itemsTotal,
    itemsProcessed: event.itemsProcessed,
    startedAt: null,
    completedAt: null,
    estimatedRemainingSeconds: event.estimatedRemainingSeconds,
    errorMessage: event.errorMessage,
    errorCode: event.errorCode ?? null,
    retryCount: 0,
    context: null,
  };
}

// ── Sort helper ─────────────────────────────────────────────────────────────

function isActive(a: ActivityItem): boolean {
  return a.status === 'running' || a.status === 'pending';
}

function sortActivities(items: ActivityItem[]): ActivityItem[] {
  return [...items].sort((a, b) => {
    const aActive = isActive(a);
    const bActive = isActive(b);
    // Active first
    if (aActive && !bActive) return -1;
    if (!aActive && bActive) return 1;
    // Among non-active, sort by completedAt descending
    if (!aActive && !bActive) {
      const aTime = a.completedAt || '';
      const bTime = b.completedAt || '';
      return bTime.localeCompare(aTime);
    }
    // Among active, sort by startedAt ascending (oldest first)
    const aStart = a.startedAt || '';
    const bStart = b.startedAt || '';
    return aStart.localeCompare(bStart);
  });
}

// ── Debounce interval (ms) ──────────────────────────────────────────────────
const DEBOUNCE_MS = 1000;

// ── Hook ────────────────────────────────────────────────────────────────────

/**
 * Activities the user sees: not dismissed, and not a stored row of a workflow
 * only a hidden source produces (Story 89.2). Module-level to keep
 * useActivityCenter under its function-size baseline.
 */
function useVisibleActivities(
  activities: ActivityItem[],
  dismissedIds: ReadonlySet<string>
): ActivityItem[] {
  const { isHidden } = useHiddenSources();
  return useMemo(
    () =>
      activities.filter(
        (a) =>
          !dismissedIds.has(a.id) &&
          !isHiddenSourceWorkflow(a.workflowType, isHidden)
      ),
    [activities, dismissedIds, isHidden]
  );
}

export function useActivityCenter(): UseActivityCenterReturn {
  const toast = useToast();
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const { ready } = useServiceReadiness();

  // Debounce: track last update time per activity
  const lastUpdateRef = useRef<Map<string, number>>(new Map());
  const pendingRef = useRef<Map<string, ActivityItem>>(new Map());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Stage timestamps: client-observed timestamps when completedStages increments
  // (approximate, up to ~1s lag due to debounce, lost on page reload)
  const stageTimestampsRef = useRef<Map<string, StageTimestamp[]>>(new Map());
  const activitiesRef = useRef<ActivityItem[]>([]);

  // Flush pending debounced updates
  const flushPending = useCallback(() => {
    const pending = pendingRef.current;
    if (pending.size === 0) return;

    setActivities((prev) => {
      const updated = [...prev];
      for (const [id, item] of pending) {
        const idx = updated.findIndex((a) => a.id === id);
        if (idx >= 0) {
          // Record stage timestamps for debounced items too
          const prevActivity = updated[idx];
          if (item.completedStages > prevActivity.completedStages) {
            const timestamps = stageTimestampsRef.current.get(id) || [];
            for (
              let s = prevActivity.completedStages;
              s < item.completedStages;
              s++
            ) {
              timestamps.push({
                stageIndex: s,
                completedAt: new Date().toISOString(),
              });
            }
            stageTimestampsRef.current.set(id, timestamps);
          }
          updated[idx] = {
            ...item,
            startedAt: item.startedAt || updated[idx].startedAt,
            completedAt: item.completedAt || updated[idx].completedAt,
            context: item.context || updated[idx].context,
            retryCount: item.retryCount || updated[idx].retryCount,
          };
        } else {
          updated.push(item);
        }
        lastUpdateRef.current.set(id, Date.now());
      }
      pending.clear();
      const sorted = sortActivities(updated);
      activitiesRef.current = sorted;
      return sorted;
    });
  }, []);

  useEffect(() => {
    if (!ready) return;

    let mounted = true;

    // Fetch initial state from both active and recent
    Promise.all([
      activityDirectClient.getActive(),
      activityDirectClient.getRecent({ limit: 10 }),
    ])
      .then(([activeResult, recentResult]) => {
        if (!mounted) return;

        const items: ActivityItem[] = [];
        const seen = new Set<string>();

        if (activeResult.success && activeResult.data) {
          for (const raw of activeResult.data as any[]) {
            const item = transformSummary(
              raw as unknown as BackendActivitySummary
            );
            if (!seen.has(item.id)) {
              seen.add(item.id);
              items.push(item);
            }
          }
        }

        if (recentResult.success && recentResult.data) {
          for (const raw of recentResult.data as any[]) {
            const item = transformSummary(
              raw as unknown as BackendActivitySummary
            );
            // Skip completed/failed silent-tier activities from recent history —
            // they are background scans (e.g. gmail suggestions) that should not
            // re-surface in the sidebar after the user has dismissed them.
            const isTerminalSilent =
              item.notificationTier === 'silent' &&
              (item.status === 'completed' ||
                item.status === 'failed' ||
                item.status === 'cancelled');
            if (!seen.has(item.id) && !isTerminalSilent) {
              seen.add(item.id);
              items.push(item);
            }
          }
        }

        const sorted = sortActivities(items);
        activitiesRef.current = sorted;
        setActivities(sorted);
      })
      .catch((err) => {
        if (!mounted) return;
        // eslint-disable-next-line no-console -- fallback logging in cleanup-safe catch
        console.error('Failed to load activities:', err);
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });

    // Subscribe to progress events
    // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
    const unsub = window.kg.activity.onProgress((event) => {
      if (!mounted) return;

      const activityId = (event as unknown as BackendProgressEvent).activityId;
      if (!activityId) return;

      const normalizedItem = transformProgressEvent(
        event as unknown as BackendProgressEvent
      );

      const now = Date.now();
      const lastUpdate = lastUpdateRef.current.get(activityId) || 0;

      // Terminal states always flush immediately
      const isTerminal = ['completed', 'failed', 'cancelled'].includes(
        normalizedItem.status
      );

      // Emit toast for toast-tier activities on terminal state
      if (isTerminal && normalizedItem.notificationTier === 'toast') {
        if (normalizedItem.status === 'completed') {
          toast.success(normalizedItem.title);
        } else if (normalizedItem.status === 'failed') {
          toast.error(normalizedItem.errorMessage || normalizedItem.title);
        }
      }

      if (isTerminal || now - lastUpdate >= DEBOUNCE_MS) {
        // Record client-observed stage timestamp if completedStages incremented
        const previousActivity = activitiesRef.current.find(
          (a) => a.id === activityId
        );
        if (
          previousActivity &&
          normalizedItem.completedStages > previousActivity.completedStages
        ) {
          const timestamps = stageTimestampsRef.current.get(activityId) || [];
          for (
            let s = previousActivity.completedStages;
            s < normalizedItem.completedStages;
            s++
          ) {
            timestamps.push({
              stageIndex: s,
              completedAt: new Date().toISOString(),
            });
          }
          stageTimestampsRef.current.set(activityId, timestamps);
        }

        // Apply immediately
        lastUpdateRef.current.set(activityId, now);
        pendingRef.current.delete(activityId);

        setActivities((prev) => {
          const idx = prev.findIndex((a) => a.id === activityId);
          const updated = [...prev];
          if (idx >= 0) {
            // Preserve startedAt/completedAt/context from existing entry
            const merged = {
              ...normalizedItem,
              startedAt: normalizedItem.startedAt || updated[idx].startedAt,
              completedAt:
                normalizedItem.completedAt || updated[idx].completedAt,
              context: normalizedItem.context || updated[idx].context,
              retryCount: normalizedItem.retryCount || updated[idx].retryCount,
            };
            updated[idx] = merged;
          } else {
            updated.push(normalizedItem);
          }
          const sorted = sortActivities(updated);
          activitiesRef.current = sorted;
          return sorted;
        });
      } else {
        // Debounce: queue for later
        pendingRef.current.set(activityId, normalizedItem);

        if (!timerRef.current) {
          timerRef.current = setTimeout(
            () => {
              timerRef.current = null;
              flushPending();
            },
            DEBOUNCE_MS - (now - lastUpdate)
          );
        }
      }
    });

    return () => {
      mounted = false;
      unsub();
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [ready, flushPending, toast]);

  const cancelActivity = useCallback(async (id: string) => {
    await activityDirectClient.cancel({ activityId: id });
  }, []);

  const retryActivity = useCallback(
    async (id: string) => {
      try {
        const result = await activityDirectClient.retry({ activityId: id });
        if (result.success && result.data) {
          const newItem = transformSummary(
            result.data as unknown as BackendActivitySummary
          );
          setActivities((prev) => {
            const updated = [...prev, newItem];
            const sorted = sortActivities(updated);
            activitiesRef.current = sorted;
            return sorted;
          });
        } else {
          toast.error(result.error || 'Retry failed');
        }
      } catch {
        toast.error('Retry failed');
      }
    },
    [toast]
  );

  const dismissActivity = useCallback((id: string) => {
    setDismissedIds((prev) => new Set(prev).add(id));
  }, []);

  const getStageTimestamps = useCallback(
    (activityId: string): StageTimestamp[] => {
      return stageTimestampsRef.current.get(activityId) || [];
    },
    []
  );

  const visibleActivities = useVisibleActivities(activities, dismissedIds);
  const activeCount = useMemo(
    () => visibleActivities.filter(isActive).length,
    [visibleActivities]
  );
  const recentActivities = useMemo(
    () => visibleActivities.filter((a) => !isActive(a)),
    [visibleActivities]
  );

  return {
    activities: visibleActivities,
    activeCount,
    recentActivities,
    cancelActivity,
    retryActivity,
    dismissActivity,
    getStageTimestamps,
    isLoading,
  };
}
