/**
 * useActivityCenter - Provides activity state for sidebar display
 * Story 15.2 Task 1: Fetches active/recent activities and subscribes to real-time updates.
 *
 * Transforms snake_case backend data to camelCase frontend format.
 * Debounces progress updates to max 1 render/sec per activity.
 */

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import type { StageTimestamp } from '../../components/activity/ActivityStepList';

// ── Frontend Types (camelCase) ──────────────────────────────────────────────

export type { StageTimestamp };

export interface ActivityItem {
  id: string;
  workflowType: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  title: string;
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

export interface UseActivityCenterReturn {
  activities: ActivityItem[];
  activeCount: number;
  recentActivities: ActivityItem[];
  cancelActivity: (id: string) => Promise<void>;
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
  currentStage: string | null;
  totalStages: number;
  completedStages: number;
  progressPercent: number;
  itemsTotal: number;
  itemsProcessed: number;
  estimatedRemainingSeconds: number | null;
  errorMessage: string | null;
}

/** Transform ActivitySummary (from getActive/getRecent) to frontend ActivityItem */
function transformSummary(raw: BackendActivitySummary): ActivityItem {
  return {
    id: raw.id,
    workflowType: raw.workflowType,
    status: raw.status,
    title: raw.title,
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

export function useActivityCenter(): UseActivityCenterReturn {
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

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
            for (let s = prevActivity.completedStages; s < item.completedStages; s++) {
              timestamps.push({ stageIndex: s, completedAt: new Date().toISOString() });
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
    let mounted = true;

    // Fetch initial state from both active and recent
    Promise.all([
      window.kg.activity.getActive(),
      window.kg.activity.getRecent({ limit: 10 }),
    ]).then(([activeResult, recentResult]) => {
      if (!mounted) return;

      const items: ActivityItem[] = [];
      const seen = new Set<string>();

      if (activeResult.success && activeResult.data) {
        for (const raw of activeResult.data) {
          const item = transformSummary(raw as unknown as BackendActivitySummary);
          if (!seen.has(item.id)) {
            seen.add(item.id);
            items.push(item);
          }
        }
      }

      if (recentResult.success && recentResult.data) {
        for (const raw of recentResult.data) {
          const item = transformSummary(raw as unknown as BackendActivitySummary);
          if (!seen.has(item.id)) {
            seen.add(item.id);
            items.push(item);
          }
        }
      }

      const sorted = sortActivities(items);
      activitiesRef.current = sorted;
      setActivities(sorted);
    }).catch((err) => {
      if (!mounted) return;
      console.error('Failed to load activities:', err);
    }).finally(() => {
      if (mounted) setIsLoading(false);
    });

    // Subscribe to progress events
    const unsub = window.kg.activity.onProgress((event) => {
      if (!mounted) return;

      const activityId = (event as unknown as BackendProgressEvent).activityId;
      if (!activityId) return;

      const normalizedItem = transformProgressEvent(event as unknown as BackendProgressEvent);

      const now = Date.now();
      const lastUpdate = lastUpdateRef.current.get(activityId) || 0;

      // Terminal states always flush immediately
      const isTerminal = ['completed', 'failed', 'cancelled'].includes(normalizedItem.status);

      if (isTerminal || now - lastUpdate >= DEBOUNCE_MS) {
        // Record client-observed stage timestamp if completedStages incremented
        const previousActivity = activitiesRef.current.find((a) => a.id === activityId);
        if (previousActivity && normalizedItem.completedStages > previousActivity.completedStages) {
          const timestamps = stageTimestampsRef.current.get(activityId) || [];
          for (let s = previousActivity.completedStages; s < normalizedItem.completedStages; s++) {
            timestamps.push({ stageIndex: s, completedAt: new Date().toISOString() });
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
              completedAt: normalizedItem.completedAt || updated[idx].completedAt,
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
          timerRef.current = setTimeout(() => {
            timerRef.current = null;
            flushPending();
          }, DEBOUNCE_MS - (now - lastUpdate));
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
  }, [flushPending]);

  const cancelActivity = useCallback(async (id: string) => {
    await window.kg.activity.cancel({ activityId: id });
  }, []);

  const getStageTimestamps = useCallback((activityId: string): StageTimestamp[] => {
    return stageTimestampsRef.current.get(activityId) || [];
  }, []);

  const activeCount = useMemo(() => activities.filter(isActive).length, [activities]);
  const recentActivities = useMemo(() => activities.filter((a) => !isActive(a)), [activities]);

  return { activities, activeCount, recentActivities, cancelActivity, getStageTimestamps, isLoading };
}
